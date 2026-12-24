import AuthenticationServices
import SwiftUI

/// The sign-in sheet. The app also works without it.
struct WelcomeView: View {
    private enum Route: Hashable { case login, register }
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.webAuthenticationSession) private var browser
    @Environment(\.colorScheme) private var colorScheme
    @State private var path: [Route] = []
    @State private var isWaitingForApple = false
    @State private var message: String?

    var body: some View {
        NavigationStack(path: $path) {
            VStack(spacing: 0) {
                Spacer()
                Image(.sprout).resizable().scaledToFit().frame(width: 148).accessibilityHidden(true)
                Text(verbatim: "Pomo").font(.system(size: 46, weight: .bold, design: .rounded)).foregroundStyle(Theme.ink).padding(.top, 20)
                Text("Focus is easier with company.").font(.title3).foregroundStyle(Theme.muted).padding(.top, 4)
                Spacer()
                VStack(spacing: 12) {
                    ErrorText(message: message)
                    SignInWithAppleButton(.continue) { $0.requestedScopes = [.fullName, .email] } onCompletion: { result in
                        Task { await continueWithApple(result) }
                    }
                    .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                    // The button doesn't follow a change of style by itself.
                    .id(colorScheme)
                    .frame(height: 52)
                    .clipShape(.capsule)
                    AsyncButton(action: continueWithGoogle) {
                        HStack(spacing: 10) {
                            Image(.googleMark).resizable().scaledToFit().frame(width: 20, height: 20).accessibilityHidden(true)
                            Text("Continue with Google")
                        }
                    }
                    .buttonStyle(SecondaryButtonStyle())
                    Button("Create account") { path = [.register] }.buttonStyle(PrimaryButtonStyle())
                    Button { path = [.login] } label: {
                        Text("Already have an account? **Log in**").font(.subheadline).foregroundStyle(Theme.ink).frame(maxWidth: .infinity, minHeight: 44)
                    }
                    LegalNote()
                }
                .disabled(isWaitingForApple)
                .overlay { if isWaitingForApple { ProgressView() } }
            }
            .multilineTextAlignment(.center)
            .padding(24)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .screenBackground()
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } } }
            .navigationDestination(for: Route.self) { route in
                AuthForm(isRegistering: route == .register) { path = [route == .register ? .login : .register] }
            }
        }
    }

    private func continueWithApple(_ result: Result<ASAuthorization, any Error>) async {
        message = nil
        isWaitingForApple = true
        defer { isWaitingForApple = false }
        do {
            if let grant = try AppleSignIn.grant(from: result) { try await app.logIn(apple: grant) }
        } catch { if !error.isCancellation { message = error.localizedDescription } }
    }

    private func continueWithGoogle() async {
        message = nil
        do {
            if let grant = try await GoogleSignIn.grant(in: browser) { try await app.logIn(google: grant) }
        } catch { if !error.isCancellation { message = error.localizedDescription } }
    }
}

private struct LegalNote: View {
    var body: some View {
        Text("By creating an account you agree to the [Terms of Service](https://www.pomo-co.work/terms) and [Privacy Policy](https://www.pomo-co.work/privacy).")
            .font(.footnote).foregroundStyle(Theme.muted).tint(Theme.tomato)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct AuthForm: View {
    private enum Field: String { case username, email, password }

    let isRegistering: Bool
    let switchMode: () -> Void
    @Environment(AppModel.self) private var app
    @State private var username = ""
    @State private var email = ""
    @State private var password = ""
    @State private var showsPassword = false
    @State private var errors: [Field: String] = [:]
    @State private var message: String?
    @FocusState private var focus: Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text(isRegistering ? "Create account" : "Welcome back")
                    .font(.system(.largeTitle, design: .rounded, weight: .bold)).foregroundStyle(Theme.ink)
                    .padding(.bottom, 6)

                if isRegistering {
                    row(.username, "Username") {
                        TextField("Username", text: $username).textContentType(.username).textInputAutocapitalization(.never)
                    }
                }
                row(.email, "Email") {
                    TextField("Email", text: $email).textContentType(isRegistering ? .emailAddress : .username)
                        .keyboardType(.emailAddress).textInputAutocapitalization(.never)
                }
                row(.password, "Password") {
                    HStack {
                        Group {
                            if showsPassword { TextField("Password", text: $password) } else { SecureField("Password", text: $password) }
                        }
                        .textContentType(isRegistering ? .newPassword : .password).textInputAutocapitalization(.never)
                        Button { showsPassword.toggle() } label: {
                            Image(systemName: showsPassword ? "eye.slash" : "eye").foregroundStyle(Theme.muted).frame(width: 44, height: 44)
                        }
                        .accessibilityLabel(showsPassword ? "Hide password" : "Show password")
                    }
                }
                ErrorText(message: message)
                AsyncButton(action: submit) { Text(isRegistering ? "Create account" : "Log in") }
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.top, 6)
                if isRegistering { LegalNote() }
                Button(action: switchMode) {
                    Text(isRegistering ? "Already have an account? **Log in**" : "New here? **Create account**")
                        .font(.subheadline).foregroundStyle(Theme.ink).frame(maxWidth: .infinity, minHeight: 44)
                }
            }
            .padding(24)
            .autocorrectionDisabled()
        }
        .scrollDismissesKeyboard(.interactively)
        .screenBackground()
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { focus = isRegistering ? .username : .email }
        // The form stays when it switches, so what was typed is kept.
        .onChange(of: isRegistering) {
            message = nil
            errors = [:]
            focus = isRegistering ? .username : .email
        }
    }

    private func row(_ field: Field, _ title: LocalizedStringKey, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.subheadline.weight(.medium)).foregroundStyle(Theme.muted).accessibilityHidden(true)
            content()
                .focused($focus, equals: field)
                .submitLabel(field == .password ? .go : .next)
                .onSubmit { advance(from: field) }
                .padding(.horizontal, 16).frame(minHeight: 52)
                .background(Theme.surface, in: .rect(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(errors[field] == nil ? focus == field ? Theme.ink.opacity(0.35) : .clear : Theme.tomato, lineWidth: 1.5))
            ErrorText(message: errors[field])
        }
    }

    private func advance(from field: Field) {
        switch field {
        case .username: focus = .email
        case .email: focus = .password
        case .password: Task { await submit() }
        }
    }

    private func submit() async {
        message = nil
        errors = [:]
        let email = email.trimmingCharacters(in: .whitespaces)
        let username = username.trimmingCharacters(in: .whitespaces)
        if isRegistering, !(3...30).contains(username.utf16.count) { errors[.username] = Self.text("usernameInvalid") }
        if !email.contains("@") { errors[.email] = Self.text("emailInvalid") }
        if password.isEmpty { errors[.password] = Self.text("passwordRequired") }
        guard errors.isEmpty else { return }
        do {
            if isRegistering {
                try await app.register(email: email, username: username, password: password)
            } else {
                try await app.logIn(email: email, password: password)
            }
        } catch APIError.fields(let codes) {
            for (name, code) in codes { errors[Field(rawValue: name) ?? .password] = Self.text(code) }
        } catch { if !error.isCancellation { message = error.localizedDescription } }
    }

    /// Codes from `lib/registrationValidation.ts`.
    private static func text(_ code: String) -> String {
        switch code {
        case "emailRequired", "emailInvalid": String(localized: "Enter a valid email address.")
        case "emailTaken": String(localized: "This email already has an account.")
        case "usernameRequired", "usernameInvalid": String(localized: "Use 3–30 letters, numbers, spaces, dots or dashes.")
        case "usernameTaken": String(localized: "This username is taken.")
        case "passwordRequired": String(localized: "Enter your password.")
        case "passwordTooShort": String(localized: "Use at least 4 characters.")
        default: String(localized: "Please check this field.")
        }
    }
}
