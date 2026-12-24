import SwiftUI

@Observable
final class ChatStore {
    private(set) var messages: [ChatMessage] = []
    private(set) var hasMore = false
    private(set) var isLoaded = false
    private(set) var isSending = false
    private(set) var typingNames: [String] = []
    private(set) var unread = 0
    var isVisible = false { didSet { if isVisible { unread = 0 } } }
    var errorMessage: String?

    @ObservationIgnored private unowned let app: AppModel
    @ObservationIgnored private var isLoadingOlder = false
    @ObservationIgnored private var removed: Set<String> = []
    @ObservationIgnored private var typingExpiry: [String: Task<Void, Never>] = [:]
    @ObservationIgnored private var lastTypingSent = Date.distantPast

    init(app: AppModel) { self.app = app }

    private func page(_ query: [String: String]) async throws -> ChatPage {
        try await app.api.get("/api/chat/messages", ["mode": "messages"].merging(query) { $1 })
    }

    func load() async {
        do {
            let page = try await page(["take": "40"])
            // A gap after a long absence would misplace messages, so start over.
            let overlaps = page.items.contains { item in messages.contains { $0.id == item.id } }
            if messages.isEmpty || !overlaps {
                messages = page.items
                hasMore = page.hasMore
            } else {
                merge(page.items)
            }
            isLoaded = true
            errorMessage = nil
        } catch {
            if !error.isCancellation, !isLoaded { errorMessage = error.localizedDescription }
        }
    }

    /// Fetches what was missed while disconnected.
    func catchUp() async { if isLoaded { await load() } }

    func loadOlder() async {
        guard hasMore, !isLoadingOlder, let first = messages.first else { return }
        isLoadingOlder = true
        defer { isLoadingOlder = false }
        guard let page = try? await page(["take": "40", "cursor": first.id, "cursorTimestamp": String(Int(first.timestamp))]),
              messages.first?.id == first.id else { return }
        merge(page.items)
        hasMore = page.hasMore
    }

    func receive(id: String) async {
        guard let page = try? await page(["messageId": id, "take": "1"]), let message = page.items.first else { return }
        if let index = typingNames.firstIndex(of: message.username) { typingNames.remove(at: index) }
        let isNew = !messages.contains { $0.id == id }
        merge([message])
        if isNew, !isVisible, message.userId != app.user?.id { unread += 1 }
    }

    func send(_ text: String, replyTo: ChatMessage?) async -> Bool {
        guard !isSending else { return false }
        isSending = true
        errorMessage = nil
        defer { isSending = false }
        var body: [String: Any] = ["text": text]
        if let replyTo { body["replyToId"] = replyTo.id }
        do {
            let message: ChatMessage = try await app.api.post("/api/chat/messages", body)
            merge([message])
            app.live.announceMessage(id: message.id)
            return true
        } catch {
            errorMessage = replyTo != nil && error as? APIError == .stale
                ? String(localized: "The message you are replying to is gone.") : error.localizedDescription
            return false
        }
    }

    func remove(id: String) {
        removed.insert(id)
        messages.removeAll { $0.id == id }
        for index in messages.indices where messages[index].replyTo?.id == id { messages[index].replyTo = nil }
    }

    /// Drops a blocked person's messages and the quotes of them.
    func hide(userId: String) {
        let hidden = Set(messages.filter { $0.userId == userId }.map(\.id))
        messages.removeAll { hidden.contains($0.id) }
        for index in messages.indices where messages[index].replyTo.map({ hidden.contains($0.id) }) == true { messages[index].replyTo = nil }
    }

    // MARK: Typing

    func didType() {
        guard Date.now.timeIntervalSince(lastTypingSent) > 2 else { return }
        lastTypingSent = .now
        app.live.announceTyping(true)
    }

    func typing(_ name: String, _ isTyping: Bool) {
        typingExpiry[name]?.cancel()
        typingNames.removeAll { $0 == name }
        guard isTyping, name != app.user?.username, !app.safety.blocked.contains(where: { $0.username == name }) else { return }
        typingNames.append(name)
        typingExpiry[name] = Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            if !Task.isCancelled { self?.typingNames.removeAll { $0 == name } }
        }
    }

    private func merge(_ items: [ChatMessage]) {
        var byId = Dictionary(messages.map { ($0.id, $0) }) { $1 }
        for item in items where !removed.contains(item.id) { byId[item.id] = item }
        messages = byId.values.sorted { ($0.timestamp, $0.id) < ($1.timestamp, $1.id) }
    }

    func reset() {
        messages = []
        hasMore = false
        isLoaded = false
        unread = 0
        typingNames = []
        errorMessage = nil
    }
}
