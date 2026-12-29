import SwiftUI

@Observable
final class FriendsStore {
    private(set) var people: [Contact] = []
    private(set) var round: FriendRound?
    private(set) var invitation: FriendInvitation?
    private(set) var isLoaded = false
    private(set) var isWorking = false
    private(set) var clockOffset: TimeInterval = 0
    var errorMessage: String?
    /// Grows when the partner sends a heart.
    private(set) var heartsReceived = 0

    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private var revision = 0

    init(app: AppModel) { self.app = app }

    var friends: [Contact] { people.filter { $0.group == .friends } }
    var requests: [Contact] { people.filter { $0.group == .requests } }
    var sent: [Contact] { people.filter { $0.sent == true } }
    var serverNow: Date { .now + clockOffset }

    func contact(_ id: String?) -> Contact? { people.first { $0.id == id } }

    func refresh(full: Bool = false) async {
        guard app.phase == .ready, !app.isGuest, !isWorking else { return }
        let started = revision
        do {
            let snapshot: FriendsSnapshot = try await app.api.get("/api/friends", full ? ["full": "1"] : [:])
            if started == revision { apply(snapshot, full: full) }
        } catch {
            if full, !isLoaded, !error.isCancellation { errorMessage = error.localizedDescription }
        }
    }

    /// How soon the server state can have changed without a socket message.
    var pollInterval: Double {
        if let round { return round.waiting ? 2 : round.complete ? 30 : 5 }
        return invitation == nil ? 20 : 3
    }

    @discardableResult
    func send(_ action: String, _ fields: [String: Any], notify friendId: String? = nil) async -> Bool {
        guard !isWorking else { return false }
        isWorking = true
        errorMessage = nil
        revision += 1
        defer { isWorking = false }
        do {
            let snapshot: FriendsSnapshot = try await app.api.send(friends: fields.merging(["action": action]) { $1 })
            revision += 1
            apply(snapshot, full: true)
            if let friendId { app.live.announceFriendChange(friendId) }
            return true
        } catch {
            errorMessage = error == .stale ? String(localized: "This is no longer available.") : error.localizedDescription
            isWorking = false
            await refresh(full: true)
            return false
        }
    }

    // MARK: Friendships

    func request(_ id: String) async { await send("request", ["friendId": id], notify: id) }
    func accept(_ id: String) async { await send("accept", ["friendId": id], notify: id) }
    func decline(_ id: String) async { await send("decline", ["friendId": id], notify: id) }
    func cancelRequest(_ id: String) async { await send("cancel", ["friendId": id], notify: id) }
    func remove(_ id: String) async { await send("remove", ["friendId": id], notify: id) }

    // MARK: Shared sessions

    func invite(_ id: String, plan: FocusPlan) async -> Bool {
        var fields: [String: Any] = ["friendId": id, "plan": ["minutes": plan.minutes, "breaks": plan.breaks, "rest": plan.rest]]
        if let task = app.timer.selectedItemId { fields["taskId"] = task }
        return await send("invite", fields, notify: id)
    }

    func join(_ contact: Contact) async -> Bool {
        guard let sessionId = contact.sessionId else { return false }
        return await send("join", ["friendId": contact.id, "sessionId": sessionId], notify: contact.id)
    }

    func accept(_ invitation: FriendInvitation) async {
        var fields: [String: Any] = ["id": invitation.id]
        if let task = app.timer.selectedItemId { fields["taskId"] = task }
        await send("start", fields, notify: invitation.friendId)
    }

    func reject(_ invitation: FriendInvitation) async { await send("reject", ["id": invitation.id], notify: invitation.friendId) }
    func withdraw(_ invitation: FriendInvitation) async { await send("withdraw", ["id": invitation.id], notify: invitation.friendId) }
    func ready(_ round: FriendRound) async { await send("ready", ["id": round.id], notify: round.friendId) }
    func heart(_ round: FriendRound) async -> Bool { await send("heart", ["id": round.id], notify: round.friendId) }
    func leave(_ round: FriendRound) async { await send("leave", ["id": round.id], notify: round.friendId) }
    func skip(_ round: FriendRound) async { await send("skip", ["id": round.id, "end": round.end], notify: round.friendId) }
    func setTask(_ id: String?, in round: FriendRound) async {
        await send("task", ["id": round.id, "taskId": id ?? NSNull()], notify: round.friendId)
    }

    // MARK: State

    private func apply(_ snapshot: FriendsSnapshot, full: Bool) {
        clockOffset = snapshot.serverNow / 1000 - Date.now.timeIntervalSince1970
        if full {
            people = snapshot.people
            isLoaded = true
        } else {
            // Short snapshots only carry requests and the current partner, without live status.
            for person in snapshot.people where contact(person.id) == nil { people.append(person) }
        }
        let previous = round
        round = snapshot.round
        invitation = snapshot.invitation
        showActivity()
        guard previous != round else { return }

        if let round, previous?.id == round.id, round.heart > (previous?.heart ?? 0), round.isRunning { heartsReceived += 1 }
        if let round, previous?.id != round.id || previous?.waiting != round.waiting { app.tab = .timer }
        let phaseEnded = previous?.isRunning == true && (round.map { $0.complete || $0.start != previous?.start } ?? true)
        let phaseStarted = round?.isRunning == true && (previous?.isRunning != true || previous?.start != round?.start)
        // What happened while the app was away was announced by the notification, not now.
        let changedAt = phaseEnded ? previous.map { $0.tracker ? .infinity : $0.end } : round?.start
        let isNews = (changedAt ?? .infinity) / 1000 > app.activeSince.timeIntervalSince1970 + clockOffset
        if app.isActive, isNews, phaseEnded || phaseStarted { app.sounds.playIfEnabled(app.settings, phaseEnded ? .end : .start) }
        if phaseEnded { app.sessionRecorded() }
        // Joining a running timer moves the owner's personal session into the round.
        if phaseStarted || phaseEnded { Task { await app.timer.refresh() } }
        scheduleNotification()
    }

    private func scheduleNotification() {
        guard let round, round.isRunning else { app.notifications.cancel(.shared); return }
        let name = contact(round.friendId)?.person.name ?? ""
        app.notifications.schedule(
            .shared, after: round.end / 1000 - serverNow.timeIntervalSince1970,
            title: round.isResting ? String(localized: "Break is over") : String(localized: "Focus session complete"),
            body: String(localized: "Focusing with \(name)"), settings: app.settings
        )
    }

    private func showActivity() {
        guard let round, round.isRunning else { app.activities.show(shared: nil); return }
        let name = contact(round.friendId)?.person.name ?? ""
        app.activities.show(shared: .init(id: "\(round.id):\(round.start)", state: .init(
            type: round.isResting ? .shortBreak : .work, detail: String(localized: "Focusing with \(name)"),
            start: Date(milliseconds: round.start) - clockOffset, end: Date(milliseconds: round.end) - clockOffset
        )))
    }

    func reset() {
        revision += 1
        people = []
        round = nil
        invitation = nil
        isLoaded = false
        errorMessage = nil
        app.notifications.cancel(.shared)
    }
}

private extension API {
    /// Actions reply with the same full snapshot as the list.
    func send(friends body: [String: Any]) async throws(APIError) -> FriendsSnapshot {
        do { return try await post("/api/friends", query: ["full": "1"], body) } catch let error as APIError { throw error } catch { throw .offline }
    }
}
