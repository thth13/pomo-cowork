import SwiftUI

/// Replaces the personal timer while a session with a friend is open.
struct SharedSessionView: View {
    let round: FriendRound
    @Environment(AppModel.self) private var app
    @State private var showsPicker = false
    @State private var confirmsLeave = false
    @State private var pickedTask: String??
    @State private var heartBeat = 0

    private var friends: FriendsStore { app.friends }
    private var contact: Contact? { friends.contact(round.friendId) }
    private var name: String { contact?.person.name ?? String(localized: "Your friend") }
    private var fill: Color { round.isResting ? Theme.leafFill : Theme.tomatoFill }

    var body: some View {
        @Bindable var friends = app.friends
        VStack(spacing: 0) {
            title.padding(.top, 20)
            Spacer(minLength: 20)
            if round.complete { summary } else { dial.frame(maxWidth: 300).padding(.horizontal, 36) }
            Spacer(minLength: 20)
            people.padding(.horizontal, 24)
            Spacer(minLength: 20)
            actions.padding(.horizontal, 24).padding(.bottom, 24)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(fill.ignoresSafeArea())
        .animation(.easeInOut(duration: 0.4), value: round)
        .environment(\.colorScheme, .dark)
        .sensoryFeedback(.impact(weight: .heavy), trigger: friends.heartsReceived)
        .onChange(of: friends.heartsReceived) { heartBeat += 1 }
        .task(id: [round.end, round.readyUntil]) { await refreshAtDeadline() }
        .sheet(isPresented: $showsPicker) {
            ProjectPicker(selection: .some(task?.id)) { id in Task { await friends.setTask(id, in: round) } }
                .environment(\.colorScheme, systemScheme)
        }
        .confirmationDialog("Leave this session?", isPresented: $confirmsLeave, titleVisibility: .visible) {
            Button("Leave", role: .destructive) { Task { await friends.leave(round) } }
        } message: { Text("Your focus time so far is saved. \(name) can keep going.") }
        .errorAlert($friends.errorMessage)
    }

    @Environment(\.colorScheme) private var systemScheme
    private var task: WorkItem? { app.projects.item(round.taskId) }

    private var title: some View {
        VStack(spacing: 4) {
            Group {
                if round.waiting { Text("Getting ready") }
                else if round.complete { Text("Session complete") }
                else if round.isResting { Text("Break") }
                else { Text("Focus") }
            }
            .font(.title2.weight(.semibold))
            Group {
                if round.alone, round.isRunning { Text("\(name) left. You can finish on your own.") }
                else if round.waiting { Text("Starts when you are both ready") }
                else if round.isRunning { Text("\(round.index) of \(round.plan.breaks + (round.isResting ? 0 : 1))") }
            }
            .font(.subheadline).foregroundStyle(.white.opacity(0.85))
        }
        .multilineTextAlignment(.center).padding(.horizontal, 24)
    }

    private var dial: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let now = (context.date + friends.clockOffset).milliseconds
            let end = round.waiting ? round.readyUntil : round.end
            let remaining = max(0, (end - now) / 1000).rounded()
            let total = round.waiting ? 1 : max(1, (round.end - round.start) / 1000)
            ZStack {
                Ring(progress: round.waiting ? 0 : remaining / total, color: .white, track: .white.opacity(0.22), width: 12)
                    .animation(.linear(duration: 1), value: remaining)
                Text(verbatim: round.waiting ? TimeInterval(round.plan.minutes * 60).asClock() : remaining.asClock())
                    .font(.system(size: 68, weight: .semibold, design: .rounded)).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.5).padding(.horizontal, 36)
                    .contentTransition(.numericText(countsDown: true))
                    .animation(.snappy(duration: 0.25), value: remaining)
                    .accessibilityLabel("Time left")
                if round.waiting {
                    Text("Invitation ends in \(remaining.asClock())").font(.footnote).monospacedDigit()
                        .foregroundStyle(.white.opacity(0.85)).offset(y: 54)
                }
            }
            .aspectRatio(1, contentMode: .fit)
        }
    }

    private var summary: some View {
        VStack(spacing: 6) {
            Text((round.focusedSeconds / 60).asDuration).font(.system(size: 76, weight: .semibold, design: .rounded)).monospacedDigit()
            Text("focused together").font(.title3).foregroundStyle(.white.opacity(0.85))
            if let contact, contact.group == .friends {
                HStack(spacing: 28) {
                    metric(contact.week.asDuration, "this week")
                    metric(contact.total.asDuration, "in total")
                    metric(contact.streak.asDays, "streak")
                }
                .padding(.top, 24)
            }
        }
    }

    private func metric(_ value: String, _ label: LocalizedStringKey) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.headline).monospacedDigit()
            Text(label).font(.footnote).foregroundStyle(.white.opacity(0.85))
        }
        .accessibilityElement(children: .combine)
    }

    private var people: some View {
        HStack(alignment: .top, spacing: 12) {
            participant(app.user?.avatarUrl, app.user?.username ?? "", String(localized: "You"), task?.title, ready: round.ready)
            Button {
                Task { if await friends.heart(round) { heartBeat += 1 } }
            } label: {
                Image(systemName: "heart.fill").font(.title).symbolEffect(.bounce, value: heartBeat)
                    .frame(width: 56, height: 64).contentShape(.rect)
            }
            .disabled(!round.isRunning || round.alone || friends.isWorking)
            .opacity(round.isRunning && !round.alone ? 1 : 0.4)
            .accessibilityLabel("Cheer \(name)")
            participant(contact?.avatarUrl, name, name, round.alone ? nil : round.partnerTask, ready: round.partnerReady)
                .opacity(round.alone && round.isRunning ? 0.5 : 1)
        }
    }

    private func participant(_ url: String?, _ avatarName: String, _ title: String, _ task: String?, ready: Bool) -> some View {
        VStack(spacing: 6) {
            Avatar(url: url, name: avatarName, size: 64)
                .overlay(alignment: .bottomTrailing) {
                    if round.waiting, ready {
                        Image(systemName: "checkmark.circle.fill").font(.title3).foregroundStyle(Theme.tomatoFill, .white).accessibilityLabel("Ready")
                    }
                }
            Text(title).font(.subheadline.weight(.semibold)).lineLimit(1)
            Text(task ?? " ").font(.footnote).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var actions: some View {
        VStack(spacing: 12) {
            if round.complete {
                if let contact, contact.group == .friends {
                    AsyncButton(action: { _ = await friends.invite(round.friendId, plan: round.plan) }) { Text("Focus again") }
                        .buttonStyle(LightButtonStyle(tint: fill))
                }
                AsyncButton(action: { await friends.leave(round) }) { Text("Done") }.buttonStyle(ClearButtonStyle())
            } else if round.waiting {
                Button { showsPicker = true } label: { Label(task?.title ?? String(localized: "Choose project"), systemImage: "folder").lineLimit(1) }
                    .buttonStyle(ClearButtonStyle())
                AsyncButton(action: { await friends.ready(round) }) { round.ready ? Text("Waiting for \(name)") : Text("I'm ready") }
                    .buttonStyle(LightButtonStyle(tint: fill)).disabled(round.ready)
                AsyncButton(action: { await friends.leave(round) }) { Text("Cancel") }.font(.headline).frame(minHeight: 44)
            } else {
                HStack(spacing: 12) {
                    Button { confirmsLeave = true } label: { Text("Leave") }.buttonStyle(ClearButtonStyle())
                    if !round.alone {
                        AsyncButton(action: { await friends.skip(round) }) { round.isResting ? Text("Skip break") : Text("Skip") }.buttonStyle(ClearButtonStyle())
                    }
                }
                Button { showsPicker = true } label: { Text(task == nil ? "Choose project" : "Change project").font(.subheadline.weight(.medium)).frame(minHeight: 44) }
            }
        }
        .disabled(friends.isWorking)
    }

    /// The server moves to the next phase on its own; read it as soon as it does.
    private func refreshAtDeadline() async {
        guard !round.complete else { return }
        let end = round.waiting ? round.readyUntil : round.end
        try? await Task.sleep(for: .milliseconds(max(500, end - friends.serverNow.milliseconds + 300)))
        if !Task.isCancelled { await friends.refresh() }
    }
}

private struct LightButtonStyle: ButtonStyle {
    let tint: Color
    @Environment(\.isEnabled) private var isEnabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).foregroundStyle(tint).frame(maxWidth: .infinity, minHeight: 52)
            .background(.white, in: .capsule).opacity(isEnabled ? configuration.isPressed ? 0.8 : 1 : 0.65)
    }
}

private struct ClearButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).foregroundStyle(.white).padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: 52)
            .background(.white.opacity(configuration.isPressed ? 0.28 : 0.18), in: .capsule)
    }
}
