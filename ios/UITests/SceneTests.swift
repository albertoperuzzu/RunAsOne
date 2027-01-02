import XCTest

/// Le scene dei cinque sport, da guardare nelle schermate. Non serve il server.
final class SceneTests: XCTestCase {
    func testScenes() {
        for name in ["run", "trail", "ride", "mtb", "hike", "cambia"] {
            let app = XCUIApplication()
            app.launchEnvironment = ["RUNASONE_SCENE": name]
            app.launch()
            XCTAssert(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Scena'")).firstMatch.waitForExistence(timeout: 30))
            for shot in 1...(name == "mtb" || name == "cambia" ? 4 : 2) {
                Thread.sleep(forTimeInterval: 1.3)
                let picture = XCTAttachment(screenshot: app.screenshot())
                picture.name = "scena-\(name)-\(shot)"
                picture.lifetime = .keepAlways
                add(picture)
            }
            XCTAssertEqual(app.state, .runningForeground)
        }
    }
}
