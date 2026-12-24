import ActivityKit
import Foundation

/// Where a tap on the Live Activity leads.
nonisolated enum AppLink {
    static let timer = URL(string: "pomo://timer")!
}

/// What the Live Activity shows. Compiled into the app and the widget extension.
nonisolated struct TimerActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var type: SessionType
        /// The task, or who the user is focusing with.
        var detail: String?
        /// Dates by the clock of this iPhone, since the system draws the countdown from them.
        var start: Date
        var end: Date
        /// Set while the timer is paused.
        var pausedRemaining: TimeInterval?

        /// Every server reply estimates its clock a little differently; that alone is no change.
        func isSame(as other: Self) -> Bool {
            type == other.type && detail == other.detail && pausedRemaining == other.pausedRemaining
                && (pausedRemaining != nil || (abs(start.timeIntervalSince(other.start)) < 1 && abs(end.timeIntervalSince(other.end)) < 1))
        }
    }
}
