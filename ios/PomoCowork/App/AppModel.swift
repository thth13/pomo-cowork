import SwiftUI

/// Owns the account, the connection and one store per feature.
@Observable
final class AppModel {
    enum Phase { case loading, ready, unavailable }

    private(set) var phase = Phase.loading
    private(set) var user: User?
    var tab = AppTab.timer
    /// Offers to sign in or register, over any tab.
    var showsAuth = false

    let api = API()
    let sounds = SoundPlayer()
    let notifications = TimerNotifications()
    let activities = LiveActivities()
    @ObservationIgnored private(set) lazy var timer = TimerStore(app: self)
    @ObservationIgnored private(set) lazy var projects = ProjectsStore(app: self)
    @ObservationIgnored private(set) lazy var live = LiveStore(app: self)
    @ObservationIgnored private(set) lazy var friends = FriendsStore(app: self)
    @ObservationIgnored private(set) lazy var chat = ChatStore(app: self)
    @ObservationIgnored private(set) lazy var safety = SafetyStore(app: self)
    @ObservationIgnored private(set) lazy var stats = StatsStore(app: self)

    /// Whether the app is on screen. Drives polling, the socket and sounds.
    private(set) var isActive = false

    /// Without registration everything personal works; talking to other people needs an account.
    var isGuest: Bool { user?.isAnonymous == true }

    var settings: UserSettings { user?.settings ?? UserSettings() }

    init() {
        api.token = Keychain.token
        api.onUnauthorized = { [weak self] in self?.refused($0) }
    }

    // MARK: Account

    func restore() async {
        phase = .loading
        do {
            if api.token == nil {
                accept(try await api.post("/api/auth/guest", [:]))
            } else {
                enter(try await api.get("/api/auth/me"))
            }
        } catch APIError.unauthorized {
        } catch {
            if !error.isCancellation { phase = .unavailable }
        }
    }

    func logIn(email: String, password: String) async throws {
        let response: AuthResponse = try await api.post("/api/auth/login", ["email": email, "password": password])
        accept(response)
    }

    func register(email: String, username: String, password: String) async throws {
        let response: AuthResponse = try await api.post("/api/auth/register", withGuest([
            "email": email, "username": username, "password": password, "confirmPassword": password,
        ]))
        accept(response)
    }

    func logIn(google grant: GoogleSignIn.Grant) async throws {
        let response: AuthResponse = try await api.post("/api/auth/google/app", withGuest(["code": grant.code, "codeVerifier": grant.verifier]))
        accept(response)
    }

    func logIn(apple grant: AppleSignIn.Grant) async throws {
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

    private func accept(_ response: AuthResponse) {
        if user != nil { leave() }
        api.token = response.token
        Keychain.token = response.token
        enter(response.user)
    }

    private func enter(_ user: User) {
        self.user = user
        phase = .ready
        showsAuth = false
        timer.load()
        if isActive { resume() }
    }

    func logOut() {
        leave()
        // The app goes on without an account, as the website does.
        phase = .loading
        Task { await restore() }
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
        user = nil
        tab = .timer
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
        let token = api.token
        guard let fresh: User = try? await api.get("/api/auth/me"), token == api.token else { return }
        let changed = fresh.username != user?.username || fresh.avatarUrl != user?.avatarUrl
        user = fresh
        if changed { live.announce() }
    }

    func apply(settings: UserSettings) { user?.settings = settings }

    func apply(progression: TimerWriteResult.Progression) {
        user?.experience = progression.experience
        user?.currentStreak = progression.currentStreak
    }

    /// Saves any subset of the timer settings or profile fields.
    func save(_ changes: [String: Any]) async throws {
        let updated: User = try await api.put("/api/settings", changes)
        let renamed = updated.username != user?.username || updated.avatarUrl != user?.avatarUrl
        user = updated
        timer.settingsChanged()
        if renamed { live.announce() }
    }

    func uploadAvatar(_ jpeg: Data) async throws {
        struct Result: Decodable { let avatarUrl: String? }
        let result: Result = try await api.upload("/api/upload/avatar", field: "avatar", jpeg: jpeg)
        user?.avatarUrl = result.avatarUrl
        live.announce()
    }

    func setHidden(_ hidden: Bool) async throws {
        struct Preferences: Decodable { let offline: Bool }
        let saved: Preferences = try await api.put("/api/settings/workspace", ["offline": hidden])
        user?.settings?.offline = saved.offline
        live.visibilityChanged()
    }

    // MARK: Lifecycle

    func setActive(_ active: Bool) {
        guard active != isActive else { return }
        isActive = active
        guard phase == .ready else { return }
        if active { resume() } else { live.stop() }
    }

    private func resume() {
        live.start()
        Task { await timer.refresh() }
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
