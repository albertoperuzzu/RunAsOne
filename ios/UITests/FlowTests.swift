import XCTest

/// Giro completo sul simulatore contro un server locale, come farebbe una persona.
/// Lo lancia ci/prova.sh, che prima prepara una squadra e poi controlla cosa è arrivato al server.
final class FlowTests: XCTestCase {
    private let app = XCUIApplication()

    private func shot(_ name: String, after seconds: Double = 1.2) {
        Thread.sleep(forTimeInterval: seconds)
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    private func find(_ label: String, _ query: XCUIElementQuery? = nil, line: UInt = #line) -> XCUIElement {
        let found = (query ?? app.buttons).matching(NSPredicate(format: "label == %@ OR label BEGINSWITH %@", label, label + ",")).firstMatch
        if !found.waitForExistence(timeout: 25) {
            shot("manca \(label)")
            XCTFail("Non trovo \(label)\n" + app.debugDescription, line: line)
        }
        return found
    }
    private func tap(_ label: String, line: UInt = #line) { find(label, line: line).tap() }
    private func see(_ text: String, line: UInt = #line) { _ = find(text, app.staticTexts, line: line) }

    private func write(_ field: String, _ text: String, clear: Bool = false, line: UInt = #line) {
        let box = app.descendants(matching: .any).matching(NSPredicate(format: "placeholderValue == %@ OR (label == %@ AND elementType IN {49, 50, 52})", field, field)).firstMatch
        if !box.waitForExistence(timeout: 15) { XCTFail("Non trovo il campo \(field)\n" + app.debugDescription, line: line) }
        box.tap()
        if clear { box.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 30)) }
        box.typeText(text)
    }
    private func back() { app.navigationBars.buttons.element(boundBy: 0).tap() }

    func testEverything() {
        continueAfterFailure = false
        app.launchEnvironment = ["RUNASONE_API": "http://localhost:8000", "RUNASONE_SEED": "1"]
        app.launchArguments = ["-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()

        // Accesso
        _ = find("Accedi")
        shot("01-ingresso", after: 3)
        tap("Accedi")
        write("Email", "prova@example.com")
        write("Password", "sbagliata\n")
        see("Email o password sbagliate.")
        shot("02-accesso")
        write("Password", "prova-1234\n", clear: true)
        tap("Continua", line: #line)
        allowHealth()

        // Home
        _ = find("Ci sto")
        shot("03-home", after: 6)
        app.swipeUp()
        shot("04-invito")
        tap("Ci sto")
        _ = find("Domani", nil)
        app.swipeDown(velocity: .fast)
        shot("05-home-uscita", after: 2)
        app.swipeUp()
        app.swipeUp()
        shot("06-home-sotto")

        // Calendario
        tap("Calendario")
        shot("07-calendario", after: 2)
        tap("Aggiungi al calendario")
        shot("08-nuova-uscita")
        tap("Gara")
        write("Nome, per esempio Maratona di Milano", "Maratona")
        shot("09-gara")
        tap("Aggiungi")
        see("Gara")
        app.swipeUp()
        shot("10-calendario-sotto")

        // Squadra
        tap("Squadre")
        shot("11-squadre", after: 2)
        tap("Navigli Runners")
        see("Che mattinata")
        shot("12-bacheca", after: 2)
        tap("Scrivi alla squadra")
        write("Titolo, per esempio Che mattinata", "Ci vediamo")
        write("Messaggio", "Domenica al parco")
        tap("Pubblica")
        see("Ci vediamo")
        tap("Uscite")
        shot("13-uscite")
        tap("Nuova uscita")
        write("Nome, per esempio Lungo del sabato", "Giro")
        write("Ritrovo, per esempio Darsena, Milano", "Parco Sempione")
        write("Ritmo, pause, cosa portare", "Piano piano")
        shot("14-uscita-modulo")
        tap("Crea")
        let mine = find("Giro", app.descendants(matching: .any))
        mine.tap()
        tap("Modifica")
        write("Nome, per esempio Lungo del sabato", " lungo")
        tap("Salva")
        see("Giro lungo")
        shot("15-uscita-mia", after: 2)
        back()
        tap("Persone")
        shot("16-persone")

        // Corse e percorsi
        tap("Corse")
        shot("17-corse", after: 3)
        app.swipeUp()
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'km, '")).element(boundBy: 2).tap()
        shot("18-corsa", after: 5)
        app.swipeUp()
        shot("19-corsa-grafico", after: 2)
        app.swipeUp()
        shot("20-corsa-sotto")
        tap("Condividi la corsa")
        shot("21-menu")
        tap("Salva tra i percorsi")
        tap("Salva")
        XCTAssertTrue(app.navigationBars["Salva tra i percorsi"].waitForNonExistence(timeout: 20))
        tap("Percorsi")
        shot("22-percorsi", after: 4)
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'salita'")).firstMatch.tap()
        shot("23-percorso", after: 5)
        tap("Fine")

        // Uscita di un'altra persona, con percorso
        tap("Home")
        tap("Domani")
        see("La squadra")
        shot("24-uscita", after: 4)
        app.swipeUp()
        shot("25-uscita-sotto", after: 2)
        back()

        // Notifiche
        tap("Notifiche")
        shot("26-notifiche", after: 2)
        back()

        // Profilo
        tap("Il tuo profilo")
        let count = app.staticTexts["sentCount"]
        XCTAssertTrue(count.waitForExistence(timeout: 20))
        XCTAssertTrue(count.label.hasSuffix("1"), count.label)
        shot("27-profilo")
        tap("Nome")
        write("Nome", " Due")
        tap("Salva")
        see("Prova Due")
        tap("Fine")

        // Riapertura: niente nuovo accesso né nuovo consenso
        app.terminate()
        app.launch()
        tap("Il tuo profilo")
        app.swipeUp()
        app.swipeUp()
        tap("Esci")
        tap("Esci dall'account")

        // Un account nuovo, creato nell'app
        tap("Crea un account")
        write("Nome", "Nuova")
        write("Email", "nuova@example.com")
        write("Password", "nuova-1234")
        shot("28-registrazione")
        tap("Crea l'account")
        _ = find("Crea la tua squadra")
        shot("29-home-vuota", after: 3)
        tap("Squadre")
        shot("30-squadre-vuote", after: 2)

        // Squadra con la foto presa dal rullino
        tap("Crea squadra")
        write("Nome, per esempio Runners Navigli", "Quelli del parco")
        tap("Foto della squadra")
        let photo = app.scrollViews.images.firstMatch
        XCTAssertTrue(photo.waitForExistence(timeout: 30), app.debugDescription)
        shot("31-rullino", after: 2)
        photo.tap()
        let create = find("Crea")
        expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: create)
        waitForExpectations(timeout: 20)
        create.tap()
        _ = find("Scrivi alla squadra")
        shot("32-squadra-nuova", after: 2)
    }

    private func allowHealth() {
        let sheet = XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService")
        for _ in 0..<30 {
            for host in [app, sheet] {
                let all = host.descendants(matching: .any).matching(NSPredicate(format: "label IN {'Turn On All', 'Attiva tutte', 'Attiva tutto'}")).firstMatch
                guard all.exists else { continue }
                all.tap()
                // Scrittura e lettura possono stare su due schermate.
                for _ in 0..<3 {
                    let ok = host.buttons.matching(NSPredicate(format: "label IN {'Allow', 'Consenti', 'Done', 'Next', 'Fine', 'Avanti'}")).firstMatch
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
