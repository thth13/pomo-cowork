import SwiftUI

/// Real-time presence: who is online, who is focusing, and this device's own session.
@Observable
final class LiveStore {
    private(set) var isConnected = false
    private(set) var onlineIds: Set<String> = []
    private(set) var onlineCount = 0
    private var allPairs: [ActivePairs.Pair] = []
    private var allSessions: [LiveSession] = []

    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private let socket = SocketClient()
    /// Keeps the app alive for the moment it takes to say goodbye.
    @ObservationIgnored private var leaving: UIBackgroundTaskIdentifier?

    init(app: AppModel) {
        self.app = app
        socket.onConnect = { [weak self] in self?.didConnect() }
        socket.onDisconnect = { [weak self] in
            self?.isConnected = false
            self?.onlineIds = []
            self?.onlineCount = 0
            self?.allSessions = []
        }
        socket.onEvent = { [weak self] in self?.handle($0, $1) }
    }

    var isHidden: Bool { app.settings.offline == true }

    var pairs: [ActivePairs.Pair] { allPairs.filter { !$0.members.contains { app.safety.isBlocked($0.id) } } }

    /// People in the open room, excluding this account and people shown as pairs.
    func others(at date: Date) -> [LiveSession] {
        guard !isHidden else { return [] }
        let paired = Set(pairs.flatMap { $0.members.map(\.id) })
        return allSessions.filter {
            $0.roomId == nil && $0.userId != app.user?.id && !app.safety.isBlocked($0.userId) && !paired.contains($0.userId ?? "") && $0.remaining(at: date) > 0
        }
        .sorted { ($0.isPaused ? 1 : 0, $0.type.isBreak ? 1 : 0, $0.startedAt) < ($1.isPaused ? 1 : 0, $1.type.isBreak ? 1 : 0, $1.startedAt) }
    }

    /// Everyone with a timer, paused or on a break too, as the website counts. Includes this account.
    func workingCount(at date: Date) -> Int {
        others(at: date).count + pairs.count * 2 + (showsMine ? 1 : 0)
    }

    /// Whether this account's own timer belongs in the list; a pair already contains it.
    var showsMine: Bool {
        app.timer.session != nil && !isHidden && !pairs.contains { $0.members.contains { $0.id == app.user?.id } }
    }

    /// The website may have started the timer that is running here.
    var isMineMobile: Bool { allSessions.first { $0.id == app.timer.session?.id }?.isMobile ?? true }

    // MARK: Connection

    func start() {
        if leaving != nil {
            // Back before the connection was closed.
            endLeaving()
            if let session = app.timer.session { publish(session) }
        }
        socket.connect()
    }

    func stop() {
        endLeaving()
        socket.disconnect()
    }

    /// The timer goes on in the background, so the session stays in everyone's list although the connection closes.
    func leaveScreen() {
        guard socket.isConnected, !isHidden, app.timer.session != nil else { stop(); return }
        let task = UIApplication.shared.beginBackgroundTask { [weak self] in self?.stop() }
        leaving = task
        let finish = { [weak self] in if self?.leaving == task { self?.stop() } }
        Task {
            // A start may still be on its way; others only learn about the session after it.
            while app.timer.isPending, leaving == task { try? await Task.sleep(for: .milliseconds(100)) }
            guard leaving == task, let session = app.timer.session else { finish(); return }
            publish(session)
            socket.emit("session-background", session.id) { _ in finish() }
            try? await Task.sleep(for: .seconds(4))
            finish()
        }
    }

    private func endLeaving() {
        guard let task = leaving else { return }
        leaving = nil
        UIApplication.shared.endBackgroundTask(task)
    }

    /// The server only drops a public session when its owner disconnects.
    func visibilityChanged() {
        guard app.isActive else { return }
        socket.disconnect()
        socket.connect()
    }

    private func didConnect() {
        isConnected = true
        announce()
        socket.emit("get-online-users")
        if !isHidden { socket.emit("get-active-sessions") }
        if let session = app.timer.session { publish(session) }
        Task { await app.chat.catchUp() }
    }

    func announce() {
        guard let user = app.user else { return }
        socket.emit("join-presence", [
            "userId": app.isGuest ? NSNull() : user.id, "anonymousId": app.isGuest ? user.id : NSNull(),
            "username": user.username, "avatarUrl": user.avatarUrl ?? NSNull(),
        ] as [String: Any])
        if let session = app.timer.session { publish(session) }
    }

    private func handle(_ name: String, _ payload: Any?) {
        switch name {
        case "session-update":
            allSessions = Self.decodeList(payload)
            let mine = allSessions.first { $0.userId == app.user?.id }
            let local = app.timer.session
            // The website or extension changed this account's timer.
            if let mine, !app.timer.isWorking, mine.id != local?.id || mine.isPaused != local?.isPaused {
                Task { await app.timer.refresh() }
            }
        case "online-users":
            let info = payload as? [String: Any]
            onlineIds = Set(info?["userIds"] as? [String] ?? [])
            onlineCount = info?["total"] as? Int ?? onlineIds.count
        case "user-online":
            guard let info = payload as? [String: Any], let id = info["userId"] as? String else { return }
            if info["online"] as? Bool == true { onlineIds.insert(id) } else { onlineIds.remove(id) }
        case "session-sync-request":
            if let session = app.timer.session, session.id == payload as? String { publish(session) }
        case "friends-changed":
            Task { await app.friends.refresh(full: true) }
        case "chat-new":
            guard let info = payload as? [String: Any], info["type"] as? String != "system", info["roomId"] as? String == nil,
                  let id = info["savedMessageId"] as? String else { return }
            Task { await app.chat.receive(id: id) }
        case "chat-remove":
            if let id = payload as? String { app.chat.remove(id: id) }
        case "chat-typing":
            guard let info = payload as? [String: Any], info["roomId"] as? String == nil, let name = info["username"] as? String else { return }
            app.chat.typing(name, info["isTyping"] as? Bool ?? false)
        default: break
        }
    }

    /// Skips malformed entries so that one client cannot hide everyone else.
    private static func decodeList(_ payload: Any?) -> [LiveSession] {
        (payload as? [Any] ?? []).compactMap { item in
            guard let data = try? JSONSerialization.data(withJSONObject: item, options: .fragmentsAllowed) else { return nil }
            return try? API.decoder.decode(LiveSession.self, from: data)
        }
    }

    // MARK: This account's session

    func sessionStarted(_ session: TimerSession) {
        guard !isHidden, var payload = snapshot(session) else { return }
        payload["activityOnly"] = true
        socket.emit("session-start", payload) { _ in }
        publish(session)
    }

    func publish(_ session: TimerSession) {
        guard !isHidden, !app.timer.isPending, var payload = snapshot(session), session.remaining(at: app.timer.serverNow) > 0 else { return }
        payload["token"] = app.api.token
        // The app is on screen again, or still.
        payload["background"] = false
        socket.emit("session-sync", payload)
    }

    func sessionEnded(_ session: TimerSession, reason: String) {
        guard !isHidden, let payload = snapshot(session) else { return }
        socket.emit("session-end", ["sessionId": session.id, "reason": reason, "session": payload] as [String: Any]) { _ in }
    }

    private func snapshot(_ session: TimerSession) -> [String: Any]? {
        guard let user = app.user else { return nil }
        return [
            "id": session.id, "userId": user.id, "username": user.username, "avatarUrl": user.avatarUrl ?? NSNull(),
            "experience": user.experience ?? 0, "isPro": user.hasPro, "roomId": session.roomId ?? NSNull(),
            "task": session.task, "type": session.type.rawValue, "duration": session.duration,
            "timeRemaining": Int(session.remaining(at: app.timer.serverNow)),
            "startedAt": session.startedAt.formatted(.iso8601.year().month().day().timeZone(separator: .omitted).time(includingFractionalSeconds: true)),
            "status": session.status, "platform": "mobile",
        ]
    }

    // MARK: Messages for other clients

    func announceFriendChange(_ friendId: String) {
        guard let token = app.api.token else { return }
        socket.emit("friends-changed", ["token": token, "friendId": friendId])
    }

    func announceMessage(id: String) {
        guard let token = app.api.token else { return }
        socket.emit("chat-send", ["savedMessageId": id, "token": token, "roomId": NSNull()] as [String: Any])
    }

    func announceTyping(_ isTyping: Bool) {
        guard let token = app.api.token else { return }
        socket.emit("chat-typing", ["isTyping": isTyping, "token": token, "roomId": NSNull()] as [String: Any])
    }

    // MARK: Pairs

    func loadPairs() async {
        guard let result: ActivePairs = try? await app.api.get("/api/friends/active") else { return }
        let offset = result.serverNow - Date.now.milliseconds
        allPairs = result.pairs.filter { $0.end - offset > Date.now.milliseconds }
    }
}
