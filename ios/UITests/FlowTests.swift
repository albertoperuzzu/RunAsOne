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

    /// Su iOS 26 la barra in basso si riduce scorrendo in basso: prima di cambiare scheda la si riapre.
    private func tab(_ label: String, line: UInt = #line) {
        let wish = app.tabBars.buttons[label]
        if !wish.exists || !wish.isHittable {
            // Con la barra ridotta resta il solo pulsante della scheda attiva: toccalo per riaprirla.
            let buttons = app.tabBars.firstMatch.buttons.allElementsBoundByIndex
            if buttons.count == 1 {
                buttons[0].tap()
            } else if let compact = buttons.first(where: { $0.isSelected }) {
                compact.tap()
            }
        }
        tap(label, line: line)
    }

    /// La voce esiste anche se il capitolo è ancora fuori schermo. Controlla il titolo dopo il salto.
    private func jump(_ chapter: String, shot name: String, line: UInt = #line) {
        tap(chapter, line: line)
        shot(name, after: 2)
        // Il titolo del capitolo ha un identificatore stabile: "Cuore", per esempio, compare anche nelle tabelle.
        let title = app.staticTexts["chapter-\(chapter.lowercased())"]
        XCTAssertTrue(title.waitForExistence(timeout: 5) && title.isHittable, "Titolo non visibile: \(chapter)", line: line)
    }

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
        declineSaving(wait: 8)  // può comparire proprio sopra Salute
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
        tab("Calendario")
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
        tab("Squadre")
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
        tab("Corse")
        shot("17-corse", after: 3)
        tap("Analisi")
        shot("17a-analisi", after: 3)
        app.swipeUp()
        for (i, chapter) in ["Allenamento", "Ritmo", "Legami", "Record", "Archivio"].enumerated() {
            jump(chapter, shot: "17\(["b", "c", "d", "e", "f"][i])-analisi-\(chapter.lowercased())")
        }
        back()
        app.swipeUp()
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'km, '")).element(boundBy: 2).tap()
        shot("18-corsa", after: 5)
        app.swipeUp()
        shot("19-corsa-grafico", after: 2)
        app.swipeUp()
        shot("20-corsa-sotto")
        jump("Cuore", shot: "20a-corsa-cuore")
        app.swipeUp()
        shot("20b-corsa-potenza")
        jump("Legami", shot: "20c-corsa-legami")
        tap("Condividi la corsa")
        shot("21-menu")
        tap("Salva tra i percorsi")
        tap("Salva")
        XCTAssertTrue(app.navigationBars["Salva tra i percorsi"].waitForNonExistence(timeout: 20))
        tab("Percorsi")
        shot("22-percorsi", after: 4)
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'salita'")).firstMatch.tap()
        shot("23-percorso", after: 5)
        tap("Fine")

        // Uscita di un'altra persona, con percorso
        tab("Home")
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
        declineSaving(wait: 10)
        shot("29-home-vuota", after: 3)
        tab("Squadre")
        shot("30-squadre-vuote", after: 2)

        // Squadra con la foto presa dal rullino
        tap("Crea squadra")
        write("Nome, per esempio Runners Navigli", "Quelli del parco")
        tap("Foto della squadra")
        // Sopra le foto iOS mette un avviso con la sua icona: non è una foto.
        let photo = app.scrollViews.images.matching(NSPredicate(format: "identifier != 'PickerOnboardingHeaderViewIcon'")).firstMatch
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

    /// iOS propone di salvare la password quando vuole lui, anche sopra altre schermate.
    private func declineSaving(wait: Double = 0) {
        let limit = Date(timeIntervalSinceNow: wait)
        repeat {
            for host in [app, XCUIApplication(bundleIdentifier: "com.apple.springboard")] {
                let no = host.buttons.matching(NSPredicate(format: "label IN {'Non ora', 'Not Now'}")).firstMatch
                if no.exists { return no.tap() }
            }
            if wait > 0 { Thread.sleep(forTimeInterval: 0.5) }
        } while Date() < limit
    }

    /// Fino a iOS 26 basta "Attiva tutte" e "Consenti". Da iOS 27: tutti gli argomenti, "Continua" in fondo
    /// alla lista, poi quanti dati passati condividere e "Consenti".
    private func allowHealth() {
        let consent = app.staticTexts["Collega l'Apple Watch"]
        let any = app.descendants(matching: .any)
        let all = any.matching(NSPredicate(format: "label IN {'Turn On All', 'Attiva tutte', 'Attiva tutto'}")).firstMatch
        let topics = any.matching(identifier: "UIA.Health.AuthSheet.AllCategoryButton").firstMatch
        let past = any.matching(NSPredicate(format: "label == 'Tutti i dati registrati e futuri'")).firstMatch
        let list = any.matching(NSPredicate(format: "identifier BEGINSWITH 'UIA.Health.'")).firstMatch
        // Il "Continua" dell'app sta sotto, spento: conta solo quello di Salute.
        let go = app.buttons.matching(NSPredicate(format: "enabled == true AND label IN {'Allow', 'Consenti', 'Done', 'Next', 'Fine', 'Avanti', 'Continua'}"))
        var selected = false, picked = false, allowed = false
        for _ in 0..<70 {  // su un simulatore appena azzerato Salute parte con calma
            declineSaving()
            if allowed, !consent.exists { return }
            if !selected {
                if all.exists, all.isHittable {
                    all.tap()
                } else if topics.exists, topics.isHittable {
                    topics.tap()
                } else if topics.exists || all.exists {
                    // Su un simulatore nuovo la lista può comparire prima del comando in alto.
                    // Se scorriamo subito fino in fondo, "Attiva tutte" resta fuori schermo.
                    app.swipeDown()
                    sleep(1)
                    continue
                } else {
                    // La sheet di Salute può arrivare dopo un tocco perso mentre il sistema
                    // sta chiudendo l'avviso della password: riprova il "Continua" dell'app.
                    if consent.exists, !list.exists, let start = app.buttons.matching(NSPredicate(format: "enabled == true AND label IN {'Continua', 'Continue'}")).allElementsBoundByIndex.first(where: { $0.isHittable }) {
                        start.tap()
                    }
                    sleep(1)
                    continue
                }
                selected = true
            }
            if !picked, past.exists, past.isHittable { past.tap(); picked = true }
            if let ok = go.allElementsBoundByIndex.first(where: { $0.isHittable }) {
                ok.tap()
                allowed = true
            } else if list.exists {
                app.swipeUp()
            }
            sleep(1)
        }
        shot("salute-non-trovata")
        XCTFail("Consenso a Salute non riuscito\n" + app.debugDescription)
    }
}
