import Charts
import SwiftUI

struct StatsView: View {
    @Environment(AppModel.self) private var app
    @State private var scope = StatsScope.week
    @State private var offset = 0
    @State private var selected: String?

    private var store: StatsStore { app.stats }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 36) {
                    if let data = store.data {
                        scopePicker
                        content(data)
                        StreakRow(streak: data.summary.currentStreak, best: data.overview.bestStreak, days: data.overview.streakDays)
                        Heatmap(today: data.today, minutes: store.minutesByDay)
                        if data.isPro { insights(data) }
                    } else if app.user == nil {
                        EmptyState(title: "No focus time yet", message: "Finish your first session and it will show up here.").frame(minHeight: 420)
                    } else if let error = store.errorMessage {
                        LoadFailure(message: error) { await store.load() }
                    } else {
                        ProgressView().frame(maxWidth: .infinity, minHeight: 320)
                    }
                }
                .padding(.horizontal, 20).padding(.bottom, 32)
            }
            .refreshable { await store.load() }
            .screenBackground()
            .navigationTitle("Stats")
            .navigationBarTitleDisplayMode(.inline)
        }
        .task(id: app.isActive) { if app.isActive { await store.load() } }
        .onChange(of: scope) { offset = 0; selected = nil }
        .onChange(of: offset) { selected = nil }
        .sensoryFeedback(.selection, trigger: selected)
        .sensoryFeedback(.selection, trigger: scope)
    }

    private var scopePicker: some View {
        Picker("Period", selection: $scope) {
            Text("Week").tag(StatsScope.week)
            Text("Month").tag(StatsScope.month)
            Text("Year").tag(StatsScope.year)
        }
        .pickerStyle(.segmented)
        .padding(.top, 8)
    }

    // MARK: Main figure

    private func content(_ data: Statistics) -> some View {
        let period = StatsPeriod(scope: scope, offset: offset, today: data.today, minutes: store.minutesByDay)
        let offsets = scope != .year ? StatsPeriod.offsets(scope: scope, today: data.today, minutes: store.minutesByDay) : 0...0
        let bar = period.bars.first { $0.id == selected }
        return VStack(alignment: .leading, spacing: 24) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(bar.map { Self.name(of: $0, scope) } ?? name(of: period)).font(.subheadline.weight(.medium)).foregroundStyle(Theme.muted)
                    BigDuration(minutes: bar?.minutes ?? period.total)
                    Text(bar == nil ? changeText(period) : " ").font(.subheadline).foregroundStyle(Theme.muted)
                }
                Spacer()
                if scope != .year {
                    HStack(spacing: 0) {
                        Button("Earlier", systemImage: "chevron.left") { withAnimation(.snappy) { offset -= 1 } }.disabled(offset <= offsets.lowerBound).frame(width: 44, height: 44)
                        Button("Later", systemImage: "chevron.right") { withAnimation(.snappy) { offset += 1 } }.disabled(offset == 0).frame(width: 44, height: 44)
                    }
                    .labelStyle(.iconOnly).fontWeight(.semibold).tint(Theme.ink)
                }
            }
            // The chart stays out of this animation: its bars would be drawn twice while fading, which looks like a blink.
            .animation(.snappy, value: selected)
            charts(data, offsets)
            HStack(alignment: .top, spacing: 12) {
                metric("Daily average", period.dailyAverage.asDuration)
                metric("Best day", period.bestDay?.minutes.asDuration ?? "–")
                if period.isCurrent, let completed = data.overview.periods[scope.rawValue]?.completed {
                    metric("Sessions", "\(completed)")
                } else {
                    metric("Active days", "\(period.activeDays)")
                }
            }
        }
    }

    /// One page per period, so a swipe does the same as the arrows.
    private func charts(_ data: Statistics, _ offsets: ClosedRange<Int>) -> some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 24) {
                ForEach(Array(offsets), id: \.self) { page in
                    FocusChart(period: StatsPeriod(scope: scope, offset: page, today: data.today, minutes: store.minutesByDay), selected: $selected)
                        .padding(.top, 8)
                        .containerRelativeFrame(.horizontal)
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.viewAligned(limitBehavior: .always))
        .scrollPosition(id: Binding { offset } set: { if let page = $0, page != offset { offset = page } })
        .scrollIndicators(.hidden)
        .scrollDisabled(offsets.count == 1)
        .defaultScrollAnchor(.trailing)
        // The top axis label reaches above the chart and would be clipped.
        .frame(height: FocusChart.height + 8)
        .padding(.top, -8)
        .id(scope)
    }

    private func metric(_ title: LocalizedStringKey, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(value).font(.system(.title3, design: .rounded, weight: .semibold)).monospacedDigit().foregroundStyle(Theme.ink)
            Text(title).font(.footnote).foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func name(of period: StatsPeriod) -> String {
        switch scope {
        case .week where period.isCurrent: String(localized: "This week")
        case .month where period.isCurrent: String(localized: "This month")
        case .year where period.isCurrent: String(localized: "This year")
        case .week: DayKey.text(period.start, .dateTime.day().month()) + " – " + DayKey.text(period.end, .dateTime.day().month())
        case .month: DayKey.text(period.start, .dateTime.month(.wide).year())
        case .year: DayKey.text(period.start, .dateTime.year())
        }
    }

    static func name(of bar: StatsPeriod.Bar, _ scope: StatsScope) -> String {
        DayKey.text(bar.id, scope == .year ? .dateTime.month(.wide) : .dateTime.weekday(.wide).day().month())
    }

    private func changeText(_ period: StatsPeriod) -> String {
        guard let change = period.change, change != 0 else { return " " }
        return change > 0 ? String(localized: "\(change)% more than the previous \(scopeName)") : String(localized: "\(-change)% less than the previous \(scopeName)")
    }

    private var scopeName: String {
        switch scope {
        case .week: String(localized: "week")
        case .month: String(localized: "month")
        case .year: String(localized: "year")
        }
    }

    // MARK: Pro

    @ViewBuilder private func insights(_ data: Statistics) -> some View {
        if offset == 0, let insights = data.overview.periods[scope.rawValue]?.insights, let peak = insights.peak {
            PeakHours(hours: insights.hours, peak: peak)
        }
        if let projects = data.details?.projects, !projects.isEmpty { ProjectShares(projects: projects) }
    }
}

/// "12h 35m" with large figures and small units.
struct BigDuration: View {
    let minutes: Int

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            if minutes >= 60 {
                figure(minutes / 60); unit("h")
                if minutes % 60 > 0 { figure(minutes % 60).padding(.leading, 7); unit("m") }
            } else { figure(minutes); unit("min") }
        }
        .foregroundStyle(Theme.ink)
        .lineLimit(1).minimumScaleFactor(0.6)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Duration.seconds(minutes * 60).formatted(.units(allowed: [.hours, .minutes], width: .wide)))
    }

    private func figure(_ value: Int) -> some View {
        Text(value, format: .number).font(.system(size: 60, weight: .semibold, design: .rounded)).monospacedDigit()
            .contentTransition(.numericText(value: Double(value)))
    }

    private func unit(_ text: LocalizedStringKey) -> some View {
        Text(text).font(.system(size: 24, weight: .semibold, design: .rounded)).foregroundStyle(Theme.muted)
    }
}

private struct FocusChart: View {
    let period: StatsPeriod
    @Binding var selected: String?
    static let height: CGFloat = 210

    /// Whole hours or simple minute steps keep the axis readable.
    private var ticks: [Int] {
        let top = max(period.bars.map(\.minutes).max() ?? 0, 30)
        let step = [15, 30, 60, 120, 180, 240, 300, 600, 900, 1200, 1800, 3000, 6000, 12000].first { $0 * 3 >= top } ?? top / 2
        return Array(stride(from: 0, through: max(step, Int((Double(top) / Double(step)).rounded(.up)) * step), by: step))
    }

    var body: some View {
        Chart {
            ForEach(period.bars) { bar in
                BarMark(x: .value("Date", bar.id), y: .value("Minutes", bar.minutes), width: .ratio(period.scope == .month ? 0.7 : 0.56))
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: radius, topTrailingRadius: radius))
                    .foregroundStyle(Theme.tomato.opacity(selected == nil || selected == bar.id ? 1 : 0.32))
                    .accessibilityLabel(StatsView.name(of: bar, period.scope))
                    .accessibilityValue(bar.minutes.asDuration)
                    .accessibilityHidden(bar.isFuture)
            }
        }
        .chartXScale(domain: period.bars.map(\.id))
        .chartYScale(domain: 0...(ticks.last ?? 60))
        .chartYAxis {
            AxisMarks(position: .trailing, values: ticks) { value in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 0.75)).foregroundStyle(Theme.fill)
                if let minutes = value.as(Int.self), minutes > 0 {
                    AxisValueLabel { Text(minutes.asDuration).font(.caption).foregroundStyle(Theme.muted).monospacedDigit() }
                }
            }
        }
        .chartXAxis {
            AxisMarks { value in
                if let key = value.as(String.self), labelled.contains(key) {
                    AxisValueLabel(anchor: .top) { Text(label(key)).font(.caption).foregroundStyle(key == selected ? Theme.ink : Theme.muted).fixedSize() }
                }
            }
        }
        .chartGesture { proxy in
            SpatialTapGesture().onEnded { tap in
                guard let key = proxy.value(atX: tap.location.x, as: String.self), let bar = period.bars.first(where: { $0.id == key }), !bar.isFuture else { selected = nil; return }
                selected = selected == key ? nil : key
            }
        }
        .frame(height: Self.height)
        .overlay {
            if period.total == 0 {
                Text(period.isCurrent ? "Your first session will show up here." : "No focus time here.").font(.subheadline).foregroundStyle(Theme.muted)
                    .padding(8).background(Theme.background).allowsHitTesting(false)
            }
        }
    }

    private var radius: CGFloat { period.scope == .week ? 7 : period.scope == .year ? 5 : 3 }

    private var labelled: [String] {
        guard period.scope == .month else { return period.bars.map(\.id) }
        return period.bars.enumerated().filter { [0, 7, 14, 21, 28].contains($0.offset) }.map(\.element.id)
    }

    private func label(_ key: String) -> String {
        switch period.scope {
        case .week: DayKey.text(key, .dateTime.weekday(.abbreviated))
        case .month: DayKey.text(key, .dateTime.day())
        case .year: DayKey.text(key, .dateTime.month(.narrow))
        }
    }
}

struct StreakRow: View {
    let streak: Int
    var best: Int?
    var days: [FocusDay] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline) {
                Text("Streak").font(.title3.weight(.semibold)).foregroundStyle(Theme.ink)
                Spacer()
                if let best, best > 0 { Text("Best: \(best.asDays)").font(.subheadline).foregroundStyle(Theme.muted) }
            }
            HStack(spacing: 14) {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(streak, format: .number).font(.system(size: 40, weight: .semibold, design: .rounded)).monospacedDigit().foregroundStyle(Theme.ink)
                    Text(streak == 1 ? "day" : "days").foregroundStyle(Theme.muted)
                }
                .fixedSize()
                Spacer(minLength: 0)
                ForEach(days.suffix(7)) { day in
                    VStack(spacing: 5) {
                        Image(systemName: "checkmark").font(.caption2.bold()).foregroundStyle(Theme.background).opacity(day.minutes > 0 ? 1 : 0)
                            .frame(width: 24, height: 24)
                            .background(day.minutes > 0 ? Theme.tomato : Theme.fill, in: .rect(cornerRadius: 7))
                        Text(DayKey.text(day.date, .dateTime.weekday(.narrow))).font(.caption2).foregroundStyle(Theme.muted)
                    }
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct Heatmap: View {
    let today: String
    let minutes: [String: Int]
    @State private var selected: FocusDay?
    private static let weeks = 18

    var body: some View {
        let columns = StatsPeriod.heatmap(weeks: Self.weeks, today: today, minutes: minutes)
        VStack(alignment: .leading, spacing: 14) {
            SectionTitle(title: "Activity", detail: selected.map { "\(DayKey.text($0.date, .dateTime.day().month())) · \($0.minutes.asDuration)" })
            GeometryReader { proxy in
                let side = (proxy.size.width - CGFloat(Self.weeks - 1) * 3) / CGFloat(Self.weeks)
                HStack(alignment: .top, spacing: 3) {
                    ForEach(columns.indices, id: \.self) { column in
                        VStack(spacing: 3) {
                            ForEach(0..<7, id: \.self) { row in
                                let day = columns[column][row]
                                RoundedRectangle(cornerRadius: 3).fill(day.map { Self.color($0.minutes) } ?? .clear)
                                    .overlay { if let day, day == selected { RoundedRectangle(cornerRadius: 3).stroke(Theme.ink, lineWidth: 1.5) } }
                                    .frame(width: side, height: side)
                            }
                            Text(monthLabel(columns, column)).font(.caption2).foregroundStyle(Theme.muted).fixedSize().frame(width: side, alignment: .leading)
                        }
                    }
                }
                .contentShape(.rect)
                .onTapGesture { point in
                    let column = Int(point.x / (side + 3)), row = Int(point.y / (side + 3))
                    guard columns.indices.contains(column), (0..<7).contains(row) else { selected = nil; return }
                    let day = columns[column][row]
                    selected = selected == day ? nil : day
                }
            }
            .aspectRatio(CGFloat(Self.weeks) / 8, contentMode: .fit)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Activity")
        .accessibilityValue("\(columns.joined().count { ($0?.minutes ?? 0) > 0 }) active days in the last \(Self.weeks) weeks")
    }

    private func monthLabel(_ columns: [[FocusDay?]], _ index: Int) -> String {
        guard let first = columns[index][0], index < Self.weeks - 1 else { return "" }
        let previous = index > 0 ? columns[index - 1][0] : nil
        guard let previous, previous.date.prefix(7) != first.date.prefix(7) else { return "" }
        return DayKey.text(first.date, .dateTime.month(.abbreviated))
    }

    static func color(_ minutes: Int) -> Color {
        switch minutes {
        case ...0: Theme.fill
        case ..<30: Theme.tomato.opacity(0.3)
        case ..<90: Theme.tomato.opacity(0.52)
        case ..<180: Theme.tomato.opacity(0.76)
        default: Theme.tomato
        }
    }
}

private struct PeakHours: View {
    let hours: [Double]
    let peak: Int

    var body: some View {
        let top = max(hours.max() ?? 1, 1)
        VStack(alignment: .leading, spacing: 14) {
            SectionTitle(title: "Best time to focus", detail: "\(Self.hour(peak)) – \(Self.hour((peak + 2) % 24))")
            VStack(spacing: 6) {
                HStack(alignment: .bottom, spacing: 3) {
                    ForEach(hours.indices, id: \.self) { index in
                        RoundedRectangle(cornerRadius: 3)
                            .fill(hours[index] == 0 ? Theme.fill : Theme.tomato.opacity(index == peak || index == (peak + 1) % 24 ? 1 : 0.35))
                            .frame(height: max(4, 72 * hours[index] / top))
                    }
                }
                .frame(height: 72, alignment: .bottom)
                HStack {
                    ForEach([0, 6, 12, 18], id: \.self) { Text(Self.hour($0)).frame(maxWidth: .infinity, alignment: .leading) }
                }
                .font(.caption).foregroundStyle(Theme.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }

    static func hour(_ hour: Int) -> String {
        DayKey.calendar.date(bySettingHour: hour, minute: 0, second: 0, of: .now)!.formatted(Date.FormatStyle(timeZone: .gmt).hour())
    }
}

private struct ProjectShares: View {
    let projects: [Statistics.Project]
    @Environment(AppModel.self) private var app

    var body: some View {
        let top = max(projects.map(\.minutes).max() ?? 1, 1)
        VStack(alignment: .leading, spacing: 16) {
            SectionTitle(title: "Projects", detail: String(localized: "all time"))
            ForEach(projects) { project in
                VStack(spacing: 6) {
                    HStack {
                        Text(project.other == true ? String(localized: "Other") : project.name ?? String(localized: "No project")).foregroundStyle(Theme.ink).lineLimit(1)
                        Spacer()
                        Text(project.minutes.asDuration).foregroundStyle(Theme.muted).monospacedDigit()
                    }
                    .font(.subheadline)
                    GeometryReader { proxy in
                        Capsule().fill(color(project)).frame(width: max(6, proxy.size.width * CGFloat(project.minutes) / CGFloat(top)))
                    }
                    .frame(height: 6)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func color(_ project: Statistics.Project) -> Color {
        project.other == true ? Theme.muted : ProjectColor.color(app.projects.projects.first { $0.title == project.name }?.color)
    }
}
