import XCTest

final class OnboardingTests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "org.sd5913.bothpls")

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(zh-Hans)", "-AppleLocale", "zh_CN"]
    }

    override func tearDown() {
        if (testRun?.failureCount ?? 0) > 0 {
            let scenario = name.contains("testSkipPersists") ? "skip" : "complete"
            saveScreenshot("failure-\(scenario)")
        }
        super.tearDown()
    }

    func testSkipPersistsAfterRestart() {
        app.launch()
        let skip = button(["跳过", "Skip", "건너뛰기"])
        XCTAssertTrue(skip.waitForExistence(timeout: 16), "The guide should be present after a fresh install")
        saveScreenshot("01-first-run-guide")
        skip.tap()
        assertHome()
        app.terminate()
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 8))
        app.launch()
        assertHome()
        saveScreenshot("02-skip-after-restart")
        print("PR91_RESULT skip and separate process restart reached Home")
    }

    func testCompletionPersistsAfterRestart() {
        app.launch()
        let next = button(["下一步", "Next", "다음"])
        XCTAssertTrue(next.waitForExistence(timeout: 16), "The guide should be present after a fresh install")
        next.tap()
        XCTAssertTrue(heading(["朋友拿不定主意", "A friend can’t decide", "친구가 고민하고 있나요"]).waitForExistence(timeout: 8))
        saveScreenshot("03-second-step")
        next.tap()
        XCTAssertTrue(heading(["逛逛投票广场", "Explore the Square", "투표 광장을 둘러보고"]).waitForExistence(timeout: 8))
        let start = button(["开始使用", "Get started", "시작하기"])
        XCTAssertTrue(start.exists)
        saveScreenshot("04-final-step")
        start.tap()
        assertHome()
        app.terminate()
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 8))
        app.launch()
        assertHome()
        saveScreenshot("05-complete-after-restart")
        print("PR91_RESULT complete and separate process restart reached Home")
    }

    private func assertHome() {
        let homeTitle = heading(["把选择交给大家", "Let everyone weigh in", "친구들의 의견 듣기"])
        XCTAssertTrue(homeTitle.waitForExistence(timeout: 20), "The actual Home screen should be present")
        XCTAssertFalse(button(["跳过", "Skip", "건너뛰기"]).exists, "The guide should stay dismissed")
    }

    private func button(_ labels: [String]) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label IN %@", labels)).firstMatch
    }

    private func heading(_ prefixes: [String]) -> XCUIElement {
        app.staticTexts.matching(NSCompoundPredicate(orPredicateWithSubpredicates:
            prefixes.map { NSPredicate(format: "label BEGINSWITH %@", $0) })).firstMatch
    }

    private func saveScreenshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
