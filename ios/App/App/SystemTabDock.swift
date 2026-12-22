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
        let host = UIHostingController(
            rootView: SystemPlayerScreen(bridge: bridge, onDismissed: { [weak self] in
                self?.dismiss(animated: false)
            })
        )
        // Plain full-screen overlay; the player slides up with its own spring
        // and follows the finger on drag-down (same as the SwiftUI dock).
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

/// Mini player inside the system bottom accessory (the system draws the glass
/// capsule around it). Wide: art + title/artist + play + next. Inline (the
/// narrow slot next to the minimized tab bar): art + title + play.
struct AccessoryMiniPlayer: View {
    @ObservedObject var bridge: DockBridge
    let onOpen: () -> Void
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
                .opacity(fade)
                .contentShape(Rectangle())
                .onTapGesture { onOpen() }

                PlayPauseIconButton(playing: s.playing, size: 40, iconSize: 17, isDark: dark) {
                    bridge.togglePlay()
                }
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
