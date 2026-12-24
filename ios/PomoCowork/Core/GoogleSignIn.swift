import AuthenticationServices
import CryptoKit
import SwiftUI

/// Signs in through the website's Google client in the system browser window.
/// The website passes Google's code back; only this app holds the PKCE verifier that makes it usable.
enum GoogleSignIn {
    struct Grant { let code: String; let verifier: String }

    /// Returns nil when the person closes the window or declines.
    static func grant(in browser: WebAuthenticationSession) async throws -> Grant? {
        let verifier = random(), state = random()
        let start = AppConfig.api.appending(path: "api/auth/google/app")
            .appending(queryItems: [URLQueryItem(name: "challenge", value: challenge(for: verifier)), URLQueryItem(name: "state", value: state)])
        let callback: URL
        do {
            callback = try await browser.authenticate(using: start, callbackURLScheme: "pomo")
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            return nil
        }
        return try code(from: callback, state: state).map { Grant(code: $0, verifier: verifier) }
    }

    static func code(from callback: URL, state: String) throws -> String? {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let value = { (name: String) in items.first { $0.name == name }?.value }
        if value("error") == "access_denied" { return nil }
        guard value("state") == state, let code = value("code") else {
            throw APIError.server(String(localized: "Google sign-in failed. Please try again."))
        }
        return code
    }

    static func challenge(for verifier: String) -> String { base64URL(Data(SHA256.hash(data: Data(verifier.utf8)))) }

    /// 32 random bytes as 43 URL-safe characters.
    private static func random() -> String { base64URL(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }) }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
