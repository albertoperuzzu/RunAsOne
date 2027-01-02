import Observation
import SwiftUI
import UserNotifications

// Gli stessi dati del sito (frontend/src/lib/types.ts).

struct Me: Codable, Equatable { let id: Int; let name, email: String; let profileImgUrl: String?; let pathsCount, teamsCount: Int }

struct TeamSummary: Codable, Identifiable, Hashable {
    struct Mate: Codable, Hashable { let id: Int }
    let id: Int
    let name: String
    let imageUrl: String?
    let isAdmin: Bool
    let members: [Mate]
}

struct Member: Codable, Identifiable, Hashable { let id: Int; let name: String; let profileImgUrl: String?; let role: String }
struct Team: Codable, Identifiable { let id: Int; let name: String; let imageUrl: String?; let isAdmin: Bool; let members: [Member] }

struct Photo: Codable, Identifiable, Hashable { let id: Int; let photoUrl: String }

/// Uscita. Dal calendario arrivano anche squadra e nome, dalla squadra arrivano creatore, percorso e foto.
struct Event: Codable, Identifiable, Hashable {
    let id: Int
    let name, date, hour, description, startPlace: String
    let endPlace, eventType, eventImgUrl, teamName: String?
    let distanceKm: Double?
    let teamId, creatorId, pathId: Int?
    let photos: [Photo]?

    var start: Date { Dates.parse("\(date)T\(hour.count == 5 ? hour + ":00" : hour)") }
    var light: Light { lightFor(start) }
    var time: String { Dates.text(start, "H:mm") }
}

/// Gara o promemoria per il pettorale: li vede solo chi li crea.
struct Item: Codable, Identifiable, Hashable {
    let id: Int
    let kind, date: String
    let title, notes, place, hour, url: String?
    let distanceKm, elevationM: Double?

    var race: Bool { kind == "race" }
    var name: String { title ?? (race ? "Gara" : "Pettorale") }
    var day: Date { Dates.parse("\(date)T12:00:00") }
}

struct Post: Codable, Identifiable {
    struct Author: Codable { let id: Int; let name: String; let profileImgUrl: String? }
    struct Linked: Codable { let id: Int; let name: String }
    let id: Int
    let title, description, createdAt: String
    let photoUrl: String?
    let eventId: Int?
    let user: Author
    let event: Linked?
    let photos: [Photo]?
}

struct RoutePath: Codable, Identifiable {
    struct Author: Codable { let name: String }
    let id: Int
    let name, createdAt: String
    let photoUrl, summaryPolyline, gpxUrl: String?
    let distance, elevationGain: Double?
    let user: Author?

    private static let traces = Memo<String, [[Double]]>()
    /// La traccia, aperta una volta sola.
    var points: [[Double]]? { summaryPolyline.map { line in Self.traces.get(line) { decodePolyline(line) } } }

    var facts: String {
        [distance.map { "\(Format.km($0 / 1000)) km" }, elevationGain.map { "\(Format.number($0)) m di salita" }].compactMap { $0 }.joined(separator: ", ")
    }
}

struct Invite: Codable, Identifiable, Equatable { struct Team: Codable, Equatable { let name: String }; let id: Int; let team: Team }
struct Notice: Codable, Identifiable, Equatable {
    let id, teamId: Int
    let teamImageUrl: String?
    let message, createdAt: String
    var isRead: Bool
}

/// Dove si può andare da qualunque schermata.
enum Place: Hashable {
    case team(Int)
    case event(team: Int, id: Int)
    case notices
    case trend
}

/// Squadre, calendario, inviti e notifiche: ciò che serve a più schermate insieme.
@MainActor
@Observable
final class Club {
    static let shared = Club()

    private(set) var me: Me?
    private(set) var teams: [TeamSummary]?
    private(set) var calendar: [Event]?
    private(set) var items: [Item]?
    private(set) var invites: [Invite] = []
    private(set) var notices: [Notice]?
    private(set) var error: String?

    @ObservationIgnored private let cache = Cache()
    private var engine: SyncEngine { .shared }
    var unread: Int { notices?.filter { !$0.isRead }.count ?? 0 }

    private init() {
        me = cache.read("db_getUserInfo")
        teams = cache.read("db_getTeams")
        calendar = cache.read("db_calendar")
        items = cache.read("calendar_items")
    }

    func clear() {
        me = nil; teams = nil; calendar = nil; items = nil; invites = []; notices = nil; error = nil
        UNUserNotificationCenter.current().setBadgeCount(0)
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    func load() async {
        guard engine.step == .home else { return }
        let who = engine.profile?.userId
        do {
            async let me: Me = fetch("db/getUserInfo", keep: true)
            async let teams: [TeamSummary] = fetch("db/getTeams", keep: true)
            async let calendar: [Event] = fetch("db/calendar", keep: true)
            async let items: [Item] = fetch("calendar_items", keep: true)
            async let invites: [Invite] = fetch("handle_invites/check_invites")
            async let notices: [Notice] = fetch("notifications/")
            let all = try await (me, teams, calendar, items, invites, notices)
            guard engine.step == .home, engine.profile?.userId == who else { return }
            // Si tocca solo ciò che è cambiato: il resto delle pagine non si ridisegna
            if self.me != all.0 { self.me = all.0 }
            if self.teams != all.1 { self.teams = all.1 }
            if self.calendar != all.2 { self.calendar = all.2 }
            if self.items != all.3 { self.items = all.3 }
            if self.invites != all.4 { self.invites = all.4 }
            if self.notices != all.5 { self.notices = all.5 }
            if error != nil { error = nil }
            await alert()
        } catch is CancellationError {
        } catch {
            if engine.step == .home { self.error = Self.text(error) }
        }
    }

    /// Compagni della squadra, chi usa l'app davanti. Gli stessi volti del sito.
    func squad(_ teamId: Int? = nil) -> [Int] {
        let mine = me?.id ?? engine.profile?.userId ?? 1
        let ids = (teams?.first { $0.id == teamId } ?? teams?.first)?.members.map(\.id) ?? []
        return ids.isEmpty ? [mine] : ids.filter { $0 == mine } + ids.filter { $0 != mine }
    }

    // MARK: Chiamate

    func fetch<T: Decodable>(_ path: String, keep: Bool = false) async throws -> T {
        let who = engine.profile?.userId
        let data = try await send("GET", path)
        let value = try Cache.decoder.decode(T.self, from: data)
        if keep, who == engine.profile?.userId, engine.step == .home { cache.write(data, path.replacingOccurrences(of: "/", with: "_")) }
        return value
    }

    @discardableResult
    func send(_ method: String, _ path: String, _ body: API.Body = .none) async throws -> Data {
        do {
            return try await engine.api.call(method, path, body)
        } catch APIError.signedOut {
            engine.expire()
            throw APIError.signedOut
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        }
    }

    func file(_ path: String?) -> URL? { engine.api.file(path) }

    static func text(_ error: Error) -> String {
        switch error {
        case let error as URLError: error.code == .timedOut ? "RunAsOne non risponde. Riprova." : "Connessione assente. Riprova."
        case is DecodingError: "RunAsOne ha risposto in un modo che non capisco. Aggiorna l'app."
        default: error.localizedDescription
        }
    }

    // MARK: Notifiche

    func read(_ notice: Notice) async {
        guard !notice.isRead, let i = notices?.firstIndex(where: { $0.id == notice.id }) else { return }
        notices?[i].isRead = true
        _ = try? await send("POST", "notifications/\(notice.id)/read")
        await alert()
    }
    func readAll() async {
        notices = notices?.map { var n = $0; n.isRead = true; return n }
        _ = try? await send("POST", "notifications/read-all")
        await alert()
    }

    /// Il server non manda notifiche push: quando l'app si sveglia da sola controlla se c'è qualcosa
    /// di nuovo e lo mostra. Ad app aperta basta il numero sulla campanella.
    private func alert() async {
        let center = UNUserNotificationCenter.current()
        guard await center.notificationSettings().authorizationStatus == .authorized else { return }
        let key = "alerted.\(engine.profile?.userId ?? 0)", defaults = UserDefaults.standard
        let last = defaults.integer(forKey: key), fresh = (notices ?? []).filter { !$0.isRead && $0.id > last }
        if last > 0, UIApplication.shared.applicationState == .background {
            for notice in fresh.prefix(5) {
                let content = UNMutableNotificationContent()
                content.body = notice.message
                content.sound = .default
                content.userInfo = ["team": notice.teamId]
                try? await center.add(UNNotificationRequest(identifier: "avviso-\(notice.id)", content: content, trigger: nil))
            }
        }
        defaults.set(max(last, notices?.map(\.id).max() ?? 0, 1), forKey: key)
        try? await center.setBadgeCount(unread)
    }
}

/// Un elenco letto dal server per una sola schermata.
@MainActor
final class Feed<Value: Decodable>: ObservableObject {
    @Published var value: Value?
    @Published private(set) var error: String?
    private let path: String

    init(_ path: String) { self.path = path }

    func load() async {
        do {
            value = try await Club.shared.fetch(path)
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = Club.text(error)
        }
    }
}

/// Traccia compressa nel formato di Google, come la salva il server.
func decodePolyline(_ text: String) -> [[Double]] {
    var out: [[Double]] = [], lat = 0, lng = 0
    var bytes = text.utf8.makeIterator()
    func next() -> Int? {
        var result = 0, shift = 0
        while let byte = bytes.next() {
            let b = Int(byte) - 63
            guard b >= 0, shift < 40 else { return nil }
            result |= (b & 31) << shift
            shift += 5
            if b < 32 { return result & 1 == 1 ? ~(result >> 1) : result >> 1 }
        }
        return nil
    }
    while let a = next(), let b = next() {
        lat += a
        lng += b
        out.append([Double(lat) / 1e5, Double(lng) / 1e5])
    }
    return out
}

/// Colori di una squadra, sempre gli stessi per lo stesso id. Come sul sito.
func teamGradient(_ id: Int) -> LinearGradient {
    let all = [(0x1673bd, 0x2f8287), (0xe2525f, 0x5b2d5d), (0xff9a2e, 0xe23a17), (0x7a5cff, 0x2c2f86), (0x14997f, 0x0e3d42)]
    let pair = all[((id - 1) % 5 + 5) % 5]
    return LinearGradient(colors: [Color(hex: pair.0), Color(hex: pair.1)], startPoint: .topLeading, endPoint: .bottomTrailing)
}
