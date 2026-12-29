import SwiftUI

@Observable
final class TimerStore {
    private struct Memory: Codable {
        var mode = SessionType.work
        var lastEndedId: String?
        var completedCount = 0
        var itemId: String?
        // Optional, so what earlier versions stored still loads.
        /// The session as last seen, to go on after a launch without a connection.
        var session: TimerSession?
        /// The session changed on this phone and the server does not know yet.
        var isDetached: Bool?
        /// Sessions that ended without a connection, waiting to be reported.
        var unreported: [OfflineEntry]?
        var clockOffset: TimeInterval?
        var canTrack: Bool?
    }
    struct Finished: Equatable { let type: SessionType; let minutes: Int; let rankName: String? }

    /// Long enough for a slow network; after that the phone goes on by itself.
    private static let timeout: TimeInterval = 8

    private(set) var session: TimerSession?
    private(set) var canTrack = false
    private(set) var isWorking = false
    /// True until the server has confirmed a new session, or the phone has given up on it.
    private(set) var isPending = false
    private(set) var clockOffset: TimeInterval = 0
    var errorMessage: String?
    var finished: Finished?
    private var memory = Memory()

    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private var deadline: Task<Void, Never>?
    @ObservationIgnored private var autoStart: Task<Void, Never>?
    @ObservationIgnored private var isFinishing = false
    @ObservationIgnored private var isReporting = false
    /// The session whose end has been played, so it sounds once.
    @ObservationIgnored private var soundedId: String?
    /// Grows with every local change, so older reads can be discarded.
    @ObservationIgnored private var revision = 0

    init(app: AppModel) { self.app = app }

    var serverNow: Date { .now + clockOffset }
    var mode: SessionType { session?.type ?? memory.mode }
    var isRunning: Bool { session.map { !$0.isPaused } ?? false }
    /// The phone runs this session on its own until the connection is back.
    var isDetached: Bool { memory.isDetached == true }
    /// Minutes that will reach the statistics later.
    var hasUnreported: Bool { memory.unreported?.isEmpty == false }
    var completedInCycle: Int { memory.completedCount % max(1, app.settings.longBreakAfter) }
    var selectedItemId: String? { session.map { $0.taskRecordId ?? $0.workProjectId } ?? memory.itemId }

    // MARK: Choices

    func select(mode: SessionType) {
        guard session == nil else { return }
        autoStart?.cancel()
        finished = nil
        memory.mode = mode
        persist()
    }

    func select(itemId: String?) {
        guard session == nil else { return }
        memory.itemId = itemId
        persist()
    }

    /// Forget a selection that was completed or deleted.
    func validateSelection(in items: [WorkItem]) {
        guard let id = memory.itemId else { return }
        let item = items.first { $0.id == id }
        let project = item?.parentId.flatMap { parent in items.first { $0.id == parent } } ?? item
        if item == nil || item?.completed == true || project?.completed == true {
            memory.itemId = nil
            persist()
        }
    }

    // MARK: Actions

    func start() async {
        guard session == nil, !isWorking else { return }
        autoStart?.cancel()
        finished = nil
        errorMessage = nil
        let mode = memory.mode, id = UUID().uuidString.lowercased(), now = serverNow
        let item = mode.isFocus ? app.projects.item(memory.itemId) : nil
        // With its own ID a session can be reported again, or later, without a duplicate.
        var body: [String: Any] = ["action": "start", "mode": mode.rawValue, "id": id]
        if let item {
            body["task"] = item.title
            body["workProjectId"] = item.parentId ?? item.id
            if item.parentId != nil { body["taskRecordId"] = item.id }
        }
        session = TimerSession(
            id: id, task: item?.title ?? mode.title, type: mode, status: "ACTIVE",
            duration: app.settings.minutes(for: mode), startedAt: now, updatedAt: "",
            workProjectId: item.map { $0.parentId ?? $0.id }, taskRecordId: item?.parentId == nil ? nil : item?.id, originalStartedAt: now
        )
        isPending = true
        app.sounds.playIfEnabled(app.settings, .start)
        await write {
            try await self.app.ensureUser()
            let created: TimerSession = try await self.app.api.post("/api/timer", timeout: Self.timeout, body)
            self.session = created
            self.isPending = false
            self.app.live.sessionStarted(created)
        } offline: { self.detach() }
        if session != nil, app.settings.notificationsEnabled {
            // Ask in context, once there is something to be notified about.
            if await app.notifications.requestPermission() { scheduleNotification() }
        }
    }

    func pause() async {
        guard var paused = session, !paused.isPaused, !isPending, !isWorking else { return }
        let remaining = paused.remaining(at: serverNow)
        guard remaining > 0 else { return }
        let body = command("pause", paused)
        paused.status = "PAUSED"
        paused.remainingSeconds = Int(remaining.rounded(.up))
        await change(to: paused, body)
    }

    func resume() async {
        guard var resumed = session, resumed.isPaused, !isWorking else { return }
        let body = command("resume", resumed)
        resumed.startedAt = serverNow - resumed.elapsed(at: serverNow)
        resumed.status = "ACTIVE"
        await change(to: resumed, body)
    }

    private func change(to changed: TimerSession, _ body: [String: Any]) async {
        session = changed
        guard !isDetached else { changedOffline(); return }
        await write {
            let saved: TimerSession = try await self.app.api.post("/api/timer", timeout: Self.timeout, body)
            self.session = saved
            self.app.live.publish(saved)
        } offline: { self.detach() }
    }

    func stop() async {
        guard let stopped = session, !isPending, !isWorking else { return }
        let body = command("stop", stopped), date = serverNow
        // Only a timer that runs out moves on to the next step. The remembered one may be older than a session from the website.
        memory.mode = stopped.type
        finished = nil
        session = nil
        guard !isDetached else {
            end(stopped, at: date, completed: false)
            changedOffline()
            return
        }
        await write {
            let result: TimerWriteResult = try await self.app.api.post("/api/timer", timeout: Self.timeout, body)
            self.app.live.sessionEnded(stopped, reason: "manual")
            if let progression = result.progression { self.app.apply(progression: progression) }
            self.memory.lastEndedId = stopped.id
            self.persist()
            if stopped.type.isFocus { self.app.sessionRecorded() }
        } offline: { self.end(stopped, at: date, completed: false) }
    }

    private func command(_ action: String, _ session: TimerSession) -> [String: Any] {
        ["action": action, "sessionId": session.id, "updatedAt": session.updatedAt]
    }

    private func write(_ operation: @escaping () async throws -> Void, offline: () -> Void) async {
        isWorking = true
        revision += 1
        let visit = app.visit
        sessionChanged()
        // Finish the write even if the screen that started it goes away.
        let result = await Task { try await operation() }.result
        isWorking = false
        guard visit == app.visit else { return }
        revision += 1
        if case .failure(APIError.offline) = result {
            offline()
            sessionChanged()
            return
        }
        if case .failure = result, isPending { session = nil }
        isPending = false
        sessionChanged()
        if case .failure(let error) = result {
            errorMessage = error.localizedDescription
            await refresh()
        }
    }

    // MARK: Without a connection

    /// The phone takes the session over and reports it once the server can be reached.
    private func detach() {
        isPending = false
        memory.isDetached = session != nil
        persist()
    }

    private func changedOffline() {
        revision += 1
        sessionChanged()
    }

    private func end(_ ended: TimerSession, at date: Date, completed: Bool) {
        memory.unreported = (memory.unreported ?? []) + [OfflineEntry(ending: ended, at: date, completed: completed)]
        memory.isDetached = false
        memory.lastEndedId = ended.id
        persist()
    }

    /// Reports what happened without a connection. Returns whether the server is up to date.
    @discardableResult
    func flush() async -> Bool {
        guard isDetached || hasUnreported else { return true }
        guard app.phase == .ready, !isReporting, !isWorking else { return false }
        isReporting = true
        defer { isReporting = false }
        do {
            try await app.ensureUser()
            let started = revision, visit = app.visit, current = isDetached ? session : nil
            // The server takes a hundred at a time.
            let entries = Array((memory.unreported ?? []).prefix(100))
            let isComplete = entries.count == memory.unreported?.count ?? 0
            let result: TimerSyncResult = try await app.api.post("/api/timer/sync", timeout: 20, [
                "sessions": entries.map(\.report), "current": isComplete ? current?.report(at: serverNow) ?? NSNull() : NSNull(),
            ])
            guard visit == app.visit else { return false }
            memory.unreported?.removeAll { entry in entries.contains { $0.session.id == entry.session.id } }
            persist()
            if let progression = result.progression { app.apply(progression: progression) }
            if !entries.isEmpty { app.sessionRecorded() }
            // Something was tapped in the meantime: that state goes out with the next report.
            guard isComplete, started == revision, !isWorking else { return false }
            memory.isDetached = false
            apply(result.snapshot)
            return true
        } catch { return false }
    }

    // MARK: Synchronization

    func refresh() async {
        guard app.phase == .ready, !isWorking, !isFinishing else { return }
        if isDetached { await finishIfDue() }
        guard await flush(), app.user != nil else { return }
        let started = revision
        guard let snapshot: TimerSnapshot = try? await app.api.get("/api/timer"),
              started == revision, app.user?.id == snapshot.user.id else { return }
        apply(snapshot)
        await finishIfDue()
    }

    private func finishIfDue() async {
        if let session, !session.isPaused, session.remaining(at: serverNow) <= 0 { await finish() }
    }

    private func apply(_ snapshot: TimerSnapshot) {
        clockOffset = snapshot.serverNow / 1000 - Date.now.timeIntervalSince1970
        canTrack = ProFeatures.isIncluded && snapshot.user.canTimeTrack
        if let settings = snapshot.user.settings, settings != app.user?.settings {
            app.apply(settings: settings)
            app.sounds.prepare(app.settings)
        }
        if !canTrack, memory.mode == .tracking { memory.mode = .work }

        let previous = session
        if let ended = snapshot.lastSession, ended.id != memory.lastEndedId {
            // First launch only learns the latest session, without counting it.
            if memory.lastEndedId != nil { advance(after: ended) }
            memory.lastEndedId = ended.id
            // The website was faster to close the session shown here.
            if let previous, previous.id == ended.id, ended.status == "COMPLETED" {
                playEnd(of: previous)
                finished = Finished(type: ended.type, minutes: ended.duration, rankName: nil)
            }
        }
        session = snapshot.session
        persist()
        if previous != session {
            sessionChanged()
            if let session { app.live.publish(session) }
        } else {
            // Also settles an activity left over from an earlier launch.
            showActivity()
        }
    }

    private func sessionChanged() {
        deadline?.cancel()
        deadline = nil
        persist()
        scheduleNotification()
        showActivity()
        guard let session, !session.isPaused, !isPending else { return }
        let seconds = session.remaining(at: serverNow) + 0.2
        deadline = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled else { return }
            await self?.finish()
        }
    }

    func settingsChanged() {
        app.sounds.prepare(app.settings)
        scheduleNotification()
    }

    private func scheduleNotification() {
        guard let session, !session.isPaused, session.type != .tracking else {
            app.notifications.cancel(.personal)
            return
        }
        app.notifications.schedule(
            .personal, after: session.remaining(at: serverNow),
            title: session.type.isBreak ? String(localized: "Break is over") : String(localized: "Focus session complete"),
            body: session.type.isBreak ? String(localized: "Ready for the next focus session?")
                : String(localized: "\(session.duration) min done. Time for a break."),
            settings: app.settings
        )
    }

    private func showActivity() {
        // Also before the server has answered: an activity can't be started once the app is in the background.
        app.activities.show(personal: session.map { session in
            let start = session.startedAt - clockOffset
            return .init(id: session.id, state: .init(
                type: session.type, detail: session.task == session.type.title ? nil : session.task,
                start: start, end: start + TimeInterval(session.totalSeconds),
                pausedRemaining: session.isPaused ? session.remaining(at: serverNow) : nil
            ))
        })
    }

    /// Played at the moment the time is up, whoever records the session. In the background the notification sounds instead,
    /// and coming back afterwards must not repeat it.
    private func playEnd(of ended: TimerSession) {
        guard app.isActive, soundedId != ended.id, ended.elapsedPastEnd(at: serverNow) < 15,
              ended.elapsedPastEnd(at: app.activeSince + clockOffset) < 0 else { return }
        soundedId = ended.id
        app.sounds.playIfEnabled(app.settings, .end)
    }

    private func finish() async {
        guard let done = session, !done.isPaused, !isFinishing, !isWorking, done.remaining(at: serverNow) <= 0 else { return }
        isFinishing = true
        let isPrompt = app.isActive && done.elapsedPastEnd(at: serverNow) < 5
        playEnd(of: done)
        let visit = app.visit
        do {
            guard !isDetached else { throw APIError.offline }
            let result: TimerWriteResult = try await app.api.post("/api/timer", timeout: Self.timeout, command("complete", done))
            guard visit == app.visit else { isFinishing = false; return }
            settle(done, rankName: result.progression?.rankUp?.rankName)
            if let progression = result.progression { app.apply(progression: progression) }
            app.live.sessionEnded(done, reason: "completed")
            if done.type == .work, let itemId = done.taskRecordId ?? done.workProjectId {
                let _: API.Ignored? = try? await app.api.put("/api/tasks/\(itemId)", ["incrementPomodoro": true])
            }
            if done.type.isFocus { app.sessionRecorded() }
            isFinishing = false
            if isPrompt, Preferences.autoStart { startSoon() }
        } catch {
            isFinishing = false
            guard visit == app.visit else { return }
            if case APIError.stale = error {
                // Another client finished it, or the clocks disagree by a moment.
                try? await Task.sleep(for: .seconds(1))
                await refresh()
            } else if case APIError.offline = error {
                end(done, at: serverNow, completed: true)
                settle(done, rankName: nil)
                if isPrompt, Preferences.autoStart { startSoon() }
            } else if app.isActive {
                deadline = Task { [weak self] in
                    try? await Task.sleep(for: .seconds(5))
                    guard !Task.isCancelled else { return }
                    await self?.finish()
                }
            }
        }
    }

    private func settle(_ done: TimerSession, rankName: String?) {
        revision += 1
        session = nil
        memory.lastEndedId = done.id
        advance(after: done, completed: true)
        sessionChanged()
        finished = Finished(type: done.type, minutes: done.duration, rankName: rankName)
    }

    private func startSoon() {
        autoStart = Task { [weak self] in
            // Let the end be heard before the next start.
            try? await Task.sleep(for: .seconds(max(1.5, min(self?.app.sounds.remaining ?? 0, 4))))
            guard !Task.isCancelled, let self, app.isActive, app.friends.round == nil else { return }
            await start()
        }
    }

    private func advance(after ended: TimerSession, completed: Bool? = nil) {
        let completed = completed ?? (ended.status == "COMPLETED")
        guard completed, ended.type == .work else {
            // Stopped on the website while it was shown here: stay on its step.
            if !completed, ended.id == session?.id { memory.mode = ended.type }
            else if memory.mode != .tracking { memory.mode = .work }
            return
        }
        memory.completedCount += 1
        memory.mode = Self.breakAfter(completed: memory.completedCount, longBreakAfter: app.settings.longBreakAfter)
    }

    static func breakAfter(completed: Int, longBreakAfter: Int) -> SessionType {
        completed.isMultiple(of: max(1, longBreakAfter)) ? .longBreak : .shortBreak
    }

    // MARK: Storage

    private static let nobody = "nobody"
    private static func key(_ userId: String) -> String { "timer:\(userId)" }
    private var storageKey: String { Self.key(app.user?.id ?? Self.nobody) }

    func load() {
        memory = Self.read(storageKey) ?? Memory()
        clockOffset = memory.clockOffset ?? 0
        canTrack = ProFeatures.isIncluded && memory.canTrack == true
        if !canTrack, memory.mode == .tracking { memory.mode = .work }
        session = memory.session
        if session != nil { sessionChanged() }
    }

    /// What was done before there was an account belongs to the new one.
    func adoptMemory() {
        guard let user = app.user, let earlier = Self.read(Self.key(Self.nobody)) else { return }
        UserDefaults.standard.removeObject(forKey: Self.key(Self.nobody))
        guard var own = Self.read(storageKey) else {
            UserDefaults.standard.set(try? JSONEncoder().encode(earlier), forKey: Self.key(user.id))
            return
        }
        own.unreported = (own.unreported ?? []) + (earlier.unreported ?? [])
        if own.session == nil, earlier.isDetached == true {
            own.session = earlier.session
            own.isDetached = true
        }
        UserDefaults.standard.set(try? JSONEncoder().encode(own), forKey: storageKey)
    }

    private static func read(_ key: String) -> Memory? {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(Memory.self, from: $0) }
    }

    private func persist() {
        memory.session = isPending ? nil : session
        memory.clockOffset = clockOffset
        memory.canTrack = canTrack
        UserDefaults.standard.set(try? JSONEncoder().encode(memory), forKey: storageKey)
    }

    func reset() {
        revision += 1
        deadline?.cancel()
        autoStart?.cancel()
        app.notifications.cancel(.personal)
        session = nil
        isPending = false
        soundedId = nil
        finished = nil
        errorMessage = nil
        clockOffset = 0
        canTrack = false
        memory = Memory()
    }
}

extension TimerSession {
    func elapsedPastEnd(at date: Date) -> TimeInterval { date.timeIntervalSince(startedAt) - TimeInterval(totalSeconds) }
}

extension SoundPlayer {
    func playIfEnabled(_ settings: UserSettings, _ cue: TimerSound.Cue) {
        guard settings.soundEnabled else { return }
        play(cue == .start ? settings.startSound : settings.stopSound, cue, volume: settings.soundVolume)
    }
}

/// Choices that only make sense on this device.
enum Preferences {
    static let autoStartKey = "autoStart", keepAwakeKey = "keepAwake"
    static var autoStart: Bool { UserDefaults.standard.bool(forKey: autoStartKey) }
}
