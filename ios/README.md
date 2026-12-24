# Pomo for iOS

Native SwiftUI client for the Pomo website. iOS 17+, iPhone, no third-party packages. It uses the same HTTP API and socket server as the site.

## Run

1. Open `PomoCowork.xcodeproj` in Xcode. If Xcode has no simulator yet: Settings → Components → install an iOS runtime.
2. Start the backend from the repository root (web on `:3000`) and `socket-server` (on `:4000`).
3. Select an iPhone simulator and run.

For a real iPhone choose your team under Signing & Capabilities. `localhost` does not exist on the phone, so either run the Release configuration (production servers) or put your Mac's LAN address in `Config/Debug.xcconfig`.

| Configuration | API | Socket |
| --- | --- | --- |
| Debug | `http://localhost:3000` | `http://localhost:4000` |
| Release | `https://www.pomo-co.work` | see `Config/Release.xcconfig` |

Debug builds also accept `POMO_API_URL` and `POMO_SOCKET_URL` in the scheme's environment. Release must use the `www` host: the redirect from the bare domain drops the `Authorization` header.

## Layout

- `App` – `AppModel` owns the account and one store per feature; `RootView` holds the tabs.
- `Core` – API client, Socket.IO packets, Keychain, sounds and notifications, server models.
- `Features` – one folder per screen, with its store.
- `Design` – colors and shared components.
- `PomoCoworkWidgets` – the widget extension with the Live Activity.
- `PomoCoworkTests` – timer arithmetic, statistics periods, socket packets.

New files are picked up automatically; the project uses synchronized folders.

## Appearance of the main screen

The brush button opens `AppearancePicker`: background, clock digits (`ClockStyle`) and progress (`ProgressStyle`: squares, line, ring, dial). The Adaptive background is plain while idle and takes the color of the running session: red for focus and the stopwatch, green for a short break, blue for a long one. `ClockShade` softens pictures behind the clock so the digits stay readable.

`Features/Timer/Wallpaper.swift` mirrors the catalog in the site's `lib/appearance.ts`; update both when a background is added. Pictures load from the site and the blob store and are kept in Caches. The choice is stored on the phone, as the site stores it in the browser. Backgrounds that belong to a window theme (Studio, Brutalism, Windows 95, Deep Survey) are left out.

Closures that draw or resolve colors (`Canvas`, `UIColor` providers, `Shape`) must be `nonisolated` or `@Sendable`: SwiftUI also calls them on its rendering thread, and code tied to the main actor crashes there.

## Launch screen

`UILaunchScreen` in `Info.plist` shows the `LaunchMark` image (light and dark) on `LaunchBackground`. `App/SplashView.swift` then draws the same sprout and "Pomo." in the same place while the account loads, so move both together.

## Live Activity

`Core/LiveActivities.swift` shows the running timer, personal or shared, on the Lock Screen and in the Dynamic Island; `PomoCoworkWidgets/TimerLiveActivity.swift` draws it. The widget target also compiles `Core/TimerActivity.swift`, `Core/Models.swift` and `Design/Theme.swift` from the app folder (target membership in Xcode).

There are no push updates. The system draws the countdown itself, but a pause or stop made on another device appears only after the app is opened. If the app is suspended when the time runs out, the activity goes stale at that moment, says so, and is removed on the next visit. An activity the user closed does not return for the same session.

## Guests and sign-in

- The app opens on the timer without registration. On the first launch, and after logging out, `POST /api/auth/guest` creates a guest and returns its token, kept in the Keychain. Timer, projects, statistics, settings and reading the chat work; writing, friends, reports and blocks open the sign-in sheet (`AppModel.showsAuth`, `requireAccount()`).
- On the server `verifyToken` refuses guest tokens unless a route passes `allowGuest`. The app ignores such refusals, since the token is the only key to a guest's data.
- Registering, by email or with an Apple or Google account that is new to Pomo, turns the guest into the account with all its data. Logging in to an existing account leaves the guest's data behind, as on the website.
- `Core/GoogleSignIn.swift` opens `/api/auth/google/app` in the system browser window. It uses the website's Google client and redirect address; `/api/auth/google/callback` returns the code to `pomo://google`, and the app exchanges it together with its PKCE verifier. Google accepts `http://localhost:3000` in development, but not a LAN address.
- `Core/AppleSignIn.swift` uses the system sheet and sends its code to `/api/auth/apple`, where the server exchanges it with Apple. The server needs `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY` (see `docs/app-store.md`), and the `apple_identities` migration. The capability is in `Config/PomoCowork.entitlements`. A simulator needs an Apple Account in Settings.
- Apple sign-in finds the account by Apple's ID, and the first time by verified email. The refresh token is stored only to revoke access when the account is deleted.

## Safety, account and Pro

- `Features/Safety` holds reports and blocks. Reports arrive in the admin support inbox. The server (`/api/blocks`) leaves blocked people out of chat, search and friend requests; the app hides their live sessions. Both need the `user_blocks` migration.
- Profile → Delete account calls `DELETE /api/auth/me` with the password or a new Apple or Google sign-in. Paddle billing is stopped first; if that fails, nothing is deleted.
- Pro can't be bought in the app, so its styles are shown only to members.
- `Resources/PrivacyInfo.xcprivacy` must match the App Privacy answers in App Store Connect.

## Known limits

- The socket closes in the background, and the server then removes the session from other people's lists until the app returns. The timer itself is stored on the server and keeps running; its end arrives as a local notification.
- Rooms and pair video are not included.
