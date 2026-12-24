import SwiftUI

/// Continues the system launch screen: the same mark in the same place (`LaunchMark` in the assets), then the sprout hops
/// and a row of squares fills while the account loads. Change the asset together with the sizes here.
struct SplashView: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var start = Date.now

    private static let cell: CGFloat = 6
    private static let squares = 9

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: reduceMotion)) { context in
            let time = reduceMotion ? 0 : context.date.timeIntervalSince(start)
            VStack(spacing: 28) {
                Image(.sprout).resizable().scaledToFit().frame(width: 112, height: 112).offset(y: -hop(at: time))
                HStack(alignment: .top, spacing: Self.cell) {
                    PixelText(text: "Pomo", cell: Self.cell).foregroundStyle(Theme.ink)
                    PixelText(text: ".", cell: Self.cell).foregroundStyle(Color(light: 0xB94E3E, dark: 0xE39A87))
                }
            }
            .overlay(alignment: .bottom) {
                HStack(spacing: 6) {
                    ForEach(0..<Self.squares, id: \.self) { index in
                        Rectangle().fill(isLit(index, at: time) ? Color(light: 0xB94E3E, dark: 0xE39A87) : Theme.fill).frame(width: 8, height: 8)
                    }
                }
                .opacity(reduceMotion ? 1 : min(1, max(0, (time - 0.25) / 0.3)))
                .offset(y: 44)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // The system centers the launch image on the whole screen.
        .ignoresSafeArea()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading")
    }

    /// Two short hops, then a rest, moving in whole cells like the rest of the pixel art.
    private func hop(at time: TimeInterval) -> CGFloat {
        let phase = (max(0, time - 0.35)).truncatingRemainder(dividingBy: 1.6)
        guard time > 0.35, phase < 0.7 else { return 0 }
        return (abs(sin(phase / 0.35 * .pi)) * 14 / 2).rounded() * 2
    }

    private func isLit(_ index: Int, at time: TimeInterval) -> Bool {
        let step = Int(max(0, time - 0.45) / 0.13) % (Self.squares + 4)
        return index < min(step, Self.squares)
    }
}
