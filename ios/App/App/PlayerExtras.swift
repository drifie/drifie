import SwiftUI
import UIKit

// Full-screen player extras: the black glossy vinyl (swipe the cover
// sideways: cover -> disc -> disc + tonearm) and Apple Music style lyrics.

// MARK: - Vinyl disc

/// Black glossy record with the artwork as its label. Spins 40 deg/s while
/// playing and stops where it is on pause (no jump on resume).
struct VinylDisc: View {
    let artwork: String
    let playing: Bool
    /// 0 = no tonearm, 1 = tonearm fully swung in (follows the pager swipe).
    let armAmount: CGFloat

    /// Angle the record had when it last stopped; the live angle adds the time
    /// spent playing since spinStart, so pause/resume never jumps.
    @State private var baseAngle: Double = 0
    @State private var spinStart: Date?
    /// One full turn every 8 s, linear.
    private static let degPerSec = 45.0

    var body: some View {
        GeometryReader { geo in
            let d = min(geo.size.width, geo.size.height)
            ZStack {
                TimelineView(.animation(minimumInterval: nil, paused: !playing)) { ctx in
                    let spun = spinStart.map { ctx.date.timeIntervalSince($0) * Self.degPerSec } ?? 0
                    disc(d)
                        .rotationEffect(.degrees(baseAngle + spun))
                }
                // Fixed gloss highlight (does not rotate).
                Circle()
                    .fill(
                        RadialGradient(
                            colors: [Color.white.opacity(0.12), .clear],
                            center: UnitPoint(x: 0.3, y: 0.2),
                            startRadius: 0,
                            endRadius: d * 0.45
                        )
                    )
                    .allowsHitTesting(false)
                Circle().strokeBorder(Color.black.opacity(0.5), lineWidth: 1)
                if armAmount > 0.001 {
                    Tonearm(playing: playing, amount: armAmount)
                        .frame(width: d, height: d)
                }
            }
            .frame(width: d, height: d)
            .shadow(color: Color.black.opacity(0.45), radius: 22, x: 0, y: 14)
            .position(x: geo.size.width / 2, y: geo.size.height / 2)
        }
        .onAppear { if playing && spinStart == nil { spinStart = Date() } }
        .onChange(of: playing) { p in
            if p {
                if spinStart == nil { spinStart = Date() }
            } else {
                if let st = spinStart { baseAngle += Date().timeIntervalSince(st) * Self.degPerSec }
                spinStart = nil
            }
        }
    }

    private func disc(_ d: CGFloat) -> some View {
        ZStack {
            Canvas { ctx, size in
                let r = size.width / 2
                ctx.fill(
                    Path(ellipseIn: CGRect(origin: .zero, size: size)),
                    with: .color(Color(red: 3 / 255, green: 3 / 255, blue: 4 / 255))
                )
                var rad = r * 0.40
                while rad < r - 1 {
                    let ring = Path(ellipseIn: CGRect(x: r - rad, y: r - rad, width: rad * 2, height: rad * 2))
                    ctx.stroke(ring, with: .color(Color(red: 12 / 255, green: 12 / 255, blue: 17 / 255)), lineWidth: 1.2)
                    rad += 2.6
                }
            }
            // Soft wide light sweep that turns with the record.
            Circle()
                .fill(
                    AngularGradient(
                        gradient: Gradient(stops: [
                            .init(color: .clear, location: 0),
                            .init(color: Color.white.opacity(0.13), location: 0.194),
                            .init(color: .clear, location: 0.417),
                            .init(color: .clear, location: 0.5),
                            .init(color: Color.white.opacity(0.045), location: 0.694),
                            .init(color: .clear, location: 0.917),
                            .init(color: .clear, location: 1),
                        ]),
                        center: .center,
                        startAngle: .degrees(110),
                        endAngle: .degrees(470)
                    )
                )
            Circle().inset(by: d * 0.16).stroke(Color.white.opacity(0.1), lineWidth: 1)
            Circle().inset(by: d * 0.24).stroke(Color.white.opacity(0.1), lineWidth: 1)
            ArtworkView(url: artwork, size: d * 0.38, corner: d * 0.19)
                .overlay(Circle().stroke(Color.black.opacity(0.4), lineWidth: 4))
            Circle()
                .fill(Color.black)
                .frame(width: 14, height: 14)
                .overlay(Circle().stroke(Color.white.opacity(0.6), lineWidth: 2))
        }
        .frame(width: d, height: d)
        .clipShape(Circle())
    }
}

/// Tonearm: needle on the record while playing, swings up clear when paused.
struct Tonearm: View {
    let playing: Bool
    /// Swipe progress 0...1: the arm swings in from outside the record.
    let amount: CGFloat

    var body: some View {
        Canvas { ctx, size in
            let k = size.width / 100
            func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * k, y: y * k) }
            let metal = GraphicsContext.Shading.linearGradient(
                Gradient(colors: [
                    Color(white: 0.98),
                    Color(red: 0.83, green: 0.83, blue: 0.85),
                    Color(red: 0.44, green: 0.44, blue: 0.48),
                ]),
                startPoint: pt(0, 0),
                endPoint: pt(0, 40)
            )
            var arm = Path()
            arm.move(to: pt(86, 10))
            arm.addLine(to: pt(65, 29))
            ctx.stroke(arm, with: metal, style: StrokeStyle(lineWidth: 2.6 * k, lineCap: .round))
            var shine = Path()
            shine.move(to: pt(86, 9))
            shine.addLine(to: pt(65, 28))
            ctx.stroke(shine, with: .color(Color.white.opacity(0.65)), style: StrokeStyle(lineWidth: 0.7 * k, lineCap: .round))

            var head = ctx
            head.translateBy(x: 65 * k, y: 29 * k)
            head.rotate(by: .degrees(-42))
            let shell = Path(roundedRect: CGRect(x: -6 * k, y: -3.5 * k, width: 12 * k, height: 7 * k), cornerRadius: 2 * k)
            head.fill(shell, with: .color(Color(red: 0.09, green: 0.094, blue: 0.11)))
            head.stroke(shell, with: .color(Color.white.opacity(0.35)), lineWidth: 0.6 * k)
            var needle = Path()
            needle.move(to: CGPoint(x: 0, y: 3.5 * k))
            needle.addLine(to: CGPoint(x: 0, y: 6.5 * k))
            head.stroke(needle, with: .color(DockPalette.accent), style: StrokeStyle(lineWidth: 1.4 * k, lineCap: .round))
            var lift = Path()
            lift.move(to: CGPoint(x: 5 * k, y: -1 * k))
            lift.addLine(to: CGPoint(x: 8.5 * k, y: -3 * k))
            head.stroke(lift, with: .color(Color(red: 0.83, green: 0.83, blue: 0.85)), style: StrokeStyle(lineWidth: 1.1 * k, lineCap: .round))

            let pivot = Path(ellipseIn: CGRect(x: 80 * k, y: 4 * k, width: 12 * k, height: 12 * k))
            ctx.fill(pivot, with: metal)
            ctx.stroke(pivot, with: .color(Color.black.opacity(0.45)), lineWidth: 0.7 * k)
            ctx.fill(
                Path(ellipseIn: CGRect(x: 83.6 * k, y: 7.6 * k, width: 4.8 * k, height: 4.8 * k)),
                with: .color(Color(red: 0.15, green: 0.15, blue: 0.16))
            )
            ctx.fill(
                Path(ellipseIn: CGRect(x: 83.8 * k, y: 7.8 * k, width: 2 * k, height: 2 * k)),
                with: .color(Color.white.opacity(0.8))
            )
        }
        .shadow(color: Color.black.opacity(0.55), radius: 4, x: 0, y: 4)
        .rotationEffect(.degrees(Double(110 + ((playing ? 0 : 68) - 110) * amount)), anchor: UnitPoint(x: 0.86, y: 0.10))
        .opacity(Double(amount))
        .animation(.spring(response: 0.7, dampingFraction: 0.85), value: playing)
        .allowsHitTesting(false)
    }
}

// MARK: - Lyrics (Apple Music style)

struct NativeLyricsView: View {
    @ObservedObject var bridge: DockBridge
    let fg: Color
    /// Active line colour (theme lyrics highlight, or the text colour).
    let highlight: Color
    let onClose: () -> Void

    /// When lyrics for this track started being awaited (spinner time limit).
    @State private var waitingSince = Date()

    var body: some View {
        let ly = bridge.lyrics
        let pending = ly.trackId != bridge.state.trackId || (ly.loading && ly.lines.isEmpty)
        Group {
            if pending {
                TimelineView(.periodic(from: .now, by: 0.5)) { ctx in
                    if ctx.date.timeIntervalSince(waitingSince) > 10 {
                        unavailable
                    } else {
                        VStack {
                            Spacer()
                            ProgressView().tint(fg)
                            Spacer()
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            } else if ly.lines.isEmpty {
                unavailable
            } else {
                TimelineView(.periodic(from: .now, by: 0.1)) { _ in
                    LyricsScroller(
                        lines: ly.lines,
                        active: Self.activeIndex(ly.lines, bridge.clock.position()),
                        fg: fg,
                        highlight: highlight
                    ) { t in bridge.seekLocal(t) }
                }
            }
        }
        .frame(maxHeight: .infinity)
        .onAppear { waitingSince = Date() }
        .onChange(of: bridge.state.trackId) { _ in waitingSince = Date() }
    }

    private var unavailable: some View {
        VStack(spacing: 14) {
            Spacer()
            Image(systemName: "quote.bubble")
                .font(.system(size: 34, weight: .semibold))
                .foregroundStyle(fg.opacity(0.45))
            Text("Lyrics not available")
                .font(.system(size: 20, weight: .bold))
                .foregroundStyle(fg.opacity(0.8))
            Text("No synced lyrics were found for this song.")
                .font(.system(size: 14))
                .foregroundStyle(fg.opacity(0.5))
            Button("Back to artwork", action: onClose)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(fg)
                .padding(.horizontal, 18)
                .frame(height: 38)
                .background(Capsule().fill(fg.opacity(0.14)))
                .padding(.top, 6)
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .accessibilityIdentifier("lyrics-unavailable")
    }

    static func activeIndex(_ lines: [LyricLine], _ pos: Double) -> Int {
        var idx = -1
        for l in lines where l.t >= 0 && pos >= l.t { idx = l.id }
        return idx
    }
}

struct LyricsScroller: View {
    let lines: [LyricLine]
    let active: Int
    let fg: Color
    let highlight: Color
    let onSeek: (Double) -> Void

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 22) {
                    Color.clear.frame(height: 30)
                    ForEach(lines) { l in
                        line(l)
                    }
                    Color.clear.frame(height: 220)
                }
            }
            .mask(
                LinearGradient(
                    stops: [
                        .init(color: .clear, location: 0),
                        .init(color: .black, location: 0.08),
                        .init(color: .black, location: 0.85),
                        .init(color: .clear, location: 1),
                    ],
                    startPoint: .top,
                    endPoint: .bottom
                )
            )
            .onChange(of: active) { i in
                guard i >= 0 else { return }
                withAnimation(.spring(response: 0.6, dampingFraction: 0.9)) {
                    proxy.scrollTo(i, anchor: UnitPoint(x: 0, y: 0.3))
                }
            }
            .onAppear {
                if active >= 0 { proxy.scrollTo(active, anchor: UnitPoint(x: 0, y: 0.3)) }
            }
        }
    }

    private func line(_ l: LyricLine) -> some View {
        let isActive = l.id == active
        let blur: CGFloat = (isActive || active < 0) ? 0 : min(1.6, CGFloat(abs(l.id - active)) * 0.5)
        return Text(l.text.isEmpty ? "\u{266A}" : l.text)
            .font(.system(size: 28, weight: .bold))
            .tracking(-0.4)
            .foregroundStyle(isActive ? highlight : fg.opacity(0.35))
            .blur(radius: blur)
            .scaleEffect(isActive ? 1.0 : 0.97, anchor: .leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .id(l.id)
            .contentShape(Rectangle())
            .onTapGesture {
                guard l.t >= 0 else { return }
                dockHaptic(.light)
                onSeek(l.t)
            }
            .animation(.spring(response: 0.5, dampingFraction: 0.85), value: active)
    }
}
