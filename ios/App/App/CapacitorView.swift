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

final class TiltBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {
    private let motion = CMMotionManager()
    private let hapticLight = UIImpactFeedbackGenerator(style: .light)
    private var lastX = 99.0
    private var lastY = 99.0
    private var lastSentAt = 0.0

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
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
        // Light impact haptics for the dock buttons: the web layer posts to
        // window.webkit.messageHandlers.drifieHaptic ("light" / "soft" /
        // "medium" / "selection").
        if let controller = webView?.configuration.userContentController {
            controller.add(WeakScriptHandler(self), name: "drifieHaptic")
        }
        hapticLight.prepare()
        startTilt()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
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
        NotificationCenter.default.removeObserver(self)
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TiltBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
