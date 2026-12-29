import Foundation

enum AppConfig {
    static let api = url("APIBaseURL", override: "POMO_API_URL")
    static let socket = url("SocketURL", override: "POMO_SOCKET_URL")

    private static func url(_ key: String, override: String) -> URL {
        #if DEBUG
        if let value = ProcessInfo.processInfo.environment[override], let url = URL(string: value) { return url }
        #endif
        guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String, let url = URL(string: value) else {
            fatalError("\(key) is missing. Check ios/Config/*.xcconfig")
        }
        return url
    }

    static let terms = api.appending(path: "terms")
    static let privacy = api.appending(path: "privacy")

    /// Avatars are either absolute URLs or paths on the site.
    static func asset(_ path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        return URL(string: path, relativeTo: api)?.absoluteURL
    }
}

enum APIError: LocalizedError, Equatable {
    case unauthorized
    /// The server state moved on, for example from the website.
    case stale
    case rateLimited(seconds: Int, duplicate: Bool)
    case fields([String: String])
    case server(String?)
    case offline

    var errorDescription: String? {
        switch self {
        case .unauthorized: String(localized: "Please log in again.")
        case .stale: String(localized: "This changed on another device. Please try again.")
        case .rateLimited(let seconds, let duplicate):
            duplicate ? String(localized: "You already sent that. Try again in \(seconds) s.")
                : String(localized: "Too many messages. Try again in \(seconds) s.")
        case .fields: String(localized: "Please check the highlighted fields.")
        case .server(let message): message ?? String(localized: "Something went wrong. Please try again.")
        case .offline: String(localized: "No connection. Check your internet and try again.")
        }
    }
}

extension Error {
    var isCancellation: Bool { self is CancellationError || (self as? URLError)?.code == .cancelled }
}

/// Client for the website's JSON API.
final class API {
    var token: String?
    var onUnauthorized: (_ path: String) -> Void = { _ in }

    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpShouldSetCookies = false
        return URLSession(configuration: config)
    }()

    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let text = try decoder.singleValueContainer().decode(String.self)
            if let date = try? Date(text, strategy: .iso8601.year().month().day().timeZone(separator: .omitted).time(includingFractionalSeconds: true)) { return date }
            if let date = try? Date(text, strategy: .iso8601) { return date }
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Invalid date \(text)"))
        }
        return decoder
    }()

    func get<T: Decodable>(_ path: String, _ query: [String: String] = [:]) async throws -> T {
        try await send("GET", path, query: query)
    }

    func post<T: Decodable>(_ path: String, query: [String: String] = [:], timeout: TimeInterval? = nil, _ body: [String: Any]) async throws -> T {
        try await send("POST", path, query: query, body: body, timeout: timeout)
    }

    func put<T: Decodable>(_ path: String, _ body: [String: Any]) async throws -> T {
        try await send("PUT", path, body: body)
    }

    func delete(_ path: String, query: [String: String] = [:], _ body: [String: Any]? = nil) async throws {
        let _: Ignored = try await send("DELETE", path, query: query, body: body)
    }

    func upload<T: Decodable>(_ path: String, field: String, jpeg: Data) async throws -> T {
        let boundary = "pomo-\(UUID().uuidString)"
        var body = Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(field)\"; filename=\"\(field).jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8)
        body.append(jpeg)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        var request = try makeRequest("POST", path)
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        return try await perform(request)
    }

    struct Ignored: Decodable { init(from decoder: Decoder) {} }

    private struct Failure: Decodable {
        let error: String?
        let fieldErrors: [String: String]?
        let retryAfter: Int?
    }

    private func makeRequest(_ method: String, _ path: String, query: [String: String] = [:]) throws -> URLRequest {
        guard var parts = URLComponents(url: AppConfig.api, resolvingAgainstBaseURL: false) else { throw APIError.server(nil) }
        parts.path = path
        if !query.isEmpty {
            parts.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
            // URLComponents leaves "+" alone, but servers read it as a space.
            parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        }
        guard let url = parts.url else { throw APIError.server(nil) }
        var request = URLRequest(url: url)
        request.httpMethod = method
        // Signing in replaces the current token, so a refusal there says nothing about it.
        if let token, !path.hasPrefix("/api/auth/") || path == "/api/auth/me" { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return request
    }

    private func send<T: Decodable>(_ method: String, _ path: String, query: [String: String] = [:], body: [String: Any]? = nil, timeout: TimeInterval? = nil) async throws -> T {
        var request = try makeRequest(method, path, query: query)
        if let timeout { request.timeoutInterval = timeout }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        return try await perform(request)
    }

    private func perform<T: Decodable>(_ request: URLRequest) async throws -> T {
        let sentToken = request.value(forHTTPHeaderField: "Authorization") == nil ? nil : token
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            if error.isCancellation { throw CancellationError() }
            throw APIError.offline
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if (200..<300).contains(status) {
            do { return try Self.decoder.decode(T.self, from: data) } catch {
                #if DEBUG
                print("Could not decode \(T.self) from \(request.url?.path ?? ""):", error)
                #endif
                throw APIError.server(nil)
            }
        }
        let failure = try? Self.decoder.decode(Failure.self, from: data)
        if status == 401, sentToken != nil {
            // A late reply for a previous account must not end the current one.
            if sentToken == token { onUnauthorized(request.url?.path ?? "") }
            throw APIError.unauthorized
        }
        if let fields = failure?.fieldErrors, !fields.isEmpty { throw APIError.fields(fields) }
        if status == 429 { throw APIError.rateLimited(seconds: failure?.retryAfter ?? 10, duplicate: failure?.error == "chat_duplicate") }
        if status == 409 { throw APIError.stale }
        throw APIError.server(status >= 500 ? nil : failure?.error)
    }
}
