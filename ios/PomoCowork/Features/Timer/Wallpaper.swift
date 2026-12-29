import AVFoundation
import ImageIO
import SwiftUI

/// The website's background catalog (`lib/appearance.ts`), without the ones that belong to a window theme.
struct Wallpaper: Identifiable, Equatable {
    enum Kind { case adaptive, garden, gardenNight, image, video }
    enum Group: CaseIterable { case garden, nature, color, christmas, live }

    let id: String
    let name: String
    let group: Group
    var kind = Kind.image
    var isPro = false
    private var path = ""
    private var previewPath = ""

    var isPicture: Bool { kind == .image || kind == .video }
    var source: URL? { AppConfig.asset(path) }
    var preview: URL? { AppConfig.asset(previewPath) }

    static let storageKey = "wallpaper"

    /// The saved choice, or the garden that suits the system appearance.
    static func resolve(_ id: String, scheme: ColorScheme, hasPro: Bool) -> Wallpaper {
        if let saved = all.first(where: { $0.id == id }), hasPro || !saved.isPro { return saved }
        return scheme == .dark ? gardenNight : garden
    }

    /// Plain while idle, then the color of the running session.
    static let adaptive = Wallpaper(id: "adaptive", name: "Chameleon", group: .color, kind: .adaptive)
    static let garden = Wallpaper(id: "grid", name: "Pocket Garden", group: .garden, kind: .garden)
    static let gardenNight = Wallpaper(id: "grid-night", name: "Pocket Garden Night", group: .garden, kind: .gardenNight)

    static let all: [Wallpaper] = [
        adaptive, garden, gardenNight,
        hosted("prism-waves", "Prism waves", .color),
        hosted("montana-lake", "Misty lake", .nature, file: "default-misty-lake.webp", preview: "default-misty-lake.webp"),
        hosted("rainy-window", "Rainy window", .nature),
        hosted("misty-lake", "Morning mist", .nature),
        hosted("sunset-coast", "Peach coast", .nature),
        site("christmas-cabin", "Christmas Cabin", .christmas),
        site("christmas-market", "Vienna Christmas Market", .christmas),
        site("christmas-ornaments", "Golden Ornaments", .christmas),
        site("christmas-night", "Christmas Night", .christmas),
        site("christmas-gift-wrap", "Cranberry Polka Dot Wrap", .christmas),
        site("christmas-teddy-bears", "Christmas Teddy Bears", .christmas),
        site("christmas-city-crowd", "Christmas in the City", .christmas),
        site("christmas-bauble-fountain", "Red Ornament Fountain", .christmas),
        site("christmas-rockefeller-rink", "Rockefeller Center Ice Rink", .christmas),
        site("christmas-rockefeller-tree", "Rockefeller Christmas Tree", .christmas),
        site("christmas-macys", "Christmas at Macy’s", .christmas),
        site("christmas-columbus-circle", "Columbus Circle", .christmas),
        site("christmas-tree-lot", "Christmas Tree Lot", .christmas),
        site("moonrise", "Picton at dusk", .nature, isPro: true),
        hosted("emerald-hills", "Emerald hills", .nature, isPro: true),
        hosted("rose-twilight", "Rose twilight", .nature, isPro: true),
        hosted("forest-dawn", "Forest dawn", .nature, isPro: true),
        hosted("silent-shore", "Silent shore", .nature, isPro: true),
        hosted("painted-sunrise", "Painted sunrise", .nature, isPro: true),
        hosted("pastel-peaks", "Pastel peaks", .nature, isPro: true),
        hosted("hudson-valley", "Hudson valley", .nature, isPro: true),
        hosted("alpine-dawn", "Alpine dawn", .nature, "jpg", isPro: true),
        hosted("desert-dunes", "Desert dunes", .nature, "jpg", isPro: true),
        hosted("aurora-lake", "Aurora lake", .nature, "jpg", isPro: true),
        hosted("pixel-campfire", "Forest campfire", .nature, "png", isPro: true),
        hosted("pixel-autumn", "Autumn breeze", .nature, "png", isPro: true),
        hosted("magic-academy", "Magic academy", .color, isPro: true, file: "magic-academy-gothic.jpg", preview: "magic-academy-gothic-thumb.jpg"),
        site("default", "Moss green", .color, isPro: true, file: "default-moss-green"),
        site("tomato-print", "Tomato print", .color, "jpg", isPro: true),
        hosted("pearl-flow", "Pearl flow", .color, isPro: true),
        hosted("sage-mist", "Sage mist", .color, isPro: true),
        hosted("peach-glow", "Peach glow", .color, "jpg", isPro: true),
        hosted("mint-haze", "Mint haze", .color, "jpg", isPro: true),
        hosted("violet-dusk", "Violet dusk", .color, "jpg", isPro: true),
        video("forest-rain", "Forest rain"),
        video("forest-stream", "Woodland stream"),
        video("ocean-sunset", "Ocean sunset"),
    ]

    private static let host = "https://oahupsglz0lgjmbs.public.blob.vercel-storage.com/backgrounds"

    private static func hosted(_ id: String, _ name: String, _ group: Group, _ type: String = "webp", isPro: Bool = false,
                               file: String? = nil, preview: String? = nil) -> Wallpaper {
        Wallpaper(id: id, name: name, group: group, isPro: isPro, path: "\(host)/images/\(file ?? "\(id).\(type)")",
                  previewPath: "\(host)/images/\(preview ?? "\(id)-thumb.\(type)")")
    }

    private static func site(_ id: String, _ name: String, _ group: Group, _ type: String = "webp", isPro: Bool = false, file: String? = nil) -> Wallpaper {
        Wallpaper(id: id, name: name, group: group, isPro: isPro, path: "/backgrounds/images/\(file ?? id).\(type)",
                  previewPath: "/backgrounds/images/\(file ?? id)-thumb.\(type)")
    }

    private static func video(_ id: String, _ name: String) -> Wallpaper {
        Wallpaper(id: id, name: name, group: .live, kind: .video, isPro: true, path: "\(host)/videos/\(id).mp4", previewPath: "\(host)/posters/\(id).jpg")
    }
}

// MARK: Drawing

struct WallpaperView: View {
    let wallpaper: Wallpaper
    var isPlaying = false
    /// The running session, for the adaptive backdrop.
    var session: SessionType?

    var body: some View {
        switch wallpaper.kind {
        case .adaptive: (session?.fill ?? Theme.background).animation(.easeInOut(duration: 0.45), value: session)
        case .garden: GardenGrid(isNight: false)
        case .gardenNight: GardenGrid(isNight: true)
        case .image: WallpaperImage(url: wallpaper.source)
        case .video:
            WallpaperImage(url: wallpaper.preview) {
                if let url = wallpaper.source { LoopingVideo(url: url, isPlaying: isPlaying) }
            }
        }
    }
}

/// The website's default backdrop: a fine grid under soft sage and tomato light.
struct GardenGrid: View {
    let isNight: Bool

    var body: some View {
        // SwiftUI may draw this on its rendering thread.
        Canvas { @Sendable [isNight] context, size in
            let base = isNight ? Color(hex: 0x1C2320) : Color(hex: 0xF1EFE7)
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(base))
            var grid = Path()
            for x in stride(from: 0, through: size.width, by: 32) { grid.addRect(CGRect(x: x, y: 0, width: 1, height: size.height)) }
            for y in stride(from: 0, through: size.height, by: 32) { grid.addRect(CGRect(x: 0, y: y, width: size.width, height: 1)) }
            context.fill(grid, with: .color((isNight ? Color(hex: 0x566453) : Color(hex: 0xB0B5A6)).opacity(0.24)))
            Self.glow(&context, size, x: 0.94, y: 0.65, spread: 0.48, isNight ? Color(hex: 0xE39A87).opacity(0.12) : Color(hex: 0xB94E3E).opacity(0.12))
            Self.glow(&context, size, x: 0.08, y: 0.16, spread: 0.52, isNight ? Color(hex: 0xA7BC91).opacity(0.18) : Color(hex: 0x647B5B).opacity(0.18))
            Self.glow(&context, size, x: 0.5, y: 0.38, spread: 0.5, base.opacity(0.85))
        }
        .accessibilityHidden(true)
    }

    private nonisolated static func glow(_ context: inout GraphicsContext, _ size: CGSize, x: CGFloat, y: CGFloat, spread: CGFloat, _ color: Color) {
        let radius = size.height * spread
        context.drawLayer {
            // An ellipse as tall as the screen, like the CSS gradient.
            $0.translateBy(x: size.width * x, y: size.height * y)
            $0.scaleBy(x: max(0.6, size.width / size.height * 1.3), y: 1)
            $0.fill(Path(ellipseIn: CGRect(x: -radius, y: -radius, width: radius * 2, height: radius * 2)),
                    with: .radialGradient(Gradient(colors: [color, color.opacity(0)]), center: .zero, startRadius: 0, endRadius: radius))
        }
    }
}

private struct WallpaperImage<Overlay: View>: View {
    let url: URL?
    @ViewBuilder var overlay: Overlay
    @State private var loaded: WallpaperLoader.Result?

    init(url: URL?, @ViewBuilder overlay: () -> Overlay = { EmptyView() }) {
        self.url = url
        self.overlay = overlay()
    }

    var body: some View {
        Color(hex: 0x1C2320)
            .overlay {
                if let loaded { Image(decorative: loaded.image, scale: 1).resizable().scaledToFill().transition(.opacity) }
            }
            .overlay { overlay }
            .overlay {
                // Bright pictures need a deeper shade to keep white text readable.
                let shade = min(0.62, max(0.28, (loaded?.brightness ?? 0.4) * 0.8))
                LinearGradient(colors: [Color(hex: 0x0C1216).opacity(shade), Color(hex: 0x0C1216).opacity(shade * 0.8), Color(hex: 0x0C1216).opacity(min(0.75, shade + 0.15))],
                               startPoint: .top, endPoint: .bottom)
            }
            .clipped()
            .accessibilityHidden(true)
            .task(id: url) {
                loaded = nil
                guard let url else { return }
                while !Task.isCancelled {
                    if let result = await WallpaperLoader.load(url) {
                        withAnimation(.easeOut(duration: 0.35)) { loaded = result }
                        return
                    }
                    try? await Task.sleep(for: .seconds(15))
                }
            }
    }
}

/// Keeps originals in Caches, so a chosen wallpaper also opens without a connection.
enum WallpaperLoader {
    nonisolated struct Result: @unchecked Sendable {
        let image: CGImage
        /// 0 is black, 1 is white.
        let brightness: Double
    }

    @concurrent nonisolated static func load(_ url: URL) async -> Result? {
        let folder = URL.cachesDirectory.appending(path: "Wallpapers")
        let file = folder.appending(path: url.lastPathComponent)
        if let data = try? Data(contentsOf: file), let result = decode(data) { return result }
        guard let (data, response) = try? await URLSession.shared.data(from: url), (response as? HTTPURLResponse)?.statusCode == 200,
              let result = decode(data) else { return nil }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? data.write(to: file, options: .atomic)
        return result
    }

    private nonisolated static func decode(_ data: Data) -> Result? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true, kCGImageSourceThumbnailMaxPixelSize: 3200,
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return Result(image: image, brightness: brightness(of: source) ?? 0.5)
    }

    private nonisolated static func brightness(of source: CGImageSource) -> Double? {
        let side = 32
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: side]
        guard let small = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        var pixels = [UInt8](repeating: 0, count: side * side)
        let drawn = pixels.withUnsafeMutableBytes { bytes -> Bool in
            guard let context = CGContext(data: bytes.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side,
                                          space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            context.draw(small, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        return drawn ? pixels.reduce(0) { $0 + Double($1) } / Double(side * side) / 255 : nil
    }
}

private struct LoopingVideo: UIViewRepresentable {
    let url: URL
    let isPlaying: Bool

    func makeUIView(context: Context) -> PlayerView {
        let view = PlayerView()
        view.isUserInteractionEnabled = false
        let player = AVQueuePlayer()
        player.isMuted = true
        player.preventsDisplaySleepDuringVideoPlayback = false
        view.looper = AVPlayerLooper(player: player, templateItem: AVPlayerItem(url: url))
        view.playerLayer.player = player
        view.playerLayer.videoGravity = .resizeAspectFill
        return view
    }

    func updateUIView(_ view: PlayerView, context: Context) {
        if isPlaying { view.playerLayer.player?.play() } else { view.playerLayer.player?.pause() }
    }

    final class PlayerView: UIView {
        var looper: AVPlayerLooper?
        override static var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }
}
