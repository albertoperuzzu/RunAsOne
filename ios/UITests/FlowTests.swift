import XCTest

/// Giro completo sul simulatore contro un server locale: accesso, consenso, invio di una corsa finta.
/// Lo lancia ci/prova.sh, che poi controlla cosa è arrivato al server.
final class FlowTests: XCTestCase {
    private func shot(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    func testLoginConsentAndUpload() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchEnvironment = ["RUNASONE_API": "http://localhost:8000", "RUNASONE_SEED": "1"]
        app.launch()

        let email = app.textFields["Email"]
        XCTAssertTrue(email.waitForExistence(timeout: 20))
        shot("1-accesso")
        email.tap()
        email.typeText("prova@example.com")
        app.secureTextFields["Password"].tap()
        app.secureTextFields["Password"].typeText("sbagliata\n")
        XCTAssertTrue(app.staticTexts["Email o password sbagliate."].waitForExistence(timeout: 20))

        app.secureTextFields["Password"].tap()
        app.secureTextFields["Password"].typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 12) + "prova-1234\n")
        let go = app.buttons["Continua"]
        XCTAssertTrue(go.waitForExistence(timeout: 20))
        shot("2-consenso")
        go.tap()
        allowHealth(app)

        let count = app.staticTexts["sentCount"]
        let arrived = count.waitForExistence(timeout: 60)
        shot("3-fatto")
        XCTAssertTrue(arrived)
        XCTAssertEqual(count.label, "1")

        // Riapertura: niente nuovo accesso né nuovo consenso.
        app.terminate()
        app.launch()
        XCTAssertTrue(count.waitForExistence(timeout: 20))
        XCTAssertFalse(app.textFields["Email"].exists)

        app.buttons["Esci"].firstMatch.tap()
        let confirm = app.buttons.matching(identifier: "Esci").allElementsBoundByIndex.last(where: \.isHittable)
        shot("4-uscita")
        confirm?.tap()
        XCTAssertTrue(email.waitForExistence(timeout: 10))
    }

    private func allowHealth(_ app: XCUIApplication) {
        let sheet = XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService")
        for _ in 0..<30 {
            for host in [app, sheet] {
                let all = host.descendants(matching: .any).matching(NSPredicate(format: "label IN {'Turn On All', 'Attiva tutte'}")).firstMatch
                guard all.exists else { continue }
                all.tap()
                shot("2b-salute")
                // Scrittura e lettura possono stare su due schermate.
                for _ in 0..<3 {
                    let ok = host.buttons.matching(NSPredicate(format: "label IN {'Allow', 'Consenti', 'Done', 'Next'}")).firstMatch
                    guard ok.waitForExistence(timeout: 3) else { break }
                    ok.tap()
                    if all.waitForExistence(timeout: 2) { all.tap() }
                }
                return
            }
            sleep(1)
        }
        shot("salute-non-trovata")
        XCTFail("Schermata di Salute non trovata\n" + app.debugDescription + "\n" + sheet.debugDescription)
    }
}
