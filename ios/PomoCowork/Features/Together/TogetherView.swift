import SwiftUI

struct TogetherView: View {
    @Environment(AppModel.self) private var app
    @State private var error: String?

    private var live: LiveStore { app.live }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 32) {
                    if live.isHidden { hidden } else { room }
                    if app.isGuest {
                        AccountPrompt(title: "Focus with a friend", message: "Create an account to add friends and start sessions together.")
                    } else { FriendsSection() }
                }
                .padding(20)
            }
            .refreshable { await reload() }
            .screenBackground()
            .navigationTitle("Together")
            .navigationDestination(for: Person.self) { UserProfileView(person: $0) }
            .toolbar {
                Menu("Visibility", systemImage: live.isHidden ? "eye.slash" : "eye") {
                    Picker("Visibility", selection: Binding { live.isHidden } set: { setHidden($0) }) {
                        Label("Show my sessions", systemImage: "eye").tag(false)
                        Label("Focus privately", systemImage: "eye.slash").tag(true)
                    }
                }
            }
            .errorAlert($error)
        }
        .task(id: app.isActive) {
            while !Task.isCancelled, app.isActive {
                if app.tab == .together { await live.loadPairs() }
                try? await Task.sleep(for: .seconds(10))
            }
        }
    }

    private var room: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let others = live.others(at: context.date + app.timer.clockOffset)
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(live.workingCount(at: context.date + app.timer.clockOffset), format: .number)
                        .font(.system(size: 64, weight: .semibold, design: .rounded)).monospacedDigit().foregroundStyle(Theme.ink)
                        .contentTransition(.numericText())
                    HStack(spacing: 6) {
                        Text("currently working")
                        if live.onlineCount > 0 { Text("· \(live.onlineCount) online").monospacedDigit() }
                        if !live.isConnected { Text("· Connecting…") }
                    }
                    .font(.subheadline).foregroundStyle(Theme.muted)
                }
                .accessibilityElement(children: .combine)

                if live.showsMine, let session = app.timer.session {
                    SessionRow(name: String(localized: "You"), avatar: app.user?.avatarUrl, avatarName: app.user?.username ?? String(localized: "You"), task: session.task, type: session.type,
                               isPaused: session.isPaused, remaining: session.remaining(at: context.date + app.timer.clockOffset),
                               elapsed: session.elapsed(at: context.date + app.timer.clockOffset), total: Double(session.totalSeconds), isMobile: live.isMineMobile)
                        .card(padding: 14)
                        .onTapGesture { app.tab = .timer }
                        .accessibilityAddTraits(.isButton)
                }
                ForEach(live.pairs) { pair in pairRow(pair, now: (context.date + app.timer.clockOffset).milliseconds) }
                ForEach(others) { session in
                    let remaining = session.remaining(at: context.date + app.timer.clockOffset)
                    let row = SessionRow(name: session.username, avatar: session.avatarUrl, avatarName: session.username, task: session.task, type: session.type,
                                         isPaused: session.isPaused, remaining: remaining, elapsed: session.duration * 60 - remaining, total: session.duration * 60, isMobile: session.isMobile)
                    if let id = session.userId {
                        NavigationLink(value: Person(id: id, username: session.username, avatarUrl: session.avatarUrl)) { row }.buttonStyle(.plain)
                    } else { row }
                }
                if others.isEmpty, live.pairs.isEmpty, app.timer.session == nil, live.isConnected {
                    EmptyState(title: "It's quiet here", message: "Start a session and others will see you focusing.")
                }
            }
        }
    }

    private func pairRow(_ pair: ActivePairs.Pair, now: Double) -> some View {
        HStack(spacing: 14) {
            HStack(spacing: -14) { ForEach(pair.members) { Avatar(url: $0.avatarUrl, name: $0.name, size: 40).overlay(Circle().stroke(Theme.background, lineWidth: 2)) } }
            VStack(alignment: .leading, spacing: 2) {
                Text(pair.members.map(\.name).formatted()).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                Text(pair.resting ? "On a break together" : "Focusing together").font(.footnote).foregroundStyle(Theme.muted)
            }
            .lineLimit(1)
            Spacer()
            Text(verbatim: ((pair.end - now) / 1000).asClock()).font(.body.weight(.medium)).monospacedDigit().foregroundStyle(Theme.ink)
        }
        .accessibilityElement(children: .combine)
    }

    private var hidden: some View {
        VStack(spacing: 14) {
            EmptyState(title: "You're focusing privately", message: "Nobody sees your sessions, and you don't see theirs.")
            AsyncButton(action: { await applyHidden(false) }) { Text("Show my sessions") }.buttonStyle(ChipButtonStyle(isProminent: true))
        }
        .frame(maxWidth: .infinity)
    }

    private func setHidden(_ hidden: Bool) { Task { await applyHidden(hidden) } }

    private func applyHidden(_ hidden: Bool) async {
        do { try await app.setHidden(hidden) } catch { self.error = error.localizedDescription }
    }

    private func reload() async {
        await app.friends.refresh(full: true)
        await live.loadPairs()
    }
}

private struct SessionRow: View {
    let name: String
    let avatar: String?
    let avatarName: String
    let task: String
    let type: SessionType
    let isPaused: Bool
    let remaining: TimeInterval
    let elapsed: TimeInterval
    let total: TimeInterval
    let isMobile: Bool

    var body: some View {
        HStack(spacing: 14) {
            ZStack {
                Avatar(url: avatar, name: avatarName, size: 44)
                Ring(progress: type == .tracking ? 1 : remaining / max(1, total), color: isPaused ? Theme.muted : type.tint, width: 3).frame(width: 54, height: 54)
            }
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 5) {
                    Text(name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                    if isMobile { MobileMark().font(.footnote).foregroundStyle(Theme.muted) }
                }
                Text(task.isEmpty ? type.title : task).font(.footnote).foregroundStyle(Theme.muted)
            }
            .lineLimit(1)
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                Text(verbatim: type == .tracking ? elapsed.asClock(hours: true) : remaining.asClock()).font(.body.weight(.medium)).monospacedDigit()
                    .foregroundStyle(isPaused ? Theme.muted : Theme.ink)
                if isPaused { Text("Paused").font(.caption).foregroundStyle(Theme.muted) }
                else if type.isBreak { Text("Break").font(.caption).foregroundStyle(Theme.leaf) }
            }
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}
