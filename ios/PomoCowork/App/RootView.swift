import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var app = app
        ZStack {
            Theme.background.ignoresSafeArea()
            switch app.phase {
            case .loading:
                SplashView().transition(.opacity)
            case .unavailable:
                VStack(spacing: 4) {
                    Image(.sprout).resizable().scaledToFit().frame(width: 96).accessibilityHidden(true)
                    LoadFailure(message: APIError.offline.localizedDescription) { await app.restore() }
                }
            // Screens start over for another account.
            case .ready: MainTabs().id(app.user?.id).transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.25), value: app.phase)
        .sheet(isPresented: $app.showsAuth) { WelcomeView() }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var app
    @AppStorage(Preferences.keepAwakeKey) private var keepAwake = true

    var body: some View {
        @Bindable var app = app
        TabView(selection: $app.tab) {
            Group {
                if let round = app.friends.round { SharedSessionView(round: round) } else { TimerView() }
            }
            .tabItem { Label("Timer", systemImage: "timer") }.tag(AppTab.timer)
            TogetherView().tabItem { Label("Together", systemImage: "person.2.fill") }
                .badge(app.friends.requests.count).tag(AppTab.together)
            ChatView().tabItem { Label("Chat", systemImage: "bubble.left.and.bubble.right.fill") }
                .badge(app.chat.unread).tag(AppTab.chat)
            StatsView().tabItem { Label("Stats", systemImage: "chart.bar.fill") }.tag(AppTab.stats)
            ProfileView().tabItem { Label("Profile", systemImage: "person.crop.circle.fill") }.tag(AppTab.profile)
        }
        .overlay(alignment: .top) { InvitationBanner() }
        .task(id: app.isActive) { await poll() }
        .onChange(of: shouldStayAwake, initial: true) { UIApplication.shared.isIdleTimerDisabled = shouldStayAwake }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    private var shouldStayAwake: Bool {
        keepAwake && app.isActive && (app.timer.isRunning || app.friends.round?.isRunning == true)
    }

    /// Sockets announce most changes; this covers the rest while the app is on screen.
    private func poll() async {
        var ticks = 0
        while !Task.isCancelled, app.isActive {
            try? await Task.sleep(for: .seconds(app.friends.pollInterval))
            guard !Task.isCancelled else { return }
            await app.friends.refresh()
            ticks += 1
            if app.friends.round == nil, ticks.isMultiple(of: 2) { await app.timer.refresh() }
        }
    }
}
