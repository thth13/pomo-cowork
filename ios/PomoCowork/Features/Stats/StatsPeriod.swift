import Foundation

/// Calendar dates as "yyyy-MM-dd" text, the way the server sends them. No timezone is involved.
enum DayKey {
    static let calendar: Calendar = {
        var calendar = Calendar(identifier: .iso8601)
        calendar.timeZone = .gmt
        return calendar
    }()
    private static let style = Date.ISO8601FormatStyle(timeZone: .gmt).year().month().day()

    static func date(_ key: String) -> Date { (try? style.parse(key)) ?? .distantPast }
    static func key(_ date: Date) -> String { date.formatted(style) }
    static func shift(_ key: String, _ days: Int) -> String { self.key(calendar.date(byAdding: .day, value: days, to: date(key))!) }

    static func text(_ key: String, _ format: Date.FormatStyle) -> String {
        var format = format
        format.timeZone = .gmt
        return date(key).formatted(format)
    }
}

enum StatsScope: String, CaseIterable, Identifiable {
    case week, month, year
    var id: String { rawValue }
    var component: Calendar.Component { self == .week ? .weekOfYear : self == .month ? .month : .year }
}

/// One week, month or year of focus time, ready to draw.
struct StatsPeriod: Equatable {
    struct Bar: Equatable, Identifiable {
        /// First day of the bar.
        let id: String
        let minutes: Int
        let isFuture: Bool
    }

    let scope: StatsScope
    let start: String
    let end: String
    let isCurrent: Bool
    let bars: [Bar]
    let total: Int
    let activeDays: Int
    /// Average over the days that have passed.
    let dailyAverage: Int
    let bestDay: FocusDay?
    /// Percent against the same part of the previous period, when all of it is known.
    let change: Int?
    /// Whether the history reaches the start of the previous period.
    let hasPrevious: Bool

    init(scope: StatsScope, offset: Int = 0, today: String, minutes: [String: Int]) {
        let calendar = DayKey.calendar
        let anchor = calendar.date(byAdding: scope.component, value: offset, to: DayKey.date(today))!
        let interval = calendar.dateInterval(of: scope.component, for: anchor)!
        let start = DayKey.key(interval.start), end = DayKey.shift(DayKey.key(interval.end), -1)
        let days = Self.days(from: start, to: end)
        let past = days.filter { $0 <= today }

        self.scope = scope
        self.start = start
        self.end = end
        isCurrent = offset == 0
        total = past.reduce(0) { $0 + (minutes[$1] ?? 0) }
        activeDays = past.count { (minutes[$0] ?? 0) > 0 }
        dailyAverage = past.isEmpty ? 0 : Int((Double(total) / Double(past.count)).rounded())
        bestDay = past.map { FocusDay(date: $0, minutes: minutes[$0] ?? 0) }.filter { $0.minutes > 0 }.max { $0.minutes < $1.minutes }

        if scope == .year {
            bars = Dictionary(grouping: days) { String($0.prefix(7)) }.sorted { $0.key < $1.key }.map { month, days in
                Bar(id: month + "-01", minutes: days.reduce(0) { $0 + ($1 <= today ? minutes[$1] ?? 0 : 0) }, isFuture: month + "-01" > today)
            }
        } else {
            bars = days.map { Bar(id: $0, minutes: $0 <= today ? minutes[$0] ?? 0 : 0, isFuture: $0 > today) }
        }

        let previousStart = DayKey.key(calendar.date(byAdding: scope.component, value: -1, to: interval.start)!)
        // The server sends about a year of days; anything before that is unknown, not zero.
        hasPrevious = minutes.keys.min().map { $0 <= previousStart } ?? false
        let previousDays = Self.days(from: previousStart, to: DayKey.shift(start, -1))
        let previous = (offset == 0 ? Array(previousDays.prefix(past.count)) : previousDays).reduce(0) { $0 + (minutes[$1] ?? 0) }
        change = hasPrevious && previous > 0 ? Int((100 * Double(total - previous) / Double(previous)).rounded()) : nil
    }

    /// The periods that can be shown, oldest first. A period needs its history from the first day on.
    static func offsets(scope: StatsScope, today: String, minutes: [String: Int]) -> ClosedRange<Int> {
        guard let earliest = minutes.keys.min(), earliest < today else { return 0...0 }
        let calendar = DayKey.calendar
        let first = calendar.dateInterval(of: scope.component, for: DayKey.date(earliest))!.start
        let current = calendar.dateInterval(of: scope.component, for: DayKey.date(today))!.start
        let count = calendar.dateComponents([scope.component], from: first, to: current).value(for: scope.component) ?? 0
        return min(0, DayKey.key(first) == earliest ? -count : 1 - count)...0
    }

    static func days(from start: String, to end: String) -> [String] {
        var result: [String] = [], day = start
        while day <= end { result.append(day); day = DayKey.shift(day, 1) }
        return result
    }

    /// Weeks from Monday to Sunday, oldest first; days after today are nil.
    static func heatmap(weeks: Int, today: String, minutes: [String: Int]) -> [[FocusDay?]] {
        let monday = DayKey.key(DayKey.calendar.dateInterval(of: .weekOfYear, for: DayKey.date(today))!.start)
        return (0..<weeks).map { week in
            (0..<7).map { day in
                let key = DayKey.shift(monday, (week - weeks + 1) * 7 + day)
                return key > today ? nil : FocusDay(date: key, minutes: minutes[key] ?? 0)
            }
        }
    }
}
