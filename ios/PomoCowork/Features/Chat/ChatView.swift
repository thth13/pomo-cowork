import SwiftUI

struct ChatView: View {
    @Environment(AppModel.self) private var app
    @State private var draft = ""
    @State private var replyTo: ChatMessage?
    @State private var isAtBottom = true
    /// Older messages load only once the user scrolls, or opening the chat would page upwards by itself.
    @State private var hasScrolled = false
    @State private var reporting: ReportTarget?
    @State private var blocking: Person?
    @FocusState private var isTyping: Bool

    private static let limit = 1000
    private var chat: ChatStore { app.chat }
    private var trimmed: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            messages
                .safeAreaInset(edge: .bottom, spacing: 0) { if app.isGuest { invitation } else { composer } }
                .screenBackground()
                .navigationTitle("Chat")
                .navigationBarTitleDisplayMode(.inline)
                .navigationDestination(for: Person.self) { UserProfileView(person: $0) }
                .safetyDialogs(reporting: $reporting, blocking: $blocking)
        }
        .task { await chat.load() }
        .onAppear { chat.isVisible = true }
        .onDisappear { chat.isVisible = false }
    }

    private var messages: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 0) {
                    if chat.hasMore { ChatSkeleton(rows: 2).onAppear { if hasScrolled { Task { await chat.loadOlder() } } } }
                    ForEach(Array(chat.messages.enumerated()), id: \.element.id) { index, message in
                        let previous = index > 0 ? chat.messages[index - 1] : nil
                        let next = index + 1 < chat.messages.count ? chat.messages[index + 1] : nil
                        if previous.map({ !Calendar.current.isDate($0.date, inSameDayAs: message.date) }) ?? true {
                            Text(message.date, format: .dateTime.weekday(.wide).day().month())
                                .font(.footnote.weight(.medium)).foregroundStyle(Theme.muted).padding(.vertical, 14)
                        }
                        ChatBubble(message: message, isMine: message.userId == app.user?.id,
                                   isFirst: !Self.grouped(previous, message), isLast: !Self.grouped(message, next),
                                   report: { if app.requireAccount() { reporting = .message(message) } },
                                   block: message.userId.map { id in { if app.requireAccount() { blocking = Person(id: id, username: message.username, avatarUrl: message.avatarUrl) } } }) {
                            guard app.requireAccount() else { return }
                            replyTo = message
                            isTyping = true
                        }
                    }
                    Color.clear.frame(height: 8).id("bottom").onAppear { isAtBottom = true }.onDisappear { isAtBottom = false }
                }
                .padding(.horizontal, 12)
            }
            .defaultScrollAnchor(.bottom)
            // A list that arrives later starts over, already at its end.
            .id(chat.messages.isEmpty)
            .scrollDismissesKeyboard(.interactively)
            .simultaneousGesture(DragGesture().onChanged { _ in hasScrolled = true })
            .onChange(of: chat.messages.last?.id) { previous, _ in
                guard previous != nil else { return }
                if isAtBottom || chat.messages.last?.userId == app.user?.id { withAnimation { proxy.scrollTo("bottom", anchor: .bottom) } }
            }
            .onChange(of: chat.messages.first?.id) { previous, _ in
                // Older messages went in above: stay with the one that was on top. Any earlier and the list has not grown yet.
                if let previous, chat.messages.contains(where: { $0.id == previous }) { proxy.scrollTo(previous, anchor: .top) }
            }
            .onChange(of: isTyping) { if isTyping { Task { try? await Task.sleep(for: .milliseconds(250)); withAnimation { proxy.scrollTo("bottom", anchor: .bottom) } } } }
            .overlay {
                if chat.messages.isEmpty {
                    if chat.isLoaded { EmptyState(title: "Say hello", message: "Be the first to write today.") }
                    else if let error = chat.errorMessage { LoadFailure(message: error) { await chat.load() } }
                    else {
                        // Sits where the messages will be: at the end, cut off at the top.
                        Color.clear.overlay(alignment: .bottom) { ChatSkeleton(rows: 12).padding(.horizontal, 12).padding(.bottom, 8) }.clipped()
                            .allowsHitTesting(false)
                    }
                }
            }
        }
    }

    private static func grouped(_ first: ChatMessage?, _ second: ChatMessage?) -> Bool {
        guard let first, let second else { return false }
        return first.userId == second.userId && first.username == second.username && second.timestamp - first.timestamp < 300_000
            && Calendar.current.isDate(first.date, inSameDayAs: second.date)
    }

    /// Everyone can read; writing needs an account.
    private var invitation: some View {
        Button("Log in to write") { app.showsAuth = true }.buttonStyle(PrimaryButtonStyle())
            .padding(.horizontal, 12).padding(.vertical, 8)
            .background(Theme.background)
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !chat.typingNames.isEmpty {
                Text(chat.typingNames.count == 1 ? String(localized: "\(chat.typingNames[0]) is typing…") : String(localized: "Several people are typing…"))
                    .font(.footnote).foregroundStyle(Theme.muted).padding(.leading, 6)
            }
            if chat.isLoaded { ErrorText(message: chat.errorMessage) }
            if let replyTo {
                HStack(spacing: 10) {
                    Capsule().fill(Theme.tomato).frame(width: 3, height: 32)
                    VStack(alignment: .leading) {
                        Text(replyTo.username).font(.footnote.weight(.semibold)).foregroundStyle(Theme.ink)
                        Text(replyTo.text).font(.footnote).foregroundStyle(Theme.muted)
                    }
                    .lineLimit(1)
                    Spacer()
                    Button("Cancel reply", systemImage: "xmark") { self.replyTo = nil }.labelStyle(.iconOnly).foregroundStyle(Theme.muted).frame(width: 44, height: 36)
                }
            }
            HStack(alignment: .bottom, spacing: 8) {
                TextField("Message", text: $draft, axis: .vertical).lineLimit(1...5).focused($isTyping)
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    .background(Theme.surface, in: .rect(cornerRadius: 22))
                    .onChange(of: draft) { if !trimmed.isEmpty { chat.didType() } }
                Button { Task { await send() } } label: {
                    Image(systemName: "arrow.up").font(.headline).foregroundStyle(.white).frame(width: 44, height: 44).background(Theme.tomatoFill, in: .circle)
                }
                .disabled(trimmed.isEmpty || trimmed.utf16.count > Self.limit || chat.isSending)
                .opacity(trimmed.isEmpty || trimmed.utf16.count > Self.limit ? 0.4 : 1)
                .accessibilityLabel("Send")
            }
            if trimmed.utf16.count > Self.limit - 100 {
                Text(verbatim: "\(trimmed.utf16.count) / \(Self.limit)").font(.caption).monospacedDigit()
                    .foregroundStyle(trimmed.utf16.count > Self.limit ? Theme.tomato : Theme.muted).frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(Theme.background)
    }

    private func send() async {
        let text = trimmed, reply = replyTo
        draft = ""
        replyTo = nil
        if await !chat.send(text, replyTo: reply), draft.isEmpty {
            draft = text
            replyTo = reply
        }
    }
}

/// Bubbles without words, in the shape of the messages that are on their way.
private struct ChatSkeleton: View {
    private struct Row { let isMine: Bool, isFirst: Bool, isLast: Bool, lines: [CGFloat] }
    private static let pattern = [
        Row(isMine: false, isFirst: true, isLast: false, lines: [190]), Row(isMine: false, isFirst: false, isLast: true, lines: [220, 130]),
        Row(isMine: true, isFirst: true, isLast: true, lines: [150]),
        Row(isMine: false, isFirst: true, isLast: true, lines: [210, 230, 90]),
        Row(isMine: true, isFirst: true, isLast: false, lines: [200, 110]), Row(isMine: true, isFirst: false, isLast: true, lines: [90]),
        Row(isMine: false, isFirst: true, isLast: true, lines: [120]),
    ]

    let rows: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var isDimmed = false

    var body: some View {
        VStack(spacing: 0) { ForEach(0..<rows, id: \.self) { bubble(Self.pattern[$0 % Self.pattern.count]) } }
            .opacity(isDimmed ? 0.5 : 1)
            .animation(reduceMotion ? nil : .easeInOut(duration: 0.9).repeatForever(), value: isDimmed)
            .onAppear { if !reduceMotion { isDimmed = true } }
            .accessibilityElement()
            .accessibilityLabel("Loading messages")
    }

    private func bubble(_ row: Row) -> some View {
        HStack(alignment: .bottom, spacing: 8) {
            if row.isMine { Spacer(minLength: 56) } else { Circle().fill(row.isLast ? Theme.fill : .clear).frame(width: 32, height: 32) }
            VStack(alignment: .leading, spacing: 9) {
                if row.isFirst, !row.isMine { bar(70) }
                ForEach(row.lines, id: \.self) { bar($0) }
            }
            .padding(.horizontal, 13).padding(.vertical, 13)
            .background(row.isMine ? Theme.fill : Theme.surface, in: ChatBubble.shape(isMine: row.isMine, isLast: row.isLast))
            if !row.isMine { Spacer(minLength: 40) }
        }
        .padding(.top, row.isFirst ? 10 : 2)
    }

    private func bar(_ width: CGFloat) -> some View {
        Capsule().fill(Theme.muted.opacity(0.22)).frame(maxWidth: width).frame(height: 10)
    }
}

private struct ChatBubble: View {
    let message: ChatMessage
    let isMine: Bool
    let isFirst: Bool
    let isLast: Bool
    let report: () -> Void
    /// Guests have no account to block.
    let block: (() -> Void)?
    let reply: () -> Void

    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            if isMine { Spacer(minLength: 56) } else { avatar }
            VStack(alignment: .leading, spacing: 4) {
                if isFirst, !isMine { Text(message.username).font(.footnote.weight(.semibold)).foregroundStyle(Theme.muted) }
                if let quote = message.replyTo {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(quote.username).fontWeight(.semibold)
                        Text(quote.text).lineLimit(2)
                    }
                    .font(.footnote)
                    .foregroundStyle(isMine ? .white : Theme.muted)
                    .padding(.leading, 9)
                    .overlay(alignment: .leading) { Capsule().fill(isMine ? .white.opacity(0.7) : Theme.tomato).frame(width: 2.5) }
                }
                Text(message.text).foregroundStyle(isMine ? .white : Theme.ink)
                if isLast {
                    Text(message.date, format: .dateTime.hour().minute()).font(.caption2).foregroundStyle(isMine ? .white.opacity(0.9) : Theme.muted)
                }
            }
            .padding(.horizontal, 13).padding(.vertical, 8)
            .background(isMine ? Theme.tomatoFill : Theme.surface, in: Self.shape(isMine: isMine, isLast: isLast))
            .contentShape(.contextMenuPreview, Self.shape(isMine: isMine, isLast: isLast))
            .contextMenu {
                Button("Reply", systemImage: "arrowshape.turn.up.left", action: reply)
                Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = message.text }
                if !isMine {
                    Section {
                        Button("Report", systemImage: "flag", action: report)
                        if let block { Button("Block \(message.username)", systemImage: "hand.raised", role: .destructive, action: block) }
                    }
                }
            }
            if !isMine { Spacer(minLength: 40) }
        }
        .padding(.top, isFirst ? 10 : 2)
        .accessibilityElement(children: .combine)
        .accessibilityActions {
            Button("Reply", action: reply)
            if !isMine {
                Button("Report", action: report)
                if let block { Button("Block \(message.username)", action: block) }
            }
        }
    }

    static func shape(isMine: Bool, isLast: Bool) -> UnevenRoundedRectangle {
        UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: !isMine && isLast ? 5 : 18,
                               bottomTrailingRadius: isMine && isLast ? 5 : 18, topTrailingRadius: 18)
    }

    @ViewBuilder private var avatar: some View {
        if !isLast { Color.clear.frame(width: 32, height: 1) }
        else if let id = message.userId {
            NavigationLink(value: Person(id: id, username: message.username, avatarUrl: message.avatarUrl)) { Avatar(url: message.avatarUrl, name: message.username, size: 32) }
                .buttonStyle(.plain).accessibilityLabel("\(message.username), profile")
        } else { Avatar(url: message.avatarUrl, name: message.username, size: 32) }
    }
}
