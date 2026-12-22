import SwiftUI
import UIKit

// Full-screen Now Playing.
//
// Playback lives in the web layer (<audio> in the Capacitor WKWebView), so
// everything time-based reads DockBridge.clock: a native clock re-anchored
// from the real <audio> element every 0.25 s and advanced locally every frame.
//
// - Cover / disc / disc + tonearm pager: own drag pager (no TabView, so the
//   artwork shadow is never clipped into a square), follows the finger, spring
//   (0.45, 0.85) on release, dots interpolate live during the swipe.
// - Scrubber: custom track + white pill thumb; while dragging the clock is
//   ignored and the target time shows live; release seeks.
// - Previous: restarts the song after 3 s, otherwise goes to the previous track.
// - Lyrics: same LRCLIB lookup as the web player (mirrored by the page).

enum PlayerSpring {
    static let page = Animation.spring(response: 0.45, dampingFraction: 0.85)
    /// Open from the pill / close into it / snap back.
    static let sheet = Animation.spring(response: 0.45, dampingFraction: 0.82)
}

struct FullScreenPlayer: View {
    @ObservedObject var bridge: DockBridge
    let ns: Namespace.ID
    @Binding var progress: CGFloat
    /// Called when a downward drag ends: (translation height, predicted end translation height).
    let onDragEnded: (_ translation: CGFloat, _ predicted: CGFloat) -> Void
    let onClose: () -> Void
    /// Open/close morph progress from the mini player (0 = pill, 1 = open).
    /// Drives the staggered controls; 1 (default) = fully shown.
    var transition: CGFloat = 1
    /// While the morph is running the parent draws the travelling artwork,
    /// so the cover here stays hidden until the player is fully open.
    var hideCover: Bool = false
    /// Current pager page (0 cover, 1 disc, 2 disc + arm) for the parent.
    var onArtPage: (Int) -> Void = { _ in }
    /// Morph: the parent draws the travelling title/artist meanwhile.
    var hideTitle: Bool = false
    /// Where the title block sits when fully open (player coordinates).
    var onTitleFrame: (CGRect) -> Void = { _ in }
    /// Morph: fade of the top area (grabber, artwork pager, dots).
    var contentFade: CGFloat = 1
    /// Morph: the background is opaque from the first frame (no ghosting).
    var opaqueBackground: Bool = false

    @State private var colors: [Color] = ArtworkColorStore.fallback(for: "drifie")
    /// Settled page: 0 = cover, 1 = disc, 2 = disc + tonearm.
    @State private var page: CGFloat = 0
    /// Live horizontal finger offset while swiping the pager.
    @State private var dragX: CGFloat = 0
    @State private var pagerAxis: Axis?
    @State private var sheetAxis: Axis?
    @State private var showLyrics = false

    private var s: DockState { bridge.state }
    private var playing: Bool { bridge.clock.playing }
    private var look: DockAppearance { bridge.appearance }
    private var accent: Color { look.accentColor }
    private var dark: Bool { s.isDark }
    private var fg: Color { dark ? .white : DockPalette.ink }
    private var fg2: Color { dark ? Color.white.opacity(0.62) : DockPalette.gray }
    private var screenHeight: CGFloat {
        UIScreen.main.bounds.height > 0 ? UIScreen.main.bounds.height : 874
    }

    /// 0 -> 1 over the window [start, start + span] of the morph.
    private func stage(_ start: CGFloat, _ span: CGFloat = 0.3) -> CGFloat {
        min(1, max(0, (transition - start) / span))
    }

    var body: some View {
        GeometryReader { geo in
            let pageW = max(1, geo.size.width - 48)
            let artSize = min(pageW, 340)
            VStack(spacing: 0) {
                VStack(spacing: 14) {
                    grabber
                    if showLyrics {
                        lyricsHeader
                            .transition(.opacity.combined(with: .move(edge: .top)))
                    } else {
                        artPager(pageW: pageW, art: artSize)
                            .transition(.opacity.combined(with: .scale(scale: 0.92)))
                        pageDots(pageW: pageW)
                    }
                }
                .contentShape(Rectangle())
                .simultaneousGesture(sheetDragGesture)
                .opacity(Double(contentFade))

                if showLyrics {
                    NativeLyricsView(bridge: bridge, fg: fg, highlight: look.lyricColor ?? fg) {
                        withAnimation(DockSpring.morph) { showLyrics = false }
                    }
                    .padding(.top, 8)
                    .transition(.opacity)
                } else {
                    Spacer(minLength: 10)
                    trackInfo
                        .padding(.top, 4)
                        .opacity(Double(stage(0.55)))
                        .offset(y: (1 - stage(0.55)) * 16)
                        .contentShape(Rectangle())
                        .simultaneousGesture(sheetDragGesture)
                    Spacer(minLength: 10)
                }

                controls
            }
            .padding(.horizontal, 24)
            .padding(.top, DockSafeArea.insets.top + 4)
            .padding(.bottom, DockSafeArea.insets.bottom + 6)
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
            .background(
                sheetBackground
                    .drawingGroup()
                    .ignoresSafeArea()
                    .opacity(opaqueBackground ? 1 : 0.2 + 0.8 * Double(min(1, max(0, progress))))
            )
            .coordinateSpace(name: "player")
            .onPreferenceChange(PlayerTitleFrameKey.self) { f in onTitleFrame(f) }
        }
        .onAppear { loadColors(s.artwork) }
        .onChange(of: s.artwork) { url in loadColors(url) }
        .onChange(of: page) { v in onArtPage(Int(v.rounded())) }
    }

    // MARK: Sheet drag (vertical only: pulls the player down)

    private var sheetDragGesture: some Gesture {
        DragGesture(minimumDistance: 8, coordinateSpace: .global)
            .onChanged { v in
                if sheetAxis == nil {
                    sheetAxis = abs(v.translation.height) > abs(v.translation.width) ? .vertical : .horizontal
                }
                guard sheetAxis == .vertical else { return }
                let down = max(0, v.translation.height)
                progress = max(0, min(1, 1 - down / screenHeight))
            }
            .onEnded { v in
                let axis = sheetAxis
                sheetAxis = nil
                guard axis == .vertical else { return }
                onDragEnded(v.translation.height, v.predictedEndTranslation.height)
            }
    }

    // MARK: Grabber

    /// Apple Music style handle; the whole top area drags the player down.
    private var grabber: some View {
        Capsule()
            .fill(Color.white.opacity(0.4))
            .frame(width: 36, height: 5)
            .frame(maxWidth: .infinity)
            .frame(height: 20)
            .contentShape(Rectangle())
            .onTapGesture { onClose() }
            .accessibilityElement()
            .accessibilityLabel("Close player")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("close")
            .accessibilityAction { onClose() }
    }

    private var glassEdge: Color {
        dark ? Color.white.opacity(0.15) : Color.black.opacity(0.08)
    }

    // MARK: Cover / disc pager

    /// Continuous page position (0...2) including the live finger offset, with
    /// rubber-band resistance past the first and last page.
    private func livePos(_ pageW: CGFloat) -> CGFloat {
        let raw = page - dragX / pageW
        if raw < 0 { return raw * 0.3 }
        if raw > 2 { return 2 + (raw - 2) * 0.3 }
        return raw
    }

    private func artPager(pageW: CGFloat, art: CGFloat) -> some View {
        let pos = livePos(pageW)
        // Cover: slides left while shrinking/fading into the record.
        let coverT = min(1, max(0, pos))
        // Record: comes in from the right on 0 -> 1, then stays put for 1 -> 2.
        let discOffset = pos < 1 ? (1 - pos) * pageW : 0
        let discT = min(1, max(0, 1 - pos))
        // Tonearm: swings in on 1 -> 2.
        let armT = min(1, max(0, pos - 1))
        return ZStack {
            VinylDisc(artwork: s.artwork, playing: playing, armAmount: armT)
                .frame(width: art, height: art)
                .scaleEffect(1 - 0.12 * discT)
                .opacity(Double(1 - 0.55 * discT))
                .offset(x: discOffset)
            ArtworkView(url: s.artwork, size: art, corner: 16)
                .opacity(hideCover ? 0 : 1)
                .shadow(color: Color.black.opacity(dark ? 0.45 : 0.22), radius: 22, x: 0, y: 12)
                .scaleEffect((playing ? 1.0 : 0.94) * (1 - 0.12 * coverT))
                .opacity(Double(1 - 0.75 * coverT))
                .offset(x: -pos * pageW)
                .animation(DockSpring.art, value: playing)
        }
        .frame(width: pageW, height: art + 24)
        .contentShape(Rectangle())
        .gesture(pagerGesture(pageW: pageW))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("artpager")
    }

    private func pagerGesture(pageW: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 8)
            .onChanged { v in
                if pagerAxis == nil {
                    pagerAxis = abs(v.translation.width) > abs(v.translation.height) ? .horizontal : .vertical
                }
                guard pagerAxis == .horizontal else { return }
                var t = Transaction()
                t.disablesAnimations = true
                withTransaction(t) { dragX = v.translation.width }
            }
            .onEnded { v in
                let axis = pagerAxis
                pagerAxis = nil
                guard axis == .horizontal else { return }
                let moved = v.translation.width
                let flung = v.predictedEndTranslation.width
                var target = page
                if moved < -pageW * 0.35 || flung < -pageW * 0.5 {
                    target = min(2, page + 1)
                } else if moved > pageW * 0.35 || flung > pageW * 0.5 {
                    target = max(0, page - 1)
                }
                if target != page { UISelectionFeedbackGenerator().selectionChanged() }
                withAnimation(PlayerSpring.page) {
                    page = target
                    dragX = 0
                }
            }
    }

    /// Dots follow the live page position during the swipe, not after it.
    private func pageDots(pageW: CGFloat) -> some View {
        let pos = livePos(pageW)
        return HStack(spacing: 6) {
            ForEach(0..<3, id: \.self) { i in
                let amount = max(0, 1 - abs(pos - CGFloat(i)))
                ZStack {
                    Capsule().fill(fg.opacity(0.4))
                    Capsule().fill(accent).opacity(Double(amount))
                }
                .frame(width: 8 + 12 * amount, height: 8)
                .padding(6)
                .contentShape(Rectangle())
                .onTapGesture {
                    UISelectionFeedbackGenerator().selectionChanged()
                    withAnimation(PlayerSpring.page) {
                        page = CGFloat(i)
                        dragX = 0
                    }
                }
                .accessibilityIdentifier("dot\(i)")
            }
        }
    }

    // MARK: Lyrics header

    private var lyricsHeader: some View {
        HStack(spacing: 12) {
            ArtworkView(url: s.artwork, size: 56, corner: 8)
            VStack(alignment: .leading, spacing: 2) {
                Text(s.title)
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(fg)
                    .lineLimit(1)
                Text(s.artist)
                    .font(.system(size: 14))
                    .foregroundStyle(fg2)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
    }

    // MARK: Background

    @ViewBuilder
    private var sheetBackground: some View {
        if !look.isDefault, let top = Color(hex: look.bgTop), let bottom = Color(hex: look.bgBottom) {
            // Colour theme: the theme's gradient with a soft artwork glow.
            ZStack {
                LinearGradient(colors: [top, bottom], startPoint: .top, endPoint: .bottom)
                Circle()
                    .fill(colors[0])
                    .frame(width: 460, height: 460)
                    .blur(radius: 120)
                    .offset(x: -130, y: -260)
                    .opacity(0.28)
                Circle()
                    .fill(accent)
                    .frame(width: 420, height: 420)
                    .blur(radius: 130)
                    .offset(x: 150, y: -120)
                    .opacity(0.22)
            }
        } else {
            defaultBackground
        }
    }

    private var defaultBackground: some View {
        ZStack {
            LinearGradient(
                colors: [colors[1], colors[2], Color(red: 0.05, green: 0.05, blue: 0.07)],
                startPoint: .top,
                endPoint: .bottom
            )
            Circle()
                .fill(colors[0])
                .frame(width: 460, height: 460)
                .blur(radius: 110)
                .offset(x: -130, y: -260)
            Circle()
                .fill(colors[1])
                .frame(width: 420, height: 420)
                .blur(radius: 110)
                .offset(x: 140, y: -140)
            if dark {
                Color.black.opacity(0.18)
            } else {
                LinearGradient(
                    colors: [Color.white.opacity(0.70), Color.white.opacity(0.88)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            }
        }
    }

    // MARK: Track info

    private var trackInfo: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(s.title)
                    .font(.system(size: 20, weight: .bold))
                    .tracking(-0.3)
                    .foregroundStyle(fg)
                    .lineLimit(1)
                    .accessibilityIdentifier("title")
                Text(s.artist)
                    .font(.system(size: 14, weight: .regular))
                    .foregroundStyle(fg2)
                    .lineLimit(1)
            }
            .opacity(hideTitle ? 0 : 1)
            .background(
                GeometryReader { g in
                    Color.clear.preference(key: PlayerTitleFrameKey.self, value: g.frame(in: .named("player")))
                }
            )
            Spacer(minLength: 0)
            Button {
                dockHaptic(.light)
                bridge.like()
            } label: {
                Image(systemName: s.liked ? "heart.fill" : "heart")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(s.liked ? accent : fg2)
                    .frame(width: 44, height: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(SpringPressStyle())
            .accessibilityLabel(s.liked ? "Remove from Liked Songs" : "Save to Liked Songs")
        }
    }

    // MARK: Controls

    private var controls: some View {
        VStack(spacing: 16) {
            ProgressScrubber(bridge: bridge, fg: fg, fg2: fg2, fill: look.isDefault ? fg.opacity(0.92) : accent)
                .opacity(Double(stage(0.6)))
                .offset(y: (1 - stage(0.6)) * 14)
            HStack(spacing: 0) {
                smallControl(icon: "shuffle", active: s.shuffle, id: "shuffle") { bridge.shuffle() }
                Spacer(minLength: 0)
                TransportButton(icon: "backward.end.fill", color: fg2, id: "previous", onTap: {
                    bridge.previousOrRestart()
                }, onScan: {
                    bridge.scan(by: -10_000)
                })
                Spacer(minLength: 0)
                Button {
                    dockHaptic(.medium)
                    bridge.togglePlay()
                } label: {
                    ZStack {
                        Circle().fill(accent).frame(width: 64, height: 64)
                        Image(systemName: "play.fill")
                            .font(.system(size: 24, weight: .bold))
                            .foregroundStyle(.white)
                            .offset(x: 1.5)
                            .opacity(playing ? 0 : 1)
                            .scaleEffect(playing ? 0.55 : 1)
                        Image(systemName: "pause.fill")
                            .font(.system(size: 24, weight: .bold))
                            .foregroundStyle(.white)
                            .opacity(playing ? 1 : 0)
                            .scaleEffect(playing ? 1 : 0.55)
                    }
                    .frame(width: 64, height: 64)
                    .animation(DockSpring.toggle, value: playing)
                    .contentShape(Circle())
                }
                .buttonStyle(SpringPressStyle())
                .accessibilityLabel(playing ? "Pause" : "Play")
                .accessibilityIdentifier("playpause")
                Spacer(minLength: 0)
                TransportButton(icon: "forward.end.fill", color: fg2, id: "next", onTap: {
                    bridge.next()
                }, onScan: {
                    bridge.scan(by: 10_000)
                })
                Spacer(minLength: 0)
                smallControl(
                    icon: s.repeatMode == "one" ? "repeat.1" : "repeat",
                    active: s.repeatMode != "off",
                    id: "repeat"
                ) { bridge.repeatMode() }
            }
            .padding(.horizontal, 10)
            .opacity(Double(stage(0.65)))
            .offset(y: (1 - stage(0.65)) * 14)
            HStack {
                Button {
                    dockHaptic(.light)
                    withAnimation(DockSpring.morph) { showLyrics.toggle() }
                } label: {
                    Image(systemName: showLyrics ? "quote.bubble.fill" : "quote.bubble")
                        .font(.system(size: 19, weight: .semibold))
                        .foregroundStyle(showLyrics ? fg : fg2)
                        .frame(width: 44, height: 44)
                        .background(Circle().fill(fg.opacity(showLyrics ? 0.16 : 0)))
                        .contentShape(Circle())
                }
                .buttonStyle(SpringPressStyle())
                .accessibilityLabel(showLyrics ? "Hide lyrics" : "Show lyrics")
                .accessibilityIdentifier("lyrics")
                Spacer()
            }
            .padding(.horizontal, 10)
            .opacity(Double(stage(0.7)))
            .offset(y: (1 - stage(0.7)) * 12)
        }
    }

    private func smallControl(
        icon: String,
        active: Bool,
        size: CGFloat = 20,
        id: String,
        action: @escaping () -> Void
    ) -> some View {
        Button {
            dockHaptic(.light)
            action()
        } label: {
            Image(systemName: icon)
                .font(.system(size: size, weight: .semibold))
                .foregroundStyle(active ? accent : fg2)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(SpringPressStyle())
        .accessibilityIdentifier(id)
    }

    private func loadColors(_ url: String) {
        ArtworkColorStore.shared.colors(for: url) { cols in
            if cols.count >= 3 { colors = cols }
        }
    }

    static func format(_ ms: Double) -> String {
        let total = Int(max(0, ms) / 1000)
        return String(format: "%d:%02d", total / 60, total % 60)
    }
}

// MARK: - Scrubber

/// Track + white pill thumb bound to the native playback clock. While the
/// finger is down the clock is ignored and the target time shows live; on
/// release the song seeks there and the clock takes over again.
struct ProgressScrubber: View {
    @ObservedObject var bridge: DockBridge
    let fg: Color
    let fg2: Color
    let fill: Color

    @State private var scrubbing = false
    @State private var scrubMs: Double = 0

    var body: some View {
        TimelineView(.animation(minimumInterval: nil, paused: !bridge.clock.playing || scrubbing)) { _ in
            content(now: bridge.clock.position())
        }
    }

    private var durationMs: Double {
        let d = bridge.clock.durationMs > 0 ? bridge.clock.durationMs : bridge.state.durationMs
        return max(d, 1)
    }

    private func content(now: Double) -> some View {
        let dur = durationMs
        let val = scrubbing ? min(max(scrubMs, 0), dur) : min(max(now, 0), dur)
        let frac = CGFloat(val / dur)
        let thumbW: CGFloat = scrubbing ? 34 : 26
        let thumbH: CGFloat = scrubbing ? 22 : 16
        let trackH: CGFloat = scrubbing ? 8 : 5
        return VStack(spacing: 4) {
            GeometryReader { g in
                let w = max(1, g.size.width)
                ZStack(alignment: .leading) {
                    Capsule().fill(fg.opacity(0.22)).frame(height: trackH)
                    Capsule().fill(fill).frame(width: max(trackH, w * frac), height: trackH)
                    Capsule()
                        .fill(Color.white)
                        .frame(width: thumbW, height: thumbH)
                        .shadow(color: Color.black.opacity(0.28), radius: 3, x: 0, y: 1)
                        .offset(x: min(max(0, w * frac - thumbW / 2), w - thumbW))
                }
                .frame(width: w, height: 30)
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { v in
                            if !scrubbing {
                                dockHaptic(.light)
                                withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { scrubbing = true }
                            }
                            scrubMs = Double(min(max(0, v.location.x / w), 1)) * dur
                        }
                        .onEnded { v in
                            let target = Double(min(max(0, v.location.x / w), 1)) * dur
                            scrubMs = target
                            bridge.seekLocal(target)
                            withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { scrubbing = false }
                        }
                )
            }
            .frame(height: 30)
            .accessibilityElement()
            .accessibilityIdentifier("scrubber")
            .accessibilityLabel("Song position")
            .accessibilityValue(FullScreenPlayer.format(val))
            HStack {
                Text(FullScreenPlayer.format(val))
                    .font(.system(size: 12, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(fg2)
                    .accessibilityIdentifier("elapsed")
                Spacer()
                Text("-" + FullScreenPlayer.format(max(0, dur - val)))
                    .font(.system(size: 12, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(fg2)
            }
        }
    }
}

// MARK: - Simulator UI test harness (DRIFIE_DOCK_DEMO=player)

/// Theme presets for the harness (values generated from src/lib/themes.ts).
struct DemoAppearance {
    let id: String
    let name: String
    let mode: String
    let accent: String
    let tint: String
    let lyric: String
    let bgTop: String
    let bgBottom: String
}

let demoAppearances: [DemoAppearance] = [
    DemoAppearance(id: "navy", name: "Deep Navy", mode: "dark", accent: "#4c7dd9", tint: "#22345e", lyric: "#aec5ee", bgTop: "#172645", bgBottom: "#080c18"),
    DemoAppearance(id: "burgundy", name: "Burgundy", mode: "dark", accent: "#a8475e", tint: "#4e1f2b", lyric: "#d8acb7", bgTop: "#33161d", bgBottom: "#11080a"),
    DemoAppearance(id: "forest", name: "Forest", mode: "dark", accent: "#4e9a6a", tint: "#22422f", lyric: "#afd2bc", bgTop: "#182f21", bgBottom: "#080f0b"),
    DemoAppearance(id: "copper", name: "Copper", mode: "dark", accent: "#b5733f", tint: "#52341d", lyric: "#dec0a9", bgTop: "#362416", bgBottom: "#110c09"),
    DemoAppearance(id: "sand", name: "Sand", mode: "light", accent: "#9c7a4e", tint: "#d9c7a8", lyric: "#755c3b", bgTop: "#e7ddce", bgBottom: "#f5f1e9"),
]

/// Real dock + mini player + full-screen player over a colourful mock page,
/// driven by DockBridge's demo engine instead of the web view. The page's
/// scroll offset feeds the dock merge exactly like the web layer does; the
/// theme chips and tint switch send the same "appearance" message as
/// Profile. Used by the EAS simulator test to record the acceptance video.
struct PlayerHarnessView: View {
    @StateObject private var bridge = DockBridge()

    private var look: DockAppearance { bridge.appearance }
    private var light: Bool { !look.isDefault && look.mode == "light" }
    private var ink: Color { light ? DockPalette.ink : .white }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text("Listen Now")
                    .font(.system(size: 34, weight: .bold))
                    .foregroundStyle(ink)
                    .padding(.top, 70)
                themeControls
                ForEach(0..<14, id: \.self) { i in
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .fill(
                            LinearGradient(
                                colors: [
                                    Color(hue: Double(i) / 14, saturation: 0.55, brightness: 0.8),
                                    Color(hue: Double(i) / 14 + 0.08, saturation: 0.65, brightness: 0.5),
                                ],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            )
                        )
                        .frame(height: 110)
                        .overlay(alignment: .bottomLeading) {
                            Text("Mix \(i + 1)")
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(.white)
                                .padding(12)
                        }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 220)
        }
        .modifier(ScrollFeed(bridge: bridge))
        .accessibilityIdentifier("page")
        .background(pageBackground.ignoresSafeArea())
        .ignoresSafeArea()
        .onAppear {
            bridge.startDemoPlayer()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
                if #available(iOS 26.0, *) {
                    SystemTabDockOverlay.shared.install(bridge: bridge, scene: scene)
                } else {
                    DockOverlay.shared.install(bridge: bridge, scene: scene)
                }
            }
        }
    }

    @ViewBuilder
    private var pageBackground: some View {
        if !look.isDefault, let top = Color(hex: look.bgTop), let bottom = Color(hex: look.bgBottom) {
            LinearGradient(colors: [top, bottom], startPoint: .top, endPoint: .bottom)
        } else {
            Color.black
        }
    }

    private var themeControls: some View {
        VStack(alignment: .leading, spacing: 10) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    chip("Drifie", id: "theme-default", selected: look.isDefault) { setTheme(nil) }
                    ForEach(demoAppearances, id: \.id) { a in
                        chip(a.name, id: "theme-\(a.id)", selected: look.theme == a.id) { setTheme(a) }
                    }
                }
            }
            chip(look.glassTint > 0.5 ? "Tinted glass: ON" : "Tinted glass: OFF", id: "tint-toggle", selected: look.glassTint > 0.5) {
                var m: [String: Any] = currentMessage()
                m["glassTint"] = look.glassTint > 0.5 ? 0.0 : 1.0
                bridge.receiveForTest(m)
            }
        }
    }

    private func chip(_ title: String, id: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(selected ? Color.white : ink)
                .padding(.horizontal, 12)
                .frame(height: 32)
                .background(Capsule().fill(selected ? look.accentColor : ink.opacity(0.12)))
        }
        .accessibilityIdentifier(id)
    }

    private func currentMessage() -> [String: Any] {
        if let a = demoAppearances.first(where: { $0.id == look.theme }) { return message(a) }
        return ["kind": "appearance", "theme": "default", "isDefault": true, "glassTint": look.glassTint]
    }

    private func message(_ a: DemoAppearance) -> [String: Any] {
        [
            "kind": "appearance", "theme": a.id, "isDefault": false, "mode": a.mode,
            "accent": a.accent, "tint": a.tint, "lyric": a.lyric,
            "bgTop": a.bgTop, "bgBottom": a.bgBottom, "glassTint": look.glassTint,
        ]
    }

    private func setTheme(_ a: DemoAppearance?) {
        if let a = a {
            bridge.receiveForTest(message(a))
            bridge.state.theme = a.mode
        } else {
            bridge.receiveForTest(["kind": "appearance", "theme": "default", "isDefault": true, "glassTint": look.glassTint])
            bridge.state.theme = "dark"
        }
    }
}

/// Page scroll offset -> dock (same signal the web layer posts).
struct ScrollFeed: ViewModifier {
    let bridge: DockBridge

    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.onScrollGeometryChange(for: CGFloat.self) { geo in
                geo.contentOffset.y + geo.contentInsets.top
            } action: { _, y in
                bridge.onScroll?(max(0, y))
            }
        } else {
            content
        }
    }
}

// MARK: - Transport button (previous / next)

/// Tap = skip (previous restarts after 3 s). Hold >= 0.45 s = scan by
/// +/-10 s, repeating every 0.5 s while held, song keeps playing. Both come
/// from ONE gesture, so a tap and a long press can never fire together.
struct TransportButton: View {
    let icon: String
    let color: Color
    let id: String
    let onTap: () -> Void
    let onScan: () -> Void

    @State private var pressed = false
    @State private var scanned = false
    @State private var timer: Timer?

    var body: some View {
        Image(systemName: icon)
            .font(.system(size: 22, weight: .semibold))
            .foregroundStyle(color)
            .frame(width: 44, height: 44)
            .scaleEffect(pressed ? 0.86 : 1)
            .animation(pressed ? DockSpring.pressDown : DockSpring.press, value: pressed)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in
                        guard !pressed else { return }
                        pressed = true
                        scanned = false
                        dockHaptic(.light)
                        startHoldTimer()
                    }
                    .onEnded { _ in
                        let wasScan = scanned
                        stopTimer()
                        pressed = false
                        if !wasScan { onTap() }
                    }
            )
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(id == "next" ? "Next" : "Previous")
            .accessibilityIdentifier(id)
            .accessibilityAction { onTap() }
            .onDisappear { stopTimer() }
    }

    private func startHoldTimer() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 0.45, repeats: false) { _ in
            scanned = true
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            onScan()
            timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in onScan() }
        }
    }

    private func stopTimer() {
        timer?.invalidate()
        timer = nil
    }
}


/// Title block frame inside the full player (for the open/close morph).
struct PlayerTitleFrameKey: PreferenceKey {
    static var defaultValue: CGRect = .zero
    static func reduce(value: inout CGRect, nextValue: () -> CGRect) {
        let n = nextValue()
        if n != .zero { value = n }
    }
}
