import SwiftUI

@Observable
final class StatsStore {
    private(set) var data: Statistics?
    /// Focus minutes by calendar date, "yyyy-MM-dd".
    private(set) var minutesByDay: [String: Int] = [:]
    var errorMessage: String?
    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private var revision = 0

    init(app: AppModel) { self.app = app }

    func load() async {
        guard let userId = app.user?.id else { errorMessage = nil; return }
        revision += 1
        let started = revision
        do {
            let api = app.api
            let history = Task { () -> PublicStats? in try? await api.get("/api/users/\(userId)/stats") }
            let loaded: Statistics = try await api.get("/api/statistics", ["timezone": TimeZone.current.identifier])
            let past = await history.value
            guard started == revision else { return }
            data = loaded
            // Pro history and the last seven days use this timezone; the profile's calendar fills in the rest.
            var days = Dictionary((past?.yearlyHeatmap ?? []).map { ($0.date, $0.minutes) }) { $1 }
            for day in (loaded.details?.days ?? []) + loaded.overview.streakDays { days[day.date] = day.minutes }
            days[loaded.today] = loaded.summary.today.minutes
            minutesByDay = days
            errorMessage = nil
        } catch {
            if started == revision, !error.isCancellation { errorMessage = error.localizedDescription }
        }
    }

    func reset() {
        revision += 1
        data = nil
        minutesByDay = [:]
        errorMessage = nil
    }
}
