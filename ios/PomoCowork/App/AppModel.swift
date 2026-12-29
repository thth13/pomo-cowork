import SwiftUI

/// Owns the account, the connection and one store per feature.
@Observable
final class AppModel {
    enum Phase { case loading, ready, unavailable }

    private(set) var phase = Phase.loading
    /// Nil until someone signs in or starts a timer; the first start creates a guest, as on the website.
    private(set) var user: User? { didSet { AccountCache.user = user } }
    /// Grows when another account takes over, so screens start over. A new guest keeps them.
    private(set) var visit = 0
    var tab = AppTab.timer
    /// Offers to sign in or register, over any tab.
    var showsAuth = false

    let api = API()
    let sounds = SoundPlayer()
    let notifications = TimerNotifications()
    let activities = LiveActivities()
    @ObservationIgnored private let connectivity = Connectivity()
    @ObservationIgnored private var guestCreation: Task<Void, any Error>?
    @ObservationIgnored private(set) lazy var timer = TimerStore(app: self)
    @ObservationIgnored private(set) lazy var projects = ProjectsStore(app: self)
    @ObservationIgnored private(set) lazy var live = LiveStore(app: self)
    @ObservationIgnored private(set) lazy var friends = FriendsStore(app: self)
    @ObservationIgnored private(set) lazy var chat = ChatStore(app: self)
    @ObservationIgnored private(set) lazy var safety = SafetyStore(app: self)
    @ObservationIgnored private(set) lazy var stats = StatsStore(app: self)

    /// Whether the app is on screen. Drives polling, the socket and sounds.
    private(set) var isActive = false
    @ObservationIgnored private(set) var activeSince = Date.distantPast

    /// Without registration everything personal works; talking to other people needs an account.
    var isGuest: Bool { user?.isAnonymous ?? true }

    var settings: UserSettings { unsavedSettings ?? user?.settings ?? UserSettings() }

    /// Changes made without an account or a connection. They reach the server with the next chance.
    private var unsavedSettings = AccountCache.settings { didSet { AccountCache.settings = unsavedSettings } }

    init() {
        api.token = Keychain.token
        api.onUnauthorized = { [weak self] in self?.refused($0) }
        connectivity.start { [weak self] in self?.reconnected() }
    }

    // MARK: Account

    func restore() async {
        guard api.token != nil else { begin(); return }
        if let known = AccountCache.user {
            // Opens at once, also without a connection.
            enter(known)
            await reloadUser()
            return
        }
        phase = .loading
        do {
            enter(try await api.get("/api/auth/me"))
        } catch APIError.unauthorized {
        } catch {
            if !error.isCancellation { phase = .unavailable }
        }
    }

    /// Creates the guest that will own the first session or project.
    func ensureUser() async throws {
        if user == nil {
            let creation = guestCreation ?? Task {
                let response: AuthResponse = try await api.post("/api/auth/guest", timeout: 10, [:])
                // Someone may have signed in meanwhile.
                guard user == nil else { return }
                api.token = response.token
                Keychain.token = response.token
                user = response.user
                timer.adoptMemory()
                live.announce()
            }
            guestCreation = creation
            defer { guestCreation = nil }
            try await creation.value
        }
        try await saveSettings()
    }

    func logIn(email: String, password: String) async throws {
        await timer.flush()
        let response: AuthResponse = try await api.post("/api/auth/login", ["email": email, "password": password])
        accept(response)
    }

    func register(email: String, username: String, password: String) async throws {
        await timer.flush()
        let response: AuthResponse = try await api.post("/api/auth/register", withGuest([
            "email": email, "username": username, "password": password, "confirmPassword": password,
        ]))
        accept(response, keepsSettings: true)
    }

    func logIn(google grant: GoogleSignIn.Grant) async throws {
        await timer.flush()
        let response: AuthResponse = try await api.post("/api/auth/google/app", withGuest(["code": grant.code, "codeVerifier": grant.verifier]))
        accept(response)
    }

    func logIn(apple grant: AppleSignIn.Grant) async throws {
        await timer.flush()
        var body: [String: Any] = ["code": grant.code]
        body["name"] = grant.name
        let response: AuthResponse = try await api.post("/api/auth/apple", withGuest(body))
        accept(response)
    }

    /// A new account takes over the sessions and projects made before registration.
    private func withGuest(_ body: [String: Any]) -> [String: Any] {
        guard isGuest, let id = user?.id else { return body }
        return body.merging(["anonymousId": id]) { $1 }
    }

    /// Returns whether there is an account, and offers to sign in if not.
    func requireAccount() -> Bool {
        if isGuest { showsAuth = true }
        return !isGuest
    }

    private func accept(_ response: AuthResponse, keepsSettings: Bool = false) {
        let settings = keepsSettings ? unsavedSettings : nil
        leave()
        unsavedSettings = settings
        api.token = response.token
        Keychain.token = response.token
        enter(response.user)
    }

    private func enter(_ user: User) {
        self.user = user
        phase = .ready
        showsAuth = false
        timer.adoptMemory()
        timer.load()
        projects.load(cachedFor: user.id)
        if isActive { resume() }
    }

    /// Without an account the timer is ready to start, and the room and the chat can be seen.
    private func begin() {
        phase = .ready
        timer.load()
        if isActive { resume() }
    }

    func logOut() {
        leave()
        // The app goes on without an account, as the website does.
        begin()
    }

    private func refused(_ path: String) {
        // The token is the only key to a guest's data, so only the account check itself may drop it.
        if isGuest, path != "/api/auth/me" { return }
        logOut()
    }

    /// Forgets the current account or guest on this device.
    private func leave() {
        api.token = nil
        Keychain.token = nil
        live.stop()
        timer.reset()
        projects.reset()
        friends.reset()
        chat.reset()
        safety.reset()
        stats.reset()
        activities.reset()
        if let id = user?.id { AccountCache.store(projects: nil, of: id) }
        user = nil
        unsavedSettings = nil
        tab = .timer
        visit += 1
    }

    func deleteAccount(password: String) async throws {
        try await api.delete("/api/auth/me", ["password": password])
        logOut()
    }

    func deleteAccount(google grant: GoogleSignIn.Grant) async throws {
        try await api.delete("/api/auth/me", ["googleCode": grant.code, "codeVerifier": grant.verifier])
        logOut()
    }

    func deleteAccount(apple grant: AppleSignIn.Grant) async throws {
        try await api.delete("/api/auth/me", ["appleCode": grant.code])
        logOut()
    }

    func reloadUser() async {
        guard api.token != nil else { return }
        let token = api.token
        guard let fresh: User = try? await api.get("/api/auth/me"), token == api.token, user != nil else { return }
        let changed = fresh.username != user?.username || fresh.avatarUrl != user?.avatarUrl
        user = fresh
        if changed { live.announce() }
    }

    func apply(settings: UserSettings) { user?.settings = settings }

    func apply(progression: TimerWriteResult.Progression) {
        user?.experience = progression.experience
        user?.currentStreak = progression.currentStreak
    }

    /// Timer settings also work without an account or a connection.
    func save(settings: UserSettings) async throws {
        unsavedSettings = settings
        timer.settingsChanged()
        guard user != nil else { return }
        do { try await saveSettings() } catch APIError.offline {}
    }

    private func saveSettings() async throws {
        guard user != nil, let settings = unsavedSettings else { return }
        let updated: User = try await api.put("/api/settings", [
            "workDuration": settings.workDuration, "shortBreak": settings.shortBreak, "longBreak": settings.longBreak,
            "longBreakAfter": settings.longBreakAfter, "soundEnabled": settings.soundEnabled, "soundVolume": settings.soundVolume,
            "startSound": settings.startSound ?? "classic", "stopSound": settings.stopSound ?? "classic",
            "notificationsEnabled": settings.notificationsEnabled,
        ])
        if let hidden = settings.offline, hidden != (updated.settings?.offline ?? false) { try await saveHidden(hidden) }
        // Keep a change made while this one was on its way.
        guard unsavedSettings == settings else { return }
        user?.settings = updated.settings
        user?.settings?.offline = settings.offline
        unsavedSettings = nil
    }

    /// Saves any subset of the profile fields.
    func save(_ changes: [String: Any]) async throws {
        let updated: User = try await api.put("/api/settings", changes)
        let renamed = updated.username != user?.username || updated.avatarUrl != user?.avatarUrl
        user = updated
        if renamed { live.announce() }
    }

    func uploadAvatar(_ jpeg: Data) async throws {
        struct Result: Decodable { let avatarUrl: String? }
        let result: Result = try await api.upload("/api/upload/avatar", field: "avatar", jpeg: jpeg)
        user?.avatarUrl = result.avatarUrl
        live.announce()
    }

    func setHidden(_ hidden: Bool) async throws {
        if user == nil {
            var changed = settings
            changed.offline = hidden
            unsavedSettings = changed
        } else {
            try await saveHidden(hidden)
            unsavedSettings?.offline = hidden
            user?.settings?.offline = hidden
        }
        live.visibilityChanged()
    }

    private func saveHidden(_ hidden: Bool) async throws {
        let _: API.Ignored = try await api.put("/api/settings/workspace", ["offline": hidden])
    }

    // MARK: Lifecycle

    func setActive(_ active: Bool) {
        guard active != isActive else { return }
        isActive = active
        if active { activeSince = .now }
        guard phase == .ready else { return }
        if active { resume() } else { live.leaveScreen() }
    }

    private func reconnected() {
        guard isActive else { return }
        if phase == .ready { resume() } else if phase == .unavailable { Task { await restore() } }
    }

    private func resume() {
        sounds.prepare(settings)
        live.start()
        Task {
            await timer.refresh()
            try? await saveSettings()
        }
        Task { await projects.load() }
        guard !isGuest else { return }
        Task { await friends.refresh(full: true) }
        Task { try? await safety.load() }
    }

    /// A focus session was recorded, here or together with a friend.
    func sessionRecorded() {
        Task { await stats.load() }
        Task { await projects.load() }
        Task { await reloadUser() }
    }
}

enum AppTab: Hashable { case timer, together, chat, stats, profile }
