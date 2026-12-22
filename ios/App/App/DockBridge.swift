import Foundation
import SwiftUI
import UIKit
import WebKit

// Native SwiftUI dock bridge.
//
// The web layer (src/lib/nativeDock.ts) owns playback, routing and state and
// mirrors it into DockState through window.webkit.messageHandlers.drifieDock.
// The SwiftUI dock sends button commands back with
// window.__drifieDock({ type: ... }).

struct DockState: Equatable {
    var hasTrack = false
    var trackId = ""
    var title = ""
    var artist = ""
    var artwork = ""
    var playing = false
    var canNext = true
    var progressMs: Double = 0
    var durationMs: Double = 0
    var shuffle = false
    var repeatMode = "off"
    var liked = false

    var activeTab = 0
    var min = false
    var hidden = false
    var theme = "dark"

    var isDark: Bool { theme != "light" }
    /// Identity of the loaded song (mini player slide-in on change).
    var trackKey: String { trackId.isEmpty ? "\(title)|\(artwork)" : trackId }
}

/// Temporary diagnostics shared across the native dock pieces (removed once the bridge works).
final class DockDebug: ObservableObject {
    static let shared = DockDebug()
    @Published var log = "-"
    func add(_ s: String) {
        let t = log == "-" ? s : log + " " + s
        log = String(t.suffix(90))
    }
}

final class DockBridge: NSObject, ObservableObject {
    @Published var state = DockState()
    /// Temporary on-screen diagnostics (removed once the dock highlight bug is fixed).
    @Published var dbgMsgCount = 0
    @Published var dbgLastNav = "-"
    @Published var dbgSendCount = 0
    @Published var dbgLastSend = "-"
    @Published var dbgProbe = "-"
    @Published var dbgTapCount = 0
    /// Simulator demo mode: no web view, state is set directly.
    var demo = false
    weak var webView: WKWebView?

    func attach(_ webView: WKWebView?) {
        self.webView = webView
        DockDebug.shared.add("at")
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in self?.probe() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5.0) { [weak self] in self?.testPost() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 7.0) { [weak self] in self?.probe() }
    }

    /// Receives the JSON string posted by the web layer.
    func handleMessage(_ body: Any) {
        guard !demo else { return }
        var dict: [String: Any]?
        if let s = body as? String, let data = s.data(using: .utf8) {
            NSLog("DOCKLOG recv %.120s", (s as NSString).utf8String ?? "")
            dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        } else if let d = body as? [String: Any] {
            dict = d
        }
        guard let d = dict else {
            NSLog("DOCKLOG recv UNPARSED body type=%@", String(describing: type(of: body)))
            return
        }
        DispatchQueue.main.async { [weak self] in
            self?.apply(d)
        }
    }

    private func apply(_ d: [String: Any]) {
        var s = state
        let kind = (d["kind"] as? String) ?? "?"
        dbgMsgCount &+= 1
        if kind == "nav" {
            dbgLastNav = "#\(dbgMsgCount) tab=\(d["activeTab"] ?? "nil") min=\(d["min"] ?? "nil") hid=\(d["hidden"] ?? "nil")"
        } else {
            dbgLastNav = "#\(dbgMsgCount) \(kind)"
        }
        switch kind {
        case "nav":
            NSLog("DOCKLOG apply nav activeTab=%@ min=%@ hidden=%@", String(describing: d["activeTab"]), String(describing: d["min"]), String(describing: d["hidden"]))
            // hasTrack is owned by the "player" messages (NowPlayingBar) so a stale nav
            // update can never hide the mini-player pill.
            if let v = d["activeTab"] as? NSNumber { s.activeTab = v.intValue }
            if let v = d["min"] as? Bool { s.min = v }
            if let v = d["hidden"] as? Bool { s.hidden = v }
            if let v = d["theme"] as? String { s.theme = v }
        case "theme":
            if let v = d["theme"] as? String { s.theme = v }
        case "player":
            if let v = d["hasTrack"] as? Bool { s.hasTrack = v }
            if let v = d["id"] as? String { s.trackId = v }
            if let v = d["title"] as? String { s.title = v }
            if let v = d["artist"] as? String { s.artist = v }
            if let v = d["artwork"] as? String { s.artwork = v }
            if let v = d["playing"] as? Bool { s.playing = v }
            if let v = d["canNext"] as? Bool { s.canNext = v }
            if let v = d["progressMs"] as? NSNumber { s.progressMs = v.doubleValue }
            if let v = d["durationMs"] as? NSNumber { s.durationMs = v.doubleValue }
            if let v = d["shuffle"] as? Bool { s.shuffle = v }
            if let v = d["repeat"] as? String { s.repeatMode = v }
            if let v = d["liked"] as? Bool { s.liked = v }
        default:
            break
        }
        if s != state { state = s }
    }

    /// Call a web player command ({ type: "toggle" | "next" | "seek" | "tab" ... }).
    func send(_ command: [String: Any]) {
        if demo { return }
        guard
            let data = try? JSONSerialization.data(withJSONObject: command),
            let json = String(data: data, encoding: .utf8)
        else { return }
        let js = "window.__drifieDock&&window.__drifieDock(\(json));"
        NSLog("DOCKLOG send %@ hasWebView=%d", json, webView != nil ? 1 : 0)
        dbgSendCount &+= 1
        dbgLastSend = "#\(dbgSendCount) \(json) wv=\(webView != nil ? 1 : 0)"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    /// Temporary diagnostics: ask the page what it sees.
    func probe() {
        guard let wv = webView else { return }
        let js = """
        (function(){try{
          var mh = window.webkit && window.webkit.messageHandlers;
          var keys = mh ? Object.keys(mh).join('+') : 'none';
          var w = document.querySelector('.dock-wrap');
          return JSON.stringify({k:keys, c:(document.documentElement.className||'').slice(0,30), d:w?getComputedStyle(w).display:'x', n:(typeof window.__drifieDock), p:location.pathname});
        }catch(e){return 'E:'+e}})()
        """
        wv.evaluateJavaScript(js) { [weak self] res, err in
            DispatchQueue.main.async {
                if let s = res as? String { self?.dbgProbe = s }
                else { self?.dbgProbe = "err:" + (err?.localizedDescription ?? "nil") }
            }
        }
    }

    /// Temporary diagnostics: have the page post a test nav message to the native handler.
    func testPost() {
        guard let wv = webView else { return }
        let js = "try{window.webkit.messageHandlers.drifieDock.postMessage(JSON.stringify({kind:'nav',activeTab:3,min:false,hidden:false,hasTrack:false,theme:'dark'}));'ok'}catch(e){'E:'+e}"
        wv.evaluateJavaScript(js) { res, _ in
            DispatchQueue.main.async {
                DockDebug.shared.add("tp:" + ((res as? String) ?? "nil"))
            }
        }
    }

    func togglePlay() { send(["type": state.playing ? "pause" : "play"]) }
    func next() { send(["type": "next"]) }
    func prev() { send(["type": "prev"]) }
    func seek(_ ms: Double) { send(["type": "seek", "ms": ms]) }
    func shuffle() { send(["type": "shuffle"]) }
    func repeatMode() { send(["type": "repeat"]) }
    func like() { send(["type": "like"]) }
    func selectTab(_ index: Int) { send(["type": "tab", "index": index]) }
    func expand() { send(["type": "expand"]) }
}

// MARK: - Artwork image cache + dominant colours

final class ArtworkImageCache {
    static let shared = NSCache<NSString, UIImage>()
}

final class ArtworkColorStore {
    static let shared = ArtworkColorStore()

    private struct Bucket {
        var r = 0.0
        var g = 0.0
        var b = 0.0
        var w = 0.0
        var sat = 0.0
    }

    private var cache: [String: [Color]] = [:]
    private let lock = NSLock()

    /// Three colours (accent, average, deep) sampled from the artwork, cached per URL.
    func colors(for urlString: String, completion: @escaping ([Color]) -> Void) {
        guard !urlString.isEmpty, let url = URL(string: urlString) else {
            completion(Self.fallback(for: urlString.isEmpty ? "drifie" : urlString))
            return
        }
        lock.lock()
        if let hit = cache[urlString] {
            lock.unlock()
            completion(hit)
            return
        }
        lock.unlock()
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            var result: [Color] = Self.fallback(for: urlString)
            if let data = data, let img = UIImage(data: data) {
                if let extracted = Self.extract(from: img) { result = extracted }
                ArtworkImageCache.shared.setObject(img, forKey: urlString as NSString)
            }
            self?.lock.lock()
            self?.cache[urlString] = result
            self?.lock.unlock()
            DispatchQueue.main.async { completion(result) }
        }.resume()
    }

    static func fallback(for seed: String) -> [Color] {
        var h: UInt32 = 2_166_136_261
        for b in seed.utf8 {
            h ^= UInt32(b)
            h = h &* 16_777_619
        }
        let base = Double(h % 360) / 360.0
        func c(_ hueOffset: Double, _ sat: Double, _ bri: Double) -> Color {
            let hue = (base + hueOffset).truncatingRemainder(dividingBy: 1)
            return Color(UIColor(hue: CGFloat(hue), saturation: CGFloat(sat), brightness: CGFloat(bri), alpha: 1))
        }
        return [c(0, 0.72, 0.56), c(0.13, 0.68, 0.44), c(0.86, 0.55, 0.28)]
    }

    static func extract(from image: UIImage) -> [Color]? {
        guard let cg = image.cgImage else { return nil }
        let n = 24
        var px = [UInt8](repeating: 0, count: n * n * 4)
        let space = CGColorSpaceCreateDeviceRGB()
        let info = CGImageAlphaInfo.premultipliedLast.rawValue
        let ok: Bool = px.withUnsafeMutableBytes { raw in
            guard let ctx = CGContext(
                data: raw.baseAddress,
                width: n,
                height: n,
                bitsPerComponent: 8,
                bytesPerRow: n * 4,
                space: space,
                bitmapInfo: info
            ) else { return false }
            ctx.draw(cg, in: CGRect(x: 0, y: 0, width: n, height: n))
            return true
        }
        guard ok else { return nil }

        var ar = 0.0, ag = 0.0, ab = 0.0, count = 0.0
        var buckets: [Int: Bucket] = [:]
        for i in stride(from: 0, to: px.count, by: 4) {
            let a = Double(px[i + 3]) / 255.0
            if a < 0.5 { continue }
            let r = Double(px[i]) / 255.0
            let g = Double(px[i + 1]) / 255.0
            let b = Double(px[i + 2]) / 255.0
            ar += r; ag += g; ab += b; count += 1
            let mx = max(r, g, b), mn = min(r, g, b)
            let sat = mx <= 0 ? 0 : (mx - mn) / mx
            let key = ((Int(px[i]) >> 5) << 6) | ((Int(px[i + 1]) >> 5) << 3) | (Int(px[i + 2]) >> 5)
            let w = 1 + sat * 2
            var cur = buckets[key] ?? Bucket()
            cur.r += r * w; cur.g += g * w; cur.b += b * w; cur.w += w; cur.sat += sat
            buckets[key] = cur
        }
        guard count > 0 else { return nil }
        let avg = (ar / count, ag / count, ab / count)
        var best: Bucket?
        var deepest: Bucket?
        for v in buckets.values {
            if best == nil || v.sat / v.w > best!.sat / best!.w { best = v }
            if deepest == nil || (v.r + v.g + v.b) / v.w < (deepest!.r + deepest!.g + deepest!.b) / deepest!.w {
                deepest = v
            }
        }
        let accent = best.map { ($0.r / $0.w, $0.g / $0.w, $0.b / $0.w) } ?? avg
        let deep = deepest.map { ($0.r / $0.w, $0.g / $0.w, $0.b / $0.w) } ?? avg
        func make(_ t: (Double, Double, Double), _ boost: Double = 0) -> Color {
            Color(
                red: min(1, max(0, t.0 + boost)),
                green: min(1, max(0, t.1 + boost)),
                blue: min(1, max(0, t.2 + boost))
            )
        }
        return [make(accent, 0.04), make(avg), make(deep)]
    }
}
