import AuthenticationServices
import SwiftUI

/// Signs in with the system's Apple sheet. The server exchanges the code with Apple.
enum AppleSignIn {
    struct Grant { let code: String; let name: String? }

    /// Returns nil when the person closes the sheet.
    static func grant(from result: Result<ASAuthorization, any Error>) throws -> Grant? {
        switch result {
        case .success(let authorization): try grant(from: authorization.credential as? ASAuthorizationAppleIDCredential)
        case .failure(let error): try refused(error)
        }
    }

    /// Asks for a new sign-in, to confirm that the owner of the account is asking.
    static func grant(in controller: AuthorizationController) async throws -> Grant? {
        do {
            guard case .appleID(let credential) = try await controller.performRequest(ASAuthorizationAppleIDProvider().createRequest()) else { throw failure }
            return try grant(from: credential)
        } catch let error as ASAuthorizationError { return try refused(error) }
    }

    private static func grant(from credential: ASAuthorizationAppleIDCredential?) throws -> Grant {
        guard let credential, let data = credential.authorizationCode, let code = String(data: data, encoding: .utf8) else { throw failure }
        // Apple shares the name only the first time.
        let name = credential.fullName.map { $0.formatted() } ?? ""
        return Grant(code: code, name: name.isEmpty ? nil : name)
    }

    private static func refused(_ error: any Error) throws -> Grant? {
        if (error as? ASAuthorizationError)?.code == .canceled { return nil }
        throw failure
    }

    private static var failure: APIError { .server(String(localized: "Apple sign-in failed. Please try again.")) }
}
