import Foundation

/// The subset of Engine.IO v4 / Socket.IO v5 text packets the server uses.
enum SocketPacket {
    case open(pingWindow: TimeInterval)
    case ping
    case connected
    case disconnected
    case event(name: String, payload: Any?)
    case ack(id: Int, payload: Any?)
    case other

    init(_ text: String) {
        guard let kind = text.first else { self = .other; return }
        let rest = text.dropFirst()
        switch kind {
        case "0":
            let info = Self.json(rest) as? [String: Any]
            let interval = info?["pingInterval"] as? Double ?? 25000, timeout = info?["pingTimeout"] as? Double ?? 20000
            self = .open(pingWindow: (interval + timeout) / 1000)
        case "1": self = .disconnected
        case "2": self = .ping
        case "4": self = Self.message(rest)
        default: self = .other
        }
    }

    private static func message(_ text: Substring) -> SocketPacket {
        guard let kind = text.first else { return .other }
        let rest = text.dropFirst()
        let digits = rest.prefix { $0.isASCII && $0.isNumber }
        let body = json(rest.dropFirst(digits.count)) as? [Any] ?? []
        switch kind {
        case "0": return .connected
        case "1", "4": return .disconnected
        case "2":
            guard let name = body.first as? String else { return .other }
            return .event(name: name, payload: body.dropFirst().first)
        case "3":
            guard let id = Int(digits) else { return .other }
            return .ack(id: id, payload: body.first)
        default: return .other
        }
    }

    static func encode(event: String, payload: Any?, ack: Int?) -> String? {
        let body: [Any] = payload.map { [event, $0] } ?? [event]
        guard JSONSerialization.isValidJSONObject(body), let data = try? JSONSerialization.data(withJSONObject: body),
              let text = String(data: data, encoding: .utf8) else { return nil }
        return "42" + (ack.map(String.init) ?? "") + text
    }

    private static func json(_ text: Substring) -> Any? {
        try? JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed)
    }
}
