import Foundation

/// Minimal Socket.IO client over a WebSocket, with automatic reconnection.
final class SocketClient {
    private(set) var isConnected = false
    var onConnect: () -> Void = {}
    var onDisconnect: () -> Void = {}
    var onEvent: (_ name: String, _ payload: Any?) -> Void = { _, _ in }

    private var loop: Task<Void, Never>?
    private var socket: URLSessionWebSocketTask?
    private var nextAck = 0
    private var acks: [Int: (Bool) -> Void] = [:]
    private var lastPacket = Date.now
    private var pingWindow = 45.0

    func connect() {
        guard loop == nil else { return }
        loop = Task { [weak self] in
            var delay = 2.0
            while !Task.isCancelled {
                guard let self else { return }
                if await run() { delay = 2 }
                if Task.isCancelled { return }
                try? await Task.sleep(for: .seconds(delay))
                delay = min(delay * 1.6, 10)
            }
        }
    }

    func disconnect() {
        loop?.cancel()
        loop = nil
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil
        didDisconnect()
    }

    /// `ack` receives false when the server rejects the event or the connection drops.
    func emit(_ event: String, _ payload: Any? = nil, ack: ((Bool) -> Void)? = nil) {
        guard isConnected, let socket else { ack?(false); return }
        var id: Int?
        if let ack {
            nextAck += 1
            id = nextAck
            acks[nextAck] = ack
        }
        guard let text = SocketPacket.encode(event: event, payload: payload, ack: id) else { return }
        socket.send(.string(text)) { _ in }
    }

    /// Runs one connection until it closes. Returns whether it was established.
    private func run() async -> Bool {
        guard var parts = URLComponents(url: AppConfig.socket, resolvingAgainstBaseURL: false) else { return false }
        parts.scheme = parts.scheme == "https" ? "wss" : "ws"
        parts.path = "/socket/"
        parts.queryItems = [URLQueryItem(name: "EIO", value: "4"), URLQueryItem(name: "transport", value: "websocket")]
        guard let url = parts.url else { return false }

        let socket = URLSession.shared.webSocketTask(with: url)
        socket.maximumMessageSize = 4 * 1024 * 1024
        self.socket = socket
        socket.resume()
        lastPacket = .now
        pingWindow = 45
        var established = false

        // A silent connection is a dead one: the server pings on a fixed schedule.
        let watchdog = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                guard let self else { return }
                if Date.now.timeIntervalSince(self.lastPacket) > self.pingWindow + 5 { socket.cancel(with: .goingAway, reason: nil); return }
            }
        }
        defer {
            watchdog.cancel()
            if self.socket === socket {
                self.socket = nil
                didDisconnect()
            }
        }

        do {
            while !Task.isCancelled {
                guard case .string(let text) = try await socket.receive() else { continue }
                guard self.socket === socket else { break }
                lastPacket = .now
                switch SocketPacket(text) {
                case .open(let window):
                    pingWindow = window
                    try await socket.send(.string("40"))
                case .ping: try await socket.send(.string("3"))
                case .connected:
                    established = true
                    isConnected = true
                    onConnect()
                case .disconnected:
                    socket.cancel(with: .normalClosure, reason: nil)
                    return established
                case .event(let name, let payload): onEvent(name, payload)
                case .ack(let id, let payload): acks.removeValue(forKey: id)?(payload as? Bool ?? true)
                case .other: break
                }
            }
        } catch {}
        socket.cancel(with: .goingAway, reason: nil)
        return established
    }

    private func didDisconnect() {
        let pending = acks.values
        acks = [:]
        for ack in pending { ack(false) }
        guard isConnected else { return }
        isConnected = false
        onDisconnect()
    }
}
