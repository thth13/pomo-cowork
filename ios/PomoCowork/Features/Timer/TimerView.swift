import SwiftUI

struct TimerView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.colorScheme) private var systemScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage(Wallpaper.storageKey) private var wallpaperId = ""
    @AppStorage(ClockStyle.storageKey) private var savedClock = ClockStyle.pixel
    @AppStorage(ProgressStyle.storageKey) private var progressStyle = ProgressStyle.squares
    @State private var showsSettings = false
    @State private var showsPicker = false
    @State private var showsAppearance = false
    @State private var confirmsStop = false

    private var timer: TimerStore { app.timer }
    private var isActive: Bool { timer.session != nil }
    private var wallpaper: Wallpaper { .resolve(wallpaperId, scheme: systemScheme, hasPro: app.user?.usesPro == true) }
    private var clockStyle: ClockStyle { savedClock.isPro && app.user?.usesPro != true ? .pixel : savedClock }
    private var palette: TimerPalette {
        switch wallpaper.kind {
        case .adaptive: isActive ? TimerPalette(isDark: true, fill: timer.mode.fill) : TimerPalette(isDark: systemScheme == .dark)
        case .garden: TimerPalette(isDark: false)
        default: TimerPalette(isDark: true)
        }
    }

    var body: some View {
        @Bindable var timer = app.timer
        GeometryReader { proxy in
            let isShort = proxy.size.height < 640
            // What remains between the header and the people, without the modes and the buttons.
            let dial = min(280, max(150, proxy.size.height - (isShort ? 206 : 270) - 200))
            VStack(spacing: 0) {
                header
                Spacer(minLength: 8)
                VStack(spacing: 18) {
                    modes
                    clock(dial: dial)
                    controls
                }
                .background { if wallpaper.isPicture { ClockShade().padding(.horizontal, -110).padding(.vertical, -90) } }
                Spacer(minLength: 8)
                FocusingNow(palette: palette, limit: (isShort ? 3 : 4) - (progressStyle.isRound ? 1 : 0), rows: isShort ? 1 : 2)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .background {
            WallpaperView(wallpaper: wallpaper, isPlaying: app.isActive && app.tab == .timer && !reduceMotion,
                          session: isActive ? timer.mode : nil)
                .id(wallpaper.id).transition(.opacity).ignoresSafeArea()
        }
        .animation(.easeInOut(duration: 0.35), value: wallpaper.id)
        .animation(.easeInOut(duration: 0.3), value: isActive)
        .environment(\.colorScheme, palette.isDark ? .dark : .light)
        .toolbarColorScheme(palette.isDark ? .dark : .light, for: .tabBar)
        .sensoryFeedback(.impact(weight: .medium), trigger: isActive)
        .sensoryFeedback(.success, trigger: timer.finished) { $1 != nil }
        .sheet(isPresented: $showsSettings) { TimerSettingsView().environment(\.colorScheme, systemScheme) }
        .sheet(isPresented: $showsPicker) { ProjectPicker().environment(\.colorScheme, systemScheme) }
        .sheet(isPresented: $showsAppearance) { AppearancePicker().environment(\.colorScheme, systemScheme) }
        .confirmationDialog("Stop this session?", isPresented: $confirmsStop, titleVisibility: .visible) {
            Button("Stop session", role: .destructive) { Task { await timer.stop() } }
        } message: { Text("The time so far is saved, but the session will not count as completed.") }
        .errorAlert($timer.errorMessage)
        .task(id: app.isActive) {
            while !Task.isCancelled, app.isActive {
                if app.tab == .timer, !app.live.isHidden { await app.live.loadPairs() }
                try? await Task.sleep(for: .seconds(10))
            }
        }
    }

    // MARK: Header

    private var header: some View {
        HStack(spacing: 4) {
            PixelText(text: "pomo", cell: 2).foregroundStyle(palette.ink).accessibilityHidden(true)
            Spacer()
            headerButton("paintbrush", "Appearance") { showsAppearance = true }
            headerButton("slider.horizontal.3", "Timer settings") { showsSettings = true }
        }
        .padding(.leading, 24).padding(.trailing, 12).padding(.top, 4)
    }

    private func headerButton(_ symbol: String, _ label: LocalizedStringKey, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.title3).foregroundStyle(palette.ink).frame(width: 44, height: 44).contentShape(.rect)
        }
        .accessibilityLabel(label)
    }

    @ViewBuilder private var modes: some View {
        if isActive || timer.mode == .tracking {
            Text(timer.session?.isPaused == true ? String(localized: "Paused") : timer.mode.title)
                .font(.subheadline.weight(.semibold)).foregroundStyle(palette.muted).frame(height: 44)
        } else {
            HStack(spacing: 4) {
                ForEach(SessionType.allCases.filter { $0 != .tracking }) { type in
                    let isSelected = timer.mode == type
                    Button { timer.select(mode: type) } label: {
                        Group { if isSelected { Text(type.title) } else { Image(systemName: type.symbol) } }
                            .font(.subheadline.weight(.semibold)).lineLimit(1)
                            .foregroundStyle(isSelected ? palette.ink : palette.muted)
                            .padding(.horizontal, 12).frame(minWidth: 44, minHeight: 44)
                            .overlay(alignment: .bottom) { if isSelected { palette.tint(type).frame(height: 3).padding(.horizontal, 12).padding(.bottom, 5) } }
                            .contentShape(.rect)
                    }
                    .accessibilityLabel(type.title)
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                }
            }
            .sensoryFeedback(.selection, trigger: timer.mode)
        }
    }

    // MARK: Clock

    private func clock(dial: CGFloat) -> some View {
        TimelineView(.periodic(from: (timer.session?.startedAt ?? .now) - timer.clockOffset, by: 1)) { context in
            let values = reading(at: max(context.date, .now) + timer.clockOffset)
            let color = palette.tint(timer.mode)
            if progressStyle.isRound {
                // The dial shows the time left; open-ended work fills it once an hour.
                let done = values.elapsed / max(1, values.total)
                ZStack {
                    ProgressDial(style: progressStyle, fraction: timer.mode == .tracking ? done : 1 - done, color: color, track: palette.track)
                    VStack(spacing: 6) {
                        digits(values.text, width: dial * 0.7)
                        caption.frame(maxWidth: dial * 0.72)
                    }
                }
                .frame(width: dial, height: dial)
            } else {
                VStack(spacing: 18) {
                    digits(values.text, width: 246)
                    ProgressRow(style: progressStyle, elapsed: values.elapsed, total: values.total, color: color, track: palette.track)
                    caption
                }
            }
        }
    }

    private func digits(_ text: String, width: CGFloat) -> some View {
        ClockDigits(text: text, style: clockStyle, width: width)
            .foregroundStyle(palette.ink)
            .shadow(color: .black.opacity(wallpaper.isPicture ? 0.45 : 0), radius: 8, y: 2)
            .opacity(timer.session?.isPaused == true ? 0.6 : 1)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(timer.mode == .tracking ? "Elapsed time" : "Time left")
            .accessibilityValue(text)
    }

    private func reading(at date: Date) -> (text: String, elapsed: TimeInterval, total: TimeInterval) {
        guard let session = timer.session else {
            if timer.mode == .tracking { return (TimeInterval(0).asClock(), 0, 3600) }
            let total = TimeInterval(app.settings.minutes(for: timer.mode) * 60)
            return (total.asClock(), 0, total)
        }
        if session.type == .tracking {
            let elapsed = session.elapsed(at: date)
            return (elapsed.asClock(hours: true), elapsed.truncatingRemainder(dividingBy: 3600), 3600)
        }
        let remaining = session.remaining(at: date).rounded(), total = TimeInterval(max(60, session.totalSeconds))
        return (remaining.asClock(), max(0, total - remaining), total)
    }

    /// The project, or a short word about the session that just ended.
    @ViewBuilder private var caption: some View {
        if let finished = timer.finished, !isActive, !timer.mode.isFocus || finished.rankName != nil {
            Group {
                if let rank = finished.rankName {
                    Text("New rank: \(rank)!")
                } else {
                    Text("Nice work, \(finished.minutes) min focused.")
                }
            }
            .font(.callout.weight(.medium)).foregroundStyle(palette.ink).frame(height: 44)
        } else if isActive, app.projects.item(timer.selectedItemId) == nil, [nil, "", timer.mode.title].contains(timer.session?.task) {
            // Without a project the title above already says it all.
            EmptyView()
        } else if timer.mode.isFocus {
            projectButton
        } else {
            Text("Time to rest").font(.callout.weight(.medium)).foregroundStyle(palette.ink).frame(height: 44)
        }
    }

    private var projectButton: some View {
        let item = app.projects.item(timer.selectedItemId)
        return Button { showsPicker = true } label: {
            HStack(spacing: 7) {
                if let item {
                    Rectangle().fill(ProjectColor.color(app.projects.project(of: item).color)).frame(width: 8, height: 8)
                }
                Text(item?.title ?? (isActive ? timer.session?.task ?? "" : String(localized: "Choose project"))).lineLimit(1)
                if !isActive { Image(systemName: "chevron.down").font(.caption2.weight(.bold)) }
            }
            .font(.callout.weight(.medium)).foregroundStyle(palette.ink)
            .padding(.horizontal, progressStyle.isRound ? 0 : 32).frame(height: 44).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .allowsHitTesting(!isActive)
    }

    // MARK: Controls

    @ViewBuilder private var controls: some View {
        if let session = timer.session {
            HStack(spacing: 12) {
                Button {
                    if session.elapsed(at: timer.serverNow) < 60 { Task { await timer.stop() } } else { confirmsStop = true }
                } label: {
                    Rectangle().fill(palette.ink).frame(width: 14, height: 14).frame(width: 52, height: 52)
                        .background(palette.track, in: NotchedRectangle()).contentShape(.rect)
                }
                .accessibilityLabel("Stop")
                pixelButton(session.isPaused ? String(localized: "Resume") : String(localized: "Pause")) {
                    if session.isPaused { await timer.resume() } else { await timer.pause() }
                }
            }
            .buttonStyle(PressStyle())
            .disabled(timer.isPending)
        } else {
            pixelButton(timer.mode.isBreak ? String(localized: "Start break") : timer.mode == .tracking ? String(localized: "Start") : String(localized: "Start focus")) { await timer.start() }
                .buttonStyle(PressStyle())
                .disabled(timer.isWorking)
        }
    }

    private func pixelButton(_ title: String, action: @escaping () async -> Void) -> some View {
        Button { Task { await action() } } label: {
            Group {
                if PixelText.isSupported(title) { PixelText(text: title, cell: 5.0 / 3) } else { Text(title).font(.headline) }
            }
            .foregroundStyle(palette.buttonInk)
            .padding(.horizontal, 32).frame(minWidth: 128, minHeight: 52)
            .background(palette.button, in: NotchedRectangle())
            .contentShape(.rect)
        }
        .accessibilityLabel(title)
    }
}

private struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label.opacity(configuration.isPressed ? 0.75 : 1) }
}

/// Softens and darkens a picture behind the clock, without visible edges, so the digits never blend into it.
private struct ClockShade: View {
    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial).opacity(0.75)
            Color(hex: 0x0C1216).opacity(0.2)
        }
        .mask {
            // Eased, so no edge shows even on an even sky.
            EllipticalGradient(stops: [.init(color: .black, location: 0), .init(color: .black.opacity(0.92), location: 0.3), .init(color: .black.opacity(0.6), location: 0.55),
                                       .init(color: .black.opacity(0.2), location: 0.8), .init(color: .clear, location: 1)])
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
