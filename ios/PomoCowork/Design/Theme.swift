import SwiftUI

enum Theme {
    static let background = Color(light: 0xF6F3EB, dark: 0x111310)
    static let surface = Color(light: 0xFFFFFF, dark: 0x1C1F1A)
    /// Tracks, chips and empty chart cells.
    static let fill = Color(light: 0xE9E5D9, dark: 0x2A2E27)
    static let ink = Color(light: 0x262D27, dark: 0xF1EFE7)
    static let muted = Color(light: 0x656D61, dark: 0x9FA79A)

    /// Text and marks on the background.
    static let tomato = Color(light: 0xC8462F, dark: 0xF0836E)
    static let leaf = Color(light: 0x4F7A56, dark: 0x8DBB90)
    static let sky = Color(light: 0x4A6B8A, dark: 0x92B4D3)

    /// Backgrounds behind white text, in both appearances.
    static let tomatoFill = Color(light: 0xC8462F, dark: 0xB33E29)
    static let leafFill = Color(light: 0x4F7A56, dark: 0x3F6646)
    static let skyFill = Color(light: 0x4A6B8A, dark: 0x3C5A76)
}

extension SessionType {
    var tint: Color {
        switch self {
        case .work, .tracking: Theme.tomato
        case .shortBreak: Theme.leaf
        case .longBreak: Theme.sky
        }
    }

    var fill: Color {
        switch self {
        case .work, .tracking: Theme.tomatoFill
        case .shortBreak: Theme.leafFill
        case .longBreak: Theme.skyFill
        }
    }

    var symbol: String {
        switch self {
        case .work: "timer"
        case .shortBreak: "cup.and.saucer.fill"
        case .longBreak: "figure.walk"
        case .tracking: "stopwatch"
        }
    }
}

extension Color {
    /// The same in light and dark, for screens that choose their own backdrop.
    nonisolated init(hex: UInt32) { self.init(uiColor: UIColor(hex: hex)) }

    /// SwiftUI also resolves colors on its rendering thread, so the provider must not be tied to the main actor.
    nonisolated init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { @Sendable traits in UIColor(hex: traits.userInterfaceStyle == .dark ? dark : light) })
    }
}

private extension UIColor {
    nonisolated convenience init(hex: UInt32) {
        self.init(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

/// The website's project palette (`--project-color-*`).
enum ProjectColor: String, CaseIterable, Identifiable {
    case red, orange, gold, green, teal, blue, purple, pink, coral, amber, olive, lime, emerald, cyan, sky, indigo, magenta, brown, slate
    var id: String { rawValue }

    var color: Color {
        switch self {
        case .red: Color(light: 0xA33732, dark: 0xF0A49A)
        case .orange: Color(light: 0x985014, dark: 0xEDB27B)
        case .gold: Color(light: 0x79600C, dark: 0xDCC777)
        case .green: Color(light: 0x3F713E, dark: 0xA5CE94)
        case .teal: Color(light: 0x26736B, dark: 0x8DCEC3)
        case .blue: Color(light: 0x345FAD, dark: 0xA3BFF3)
        case .purple: Color(light: 0x7850A0, dark: 0xCBB0E8)
        case .pink: Color(light: 0xA13E70, dark: 0xE9A6C8)
        case .coral: Color(light: 0xA8493B, dark: 0xF4AD98)
        case .amber: Color(light: 0x925D0B, dark: 0xEFC17B)
        case .olive: Color(light: 0x627026, dark: 0xBFCC85)
        case .lime: Color(light: 0x4E781E, dark: 0xB5D982)
        case .emerald: Color(light: 0x18724C, dark: 0x86D3AE)
        case .cyan: Color(light: 0x146F87, dark: 0x8CCFDF)
        case .sky: Color(light: 0x246F9C, dark: 0x98CFF0)
        case .indigo: Color(light: 0x514BA5, dark: 0xB8B3EF)
        case .magenta: Color(light: 0x99408F, dark: 0xE2A4DA)
        case .brown: Color(light: 0x795640, dark: 0xD2B19A)
        case .slate: Color(light: 0x536170, dark: 0xB1BFCD)
        }
    }

    static func color(_ name: String?) -> Color { name.flatMap(Self.init)?.color ?? Theme.muted }
}

struct Rank {
    let name: String
    let minimum: Int
    let color: Color

    static let all = [
        Rank(name: String(localized: "Bronze"), minimum: 0, color: Color(light: 0xB87545, dark: 0xD49A68)),
        Rank(name: String(localized: "Silver"), minimum: 1_000, color: Color(light: 0x8995A6, dark: 0xAEB7C4)),
        Rank(name: String(localized: "Gold"), minimum: 3_000, color: Color(light: 0xC58A2C, dark: 0xEDC96D)),
        Rank(name: String(localized: "Platinum"), minimum: 7_000, color: Color(light: 0x8CA6B3, dark: 0xA8C4CE)),
        Rank(name: String(localized: "Emerald"), minimum: 15_000, color: Color(light: 0x2D8068, dark: 0x70BEA0)),
        Rank(name: String(localized: "Diamond"), minimum: 30_000, color: Color(light: 0x568DC9, dark: 0x94C9DF)),
        Rank(name: String(localized: "Master"), minimum: 60_000, color: Color(light: 0x77549A, dark: 0xB58BC8)),
        Rank(name: String(localized: "Grandmaster"), minimum: 100_000, color: Color(light: 0xA34F52, dark: 0xD77F72)),
        Rank(name: String(localized: "Champion"), minimum: 160_000, color: Color(light: 0x9D83BD, dark: 0xC486A7)),
    ]

    /// The current rank, the next one and the progress between them.
    static func progress(_ experience: Int) -> (rank: Rank, next: Rank?, fraction: Double) {
        let index = all.lastIndex { experience >= $0.minimum } ?? 0
        guard index + 1 < all.count else { return (all[index], nil, 1) }
        let rank = all[index], next = all[index + 1]
        return (rank, next, Double(max(0, experience) - rank.minimum) / Double(next.minimum - rank.minimum))
    }
}
