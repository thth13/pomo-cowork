import AuthenticationServices
import XCTest
@testable import PomoCowork

nonisolated final class CoreTests: XCTestCase {
    @MainActor private func session(_ type: SessionType = .work, status: String = "ACTIVE", remaining: Int? = nil, started: Date) -> TimerSession {
        TimerSession(id: "1", task: "", type: type, status: status, duration: 25, startedAt: started, remainingSeconds: remaining, updatedAt: "")
    }

    @MainActor func testWallpaperFallsBackWithoutPro() {
        XCTAssertEqual(Wallpaper.resolve("moonrise", scheme: .light, hasPro: true).id, "moonrise")
        XCTAssertEqual(Wallpaper.resolve("moonrise", scheme: .light, hasPro: false), .garden)
        XCTAssertEqual(Wallpaper.resolve("", scheme: .dark, hasPro: false), .gardenNight)
        XCTAssertEqual(Wallpaper.resolve("adaptive", scheme: .dark, hasPro: false), .adaptive)
        XCTAssertEqual(Set(Wallpaper.all.map(\.id)).count, Wallpaper.all.count)
        XCTAssertTrue(Wallpaper.all.allSatisfy { !$0.isPicture || ($0.source != nil && $0.preview != nil) })
    }

    @MainActor func testMembersGetNoProFeatures() {
        let member = User(id: "1", username: "Ann", isPro: true)
        XCTAssertTrue(member.hasPro)
        XCTAssertFalse(member.usesPro)
    }

    @MainActor func testPixelTextCoversTheMainScreen() {
        for text in ["pomo", "Start focus", "Start break", "Pause", "Resume", "0123456789:"] { XCTAssertTrue(PixelText.isSupported(text), text) }
        XCTAssertEqual(PixelText.columns("25:00"), 36)
    }

    @MainActor func testRunningSessionCountsDownAndStopsAtZero() {
        let start = Date(timeIntervalSince1970: 1_000_000)
        XCTAssertEqual(session(started: start).remaining(at: start + 60), 1440)
        XCTAssertEqual(session(started: start).elapsed(at: start + 60), 60)
        XCTAssertEqual(session(started: start).remaining(at: start + 9999), 0)
        // A server clock slightly behind must not add time.
        XCTAssertEqual(session(started: start).remaining(at: start - 5), 1500)
    }

    @MainActor func testPausedSessionKeepsItsRemainingTime() {
        let start = Date(timeIntervalSince1970: 1_000_000)
        XCTAssertEqual(session(status: "PAUSED", remaining: 700, started: start).remaining(at: start + 9999), 700)
    }

    @MainActor func testStoppedOfflineSessionReportsTheTimeWorked() {
        let start = Date(timeIntervalSince1970: 1_000_000)
        var paused = session(status: "PAUSED", remaining: 900, started: start)
        paused.originalStartedAt = start - 60
        let entry = OfflineEntry(ending: paused, at: start + 5000, completed: false)
        XCTAssertEqual(entry.report["status"] as? String, "CANCELLED")
        XCTAssertEqual(entry.report["remainingSeconds"] as? Int, 900)
        XCTAssertEqual(entry.report["originalStartedAt"] as? String, "1970-01-12T13:45:40.000Z")
        XCTAssertEqual(entry.report["endedAt"] as? String, "1970-01-12T15:10:00.000Z")
    }

    @MainActor func testCompletedOfflineSessionEndsWhenItsTimeIsUp() {
        let start = Date(timeIntervalSince1970: 1_000_000)
        let entry = OfflineEntry(ending: session(started: start), at: start + 9999, completed: true)
        XCTAssertEqual(entry.endedAt, start + 1500)
        XCTAssertEqual(entry.report["remainingSeconds"] as? Int, 0)
        XCTAssertEqual(session(started: start).report(at: start + 100)["remainingSeconds"] as? Int, 1400)
    }

    @MainActor func testChartPagesReachBackAsFarAsTheHistory() {
        // 2026-12-14 is a Monday, so that week is complete; the one of the 16th is not.
        XCTAssertEqual(StatsPeriod.offsets(scope: .week, today: "2026-12-24", minutes: ["2026-12-14": 0]), -1...0)
        XCTAssertEqual(StatsPeriod.offsets(scope: .week, today: "2026-12-24", minutes: ["2026-12-16": 5]), 0...0)
        XCTAssertEqual(StatsPeriod.offsets(scope: .month, today: "2026-12-24", minutes: ["2026-09-20": 5]), -2...0)
        XCTAssertEqual(StatsPeriod.offsets(scope: .week, today: "2026-12-24", minutes: [:]), 0...0)
    }

    @MainActor func testLongBreakFollowsFullCycle() {
        XCTAssertEqual((1...8).map { TimerStore.breakAfter(completed: $0, longBreakAfter: 4) },
                       [.shortBreak, .shortBreak, .shortBreak, .longBreak, .shortBreak, .shortBreak, .shortBreak, .longBreak])
    }

    @MainActor func testWeekRunsFromMondayAndComparesTheSameDays() {
        // 2026-12-24 is a Thursday.
        let minutes = ["2026-12-21": 50, "2026-12-24": 25, "2026-12-14": 25, "2026-12-17": 25, "2026-12-19": 500, "2026-12-01": 0]
        let week = StatsPeriod(scope: .week, today: "2026-12-24", minutes: minutes)
        XCTAssertEqual(week.start, "2026-12-21")
        XCTAssertEqual(week.end, "2026-12-27")
        XCTAssertEqual(week.bars.map(\.minutes), [50, 0, 0, 25, 0, 0, 0])
        XCTAssertEqual(week.bars.filter(\.isFuture).count, 3)
        XCTAssertEqual(week.total, 75)
        XCTAssertEqual(week.dailyAverage, 19)
        XCTAssertEqual(week.bestDay?.date, "2026-12-21")
        XCTAssertEqual(week.change, 50)
        let previous = StatsPeriod(scope: .week, offset: -1, today: "2026-12-24", minutes: minutes)
        XCTAssertEqual(previous.total, 550)
        XCTAssertNil(previous.change)
    }

    @MainActor func testUnknownHistoryIsNotComparedAsZero() {
        let partial = ["2026-12-16": 10, "2026-12-22": 20]
        let week = StatsPeriod(scope: .week, today: "2026-12-24", minutes: partial)
        XCTAssertFalse(week.hasPrevious)
        XCTAssertNil(week.change)
        XCTAssertTrue(StatsPeriod(scope: .week, today: "2026-12-24", minutes: partial.merging(["2026-12-14": 0]) { $1 }).hasPrevious)
    }

    @MainActor func testMonthAndYearCoverTheCalendar() {
        let minutes = ["2026-12-31": 10, "2026-03-31": 40, "2026-02-28": 20]
        let february = StatsPeriod(scope: .month, offset: -1, today: "2026-03-31", minutes: minutes)
        XCTAssertEqual([february.start, february.end], ["2026-02-01", "2026-02-28"])
        XCTAssertEqual(february.total, 20)
        let year = StatsPeriod(scope: .year, today: "2026-12-24", minutes: minutes)
        XCTAssertEqual(year.bars.count, 12)
        XCTAssertEqual(year.bars[2].minutes, 40)
        // A date after today is never counted.
        XCTAssertEqual(year.bars[11].minutes, 0)
        XCTAssertEqual(year.total, 60)
    }

    @MainActor func testHeatmapEndsToday() {
        let map = StatsPeriod.heatmap(weeks: 2, today: "2026-12-24", minutes: ["2026-12-24": 5])
        XCTAssertEqual(map[0][0]?.date, "2026-12-14")
        XCTAssertEqual(map[1][3], FocusDay(date: "2026-12-24", minutes: 5))
        XCTAssertNil(map[1][4])
    }

    @MainActor func testRankProgress() {
        XCTAssertEqual(Rank.progress(0).next?.minimum, 1_000)
        XCTAssertEqual(Rank.progress(2_000).fraction, 0.5)
        XCTAssertNil(Rank.progress(200_000).next)
    }

    @MainActor func testDurations() {
        XCTAssertEqual([0, 45, 60, 125].map(\.asDuration), ["0m", "45m", "1h", "2h 5m"])
        XCTAssertEqual(TimeInterval(1500).asClock(), "25:00")
        XCTAssertEqual(TimeInterval(3723).asClock(hours: true), "1:02:03")
    }
}

nonisolated final class GoogleSignInTests: XCTestCase {
    @MainActor func testChallengeMatchesTheStandard() {
        // RFC 7636, appendix B.
        XCTAssertEqual(GoogleSignIn.challenge(for: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    @MainActor func testCallback() throws {
        XCTAssertEqual(try GoogleSignIn.code(from: URL(string: "pomo://google?state=a&code=4%2F0b")!, state: "a"), "4/0b")
        XCTAssertNil(try GoogleSignIn.code(from: URL(string: "pomo://google?state=a&error=access_denied")!, state: "a"))
        XCTAssertThrowsError(try GoogleSignIn.code(from: URL(string: "pomo://google?state=b&code=1")!, state: "a"))
        XCTAssertThrowsError(try GoogleSignIn.code(from: URL(string: "pomo://google?state=a&error=server_error")!, state: "a"))
    }
}

nonisolated final class AppleSignInTests: XCTestCase {
    @MainActor func testOnlyClosingTheSheetIsSilent() throws {
        XCTAssertNil(try AppleSignIn.grant(from: .failure(ASAuthorizationError(.canceled))))
        XCTAssertThrowsError(try AppleSignIn.grant(from: .failure(ASAuthorizationError(.failed))))
        XCTAssertThrowsError(try AppleSignIn.grant(from: .failure(URLError(.badServerResponse))))
    }
}

nonisolated final class SocketPacketTests: XCTestCase {
    @MainActor func testParsesServerPackets() {
        guard case .open(let window) = SocketPacket(#"0{"sid":"a","pingInterval":25000,"pingTimeout":20000}"#) else { return XCTFail() }
        XCTAssertEqual(window, 45)
        guard case .ping = SocketPacket("2") else { return XCTFail() }
        guard case .connected = SocketPacket(#"40{"sid":"b"}"#) else { return XCTFail() }
        guard case .event("chat-remove", let payload) = SocketPacket(#"42["chat-remove","m1"]"#) else { return XCTFail() }
        XCTAssertEqual(payload as? String, "m1")
        guard case .ack(12, _) = SocketPacket(#"4312[{"ok":true}]"#) else { return XCTFail() }
        for broken in ["", "4", "42", "42{", "43[]", "9x"] {
            guard case .other = SocketPacket(broken) else { return XCTFail(broken) }
        }
    }

    @MainActor func testEncodesEvents() {
        XCTAssertEqual(SocketPacket.encode(event: "a", payload: nil, ack: nil), #"42["a"]"#)
        XCTAssertEqual(SocketPacket.encode(event: "a", payload: "b", ack: 7), #"427["a","b"]"#)
    }
}
