import Foundation

/// Una corsa come la conosce RunAsOne: è la stessa riga che si vede sul sito, da qualunque fonte arrivi.
struct Run: Codable, Identifiable, Hashable {
    let id: Int
    let name: String
    let category: String
    let date: String  // ora del posto dove si è corso, senza fuso
    let distanceM: Double
    let durationS: Double?
    let elevationGainM: Double?
    let avgSpeedMps: Double?
    let avgHr: Double?
    let maxHr: Double?
    let avgPower: Double?
    let avgCadence: Double?
    let source: String?

    var km: Double { distanceM / 1000 }
    /// Secondi al km.
    var pace: Double? { avgSpeedMps.flatMap { $0 > 0 ? 1000 / $0 : nil } }
    var onFoot: Bool { ["run", "trail", "hike"].contains(category) }
    var day: Date { Dates.parse(date) }
    var light: Light { lightFor(day) }
}

struct RunDetail: Codable {
    struct Streams: Codable {
        let timeS: [Double]
        let distanceM: [Double]
        let altitudeM, heartRate, cadenceSpm, speedMps, powerW, lat, lng: [Double?]?
    }
    struct Split: Codable, Identifiable {
        let index: Int
        let distanceM, durationS, paceSKm: Double
        let elevationGainM, avgHr: Double?
        var id: Int { index }
    }
    struct Effort: Codable, Identifiable {
        let distanceM, durationS, paceSKm: Double
        var id: Double { distanceM }
    }
    struct Note: Codable, Hashable { let kind, tone, title, text: String; let value: String? }
    struct Tip: Codable, Hashable { let title, text: String }
    struct Analysis: Codable { let notes: [Note]; let improve: [Tip] }

    let activity: Run
    let streams: Streams?
    let streamsError: String?
    let splits: [Split]
    let bestEfforts: [Effort]
    let analysis: Analysis?
    let polyline: String?
}

/// Copia locale di ciò che sta su RunAsOne: l'app si apre piena anche senza rete.
/// Sono dati di salute: restano sul telefono e fuori dal backup iCloud.
struct Cache {
    private let folder = URL.applicationSupportDirectory.appending(path: "corse")

    func read<T: Decodable>(_ name: String, as type: T.Type = T.self) -> T? {
        (try? Data(contentsOf: folder.appending(path: name))).flatMap { try? Self.decoder.decode(T.self, from: $0) }
    }
    func write(_ data: Data, _ name: String) {
        var folder = folder, values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? folder.setResourceValues(values)
        try? data.write(to: folder.appending(path: name), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    func clear() { try? FileManager.default.removeItem(at: folder) }

    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }()
}

enum Dates {
    static let italian = Locale(identifier: "it_IT")
    static var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = italian
        calendar.firstWeekday = 2
        return calendar
    }
    fileprivate static let reader: DateFormatter = {
        let reader = DateFormatter()
        reader.locale = Locale(identifier: "en_US_POSIX")
        reader.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        return reader
    }()
    static func parse(_ iso: String) -> Date { reader.date(from: String(iso.prefix(19))) ?? .distantPast }

    static func text(_ date: Date, _ format: String) -> String {
        let writer = DateFormatter()
        writer.locale = italian
        writer.dateFormat = format
        return writer.string(from: date)
    }
    static func monday(_ date: Date) -> Date { calendar.dateInterval(of: .weekOfYear, for: date)!.start }
    static func add(_ days: Int, to date: Date) -> Date { calendar.date(byAdding: .day, value: days, to: date)! }

    /// "Oggi", "Ieri", "Sabato", "Sabato 9 febbraio", con l'anno se non è questo.
    static func name(_ date: Date) -> String {
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: date), to: calendar.startOfDay(for: Date())).day ?? 0
        if days == 0 { return "Oggi" }
        if days == 1 { return "Ieri" }
        if days == -1 { return "Domani" }
        let sameYear = calendar.isDate(date, equalTo: Date(), toGranularity: .year)
        return text(date, abs(days) < 7 && days < 0 || days > 1 && days < 7 ? "EEEE" : sameYear ? "EEEE d MMMM" : "EEEE d MMMM yyyy").capitalizedFirst
    }
}

extension Dates {
    /// Giorno come lo vuole il server.
    static func iso(_ date: Date) -> String { text(date, "yyyy-MM-dd") }

    /// "adesso", "12 min fa", "3 h fa", poi il giorno. Gli orari del server sono UTC.
    static func ago(_ iso: String) -> String {
        let seconds = reader.date(from: String(iso.prefix(19))).map { Double(TimeZone.current.secondsFromGMT(for: $0)) + $0.timeIntervalSinceNow } ?? 0
        let minutes = Int(-seconds / 60)
        if minutes < 1 { return "adesso" }
        if minutes < 60 { return "\(minutes) min fa" }
        return minutes < 1440 ? "\(minutes / 60) h fa" : name(Date(timeIntervalSinceNow: seconds))
    }
}

extension String {
    var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }
}

enum Format {
    static func number(_ v: Double, _ digits: Int = 0) -> String {
        v.formatted(.number.precision(.fractionLength(0...digits)).locale(Dates.italian))
    }
    static func km(_ v: Double) -> String { number(v, 1) }
    /// Numero in un campo da scrivere: virgola sì, punti delle migliaia no.
    static func field(_ v: Double?) -> String {
        v?.formatted(.number.grouping(.never).precision(.fractionLength(0...3)).locale(Dates.italian)) ?? ""
    }
    static func value(_ text: String) -> Double? { Double(text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")) }
    /// 3725 diventa "1:02:05", 245 diventa "4:05".
    static func clock(_ seconds: Double) -> String {
        let s = Int(max(0, seconds).rounded()), h = s / 3600, m = s % 3600 / 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s % 60) : String(format: "%d:%02d", m, s % 60)
    }
    /// Per VoiceOver: "5 minuti e 42 secondi" invece di "5:42".
    static func spoken(_ seconds: Double) -> String {
        Duration.seconds(seconds.rounded()).formatted(.units(allowed: [.hours, .minutes, .seconds], width: .wide).locale(Dates.italian))
    }
}

/// Luce della scena per quell'ora, con alba e tramonto calcolati per il Nord Italia. Come sul sito.
func lightFor(_ date: Date) -> Light {
    let calendar = Dates.calendar
    let day = Double(calendar.ordinality(of: .day, in: .year, for: date) ?? 1)
    let tilt = -0.4093 * cos(2 * .pi * (day + 10) / 365)
    let half = acos(-tan(45.4 * .pi / 180) * tan(tilt)) * 12 / .pi
    let noon = (TimeZone(identifier: "Europe/Rome")?.isDaylightSavingTime(for: date) ?? false) ? 13.4 : 12.4
    let parts = calendar.dateComponents([.hour, .minute], from: date)
    let t = Double(parts.hour ?? 12) + Double(parts.minute ?? 0) / 60
    if t > noon - half - 0.6, t < noon - half + 0.9 { return .alba }
    if t > noon + half - 1, t < noon + half + 0.5 { return .tramonto }
    return t >= noon - half && t <= noon + half ? .mattina : .notte
}
