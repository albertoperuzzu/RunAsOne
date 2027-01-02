import HealthKit
import SwiftUI

/// Tiene allineati Salute e RunAsOne. `sync()` si può chiamare quando si vuole: manda solo ciò che manca.
@MainActor
final class SyncEngine: ObservableObject {
    static let shared = SyncEngine()

    enum Step { case login, consent, home }

    @Published private(set) var step: Step
    /// Chi è entrato. Nil solo per un attimo dopo l'aggiornamento dalla prima versione.
    @Published private(set) var profile: API.Profile?
    /// Corse nuove da mandare in questo giro.
    @Published private(set) var sending: (done: Int, total: Int)?
    @Published private(set) var lastSync: Date?
    @Published private(set) var message: String?
    /// Quante corse di questo telefono sono su RunAsOne.
    @Published private(set) var sentCount = 0
    /// Già presenti da un'altra fonte, per esempio Garmin.
    @Published private(set) var skippedCount = 0
    /// Che il server non ha saputo leggere.
    @Published private(set) var rejectedCount = 0
    /// Cresce quando arriva almeno una corsa nuova: la squadra festeggia.
    @Published private(set) var arrivals = 0

    /// Le corse su RunAsOne, dalla più recente. Nil finché non si sa.
    @Published private(set) var runs: [Run]?
    @Published private(set) var routes: [Int: [[Double]]] = [:]

    let api = API()
    private let health = Health()
    private let cache = Cache()
    private let defaults = UserDefaults.standard
    private var observers: [HKObserverQuery] = []
    private var running: Task<Void, Never>?
    private var again = false
    private var asked: Set<Int> = []

    /// L'orologio consegna percorso e battito anche ore dopo: le corse recenti si ricontrollano.
    private let recheck: TimeInterval = 48 * 3600

    /// Cosa è già stato mandato, per UUID della corsa.
    private struct Sent: Codable {
        enum State: String, Codable { case saved, skipped, rejected }
        var size: Int
        var state: State
    }
    private var sent: [String: Sent] = [:] {
        didSet {
            sentCount = sent.values.filter { $0.state == .saved }.count
            skippedCount = sent.values.filter { $0.state == .skipped }.count
            rejectedCount = sent.values.filter { $0.state == .rejected }.count
        }
    }
    private func keepSent() {
        // Per account: chi entra con un altro profilo riparte da capo, chi rientra con il suo no
        if let id = profile?.userId { defaults.set(try? JSONEncoder().encode(sent), forKey: "sent.\(id)") }
    }
    private func loadSent() {
        sent = profile.flatMap { defaults.data(forKey: "sent.\($0.userId)") }
            .flatMap { try? JSONDecoder().decode([String: Sent].self, from: $0) } ?? [:]
        // Con una versione nuova si ritenta ciò che il server non aveva voluto
        let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String
        if defaults.string(forKey: "build") != build {
            sent = sent.filter { $0.value.state == .saved }
            defaults.set(build, forKey: "build")
            keepSent()
        }
    }

    private init() {
        step = .login
        restore()
    }

    /// Subito dopo un riavvio, prima del primo sblocco, iOS può avviare l'app senza farle leggere le
    /// preferenze: sembra che nessuno sia entrato. Per questo si rilegge a ogni apertura e non si
    /// tocca mai il Portachiavi da qui.
    private func restore() {
        guard step == .login, defaults.bool(forKey: "signedIn") else { return }
        profile = defaults.data(forKey: "profile").flatMap { try? JSONDecoder().decode(API.Profile.self, from: $0) }
        lastSync = defaults.object(forKey: "lastSync") as? Date
        runs = cache.read("corse.json", as: [Run].self).map(Self.newestFirst)
        routes = cache.read("percorsi.json") ?? [:]
        loadSent()
        step = defaults.bool(forKey: "healthAsked") ? .home : .consent
    }

    func start() {
        guard step == .home, observers.isEmpty else { return }
        for type in Health.observedTypes {
            let query = HKObserverQuery(sampleType: type, predicate: nil) { [weak self] _, done, error in
                guard error == nil else { return done() }
                Task { @MainActor in
                    await self?.sync()
                    done()  // va chiamata sempre, o iOS smette di svegliare l'app
                }
            }
            observers.append(query)
            health.store.execute(query)
            health.store.enableBackgroundDelivery(for: type, frequency: .immediate) { _, _ in }
        }
    }

    /// A ogni apertura.
    func opened() async {
        restore()
        start()
        await refresh()
    }

    /// Corse e squadre insieme.
    func refresh() async {
        async let club: Void = Club.shared.load()
        await sync()
        await club
    }

    /// Dopo una modifica al profilo o un collegamento fatto sul sito.
    func refreshProfile() async {
        if let who = try? await api.renew(force: true), who.userId == profile?.userId { remember(who) }
        await Club.shared.load()
    }

    /// Corse arrivate da un'altra fonte, per esempio Garmin.
    func reloadRuns() async { await reload() }

    // MARK: - Accesso

    func login(email: String, password: String) async throws {
        let who = try await api.login(email: email, password: password)
        if who.userId != profile?.userId {
            forget()
            Club.shared.clear()
        }
        remember(who)
        loadSent()
        defaults.set(true, forKey: "signedIn")
        message = nil
    }

    func register(name: String, email: String, password: String) async throws {
        try await api.register(name: name, email: email, password: password)
    }

    /// Separato dall'accesso: prima la squadra festeggia, poi si entra.
    func enter() async {
        step = defaults.bool(forKey: "healthAsked") ? .home : .consent
        start()
        await refresh()
    }

    func connectHealth() async {
        do {
            try await health.requestAccess()
        } catch {
            message = "Salute non risponde: \(error.localizedDescription)"
            return
        }
        defaults.set(true, forKey: "healthAsked")
        message = nil
        step = .home
        start()
        await refresh()
    }

    func logout() {
        stop()
        forget()
        profile = nil
        Club.shared.clear()
        defaults.removeObject(forKey: "profile")
        message = nil
    }

    /// Toglie dal telefono i dati di chi è uscito.
    private func forget() {
        cache.clear()
        runs = nil
        routes = [:]
        asked = []
        sent = [:]
        lastSync = nil
        defaults.removeObject(forKey: "lastSync")
    }

    private func stop() {
        running?.cancel()
        running = nil
        sending = nil
        UIApplication.shared.isIdleTimerDisabled = false
        observers.forEach(health.store.stop)
        observers = []
        health.store.disableAllBackgroundDelivery { _, _ in }
        api.logout()
        defaults.removeObject(forKey: "signedIn")
        step = .login
    }

    /// La sessione non vale più: si torna all'accesso, ma al rientro si riprende da qui.
    func expire() {
        guard step != .login else { return }
        stop()
        message = APIError.signedOut.localizedDescription
    }

    private func remember(_ who: API.Profile) {
        guard who != profile else { return }
        profile = who
        defaults.set(try? JSONEncoder().encode(who), forKey: "profile")
    }

    // MARK: - Invio

    /// Rimanda tutto: serve se le corse sono state cancellate dal sito.
    func resendAll() async {
        sent = [:]
        keepSent()
        await sync()
    }

    func sync() async {
        guard step == .home else { return }
        if let running {
            again = true  // qualcosa è cambiato mentre si inviava: si rifà un giro
            return await running.value
        }
        let task = Task {
            let background = UIApplication.shared.beginBackgroundTask { [weak self] in self?.running?.cancel() }
            repeat {
                again = false
                await pass()
            } while again && !Task.isCancelled
            // Se nel frattempo si è usciti, `running` è già di un altro giro: non va toccato
            if !Task.isCancelled {
                running = nil
                sending = nil
                UIApplication.shared.isIdleTimerDisabled = false
            }
            UIApplication.shared.endBackgroundTask(background)
        }
        running = task
        // Allo scadere del tempo in background iOS ferma chi ha chiamato: il giro si ferma con lui
        await withTaskCancellationHandler { await task.value } onCancel: { task.cancel() }
        if running == task {
            running = nil
            sending = nil
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }

    private func pass() async {
        var fresh = 0
        do {
            if let who = try await api.renew(force: profile == nil) {
                let first = profile == nil
                try Task.checkCancellation()
                remember(who)
                if first { loadSent() }
            }
            if runs == nil { await reload() }
            let recent = Date(timeIntervalSinceNow: -recheck)
            let pending = try await health.workouts().filter { sent[$0.uuid.uuidString] == nil || $0.endDate > recent }
            let new = pending.filter { sent[$0.uuid.uuidString] == nil }.count
            // A telefono bloccato Salute non si legge: con uno storico lungo lo schermo resta acceso
            UIApplication.shared.isIdleTimerDisabled = new > 2
            var done = 0, changed = false
            for workout in pending {
                try Task.checkCancellation()
                let id = workout.uuid.uuidString, before = sent[id]
                if before == nil { sending = (done, new) }
                let payload = try await health.payload(for: workout)
                if before == nil || payload.size > before!.size {
                    do {
                        let outcome = try await api.upload(payload)
                        try Task.checkCancellation()
                        sent[id] = Sent(size: payload.size, state: outcome == .skipped ? .skipped : .saved)
                        changed = changed || outcome != .skipped
                        if outcome == .imported { fresh += 1 }
                    } catch APIError.rejected {
                        try Task.checkCancellation()
                        // Una corsa illeggibile non blocca le altre e non si ritenta all'infinito
                        sent[id] = Sent(size: payload.size, state: .rejected)
                    }
                    keepSent()
                }
                if before == nil { done += 1 }
                // Durante lo storico l'elenco si riempie sotto gli occhi
                if fresh > 0, done % 10 == 0, done < new { await reload() }
            }
            lastSync = Date()
            defaults.set(lastSync, forKey: "lastSync")
            message = nil
            try Task.checkCancellation()
            if changed || sending == nil { await reload() }
            try Task.checkCancellation()
            if fresh > 0 { arrivals += 1 }
        } catch APIError.signedOut {
            if !Task.isCancelled { expire() }
        } catch is CancellationError {
        } catch let error as HKError where error.code == .errorDatabaseInaccessible {
            // iPhone bloccato: Salute si legge solo da sbloccato, si riprova al prossimo risveglio
        } catch let error as URLError {
            if error.code != .cancelled, !Task.isCancelled { message = "Connessione assente. Riprovo da solo più tardi." }
        } catch {
            if !Task.isCancelled { message = error.localizedDescription }
        }
    }

    // MARK: - Lettura

    private static func newestFirst(_ runs: [Run]) -> [Run] { runs.sorted { $0.date > $1.date } }

    private func reload() async {
        let who = profile
        do {
            let data = try await api.call("GET", "analysis/activities")
            let found = try Cache.decoder.decode([Run].self, from: data)
            guard who == profile, step == .home else { return }
            cache.write(data, "corse.json")
            runs = Self.newestFirst(found)
        } catch APIError.signedOut {
            if who == profile, !Task.isCancelled { expire() }
        } catch {
            if runs == nil, !Task.isCancelled { message = "Non riesco a leggere le corse da RunAsOne. Riprovo da solo più tardi." }
        }
    }

    /// Le miniature si chiedono a gruppi, solo per le corse che si vedono.
    func loadRoutes(near run: Run) async {
        guard let runs, routes[run.id] == nil, !asked.contains(run.id), let index = runs.firstIndex(of: run) else { return }
        let ids = runs[index...].prefix(12).map(\.id).filter { routes[$0] == nil && !asked.contains($0) }
        asked.formUnion(ids)
        let who = profile
        do {
            let data = try await api.call("GET", "analysis/routes?" + ids.map { "ids=\($0)" }.joined(separator: "&"))
            let found = try JSONDecoder().decode([Int: [[Double]]].self, from: data)
            guard who == profile else { return }
            routes.merge(found) { $1 }
            if let all = try? JSONEncoder().encode(routes) { cache.write(all, "percorsi.json") }
        } catch {
            asked.subtract(ids)
        }
    }

    /// Prima la copia sul telefono, poi quella aggiornata.
    func detail(_ id: Int, show: (RunDetail) -> Void) async throws {
        let name = "corsa-\(id).json", who = profile
        let saved = cache.read(name, as: RunDetail.self)
        if let saved { show(saved) }
        do {
            let data = try await api.call("GET", "analysis/activities/\(id)")
            let fresh = try Cache.decoder.decode(RunDetail.self, from: data)
            guard who == profile else { return }
            cache.write(data, name)
            show(fresh)
        } catch APIError.signedOut {
            expire()
        } catch {
            if saved == nil { throw error }
        }
    }
}
