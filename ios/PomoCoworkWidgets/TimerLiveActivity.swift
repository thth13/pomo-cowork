import ActivityKit
import SwiftUI
import WidgetKit

private typealias TimerState = TimerActivityAttributes.ContentState

struct TimerLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TimerActivityAttributes.self) { context in
            LockScreenTimer(state: context.state, isOver: context.isStale)
                .activityBackgroundTint(context.state.type.fill)
                .activitySystemActionForegroundColor(.white)
                .widgetURL(AppLink.timer)
        } dynamicIsland: { context in
            let state = context.state, isOver = context.isStale
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 10) {
                        Mark(state: state, size: 30)
                        Title(state: state, isOver: isOver, detail: .white.opacity(0.65))
                    }
                    .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    TimerDigits(state: state, isOver: isOver, height: 24).frame(maxHeight: .infinity).padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    PixelProgress(state: state, isOver: isOver, color: state.type.tint, track: .white.opacity(0.2))
                        .padding(.horizontal, 6).padding(.top, 8).padding(.bottom, 6)
                }
            } compactLeading: {
                Mark(state: state, size: 20)
            } compactTrailing: {
                if isOver {
                    Image(systemName: "checkmark").fontWeight(.bold).foregroundStyle(state.type.tint).accessibilityLabel("Done")
                } else {
                    TimerDigits(state: state, isOver: false, height: 11).foregroundStyle(state.type.tint)
                }
            } minimal: {
                if isOver { Image(systemName: "checkmark").fontWeight(.bold).foregroundStyle(state.type.tint).accessibilityLabel("Done") } else { Mark(state: state, size: 18) }
            }
            .widgetURL(AppLink.timer)
            .keylineTint(state.type.tint)
        }
    }
}

/// Fills the banner with the color of the session, like the app's own screen does.
private struct LockScreenTimer: View {
    let state: TimerState
    let isOver: Bool

    var body: some View {
        VStack(spacing: 16) {
            HStack(spacing: 12) {
                Mark(state: state, size: 44, isOnFill: true)
                Title(state: state, isOver: isOver, detail: .white.opacity(0.85))
                Spacer(minLength: 8)
                TimerDigits(state: state, isOver: isOver, height: 30)
            }
            // Time tracking has no goal to move towards.
            if state.type != .tracking { PixelProgress(state: state, isOver: isOver, color: .white, track: .white.opacity(0.28)) }
        }
        .foregroundStyle(.white)
        .padding(16)
    }
}

/// The tomato while focusing, and what the break is for otherwise.
private struct Mark: View {
    let state: TimerState
    let size: CGFloat
    /// On the banner's own red the tomato needs its light outline.
    var isOnFill = false

    var body: some View {
        Group {
            if state.type.isFocus {
                Image(isOnFill ? .tomatoOutlined : .tomato).resizable().scaledToFit()
            } else {
                Image(systemName: state.type.symbol).resizable().scaledToFit().fontWeight(.semibold)
                    .foregroundStyle(isOnFill ? .white : state.type == .longBreak ? Color(hex: 0x4A6B8A) : Color(hex: 0x4F7A56))
                    .brightness(isOnFill ? 0 : 0.25).padding(size * (isOnFill ? 0.14 : 0.08))
            }
        }
        .frame(width: size, height: size)
        .opacity(state.pausedRemaining == nil ? 1 : 0.55)
        .accessibilityLabel(state.type.title)
    }
}

private struct Title: View {
    let state: TimerState
    let isOver: Bool
    let detail: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(state.type.title).font(.headline)
            if let line { Text(verbatim: line).font(.subheadline).foregroundStyle(detail) }
        }
        .lineLimit(1)
    }

    private var line: String? {
        if isOver { return state.type.isBreak ? String(localized: "Break is over") : String(localized: "Session complete") }
        return state.pausedRemaining == nil ? state.detail : String(localized: "Paused")
    }
}

/// The digits of the app's clock. The system counts, so they come from a font with the same pixels.
private struct TimerDigits: View {
    let state: TimerState
    let isOver: Bool
    let height: CGFloat

    var body: some View {
        // A running timer text takes all the width it is offered, so an invisible sample sets it.
        Text(verbatim: sample).hidden().overlay(alignment: .trailing) { digits.multilineTextAlignment(.trailing) }
            .font(.custom("PomoPixel-Regular", fixedSize: height / 0.7)).lineLimit(1).fixedSize()
            .opacity(state.pausedRemaining == nil ? 1 : 0.7)
    }

    @ViewBuilder private var digits: some View {
        if isOver {
            Text(verbatim: "0:00")
        } else if let remaining = state.pausedRemaining {
            let seconds = Int((state.type == .tracking ? state.end.timeIntervalSince(state.start) - remaining : remaining).rounded(.up))
            Text(Duration.seconds(seconds), format: seconds < 3600 ? .time(pattern: .minuteSecond) : .time(pattern: .hourMinuteSecond))
        } else {
            Text(timerInterval: state.start...state.end, countsDown: state.type != .tracking)
        }
    }

    private var sample: String {
        if state.type == .tracking { return "00:00:00" }
        return state.end.timeIntervalSince(state.start) >= 3600 ? "0:00:00" : "00:00"
    }
}

/// The row of squares from the app's clock. The system moves the bar behind it, without updates from the app.
private struct PixelProgress: View {
    let state: TimerState
    let isOver: Bool
    let color: Color
    let track: Color

    /// One square per minute, as long as they stay recognizable.
    private var count: Int {
        let minutes = Int((state.end.timeIntervalSince(state.start) / 60).rounded())
        return (10...30).contains(minutes) ? minutes : 25
    }

    var body: some View {
        if state.type != .tracking {
            squares.foregroundStyle(track)
                .overlay { bar.progressViewStyle(.linear).tint(color).scaleEffect(y: 6).mask { squares } }
                .frame(height: 9)
                .clipped()
                .accessibilityHidden(true)
        }
    }

    private var squares: some View {
        HStack(spacing: 3) { ForEach(0..<count, id: \.self) { _ in Rectangle() } }
    }

    @ViewBuilder private var bar: some View {
        if isOver {
            ProgressView(value: 1)
        } else if let remaining = state.pausedRemaining {
            ProgressView(value: min(1, max(0, 1 - remaining / max(1, state.end.timeIntervalSince(state.start)))))
        } else {
            ProgressView(timerInterval: state.start...state.end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
        }
    }
}
