import ActivityKit
import SwiftUI
import WidgetKit

struct TimerLiveActivity: Widget {
    private typealias Context = ActivityViewContext<TimerActivityAttributes>

    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TimerActivityAttributes.self) { context in
            LockScreenTimer(state: context.state, isOver: context.isStale)
                .activityBackgroundTint(Theme.background)
                .activitySystemActionForegroundColor(Theme.ink)
                .widgetURL(AppLink.timer)
        } dynamicIsland: { context in
            let state = context.state, isOver = context.isStale
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(state.type.title, systemImage: state.type.symbol)
                        .font(.headline).foregroundStyle(state.type.tint).lineLimit(1)
                        .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if state.pausedRemaining != nil { PausedLabel().padding(.trailing, 6) }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .firstTextBaseline) {
                            Detail(state: state, isOver: isOver)
                            Spacer(minLength: 12)
                            TimerDigits(state: state, isOver: isOver, size: 40)
                        }
                        TimerBar(state: state, isOver: isOver)
                    }
                    .padding(.horizontal, 6).padding(.bottom, 6)
                }
            } compactLeading: {
                Image(systemName: state.pausedRemaining != nil ? "pause.fill" : state.type.symbol)
                    .foregroundStyle(state.type.tint).accessibilityLabel(state.type.title)
            } compactTrailing: {
                if isOver {
                    Image(systemName: "checkmark").foregroundStyle(state.type.tint).accessibilityLabel("Done")
                } else {
                    TimerDigits(state: state, isOver: false, size: 15).foregroundStyle(state.type.tint)
                }
            } minimal: {
                Image(systemName: isOver ? "checkmark" : state.pausedRemaining != nil ? "pause.fill" : state.type.symbol)
                    .foregroundStyle(state.type.tint).accessibilityLabel(state.type.title)
            }
            .widgetURL(AppLink.timer)
            .keylineTint(state.type.tint)
        }
    }
}

private struct LockScreenTimer: View {
    let state: TimerActivityAttributes.ContentState
    let isOver: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) {
                        Label(state.type.title, systemImage: state.type.symbol).font(.headline).foregroundStyle(state.type.tint)
                        if state.pausedRemaining != nil { PausedLabel() }
                    }
                    Detail(state: state, isOver: isOver)
                }
                Spacer(minLength: 0)
                TimerDigits(state: state, isOver: isOver, size: 44).foregroundStyle(Theme.ink)
            }
            TimerBar(state: state, isOver: isOver)
        }
        .padding(16)
    }
}

private struct PausedLabel: View {
    var body: some View { Text("Paused").font(.subheadline).foregroundStyle(Theme.muted) }
}

/// The task, or what to do once the time is up.
private struct Detail: View {
    let state: TimerActivityAttributes.ContentState
    let isOver: Bool

    var body: some View {
        Group {
            if isOver {
                Text(state.type.isBreak ? "Break is over" : "Focus session complete")
            } else if let detail = state.detail {
                Text(verbatim: detail)
            }
        }
        .font(.subheadline).foregroundStyle(Theme.muted).lineLimit(1)
    }
}

private struct TimerDigits: View {
    let state: TimerActivityAttributes.ContentState
    let isOver: Bool
    let size: CGFloat

    var body: some View {
        // A running timer text takes all the width it is offered, so an invisible sample sets it.
        Text(verbatim: sample).hidden().overlay(alignment: .trailing) { digits.multilineTextAlignment(.trailing) }
            .font(.system(size: size, weight: .semibold, design: .rounded)).monospacedDigit().lineLimit(1)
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

private struct TimerBar: View {
    let state: TimerActivityAttributes.ContentState
    let isOver: Bool

    var body: some View {
        // The stopwatch has no goal to move towards.
        if state.type != .tracking {
            Group {
                if isOver {
                    ProgressView(value: 1)
                } else if let remaining = state.pausedRemaining {
                    let total = max(1, state.end.timeIntervalSince(state.start))
                    ProgressView(value: min(1, max(0, 1 - remaining / total)))
                } else {
                    ProgressView(timerInterval: state.start...state.end, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                }
            }
            .progressViewStyle(.linear).tint(state.type.tint).accessibilityHidden(true)
        }
    }
}
