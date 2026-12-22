import SwiftUI
import UIKit

// Native SwiftUI Liquid Glass bottom bar (Apple Music style).
//
// Expanded: mini-player pill above a floating tab pill (4 tabs, icon over
// label) with a lighter glass highlight capsule that slides between tabs.
// Collapsed (scrolling down, mini-player present): Home glass circle (left) +
// compact mini-player (artwork + title + play/pause) + Search glass circle
// (right). Without a track the tab pill simply shrinks to icons only.
//
// iOS 26: real Liquid Glass — .glassEffect(.regular.interactive(), in: Capsule())
// on the mini-player pill, the tab pill and the circles, all inside one
// GlassEffectContainer with .glassEffectID morphing. Older iOS falls back to
// an ultraThinMaterial capsule with a subtle white edge highlight.
//
// Mini-player pill: always visible whenever a track is loaded (playing or
// paused), above the tab bar, on every tab. It only hides while the full
// Now Playing screen is open. DragGesture(minimumDistance: 0) on the whole
// pill: drag up pulls Now Playing up 1:1 with the finger, drag down on Now
// Playing collapses it back, release snaps with spring(0.35, 0.85). Tap opens
// Now Playing. Play/pause and next stay real buttons (drag ignores touches
// that start on them).

enum DockSpring {
    static let morph = Animation.spring(response: 0.45, dampingFraction: 0.82)
    /// Tab highlight slide (matchedGeometryEffect capsule between tabs).
    static let highlight = Animation.spring(response: 0.4, dampingFraction: 0.8)
    /// Pill drag release snap + Now Playing open/close spring.
    static let snap = Animation.spring(response: 0.35, dampingFraction: 0.85)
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
    static func glassEdge(_ dark: Bool) -> Color {
        dark ? Color.white.opacity(0.18) : Color.white.opacity(0.75)
    }
    static func shadow(_ dark: Bool) -> Color {
        dark ? Color.black.opacity(0.46) : Color(red: 0.16, green: 0.14, blue: 0.12).opacity(0.16)
    }
    static func highlightFill(_ dark: Bool) -> Color {
        dark ? Color.white.opacity(0.16) : Color.white.opacity(0.92)
    }
    static func highlightEdge(_ dark: Bool) -> Color {
        dark ? Color.white.opacity(0.22) : Color.white.opacity(0.95)
    }
}

/// Fallback (iOS < 26): ultraThinMaterial capsule with a subtle white edge highlight and soft shadow.
/// No grey tint layer, no gradient border.
struct DockGlass: View {
    let cornerRadius: CGFloat
    let isDark: Bool

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        shape
            .fill(.ultraThinMaterial)
            .overlay(shape.strokeBorder(DockPalette.glassEdge(isDark), lineWidth: 0.5))
            .overlay(PrismTopEdge(cornerRadius: cornerRadius))
            .shadow(color: DockPalette.shadow(isDark), radius: 16, x: 0, y: 8)
            .shadow(color: Color.black.opacity(isDark ? 0.22 : 0.06), radius: 3, x: 0, y: 1.5)
    }
}

/// Faint prism/rainbow sheen along the top edge (like real Liquid Glass refraction).
/// Very subtle: a 1pt gradient stroke masked to fade out below the top edge.
struct PrismTopEdge: View {
    let cornerRadius: CGFloat

    var body: some View {
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            .strokeBorder(
                LinearGradient(
                    colors: [
                        Color.cyan.opacity(0.22),
                        Color.white.opacity(0.38),
                        Color.pink.opacity(0.16),
                        Color.yellow.opacity(0.10),
                        Color.cyan.opacity(0.22),
                    ],
                    startPoint: .leading,
                    endPoint: .trailing
                ),
                lineWidth: 1
            )
            .mask(
                LinearGradient(
                    colors: [.white, .clear],
                    startPoint: .top,
                    endPoint: UnitPoint(x: 0.5, y: 0.42)
                )
            )
            .allowsHitTesting(false)
    }
}

/// iOS 26: Liquid Glass (`.glassEffect(.regular.interactive(), in: Capsule())`) + `.glassEffectID`
/// for morphing inside a `GlassEffectContainer`. Older iOS: the ultraThinMaterial fallback capsule.
struct DockGlassSurface: ViewModifier {
    let cornerRadius: CGFloat
    let isDark: Bool
    let glassID: String
    let fallbackGeometryID: String
    let namespace: Namespace.ID

    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content
                .glassEffect(.regular.tint(Color.white.opacity(isDark ? 0.05 : 0.03)).interactive(), in: Capsule())
                .glassEffectID(glassID, in: namespace)
                .overlay(PrismTopEdge(cornerRadius: cornerRadius))
        } else {
            content.background(
                DockGlass(cornerRadius: cornerRadius, isDark: isDark)
                    .matchedGeometryEffect(id: fallbackGeometryID, in: namespace)
            )
        }
    }
}

extension View {
    func dockGlassSurface(
        cornerRadius: CGFloat,
        isDark: Bool,
        glassID: String,
        fallbackGeometryID: String? = nil,
        namespace: Namespace.ID
    ) -> some View {
        modifier(
            DockGlassSurface(
                cornerRadius: cornerRadius,
                isDark: isDark,
                glassID: glassID,
                fallbackGeometryID: fallbackGeometryID ?? glassID,
                namespace: namespace
            )
        )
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

/// Play <-> Pause crossfade + scale morph (0.25s spring). Glyph only (no nested material inside the glass pill).
struct PlayPauseIconButton: View {
    let playing: Bool
    let size: CGFloat
    let iconSize: CGFloat
    let isDark: Bool
    let action: () -> Void

    var body: some View {
        Button {
            dockHaptic(.light)
            action()
        } label: {
            ZStack {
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
            .contentShape(Rectangle())
        }
        .buttonStyle(SpringPressStyle())
    }
}

// MARK: - The dock

struct LiquidGlassDock: View {
    @ObservedObject var bridge: DockBridge
    private let demoMin: Bool?
    private let tour: Bool

    @Namespace private var ns
    /// Single source of truth for the selected tab (highlight position).
    /// Set first on tap, then the web layer is told to navigate; web-originated
    /// navigation (deep links, back) syncs back in via onChange(of: s.activeTab).
    @State private var selectedTab: Int
    @State private var playerOpen: Bool
    /// 0 = Now Playing offscreen (closed), 1 = fully open. Driven 1:1 by the pill drag / player drag.
    @State private var sheetProgress: CGFloat = 0
    @State private var bounceTab: Int?
    @State private var bounceScale: CGFloat = 1
    @State private var trackSlide: CGFloat = 0
    @State private var trackFade: Double = 1
    /// Touch started on the play/next control: the pill drag ignores that touch so the button works.
    @State private var pillDragIgnored = false
    /// Tour-only override for the scroll-collapsed shape (shows the Liquid Glass morph).
    @State private var demoMinOverride: Bool?

    init(bridge: DockBridge, demoMin: Bool? = nil, demoPlayerOpen: Bool = false, tour: Bool = false) {
        self.bridge = bridge
        self.demoMin = demoMin
        self.tour = tour
        _selectedTab = State(initialValue: bridge.state.activeTab)
        _playerOpen = State(initialValue: demoPlayerOpen)
        _sheetProgress = State(initialValue: demoPlayerOpen ? 1 : 0)
    }

    private var s: DockState { bridge.state }
    private var dark: Bool { s.isDark }
    private var screenHeight: CGFloat {
        UIScreen.main.bounds.height > 0 ? UIScreen.main.bounds.height : 874
    }
    /// The mini-player pill hides ONLY while the full Now Playing screen is open.
    private var pillShown: Bool {
        s.hasTrack && !(playerOpen && sheetProgress > 0.97)
    }

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 768
            let dockWidth = max(0, geo.size.width - 32)
            let min = demoMinOverride ?? demoMin ?? s.min
            let collapsed = min && s.hasTrack
            let compact = min && !s.hasTrack
            ZStack(alignment: .bottom) {
                if !wide {
                    dock(collapsed: collapsed, compact: compact, dockWidth: dockWidth)
                        .padding(.horizontal, 16)
                        // 8pt gap above the home indicator: safe-area bottom + 8.
                        .padding(.bottom, DockSafeArea.insets.bottom + 8)
                        .frame(maxWidth: .infinity, alignment: .bottom)
                        .transition(.opacity)
                }
                if s.hasTrack && !wide && (playerOpen || sheetProgress > 0.0005) {
                    GeometryReader { pgeo in
                        let h = max(pgeo.size.height, 1)
                        FullScreenPlayer(
                            bridge: bridge,
                            ns: ns,
                            progress: $sheetProgress,
                            onDragEnded: { translation, predicted in
                                playerDragEnded(translation: translation, predicted: predicted, screenH: h)
                            },
                            onClose: { dismissPlayer() }
                        )
                        .frame(width: pgeo.size.width, height: pgeo.size.height)
                        .offset(y: (1 - sheetProgress) * h)
                    }
                    .zIndex(10)
                }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .bottom)
            .onChange(of: s.activeTab) { newTab in
                // Web-originated navigation (deep link, back, web tab bar): follow it.
                if newTab != selectedTab {
                    withAnimation(DockSpring.highlight) { selectedTab = newTab }
                }
            }
            .onChange(of: s.hasTrack) { has in
                if !has && (playerOpen || sheetProgress > 0) {
                    playerOpen = false
                    sheetProgress = 0
                }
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
            .onAppear {
                if tour { startTour() }
            }
        }
    }

    // MARK: Dock shapes

    @ViewBuilder
    private func dock(collapsed: Bool, compact: Bool, dockWidth: CGFloat) -> some View {
        if #available(iOS 26.0, *) {
            // One Liquid Glass container for the mini-player pill, the tab pill and the circles:
            // the system blends / refracts their edges when they move close and morphs shapes with
            // the same glassEffectID. Container spacing (4) stays below the layout gap (8) so the
            // pills remain separate at rest and merge only while morphing.
            GlassEffectContainer(spacing: 4) {
                dockBody(collapsed: collapsed, compact: compact, dockWidth: dockWidth)
                    .frame(maxWidth: .infinity)
            }
            .frame(maxWidth: .infinity)
        } else {
            dockBody(collapsed: collapsed, compact: compact, dockWidth: dockWidth)
                .frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder
    private func dockBody(collapsed: Bool, compact: Bool, dockWidth: CGFloat) -> some View {
        Group {
            if collapsed {
                if s.hidden {
                    // Full-screen search overlay: the tab bar hides, the music pill stays.
                    compactMiniPill(pillWidth: dockWidth - 128)
                        .padding(.horizontal, 64)
                } else {
                    collapsedRow(dockWidth: dockWidth)
                }
            } else {
                VStack(spacing: 8) {
                    if s.hasTrack {
                        expandedMini(pillWidth: dockWidth)
                    }
                    if !s.hidden {
                        if compact {
                            tabPill(compact: true)
                        } else {
                            tabPill(compact: false)
                        }
                    }
                }
            }
        }
        .animation(DockSpring.morph, value: collapsed)
        .animation(DockSpring.morph, value: compact)
        .animation(DockSpring.morph, value: s.hasTrack)
        .animation(DockSpring.morph, value: s.hidden)
    }

    // MARK: Mini-player pill

    /// Wraps the pill content with the Liquid Glass capsule surface, the whole-pill DragGesture
    /// and the hide-while-Now-Playing-open opacity.
    private func miniPillChrome<Content: View>(
        pillWidth: CGFloat,
        controlsAtRight: CGFloat,
        @ViewBuilder content: () -> Content
    ) -> some View {
        content()
            .frame(height: 56)
            .frame(maxWidth: .infinity)
            .contentShape(Capsule())
            .simultaneousGesture(pillDragGesture(pillWidth: pillWidth, controlsAtRight: controlsAtRight))
            .dockGlassSurface(cornerRadius: 28, isDark: dark, glassID: "miniPlayer", fallbackGeometryID: "miniBg", namespace: ns)
            .opacity(pillShown ? 1 : 0)
            .animation(DockSpring.snap, value: pillShown)
    }

    /// Expanded: floating mini-player pill above the tab capsule.
    private func expandedMini(pillWidth: CGFloat) -> some View {
        miniPillChrome(pillWidth: pillWidth, controlsAtRight: 92) {
            HStack(spacing: 0) {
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
                .frame(maxWidth: .infinity, alignment: .leading)
                .offset(x: trackSlide)
                .opacity(trackFade)

                PlayPauseIconButton(playing: s.playing, size: 44, iconSize: 19, isDark: dark) {
                    togglePlay()
                }
                .matchedGeometryEffect(id: "miniPlay", in: ns)

                Button {
                    dockHaptic(.light)
                    nextTrack()
                } label: {
                    Image(systemName: "forward.end.fill")
                        .font(.system(size: 18, weight: .bold))
                        .foregroundStyle(DockPalette.primary(dark))
                        .frame(width: 44, height: 44)
                        .contentShape(Circle())
                }
                .buttonStyle(NextGlyphStyle())
                .disabled(!s.canNext)
                .opacity(s.canNext ? 1 : 0.4)
            }
            .padding(.leading, 8)
            .padding(.trailing, 4)
        }
    }

    /// Collapsed: Home circle + compact mini-player (art + title + play/pause) + Search circle.
    private func collapsedRow(dockWidth: CGFloat) -> some View {
        HStack(spacing: 8) {
            circleButton(icon: "house.fill", glassID: "homeCircle") { selectTab(0) }
            compactMiniPill(pillWidth: dockWidth - 128)
            circleButton(icon: "magnifyingglass", glassID: "searchCircle") { selectTab(1) }
        }
        .frame(height: 56)
    }

    /// Compact mini-player capsule (collapsed row center, or centered alone while full-screen search is open).
    private func compactMiniPill(pillWidth: CGFloat) -> some View {
        miniPillChrome(pillWidth: pillWidth, controlsAtRight: 52) {
            HStack(spacing: 6) {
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
                .frame(maxWidth: .infinity, alignment: .leading)
                .offset(x: trackSlide)
                .opacity(trackFade)
                .padding(.leading, 8)

                PlayPauseIconButton(playing: s.playing, size: 44, iconSize: 19, isDark: dark) {
                    togglePlay()
                }
                .matchedGeometryEffect(id: "miniPlay", in: ns)
            }
            .padding(.trailing, 4)
        }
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

    private func circleButton(icon: String, glassID: String, action: @escaping () -> Void) -> some View {
        Button {
            dockHaptic(.light)
            action()
        } label: {
            Image(systemName: icon)
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(DockPalette.primary(dark))
                .frame(width: 56, height: 56)
                .contentShape(Circle())
        }
        .buttonStyle(SpringPressStyle())
        .dockGlassSurface(cornerRadius: 28, isDark: dark, glassID: glassID, fallbackGeometryID: glassID, namespace: ns)
    }

    // Tab pill: 4 tabs, icon over label. The glass highlight capsule is positioned by an
    // explicit offset from selectedTab (the single source of truth) and springs between
    // tabs — deterministic on every iOS version, no matched-geometry ambiguity.
    private func tabPill(compact: Bool) -> some View {
        let tabW: CGFloat = compact ? 58 : 70
        let tabH: CGFloat = compact ? 44 : 52
        let pad: CGFloat = compact ? 4 : 5
        return ZStack(alignment: .leading) {
            // Sliding glass highlight (not solid grey): thin material + a touch more white
            // than the bar, so the selected tab reads clearly but content still shows through.
            Capsule(style: .continuous)
                .fill(.ultraThinMaterial)
                .overlay(Capsule(style: .continuous).fill(Color.white.opacity(dark ? 0.20 : 0.45)))
                .overlay(
                    Capsule(style: .continuous)
                        .strokeBorder(DockPalette.highlightEdge(dark), lineWidth: 0.5)
                )
                .shadow(color: Color.black.opacity(dark ? 0.22 : 0.08), radius: 6, x: 0, y: 2)
                .frame(width: tabW, height: tabH)
                .offset(x: pad + CGFloat(selectedTab) * tabW)
                .animation(DockSpring.highlight, value: selectedTab)
                .allowsHitTesting(false)
            HStack(spacing: 0) {
            ForEach(dockTabs) { tab in
                let selected = selectedTab == tab.id
                Button {
                    dockHaptic(.light)
                    bounce(tab.id)
                    selectTab(tab.id)
                } label: {
                    VStack(spacing: 2) {
                        Image(systemName: tab.icon)
                            .font(.system(size: 20, weight: selected ? .bold : .semibold))
                            .frame(height: 24)
                            .scaleEffect(bounceTab == tab.id ? bounceScale : 1.0)
                        if !compact {
                            Text(tab.label)
                                .font(.system(size: 10.5, weight: selected ? .bold : .semibold))
                                .tracking(0.1)
                                .lineLimit(1)
                                .transition(.opacity.combined(with: .scale(scale: 0.7)))
                        }
                    }
                    .frame(width: compact ? 58 : 70, height: compact ? 44 : 52)
                    .foregroundStyle(selected ? DockPalette.primary(dark) : DockPalette.secondary(dark))
                    .background(alignment: .center) {
                        // Fallback (iOS < 26): the collapsed Home / Search circles grow out of these tab slots.
                        if #unavailable(iOS 26.0) {
                            if !compact && (tab.id == 0 || tab.id == 1) {
                                Color.clear
                                    .frame(width: 56, height: 52)
                                    .matchedGeometryEffect(id: tab.id == 0 ? "homeCircle" : "searchCircle", in: ns)
                            }
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(SpringPressStyle())
            }
            }
            .padding(.horizontal, pad)
        }
        .frame(height: compact ? 52 : 62)
        .dockGlassSurface(
            cornerRadius: compact ? 26 : 31,
            isDark: dark,
            glassID: "tabPill",
            fallbackGeometryID: "tabPillBg",
            namespace: ns
        )
        .animation(DockSpring.morph, value: compact)
    }

    // MARK: Pill drag (DragGesture(minimumDistance: 0) on the entire pill)

    private func pillDragGesture(pillWidth: CGFloat, controlsAtRight: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { value in
                if pillDragIgnored {
                    // A real drag that started on a control: let the pill take over once it clearly moves.
                    if abs(value.translation.height) > 12 || abs(value.translation.width) > 12 {
                        pillDragIgnored = false
                    } else {
                        return
                    }
                }
                if value.startLocation.x >= pillWidth - controlsAtRight {
                    // Touch began on play/pause or next: the button handles it, no drag.
                    pillDragIgnored = true
                    return
                }
                guard !playerOpen, s.hasTrack else { return }
                let up = max(0, -value.translation.height)
                sheetProgress = min(1, max(0, up / screenHeight))
            }
            .onEnded { value in
                let ignored = pillDragIgnored
                pillDragIgnored = false
                guard !ignored, !playerOpen, s.hasTrack else { return }
                let t = value.translation
                if abs(t.height) < 6 && abs(t.width) < 6 {
                    // Tap on the pill opens Now Playing.
                    openPlayer()
                    return
                }
                let up = -t.height
                let predictedUp = -value.predictedEndTranslation.height
                // Spring snap based on drag distance + velocity (predicted end translation).
                if up > screenHeight * 0.28 || predictedUp > screenHeight * 0.5 {
                    openPlayer()
                } else {
                    withAnimation(DockSpring.snap) { sheetProgress = 0 }
                }
            }
    }

    // MARK: Now Playing open / close

    private func openPlayer() {
        guard s.hasTrack else { return }
        if playerOpen && sheetProgress >= 0.98 { return }
        playerOpen = true
        withAnimation(DockSpring.snap) { sheetProgress = 1 }
    }

    private func dismissPlayer() {
        guard playerOpen || sheetProgress > 0 else { return }
        withAnimation(DockSpring.snap) { sheetProgress = 0 }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            if sheetProgress < 0.02 { playerOpen = false }
        }
    }

    private func playerDragEnded(translation: CGFloat, predicted: CGFloat, screenH: CGFloat) {
        if translation > screenH * 0.35 || predicted > screenH * 0.55 {
            dismissPlayer()
        } else {
            withAnimation(DockSpring.snap) { sheetProgress = 1 }
        }
    }

    // MARK: Actions

    private func togglePlay() {
        if bridge.demo {
            withAnimation(DockSpring.toggle) { bridge.state.playing.toggle() }
        } else {
            bridge.togglePlay()
        }
    }

    private func nextTrack() {
        if !bridge.demo { bridge.next() }
    }

    private func selectTab(_ idx: Int) {
        NSLog("DOCKLOG selectTab %d (prev %d)", idx, selectedTab)
        // FIRST move the highlight (optimistic local state — this is the source of truth),
        // THEN tell the web layer to navigate. Never wait for the round-trip to move the capsule.
        withAnimation(DockSpring.highlight) { selectedTab = idx }
        if bridge.demo {
            bridge.state.activeTab = idx
        } else {
            // Mirror into bridge state immediately so any view recreation starts from the right tab.
            bridge.state.activeTab = idx
            bridge.selectTab(idx)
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

    // MARK: Scripted demo tour (simulator recording: DRIFIE_DOCK_DEMO=tour)

    private func startTour() {
        let t0 = 1.2
        func at(_ t: Double, _ block: @escaping () -> Void) {
            DispatchQueue.main.asyncAfter(deadline: .now() + t0 + t, execute: block)
        }
        // (1) pill visible on every tab while the song plays
        at(2.2) { bounce(1); selectTab(1) }
        at(3.4) { bounce(2); selectTab(2) }
        at(4.6) { bounce(3); selectTab(3) }
        at(5.8) { bounce(0); selectTab(0) }
        // (4) play / pause inside the pill (glyph morph + artwork scale)
        at(7.0) { togglePlay() }
        at(8.2) { togglePlay() }
        // (2) drag the pill up: Now Playing follows the finger 1:1 (finger-like steps), hold
        at(9.4) { demoDragProgress(from: 0, to: 0.55, steps: 20, stepDuration: 0.03) }
        // (3) release: spring snap opens Now Playing fully
        at(10.7) { openPlayer() }
        // drag down 1:1 on Now Playing, hold, release: spring snap collapses back to the pill
        at(13.4) { demoDragProgress(from: 1, to: 0.45, steps: 20, stepDuration: 0.03) }
        at(15.0) { dismissPlayer() }
        // tap pill -> opens, tap Done -> collapses
        at(16.9) { openPlayer() }
        at(18.8) { dismissPlayer() }
        // Liquid Glass morph: pill merges into the compact capsule between Home / Search circles and back
        at(20.5) { withAnimation(DockSpring.morph) { demoMinOverride = true } }
        at(22.4) { withAnimation(DockSpring.morph) { demoMinOverride = false } }
    }

    private func demoDragProgress(from: CGFloat, to: CGFloat, steps: Int, stepDuration: Double) {
        for i in 1...steps {
            let frac = CGFloat(i) / CGFloat(steps)
            let value = from + (to - from) * frac
            DispatchQueue.main.asyncAfter(deadline: .now() + stepDuration * Double(i)) {
                var tx = Transaction()
                tx.animation = nil
                withTransaction(tx) { sheetProgress = value }
            }
        }
    }
}

// MARK: - Full-screen player

struct FullScreenPlayer: View {
    @ObservedObject var bridge: DockBridge
    let ns: Namespace.ID
    @Binding var progress: CGFloat
    /// Called when a downward drag ends: (translation height, predicted end translation height).
    let onDragEnded: (_ translation: CGFloat, _ predicted: CGFloat) -> Void
    let onClose: () -> Void
    /// Presented with the system zoom transition (iOS 26 tab bar): the system
    /// owns swipe-down dismiss, so the custom vertical drag is off.
    var systemDismiss: Bool = false

    @State private var colors: [Color] = ArtworkColorStore.fallback(for: "drifie")
    @State private var scrubbing = false
    @State private var scrubMs: Double = 0
    /// 0 = cover, 1 = black glossy disc, 2 = disc + tonearm (swipe sideways).
    @State private var artPage = 0
    @State private var showLyrics = false

    private var s: DockState { bridge.state }
    private var dark: Bool { s.isDark }
    private var fg: Color { dark ? .white : DockPalette.ink }
    private var fg2: Color { dark ? Color.white.opacity(0.62) : DockPalette.gray }
    private var screenHeight: CGFloat {
        UIScreen.main.bounds.height > 0 ? UIScreen.main.bounds.height : 874
    }

    var body: some View {
        GeometryReader { geo in
            let artSize = min(geo.size.width - 48, 340)
            ZStack(alignment: .top) {
                VStack(spacing: 0) {
                    VStack(spacing: 14) {
                        header
                        if showLyrics {
                            lyricsHeader
                                .transition(.opacity.combined(with: .move(edge: .top)))
                        } else {
                            artPager(size: artSize)
                                .transition(.opacity.combined(with: .scale(scale: 0.9)))
                            pageDots
                        }
                    }
                    .contentShape(Rectangle())
                    .simultaneousGesture(playerDragGesture, including: systemDismiss ? .subviews : .all)

                    if showLyrics {
                        NativeLyricsView(bridge: bridge, fg: fg)
                            .padding(.top, 8)
                            .transition(.opacity)
                    } else {
                        Spacer(minLength: 10)
                        trackInfo
                            .padding(.top, 4)
                        Spacer(minLength: 10)
                    }

                    controls
                }
                .padding(.horizontal, 24)
                .padding(.top, DockSafeArea.insets.top + 8)
                .padding(.bottom, DockSafeArea.insets.bottom + 6)
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
            .background(
                sheetBackground
                    .ignoresSafeArea()
                    .opacity(0.2 + 0.8 * Double(min(1, max(0, progress))))
            )
            .animation(DockSpring.morph, value: showLyrics)
        }
        .onAppear { loadColors(s.artwork) }
        .onChange(of: s.artwork) { url in loadColors(url) }
    }

    /// Cover / disc / disc + arm, swiped sideways (native paging).
    private func artPager(size: CGFloat) -> some View {
        TabView(selection: $artPage) {
            ArtworkView(url: s.artwork, size: size, corner: 16)
                .shadow(color: Color.black.opacity(dark ? 0.5 : 0.22), radius: 24, x: 0, y: 14)
                .scaleEffect(s.playing ? 1.0 : 0.94)
                .animation(DockSpring.art, value: s.playing)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .tag(0)
            VinylDisc(artwork: s.artwork, playing: s.playing, withArm: false)
                .frame(width: size, height: size)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .tag(1)
            VinylDisc(artwork: s.artwork, playing: s.playing, withArm: true)
                .frame(width: size, height: size)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .tag(2)
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
        .frame(height: size + 40)
        .onChange(of: artPage) { _ in UISelectionFeedbackGenerator().selectionChanged() }
    }

    /// Lyrics open: small artwork + title row (Apple Music style).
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

    /// Drag down: the sheet follows the finger 1:1 (progress = 1 - drag / screen height).
    private var playerDragGesture: some Gesture {
        DragGesture(minimumDistance: 4)
            .onChanged { v in
                let down = max(0, v.translation.height)
                progress = max(0, min(1, 1 - down / screenHeight))
            }
            .onEnded { v in
                onDragEnded(v.translation.height, v.predictedEndTranslation.height)
            }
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
            ForEach(0..<3, id: \.self) { i in
                Capsule()
                    .fill(artPage == i ? DockPalette.accent : fg.opacity(0.4))
                    .frame(width: artPage == i ? 20 : 8, height: 8)
                    .padding(6)
                    .contentShape(Rectangle())
                    .onTapGesture { withAnimation(DockSpring.snap) { artPage = i } }
            }
        }
        .animation(DockSpring.snap, value: artPage)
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
            HStack {
                Button {
                    dockHaptic(.light)
                    showLyrics.toggle()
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
                Spacer()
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
        TimelineView(.animation(minimumInterval: nil, paused: !bridge.clock.playing || scrubbing)) { _ in
            progressContent(now: bridge.clock.position())
        }
    }

    private func progressContent(now: Double) -> some View {
        let dur = max(bridge.clock.durationMs > 0 ? bridge.clock.durationMs : s.durationMs, 1)
        let val = scrubbing ? min(max(scrubMs, 0), dur) : min(max(now, 0), dur)
        return VStack(spacing: 2) {
            Slider(
                value: Binding(
                    get: { val },
                    set: { v in if scrubbing { scrubMs = v } }
                ),
                in: 0...dur,
                onEditingChanged: { editing in
                    if editing {
                        scrubMs = val
                        scrubbing = true
                    } else if scrubbing {
                        scrubbing = false
                        bridge.seekLocal(scrubMs)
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
                Text("-" + Self.format(max(0, dur - val)))
                    .font(.system(size: 12, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(fg2)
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

/// Launched with `DRIFIE_DOCK_DEMO` (static | collapsed | notrack | sheet | light | paused | tour | tab0...tab3)
/// the app shows the native dock over a mock page instead of the web view, so a simulator can screenshot /
/// record each state. `tabN` starts with tab N selected (highlight proof per tab). `tour` runs a scripted
/// walkthrough used for the screen recording (tabs, play/pause, pill drag, Now Playing, drag dismiss, glass morph).
struct DockDemoView: View {
    let mode: String
    @StateObject private var bridge: DockBridge

    private var dark: Bool { mode != "light" }

    init(mode: String) {
        self.mode = mode
        _bridge = StateObject(wrappedValue: DockDemoView.makeBridge(mode: mode))
    }

    private static func makeBridge(mode: String) -> DockBridge {
        let bridge = DockBridge()
        bridge.demo = true
        var s = DockState()
        s.theme = mode == "light" ? "light" : "dark"
        s.activeTab = mode.hasPrefix("tab") ? (Int(mode.dropFirst()) ?? 0) : 0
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
        bridge.state = s
        return bridge
    }

    var body: some View {
        ZStack {
            demoPage
            LiquidGlassDock(
                bridge: bridge,
                demoMin: mode == "collapsed" ? true : (mode == "notrack" ? false : nil),
                demoPlayerOpen: mode == "sheet",
                tour: mode == "tour"
            )
        }
        .preferredColorScheme(dark ? .dark : .light)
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
