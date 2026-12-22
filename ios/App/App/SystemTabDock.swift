import Combine
import SwiftUI
import UIKit

// iOS 26: the real system Liquid Glass tab bar (same as PC Remote, which uses
// UITabBarController through expo-router NativeTabs), instead of a hand-drawn
// SwiftUI copy. Everything here is Apple's own: the floating glass pill, the
// lens that stretches when you drag across tabs, the morphs and the springs,
// all rendered by UIKit at the display's full refresh rate (120 Hz on
// ProMotion, enabled by CADisableMinimumFrameDurationOnPhone in Info.plist).
//
// The tab bar lives in a transparent overlay window above the Capacitor web
// view. Each tab's content is an empty PassthroughView, and the window lets
// every touch on empty content fall through to the web view below.
//
// Mini player: the system bottom accessory (Apple Music's slot above the tab
// bar; it moves inline between the tab circle and the Search circle when the
// bar minimizes on scroll).
// Tap opens the full-screen player (FullPlayer.swift): it slides up with a
// spring and follows the finger on drag-down.
//
// iOS 16-25 keep the SwiftUI dock (LiquidGlassDock.swift).

/// Empty tab content: the window treats touches on it as "not mine".
final class PassthroughView: UIView {}

/// Overlay window that only keeps touches landing on real chrome (tab bar,
/// mini player, presented player). Everything else goes to the web view.
final class PassthroughWindow: UIWindow {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard let hit = super.hitTest(point, with: event) else { return nil }
        // Full-screen player open: every touch belongs to it.
        if rootViewController?.presentedViewController != nil { return hit }
        if hit === self || hit === rootViewController?.view || hit is PassthroughView { return nil }
        return hit
    }
}

/// One tab: empty and transparent. The web page shows through it.
final class PassthroughTabController: UIViewController {
    override func loadView() {
        let v = PassthroughView()
        v.backgroundColor = .clear
        v.isOpaque = false
        view = v
    }
}

/// Apple Music layout: Home, Jam, Library in the glass pill and Search as its
/// own circle on the right (UISearchTab). Scrolling the page down minimizes
/// the bar to the selected tab circle + mini player + Search circle.
@available(iOS 26.0, *)
final class SystemTabDockController: UITabBarController, UITabBarControllerDelegate {
    private let bridge: DockBridge
    private var bag = Set<AnyCancellable>()
    private var pages: [PassthroughTabController] = []
    private var accessoryHost: UIHostingController<AccessoryMiniPlayer>?
    /// Native Liquid Glass search pill shown where the page's search field pins.
    private var searchHost: UIHostingController<AnyView>?
    private var applying = false
    /// WebKit backs the page's scrolling <div> with a real UIScrollView; the
    /// tab bar watches it so minimize-on-scroll follows the user's finger.
    private weak var pageScroll: UIScrollView?
    private var lastFind: CFTimeInterval = 0

    init(bridge: DockBridge) {
        self.bridge = bridge
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.isOpaque = false
        delegate = self
        tabBar.tintColor = UIColor(red: 0, green: 102 / 255, blue: 1, alpha: 1)

        let homeVC = PassthroughTabController()
        let jamVC = PassthroughTabController()
        let libraryVC = PassthroughTabController()
        let searchVC = PassthroughTabController()
        pages = [homeVC, jamVC, libraryVC, searchVC]

        let home = UITab(title: "Home", image: UIImage(systemName: "house.fill"), identifier: "home") { _ in homeVC }
        let jam = UITab(title: "Jam", image: UIImage(systemName: "person.2.fill"), identifier: "jam") { _ in jamVC }
        let library = UITab(title: "Library", image: UIImage(systemName: "square.stack.fill"), identifier: "library") { _ in libraryVC }
        let search = UISearchTab { _ in searchVC }
        tabs = [home, jam, library, search]
        tabBarMinimizeBehavior = .onScrollDown

        apply(bridge.state, animated: false)
        bridge.$searchBar
            .receive(on: DispatchQueue.main)
            .sink { [weak self] b in self?.applySearchBar(b) }
            .store(in: &bag)
        bridge.$appearance
            .receive(on: DispatchQueue.main)
            .sink { [weak self] a in
                self?.tabBar.tintColor = UIColor(a.accentColor)
            }
            .store(in: &bag)
        bridge.$state
            .receive(on: DispatchQueue.main)
            .sink { [weak self] s in
                self?.apply(s, animated: true)
                self?.attachPageScroll()
            }
            .store(in: &bag)
        bridge.onScroll = { [weak self] _ in self?.attachPageScroll() }
    }

    override func viewWillLayoutSubviews() {
        super.viewWillLayoutSubviews()
        // iPad / wide windows: the web dock is used there (see nativeDock.ts).
        view.isHidden = view.bounds.width >= 768
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        bridge.state.isDark ? .lightContent : .darkContent
    }

    // MARK: Web tab index (0 Home, 1 Search, 2 Jam, 3 Library) <-> UITab

    private func webIndex(of tab: UITab) -> Int {
        if tab is UISearchTab { return 1 }
        switch tab.identifier {
        case "jam": return 2
        case "library": return 3
        default: return 0
        }
    }

    private func tab(forWebIndex i: Int) -> UITab? {
        switch i {
        case 1: return tabs.first { $0 is UISearchTab }
        case 2: return tabs.first { $0.identifier == "jam" }
        case 3: return tabs.first { $0.identifier == "library" }
        default: return tabs.first { $0.identifier == "home" }
        }
    }

    // MARK: State from the web layer

    private func apply(_ s: DockState, animated: Bool) {
        applying = true
        defer { applying = false }

        let style: UIUserInterfaceStyle = s.isDark ? .dark : .light
        if overrideUserInterfaceStyle != style {
            overrideUserInterfaceStyle = style
            view.window?.overrideUserInterfaceStyle = style
            setNeedsStatusBarAppearanceUpdate()
        }

        if let t = tab(forWebIndex: s.activeTab), selectedTab !== t {
            selectedTab = t
        }

        // Hidden while the full-screen search is open or a web sheet is up.
        let hideBar = s.hidden || s.modal
        if isTabBarHidden != hideBar {
            setTabBarHidden(hideBar, animated: animated)
        }
        view.alpha = s.modal ? 0 : 1

        if s.hasTrack, bottomAccessory == nil {
            bottomAccessory = UITabAccessory(contentView: makeAccessoryView())
        } else if !s.hasTrack, bottomAccessory != nil {
            bottomAccessory = nil
            if presentedViewController != nil { dismiss(animated: true) }
        }
    }

    private func makeAccessoryView() -> UIView {
        if let host = accessoryHost { return host.view }
        let host = UIHostingController(
            rootView: AccessoryMiniPlayer(bridge: bridge, onOpen: { [weak self] in self?.openPlayer() })
        )
        host.view.backgroundColor = .clear
        addChild(host)
        host.didMove(toParent: self)
        accessoryHost = host
        return host.view
    }

    /// Find WebKit's native scroll view for the page scroller (the biggest
    /// scrollable UIScrollView inside the web view) and hand it to every tab.
    private func attachPageScroll() {
        if let sv = pageScroll, sv.window != nil { return }
        let now = CACurrentMediaTime()
        guard now - lastFind > 0.4, let wv = bridge.webView else { return }
        lastFind = now
        var best: UIScrollView?
        var bestArea: CGFloat = 0
        func walk(_ v: UIView) {
            for sub in v.subviews {
                if let sv = sub as? UIScrollView, sv !== wv.scrollView,
                   sv.bounds.height > wv.bounds.height * 0.5,
                   sv.contentSize.height > sv.bounds.height + 1 {
                    let area = sv.bounds.width * sv.bounds.height
                    if area > bestArea {
                        best = sv
                        bestArea = area
                    }
                }
                walk(sub)
            }
        }
        walk(wv.scrollView)
        guard let found = best else { return }
        pageScroll = found
        for page in pages { page.setContentScrollView(found, for: .bottom) }
    }

    // MARK: Tabs -> web

    func tabBarController(_ tabBarController: UITabBarController, didSelectTab selectedTab: UITab, previousTab: UITab?) {
        guard !applying else { return }
        let idx = webIndex(of: selectedTab)
        bridge.state.activeTab = idx
        bridge.selectTab(idx)
    }

    // MARK: Full-screen player

    func openPlayer() {
        guard bridge.state.hasTrack, presentedViewController == nil else { return }
        // Where the mini player sits on screen: the player grows out of it.
        let screen = view.window?.bounds ?? UIScreen.main.bounds
        var pill = CGRect(
            x: 16,
            y: screen.height - DockSafeArea.insets.bottom - 140,
            width: screen.width - 32,
            height: 48
        )
        if let v = accessoryHost?.view, v.window != nil {
            let r = v.convert(v.bounds, to: nil)
            if r.width > 40 && r.height > 20 { pill = r }
        }
        let host = UIHostingController(
            rootView: SystemPlayerScreen(
                bridge: bridge,
                pill: pill,
                onDepth: { [weak self] p, animated in self?.setDepth(p, animated: animated) },
                onDismissed: { [weak self] in
                    guard let self = self else { return }
                    self.accessoryHost?.view.alpha = 1
                    self.setDepth(0, animated: false)
                    self.dismiss(animated: false)
                }
            )
        )
        // No system transition: the morph is drawn by SystemPlayerScreen.
        host.modalPresentationStyle = .overFullScreen
        host.overrideUserInterfaceStyle = overrideUserInterfaceStyle
        host.view.backgroundColor = .clear
        dockHaptic(.light)
        present(host, animated: false)
    }

    /// Pinned search field: the same system Liquid Glass as the tab bar, placed
    /// exactly over the page's field and faded in with it (k).
    private func applySearchBar(_ b: SearchBarState) {
        guard b.visible, b.frame.width > 10, b.frame.height > 10 else {
            searchHost?.view.isHidden = true
            return
        }
        let host: UIHostingController<AnyView>
        if let h = searchHost {
            host = h
        } else {
            host = UIHostingController(rootView: AnyView(EmptyView()))
            host.view.backgroundColor = .clear
            host.safeAreaRegions = []
            addChild(host)
            view.addSubview(host.view)
            host.didMove(toParent: self)
            searchHost = host
        }
        host.rootView = AnyView(
            NativeSearchPill(placeholder: b.placeholder) { [weak self] in
                dockHaptic(.light)
                self?.bridge.send(["type": "openSearch"])
            }
        )
        host.view.frame = b.frame
        host.view.alpha = b.k
        host.view.isHidden = false
    }

    /// Depth behind the player (Apple Music): the app content and the tab bar
    /// scale to 0.96 while the player is open (p = 1), back to 1 when closed.
    private func setDepth(_ p: CGFloat, animated: Bool) {
        let k = 1 - 0.04 * min(1, max(0, p))
        let t = CGAffineTransform(scaleX: k, y: k)
        var targets: [UIView] = [view]
        if let win = view.window, let scene = win.windowScene {
            for w in scene.windows where w !== win && !w.isHidden && w.windowLevel == .normal {
                if let v = w.rootViewController?.view { targets.append(v) }
            }
        }
        let apply = { targets.forEach { $0.transform = t } }
        if animated {
            UIView.animate(
                springDuration: 0.45,
                bounce: 0.18,
                initialSpringVelocity: 0,
                delay: 0,
                options: [.allowUserInteraction, .beginFromCurrentState],
                animations: apply
            )
        } else {
            apply()
        }
    }
}

/// Full-screen player that grows out of the mini player and shrinks back
/// into it (Apple Music). One progress value: 0 = pill, 1 = open. Opening,
/// closing and the interactive drag all move that value; everything else
/// (frame, corners, content scale, travelling artwork, background, staggered
/// controls, depth behind) is derived from it.
struct SystemPlayerScreen: View {
    @ObservedObject var bridge: DockBridge
    /// Mini player frame in window coordinates.
    let pill: CGRect
    let onDepth: (CGFloat, Bool) -> Void
    let onDismissed: () -> Void
    @Namespace private var ns
    @State private var progress: CGFloat = 0
    @State private var closing = false
    @State private var animating = false
    @State private var artPage = 0
    @State private var titleFrame: CGRect = .zero
    /// Staggered fade-in only while opening; closing / dragging never fades:
    /// the player stays solid and shrinks into the pill.
    @State private var opening = true

    var body: some View {
        GeometryReader { geo in
            PlayerMorph(
                p: progress,
                size: geo.size,
                pill: pill,
                artPage: artPage,
                titleFrame: titleFrame,
                fadeContent: opening,
                bridge: bridge,
                ns: ns,
                progress: $progress,
                onDragEnded: { translation, predicted in
                    let h = max(geo.size.height, 1)
                    // Release velocity (pt/s, down = +) from the predicted end.
                    let speed = (predicted - translation) * 4
                    if translation > h * 0.35 || predicted > h * 0.5 {
                        close(velocity: speed / h)
                    } else {
                        animate(to: 1, velocity: -speed / h)
                    }
                },
                onClose: { close(velocity: 0) },
                onArtPage: { artPage = $0 },
                onTitleFrame: { f in if f != .zero && f != titleFrame { titleFrame = f } }
            )
        }
        .ignoresSafeArea()
        .onAppear {
            animate(to: 1, velocity: 0)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { opening = false }
        }
        .onChange(of: progress) { v in
            // Interactive drag: the depth behind follows the finger too.
            if !animating { onDepth(v, false) }
        }
        .onChange(of: bridge.state.hasTrack) { has in
            if !has { close(velocity: 0) }
        }
    }

    /// Spring (response 0.45, damping 0.82: a slight settle, Apple Music)
    /// carrying the finger's release velocity (progress units per second).
    private func animate(to target: CGFloat, velocity: CGFloat) {
        animating = true
        onDepth(target, true)
        let distance = target - progress
        let relative = abs(distance) > 0.001 ? max(0, min(12, abs(velocity) / abs(distance))) : 0
        // Response 0.5, damping 0.92: decelerates smoothly into the end. (With
        // more bounce the overshoot past 0 / 1 was clamped and the motion
        // stopped dead at full speed.)
        // Close lands quicker (0.38, no bounce) so it doesn't linger at the pill.
        let response = target < 0.5 ? 0.38 : 0.5
        let ratio = target < 0.5 ? 1.0 : 0.92
        let stiffness = pow(2 * Double.pi / response, 2)
        let damping = 4 * Double.pi * ratio / response
        withAnimation(.interpolatingSpring(mass: 1, stiffness: stiffness, damping: damping, initialVelocity: Double(relative))) {
            progress = target
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.65) { animating = false }
    }

    private func close(velocity: CGFloat) {
        guard !closing else { return }
        closing = true
        animate(to: 0, velocity: velocity)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { onDismissed() }
    }
}

/// The morph itself. Animatable, so SwiftUI re-runs body for every frame of
/// the spring and every derived value (including the staggered controls)
/// follows the real curve instead of being interpolated end to end.
struct PlayerMorph: View, Animatable {
    var p: CGFloat
    let size: CGSize
    let pill: CGRect
    let artPage: Int
    let titleFrame: CGRect
    /// Opening: content / controls fade + stagger in. Closing: no fades.
    let fadeContent: Bool
    @ObservedObject var bridge: DockBridge
    let ns: Namespace.ID
    let progress: Binding<CGFloat>
    let onDragEnded: (CGFloat, CGFloat) -> Void
    let onClose: () -> Void
    let onArtPage: (Int) -> Void
    let onTitleFrame: (CGRect) -> Void

    var animatableData: CGFloat {
        get { p }
        set { p = newValue }
    }

    private static func lerp(_ a: CGFloat, _ b: CGFloat, _ t: CGFloat) -> CGFloat { a + (b - a) * t }

    var body: some View {
        let W = max(size.width, 1)
        let H = max(size.height, 1)
        let q = min(1, max(0, p))
        // Frame: pill -> full screen, same continuous motion.
        // Vertical growth eases in over the first 30% (Hermite: same value and
        // speed as linear at 0.3): near the pill the card's top edge and
        // height settle onto the pill quickly, so no strip of the player
        // colour hangs above the pill at the end of a close.
        let a: CGFloat = 0.3
        let ev = q < a ? (2 / a) * q * q - q * q * q / (a * a) : q
        let x = Self.lerp(pill.minX, 0, q)
        let y = Self.lerp(pill.minY, 0, ev)
        let w = Self.lerp(pill.width, W, q)
        let h = Self.lerp(pill.height, H, ev)
        let scale = w / W
        // Corners: pill radius -> screen-like radius, square once fully open.
        let radius = q >= 0.999 ? 0 : Self.lerp(pill.height / 2, 44, q)
        // Pill content (artwork + title + buttons) fades out early.
        let miniFade = Double(max(0, 1 - q * 3))
        // Travelling artwork: pill slot -> big cover (cover page only).
        let travelling = artPage == 0 && q < 0.999
        let art = min(max(1, W - 48), 340)
        let coverScale: CGFloat = bridge.clock.playing ? 1 : 0.94
        let bigArt = art * coverScale
        let bigX = (W - bigArt) / 2
        let bigY = DockSafeArea.insets.top + 4 + 20 + 14 + 12 + (art - bigArt) / 2
        let toX = x + bigX * scale
        let toY = y + bigY * scale
        let toS = bigArt * scale
        let fromS: CGFloat = 32
        let fromX = pill.minX + 12
        let fromY = pill.midY - fromS / 2
        let artS = Self.lerp(fromS, toS, q)
        let artX = Self.lerp(fromX, toX, q)
        let artY = Self.lerp(fromY, toY, q)
        let artCorner = Self.lerp(7, 16 * scale, q)
        // Travelling title / artist: pill text -> title under the artwork.
        let dark = bridge.state.isDark
        let titleKnown = titleFrame != .zero
        let fromTX = pill.minX + 12 + 32 + 10
        let fromTY = pill.midY - 17
        let toTX = x + titleFrame.minX * scale
        let toTY = y + titleFrame.minY * scale
        let tX = Self.lerp(fromTX, toTX, q)
        let tY = Self.lerp(fromTY, toTY, q)
        let tW = Self.lerp(max(40, pill.width - 150), titleFrame.width * scale, q)
        // Title drawn once at its final 20 pt and scaled (14 pt at the pill).
        let titleScale = Self.lerp(14, 20 * scale, q) / 20
        let morphing = q < 0.999
        // The full player only needs coarse steps for its staggered fades:
        // re-building it every frame was the expensive part of the morph.
        let qq = (q * 30).rounded() / 30
        // Last / first 15%: the card crossfades with the real glass pill
        // underneath, so the morph lands exactly on it (no colour pop).
        // Close: hand over to the real pill only when the card is ~pill height.
        let cardFade = Double(min(1, q / (fadeContent ? 0.15 : 0.06)))

        return ZStack(alignment: .topLeading) {
            // Dim behind the player (the app also scales to 0.96 there).
            Color.black
                .opacity(0.35 * Double(q))
                .frame(width: W, height: H)
                .allowsHitTesting(false)

            ZStack(alignment: .topLeading) {
                // Opaque player (background never fades: nothing ghosts
                // through); only its content fades / staggers in.
                FullScreenPlayer(
                    bridge: bridge,
                    ns: ns,
                    progress: progress,
                    onDragEnded: onDragEnded,
                    onClose: onClose,
                    transition: fadeContent ? qq : 1,
                    hideCover: artPage == 0 && q < 0.999,
                    onArtPage: onArtPage,
                    hideTitle: titleKnown && q < 0.999,
                    onTitleFrame: onTitleFrame,
                    contentFade: fadeContent ? min(1, max(0, (qq - 0.25) / 0.35)) : 1,
                    opaqueBackground: true
                )
                .frame(width: W, height: H)
                .scaleEffect(scale, anchor: .topLeading)
                .frame(width: w, height: h, alignment: .topLeading)
                // Pill buttons only: artwork + title are the travelling views.
                AccessoryMiniPlayer(bridge: bridge, onOpen: {}, chromeOnly: true)
                    .frame(width: pill.width, height: pill.height)
                    .opacity(miniFade)
                    .allowsHitTesting(false)
                if morphing && titleKnown {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(bridge.state.title)
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(DockPalette.primary(dark))
                            .lineLimit(1)
                        Text(bridge.state.artist)
                            .font(.system(size: 14))
                            .foregroundStyle(DockPalette.secondary(dark))
                            .lineLimit(1)
                    }
                    .frame(width: max(1, tW / max(titleScale, 0.05)), alignment: .leading)
                    .scaleEffect(titleScale, anchor: .topLeading)
                    .offset(x: tX - x, y: tY - y)
                    .allowsHitTesting(false)
                }

                if travelling {
                    let artScale = artS / max(bigArt, 1)
                    ArtworkView(url: bridge.state.artwork, size: bigArt, corner: artCorner / max(artScale, 0.01))
                        .shadow(color: Color.black.opacity(0.3 * Double(q)), radius: 20, x: 0, y: 10)
                        .scaleEffect(artScale, anchor: .topLeading)
                        .offset(x: artX - x, y: artY - y)
                        .allowsHitTesting(false)
                }
            }
            .frame(width: w, height: h, alignment: .topLeading)
            // Everything (player, travelling artwork + title) is clipped to
            // the card: nothing can stick out while it shrinks into the pill.
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .offset(x: x, y: y)
            .opacity(cardFade)
        }
        .frame(width: W, height: H, alignment: .topLeading)
    }
}

/// Mini player inside the system bottom accessory (the system draws the glass
/// capsule around it). Wide: art + title/artist + play + next. Inline (the
/// narrow slot next to the minimized tab bar): art + title + play.
struct AccessoryMiniPlayer: View {
    @ObservedObject var bridge: DockBridge
    let onOpen: () -> Void
    /// Player morph overlay: only the buttons (artwork + title travel).
    var chromeOnly: Bool = false
    @State private var slide: CGFloat = 0
    @State private var fade: Double = 1

    private var s: DockState { bridge.state }
    private var dark: Bool { s.isDark }

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 260
            HStack(spacing: 0) {
                HStack(spacing: 10) {
                    ArtworkView(url: s.artwork, size: wide ? 32 : 28, corner: 7)
                        .scaleEffect(s.playing ? 1.0 : 0.92)
                        .animation(DockSpring.art, value: s.playing)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(s.title)
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(DockPalette.primary(dark))
                            .lineLimit(1)
                        if wide {
                            Text(s.artist)
                                .font(.system(size: 12))
                                .foregroundStyle(DockPalette.secondary(dark))
                                .lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .offset(x: slide)
                .opacity(chromeOnly ? 0 : fade)
                .contentShape(Rectangle())
                .onTapGesture { onOpen() }
                .accessibilityElement(children: .combine)
                .accessibilityAddTraits(.isButton)
                .accessibilityIdentifier("mini-open")

                PlayPauseIconButton(playing: s.playing, size: 40, iconSize: 17, isDark: dark) {
                    bridge.togglePlay()
                }
                .accessibilityIdentifier("mini-playpause")
                if wide {
                    Button {
                        dockHaptic(.light)
                        bridge.next()
                    } label: {
                        Image(systemName: "forward.fill")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundStyle(DockPalette.primary(dark))
                            .frame(width: 40, height: 40)
                            .contentShape(Circle())
                    }
                    .buttonStyle(NextGlyphStyle())
                    .disabled(!s.canNext)
                    .opacity(s.canNext ? 1 : 0.4)
                }
            }
            .padding(.leading, 12)
            .padding(.trailing, 6)
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .onChange(of: s.trackKey) { _ in
            var reset = Transaction()
            reset.animation = nil
            withTransaction(reset) {
                slide = -18
                fade = 0
            }
            DispatchQueue.main.async {
                withAnimation(DockSpring.art) {
                    slide = 0
                    fade = 1
                }
            }
        }
    }
}

/// Installs the system tab bar in its own transparent overlay window.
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
        w.rootViewController = SystemTabDockController(bridge: bridge)
        w.isHidden = false
        window = w
    }
}


/// Search field as a native capsule with the system Liquid Glass (the same
/// `.regular` glass as the tab bar pill). Tap opens the page's search screen.
@available(iOS 26.0, *)
struct NativeSearchPill: View {
    let placeholder: String
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 16, weight: .medium))
                Text(placeholder)
                    .font(.system(size: 17))
                    .lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: "mic.fill")
                    .font(.system(size: 16, weight: .medium))
            }
            .foregroundStyle(.secondary)
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .glassEffect(.regular.interactive(), in: Capsule())
        .accessibilityLabel("Search songs, artists, albums and playlists")
        .accessibilityIdentifier("native-search")
    }
}
