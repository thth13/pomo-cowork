import AVFoundation
import UserNotifications

struct TimerSound: Identifiable, Hashable {
    let id: String
    let name: String

    static let all: [TimerSound] = [
        .init(id: "classic", name: String(localized: "Classic")),
        .init(id: "bell", name: String(localized: "Bell")),
        .init(id: "chime", name: String(localized: "Soft chime")),
        .init(id: "digital", name: String(localized: "Digital")),
        .init(id: "wood", name: String(localized: "Wooden tap")),
        .init(id: "small-handbell", name: String(localized: "Small handbell")),
        .init(id: "bright-handbell", name: String(localized: "Bright handbell")),
        .init(id: "bronze-bell", name: String(localized: "Bronze bell")),
        .init(id: "resonant-bell", name: String(localized: "Resonant bell")),
        .init(id: "reception-bell", name: String(localized: "Reception bell")),
        .init(id: "door-chime", name: String(localized: "Door chime")),
        .init(id: "church-bell", name: String(localized: "Church bell")),
        .init(id: "pendulum-chime", name: String(localized: "Pendulum clock")),
        .init(id: "dreamcatcher", name: String(localized: "Dreamcatcher")),
        .init(id: "soft-gong", name: String(localized: "Soft gong")),
    ]
    /// These have separate start and end variants.
    private static let paired: Set = ["classic", "bell", "chime", "digital", "wood"]

    enum Cue: String { case start, end }

    static func name(for id: String?) -> String { all.first { $0.id == id }?.name ?? all[0].name }

    static func file(_ id: String?, _ cue: Cue) -> String {
        let sound = all.contains { $0.id == id } ? id! : "classic"
        return paired.contains(sound) ? "\(sound)-\(cue.rawValue)" : sound
    }
}

final class SoundPlayer {
    private var player: AVAudioPlayer?

    func play(_ id: String?, _ cue: TimerSound.Cue, volume: Double) {
        guard let url = Bundle.main.url(forResource: TimerSound.file(id, cue), withExtension: "caf") else { return }
        // Mix with music and respect the silent switch.
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        player = try? AVAudioPlayer(contentsOf: url)
        player?.volume = Float(min(max(volume, 0), 1))
        player?.play()
    }
}

/// Tells the user a phase ended while the app is in the background.
final class TimerNotifications: NSObject, UNUserNotificationCenterDelegate {
    enum Kind: String { case personal, shared }
    private let center = UNUserNotificationCenter.current()

    override init() {
        super.init()
        center.delegate = self
    }

    func requestPermission() async -> Bool {
        (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false
    }

    func isDenied() async -> Bool { await center.notificationSettings().authorizationStatus == .denied }

    func schedule(_ kind: Kind, after seconds: TimeInterval, title: String, body: String, settings: UserSettings) {
        cancel(kind)
        guard settings.notificationsEnabled, seconds >= 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.interruptionLevel = .active
        if settings.soundEnabled {
            content.sound = UNNotificationSound(named: .init("\(TimerSound.file(settings.stopSound, .end)).caf"))
        }
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
        center.add(UNNotificationRequest(identifier: kind.rawValue, content: content, trigger: trigger))
    }

    func cancel(_ kind: Kind) { center.removePendingNotificationRequests(withIdentifiers: [kind.rawValue]) }

    /// In the foreground the app plays its own cue, so the banner stays silent.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions { [] }
}
