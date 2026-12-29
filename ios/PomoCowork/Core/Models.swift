import Foundation

nonisolated enum SessionType: String, Codable, CaseIterable, Identifiable {
    case work = "WORK"
    case shortBreak = "SHORT_BREAK"
    case longBreak = "LONG_BREAK"
    case tracking = "TIME_TRACKING"

    var id: String { rawValue }
    var isBreak: Bool { self == .shortBreak || self == .longBreak }
    var isFocus: Bool { !isBreak }

    var title: String {
        switch self {
        case .work: String(localized: "Focus")
        case .shortBreak: String(localized: "Short break")
        case .longBreak: String(localized: "Long break")
        case .tracking: String(localized: "Time tracking")
        }
    }
}

struct UserSettings: Codable, Equatable {
    var workDuration = 25
    var shortBreak = 5
    var longBreak = 15
    var longBreakAfter = 4
    var soundEnabled = true
    var soundVolume = 0.5
    var startSound: String? = "classic"
    var stopSound: String? = "classic"
    var notificationsEnabled = true
    /// Hides the current session from other people.
    var offline: Bool? = false

    func minutes(for type: SessionType) -> Int {
        switch type {
        case .work: workDuration
        case .shortBreak: shortBreak
        case .longBreak: longBreak
        case .tracking: 24 * 60
        }
    }
}

/// Pro is sold only on the website, so this version leaves its features out, also for members.
/// Turn it on together with In-App Purchase (App Review guideline 3.1.3(b)).
enum ProFeatures { nonisolated static let isIncluded = false }

struct User: Codable, Equatable, Identifiable {
    var id: String
    var email: String?
    var username: String
    var displayName: String?
    var avatarUrl: String?
    var description: String?
    /// Uses the app without registration.
    var isAnonymous: Bool?
    var isPro: Bool?
    var proExpiresAt: Date?
    var experience: Int?
    var currentStreak: Int?
    var settings: UserSettings?

    /// Membership on the server. What the app unlocks is `usesPro`.
    var hasPro: Bool { isPro == true && (proExpiresAt.map { $0 > .now } ?? true) }
    var usesPro: Bool { ProFeatures.isIncluded && hasPro }
}

struct AuthResponse: Decodable {
    let user: User
    let token: String
}

// MARK: - Timer

struct TimerSession: Codable, Equatable, Identifiable {
    var id: String
    var task: String
    var type: SessionType
    /// "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED" or "PAIRED".
    var status: String
    /// Minutes.
    var duration: Int
    var startedAt: Date
    var remainingSeconds: Int?
    /// Kept as text: the server compares it with its own value exactly.
    var updatedAt: String
    var workProjectId: String?
    var taskRecordId: String?
    var projectName: String?
    var roomId: String?
    /// The first start; `startedAt` moves forward with every pause.
    var originalStartedAt: Date?

    var isPaused: Bool { status == "PAUSED" }
    var totalSeconds: Int { duration * 60 }

    func remaining(at serverDate: Date) -> TimeInterval {
        if isPaused { return max(0, TimeInterval(remainingSeconds ?? totalSeconds)) }
        return min(max(0, TimeInterval(totalSeconds) - serverDate.timeIntervalSince(startedAt)), TimeInterval(totalSeconds))
    }

    func elapsed(at serverDate: Date) -> TimeInterval { TimeInterval(totalSeconds) - remaining(at: serverDate) }
}

struct TimerSnapshot: Decodable {
    struct Account: Decodable {
        let id: String
        let canTimeTrack: Bool
        let settings: UserSettings?
    }
    let serverNow: Double
    let session: TimerSession?
    let lastSession: TimerSession?
    let user: Account
}

/// The reply to a report about sessions that ran without a connection.
struct TimerSyncResult: Decodable {
    let snapshot: TimerSnapshot
    let progression: TimerWriteResult.Progression?

    private enum CodingKeys: CodingKey { case progression }

    init(from decoder: Decoder) throws {
        snapshot = try TimerSnapshot(from: decoder)
        progression = try decoder.container(keyedBy: CodingKeys.self).decodeIfPresent(TimerWriteResult.Progression.self, forKey: .progression)
    }
}

struct TimerWriteResult: Decodable {
    struct Progression: Decodable {
        struct RankUp: Decodable { let rankName: String }
        let experience: Int
        let currentStreak: Int
        let rankUp: RankUp?
    }
    let progression: Progression?
}

// MARK: - Projects

/// A project, or a task when `parentId` is set.
struct WorkItem: Codable, Equatable, Identifiable, Hashable {
    var id: String
    var parentId: String?
    var title: String
    var color: String?
    var completed: Bool
    var focusMinutes: Int?
    var lastWorkedAt: Date?
    var createdAt: Date?
}

// MARK: - Coworking

struct LiveSession: Decodable, Equatable, Identifiable {
    var id: String
    var userId: String?
    var username: String
    var avatarUrl: String?
    var roomId: String?
    var task: String
    var type: SessionType
    var duration: Double
    var timeRemaining: Double?
    var startedAt: Date
    var status: String?
    /// "mobile" when the timer was started on a phone.
    var platform: String?

    var isMobile: Bool { platform == "mobile" }
    var isPaused: Bool { status == "PAUSED" }

    func remaining(at date: Date) -> TimeInterval {
        if isPaused { return timeRemaining ?? duration * 60 }
        return max(0, duration * 60 - date.timeIntervalSince(startedAt))
    }
}

struct Person: Codable, Equatable, Identifiable, Hashable {
    var id: String
    var username: String
    var displayName: String?
    var avatarUrl: String?

    var name: String {
        let trimmed = displayName?.trimmingCharacters(in: .whitespaces) ?? ""
        return trimmed.isEmpty ? username : trimmed
    }
}

struct ActivePairs: Decodable {
    struct Pair: Decodable, Equatable, Identifiable {
        let members: [Person]
        let resting: Bool
        let start: Double
        let end: Double
        var id: String { members.map(\.id).joined(separator: ":") }
    }
    let pairs: [Pair]
    let serverNow: Double
}

// MARK: - Focus Friends

struct FocusPlan: Codable, Equatable {
    var minutes = 25
    var breaks = 1
    var rest = 5

    var totalMinutes: Int { minutes * (breaks + 1) + rest * breaks }
}

struct Contact: Decodable, Equatable, Identifiable {
    enum Group: String, Decodable { case friends, requests, find }
    var id: String
    var username: String
    var displayName: String?
    var avatarUrl: String?
    var group: Group
    var sent: Bool?
    var hidden: Bool?
    var busy: Bool?
    var task: String?
    var sessionId: String?
    var endsAt: Double
    /// Minutes focused together.
    var week: Int
    var total: Int
    var streak: Int

    var person: Person { Person(id: id, username: username, displayName: displayName, avatarUrl: avatarUrl) }
}

struct FriendInvitation: Decodable, Equatable, Identifiable {
    var id: String
    var friendId: String
    var plan: FocusPlan
    var incoming: Bool
    var joinId: String?
    var tracker: Bool
    var end: Double
    var expires: Double
}

struct FriendRound: Decodable, Equatable, Identifiable {
    var id: String
    var friendId: String
    var plan: FocusPlan
    var joinId: String?
    var tracker: Bool
    /// "focus" or "break".
    var phase: String
    var index: Int
    var start: Double
    var end: Double
    var taskId: String?
    var partnerTask: String?
    var heart: Double
    var focusedSeconds: Int
    var readyUntil: Double
    var waiting: Bool
    var ready: Bool
    var partnerReady: Bool
    var complete: Bool
    var alone: Bool

    var isRunning: Bool { !waiting && !complete }
    var isResting: Bool { phase == "break" }
}

struct FriendsSnapshot: Decodable {
    let people: [Contact]
    let round: FriendRound?
    let invitation: FriendInvitation?
    let serverNow: Double
}

struct ProfileFriends: Decodable {
    let friends: [Person]
    let total: Int
    /// "none", "incoming", "outgoing" or "friends".
    let relationship: String
    let nextOffset: Int?
}

// MARK: - Chat

struct ChatMessage: Decodable, Equatable, Identifiable {
    struct Reply: Decodable, Equatable { let id: String; let username: String; let text: String }
    let id: String
    let userId: String?
    let username: String
    let avatarUrl: String?
    let text: String
    let timestamp: Double
    var replyTo: Reply?

    var date: Date { Date(milliseconds: timestamp) }
}

struct ChatPage: Decodable {
    let items: [ChatMessage]
    let hasMore: Bool
}

// MARK: - Profiles and statistics

struct PublicProfile: Decodable {
    struct Details: Decodable {
        let id: String
        let username: String
        let avatarUrl: String?
        let description: String?
        let createdAt: Date
        let isPro: Bool
        let lastSeenAt: Date?
        let experience: Int
    }
    struct Totals: Decodable { let totalWorkHours: Double; let completedSessions: Int }
    let user: Details
    let stats: Totals
}

struct FocusDay: Decodable, Equatable, Identifiable {
    let date: String
    let minutes: Int
    var id: String { date }
}

struct PublicStats: Decodable {
    let currentStreak: Int
    let yearlyHeatmap: [FocusDay]
}

struct Statistics: Decodable {
    struct Today: Decodable { let minutes: Int; let sessions: Int }
    struct Summary: Decodable {
        let totalMinutes: Int
        let totalSessions: Int
        let currentStreak: Int
        let today: Today
    }
    struct Period: Decodable {
        struct Insights: Decodable { let hours: [Double]; let peak: Int? }
        let minutes: Int
        let completed: Int
        let activeDays: Int
        let change: Int?
        let insights: Insights?
    }
    struct Overview: Decodable {
        struct Longest: Decodable { let minutes: Int }
        let periods: [String: Period]
        let streakDays: [FocusDay]
        let bestStreak: Int
        let longestToday: Longest?
    }
    struct Project: Decodable, Identifiable {
        let name: String?
        let minutes: Int
        let share: Double
        let other: Bool?
        var id: String { other == true ? "other" : name ?? "none" }
    }
    struct Details: Decodable {
        let days: [FocusDay]
        let projects: [Project]
    }
    /// Calendar date in the requested timezone, "yyyy-MM-dd".
    let today: String
    let access: String
    let summary: Summary
    let overview: Overview
    let details: Details?

    var isPro: Bool { ProFeatures.isIncluded && access == "pro" }
}

// MARK: - Helpers

extension Date {
    init(milliseconds: Double) { self.init(timeIntervalSince1970: milliseconds / 1000) }
    var milliseconds: Double { timeIntervalSince1970 * 1000 }
}
