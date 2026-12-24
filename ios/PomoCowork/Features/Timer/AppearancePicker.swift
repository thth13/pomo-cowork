import SwiftUI

/// Background, clock and progress of the main screen.
struct AppearancePicker: View {
    private enum Section: CaseIterable { case background, clock, progress }

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @AppStorage(Wallpaper.storageKey) private var saved = ""
    @AppStorage(ClockStyle.storageKey) private var clock = ClockStyle.pixel
    @AppStorage(ProgressStyle.storageKey) private var progress = ProgressStyle.squares
    @State private var section = Section.background
    @State private var group: Wallpaper.Group?

    private var hasPro: Bool { app.user?.hasPro == true }
    /// Pro can't be bought in the app, so its styles only appear for members.
    private var wallpapers: [Wallpaper] { Wallpaper.all.filter { hasPro || !$0.isPro } }

    var body: some View {
        let current = Wallpaper.resolve(saved, scheme: scheme, hasPro: hasPro)
        NavigationStack {
            ScrollView {
                switch section {
                case .background:
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 3), spacing: 16) {
                        ForEach(wallpapers.filter { group == nil || $0.group == group }) { tile($0, isSelected: $0 == current) }
                    }
                    .padding(.horizontal, 20).padding(.vertical, 12)
                case .clock:
                    options {
                        ForEach(ClockStyle.allCases.filter { hasPro || !$0.isPro }) { style in
                            option(style.name, isPro: style.isPro, isSelected: style == (clock.isPro && !hasPro ? .pixel : clock)) { clock = style } preview: {
                                ClockDigits(text: "25:00", style: style, width: 112).foregroundStyle(Theme.ink)
                            }
                        }
                    }
                case .progress:
                    options {
                        ForEach(ProgressStyle.allCases) { style in
                            option(style.name, isSelected: style == progress) { progress = style } preview: {
                                if style.isRound {
                                    ProgressDial(style: style, fraction: 0.64, color: Theme.tomato, track: Theme.fill).frame(width: 72, height: 72)
                                } else {
                                    ProgressRow(style: style, elapsed: 5 * 60, total: 12 * 60, color: Theme.tomato, track: Theme.fill, width: 128)
                                }
                            }
                        }
                    }
                }
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 4) {
                    Picker("Section", selection: $section) {
                        Text("Background").tag(Section.background)
                        Text("Clock").tag(Section.clock)
                        Text("Progress").tag(Section.progress)
                    }
                    .pickerStyle(.segmented).padding(.horizontal, 20).padding(.vertical, 6)
                    if section == .background { groups }
                }
                .background(Theme.background)
            }
            .screenBackground()
            .navigationTitle("Appearance")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.bold() } }
        }
        .presentationDetents([.fraction(0.6), .large])
        .presentationBackgroundInteraction(.disabled)
        .sensoryFeedback(.selection, trigger: saved)
        .sensoryFeedback(.selection, trigger: clock)
        .sensoryFeedback(.selection, trigger: progress)
    }

    private func options(@ViewBuilder _ content: () -> some View) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 2), spacing: 16, content: content)
            .padding(.horizontal, 20).padding(.vertical, 12)
    }

    private func option(_ name: LocalizedStringKey, isPro: Bool = false, isSelected: Bool, select: @escaping () -> Void,
                        @ViewBuilder preview: () -> some View) -> some View {
        Button(action: select) {
            VStack(alignment: .leading, spacing: 7) {
                preview().frame(maxWidth: .infinity).frame(height: 100)
                    .background(Theme.surface, in: .rect(cornerRadius: 3))
                    .modifier(TileFrame(isPro: isPro, isSelected: isSelected))
                Text(name).font(.footnote).foregroundStyle(Theme.ink)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(isPro ? Text(name) + Text(verbatim: ", Pro") : Text(name))
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }

    private var groups: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                chip("All", nil)
                ForEach(Wallpaper.Group.allCases.filter { group in wallpapers.contains { $0.group == group } }, id: \.self) { chip(title($0), $0) }
            }
            .padding(.horizontal, 20).padding(.vertical, 6)
        }
        .scrollIndicators(.hidden)
    }

    private func title(_ group: Wallpaper.Group) -> LocalizedStringKey {
        switch group {
        case .garden: "Garden"
        case .nature: "Nature"
        case .color: "Art"
        case .christmas: "Christmas"
        case .live: "Live"
        }
    }

    private func chip(_ title: LocalizedStringKey, _ value: Wallpaper.Group?) -> some View {
        let isSelected = group == value
        return Button { group = value } label: {
            Text(title).font(.subheadline.weight(.medium)).foregroundStyle(isSelected ? Theme.background : Theme.ink)
                .padding(.horizontal, 13).frame(minHeight: 36)
                .background { RoundedRectangle(cornerRadius: 3).fill(isSelected ? Theme.ink : Theme.surface) }
                .overlay { RoundedRectangle(cornerRadius: 3).stroke(isSelected ? .clear : Theme.muted.opacity(0.45)) }
                .padding(.vertical, 4).contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private func tile(_ wallpaper: Wallpaper, isSelected: Bool) -> some View {
        Button {
            saved = wallpaper.id
        } label: {
            VStack(alignment: .leading, spacing: 7) {
                Color.clear.frame(height: 136)
                    .overlay {
                        switch wallpaper.kind {
                        case .adaptive:
                            HStack(spacing: 0) {
                                Theme.background
                                Theme.tomatoFill
                                Theme.leafFill
                                Theme.skyFill
                            }
                        case .garden: GardenGrid(isNight: false)
                        case .gardenNight: GardenGrid(isNight: true)
                        default: AsyncImage(url: wallpaper.preview) { $0.resizable().scaledToFill() } placeholder: { Theme.fill }
                        }
                    }
                    .clipShape(.rect(cornerRadius: 3))
                    .modifier(TileFrame(isPro: wallpaper.isPro, isSelected: isSelected))
                Text(wallpaper.name).font(.footnote).foregroundStyle(Theme.ink).lineLimit(1)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(wallpaper.isPro ? "\(wallpaper.name), Pro" : wallpaper.name)
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }
}

private struct TileFrame: ViewModifier {
    let isPro: Bool
    let isSelected: Bool

    func body(content: Content) -> some View {
        content
            .overlay { RoundedRectangle(cornerRadius: 3).stroke(Theme.ink.opacity(0.14)) }
            .overlay(alignment: .topLeading) {
                if isPro {
                    Text(verbatim: "PRO")
                    .font(.system(size: 10, weight: .bold)).foregroundStyle(Color(hex: 0x303A32))
                    .padding(.horizontal, 5).padding(.vertical, 3)
                    .background(Color(hex: 0xFBFAF5), in: .rect(cornerRadius: 2)).padding(6)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                if isSelected {
                    Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(.white)
                        .frame(width: 24, height: 24).background(Theme.tomatoFill).padding(6)
                }
            }
            .overlay { if isSelected { RoundedRectangle(cornerRadius: 5).stroke(Theme.tomato, lineWidth: 3).padding(-4) } }
    }
}
