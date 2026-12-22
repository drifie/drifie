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

struct LyricLine: Equatable, Identifiable {
    let id: Int
    /// Start time in ms (-1 = unknown).
    let t: Double
    let text: String
}

struct NativeLyrics: Equatable {
    var trackId = ""
    var loading = false
    var synced = false
    var lines: [LyricLine] = []
}

/// Playback position: an anchor (ms at a media time) that the UI advances
/// locally every frame, so the progress line moves smoothly at 120 Hz
/// between updates from the page.
struct PlaybackClock: Equatable {
    var anchorMs: Double = 0
    var anchorTime: CFTimeInterval = 0
    var playing = false
    var durationMs: Double = 0

    func position(at t: CFTimeInterval = CACurrentMediaTime()) -> Double {
        var ms = anchorMs
        if playing { ms += max(0, t - anchorTime) * 1000 }
        if durationMs > 0 { ms = min(ms, durationMs) }
        return max(0, ms)
    }
}

/// Colour theme + liquid glass tint from Profile (web is the source of truth;
/// the last value is kept in UserDefaults so the dock is themed at launch).
struct DockAppearance: Equatable, Codable {
    var theme = "default"
    var isDefault = true
    var mode = "dark"
    var accent = "#0066FF"
    var tint = "#FFFFFF"
    var lyric = "#FFFFFF"
    var bgTop = ""
    var bgBottom = ""
    /// 0 = clear glass, 1 = fully tinted.
    var glassTint: Double = 0.45

    var accentColor: Color { Color(hex: accent) ?? DockPalette.accent }
    var lyricColor: Color? { isDefault ? nil : Color(hex: lyric) }
    /// Tint layered into the glass: theme colour (or neutral white for the
    /// default look) scaled by the Clear <-> Tinted setting.
    var glassTintColor: Color {
        if isDefault { return Color.white.opacity(0.02 + 0.10 * glassTint) }
        return (Color(hex: tint) ?? .white).opacity(0.10 + 0.55 * glassTint)
    }

    static let storeKey = "drifie.appearance"

    static func load() -> DockAppearance {
        if let d = UserDefaults.standard.data(forKey: storeKey),
           let a = try? JSONDecoder().decode(DockAppearance.self, from: d) {
            return a
        }
        return DockAppearance()
    }

    func save() {
        if let d = try? JSONEncoder().encode(self) {
            UserDefaults.standard.set(d, forKey: Self.storeKey)
        }
    }
}

extension Color {
    /// "#RRGGBB" -> Color (nil when malformed).
    init?(hex: String) {
        var h = hex.trimmingCharacters(in: .whitespaces)
        if h.hasPrefix("#") { h.removeFirst() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        self.init(
            red: Double((v >> 16) & 0xFF) / 255,
            green: Double((v >> 8) & 0xFF) / 255,
            blue: Double(v & 0xFF) / 255
        )
    }
}

/// Pinned search field reported by the page (Home / Search): where it is on
/// screen and how far its glass has ramped in (k 0...1).
struct SearchBarState: Equatable {
    var visible = false
    var frame = CGRect.zero
    var k: CGFloat = 0
    var placeholder = ""
}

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
    /// A web sheet is open: the whole dock steps aside.
    var modal = false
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
    /// iOS 26 system tab bar: the web page's scrollTop (drives minimize-on-scroll).
    var onScroll: ((CGFloat) -> Void)?

    @Published var clock = PlaybackClock()
    @Published var lyrics = NativeLyrics()
    @Published var appearance = DockAppearance.load()
    @Published var searchBar = SearchBarState()
    private var searchAcked = false
    private var lastNextAt: CFTimeInterval = 0
    private var lastNextTrack = ""
    private var pollTimer: Timer?
    private var lastPoll: CFTimeInterval = 0

    func attach(_ webView: WKWebView?) {
        self.webView = webView
        guard pollTimer == nil, !demo else { return }
        // Read the real position from the page's <audio> twice a second: the
        // native progress line then never depends on React re-render timing.
        let t = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in self?.pollAudio() }
        RunLoop.main.add(t, forMode: .common)
        pollTimer = t
    }

    private func pollAudio() {
        guard state.hasTrack, let wv = webView else { return }
        let js = "(function(){var a=document.querySelector('audio');if(!a)return '';return JSON.stringify([a.currentTime*1000,(isFinite(a.duration)?a.duration*1000:0),!a.paused]);})()"
        wv.evaluateJavaScript(js) { [weak self] res, _ in
            guard let self = self, let str = res as? String, let data = str.data(using: .utf8),
                  let arr = (try? JSONSerialization.jsonObject(with: data)) as? [Any], arr.count == 3,
                  let ms = (arr[0] as? NSNumber)?.doubleValue,
                  let dur = (arr[1] as? NSNumber)?.doubleValue,
                  let playing = arr[2] as? Bool else { return }
            DispatchQueue.main.async {
                self.lastPoll = CACurrentMediaTime()
                self.setClock(ms: ms, playing: playing, durationMs: dur > 0 ? dur : self.state.durationMs)
            }
        }
    }

    /// Re-anchor the clock. Small drift (< 250 ms) while playing is ignored so
    /// the line never jitters backwards.
    private func setClock(ms: Double, playing: Bool, durationMs: Double) {
        let now = CACurrentMediaTime()
        var c = clock
        let predicted = c.position(at: now)
        if playing != c.playing || abs(predicted - ms) > 250 || !playing {
            c.anchorMs = ms
            c.anchorTime = now
        }
        c.playing = playing
        c.durationMs = durationMs
        if c != clock { clock = c }
    }

    /// Seek locally right away (the page catches up on the next poll).
    func seekLocal(_ ms: Double) {
        var c = clock
        c.anchorMs = ms
        c.anchorTime = CACurrentMediaTime()
        clock = c
        seek(ms)
    }

    /// Receives the JSON string posted by the web layer.
    func handleMessage(_ body: Any) {
        guard !demo else { return }
        var dict: [String: Any]?
        if let s = body as? String, let data = s.data(using: .utf8) {
            dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        } else if let d = body as? [String: Any] {
            dict = d
        }
        if let d = dict, (d["kind"] as? String) == "scroll" {
            let y = CGFloat((d["y"] as? NSNumber)?.doubleValue ?? 0)
            DispatchQueue.main.async { [weak self] in self?.onScroll?(y) }
            return
        }
        guard let d = dict else {
            NSLog("DOCKLOG recv UNPARSED body type=%@", String(describing: type(of: body)))
            return
        }
        DispatchQueue.main.async { [weak self] in
            self?.apply(d)
        }
    }

    /// Simulator harness: feed a page message straight in (same code path as
    /// the web layer, e.g. the "appearance" message from Profile).
    func receiveForTest(_ d: [String: Any]) {
        apply(d)
    }

    private func apply(_ d: [String: Any]) {
        var s = state
        let kind = (d["kind"] as? String) ?? "?"
        switch kind {
        case "searchbar":
            var b = SearchBarState()
            b.visible = (d["visible"] as? Bool) ?? false
            if b.visible {
                let n = { (k: String) -> CGFloat in CGFloat((d[k] as? NSNumber)?.doubleValue ?? 0) }
                b.frame = CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h"))
                b.k = min(1, max(0, n("k")))
                b.placeholder = (d["placeholder"] as? String) ?? ""
            }
            if b != searchBar { searchBar = b }
            // Tell the page the native pill exists (it then fades its own field).
            if !searchAcked {
                searchAcked = true
                send(["type": "searchbarAck"])
            }
            return
        case "appearance":
            var a = appearance
            a.theme = (d["theme"] as? String) ?? "default"
            a.isDefault = (d["isDefault"] as? Bool) ?? (a.theme == "default")
            if let v = d["mode"] as? String { a.mode = v }
            if let v = d["accent"] as? String { a.accent = v } else if a.isDefault { a.accent = "#0066FF" }
            if let v = d["tint"] as? String { a.tint = v }
            if let v = d["lyric"] as? String { a.lyric = v }
            a.bgTop = (d["bgTop"] as? String) ?? ""
            a.bgBottom = (d["bgBottom"] as? String) ?? ""
            if let v = d["glassTint"] as? NSNumber { a.glassTint = min(1, max(0, v.doubleValue)) }
            if a != appearance {
                appearance = a
                a.save()
            }
            return
        case "lyrics":
            var l = NativeLyrics()
            l.trackId = (d["id"] as? String) ?? ""
            l.loading = (d["loading"] as? Bool) ?? false
            l.synced = (d["synced"] as? Bool) ?? false
            if let arr = d["lines"] as? [[String: Any]] {
                l.lines = arr.enumerated().map { i, o in
                    LyricLine(id: i, t: (o["t"] as? NSNumber)?.doubleValue ?? -1, text: (o["text"] as? String) ?? "")
                }
            }
            if l != lyrics { lyrics = l }
            return
        case "nav":
            // hasTrack is owned by the "player" messages (NowPlayingBar) so a stale nav
            // update can never hide the mini-player pill.
            if let v = d["activeTab"] as? NSNumber { s.activeTab = v.intValue }
            if let v = d["min"] as? Bool { s.min = v }
            if let v = d["hidden"] as? Bool { s.hidden = v }
            if let v = d["modal"] as? Bool { s.modal = v }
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
            // Page updates re-anchor the clock only when the poll has gone quiet
            // (or on play/pause), so the two sources never fight.
            if CACurrentMediaTime() - lastPoll > 1.5 || s.playing != clock.playing {
                setClock(ms: s.progressMs, playing: s.playing, durationMs: s.durationMs)
            }
        default:
            break
        }
        if s != state { state = s }
    }

    /// Call a web player command ({ type: "toggle" | "next" | "seek" | "tab" ... }).
    func send(_ command: [String: Any]) {
        if demo {
            demoCommand(command)
            return
        }
        guard
            let data = try? JSONSerialization.data(withJSONObject: command),
            let json = String(data: data, encoding: .utf8)
        else { return }
        let js = "window.__drifieDock&&window.__drifieDock(\(json));"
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

    /// Play / pause from the real playback state (the clock follows <audio>),
    /// flipped locally at once so the button, disc and slider react instantly.
    func togglePlay() {
        let wasPlaying = clock.playing
        send(["type": wasPlaying ? "pause" : "play"])
        setPlayingLocal(!wasPlaying)
    }

    /// Next track. A second tap while the first skip is still in flight (same
    /// track, < 0.6 s) is ignored so one tap can never skip twice. The clock is
    /// not touched here: the page's <audio> poll moves it to the new song.
    func next() {
        let now = CACurrentMediaTime()
        if now - lastNextAt < 0.6 && state.trackId == lastNextTrack { return }
        lastNextAt = now
        lastNextTrack = state.trackId
        send(["type": "next"])
    }

    func prev() {
        send(["type": "prev"])
    }

    /// Long-press scanning: jump by `deltaMs` (+/-10 s) and keep playing.
    func scan(by deltaMs: Double) {
        let dur = clock.durationMs > 0 ? clock.durationMs : state.durationMs
        var target = clock.position() + deltaMs
        if dur > 0 { target = min(target, dur - 1000) }
        seekLocal(max(0, target))
    }

    /// Apple Music behaviour: after 3 s "previous" restarts the song,
    /// otherwise it goes to the previous track.
    func previousOrRestart() {
        if clock.position() > 3000 {
            seekLocal(0)
        } else {
            prev()
        }
    }

    private func setPlayingLocal(_ playing: Bool) {
        var c = clock
        c.anchorMs = c.position()
        c.anchorTime = CACurrentMediaTime()
        c.playing = playing
        clock = c
        if state.playing != playing { state.playing = playing }
    }

    private func restartClockLocal() {
        var c = clock
        c.anchorMs = 0
        c.anchorTime = CACurrentMediaTime()
        clock = c
    }

    // MARK: Simulator demo engine (DRIFIE_DOCK_DEMO=player)

    struct DemoTrack {
        let id: String
        let title: String
        let artist: String
        let artwork: String
        let durationMs: Double
    }

    private let demoTracks: [DemoTrack] = [
        DemoTrack(id: "d1", title: "Golden Hour", artist: "Demo Artist", artwork: "https://picsum.photos/id/1080/600/600", durationMs: 184_000),
        DemoTrack(id: "d2", title: "Neon Rain", artist: "Second Artist", artwork: "https://picsum.photos/id/1069/600/600", durationMs: 201_000),
        DemoTrack(id: "d3", title: "Blue Window", artist: "Third Artist", artwork: "https://picsum.photos/id/1025/600/600", durationMs: 167_000),
    ]
    private var demoIdx = 0

    /// Starts the fake player used by the simulator UI test.
    func startDemoPlayer() {
        demo = true
        var s = state
        s.theme = "dark"
        s.activeTab = 0
        state = s
        loadDemoTrack(0, playing: true)
    }

    private func loadDemoTrack(_ i: Int, playing: Bool) {
        demoIdx = (i + demoTracks.count) % demoTracks.count
        let t = demoTracks[demoIdx]
        var s = state
        s.hasTrack = true
        s.trackId = t.id
        s.title = t.title
        s.artist = t.artist
        s.artwork = t.artwork
        s.durationMs = t.durationMs
        s.progressMs = 0
        s.playing = playing
        s.canNext = true
        state = s
        clock = PlaybackClock(anchorMs: 0, anchorTime: CACurrentMediaTime(), playing: playing, durationMs: t.durationMs)
        // Synced demo lyrics: one line every 2.5 s (the first track only, so
        // the "Lyrics not available" state can be checked on the others).
        var l = NativeLyrics()
        l.trackId = t.id
        if demoIdx == 0 {
            l.synced = true
            l.lines = (0..<40).map { k in
                LyricLine(id: k, t: Double(k) * 2500, text: "Demo lyric line \(k + 1) for \(t.title)")
            }
        }
        lyrics = l
    }

    private func demoCommand(_ c: [String: Any]) {
        let type = (c["type"] as? String) ?? ""
        switch type {
        case "play":
            setPlayingLocal(true)
        case "pause":
            setPlayingLocal(false)
        case "toggle":
            setPlayingLocal(!clock.playing)
        case "next":
            loadDemoTrack(demoIdx + 1, playing: true)
        case "prev":
            loadDemoTrack(demoIdx - 1, playing: true)
        case "seek":
            var k = clock
            k.anchorMs = (c["ms"] as? Double) ?? 0
            k.anchorTime = CACurrentMediaTime()
            clock = k
        case "like":
            state.liked.toggle()
        case "shuffle":
            state.shuffle.toggle()
        case "repeat":
            state.repeatMode = state.repeatMode == "off" ? "all" : (state.repeatMode == "all" ? "one" : "off")
        case "tab":
            if let i = c["index"] as? Int { state.activeTab = i }
        default:
            break
        }
    }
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
