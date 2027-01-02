import HealthKit
import SwiftUI

/// Tiene allineati Salute e RunAsOne. `sync()` si può chiamare quando si vuole: manda solo ciò che manca.
@MainActor
final class SyncEngine: ObservableObject {
    static let shared = SyncEngine()

    enum Step { case login, consent, home }

    @Published private(set) var step: Step
    @Published private(set) var sending: (done: Int, total: Int)?
    @Published private(set) var lastSync: Date?
    @Published private(set) var message: String?
    @Published private(set) var sentCount = 0

    private let api = API()
    private let health = Health()
    private let defaults = UserDefaults.standard
    private var observers: [HKObserverQuery] = []
    private var running: Task<Void, Never>?
    private var again = false

    /// L'orologio consegna percorso e battito anche ore dopo: le corse recenti si ricontrollano.
    private let recheck: TimeInterval = 48 * 3600

    /// UUID della corsa → quanti dati sono già stati mandati.
    private var sent: [String: Int] {
        didSet {
            defaults.set(sent, forKey: "sent")
            sentCount = sent.count
        }
    }

    private init() {
        sent = defaults.dictionary(forKey: "sent") as? [String: Int] ?? [:]
        lastSync = defaults.object(forKey: "lastSync") as? Date
        step = !defaults.bool(forKey: "signedIn") ? .login : defaults.bool(forKey: "healthAsked") ? .home : .consent
        sentCount = sent.count
        // Il Portachiavi sopravvive alla disinstallazione: dopo una reinstallazione si riparte puliti.
        if step == .login { Keychain.delete() }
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

    func login(email: String, password: String) async throws {
        try await api.login(email: email, password: password)
        defaults.set(true, forKey: "signedIn")
        message = nil
        step = defaults.bool(forKey: "healthAsked") ? .home : .consent
        start()
        if step == .home { await sync() }
    }

    func connectHealth() async {
        do {
            try await health.requestAccess()
        } catch {
            message = error.localizedDescription
            return
        }
        defaults.set(true, forKey: "healthAsked")
        message = nil
        step = .home
        start()
        await sync()
    }

    func logout() {
        running?.cancel()
        observers.forEach(health.store.stop)
        observers = []
        health.store.disableAllBackgroundDelivery { _, _ in }
        api.logout()
        sent = [:]
        lastSync = nil
        for key in ["signedIn", "lastSync"] { defaults.removeObject(forKey: key) }
        message = nil
        step = .login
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
            running = nil
            sending = nil
            UIApplication.shared.endBackgroundTask(background)
        }
        running = task
        await task.value
    }

    private func pass() async {
        do {
            try await api.renew()
            let recent = Date(timeIntervalSinceNow: -recheck)
            let pending = try await health.workouts().filter { sent[$0.uuid.uuidString] == nil || $0.endDate > recent }
            let new = pending.filter { sent[$0.uuid.uuidString] == nil }.count
            var done = 0, rejected: Error?
            for workout in pending {
                try Task.checkCancellation()
                let id = workout.uuid.uuidString, isNew = sent[id] == nil
                if isNew { sending = (done, new) }
                let payload = try await health.payload(for: workout)
                if isNew || payload.size > sent[id, default: 0] {
                    do {
                        try await api.upload(payload)
                        try Task.checkCancellation()
                        sent[id] = payload.size
                    } catch let error as APIError {
                        guard case .rejected = error else { throw error }
                        rejected = error  // una corsa illeggibile non deve bloccare le altre
                    }
                }
                if isNew { done += 1 }
            }
            lastSync = Date()
            defaults.set(lastSync, forKey: "lastSync")
            message = rejected?.localizedDescription
        } catch APIError.signedOut {
            guard step == .home else { return }
            // Si tengono le corse già inviate: al rientro si riprende da qui.
            defaults.removeObject(forKey: "signedIn")
            api.logout()
            message = APIError.signedOut.localizedDescription
            step = .login
        } catch is CancellationError {
        } catch let error as HKError where error.code == .errorDatabaseInaccessible {
            // iPhone bloccato: Salute si legge solo da sbloccato, si riprova al prossimo risveglio
        } catch let error as URLError {
            if error.code != .cancelled { message = "Connessione assente. Riprovo da solo più tardi." }
        } catch {
            message = error.localizedDescription
        }
    }
}
