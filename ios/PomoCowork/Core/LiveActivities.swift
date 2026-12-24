@preconcurrency import ActivityKit
import Foundation

/// Shows the running timer on the Lock Screen and in the Dynamic Island.
/// Without push updates it follows the timer only while the app is running; the countdown itself is drawn by the system.
final class LiveActivities {
    typealias State = TimerActivityAttributes.ContentState
    struct Timer {
        /// Names one run of the timer. A closed activity does not come back for the same run.
        let id: String
        let state: State
    }

    private static let shownKey = "liveActivityTimer"

    /// The outer optional is nil until the server has answered.
    private var personal: Timer??
    private var shared: Timer??
    private var sent: State?
    private var updates: Task<Void, Never>?

    func show(personal timer: Timer?) {
        personal = .some(timer)
        sync()
    }

    func show(shared timer: Timer?) {
        shared = .some(timer)
        sync()
    }

    func reset() {
        personal = .some(nil)
        shared = .some(nil)
        sync()
        // The next account has to load its own timers first.
        personal = nil
        shared = nil
    }

    private func sync() {
        let running = Activity<TimerActivityAttributes>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        guard let timer = (shared ?? nil) ?? (personal ?? nil) else {
            // An activity from an earlier launch may belong to the timer that has not loaded yet.
            guard personal != nil, shared != nil else { return }
            sent = nil
            for activity in running { enqueue { await activity.end(nil, dismissalPolicy: .immediate) } }
            return
        }

        let state = timer.state
        // The stopwatch has no end to announce.
        let content = ActivityContent(state: state, staleDate: state.pausedRemaining == nil && state.type != .tracking ? state.end : nil)
        if let activity = running.first {
            UserDefaults.standard.set(timer.id, forKey: Self.shownKey)
            for extra in running.dropFirst() { enqueue { await extra.end(nil, dismissalPolicy: .immediate) } }
            if let sent, sent.isSame(as: state) { return }
            sent = state
            enqueue { await activity.update(content) }
        } else if UserDefaults.standard.string(forKey: Self.shownKey) != timer.id, ActivityAuthorizationInfo().areActivitiesEnabled,
                  (try? Activity.request(attributes: TimerActivityAttributes(), content: content)) != nil {
            sent = state
            UserDefaults.standard.set(timer.id, forKey: Self.shownKey)
        }
    }

    /// Keeps updates in order.
    private func enqueue(_ update: @escaping @Sendable () async -> Void) {
        updates = Task { [updates] in
            await updates?.value
            await update()
        }
    }
}
