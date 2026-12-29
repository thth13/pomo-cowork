import SwiftUI

struct TimerSettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @AppStorage(Preferences.autoStartKey) private var autoStart = false
    @AppStorage(Preferences.keepAwakeKey) private var keepAwake = true
    @State private var draft = UserSettings()
    @State private var tracks = false
    @State private var error: String?
    @State private var notificationsDenied = false

    var body: some View {
        NavigationStack {
            Form {
                if app.timer.canTrack {
                    Section {
                        Toggle(isOn: $tracks.animation()) {
                            Label("Time tracker mode", systemImage: "stopwatch").foregroundStyle(Theme.ink)
                        }
                        .disabled(app.timer.session != nil)
                    } footer: {
                        Text(app.timer.session == nil ? "Counts up without an end. Pomodoro options are hidden while it is on." : "Stop the timer to switch modes.")
                    }
                }
                if !tracks { Section {
                    StepperRow(title: "Focus", symbol: "timer", value: $draft.workDuration, range: 1...60)
                    StepperRow(title: "Short break", symbol: "cup.and.saucer.fill", tint: Theme.leaf, value: $draft.shortBreak, range: 1...30)
                    StepperRow(title: "Long break", symbol: "figure.walk", tint: Theme.sky, value: $draft.longBreak, range: 1...60)
                    StepperRow(title: "Sessions per cycle", symbol: "repeat", tint: Theme.muted, value: $draft.longBreakAfter, range: 2...10, unit: "")
                } header: { Text("Durations") } footer: {
                    if app.timer.session != nil { Text("New durations apply from the next session.") }
                } }
                Section("Sound") {
                    Toggle("Timer sounds", isOn: $draft.soundEnabled)
                    if draft.soundEnabled {
                        soundLink("Start", $draft.startSound, .start)
                        soundLink("End", $draft.stopSound, .end)
                        HStack(spacing: 12) {
                            Image(systemName: "speaker.fill").foregroundStyle(Theme.muted)
                            Slider(value: $draft.soundVolume, in: 0...1) { Text("Volume") } onEditingChanged: { editing in
                                if !editing { app.sounds.play(draft.stopSound, .end, volume: draft.soundVolume) }
                            }
                            Image(systemName: "speaker.wave.3.fill").foregroundStyle(Theme.muted)
                        }
                    }
                }
                Section {
                    Toggle("Notify when time is up", isOn: $draft.notificationsEnabled)
                    if draft.notificationsEnabled, notificationsDenied, let url = URL(string: UIApplication.openNotificationSettingsURLString) {
                        Link("Allow notifications in Settings", destination: url)
                    }
                }
                Section {
                    if !tracks { Toggle("Start next session automatically", isOn: $autoStart) }
                    Toggle("Keep screen on while running", isOn: $keepAwake)
                } footer: { Text("Applies to this iPhone only.") }
            }
            .listRowBackground(Theme.surface)
            .screenBackground()
            .navigationTitle("Timer settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { AsyncButton(action: save) { Text("Save").bold() } }
            }
            .errorAlert($error)
        }
        .onAppear {
            draft = app.settings
            tracks = app.timer.canTrack && app.timer.mode == .tracking
        }
        .task(id: draft.notificationsEnabled) { notificationsDenied = await app.notifications.isDenied() }
    }

    private func soundLink(_ title: LocalizedStringKey, _ selection: Binding<String?>, _ cue: TimerSound.Cue) -> some View {
        NavigationLink {
            List(TimerSound.all) { sound in
                Button {
                    selection.wrappedValue = sound.id
                    app.sounds.play(sound.id, cue, volume: draft.soundVolume)
                } label: {
                    HStack {
                        Text(sound.name).foregroundStyle(Theme.ink)
                        Spacer()
                        if (selection.wrappedValue ?? "classic") == sound.id { Image(systemName: "checkmark").foregroundStyle(Theme.tomato).fontWeight(.semibold) }
                    }
                    .contentShape(.rect)
                }
                .accessibilityAddTraits((selection.wrappedValue ?? "classic") == sound.id ? .isSelected : [])
            }
            .screenBackground()
            .navigationTitle(title)
        } label: {
            LabeledContent(title, value: TimerSound.name(for: selection.wrappedValue))
        }
    }

    private func save() async {
        if app.timer.canTrack, tracks != (app.timer.mode == .tracking) { app.timer.select(mode: tracks ? .tracking : .work) }
        guard draft != app.settings else { dismiss(); return }
        do {
            try await app.save(settings: draft)
            dismiss()
        } catch { self.error = error.localizedDescription }
    }
}
