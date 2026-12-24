import SwiftUI

/// The digits of the main clock. The first three are free on the website, too.
enum ClockStyle: String, CaseIterable, Identifiable {
    case pixel, clean, serif, rounded, mono
    static let storageKey = "clockStyle"
    var id: String { rawValue }
    var isPro: Bool { self == .rounded || self == .mono }

    var name: LocalizedStringKey {
        switch self {
        case .pixel: "Pixel"
        case .clean: "Clean"
        case .serif: "Editorial"
        case .rounded: "Soft"
        case .mono: "Mono"
        }
    }

    fileprivate func font(size: CGFloat) -> Font {
        switch self {
        case .pixel, .clean: .system(size: size, weight: .semibold)
        case .serif: .system(size: size, weight: .medium, design: .serif)
        case .rounded: .system(size: size, weight: .semibold, design: .rounded)
        case .mono: .system(size: size, weight: .medium, design: .monospaced)
        }
    }
}

/// How the clock shows the progress of a session.
enum ProgressStyle: String, CaseIterable, Identifiable {
    case squares, line, ring, ticks
    static let storageKey = "progressStyle"
    var id: String { rawValue }
    var isRound: Bool { self == .ring || self == .ticks }

    var name: LocalizedStringKey {
        switch self {
        case .squares: "Squares"
        case .line: "Line"
        case .ring: "Ring"
        case .ticks: "Dial"
        }
    }
}

struct ClockDigits: View {
    let text: String
    let style: ClockStyle
    /// The width "00:00" may take.
    let width: CGFloat

    var body: some View {
        if style == .pixel {
            // Whole device pixels at 3x keep the cells even.
            let columns = CGFloat(max(PixelText.columns("00:00"), PixelText.columns(text)))
            PixelText(text: text, cell: max(1, (width / columns * 3).rounded(.down) / 3))
        } else {
            Text(verbatim: text).font(style.font(size: width * 0.36)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.4).frame(maxWidth: width).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Progress as a row: one square per minute, or a plain line.
struct ProgressRow: View {
    let style: ProgressStyle
    let elapsed: TimeInterval
    let total: TimeInterval
    let color: Color
    let track: Color
    var width: CGFloat = 300

    var body: some View {
        if style == .line {
            ZStack(alignment: .leading) {
                track
                color.frame(width: width * min(1, max(0, elapsed / max(1, total)))).animation(.linear(duration: 1), value: elapsed)
            }
            .frame(width: width, height: 6)
            .accessibilityHidden(true)
        } else {
            let count = max(1, Int(total / 60)), gap: CGFloat = count > 30 ? 2 : 4
            let side = min(8, (width - gap * CGFloat(count - 1)) / CGFloat(count))
            HStack(spacing: gap) {
                ForEach(0..<count, id: \.self) { Rectangle().fill($0 < Int(elapsed / 60) ? color : track).frame(width: side, height: 8) }
            }
            .accessibilityHidden(true)
        }
    }
}

/// Progress around the digits. `fraction` is the lit part.
struct ProgressDial: View {
    let style: ProgressStyle
    let fraction: Double
    let color: Color
    let track: Color

    var body: some View {
        GeometryReader { proxy in
            let size = min(proxy.size.width, proxy.size.height)
            if style == .ring {
                Ring(progress: fraction, color: color, track: track, width: size * 0.042).animation(.linear(duration: 1), value: fraction)
            } else {
                let lit = Int((fraction * 60).rounded(.up))
                ForEach(0..<60, id: \.self) { index in
                    Rectangle().fill(index < lit ? color : track)
                        .frame(width: size * 0.018, height: size * (index.isMultiple(of: 5) ? 0.07 : 0.045))
                        .frame(height: size * 0.07, alignment: .top)
                        .offset(y: -size * 0.465)
                        .rotationEffect(.degrees(Double(index) * 6))
                        .position(x: size / 2, y: size / 2)
                }
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .accessibilityHidden(true)
    }
}
