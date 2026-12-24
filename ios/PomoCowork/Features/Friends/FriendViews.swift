import SwiftUI

/// Someone asks to focus together; shown over any tab.
struct InvitationBanner: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let invitation = app.friends.invitation
        VStack {
            if let invitation, invitation.incoming, let contact = app.friends.contact(invitation.friendId) {
                VStack(spacing: 14) {
                    HStack(spacing: 12) {
                        Avatar(url: contact.avatarUrl, name: contact.person.name, size: 48)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(contact.person.name).font(.headline)
                            Text(Self.detail(invitation)).font(.subheadline).foregroundStyle(Theme.muted)
                        }
                        Spacer(minLength: 0)
                    }
                    HStack(spacing: 10) {
                        AsyncButton(action: { await app.friends.reject(invitation) }) { Text("Decline") }.buttonStyle(SecondaryButtonStyle())
                        AsyncButton(action: { await app.friends.accept(invitation) }) { Text("Accept") }.buttonStyle(PrimaryButtonStyle())
                    }
                }
                .foregroundStyle(Theme.ink)
                .card()
                .shadow(color: .black.opacity(0.18), radius: 24, y: 8)
                .padding(.horizontal, 12).padding(.top, 6)
                .transition(.move(edge: .top).combined(with: .opacity))
                .accessibilityAddTraits(.isModal)
                .task(id: invitation.id) {
                    let wait = invitation.expires - app.friends.serverNow.milliseconds
                    try? await Task.sleep(for: .milliseconds(max(500, wait + 300)))
                    if !Task.isCancelled { await app.friends.refresh() }
                }
            }
        }
        .animation(.spring(duration: 0.4), value: invitation)
        .sensoryFeedback(.warning, trigger: invitation?.id) { $1 != nil && invitation?.incoming == true }
    }

    static func detail(_ invitation: FriendInvitation) -> String {
        if invitation.joinId != nil, !invitation.tracker { return String(localized: "Wants to join your session") }
        return String(localized: "Focus together · \(describe(invitation.plan))")
    }

    static func describe(_ plan: FocusPlan) -> String {
        plan.breaks == 0 ? plan.minutes.asDuration : String(localized: "\(plan.breaks + 1) × \(plan.minutes) min")
    }
}

/// Friends, requests and the way to start a session together, inside the Together tab.
struct FriendsSection: View {
    @Environment(AppModel.self) private var app
    @State private var showsSearch = false
    @State private var inviting: Contact?

    private var store: FriendsStore { app.friends }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                SectionTitle(title: "Friends", detail: store.friends.isEmpty ? nil : "\(store.friends.count)")
                Button { showsSearch = true } label: { Label("Add", systemImage: "person.badge.plus") }.buttonStyle(ChipButtonStyle())
            }
            if let invitation = store.invitation, !invitation.incoming { outgoing(invitation) }
            VStack(spacing: 0) {
                ForEach(store.requests) { contact in
                    row(contact, subtitle: contact.sent == true ? String(localized: "Request sent") : String(localized: "Wants to be friends")) {
                        if contact.sent == true {
                            AsyncButton(action: { await store.cancelRequest(contact.id) }) { Text("Cancel") }.buttonStyle(ChipButtonStyle())
                        } else {
                            AsyncButton(action: { await store.decline(contact.id) }) { Image(systemName: "xmark").accessibilityLabel("Decline") }.buttonStyle(ChipButtonStyle())
                            AsyncButton(action: { await store.accept(contact.id) }) { Text("Accept") }.buttonStyle(ChipButtonStyle(isProminent: true))
                        }
                    }
                }
                TimelineView(.periodic(from: .now, by: 15)) { _ in
                    VStack(spacing: 0) { ForEach(sortedFriends) { friendRow($0) } }
                }
                if store.isLoaded, store.people.isEmpty {
                    EmptyState(title: "Focus with a friend", message: "Add someone you know and start a session together.")
                }
            }
            if let error = store.errorMessage, !store.isLoaded { LoadFailure(message: error) { await store.refresh(full: true) } }
        }
        .sheet(isPresented: $showsSearch) { FriendSearch() }
        .sheet(item: $inviting) { InviteSheet(contact: $0) }
    }

    private var sortedFriends: [Contact] {
        store.friends.sorted { rank($0) != rank($1) ? rank($0) < rank($1) : $0.person.name.localizedCompare($1.person.name) == .orderedAscending }
    }

    private func isFocusing(_ contact: Contact) -> Bool { contact.sessionId != nil && contact.endsAt > store.serverNow.milliseconds }
    private func isOnline(_ contact: Contact) -> Bool { contact.hidden != true && app.live.onlineIds.contains(contact.id) }
    private func rank(_ contact: Contact) -> Int { isFocusing(contact) ? 0 : isOnline(contact) ? 1 : 2 }

    private func friendRow(_ contact: Contact) -> some View {
        let focusing = isFocusing(contact), online = isOnline(contact)
        let subtitle: String = if focusing {
            [contact.task ?? String(localized: "Focusing"), String(localized: "\(max(1, Int((contact.endsAt - store.serverNow.milliseconds) / 60_000)))m left")].joined(separator: " · ")
        } else if contact.busy == true { String(localized: "In a session")
        } else if contact.week > 0 { String(localized: "\(contact.week.asDuration) together this week")
        } else if online { String(localized: "Online") } else { String(localized: "Offline") }
        let canInvite = store.invitation == nil && store.round == nil && contact.busy != true
        return row(contact, subtitle: subtitle, isOnline: focusing || online) {
            if focusing, canInvite {
                AsyncButton(action: { _ = await store.join(contact) }) { Text("Join") }.buttonStyle(ChipButtonStyle(isProminent: true))
            } else if canInvite {
                Button("Invite") { inviting = contact }.buttonStyle(ChipButtonStyle())
            }
        }
        .contextMenu { Button("Remove friend", systemImage: "person.badge.minus", role: .destructive) { Task { await store.remove(contact.id) } } }
    }

    private func outgoing(_ invitation: FriendInvitation) -> some View {
        let name = store.contact(invitation.friendId)?.person.name ?? ""
        return HStack(spacing: 12) {
            ProgressView()
            Text("Waiting for \(name)").font(.subheadline.weight(.medium)).foregroundStyle(Theme.ink)
            Spacer()
            AsyncButton(action: { await store.withdraw(invitation) }) { Text("Cancel") }.buttonStyle(ChipButtonStyle())
        }
        .card(padding: 12)
    }

    private func row(_ contact: Contact, subtitle: String, isOnline: Bool = false, @ViewBuilder actions: () -> some View) -> some View {
        HStack(spacing: 12) {
            NavigationLink(value: contact.person) {
                HStack(spacing: 12) {
                    Avatar(url: contact.avatarUrl, name: contact.person.name)
                        .overlay(alignment: .bottomTrailing) { if isOnline { PresenceDot() } }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(contact.person.name).font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                        Text(subtitle).font(.footnote).foregroundStyle(Theme.muted).monospacedDigit()
                    }
                    .lineLimit(1)
                    Spacer(minLength: 0)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            actions()
        }
        .padding(.vertical, 8)
    }
}

struct InviteSheet: View {
    let contact: Contact
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var plan = FocusPlan()

    var body: some View {
        @Bindable var friends = app.friends
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 14) {
                        Avatar(url: contact.avatarUrl, name: contact.person.name, size: 52)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(contact.person.name).font(.headline)
                            Text("\(plan.totalMinutes.asDuration) in total").font(.subheadline).foregroundStyle(Theme.muted).monospacedDigit()
                        }
                    }
                }
                Section {
                    StepperRow(title: "Focus", symbol: "timer", value: $plan.minutes, range: 1...180)
                    StepperRow(title: "Breaks", symbol: "repeat", tint: Theme.muted, value: $plan.breaks, range: 0...8, unit: "")
                    if plan.breaks > 0 { StepperRow(title: "Break length", symbol: "cup.and.saucer.fill", tint: Theme.leaf, value: $plan.rest, range: 1...60) }
                }
                Section {
                    AsyncButton(action: { if await friends.invite(contact.id, plan: plan) { dismiss() } }) { Text("Send invitation") }
                        .buttonStyle(PrimaryButtonStyle()).listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
                }
            }
            .animation(.default, value: plan.breaks > 0)
            .screenBackground()
            .navigationTitle("Focus together")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .errorAlert($friends.errorMessage)
        }
        .presentationDetents([.medium, .large])
        .onAppear { plan = FocusPlan(minutes: app.settings.workDuration, breaks: 1, rest: app.settings.shortBreak) }
    }
}

struct FriendSearch: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var results: [Person] = []
    @State private var isLoading = true
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(results) { person in
                        HStack(spacing: 12) {
                            Avatar(url: person.avatarUrl, name: person.name)
                            VStack(alignment: .leading) {
                                Text(person.name).font(.body.weight(.medium))
                                if person.name != person.username { Text("@\(person.username)").font(.footnote).foregroundStyle(Theme.muted) }
                            }
                            .lineLimit(1)
                            Spacer()
                            switch app.friends.contact(person.id) {
                            case let contact? where contact.group == .friends: Text("Friends").font(.subheadline).foregroundStyle(Theme.muted)
                            case let contact? where contact.sent == true: Text("Sent").font(.subheadline).foregroundStyle(Theme.muted)
                            case let contact? where contact.group == .requests:
                                AsyncButton(action: { await app.friends.accept(contact.id) }) { Text("Accept") }.buttonStyle(ChipButtonStyle(isProminent: true))
                            default:
                                AsyncButton(action: { await app.friends.request(person.id); error = app.friends.errorMessage }) { Text("Add") }.buttonStyle(ChipButtonStyle())
                            }
                        }
                    }
                } header: { if query.isEmpty, !results.isEmpty { Text("People focusing here") } }
            }
            .overlay {
                if results.isEmpty {
                    if isLoading { ProgressView() } else if !query.isEmpty { ContentUnavailableView.search(text: query) }
                }
            }
            .screenBackground()
            .navigationTitle("Add friends")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Username")
            .textInputAutocapitalization(.never).autocorrectionDisabled()
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .errorAlert($error)
        }
        .task(id: query) {
            isLoading = true
            if !query.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
            guard !Task.isCancelled else { return }
            do {
                results = try await app.api.get("/api/friends", ["q": query.trimmingCharacters(in: .whitespaces)])
            } catch { if !error.isCancellation { self.error = error.localizedDescription } }
            if !Task.isCancelled { isLoading = false }
        }
    }
}
