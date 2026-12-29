import Foundation

/// What the app needs to open without a connection, or before there is an account.
enum AccountCache {
    private static let userKey = "account", settingsKey = "unsavedSettings"

    static var user: User? {
        get { read(userKey) }
        set { write(newValue, userKey) }
    }

    /// Timer settings the server has not accepted yet.
    static var settings: UserSettings? {
        get { read(settingsKey) }
        set { write(newValue, settingsKey) }
    }

    static func projects(of userId: String) -> [WorkItem]? { read("projects:\(userId)") }
    static func store(projects: [WorkItem]?, of userId: String) { write(projects, "projects:\(userId)") }

    private static func read<T: Decodable>(_ key: String) -> T? {
        UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }

    private static func write<T: Encodable>(_ value: T?, _ key: String) {
        if let value, let data = try? JSONEncoder().encode(value) { UserDefaults.standard.set(data, forKey: key) } else { UserDefaults.standard.removeObject(forKey: key) }
    }
}
