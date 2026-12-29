import SwiftUI

// MARK: Formatting

extension Int {
    /// Minutes as "45m", "2h" or "2h 5m".
    var asDuration: String {
        let hours = self / 60, minutes = self % 60
        if hours == 0 { return String(localized: "\(minutes)m") }
        return minutes == 0 ? String(localized: "\(hours)h") : String(localized: "\(hours)h \(minutes)m")
    }

    var asDays: String { self == 1 ? String(localized: "1 day") : String(localized: "\(self) days") }
}

extension TimeInterval {
    /// "24:59", or "1:02:03" from an hour up when `hours` is set.
    func asClock(hours: Bool = false) -> String {
        let total = Int(Swift.max(0, self))
        if hours, total >= 3600 { return String(format: "%d:%02d:%02d", total / 3600, total / 60 % 60, total % 60) }
        return String(format: "%02d:%02d", total / 60, total % 60)
    }
}

// MARK: Avatar

struct Avatar: View {
    let url: String?
    let name: String
    var size: CGFloat = 44
    /// Round unless set.
    var cornerRadius: CGFloat?

    var body: some View {
        AsyncImage(url: AppConfig.asset(url), transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
            if let image = phase.image {
                image.resizable().scaledToFill()
            } else {
                ZStack {
                    Theme.surface
                    tint.opacity(0.2)
                    Text(verbatim: name.first.map { String($0).uppercased() } ?? "?")
                        .font(.system(size: size * 0.42, weight: .semibold, design: .rounded))
                        .foregroundStyle(tint)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(.rect(cornerRadius: cornerRadius ?? size / 2))
        .accessibilityHidden(true)
    }

    /// Stable per name; `hashValue` changes between launches.
    private var tint: Color {
        let palette: [ProjectColor] = [.coral, .emerald, .blue, .purple, .amber, .teal, .pink]
        return palette[Int(name.unicodeScalars.reduce(UInt32(0)) { ($0 ^ $1.value) &* 16_777_619 } % UInt32(palette.count))].color
    }
}

struct PresenceDot: View {
    var body: some View {
        Circle().fill(Theme.leaf).frame(width: 12, height: 12)
            .overlay(Circle().stroke(Theme.background, lineWidth: 2))
            .accessibilityLabel("Online")
    }
}

/// Tells that someone runs the timer on a phone.
struct MobileMark: View {
    var body: some View { Image(systemName: "iphone").accessibilityLabel("On a phone") }
}

struct Ring: View {
    let progress: Double
    let color: Color
    var track: Color = Theme.fill
    var width: CGFloat = 4

    var body: some View {
        ZStack {
            Circle().stroke(track, lineWidth: width)
            Circle().trim(from: 0, to: min(max(progress, 0), 1))
                .stroke(color, style: StrokeStyle(lineWidth: width, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .padding(width / 2)
        .accessibilityHidden(true)
    }
}

// MARK: Buttons

struct PrimaryButtonStyle: ButtonStyle {
    var color = Theme.tomatoFill
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(color, in: .capsule)
            .opacity(isEnabled ? configuration.isPressed ? 0.8 : 1 : 0.45)
            .contentShape(.capsule)
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Theme.fill, in: .capsule)
            .opacity(isEnabled ? configuration.isPressed ? 0.7 : 1 : 0.45)
            .contentShape(.capsule)
    }
}

/// Small capsule actions inside rows.
struct ChipButtonStyle: ButtonStyle {
    var isProminent = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .lineLimit(1)
            .foregroundStyle(isProminent ? .white : Theme.ink)
            .padding(.horizontal, 14)
            .frame(minHeight: 34)
            .background(isProminent ? Theme.tomatoFill : Theme.fill, in: .capsule)
            .opacity(configuration.isPressed ? 0.7 : 1)
            .padding(.vertical, 5)
            .contentShape(.rect)
    }
}

/// Runs async work, showing progress and preventing a second tap.
struct AsyncButton<Label: View>: View {
    var role: ButtonRole?
    let action: () async -> Void
    @ViewBuilder let label: Label
    @State private var isRunning = false

    var body: some View {
        Button(role: role) {
            isRunning = true
            Task { await action(); isRunning = false }
        } label: {
            label.opacity(isRunning ? 0 : 1).overlay { if isRunning { ProgressView().tint(nil) } }
        }
        .disabled(isRunning)
    }
}

// MARK: States

struct EmptyState: View {
    let title: LocalizedStringKey
    let message: LocalizedStringKey

    var body: some View {
        VStack(spacing: 10) {
            Image(.sprout).resizable().scaledToFit().frame(width: 84, height: 84).accessibilityHidden(true)
            Text(title).font(.headline).foregroundStyle(Theme.ink)
            Text(message).font(.subheadline).foregroundStyle(Theme.muted)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: 300)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
    }
}

/// Explains what an account adds, where a guest would otherwise find nothing.
struct AccountPrompt: View {
    let title: LocalizedStringKey
    let message: LocalizedStringKey
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(spacing: 14) {
            VStack(spacing: 6) {
                Text(title).font(.headline).foregroundStyle(Theme.ink)
                Text(message).font(.subheadline).foregroundStyle(Theme.muted)
            }
            Button("Log in or sign up") { app.showsAuth = true }.buttonStyle(ChipButtonStyle(isProminent: true))
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .card()
    }
}

struct LoadFailure: View {
    let message: String
    let retry: () async -> Void

    var body: some View {
        VStack(spacing: 14) {
            Text(message).font(.subheadline).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
            AsyncButton(action: retry) { Text("Try again") }.buttonStyle(ChipButtonStyle())
        }
        .frame(maxWidth: .infinity)
        .padding(28)
    }
}

struct ErrorText: View {
    let message: String?
    var body: some View {
        if let message {
            Label(message, systemImage: "exclamationmark.circle.fill")
                .font(.footnote)
                .foregroundStyle(Theme.tomato)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

extension View {
    func card(padding: CGFloat = 16) -> some View {
        self.padding(padding).background(Theme.surface, in: .rect(cornerRadius: 22, style: .continuous))
    }

    func screenBackground() -> some View {
        scrollContentBackground(.hidden).background(Theme.background.ignoresSafeArea())
    }

    func errorAlert(_ message: Binding<String?>) -> some View {
        alert("Something went wrong", isPresented: Binding { message.wrappedValue != nil } set: { if !$0 { message.wrappedValue = nil } }) {
            Button("OK", role: .cancel) {}
        } message: { Text(message.wrappedValue ?? "") }
    }
}

struct SectionTitle: View {
    let title: LocalizedStringKey
    var detail: String?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(title).font(.title3.weight(.semibold)).foregroundStyle(Theme.ink)
            if let detail { Text(detail).font(.subheadline).foregroundStyle(Theme.muted).monospacedDigit() }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// A labelled value with minus and plus buttons sized for thumbs.
struct StepperRow: View {
    let title: LocalizedStringKey
    let symbol: String
    var tint = Theme.tomato
    @Binding var value: Int
    let range: ClosedRange<Int>
    var unit: LocalizedStringKey = "min"

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: symbol).foregroundStyle(tint).frame(width: 24)
            Text(title)
            Spacer(minLength: 4)
            HStack(spacing: 4) {
                Text(value, format: .number).monospacedDigit().fontWeight(.semibold)
                    .contentTransition(.numericText(value: Double(value)))
                Text(unit).foregroundStyle(Theme.muted)
            }
            .lineLimit(1)
            .animation(.snappy, value: value)
            HStack(spacing: 6) {
                step("minus", -1)
                step("plus", 1)
            }
        }
        .sensoryFeedback(.selection, trigger: value)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(Text("\(value) ") + Text(unit))
        .accessibilityAdjustableAction { change($0 == .increment ? 1 : -1) }
    }

    private func change(_ step: Int) { value = min(max(value + step, range.lowerBound), range.upperBound) }

    private func step(_ symbol: String, _ step: Int) -> some View {
        Button { change(step) } label: {
            Image(systemName: symbol).font(.subheadline.weight(.bold)).foregroundStyle(Theme.ink)
                .frame(width: 38, height: 38).background(Theme.fill, in: .circle).contentShape(.circle)
        }
        .buttonStyle(.borderless)
        .buttonRepeatBehavior(.enabled)
        .disabled(!range.contains(value + step))
        .opacity(range.contains(value + step) ? 1 : 0.4)
    }
}
