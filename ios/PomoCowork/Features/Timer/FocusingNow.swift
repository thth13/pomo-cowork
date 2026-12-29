import SwiftUI

/// Colors of the main screen, chosen by whether its backdrop is light or dark.
struct TimerPalette {
    let isDark: Bool
    /// The color filling the whole screen during a session on the adaptive backdrop.
    var fill: Color?

    var ink: Color { isDark ? .white : Color(hex: 0x303A32) }
    var muted: Color { isDark ? .white.opacity(0.82) : Color(hex: 0x5B6358) }
    var line: Color { isDark ? .white.opacity(0.23) : Color(hex: 0xB0B5A6) }
    var track: Color { isDark ? .white.opacity(0.28) : Color(hex: 0xC9CDBF) }
    var accent: Color { fill != nil ? .white : isDark ? Color(hex: 0xE39A87) : Color(hex: 0xB94E3E) }
    var rest: Color { fill != nil ? .white : isDark ? Color(hex: 0xA7BC91) : Color(hex: 0x647B5B) }
    var button: Color { fill != nil ? .white : isDark ? Color(hex: 0xF1EFE7) : Color(hex: 0xB94E3E) }
    var buttonInk: Color { fill ?? (isDark ? Color(hex: 0x303A32) : .white) }
    var soil: Color { fill != nil ? .black.opacity(0.16) : isDark ? Color(hex: 0x2B3A2F) : Color(hex: 0xD6DDC8) }
    var stem: Color { fill != nil ? .white.opacity(0.7) : isDark ? Color(hex: 0x879867) : Color(hex: 0x7D9160) }
    var leaf: Color { fill != nil ? .white.opacity(0.9) : isDark ? Color(hex: 0xA9B77A) : Color(hex: 0x93A66E) }

    func tint(_ type: SessionType) -> Color { type.isBreak ? rest : accent }
}

/// Everyone in a session right now, as a list or as a small garden.
struct FocusingNow: View {
    enum Style: String { case list, garden }

    /// One line of the list or one plant: a person, or two friends focusing together.
    struct Entry: Identifiable {
        let id: String
        let people: [Person]
        let name: String
        let detail: String
        let time: String
        let minutes: Int
        let progress: Double
        let isResting: Bool
        let isPaused: Bool
        var isMobile = false
        var isMine = false
    }

    @Environment(AppModel.self) private var app
    @AppStorage("focusingNowStyle") private var style = Style.garden
    @AppStorage("focusingNowHidden") private var isCollapsed = false
    let palette: TimerPalette
    /// Lines of the list.
    let limit: Int
    /// Rows of the garden, up to eight plants each.
    let rows: Int

    var body: some View {
        if app.live.isHidden {
            note("You're focusing privately", symbol: "eye.slash")
        } else {
            TimelineView(.periodic(from: .now, by: 1)) { context in
                let date = context.date + app.timer.clockOffset
                let entries = entries(at: date), count = app.live.workingCount(at: date)
                if isCollapsed {
                    collapsed(count)
                } else if entries.isEmpty {
                    note(app.live.isConnected ? "Nobody is working right now. Start and others will see you."
                        : app.timer.hasUnreported ? "No connection. Your time is saved here and will reach your stats later." : "Connecting…", symbol: "leaf")
                } else {
                    switch style {
                    case .list: list(entries, count)
                    case .garden: garden(entries, count)
                    }
                }
            }
            .animation(.snappy(duration: 0.3), value: style)
            .animation(.snappy(duration: 0.3), value: isCollapsed)
        }
    }

    private func entries(at date: Date) -> [Entry] {
        let others = app.live.others(at: date).map { session in
            let remaining = session.remaining(at: date), total = max(1, session.duration * 60)
            let isOpen = session.type == .tracking, elapsed = total - remaining
            return Entry(id: session.id, people: [Person(id: session.userId ?? session.id, username: session.username, avatarUrl: session.avatarUrl)],
                         name: session.username, detail: session.isPaused ? String(localized: "Paused") : session.task.isEmpty ? session.type.title : session.task,
                         time: isOpen ? elapsed.asClock(hours: true) : remaining.asClock(), minutes: Int(((isOpen ? elapsed : remaining) / 60).rounded(.up)),
                         progress: isOpen ? 1 : elapsed / total, isResting: session.type.isBreak, isPaused: session.isPaused, isMobile: session.isMobile)
        }
        let pairs = app.live.pairs.compactMap { pair -> Entry? in
            let remaining = (pair.end - date.milliseconds) / 1000
            guard remaining > 0 else { return nil }
            return Entry(id: pair.id, people: pair.members, name: pair.members.map(\.name).formatted(),
                         detail: pair.resting ? String(localized: "On a break") : String(localized: "Together"), time: remaining.asClock(),
                         minutes: Int((remaining / 60).rounded(.up)), progress: 1 - remaining * 1000 / max(1, pair.end - pair.start),
                         isResting: pair.resting, isPaused: false, isMine: pair.members.contains { $0.id == app.user?.id })
        }
        let isFocusing = { (entry: Entry) in !entry.isResting && !entry.isPaused }
        let all = others + pairs
        // This account comes first, and only while its timer is running.
        return (mine(at: date).map { [$0] } ?? []) + all.filter(isFocusing) + all.filter { !isFocusing($0) }
    }

    // MARK: Header

    private func header(_ count: Int) -> some View {
        HStack(spacing: 6) {
            Button { app.tab = .together } label: {
                Text("\(count) currently working").font(.callout.weight(.semibold)).monospacedDigit().foregroundStyle(palette.ink)
                    .contentTransition(.numericText()).frame(minHeight: 44).contentShape(.rect)
            }
            .accessibilityHint("Shows everyone in Together")
            Spacer(minLength: 0)
            HStack(spacing: 0) {
                styleButton(.list, "list.bullet", "Show as a list")
                styleButton(.garden, "leaf.fill", "Show as a garden")
            }
            .overlay { RoundedRectangle(cornerRadius: 3).stroke(palette.line) }
            eye("eye", "Hide people") { isCollapsed = true }
        }
        .buttonStyle(.plain)
    }

    private func styleButton(_ value: Style, _ symbol: String, _ label: LocalizedStringKey) -> some View {
        let isSelected = style == value
        return Button { style = value } label: {
            Image(systemName: symbol).font(.system(size: 13, weight: .semibold))
                .foregroundStyle(isSelected ? (palette.isDark ? Color(hex: 0x303A32) : .white) : palette.muted)
                .frame(width: 36, height: 30)
                .background { if isSelected { RoundedRectangle(cornerRadius: 3).fill(palette.ink) } }
                .contentShape(.rect.inset(by: -7))
        }
        .accessibilityLabel(label)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private func eye(_ symbol: String, _ label: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: 16, weight: .medium)).foregroundStyle(palette.muted).frame(width: 44, height: 44).contentShape(.rect)
        }
        .accessibilityLabel(label)
    }

    private func collapsed(_ count: Int) -> some View {
        Button { isCollapsed = false } label: {
            HStack(spacing: 8) {
                Image(systemName: "eye.slash").imageScale(.small)
                Text("\(count) currently working").monospacedDigit()
            }
            .font(.subheadline.weight(.medium)).foregroundStyle(palette.muted)
            .frame(maxWidth: .infinity, minHeight: 44).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityHint("Shows people")
        .padding(.bottom, 14)
    }

    private func note(_ text: LocalizedStringKey, symbol: String) -> some View {
        Label(text, systemImage: symbol).font(.subheadline).foregroundStyle(palette.muted)
            .frame(maxWidth: .infinity, minHeight: 44).padding(.horizontal, 20).padding(.bottom, 14)
    }

    // MARK: List

    private func list(_ entries: [Entry], _ count: Int) -> some View {
        VStack(spacing: 0) {
            header(count)
            ForEach(entries.prefix(limit)) { entry in
                Button { app.tab = .together } label: { row(entry) }.buttonStyle(.plain)
            }
            if entries.count > limit {
                Button { app.tab = .together } label: {
                    HStack(spacing: 5) {
                        Text("Show everyone")
                        Image(systemName: "chevron.right").imageScale(.small)
                    }
                    .font(.footnote.weight(.semibold)).foregroundStyle(palette.muted).frame(maxWidth: .infinity, minHeight: 36).contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.leading, 16).padding(.trailing, 8).padding(.top, 4).padding(.bottom, 8)
        .background {
            let shape = RoundedRectangle(cornerRadius: 3)
            if palette.fill != nil {
                shape.fill(.black.opacity(0.16))
            } else if palette.isDark {
                shape.fill(.ultraThinMaterial)
                shape.fill(Color(hex: 0x141C19).opacity(0.6))
            } else {
                shape.fill(Color(hex: 0xD0D3C6)).offset(x: 4, y: 4)
                shape.fill(Color(hex: 0xFBFAF5))
            }
            shape.stroke(palette.line)
        }
        .padding(.horizontal, 18).padding(.bottom, 14)
    }

    private func row(_ entry: Entry) -> some View {
        HStack(spacing: 12) {
            avatars(entry, size: 34)
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Text(entry.name).font(.subheadline.weight(.semibold)).foregroundStyle(palette.ink).layoutPriority(1)
                    if entry.isMobile { MobileMark().font(.caption).foregroundStyle(palette.muted) }
                    Text(entry.detail).font(.footnote).foregroundStyle(palette.muted)
                }
                .lineLimit(1)
                GeometryReader { proxy in
                    palette.track
                    (entry.isPaused ? palette.muted : entry.isResting ? palette.rest : palette.accent)
                        .frame(width: proxy.size.width * min(1, max(0, entry.progress)))
                }
                .frame(height: 3)
            }
            Text(verbatim: entry.time).font(.subheadline.weight(.medium)).monospacedDigit().foregroundStyle(entry.isPaused ? palette.muted : palette.ink)
                .frame(minWidth: 46, alignment: .trailing)
        }
        .padding(.trailing, 8)
        .frame(minHeight: 50)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func avatars(_ entry: Entry, size: CGFloat) -> some View {
        if entry.people.count == 2 {
            ZStack {
                avatar(entry.people[0], size * 0.68).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                avatar(entry.people[1], size * 0.68).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
            }
            .frame(width: size, height: size)
        } else if let person = entry.people.first {
            avatar(person, size)
        }
    }

    private func avatar(_ person: Person, _ size: CGFloat) -> some View {
        Avatar(url: person.avatarUrl, name: person.name, size: size, cornerRadius: 3)
            // Pale tiles stand out on every backdrop.
            .environment(\.colorScheme, .light)
    }

    // MARK: Garden

    /// A plant grows as its session goes on. This account's plant stands in the middle of the front row.
    private func garden(_ all: [Entry], _ count: Int) -> some View {
        let mine = all.first(where: \.isMine), entries = all.filter { !$0.isMine }, own = mine == nil ? 0 : 1
        let capacity = rows * 8 - own
        let shown = Array(entries.prefix(entries.count > capacity ? capacity - 1 : capacity))
        let hidden = entries.dropFirst(shown.count).reduce(0) { $0 + $1.people.count }
        let total = shown.count + own + (hidden > 0 ? 1 : 0)
        let isLarge = total <= 5 && rows > 1
        // An odd front row keeps this account's plant centered.
        let half = total / 2, front = total <= 8 ? total : half.isMultiple(of: 2) && total - half < 8 ? half - 1 : half
        let neighbors = Array(shown.prefix(front - own - (hidden > 0 ? 1 : 0))), left = front / 2
        return VStack(spacing: 10) {
            header(count).padding(.leading, 24).padding(.trailing, 12)
            VStack(spacing: 8) {
                if total > front {
                    HStack(alignment: .bottom, spacing: 0) { ForEach(shown.dropFirst(neighbors.count)) { plant($0, isLarge: isLarge) } }
                }
                HStack(alignment: .bottom, spacing: 0) {
                    ForEach(neighbors.prefix(left)) { plant($0, isLarge: isLarge) }
                    if let mine { plant(mine, isLarge: isLarge) }
                    ForEach(neighbors.dropFirst(left)) { plant($0, isLarge: isLarge) }
                    if hidden > 0 { more(hidden) }
                }
            }
            .padding(.horizontal, 10).padding(.bottom, 10)
            .background {
                // The soil starts under the back row and continues behind the tab bar.
                palette.soil.padding(.top, isLarge ? 100 : 62).padding(.bottom, -200)
            }
        }
    }

    private func more(_ count: Int) -> some View {
        Button { app.tab = .together } label: {
            VStack(spacing: 0) {
                Text(verbatim: "+\(count)").font(.caption.weight(.semibold)).monospacedDigit().foregroundStyle(palette.ink)
                    .frame(width: 30, height: 30).overlay { RoundedRectangle(cornerRadius: 3).stroke(palette.line) }
                Text("more").font(.system(size: 11)).foregroundStyle(palette.muted).padding(.top, 5).padding(.bottom, 13)
            }
            .frame(maxWidth: .infinity).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(count) more")
    }

    private func mine(at date: Date) -> Entry? {
        guard app.live.showsMine, let session = app.timer.session else { return nil }
        let isOpen = session.type == .tracking, elapsed = session.elapsed(at: date), remaining = session.remaining(at: date)
        let name = String(localized: "You")
        return Entry(id: "me", people: [Person(id: app.user?.id ?? "me", username: app.user?.username ?? name, avatarUrl: app.user?.avatarUrl)], name: name,
                     detail: session.isPaused ? String(localized: "Paused") : session.task.isEmpty ? session.type.title : session.task,
                     time: isOpen ? elapsed.asClock(hours: true) : remaining.asClock(), minutes: Int(((isOpen ? elapsed : remaining) / 60).rounded(.up)),
                     progress: isOpen ? 1 : elapsed / Double(max(1, session.totalSeconds)), isResting: session.type.isBreak, isPaused: session.isPaused,
                     isMobile: app.live.isMineMobile, isMine: true)
    }

    private func plant(_ entry: Entry, isLarge: Bool) -> some View {
        let growth = min(1, max(0, entry.progress)), isMine = entry.isMine
        return Button { app.tab = .together } label: {
            VStack(spacing: 0) {
                avatars(entry, size: (isLarge ? 32 : 28) + (isMine ? isLarge ? 8 : 2 : 0))
                    .padding(isMine ? 3 : 0)
                    .overlay { if isMine { RoundedRectangle(cornerRadius: 5).stroke(palette.accent, lineWidth: 2) } }
                    .overlay(alignment: .bottomTrailing) {
                        if entry.isMobile {
                            MobileMark().font(.system(size: 9, weight: .bold)).foregroundStyle(palette.isDark ? Color(hex: 0x303A32) : .white)
                                .frame(width: 14, height: 14).background(palette.ink, in: .rect(cornerRadius: 3)).offset(x: 4, y: 3)
                        }
                    }
                PlantStem(stem: palette.stem, leaf: palette.leaf).frame(height: isLarge ? 24 + 44 * growth : 18 + 16 * growth)
                Text(entry.people.count == 2 ? entry.people[0].name : entry.name)
                    .font(isLarge ? .footnote.weight(.semibold) : .system(size: 11, weight: .semibold)).foregroundStyle(palette.ink).padding(.top, isLarge ? 8 : 4)
                Text(entry.minutes > 0 ? entry.minutes.asDuration : " ")
                    .font(isLarge ? .caption : .system(size: 11)).monospacedDigit().foregroundStyle(palette.muted)
            }
            .lineLimit(1)
            .opacity(entry.isPaused ? 0.6 : 1)
            .frame(maxWidth: .infinity)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([entry.name, entry.minutes > 0 ? entry.minutes.asDuration : nil, entry.isMobile ? String(localized: "On a phone") : nil].compactMap(\.self).joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
    }
}
