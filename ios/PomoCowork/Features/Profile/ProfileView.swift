import PhotosUI
import SwiftUI

struct ProfileView: View {
    @Environment(AppModel.self) private var app
    @State private var profile: PublicProfile?
    @State private var showsEditor = false
    @State private var showsTimerSettings = false
    @State private var confirmsLogOut = false
    @State private var showsDelete = false

    var body: some View {
        NavigationStack {
            List {
                if let user = app.user {
                    Section {
                        ProfileHeader(name: user.username, avatar: user.avatarUrl, bio: user.description, isPro: user.usesPro) {
                            if !app.isGuest { Button("Edit profile") { showsEditor = true }.buttonStyle(ChipButtonStyle()) }
                        }
                        if app.isGuest {
                            AccountPrompt(title: "Keep your progress", message: "Create an account to save your sessions and projects and open them on any device.")
                        }
                        ProfileTotals(hours: profile?.stats.totalWorkHours, sessions: profile?.stats.completedSessions, streak: user.currentStreak)
                        RankProgress(experience: user.experience ?? 0)
                    }
                    .plainRow()
                } else {
                    Section {
                        AccountPrompt(title: "Your profile", message: "Start a timer or create an account, and your progress will show up here.")
                    }
                    .plainRow()
                }
                Section {
                    NavigationLink { ProjectsView() } label: { Label("Projects", systemImage: "folder") }
                    Button { showsTimerSettings = true } label: { Label("Timer settings", systemImage: "slider.horizontal.3") }
                    if !app.isGuest { Button { app.tab = .together } label: { Label("Focus Friends", systemImage: "person.2").badge(app.friends.friends.count) } }
                }
                .foregroundStyle(Theme.ink)
                Section {
                    if !app.isGuest { NavigationLink { BlockedPeopleView() } label: { Label("Blocked people", systemImage: "hand.raised") } }
                    Link(destination: AppConfig.privacy) { Label("Privacy Policy", systemImage: "lock.shield") }
                    Link(destination: AppConfig.terms) { Label("Terms of Service", systemImage: "doc.text") }
                }
                .foregroundStyle(Theme.ink)
                if !app.isGuest {
                    Section {
                        Button("Log out", role: .destructive) { confirmsLogOut = true }
                        Button("Delete account", role: .destructive) { showsDelete = true }
                    }
                }
            }
            .screenBackground()
            .navigationTitle("Profile")
            .navigationBarTitleDisplayMode(.inline)
            .refreshable { await load() }
        }
        .task(id: app.user?.experience) { await load() }
        .sheet(isPresented: $showsEditor) { EditProfileView() }
        .sheet(isPresented: $showsTimerSettings) { TimerSettingsView() }
        .sheet(isPresented: $showsDelete) { DeleteAccountView() }
        .confirmationDialog("Log out of Pomo?", isPresented: $confirmsLogOut, titleVisibility: .visible) {
            Button("Log out", role: .destructive) { app.logOut() }
        } message: { if app.timer.isRunning { Text("Your timer keeps running and can be opened on another device.") } }
    }

    private func load() async {
        guard let id = app.user?.id else { return }
        if let loaded: PublicProfile = try? await app.api.get("/api/users/\(id)") { profile = loaded }
    }
}

extension View {
    fileprivate func plainRow() -> some View { listRowBackground(Color.clear).listRowInsets(EdgeInsets(top: 10, leading: 4, bottom: 10, trailing: 4)).listRowSeparator(.hidden) }
}

private struct ProfileHeader<Action: View>: View {
    let name: String
    let avatar: String?
    let bio: String?
    let isPro: Bool
    var isOnline = false
    @ViewBuilder let action: Action

    var body: some View {
        VStack(spacing: 10) {
            Avatar(url: avatar, name: name, size: 104)
                .overlay(alignment: .bottomTrailing) { if isOnline { PresenceDot().scaleEffect(1.5).padding(8) } }
            HStack(spacing: 8) {
                Text(name).font(.system(.title, design: .rounded, weight: .bold)).foregroundStyle(Theme.ink)
                if isPro {
                    Text(verbatim: "PRO").font(.caption2.weight(.heavy)).foregroundStyle(.white).padding(.horizontal, 7).padding(.vertical, 3)
                        .background(Theme.tomatoFill, in: .capsule)
                }
            }
            if let bio, !bio.isEmpty { Text(bio).foregroundStyle(Theme.muted) }
            action
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
    }
}

private struct ProfileTotals: View {
    let hours: Double?
    let sessions: Int?
    let streak: Int?

    var body: some View {
        HStack {
            item(hours.map { $0.formatted(.number.precision(.fractionLength(0...1))) }, "hours")
            item(sessions.map { $0.formatted() }, "sessions")
            item(streak.map { $0.formatted() }, "day streak")
        }
    }

    private func item(_ value: String?, _ title: LocalizedStringKey) -> some View {
        VStack(spacing: 2) {
            Text(value ?? "–").font(.system(.title2, design: .rounded, weight: .semibold)).monospacedDigit().foregroundStyle(Theme.ink)
            Text(title).font(.footnote).foregroundStyle(Theme.muted)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }
}

private struct RankProgress: View {
    let experience: Int

    var body: some View {
        let progress = Rank.progress(experience)
        VStack(spacing: 8) {
            HStack {
                Label { Text(progress.rank.name).foregroundStyle(Theme.ink) } icon: { Image(systemName: "shield.fill").foregroundStyle(progress.rank.color) }
                    .font(.subheadline.weight(.semibold))
                Spacer()
                Group {
                    if let next = progress.next { Text("\(next.minimum - experience) XP to \(next.name)") } else { Text("\(experience) XP") }
                }
                .font(.footnote).monospacedDigit().foregroundStyle(Theme.muted)
            }
            GeometryReader { proxy in
                Capsule().fill(Theme.fill).overlay(alignment: .leading) {
                    Capsule().fill(progress.rank.color).frame(width: max(8, proxy.size.width * progress.fraction))
                }
            }
            .frame(height: 8)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Editing

struct EditProfileView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var username = ""
    @State private var email = ""
    @State private var bio = ""
    @State private var photo: PhotosPickerItem?
    @State private var isUploading = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(spacing: 12) {
                        Avatar(url: app.user?.avatarUrl, name: app.user?.username ?? "", size: 104)
                            .overlay { if isUploading { Circle().fill(.black.opacity(0.4)); ProgressView().tint(.white) } }
                        HStack(spacing: 10) {
                            PhotosPicker(selection: $photo, matching: .images) { Text("Choose photo") }.buttonStyle(ChipButtonStyle())
                            if app.user?.avatarUrl != nil {
                                AsyncButton(action: { await attempt { try await app.save(["removeAvatar": true]) } }) { Text("Remove") }.buttonStyle(ChipButtonStyle())
                            }
                        }
                        .disabled(isUploading)
                    }
                    .frame(maxWidth: .infinity)
                }
                .listRowBackground(Color.clear)
                Section { TextField("Username", text: $username).textContentType(.username) } header: { Text("Username") } footer: {
                    Text("3–30 letters, numbers, spaces, dots or dashes.")
                }
                Section("About") { TextField("What are you working on?", text: $bio, axis: .vertical).lineLimit(3...6).textInputAutocapitalization(.sentences) }
                Section("Email") { TextField("Email", text: $email).keyboardType(.emailAddress).textContentType(.emailAddress) }
            }
            .textInputAutocapitalization(.never).autocorrectionDisabled()
            .screenBackground()
            .navigationTitle("Edit profile")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { AsyncButton(action: save) { Text("Save").bold() } }
            }
            .errorAlert($error)
        }
        .interactiveDismissDisabled(isUploading)
        .onAppear {
            username = app.user?.username ?? ""
            email = app.user?.email ?? ""
            bio = app.user?.description ?? ""
        }
        .onChange(of: photo) { if let photo { Task { await upload(photo) } } }
    }

    private func upload(_ item: PhotosPickerItem) async {
        isUploading = true
        defer { isUploading = false; photo = nil }
        guard let data = try? await item.loadTransferable(type: Data.self), let jpeg = Self.squareJPEG(data) else {
            error = String(localized: "This photo could not be opened.")
            return
        }
        await attempt { try await app.uploadAvatar(jpeg) }
    }

    /// A centred 512 px square, so uploads stay small.
    static func squareJPEG(_ data: Data) -> Data? {
        guard let image = UIImage(data: data), image.size.width > 0, image.size.height > 0 else { return nil }
        let side: CGFloat = 512, scale = side / min(image.size.width, image.size.height)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).jpegData(withCompressionQuality: 0.86) { context in
            UIColor.white.setFill()
            context.fill(CGRect(x: 0, y: 0, width: side, height: side))
            image.draw(in: CGRect(x: (side - size.width) / 2, y: (side - size.height) / 2, width: size.width, height: size.height))
        }
    }

    private func save() async {
        var changes: [String: Any] = [:]
        let username = username.trimmingCharacters(in: .whitespaces), email = email.trimmingCharacters(in: .whitespaces)
        let bio = bio.trimmingCharacters(in: .whitespacesAndNewlines)
        if username != app.user?.username { changes["username"] = username }
        if email != app.user?.email ?? "" {
            guard email.contains("@") else { error = String(localized: "Enter a valid email address."); return }
            changes["email"] = email
        }
        if bio != app.user?.description ?? "" { changes["description"] = bio }
        guard !changes.isEmpty else { dismiss(); return }
        if await attempt({ try await app.save(changes) }) { dismiss() }
    }

    @discardableResult
    private func attempt(_ action: () async throws -> Void) async -> Bool {
        do { try await action(); return true } catch { self.error = error.localizedDescription; return false }
    }
}

// MARK: - Other people

struct UserProfileView: View {
    let person: Person
    @Environment(AppModel.self) private var app
    @State private var profile: PublicProfile?
    @State private var stats: PublicStats?
    @State private var relationship: String?
    @State private var error: String?
    @State private var inviting: Contact?
    @State private var confirmsRemove = false
    @State private var reporting: ReportTarget?
    @State private var blocking: Person?
    @State private var actionError: String?

    private var isMe: Bool { person.id == app.user?.id }

    var body: some View {
        ScrollView {
            VStack(spacing: 32) {
                ProfileHeader(name: profile?.user.username ?? person.name, avatar: profile?.user.avatarUrl ?? person.avatarUrl, bio: profile?.user.description,
                              isPro: ProFeatures.isIncluded && profile?.user.isPro == true, isOnline: app.live.onlineIds.contains(person.id)) {
                    if !isMe { friendship.padding(.top, 4) }
                }
                if let profile {
                    ProfileTotals(hours: profile.stats.totalWorkHours, sessions: profile.stats.completedSessions, streak: stats?.currentStreak)
                    RankProgress(experience: profile.user.experience)
                    if let stats {
                        Heatmap(today: Date.now.formatted(.iso8601.year().month().day()), minutes: Dictionary(stats.yearlyHeatmap.map { ($0.date, $0.minutes) }) { $1 })
                    }
                    Text("Here since \(profile.user.createdAt, format: .dateTime.month(.wide).year())").font(.footnote).foregroundStyle(Theme.muted)
                } else if let error { LoadFailure(message: error) { await load() } } else { ProgressView() }
            }
            .padding(20)
        }
        .screenBackground()
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !isMe {
                Menu("More", systemImage: "ellipsis.circle") {
                    if relationship == "friends" { Button("Remove friend", systemImage: "person.badge.minus", role: .destructive) { confirmsRemove = true } }
                    Button("Report", systemImage: "flag") { if app.requireAccount() { reporting = .person(person) } }
                    if !app.safety.isBlocked(person.id) { Button("Block", systemImage: "hand.raised", role: .destructive) { if app.requireAccount() { blocking = person } } }
                }
            }
        }
        .confirmationDialog("Remove \(person.name) from friends?", isPresented: $confirmsRemove, titleVisibility: .visible) {
            Button("Remove friend", role: .destructive) { Task { await change { await app.friends.remove(person.id) } } }
        }
        .safetyDialogs(reporting: $reporting, blocking: $blocking)
        .onChange(of: app.safety.isBlocked(person.id)) { Task { await loadRelationship() } }
        .sheet(item: $inviting) { InviteSheet(contact: $0) }
        .errorAlert($actionError)
        .task { await load() }
        .refreshable { await load() }
    }

    @ViewBuilder private var friendship: some View {
        switch app.isGuest ? "guest" : app.safety.isBlocked(person.id) ? "blocked" : relationship {
        case "guest": Button("Add friend") { app.showsAuth = true }.buttonStyle(ChipButtonStyle(isProminent: true))
        case "blocked":
            AsyncButton(action: { do { try await app.safety.unblock(person) } catch { actionError = error.localizedDescription } }) { Text("Unblock") }.buttonStyle(ChipButtonStyle())
        case "friends":
            if let contact = app.friends.contact(person.id), app.friends.round == nil, app.friends.invitation == nil {
                Button("Focus together") { inviting = contact }.buttonStyle(ChipButtonStyle(isProminent: true))
            }
        case "outgoing": AsyncButton(action: { await change { await app.friends.cancelRequest(person.id) } }) { Text("Cancel request") }.buttonStyle(ChipButtonStyle())
        case "incoming": AsyncButton(action: { await change { await app.friends.accept(person.id) } }) { Text("Accept request") }.buttonStyle(ChipButtonStyle(isProminent: true))
        case "none": AsyncButton(action: { await change { await app.friends.request(person.id) } }) { Text("Add friend") }.buttonStyle(ChipButtonStyle(isProminent: true))
        default: Color.clear.frame(height: 44)
        }
    }

    private func change(_ action: () async -> Void) async {
        await action()
        actionError = app.friends.errorMessage
        await loadRelationship()
    }

    private func load() async {
        do {
            profile = try await app.api.get("/api/users/\(person.id)")
            error = nil
        } catch { if !error.isCancellation { self.error = error.localizedDescription } }
        stats = (try? await app.api.get("/api/users/\(person.id)/stats")) ?? stats
        await loadRelationship()
    }

    private func loadRelationship() async {
        guard !isMe, !app.isGuest, let page: ProfileFriends = try? await app.api.get("/api/users/\(person.id)/friends", ["offset": "0"]) else { return }
        relationship = page.relationship
    }
}
