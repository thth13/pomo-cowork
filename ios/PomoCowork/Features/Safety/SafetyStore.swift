import SwiftUI

/// Reports and blocked people. The server leaves blocked people out of the chat and search; the app also hides their live sessions.
@Observable
final class SafetyStore {
    private(set) var blocked: [Person] = []

    @ObservationIgnored private unowned let app: AppModel

    init(app: AppModel) { self.app = app }

    private struct People: Decodable { let people: [Person] }

    func isBlocked(_ id: String?) -> Bool { blocked.contains { $0.id == id } }

    func load() async throws { apply(try await app.api.get("/api/blocks")) }

    func block(_ person: Person) async throws {
        apply(try await app.api.post("/api/blocks", query: ["userId": person.id], [:]))
        app.chat.hide(userId: person.id)
        app.live.announceFriendChange(person.id)
        await app.friends.refresh(full: true)
    }

    func unblock(_ person: Person) async throws {
        try await app.api.delete("/api/blocks", query: ["userId": person.id])
        blocked.removeAll { $0.id == person.id }
        // Their messages were left out of the loaded pages.
        app.chat.reset()
        await app.chat.load()
    }

    func report(_ target: ReportTarget, reason: ReportReason) async throws {
        var body = ["reason": reason.rawValue]
        switch target {
        case .message(let message): body["messageId"] = message.id
        case .person(let person): body["userId"] = person.id
        }
        let _: API.Ignored = try await app.api.post("/api/reports", body)
    }

    func reset() { blocked = [] }

    private func apply(_ result: People) { blocked = result.people }
}

enum ReportTarget {
    case message(ChatMessage)
    case person(Person)
}

enum ReportReason: String, CaseIterable, Identifiable {
    case spam, harassment, hate, sexual, other
    var id: String { rawValue }

    var title: LocalizedStringKey {
        switch self {
        case .spam: "Spam"
        case .harassment: "Harassment or bullying"
        case .hate: "Hate speech"
        case .sexual: "Sexual content"
        case .other: "Something else"
        }
    }
}

// MARK: - Dialogs

private struct SafetyDialogs: ViewModifier {
    @Binding var reporting: ReportTarget?
    @Binding var blocking: Person?
    @Environment(AppModel.self) private var app
    @State private var wasSent = false
    @State private var error: String?

    func body(content: Content) -> some View {
        content
            .confirmationDialog("Why are you reporting this?", isPresented: isPresent($reporting), titleVisibility: .visible, presenting: reporting) { target in
                ForEach(ReportReason.allCases) { reason in
                    Button(reason.title) { attempt { try await app.safety.report(target, reason: reason); wasSent = true } }
                }
            }
            .confirmationDialog("Block \(blocking?.name ?? "")?", isPresented: isPresent($blocking), titleVisibility: .visible, presenting: blocking) { person in
                Button("Block", role: .destructive) { attempt { try await app.safety.block(person) } }
            } message: { _ in Text("You won't see their messages or sessions, and they can't send you friend requests. If you are friends, the friendship ends.") }
            .alert("Report sent", isPresented: $wasSent) { Button("OK", role: .cancel) {} } message: { Text("Thank you. We will review it.") }
            .errorAlert($error)
    }

    private func isPresent<Value>(_ value: Binding<Value?>) -> Binding<Bool> {
        Binding { value.wrappedValue != nil } set: { if !$0 { value.wrappedValue = nil } }
    }

    private func attempt(_ action: @escaping () async throws -> Void) {
        Task { do { try await action() } catch { if !error.isCancellation { self.error = error.localizedDescription } } }
    }
}

extension View {
    /// Asks for a report reason or a block confirmation once the matching value is set.
    func safetyDialogs(reporting: Binding<ReportTarget?>, blocking: Binding<Person?>) -> some View {
        modifier(SafetyDialogs(reporting: reporting, blocking: blocking))
    }
}

// MARK: - Blocked people

struct BlockedPeopleView: View {
    @Environment(AppModel.self) private var app
    @State private var isLoaded = false
    @State private var loadError: String?
    @State private var error: String?

    var body: some View {
        List(app.safety.blocked) { person in
            HStack(spacing: 12) {
                Avatar(url: person.avatarUrl, name: person.name, size: 36)
                Text(person.name).foregroundStyle(Theme.ink)
                Spacer()
                AsyncButton(action: {
                    do { try await app.safety.unblock(person) } catch { self.error = error.localizedDescription }
                }) { Text("Unblock") }.buttonStyle(ChipButtonStyle())
            }
        }
        .overlay {
            if app.safety.blocked.isEmpty {
                if let loadError { LoadFailure(message: loadError) { await load() } }
                else if isLoaded { EmptyState(title: "Nobody is blocked", message: "People you block from the chat or their profile appear here.") }
                else { ProgressView() }
            }
        }
        .screenBackground()
        .navigationTitle("Blocked people")
        .navigationBarTitleDisplayMode(.inline)
        .errorAlert($error)
        .task { await load() }
    }

    private func load() async {
        do {
            try await app.safety.load()
            isLoaded = true
            loadError = nil
        } catch { if !error.isCancellation { loadError = error.localizedDescription } }
    }
}
