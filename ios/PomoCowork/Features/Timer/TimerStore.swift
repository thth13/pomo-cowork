import SwiftUI

@Observable
final class TimerStore {
    private struct Memory: Codable {
        var mode = SessionType.work
        var lastEndedId: String?
        var completedCount = 0
        var itemId: String?
    }
    struct Finished: Equatable { let type: SessionType; let minutes: Int; let rankName: String? }

    private static let pendingId = "pending"

    private(set) var session: TimerSession?
    private(set) var canTrack = false
    private(set) var isWorking = false
    private(set) var clockOffset: TimeInterval = 0
    var errorMessage: String?
    var finished: Finished?
    private var memory = Memory()

    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private var deadline: Task<Void, Never>?
    @ObservationIgnored private var autoStart: Task<Void, Never>?
    @ObservationIgnored private var isFinishing = false
    /// Grows with every local change, so older reads can be discarded.
    @ObservationIgnored private var revision = 0

    init(app: AppModel) { self.app = app }

    var serverNow: Date { .now + clockOffset }
    var mode: SessionType { session?.type ?? memory.mode }
    var isRunning: Bool { session.map { !$0.isPaused } ?? false }
    /// True until the server has confirmed a new session.
    var isPending: Bool { session?.id == Self.pendingId }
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
        let mode = memory.mode
        let item = mode.isFocus ? app.projects.item(memory.itemId) : nil
        var body: [String: Any] = ["action": "start", "mode": mode.rawValue]
        if let item {
            body["task"] = item.title
            body["workProjectId"] = item.parentId ?? item.id
            if item.parentId != nil { body["taskRecordId"] = item.id }
        }
        session = TimerSession(
            id: Self.pendingId, task: item?.title ?? mode.title, type: mode, status: "ACTIVE",
            duration: app.settings.minutes(for: mode), startedAt: serverNow, updatedAt: "",
            workProjectId: item.map { $0.parentId ?? $0.id }, taskRecordId: item?.parentId == nil ? nil : item?.id
        )
        app.sounds.playIfEnabled(app.settings, .start)
        await write {
            let created: TimerSession = try await self.app.api.post("/api/timer", body)
            self.session = created
            self.app.live.sessionStarted(created)
        }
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
        session = paused
        await write {
            let saved: TimerSession = try await self.app.api.post("/api/timer", body)
            self.session = saved
            self.app.live.publish(saved)
        }
    }

    func resume() async {
        guard var resumed = session, resumed.isPaused, !isWorking else { return }
        let body = command("resume", resumed)
        resumed.startedAt = serverNow - resumed.elapsed(at: serverNow)
        resumed.status = "ACTIVE"
        session = resumed
        await write {
            let saved: TimerSession = try await self.app.api.post("/api/timer", body)
            self.session = saved
            self.app.live.publish(saved)
        }
    }

    func stop() async {
        guard let stopped = session, !isPending, !isWorking else { return }
        let body = command("stop", stopped)
        session = nil
        await write {
            let result: TimerWriteResult = try await self.app.api.post("/api/timer", body)
            self.app.live.sessionEnded(stopped, reason: "manual")
            if let progression = result.progression { self.app.apply(progression: progression) }
            if stopped.type.isBreak { self.memory.mode = .work }
            self.memory.lastEndedId = stopped.id
            self.persist()
            if stopped.type.isFocus { self.app.sessionRecorded() }
        }
    }

    private func command(_ action: String, _ session: TimerSession) -> [String: Any] {
        ["action": action, "sessionId": session.id, "updatedAt": session.updatedAt]
    }

    private func write(_ operation: @escaping () async throws -> Void) async {
        isWorking = true
        revision += 1
        let token = app.api.token
        sessionChanged()
        // Finish the write even if the screen that started it goes away.
        let result = await Task { try await operation() }.result
        isWorking = false
        guard token == app.api.token else { return }
        revision += 1
        sessionChanged()
        if case .failure(let error) = result {
            errorMessage = error.localizedDescription
            if isPending { session = nil; sessionChanged() }
            await refresh()
        }
    }

    // MARK: Synchronization

    func refresh() async {
        guard app.phase == .ready, !isWorking, !isFinishing else { return }
        let started = revision
        guard let snapshot: TimerSnapshot = try? await app.api.get("/api/timer"),
              started == revision, app.user?.id == snapshot.user.id else { return }
        clockOffset = snapshot.serverNow / 1000 - Date.now.timeIntervalSince1970
        canTrack = snapshot.user.canTimeTrack
        if let settings = snapshot.user.settings, settings != app.user?.settings { app.apply(settings: settings) }
        if !canTrack, memory.mode == .tracking { memory.mode = .work }

        if let ended = snapshot.lastSession, ended.id != memory.lastEndedId {
            // First launch only learns the latest session, without counting it.
            if memory.lastEndedId != nil { advance(after: ended) }
            memory.lastEndedId = ended.id
        }
        persist()
        let previous = session
        session = snapshot.session
        if previous != session {
            sessionChanged()
            if let session { app.live.publish(session) }
        } else {
            // Also settles an activity left over from an earlier launch.
            showActivity()
        }
        if let session, !session.isPaused, session.remaining(at: serverNow) <= 0 { await finish() }
    }

    private func sessionChanged() {
        deadline?.cancel()
        deadline = nil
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

    func settingsChanged() { scheduleNotification() }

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
        // A new session gets its lasting id from the server.
        guard !isPending else { return }
        app.activities.show(personal: session.map { session in
            let start = session.startedAt - clockOffset
            return .init(id: session.id, state: .init(
                type: session.type, detail: session.task == session.type.title ? nil : session.task,
                start: start, end: start + TimeInterval(session.totalSeconds),
                pausedRemaining: session.isPaused ? session.remaining(at: serverNow) : nil
            ))
        })
    }

    private func finish() async {
        guard let done = session, !done.isPaused, !isFinishing, !isWorking else { return }
        isFinishing = true
        let isPrompt = app.isActive && done.remaining(at: serverNow) <= 0 && done.elapsedPastEnd(at: serverNow) < 5
        if isPrompt { app.sounds.playIfEnabled(app.settings, .end) }
        let token = app.api.token
        do {
            let result: TimerWriteResult = try await app.api.post("/api/timer", command("complete", done))
            guard token == app.api.token else { isFinishing = false; return }
            revision += 1
            session = nil
            memory.lastEndedId = done.id
            advance(after: done, completed: true)
            persist()
            sessionChanged()
            finished = Finished(type: done.type, minutes: done.duration, rankName: result.progression?.rankUp?.rankName)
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
            guard token == app.api.token else { return }
            if case APIError.stale = error {
                // Another client finished it, or the clocks disagree by a moment.
                try? await Task.sleep(for: .seconds(1))
                await refresh()
            } else if app.isActive {
                deadline = Task { [weak self] in
                    try? await Task.sleep(for: .seconds(5))
                    guard !Task.isCancelled else { return }
                    await self?.finish()
                }
            }
        }
    }

    private func startSoon() {
        autoStart = Task { [weak self] in
            try? await Task.sleep(for: .seconds(1.5))
            guard !Task.isCancelled, let self, app.isActive, app.friends.round == nil else { return }
            await start()
        }
    }

    private func advance(after ended: TimerSession, completed: Bool? = nil) {
        guard completed ?? (ended.status == "COMPLETED"), ended.type == .work else {
            if memory.mode != .tracking { memory.mode = .work }
            return
        }
        memory.completedCount += 1
        memory.mode = Self.breakAfter(completed: memory.completedCount, longBreakAfter: app.settings.longBreakAfter)
    }

    static func breakAfter(completed: Int, longBreakAfter: Int) -> SessionType {
        completed.isMultiple(of: max(1, longBreakAfter)) ? .longBreak : .shortBreak
    }

    // MARK: Storage

    private var storageKey: String? { app.user.map { "timer:\($0.id)" } }

    func load() {
        guard let storageKey else { return }
        memory = UserDefaults.standard.data(forKey: storageKey).flatMap { try? JSONDecoder().decode(Memory.self, from: $0) } ?? Memory()
    }

    private func persist() {
        guard let storageKey else { return }
        UserDefaults.standard.set(try? JSONEncoder().encode(memory), forKey: storageKey)
    }

    func reset() {
        revision += 1
        deadline?.cancel()
        autoStart?.cancel()
        app.notifications.cancel(.personal)
        session = nil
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
