import Combine
import SwiftUI
import UIKit

// iOS 26+: Drifie's own Liquid Glass dock (tab pill + mini player + Search
// circle) in a transparent overlay window above the Capacitor web view.
//
// Scroll merge (Apple Music style, but continuous): the page's scrollTop
// arrives from the web layer every frame while scrolling and drives
// `collapse` (0 = full mini player above a labelled tab pill, 1 = merged:
// icons-only pill with artwork + play inside it, Search as a separate glass
// circle). collapse follows the finger 1:1 (90 pt of scroll = full merge) and
// snaps to 0 or 1 with a spring 0.18 s after scrolling stops, so it can never
// stay half merged. At the top of the page it always expands.
//
// All glass lives in one GlassEffectContainer, so the mini player visibly
// flows into the tab pill. Theme accent + glass tint come from Profile
// (DockBridge.appearance).
//
// iOS 16-25 keep the SwiftUI dock in LiquidGlassDock.swift.

// MARK: - Touch pass-through

/// Rects (window coordinates) where the dock owns touches; everything else
/// falls through to the web view.
final class DockHitRegions {
    static let shared = DockHitRegions()
    var rects: [CGRect] = []

    func contains(_ p: CGPoint) -> Bool {
        rects.contains { $0.insetBy(dx: -4, dy: -4).contains(p) }
    }
}

final class PassthroughWindow: UIWindow {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard let hit = super.hitTest(point, with: event) else { return nil }
        // Full-screen player open: every touch belongs to it.
        if rootViewController?.presentedViewController != nil { return hit }
        return DockHitRegions.shared.contains(point) ? hit : nil
    }
}

// MARK: - Scroll -> collapse

final class DockScrollModel: ObservableObject {
    @Published var collapse: CGFloat = 0
    private var lastY: CGFloat = 0
    private var settle: DispatchWorkItem?
    /// Points of scrolling for a full merge.
    private let distance: CGFloat = 90

    func scrolled(to y: CGFloat) {
        let dy = y - lastY
        lastY = y
        settle?.cancel()
        if y <= 4 {
            expand()
            return
        }
        let c = min(1, max(0, collapse + dy / distance))
        if c != collapse {
            var t = Transaction()
            t.disablesAnimations = true
            withTransaction(t) { collapse = c }
        }
        // Scrolling stopped: finish the merge or the expand with a spring.
        let work = DispatchWorkItem { [weak self] in
            guard let self = self else { return }
            withAnimation(.spring(response: 0.42, dampingFraction: 0.86)) {
                self.collapse = self.collapse > 0.5 ? 1 : 0
            }
        }
        settle = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.18, execute: work)
    }

    func expand() {
        settle?.cancel()
        lastY = 0
        guard collapse != 0 else { return }
        withAnimation(.spring(response: 0.42, dampingFraction: 0.86)) { collapse = 0 }
    }
}

// MARK: - Geometry

/// Every frame of the dock as a function of `collapse`, in window coordinates.
struct DockGeometry {
    let tabPill: CGRect
    let search: CGRect
    let searchScale: CGFloat
    let mini: CGRect
    let tabWidths: [CGFloat]
    let tabH: CGFloat
    let labels: CGFloat
    let c: CGFloat

    static let searchD: CGFloat = 56
    static let miniMerged: CGFloat = 104

    init(size: CGSize, bottomInset: CGFloat, c: CGFloat, hasTrack: Bool, hidden: Bool) {
        self.c = c
        let side: CGFloat = 16
        let w = max(0, size.width - side * 2)
        let bottom = size.height - bottomInset - 8
        let tabH: CGFloat = 62 - 6 * c
        let pillW = w - c * (Self.searchD + 8)
        self.tabH = tabH
        tabPill = CGRect(x: side, y: bottom - tabH, width: pillW, height: tabH)
        searchScale = 0.55 + 0.45 * c
        let sd = Self.searchD
        search = CGRect(x: side + w - sd, y: bottom - tabH / 2 - sd / 2, width: sd, height: sd)
        labels = max(0, 1 - c * 2)

        // Tab item widths: Home, Search, Jam, Library. Search shrinks away as it
        // becomes the separate circle; the merged mini takes the pill's end.
        let miniPart = hasTrack ? c * (Self.miniMerged + 3) : 0
        let tabsArea = pillW - miniPart - 10
        let weights: [CGFloat] = [1, 1 - c, 1, 1]
        let total = weights.reduce(0, +)
        tabWidths = weights.map { max(0, tabsArea * $0 / total) }

        // Mini player: full pill above the tabs -> trailing part of the tab pill.
        let expandedH: CGFloat = 56
        let mergedH = tabH - 6
        let x0 = side
        let x1 = side + pillW - Self.miniMerged - 3
        let cy0 = hidden ? bottom - expandedH / 2 : bottom - tabH - 8 - expandedH / 2
        let cy1 = bottom - tabH / 2
        let mw = w + (Self.miniMerged - w) * c
        let mh = expandedH + (mergedH - expandedH) * c
        let mx = x0 + (x1 - x0) * c
        let my = cy0 + (cy1 - cy0) * c
        mini = CGRect(x: mx, y: my - mh / 2, width: mw, height: mh)
    }
}

// MARK: - The dock

@available(iOS 26.0, *)
struct MergeDock: View {
    @ObservedObject var bridge: DockBridge
    @ObservedObject var scroll: DockScrollModel
    let onOpenPlayer: () -> Void

    @State private var trackSlide: CGFloat = 0
    @State private var trackFade: Double = 1

    private var s: DockState { bridge.state }
    private var dark: Bool { s.isDark }
    private var look: DockAppearance { bridge.appearance }

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 768
            let hidden = s.hidden
            let c = hidden ? 0 : scroll.collapse
            let g = DockGeometry(
                size: geo.size,
                bottomInset: DockSafeArea.insets.bottom,
                c: c,
                hasTrack: s.hasTrack,
                hidden: hidden
            )
            ZStack(alignment: .topLeading) {
                if !wide && !s.modal {
                    GlassEffectContainer(spacing: 14) {
                        ZStack(alignment: .topLeading) {
                            if !hidden {
                                tabPill(g)
                                searchCircle(g)
                            }
                            if s.hasTrack {
                                miniPlayer(g)
                            }
                        }
                        .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
                    }
                    .transition(.opacity)
                }
            }
            .animation(.easeInOut(duration: 0.2), value: s.modal)
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            .onAppear { publishHitRects(g, wide: wide, hidden: hidden) }
            .onChange(of: c) { _ in publishHitRects(g, wide: wide, hidden: hidden) }
            .onChange(of: s.hasTrack) { _ in publishHitRects(g, wide: wide, hidden: hidden) }
            .onChange(of: hidden) { _ in publishHitRects(g, wide: wide, hidden: hidden) }
            .onChange(of: geo.size) { _ in publishHitRects(g, wide: wide, hidden: hidden) }
            .onChange(of: s.modal) { _ in publishHitRects(g, wide: wide, hidden: hidden) }
        }
        .ignoresSafeArea()
        .onChange(of: s.activeTab) { _ in scroll.expand() }
        .onChange(of: s.trackKey) { _ in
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

    private func publishHitRects(_ g: DockGeometry, wide: Bool, hidden: Bool) {
        var rects: [CGRect] = []
        if !wide && !s.modal {
            if !hidden {
                rects.append(g.tabPill)
                if g.c > 0.4 { rects.append(g.search) }
            }
            if s.hasTrack { rects.append(g.mini) }
        }
        DockHitRegions.shared.rects = rects
    }

    // MARK: Tab pill

    private func tabPill(_ g: DockGeometry) -> some View {
        let sel = max(0, min(3, s.activeTab))
        let hlX = 5 + g.tabWidths.prefix(sel).reduce(0, +)
        let hlW = g.tabWidths[sel]
        let itemH = g.tabH - 10
        return ZStack(alignment: .leading) {
            Capsule(style: .continuous)
                .fill(Color.white.opacity(dark ? 0.16 : 0.5))
                .frame(width: max(0, hlW), height: itemH)
                .offset(x: hlX)
                .opacity(hlW > 6 ? 1 : 0)
                .allowsHitTesting(false)
            HStack(spacing: 0) {
                ForEach(dockTabs) { tab in
                    tabButton(tab, width: g.tabWidths[tab.id], height: itemH, labels: g.labels, selected: sel == tab.id)
                }
            }
            .padding(.horizontal, 5)
        }
        .frame(width: g.tabPill.width, height: g.tabPill.height, alignment: .leading)
        .glassEffect(.regular.tint(look.glassTintColor).interactive(), in: Capsule())
        .position(x: g.tabPill.midX, y: g.tabPill.midY)
        .animation(DockSpring.highlight, value: s.activeTab)
    }

    private func tabButton(
        _ tab: DockTab,
        width: CGFloat,
        height: CGFloat,
        labels: CGFloat,
        selected: Bool
    ) -> some View {
        Button {
            dockHaptic(.light)
            select(tab.id)
        } label: {
            VStack(spacing: 2 * labels) {
                Image(systemName: tab.icon)
                    .font(.system(size: 20, weight: selected ? .bold : .semibold))
                    .frame(height: 24)
                Text(tab.label)
                    .font(.system(size: 10.5, weight: selected ? .bold : .semibold))
                    .lineLimit(1)
                    .frame(height: 13 * labels)
                    .opacity(Double(labels))
                    .clipped()
            }
            .frame(width: width, height: height)
            .foregroundStyle(selected ? look.accentColor : DockPalette.secondary(dark))
            .opacity(width < 8 ? 0 : 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(SpringPressStyle())
        .disabled(width < 8)
        .accessibilityLabel(tab.label)
        .accessibilityIdentifier("tab-\(tab.label.lowercased())")
    }

    // MARK: Search circle

    private func searchCircle(_ g: DockGeometry) -> some View {
        let selected = s.activeTab == 1
        return Button {
            dockHaptic(.light)
            select(1)
        } label: {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(selected ? look.accentColor : DockPalette.primary(dark))
                .frame(width: DockGeometry.searchD, height: DockGeometry.searchD)
                .contentShape(Circle())
        }
        .buttonStyle(SpringPressStyle())
        .glassEffect(.regular.tint(look.glassTintColor).interactive(), in: Circle())
        .scaleEffect(g.searchScale)
        .opacity(Double(min(1, g.c * 1.6)))
        .position(x: g.search.midX, y: g.search.midY)
        .allowsHitTesting(g.c > 0.4)
        .accessibilityLabel("Search")
        .accessibilityIdentifier("search-circle")
    }

    // MARK: Mini player

    private func miniPlayer(_ g: DockGeometry) -> some View {
        let c = g.c
        let textFade = Double(max(0, 1 - c * 1.7))
        let nextW: CGFloat = 40 * max(0, 1 - c * 1.4)
        let art: CGFloat = 40 - 6 * c
        return HStack(spacing: 0) {
            HStack(spacing: 10) {
                ArtworkView(url: s.artwork, size: art, corner: 8)
                    .scaleEffect(bridge.clock.playing ? 1.0 : 0.92)
                    .animation(DockSpring.art, value: bridge.clock.playing)
                VStack(alignment: .leading, spacing: 0) {
                    Text(s.title)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(DockPalette.primary(dark))
                        .lineLimit(1)
                    Text(s.artist)
                        .font(.system(size: 12))
                        .foregroundStyle(DockPalette.secondary(dark))
                        .lineLimit(1)
                }
                .opacity(textFade)
                .frame(maxWidth: .infinity, alignment: .leading)
                .layoutPriority(-1)
                .clipped()
            }
            .offset(x: trackSlide)
            .opacity(trackFade)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
            .onTapGesture { onOpenPlayer() }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("mini-open")

            PlayPauseIconButton(playing: bridge.clock.playing, size: 40, iconSize: 18, isDark: dark) {
                bridge.togglePlay()
            }
            .accessibilityIdentifier("mini-playpause")

            Button {
                dockHaptic(.light)
                bridge.next()
            } label: {
                Image(systemName: "forward.fill")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(DockPalette.primary(dark))
                    .frame(width: 40, height: 40)
                    .contentShape(Circle())
            }
            .buttonStyle(NextGlyphStyle())
            .frame(width: nextW)
            .opacity(Double(max(0, 1 - c * 1.6)))
            .clipped()
            .disabled(nextW < 10 || !s.canNext)
            .accessibilityIdentifier("mini-next")
        }
        .padding(.leading, 8 - 2 * c)
        .padding(.trailing, 4)
        .frame(width: g.mini.width, height: g.mini.height)
        .glassEffect(.regular.tint(look.glassTintColor).interactive(), in: Capsule())
        .position(x: g.mini.midX, y: g.mini.midY)
    }

    private func select(_ idx: Int) {
        if bridge.demo {
            bridge.state.activeTab = idx
        } else {
            bridge.state.activeTab = idx
            bridge.selectTab(idx)
        }
        scroll.expand()
    }
}

// MARK: - Host + full-screen player

@available(iOS 26.0, *)
final class DockHostController: UIHostingController<AnyView> {
    private let bridge: DockBridge
    private let scroll = DockScrollModel()
    private var bag = Set<AnyCancellable>()

    init(bridge: DockBridge) {
        self.bridge = bridge
        super.init(rootView: AnyView(EmptyView()))
        let scrollModel = scroll
        rootView = AnyView(
            MergeDock(bridge: bridge, scroll: scrollModel, onOpenPlayer: { [weak self] in self?.openPlayer() })
        )
        bridge.onScroll = { [weak scrollModel] y in scrollModel?.scrolled(to: y) }
    }

    @available(*, unavailable)
    required dynamic init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isOpaque = false
        applyStyle(bridge.state)
        bridge.$state
            .receive(on: DispatchQueue.main)
            .sink { [weak self] s in self?.applyStyle(s) }
            .store(in: &bag)
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        bridge.state.isDark ? .lightContent : .darkContent
    }

    private func applyStyle(_ s: DockState) {
        let style: UIUserInterfaceStyle = s.isDark ? .dark : .light
        if overrideUserInterfaceStyle != style {
            overrideUserInterfaceStyle = style
            view.window?.overrideUserInterfaceStyle = style
            setNeedsStatusBarAppearanceUpdate()
        }
        if !s.hasTrack, presentedViewController != nil { dismiss(animated: false) }
    }

    func openPlayer() {
        guard bridge.state.hasTrack, presentedViewController == nil else { return }
        let host = UIHostingController(
            rootView: SystemPlayerScreen(bridge: bridge, onDismissed: { [weak self] in
                self?.dismiss(animated: false)
            })
        )
        host.modalPresentationStyle = .overFullScreen
        host.overrideUserInterfaceStyle = overrideUserInterfaceStyle
        host.view.backgroundColor = .clear
        dockHaptic(.light)
        present(host, animated: false)
    }
}

/// Hosts the full-screen player: slides up on appear (spring), drag down
/// follows the finger, release snaps open or closes.
struct SystemPlayerScreen: View {
    @ObservedObject var bridge: DockBridge
    let onDismissed: () -> Void
    @Namespace private var ns
    @State private var progress: CGFloat = 0
    @State private var closing = false

    var body: some View {
        GeometryReader { geo in
            let h = max(geo.size.height, 1)
            // 0 = fully open, 1 = fully down. While dragging, the player follows
            // the finger, shrinks towards 0.92 and its corners round off; the
            // dim behind it fades as it goes.
            let down = min(1, max(0, 1 - progress))
            let shrink = min(1, down * 3.5)
            ZStack(alignment: .top) {
                Color.black
                    .opacity(0.35 * Double(min(1, max(0, progress))))
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                FullScreenPlayer(
                    bridge: bridge,
                    ns: ns,
                    progress: $progress,
                    onDragEnded: { translation, predicted in
                        // Past ~120 pt, or a fast flick: close into the pill.
                        if translation > 120 || predicted > 360 {
                            close()
                        } else {
                            withAnimation(PlayerSpring.sheet) { progress = 1 }
                        }
                    },
                    onClose: { close() }
                )
                .frame(width: geo.size.width, height: geo.size.height)
                .clipShape(RoundedRectangle(cornerRadius: 46 * shrink, style: .continuous))
                .scaleEffect(1 - 0.08 * shrink, anchor: .top)
                .offset(y: down * h)
            }
        }
        .ignoresSafeArea()
        .onAppear {
            // Expands up from the mini player.
            withAnimation(PlayerSpring.sheet) { progress = 1 }
        }
        .onChange(of: bridge.state.hasTrack) { has in
            if !has { close() }
        }
    }

    private func close() {
        guard !closing else { return }
        closing = true
        withAnimation(PlayerSpring.sheet) { progress = 0 }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { onDismissed() }
    }
}

/// Installs the dock in its own transparent overlay window.
@available(iOS 26.0, *)
final class SystemTabDockOverlay {
    static let shared = SystemTabDockOverlay()
    private var window: PassthroughWindow?

    func install(bridge: DockBridge, scene: UIWindowScene?) {
        if let w = window {
            w.isHidden = false
            return
        }
        guard let scene = scene else { return }
        let w = PassthroughWindow(windowScene: scene)
        w.windowLevel = UIWindow.Level(rawValue: UIWindow.Level.normal.rawValue + 1)
        w.backgroundColor = .clear
        w.isOpaque = false
        w.rootViewController = DockHostController(bridge: bridge)
        w.isHidden = false
        window = w
    }
}
