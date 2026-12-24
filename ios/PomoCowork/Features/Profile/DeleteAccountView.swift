import AuthenticationServices
import SwiftUI

struct DeleteAccountView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.webAuthenticationSession) private var browser
    @Environment(\.authorizationController) private var appleController
    @State private var password = ""
    @State private var message: String?
    @State private var confirms = false
    @State private var confirmsApple = false
    @State private var confirmsGoogle = false
    @State private var isDeleting = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Your profile, statistics, projects, posts, messages and friendships will be deleted from the app and the website. An active subscription is cancelled right away. This can't be undone.")
                        .foregroundStyle(Theme.ink)
                }
                Section {
                    SecureField("Password", text: $password).textContentType(.password)
                } footer: {
                    if let message { ErrorText(message: message) } else { Text("Enter your password to confirm.") }
                }
                Section {
                    Button(role: .destructive) { confirms = true } label: {
                        HStack {
                            Text("Delete account")
                            if isDeleting { Spacer(); ProgressView() }
                        }
                    }
                    .disabled(password.isEmpty || isDeleting)
                }
                Section {
                    Button("Delete with Apple", role: .destructive) { confirmsApple = true }.disabled(isDeleting)
                    Button("Delete with Google", role: .destructive) { confirmsGoogle = true }.disabled(isDeleting)
                } footer: { Text("If you signed up with Apple or Google, sign in to the same account again to confirm.") }
            }
            .screenBackground()
            .navigationTitle("Delete account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(isDeleting) } }
            .confirmationDialog("Delete your account forever?", isPresented: $confirms, titleVisibility: .visible) {
                Button("Delete account", role: .destructive) { Task { await delete { try await app.deleteAccount(password: password) } } }
            }
            .confirmationDialog("Delete your account forever?", isPresented: $confirmsApple, titleVisibility: .visible) {
                Button("Delete account", role: .destructive) {
                    Task { await delete { if let grant = try await AppleSignIn.grant(in: appleController) { try await app.deleteAccount(apple: grant) } } }
                }
            }
            .confirmationDialog("Delete your account forever?", isPresented: $confirmsGoogle, titleVisibility: .visible) {
                Button("Delete account", role: .destructive) {
                    Task { await delete { if let grant = try await GoogleSignIn.grant(in: browser) { try await app.deleteAccount(google: grant) } } }
                }
            }
        }
        .interactiveDismissDisabled(isDeleting)
    }

    private func delete(_ action: () async throws -> Void) async {
        isDeleting = true
        message = nil
        defer { isDeleting = false }
        do {
            try await action()
        } catch APIError.fields {
            message = String(localized: "Wrong password.")
        } catch {
            message = error.localizedDescription
        }
    }
}
