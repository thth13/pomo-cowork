import SwiftUI

@main
struct PomoCoworkApp: App {
    @State private var app = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .tint(Theme.tomato)
                .task { await app.restore() }
                .onOpenURL { if $0 == AppLink.timer { app.tab = .timer } }
                .onChange(of: scenePhase, initial: true) {
                    // Control Center and alerts make the app inactive; only the background ends the visit.
                    if scenePhase == .active { app.setActive(true) } else if scenePhase == .background { app.setActive(false) }
                }
        }
    }
}
