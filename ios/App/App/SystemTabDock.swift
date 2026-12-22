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
// bar; it moves inline next to the collapsed bar when the bar minimizes).
// Tap opens the full-screen player with the system zoom transition from the
// accessory; swipe down on the player to close (system interactive dismiss).
//
// iOS 16-25 keep the SwiftUI dock (LiquidGlassDock.swift).

/// Empty tab content: the window treats touches on it as "not mine".
final class PassthroughView: UIView {}

/// Overlay window that only keeps touches landing on real chrome (tab bar,
/// mini player, presented player). Everything else goes to the web view.
final class PassthroughWindow: UIWindow {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard let hit = super.hitTest(point, with: event) else { return nil }
        if hit === self || hit === rootViewController?.view || hit is PassthroughView { return nil }
        return hit
    }
}

/// One tab: empty, transparent, with a hidden proxy scroll view the tab bar
/// watches for its minimize-on-scroll behaviour (the real scrolling happens
/// inside the web page; its scrollTop is mirrored into the proxy).
final class PassthroughTabController: UIViewController {
    let proxy = UIScrollView()

    override func loadView() {
        let v = PassthroughView()
        v.backgroundColor = .clear
        v.isOpaque = false
        view = v
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        proxy.frame = view.bounds
        proxy.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        proxy.backgroundColor = .clear
        proxy.isUserInteractionEnabled = false
        proxy.showsVerticalScrollIndicator = false
        proxy.contentInsetAdjustmentBehavior = .never
        proxy.contentSize = CGSize(width: 1, height: 200_000)
        view.addSubview(proxy)
        setContentScrollView(proxy, for: .bottom)
    }
}

@available(iOS 26.0, *)
final class SystemTabDockController: UITabBarController, UITabBarControllerDelegate {
    private let bridge: DockBridge
    private var bag = Set<AnyCancellable>()
    private var tabPages: [PassthroughTabController] = []
    private var accessoryHost: UIHostingController<AccessoryMiniPlayer>?
    private var lastScrollY: CGFloat = 0
    private var applying = false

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

        let items: [(String, String, String)] = [
            ("Home", "house", "house.fill"),
            ("Search", "magnifyingglass", "magnifyingglass"),
            ("Jam", "person.2", "person.2.fill"),
            ("Library", "square.stack", "square.stack.fill"),
        ]
        tabPages = items.enumerated().map { i, item in
            let vc = PassthroughTabController()
            vc.tabBarItem = UITabBarItem(
                title: item.0,
                image: UIImage(systemName: item.1),
                selectedImage: UIImage(systemName: item.2)
            )
            vc.tabBarItem.tag = i
            return vc
        }
        setViewControllers(tabPages, animated: false)
        tabBarMinimizeBehavior = .onScrollDown

        apply(bridge.state, animated: false)
        bridge.$state
            .receive(on: DispatchQueue.main)
            .sink { [weak self] s in self?.apply(s, animated: true) }
            .store(in: &bag)
        bridge.onScroll = { [weak self] y in self?.mirrorScroll(y) }
    }

    override func viewWillLayoutSubviews() {
        super.viewWillLayoutSubviews()
        // iPad / wide windows: the web dock is used there (see nativeDock.ts).
        view.isHidden = view.bounds.width >= 768
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        bridge.state.isDark ? .lightContent : .darkContent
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

        let idx = max(0, min(tabPages.count - 1, s.activeTab))
        if selectedIndex != idx { selectedIndex = idx }

        if isTabBarHidden != s.hidden {
            setTabBarHidden(s.hidden, animated: animated)
        }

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

    /// Web page scrollTop -> proxy scroll view of the selected tab, so the
    /// system minimize-on-scroll reacts to the real page scrolling.
    private func mirrorScroll(_ y: CGFloat) {
        guard selectedIndex >= 0, selectedIndex < tabPages.count else { return }
        let proxy = tabPages[selectedIndex].proxy
        let clamped = max(0, min(y, proxy.contentSize.height - proxy.bounds.height))
        guard abs(clamped - lastScrollY) >= 0.5 else { return }
        lastScrollY = clamped
        proxy.contentOffset = CGPoint(x: 0, y: clamped)
    }

    // MARK: Tabs -> web

    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        guard !applying, let idx = tabPages.firstIndex(where: { $0 === viewController }) else { return }
        lastScrollY = tabPages[idx].proxy.contentOffset.y
        bridge.state.activeTab = idx
        bridge.selectTab(idx)
    }

    // MARK: Full-screen player

    func openPlayer() {
        guard bridge.state.hasTrack, presentedViewController == nil else { return }
        let host = UIHostingController(
            rootView: SystemPlayerScreen(bridge: bridge, onClose: { [weak self] in self?.dismiss(animated: true) })
        )
        host.modalPresentationStyle = .fullScreen
        host.overrideUserInterfaceStyle = overrideUserInterfaceStyle
        host.view.backgroundColor = .black
        host.preferredTransition = .zoom { [weak self] _ in
            self?.accessoryHost?.view
        }
        dockHaptic(.light)
        present(host, animated: true)
    }
}

/// The existing full-screen player, shown fully open; the system zoom
/// transition handles open / close and the interactive swipe-down dismiss.
struct SystemPlayerScreen: View {
    @ObservedObject var bridge: DockBridge
    let onClose: () -> Void
    @Namespace private var ns

    var body: some View {
        FullScreenPlayer(
            bridge: bridge,
            ns: ns,
            progress: .constant(1),
            onDragEnded: { translation, predicted in
                if translation > 140 || predicted > 320 { onClose() }
            },
            onClose: onClose
        )
        .ignoresSafeArea()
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
