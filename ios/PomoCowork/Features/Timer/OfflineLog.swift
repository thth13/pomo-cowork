import Foundation

/// A session that ended on the phone without the server knowing.
struct OfflineEntry: Codable, Equatable {
    var session: TimerSession
    var endedAt: Date
    var isCompleted: Bool
}

extension OfflineEntry {
    /// The session as it stood when it ended.
    init(ending session: TimerSession, at date: Date, completed: Bool) {
        var ended = session
        ended.remainingSeconds = completed ? 0 : Int(session.remaining(at: date).rounded())
        ended.status = completed ? "COMPLETED" : "CANCELLED"
        self.init(session: ended, endedAt: completed ? session.startedAt + TimeInterval(session.totalSeconds) : date, isCompleted: completed)
    }

    /// The body `/api/timer/sync` expects.
    var report: [String: Any] {
        var report = session.report(at: endedAt)
        report["endedAt"] = endedAt.serverText
        return report
    }
}

extension TimerSession {
    func report(at date: Date) -> [String: Any] {
        var report: [String: Any] = [
            "id": id, "type": type.rawValue, "task": task.isEmpty ? type.title : task, "duration": duration, "status": status,
            "startedAt": startedAt.serverText, "originalStartedAt": (originalStartedAt ?? startedAt).serverText,
            "remainingSeconds": status == "ACTIVE" ? Int(remaining(at: date).rounded()) : remainingSeconds ?? 0,
        ]
        report["workProjectId"] = workProjectId
        report["taskRecordId"] = taskRecordId
        return report
    }
}

extension Date {
    /// ISO 8601 with milliseconds, like JavaScript writes it.
    var serverText: String { formatted(.iso8601.year().month().day().timeZone(separator: .omitted).time(includingFractionalSeconds: true)) }
}
