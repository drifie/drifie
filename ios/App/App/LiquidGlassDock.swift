import SwiftUI
import UIKit

// Native SwiftUI Liquid Glass bottom bar (Apple Music style).
//
// Expanded: mini-player glass pill above a floating glass tab capsule (4 tabs,
// icon over label) with a lighter glass highlight capsule that slides between
// tabs with matchedGeometryEffect.
// Collapsed (scrolling down, mini-player present): Home glass circle (left) +
// compact mini-player (artwork + title + play/pause) + Search glass circle
// (right). Without a track the tab pill simply shrinks to icons only.
// Every shape change runs through one spring (response 0.45, damping 0.82).
// Tapping the mini player morphs the artwork into a full-screen player with a
// blurred gradient sampled from the artwork and finger-following drag dismiss.

enum DockSpring {
    static let morph = Animation.spring(response: 0.45, dampingFraction: 0.82)
    static let press = Animation.spring(response: 0.3, dampingFraction: 0.6)
    static let pressDown = Animation.spring(response: 0.22, dampingFraction: 1.0)
    static let art = Animation.spring(response: 0.4, dampingFraction: 0.7)
    static let toggle = Animation.spring(response: 0.25, dampingFraction: 0.8)
    static let bounce = Animation.spring(response: 0.3, dampingFraction: 0.6)
}

func dockHaptic(_ style: UIImpactFeedbackGenerator.FeedbackStyle = .light) {
    if style == .light {
        let g = UIImpactFeedbackGenerator(style: .light)
        g.impactOccurred(intensity: 0.75)
        g.prepare()
    } else {
        UIImpactFeedbackGenerator(style: style).impactOccurred()
    }
}

enum DockSafeArea {
    /// Real device / simulator safe area insets. The dock overlay fills the whole window
    /// (the web view behind it ignores the safe area), so the bar and the player pad themselves.
    static var insets: UIEdgeInsets {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first
        let window = scene?.keyWindow ?? scene?.windows.first(where: { $0.isKeyWindow }) ?? scene?.windows.first
        if let w = window, w.safeAreaInsets.top > 0 || w.safeAreaInsets.bottom > 0 {
            return w.safeAreaInsets
        }
        return UIEdgeInsets(top: 47, left: 0, bottom: 34, right: 0)
    }
}

enum DockPalette {
    static let ink = Color(red: 17 / 255, green: 18 / 255, blue: 20 / 255)
    static let gray = Color(red: 106 / 255, green: 112 / 255, blue: 124 / 255)
    static let accent = Color(red: 0, green: 102 / 255, blue: 1)
    static func primary(_ dark: Bool) -> Color { dark ? .white : ink }
    static func secondary(_ dark: Bool) -> Color { dark ? Color(white: 0.62) : gray }
    static func glassTint(_ dark: Bool) -> Color {
        dark ? Color(red: 30 / 255, green: 30 / 255, blue: 34 / 255).opacity(0.40) : Color.white.opacity(0.30)
    }
    static func glassEdge(_ dark: Bool) -> Color {
        dark ? Color.white.opacity(0.15) : Color.white.opacity(0.72)
    }
    static func shadow(_ dark: Bool) -> Color {
        dark ? Color.black.opacity(0.48) : Color(red: 0.16, green: 0.14, blue: 0.12).opacity(0.16)
    }
    static func highlightFill(_ dark: Bool) -> Color {
        dark ? Color.white.opacity(0.16) : Color.white.opacity(0.92)
    }
    static func highlightEdge(_ dark: Bool) -> Color {
        dark ? Color.white.opacity(0.22) : Color.white.opacity(0.95)
    }
}

/// Floating glass capsule: thin ultraThinMaterial + tint, 0.5pt white border (0.15 in dark) and a soft shadow.
struct DockGlass: View {
    let cornerRadius: CGFloat
    let isDark: Bool

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        shape
            .fill(.ultraThinMaterial)
            .overlay(shape.fill(DockPalette.glassTint(isDark)))
            .overlay(shape.strokeBorder(DockPalette.glassEdge(isDark), lineWidth: 0.5))
            .shadow(color: DockPalette.shadow(isDark), radius: 18, x: 0, y: 10)
            .shadow(color: Color.black.opacity(isDark ? 0.25 : 0.06), radius: 4, x: 0, y: 2)
    }
}

/// Press scale 0.92 while held, springs back to 1.0 on release (response 0.3, damping 0.6).
struct SpringPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.92 : 1)
            .animation(configuration.isPressed ? DockSpring.pressDown : DockSpring.press, value: configuration.isPressed)
    }
}

/// Next button: glyph slides 4pt right on press and springs back, button scales 0.92.
struct NextGlyphStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .offset(x: configuration.isPressed ? 4 : 0)
            .scaleEffect(configuration.isPressed ? 0.92 : 1)
            .animation(configuration.isPressed ? DockSpring.pressDown : DockSpring.press, value: configuration.isPressed)
    }
}

struct DockTab: Identifiable {
    let id: Int
    let label: String
    let icon: String
}

let dockTabs: [DockTab] = [
    DockTab(id: 0, label: "Home", icon: "house.fill"),
    DockTab(id: 1, label: "Search", icon: "magnifyingglass"),
    DockTab(id: 2, label: "Jam", icon: "person.2.fill"),
    DockTab(id: 3, label: "Library", icon: "square.stack.fill"),
]

/// 40x40 (or larger) artwork with rounded corners; gradient + note placeholder while loading / offline.
struct ArtworkView: View {
    let url: String
    let size: CGFloat
    let corner: CGFloat
    @State private var image: UIImage?

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
            } else {
                let fb = ArtworkColorStore.fallback(for: url.isEmpty ? "drifie" : url)
                LinearGradient(colors: [fb[0], fb[2]], startPoint: .topLeading, endPoint: .bottomTrailing)
                    .overlay(
                        Image(systemName: "music.note")
                            .font(.system(size: max(12, size * 0.36), weight: .bold))
                            .foregroundStyle(.white.opacity(0.88))
                    )
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
        .task(id: url) { await load() }
    }

    @MainActor
    private func load() async {
        guard !url.isEmpty, let u = URL(string: url) else {
            image = nil
            return
        }
        if let cached = ArtworkImageCache.shared.object(forKey: url as NSString) {
            image = cached
            return
        }
        if let (data, _) = try? await URLSession.shared.data(from: u), let img = UIImage(data: data) {
            ArtworkImageCache.shared.setObject(img, forKey: url as NSString)
            image = img
        } else {
            image = nil
        }
    }
}

/// Play <-> Pause crossfade + scale morph (0.25s spring). Optional glass circle behind it.
struct PlayPauseIconButton: View {
    let playing: Bool
    let size: CGFloat
    let iconSize: CGFloat
    let isDark: Bool
    let glass: Bool
    let action: () -> Void

    var body: some View {
        Button {
            dockHaptic(.light)
            action()
        } label: {
            ZStack {
                if glass {
                    Circle()
                        .fill(.ultraThinMaterial)
                        .overlay(Circle().fill(Color.white.opacity(isDark ? 0.06 : 0.35)))
                        .overlay(Circle().strokeBorder(DockPalette.glassEdge(isDark), lineWidth: 0.5))
                }
                Image(systemName: "play.fill")
                    .font(.system(size: iconSize, weight: .bold))
                    .offset(x: iconSize * 0.06)
                    .opacity(playing ? 0 : 1)
                    .scaleEffect(playing ? 0.55 : 1)
                Image(systemName: "pause.fill")
                    .font(.system(size: iconSize, weight: .bold))
                    .opacity(playing ? 1 : 0)
                    .scaleEffect(playing ? 1 : 0.55)
            }
            .frame(width: size, height: size)
            .foregroundStyle(DockPalette.primary(isDark))
            .animation(DockSpring.toggle, value: playing)
            .contentShape(Circle())
        }
        .buttonStyle(SpringPressStyle())
    }
}

// MARK: - The dock

struct LiquidGlassDock: View {
    @ObservedObject var bridge: DockBridge
    private let demoMin: Bool?

    @Namespace private var ns
    @State private var playerOpen: Bool
    @State private var bounceTab: Int?
    @State private var bounceScale: CGFloat = 1
    @State private var trackSlide: CGFloat = 0
    @State private var trackFade: Double = 1

    init(bridge: DockBridge, demoMin: Bool? = nil, demoPlayerOpen: Bool = false) {
        self.bridge = bridge
        self.demoMin = demoMin
        _playerOpen = State(initialValue: demoPlayerOpen)
    }

    private var s: DockState { bridge.state }
    private var dark: Bool { s.isDark }

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 768
            let min = demoMin ?? s.min
            let collapsed = min && s.hasTrack
            let compact = min && !s.hasTrack
            ZStack(alignment: .bottom) {
                if !wide && !s.hidden {
                    dock(collapsed: collapsed, compact: compact)
                        .padding(.horizontal, 16)
                        // 8pt gap above the home indicator: safe-area bottom + 8.
                        .padding(.bottom, DockSafeArea.insets.bottom + 8)
                        .frame(maxWidth: .infinity, alignment: .bottom)
                        .transition(.opacity)
                }
                if playerOpen && s.hasTrack && !wide {
                    FullScreenPlayer(bridge: bridge, ns: ns, onClose: { closePlayer() })
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .transition(.opacity)
                        .zIndex(10)
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .bottom)
            .onChange(of: s.hasTrack) { has in
                if !has && playerOpen { closePlayer() }
            }
            .onChange(of: s.trackKey) { _ in
                // Track change: the new art + title slide in from the left with a fade.
                guard s.hasTrack else { return }
                var reset = Transaction()
                reset.animation = nil
                withTransaction(reset) {
                    trackSlide = -18
                    trackFade = 0
                }
                DispatchQueue.main.async {
                    withAnimation(DockSpring.art) {
                        trackSlide = 0
                        trackFade = 1
                    }
                }
            }
        }
    }

    // MARK: Dock shapes

    @ViewBuilder
    private func dock(collapsed: Bool, compact: Bool) -> some View {
        Group {
            if collapsed {
                collapsedRow
            } else {
                VStack(spacing: 8) {
                    if s.hasTrack {
                        expandedMini
                    }
                    if compact {
                        tabPill(compact: true)
                    } else {
                        tabPill(compact: false)
                    }
                }
            }
        }
        .animation(DockSpring.morph, value: collapsed)
        .animation(DockSpring.morph, value: compact)
        .animation(DockSpring.morph, value: s.hasTrack)
    }

    // Expanded: floating mini-player pill above the tab capsule.
    private var expandedMini: some View {
        HStack(spacing: 0) {
            Button {
                dockHaptic(.light)
                openPlayer()
            } label: {
                HStack(spacing: 10) {
                    miniArtwork
                    VStack(alignment: .leading, spacing: 0) {
                        Text(s.title)
                            .font(.system(size: 14, weight: .bold))
                            .tracking(-0.1)
                            .foregroundStyle(DockPalette.primary(dark))
                            .lineLimit(1)
                            .matchedGeometryEffect(id: "miniTitle", in: ns)
                        Text(s.artist)
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(DockPalette.secondary(dark))
                            .lineLimit(1)
                            .transition(.opacity.combined(with: .scale(scale: 0.9, anchor: .leading)))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .clipped()
                }
                .offset(x: trackSlide)
                .opacity(trackFade)
                .contentShape(Rectangle())
            }
            .buttonStyle(SpringPressStyle())

            PlayPauseIconButton(playing: s.playing, size: 40, iconSize: 18, isDark: dark, glass: true) {
                bridge.togglePlay()
            }
            .matchedGeometryEffect(id: "miniPlay", in: ns)

            Button {
                dockHaptic(.light)
                bridge.next()
            } label: {
                Image(systemName: "forward.end.fill")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(DockPalette.primary(dark))
                    .frame(width: 40, height: 40)
                    .contentShape(Circle())
            }
            .buttonStyle(NextGlyphStyle())
            .disabled(!s.canNext)
            .opacity(s.canNext ? 1 : 0.4)
        }
        .padding(8)
        .frame(height: 56)
        .background(
            DockGlass(cornerRadius: 28, isDark: dark)
                .matchedGeometryEffect(id: "miniBg", in: ns)
        )
    }

    @ViewBuilder
    private var miniArtwork: some View {
        if playerOpen {
            Color.clear.frame(width: 40, height: 40)
        } else {
            ArtworkView(url: s.artwork, size: 40, corner: 8)
                .scaleEffect(s.playing ? 1.0 : 0.92)
                .animation(DockSpring.art, value: s.playing)
                .matchedGeometryEffect(id: "artwork", in: ns)
        }
    }

    // Collapsed: Home circle + compact mini-player (art + title + play/pause) + Search circle.
    private var collapsedRow: some View {
        HStack(spacing: 8) {
            circleButton(icon: "house.fill", anchorId: "homeCircle") { selectTab(0) }
            Button {
                dockHaptic(.light)
                openPlayer()
            } label: {
                HStack(spacing: 8) {
                    miniArtwork
                    Text(s.title)
                        .font(.system(size: 14, weight: .bold))
                        .tracking(-0.1)
                        .foregroundStyle(DockPalette.primary(dark))
                        .lineLimit(1)
                        .matchedGeometryEffect(id: "miniTitle", in: ns)
                    Spacer(minLength: 0)
                }
                .offset(x: trackSlide)
                .opacity(trackFade)
                .contentShape(Rectangle())
            }
            .buttonStyle(SpringPressStyle())
            .frame(maxWidth: .infinity)
            .padding(.leading, 8)

            PlayPauseIconButton(playing: s.playing, size: 40, iconSize: 18, isDark: dark, glass: true) {
                bridge.togglePlay()
            }
            .matchedGeometryEffect(id: "miniPlay", in: ns)

            circleButton(icon: "magnifyingglass", anchorId: "searchCircle") { selectTab(1) }
        }
        .frame(height: 56)
        .background(
            DockGlass(cornerRadius: 28, isDark: dark)
                .matchedGeometryEffect(id: "miniBg", in: ns)
                .padding(.horizontal, 64)
        )
    }

    private func circleButton(icon: String, anchorId: String, action: @escaping () -> Void) -> some View {
        Button {
            dockHaptic(.light)
            action()
        } label: {
            Image(systemName: icon)
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(DockPalette.primary(dark))
                .frame(width: 56, height: 56)
                .background(DockGlass(cornerRadius: 28, isDark: dark))
                .contentShape(Circle())
                .matchedGeometryEffect(id: anchorId, in: ns)
        }
        .buttonStyle(SpringPressStyle())
    }

    // Tab pill: 4 tabs, icon over label; highlight capsule slides with matchedGeometryEffect.
    private func tabPill(compact: Bool) -> some View {
        HStack(spacing: 0) {
            ForEach(dockTabs) { tab in
                let selected = s.activeTab == tab.id
                Button {
                    dockHaptic(.light)
                    bounce(tab.id)
                    selectTab(tab.id)
                } label: {
                    VStack(spacing: 2) {
                        Image(systemName: tab.icon)
                            .font(.system(size: 20, weight: .semibold))
                            .frame(height: 24)
                            .scaleEffect(bounceTab == tab.id ? bounceScale : 1.0)
                        if !compact {
                            Text(tab.label)
                                .font(.system(size: 10.5, weight: .semibold))
                                .tracking(0.1)
                                .lineLimit(1)
                                .transition(.opacity.combined(with: .scale(scale: 0.7)))
                        }
                    }
                    .frame(width: compact ? 58 : 70, height: compact ? 44 : 52)
                    .foregroundStyle(selected ? DockPalette.primary(dark) : DockPalette.secondary(dark))
                    .background {
                        if selected {
                            Capsule(style: .continuous)
                                .fill(DockPalette.highlightFill(dark))
                                .overlay(
                                    Capsule(style: .continuous)
                                        .strokeBorder(DockPalette.highlightEdge(dark), lineWidth: 0.5)
                                )
                                .shadow(color: Color.black.opacity(dark ? 0.25 : 0.10), radius: 6, x: 0, y: 2)
                                .matchedGeometryEffect(id: "tabHighlight", in: ns)
                        }
                    }
                    .background(alignment: .center) {
                        // Morph anchors: the collapsed Home / Search circles grow out of these tab slots.
                        if !compact && (tab.id == 0 || tab.id == 1) {
                            Color.clear
                                .frame(width: 56, height: 52)
                                .matchedGeometryEffect(id: tab.id == 0 ? "homeCircle" : "searchCircle", in: ns)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(SpringPressStyle())
            }
        }
        .padding(.horizontal, compact ? 4 : 5)
        .frame(height: compact ? 52 : 62)
        .background(
            DockGlass(cornerRadius: compact ? 26 : 31, isDark: dark)
                .matchedGeometryEffect(id: "tabPillBg", in: ns)
        )
        .animation(DockSpring.morph, value: s.activeTab)
        .animation(DockSpring.morph, value: compact)
    }

    // MARK: Actions

    private func selectTab(_ idx: Int) {
        if demoMin != nil { return }
        bridge.selectTab(idx)
    }

    private func openPlayer() {
        guard !playerOpen else { return }
        withAnimation(DockSpring.art) {
            playerOpen = true
        }
    }

    private func closePlayer() {
        withAnimation(DockSpring.art) {
            playerOpen = false
        }
    }

    /// Icon bounce on the newly selected tab: 1.0 -> 1.15 -> 1.0.
    private func bounce(_ idx: Int) {
        bounceTab = idx
        bounceScale = 1.0
        withAnimation(DockSpring.bounce) { bounceScale = 1.15 }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.16) {
            withAnimation(DockSpring.bounce) { bounceScale = 1.0 }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.42) {
            if bounceTab == idx { bounceTab = nil }
        }
    }
}

// MARK: - Full-screen player

struct FullScreenPlayer: View {
    @ObservedObject var bridge: DockBridge
    let ns: Namespace.ID
    let onClose: () -> Void

    @State private var dragY: CGFloat = 0
    @State private var colors: [Color] = ArtworkColorStore.fallback(for: "drifie")
    @State private var scrubbing = false
    @State private var scrubMs: Double = 0

    private var s: DockState { bridge.state }
    private var dark: Bool { s.isDark }
    private var fg: Color { dark ? .white : DockPalette.ink }
    private var fg2: Color { dark ? Color.white.opacity(0.62) : DockPalette.gray }

    var body: some View {
        GeometryReader { geo in
            let artSize = min(geo.size.width - 48, 340)
            ZStack(alignment: .top) {
                VStack(spacing: 0) {
                    VStack(spacing: 14) {
                        header
                        ArtworkView(url: s.artwork, size: artSize, corner: 16)
                            .shadow(color: Color.black.opacity(dark ? 0.5 : 0.22), radius: 24, x: 0, y: 14)
                            .scaleEffect(s.playing ? 1.0 : 0.94)
                            .animation(DockSpring.art, value: s.playing)
                            .matchedGeometryEffect(id: "artwork", in: ns)
                        pageDots
                    }
                    .contentShape(Rectangle())
                    .gesture(dragGesture(screenHeight: screenHeight))

                    Spacer(minLength: 10)

                    trackInfo
                        .padding(.top, 4)

                    Spacer(minLength: 10)

                    controls
                }
                .padding(.horizontal, 24)
                .padding(.top, DockSafeArea.insets.top + 8)
                .padding(.bottom, DockSafeArea.insets.bottom + 14)
                .offset(y: max(0, dragY))
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
            .background(
                sheetBackground
                    .ignoresSafeArea()
                    .opacity(max(0.15, 1 - Double(max(0, dragY)) / 600.0))
            )
        }
        .onAppear { loadColors(s.artwork) }
        .onChange(of: s.artwork) { url in loadColors(url) }
    }

    private var screenHeight: CGFloat {
        UIScreen.main.bounds.height > 0 ? UIScreen.main.bounds.height : 852
    }

    private var sheetBackground: some View {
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

    private var header: some View {
        ZStack {
            HStack {
                Button {
                    dockHaptic(.light)
                    onClose()
                } label: {
                    Image(systemName: "chevron.down")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(fg)
                        .frame(width: 40, height: 40)
                        .background(
                            Circle()
                                .fill(.ultraThinMaterial)
                                .overlay(Circle().strokeBorder(glassEdge, lineWidth: 0.5))
                        )
                        .frame(width: 44, height: 44)
                        .contentShape(Circle())
                }
                .buttonStyle(SpringPressStyle())
                .accessibilityLabel("Close player")
                Spacer()
                Button {
                    dockHaptic(.light)
                    onClose()
                } label: {
                    Text("Done")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(fg)
                        .padding(.horizontal, 16)
                        .frame(height: 36)
                        .background(
                            Capsule()
                                .fill(.ultraThinMaterial)
                                .overlay(Capsule().strokeBorder(glassEdge, lineWidth: 0.5))
                        )
                }
                .buttonStyle(SpringPressStyle())
            }
            VStack(spacing: 1) {
                Text("Playing from drifie")
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(fg2)
                Text(s.title)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(fg)
                    .lineLimit(1)
            }
            .padding(.horizontal, 96)
            .allowsHitTesting(false)
        }
        .frame(height: 44)
    }

    private var glassEdge: Color {
        dark ? Color.white.opacity(0.15) : Color.black.opacity(0.08)
    }

    private var pageDots: some View {
        HStack(spacing: 6) {
            Capsule().fill(DockPalette.accent).frame(width: 20, height: 8)
            Circle().fill(fg.opacity(0.4)).frame(width: 8, height: 8)
            Circle().fill(fg.opacity(0.4)).frame(width: 8, height: 8)
        }
        .allowsHitTesting(false)
    }

    private var trackInfo: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(s.title)
                    .font(.system(size: 20, weight: .bold))
                    .tracking(-0.3)
                    .foregroundStyle(fg)
                    .lineLimit(1)
                Text(s.artist)
                    .font(.system(size: 14, weight: .regular))
                    .foregroundStyle(fg2)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            Button {
                dockHaptic(.light)
                bridge.like()
            } label: {
                Image(systemName: s.liked ? "heart.fill" : "heart")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(s.liked ? DockPalette.accent : fg2)
                    .frame(width: 44, height: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(SpringPressStyle())
            .accessibilityLabel(s.liked ? "Remove from Liked Songs" : "Save to Liked Songs")
        }
    }

    private var controls: some View {
        VStack(spacing: 16) {
            progressBar
            HStack(spacing: 0) {
                smallControl(icon: "shuffle", active: s.shuffle) { bridge.shuffle() }
                Spacer(minLength: 0)
                smallControl(icon: "backward.end.fill", active: false, size: 22) { bridge.prev() }
                Spacer(minLength: 0)
                Button {
                    dockHaptic(.medium)
                    bridge.togglePlay()
                } label: {
                    ZStack {
                        Circle().fill(DockPalette.accent).frame(width: 64, height: 64)
                        Image(systemName: "play.fill")
                            .font(.system(size: 24, weight: .bold))
                            .foregroundStyle(.white)
                            .offset(x: 1.5)
                            .opacity(s.playing ? 0 : 1)
                            .scaleEffect(s.playing ? 0.55 : 1)
                        Image(systemName: "pause.fill")
                            .font(.system(size: 24, weight: .bold))
                            .foregroundStyle(.white)
                            .opacity(s.playing ? 1 : 0)
                            .scaleEffect(s.playing ? 1 : 0.55)
                    }
                    .frame(width: 64, height: 64)
                    .animation(DockSpring.toggle, value: s.playing)
                    .contentShape(Circle())
                }
                .buttonStyle(SpringPressStyle())
                .accessibilityLabel(s.playing ? "Pause" : "Play")
                Spacer(minLength: 0)
                smallControl(icon: "forward.end.fill", active: false, size: 22) { bridge.next() }
                Spacer(minLength: 0)
                smallControl(icon: s.repeatMode == "one" ? "repeat.1" : "repeat", active: s.repeatMode != "off") { bridge.repeatMode() }
            }
            .padding(.horizontal, 10)
        }
    }

    private func smallControl(icon: String, active: Bool, size: CGFloat = 20, action: @escaping () -> Void) -> some View {
        Button {
            dockHaptic(.light)
            action()
        } label: {
            Image(systemName: icon)
                .font(.system(size: size, weight: .semibold))
                .foregroundStyle(active ? DockPalette.accent : fg2)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(SpringPressStyle())
    }

    private var progressBar: some View {
        let dur = max(s.durationMs, 1)
        let val = scrubbing ? min(max(scrubMs, 0), dur) : min(max(s.progressMs, 0), dur)
        return VStack(spacing: 2) {
            Slider(
                value: Binding(
                    get: { val },
                    set: { v in
                        if !scrubbing { scrubbing = true }
                        scrubMs = v
                    }
                ),
                in: 0...dur,
                onEditingChanged: { editing in
                    if editing {
                        scrubbing = true
                        scrubMs = val
                    } else if scrubbing {
                        scrubbing = false
                        bridge.seek(scrubMs)
                    }
                }
            )
            .tint(fg.opacity(0.92))
            HStack {
                Text(Self.format(val))
                    .font(.system(size: 12, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(fg2)
                Spacer()
                Text(Self.format(dur))
                    .font(.system(size: 12, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(fg2)
            }
        }
    }

    /// Finger-following swipe down: past half the screen dismisses, otherwise springs back.
    private func dragGesture(screenHeight H: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 5)
            .onChanged { v in
                if v.translation.height > 0 {
                    dragY = v.translation.height
                }
            }
            .onEnded { v in
                let dy = v.translation.height
                if dy > H * 0.5 || (dy > H * 0.3 && v.predictedEndTranslation.height > H * 0.75) {
                    withAnimation(DockSpring.morph) { dragY = H }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.22) {
                        dragY = 0
                        onClose()
                    }
                } else {
                    withAnimation(DockSpring.morph) { dragY = 0 }
                }
            }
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

// MARK: - Simulator demo / UI-test harness

/// Launched with `DRIFIE_DOCK_DEMO` (static | collapsed | notrack | sheet | light | paused) the app shows the
/// native dock over a mock page instead of the web view, so a simulator can screenshot each state.
struct DockDemoView: View {
    let mode: String
    @StateObject private var bridge = DockBridge()

    private var dark: Bool { mode != "light" }

    var body: some View {
        ZStack {
            demoPage
            LiquidGlassDock(
                bridge: bridge,
                demoMin: mode == "collapsed" ? true : (mode == "notrack" ? false : nil),
                demoPlayerOpen: mode == "sheet"
            )
        }
        .preferredColorScheme(dark ? .dark : .light)
        .onAppear { configure() }
    }

    private func configure() {
        var s = DockState()
        s.theme = dark ? "dark" : "light"
        s.activeTab = 0
        if mode != "notrack" {
            s.hasTrack = true
            s.trackId = "demo-rajneeti"
            s.title = "Rajneeti"
            s.artist = "Cheema Y"
            s.artwork = "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?auto=format&fit=crop&w=800&q=80"
            s.playing = mode != "paused"
            s.progressMs = 41_000
            s.durationMs = 89_000
            s.min = mode == "collapsed"
            s.canNext = true
        }
        bridge.demo = true
        bridge.state = s
    }

    private var demoPage: some View {
        ZStack {
            (dark ? Color(red: 0.055, green: 0.059, blue: 0.071) : Color(red: 0.965, green: 0.961, blue: 0.945))
                .ignoresSafeArea()
            VStack(alignment: .leading, spacing: 14) {
                Text("Listen Now")
                    .font(.system(size: 34, weight: .bold))
                    .foregroundStyle(DockPalette.primary(dark))
                    .padding(.top, DockSafeArea.insets.top + 12)
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(dark ? Color.white.opacity(0.07) : Color.white)
                    .frame(height: 64)
                    .overlay(alignment: .leading) {
                        HStack(spacing: 12) {
                            Circle().fill(Color.blue.opacity(0.8)).frame(width: 36, height: 36)
                            Text("Start or join a jam")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(DockPalette.primary(dark))
                        }
                        .padding(.horizontal, 14)
                    }
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(dark ? Color.white.opacity(0.07) : Color.white)
                    .frame(height: 56)
                    .overlay(alignment: .leading) {
                        Text("What do you want to play?")
                            .font(.system(size: 16))
                            .foregroundStyle(DockPalette.secondary(dark))
                            .padding(.horizontal, 14)
                    }
                Text("Recently Played")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(DockPalette.primary(dark))
                    .padding(.top, 8)
                HStack(spacing: 14) {
                    ForEach(0..<3, id: \.self) { i in
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(
                                [
                                    Color(red: 0.16, green: 0.42, blue: 0.36),
                                    Color(red: 0.78, green: 0.25, blue: 0.30),
                                    Color(red: 0.24, green: 0.36, blue: 0.62),
                                ][i]
                            )
                            .frame(width: 106, height: 106)
                    }
                }
                Text("Most Listened")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(DockPalette.primary(dark))
                    .padding(.top, 8)
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(dark ? Color.white.opacity(0.07) : Color.white)
                    .frame(height: 150)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 20)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}
