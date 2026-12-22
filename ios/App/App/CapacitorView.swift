import SwiftUI
import Capacitor
import CoreMotion
import WebKit
import Foundation

// Liquid Glass tilt: CoreMotion gravity feeds the web layer's
// window.__drifieTilt(x, y) so the glass border glow and highlight move
// as the phone tilts. CoreMotion is used instead of the web
// DeviceOrientationEvent because WKWebView does not hand motion events
// to the page reliably on iOS.
// Weak proxy so the WKUserContentController does not retain the view
// controller (it is owned by the web view's configuration).
private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// WebKit renders web content at about 60 fps on ProMotion iPhones by default
/// (feature "Prefer Page Rendering Updates near 60fps", the same switch as in
/// Safari > Advanced > Feature Flags). Turn it off for our web view so
/// JS-driven motion (song-row swipes, page pushes) can run at 120 Hz.
/// WebKit SPI, looked up defensively: if any piece is missing, nothing happens.
private func allowFullRefreshRate(_ prefs: WKPreferences) {
    let featuresSel = NSSelectorFromString("_features")
    let setSel = NSSelectorFromString("_setEnabled:forFeature:")
    let cls: AnyObject = WKPreferences.self
    guard cls.responds(to: featuresSel),
          prefs.responds(to: setSel),
          let list = cls.perform(featuresSel)?.takeUnretainedValue() as? [NSObject],
          let method = class_getInstanceMethod(WKPreferences.self, setSel)
    else { return }
    typealias SetEnabled = @convention(c) (AnyObject, Selector, Bool, AnyObject) -> Void
    let setEnabled = unsafeBitCast(method_getImplementation(method), to: SetEnabled.self)
    for feature in list where feature.responds(to: NSSelectorFromString("key")) {
        if (feature.value(forKey: "key") as? String) == "PreferPageRenderingUpdatesNear60FPSEnabled" {
            setEnabled(prefs, setSel, false, feature)
        }
    }
}

final class TiltBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {
    private let motion = CMMotionManager()
    private let hapticLight = UIImpactFeedbackGenerator(style: .light)
    private var lastX = 99.0
    private var lastY = 99.0
    private var lastSentAt = 0.0

    /// Native SwiftUI dock bridge (owns the dock state and sends commands to the page).
    var dock: DockBridge?

    /// Register script handlers BEFORE the web view is created, so page JS can
    /// always reach window.webkit.messageHandlers.drifieDock from the first load
    /// (registering in capacitorDidLoad was too late/flaky on some launches).
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        NSLog("DOCKLOG register handlers")
        DockDebug.shared.add("wb")
        configuration.userContentController.add(WeakScriptHandler(self), name: "drifieHaptic")
        configuration.userContentController.add(WeakScriptHandler(self), name: "drifieDock")
        // Simulator launch-time test only (env var never set in real use):
        // skip the password lock so the home screen can be timed.
        if ProcessInfo.processInfo.environment["DRIFIE_TEST_UNLOCK"] == "1" {
            configuration.userContentController.addUserScript(
                WKUserScript(
                    source: "try{localStorage.setItem('drifie:unlocked','1')}catch(e){}",
                    injectionTime: .atDocumentStart,
                    forMainFrameOnly: true
                )
            )
        }
        allowFullRefreshRate(configuration.preferences)
        let created = super.webView(with: frame, configuration: configuration)
        dock?.attach(created)
        return created
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        DockDebug.shared.add("vd")
        if let d = dock {
            if #available(iOS 26.0, *) {
                // Real system Liquid Glass tab bar (same as PC Remote).
                SystemTabDockOverlay.shared.install(bridge: d, scene: view.window?.windowScene)
            } else {
                DockOverlay.shared.install(bridge: d, scene: view.window?.windowScene)
            }
        }
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        DockDebug.shared.add("cl")
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(appDidEnterBackground),
            name: UIApplication.didEnterBackgroundNotification,
            object: nil
        )
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(appWillEnterForeground),
            name: UIApplication.willEnterForegroundNotification,
            object: nil
        )
        // Handlers are registered in webView(with:configuration:) before the page
        // loads; attach here too in case the web view already exists.
        dock?.attach(webView)
        hapticLight.prepare()
        startTilt()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "drifieDock" {
            dock?.handleMessage(message.body)
            return
        }
        guard message.name == "drifieHaptic" else { return }
        let style = (message.body as? String) ?? "light"
        switch style {
        case "medium":
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        case "soft":
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        case "selection":
            UISelectionFeedbackGenerator().selectionChanged()
        default:
            hapticLight.impactOccurred(intensity: 0.7)
            hapticLight.prepare()
        }
    }

    @objc private func appDidEnterBackground() {
        motion.stopDeviceMotionUpdates()
    }

    @objc private func appWillEnterForeground() {
        startTilt()
    }

    private func startTilt() {
        guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
        motion.deviceMotionUpdateInterval = 1.0 / 30.0
        motion.startDeviceMotionUpdates(to: .main) { [weak self] data, _ in
            guard let self = self, let data = data else { return }
            let now = data.timestamp
            guard now - self.lastSentAt >= 0.03 else { return }
            let gx = data.gravity.x
            let gy = data.gravity.y
            let moved = abs(gx - self.lastX) >= 0.003 || abs(gy - self.lastY) >= 0.003
            guard moved || now - self.lastSentAt >= 0.5 else { return }
            guard let webView = self.webView, !webView.isLoading else { return }
            self.lastX = gx
            self.lastY = gy
            self.lastSentAt = now
            let js = String(format: "window.__drifieTilt&&window.__drifieTilt(%.4f,%.4f);", gx, gy)
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    deinit {
        motion.stopDeviceMotionUpdates()
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "drifieHaptic")
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "drifieDock")
        NotificationCenter.default.removeObserver(self)
    }
}

/// Hosts the Capacitor web view and draws the native SwiftUI Liquid Glass dock on top.
///
/// The web layer hides its own dock when it sees `window.webkit.messageHandlers.drifieDock`
/// and mirrors its player / navigation state here (see src/lib/nativeDock.ts).
public struct CapacitorView: View {
    @StateObject private var dock = DockBridge()

    public init() {}

    public var body: some View {
        if let demo = ProcessInfo.processInfo.environment["DRIFIE_DOCK_DEMO"], !demo.isEmpty {
            if demo == "player" {
                // Simulator UI test: real tab bar + full-screen player, demo engine.
                PlayerHarnessView()
            } else {
                // Simulator screenshot harness: the dock over a mock page, no web view.
                DockDemoView(mode: demo)
            }
        } else {
            WebHost(dock: dock)
                .ignoresSafeArea()
        }
    }
}

/// Hosts the native dock in its own transparent overlay window above the app window,
/// so it always draws and receives touches above the Capacitor web view.
final class DockOverlay {
    static let shared = DockOverlay()
    private var window: UIWindow?

    func install(bridge: DockBridge, scene: UIWindowScene?) {
        if let w = window {
            w.isHidden = false
            return
        }
        guard let scene = scene else { return }
        let w = UIWindow(windowScene: scene)
        w.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.normal.rawValue + 1)
        w.backgroundColor = .clear
        w.isOpaque = false
        let host = UIHostingController(rootView: LiquidGlassDock(bridge: bridge).ignoresSafeArea())
        host.view.backgroundColor = .clear
        w.rootViewController = host
        w.isHidden = false
        window = w
        DockDebug.shared.add("ow")
    }
}

private struct WebHost: UIViewControllerRepresentable {
    let dock: DockBridge

    func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let vc = TiltBridgeViewController()
        vc.dock = dock
        return vc
    }

    func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
