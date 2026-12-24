import SwiftUI

/// Text drawn from square cells, in the style of the website's pixel font.
/// Only the characters the main screen needs are drawn; `isSupported` tells whether a string can be shown.
struct PixelText: View {
    let text: String
    /// Side of one cell in points.
    let cell: CGFloat

    nonisolated static func isSupported(_ text: String) -> Bool { text.allSatisfy { glyphs[$0] != nil } }

    nonisolated static func columns(_ text: String) -> Int { max(0, text.reduce(0) { $0 + width($1) + 1 } - 1) }

    var body: some View {
        PixelShape(text: text)
            .frame(width: CGFloat(Self.columns(text)) * cell, height: CGFloat(hasDescender ? 8 : 7) * cell)
            .accessibilityElement()
            .accessibilityLabel(text)
    }

    private var hasDescender: Bool { text.contains("p") }

    private nonisolated static func width(_ character: Character) -> Int { character == ":" ? 4 : character == " " ? 3 : character == "." ? 2 : 7 }

    private nonisolated struct PixelShape: Shape {
        let text: String

        func path(in rect: CGRect) -> Path {
            let cell = rect.width / CGFloat(max(1, PixelText.columns(text)))
            var path = Path()
            var origin = 0
            for character in text {
                for (y, row) in (PixelText.glyphs[character] ?? []).enumerated() {
                    // One rectangle per run, so antialiasing leaves no seams between cells.
                    var start: Int?
                    for (x, mark) in (row + ".").enumerated() {
                        if mark == "#" { start = start ?? x } else if let first = start {
                            path.addRect(CGRect(x: rect.minX + CGFloat(origin + first) * cell, y: rect.minY + CGFloat(y) * cell,
                                                width: CGFloat(x - first) * cell, height: cell))
                            start = nil
                        }
                    }
                }
                origin += PixelText.width(character) + 1
            }
            return path
        }
    }

    fileprivate nonisolated static let glyphs: [Character: [String]] = [
        "0": ["..###..", ".#..##.", "##...##", "##...##", "##...##", ".##..#.", "..###.."],
        "1": ["..##...", ".###...", "..##...", "..##...", "..##...", "..##...", "######."],
        "2": [".#####.", "##...##", "....###", "..####.", ".####..", "###....", "#######"],
        "3": [".######", "....##.", "...##..", "..####.", ".....##", "##...##", ".#####."],
        "4": ["...###.", "..####.", ".##.##.", "##..##.", "#######", "....##.", "....##."],
        "5": ["######.", "##.....", "######.", ".....##", ".....##", "##...##", ".#####."],
        "6": ["..####.", ".##....", "##.....", "######.", "##...##", "##...##", ".#####."],
        "7": ["#######", "##...##", "....##.", "...##..", "..##...", "..##...", "..##..."],
        "8": [".#####.", "##...##", "##...##", ".#####.", "##...##", "##...##", ".#####."],
        "9": [".#####.", "##...##", "##...##", ".######", ".....##", "....##.", ".####.."],
        ":": ["....", ".##.", ".##.", "....", ".##.", ".##.", "...."],
        " ": [],
        ".": ["..", "..", "..", "..", "..", "##", "##"],
        "P": ["######.", "##...##", "##...##", "##...##", "######.", "##.....", "##....."],
        "R": ["######.", "##...##", "##...##", "##..###", "#####..", "##.###.", "##..###"],
        "S": [".#####.", "##...##", "##.....", ".#####.", ".....##", "##...##", ".#####."],
        "a": [".......", ".......", ".#####.", ".....##", ".######", "##...##", ".######"],
        "b": ["##.....", "##.....", "######.", "##...##", "##...##", "##...##", "######."],
        "c": [".......", ".......", ".######", "##.....", "##.....", "##.....", ".######"],
        "e": [".......", ".......", ".#####.", "##...##", "#######", "##.....", ".#####."],
        "f": ["...###.", "..##...", "######.", "..##...", "..##...", "..##...", "..##..."],
        "k": ["##.....", "##.....", "##..##.", "##.##..", "####...", "##.##..", "##..##."],
        "m": [".......", ".......", "######.", "##.#.##", "##.#.##", "##.#.##", "##.#.##"],
        "o": [".......", ".......", ".#####.", "##...##", "##...##", "##...##", ".#####."],
        "p": [".......", ".......", "######.", "##...##", "##...##", "######.", "##.....", "##....."],
        "r": [".......", ".......", "##.###.", "###..##", "##.....", "##.....", "##....."],
        "s": [".......", ".......", ".######", "##.....", ".#####.", ".....##", "######."],
        "t": ["..##...", "..##...", "######.", "..##...", "..##...", "..##...", "...###."],
        "u": [".......", ".......", "##...##", "##...##", "##...##", "##...##", ".######"],
    ]
}

/// A rectangle with one square cut from each corner.
nonisolated struct NotchedRectangle: Shape {
    var notch: CGFloat = 4

    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.addRect(CGRect(x: rect.minX + notch, y: rect.minY, width: rect.width - notch * 2, height: notch))
        path.addRect(CGRect(x: rect.minX, y: rect.minY + notch, width: rect.width, height: rect.height - notch * 2))
        path.addRect(CGRect(x: rect.minX + notch, y: rect.maxY - notch, width: rect.width - notch * 2, height: notch))
        return path
    }
}

/// The two leaves of a plant on a stem that fills the available height.
struct PlantStem: View {
    var stem = Color(light: 0x7D9160, dark: 0x879867)
    var leaf = Color(light: 0x93A66E, dark: 0xA9B77A)

    var body: some View {
        GeometryReader { proxy in
            let height = proxy.size.height
            Path { $0.addRect(CGRect(x: 13, y: 0, width: 4, height: height)) }.fill(stem)
            Path {
                $0.addRect(CGRect(x: 3, y: height - 20, width: 10, height: 4))
                $0.addRect(CGRect(x: 7, y: height - 16, width: 6, height: 4))
                if height > 22 {
                    $0.addRect(CGRect(x: 17, y: height - 12, width: 6, height: 4))
                    $0.addRect(CGRect(x: 17, y: height - 16, width: 10, height: 4))
                }
            }
            .fill(leaf)
        }
        .frame(width: 30)
        .accessibilityHidden(true)
    }
}
