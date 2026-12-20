import SwiftUI
import Capacitor
import CoreMotion
import WebKit
import Foundation

// Liquid Glass tilt: CoreMotion gravity feeds the web layer's
// window.__drifieGlassTilt(gx, gy) so glass highlights, glare and the
// aurora backdrop move as the phone tilts. CoreMotion is used instead of
// the web DeviceOrientationEvent because WKWebView does not hand motion
// events to the page reliably on iOS.
final class TiltBridgeViewController: CAPBridgeViewController {
    private let motion = CMMotionManager()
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
        startTilt()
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
            let js = String(format: "window.__drifieGlassTilt&&window.__drifieGlassTilt(%.4f,%.4f);", gx, gy)
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    deinit {
        motion.stopDeviceMotionUpdates()
        NotificationCenter.default.removeObserver(self)
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TiltBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
