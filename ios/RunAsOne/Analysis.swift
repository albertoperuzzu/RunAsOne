import Foundation

// I conti dell'analisi, gli stessi del sito (frontend/src/analysis/aggregate.ts e link.ts).

/// Ritmo a piedi in minuti al km, in bici in km/h.
enum Rate {
    static func value(_ mps: Double?, _ ride: Bool) -> Double? { mps.flatMap { $0 > 0 ? (ride ? $0 * 3.6 : 1000 / $0) : nil } }
    static func text(_ value: Double?, _ ride: Bool) -> String {
        guard let value else { return "n.d." }
        return ride ? "\(Format.number(value, 1)) km/h" : "\(Format.clock(value)) /km"
    }
}
extension Format {
    static func hours(_ seconds: Double) -> String {
        let minutes = Int((seconds / 60).rounded())
        return minutes < 60 ? "\(minutes) min" : "\(minutes / 60)h \(String(format: "%02d", minutes % 60))"
    }
}

/// Valori "tondi" per l'asse. Per i ritmi, multipli di 15, 30 o 60 secondi.
func niceTicks(_ low: Double, _ high: Double, _ count: Int = 4, time: Bool = false) -> [Double] {
    let high = high > low ? high : low + 1, raw = (high - low) / Double(count)
    let step: Double
    if time {
        step = [5, 10, 15, 30, 60, 120, 300, 600].first { $0 >= raw } ?? (raw / 600).rounded(.up) * 600
    } else {
        let power = pow(10, log10(raw).rounded(.down))
        step = ([1, 2, 2.5, 5, 10].map { $0 * power }.first { $0 >= raw - 1e-12 }) ?? 10 * power
    }
    return stride(from: (low / step - 1e-9).rounded(.up) * step, through: high + 1e-9, by: step).map { $0 + 0 }  // mai "-0"
}

// MARK: - Andamento

enum Period: String, CaseIterable, Identifiable {
    case month = "4 settimane", quarter = "3 mesi", half = "6 mesi", year = "1 anno", all = "Tutto"
    var id: Self { self }
    var weeks: Int? {
        switch self {
        case .month: 4
        case .quarter: 13
        case .half: 26
        case .year: 52
        case .all: nil
        }
    }
    var spoken: String {
        switch self {
        case .month: "Ultime 4 settimane"
        case .quarter: "Ultimi 3 mesi"
        case .half: "Ultimi 6 mesi"
        case .year: "Ultimo anno"
        case .all: "Da sempre"
        }
    }
}

enum Sport: String, CaseIterable, Identifiable {
    case running = "Corsa e trail", run = "Solo corsa", trail = "Solo trail", hike = "Escursioni", ride = "Bici"
    var id: Self { self }
    var categories: [String] {
        switch self {
        case .running: ["run", "trail"]
        case .run: ["run"]
        case .trail: ["trail"]
        case .hike: ["hike"]
        case .ride: ["ride"]
        }
    }
    /// Solo ciò che c'è davvero; corsa e trail si separano se ci sono entrambi.
    static func available(_ runs: [Run]) -> [Sport] {
        let found = Set(runs.map(\.category)), both = found.contains("run") && found.contains("trail")
        return allCases.filter { sport in sport.categories.contains(where: found.contains) && (both || (sport != .run && sport != .trail)) }
    }
}

struct Totals {
    var count = 0
    var metres = 0.0, seconds = 0.0, climb = 0.0
    /// Media vera sul totale, non media delle medie.
    var speed: Double?

    init(_ runs: some Sequence<Run>) {
        var timed = 0.0
        for run in runs {
            count += 1
            metres += run.distanceM
            climb += run.elevationGainM ?? 0
            if let time = run.durationS, time > 0 {
                seconds += time
                timed += run.distanceM
            }
        }
        speed = seconds > 0 && timed > 0 ? timed / seconds : nil
    }
}

struct TrendData {
    struct Bucket: Identifiable { let id: Int; let start: Date; let totals: Totals }
    struct Load: Identifiable { let day: Date; let week: Double; let usual: Double?; var id: Date { day } }
    struct Paced: Identifiable { let run: Run; let day: Date; let speed: Double; let usual: Double?; var id: Int { run.id } }
    struct Bin: Identifiable { let id: String; let count: Int }

    let period: Period
    let sport: Sport
    /// Dalla più vecchia.
    let runs: [Run]
    let now: Totals
    let before: Totals?
    let heart: (bpm: Double, runs: Int)?
    let monthly: Bool
    let volume: [Bucket]
    let load: [Load]
    let paced: [Paced]
    let bins: [Bin]
    let longest, fastest, steepest: Run?
    var ride: Bool { sport == .ride }
    /// Cambia quando cambia qualunque dato da disegnare.
    let key: String

    /// Fuori dal thread dello schermo.
    static func make(_ log: RunLog, _ period: Period, _ sport: Sport) async -> TrendData { TrendData(log, period, sport) }

    init(_ log: RunLog, _ period: Period, _ sport: Sport) {
        let calendar = Dates.calendar, today = calendar.startOfDay(for: Date()), end = Dates.add(1, to: today)
        let all = log.runs.reversed().filter { sport.categories.contains($0.category) }.map { (run: $0, day: $0.day) }
        let start = period.weeks.map { Dates.add(-7 * ($0 - 1), to: Dates.monday(today)) } ?? Dates.monday(all.first?.day ?? today)
        let inside = all.filter { $0.day >= start && $0.day < end }
        let runs = inside.map(\.run)

        // Il periodo prima è lo stesso intervallo spostato indietro: confronto a parità di giorni.
        // Se lo storico comincia a metà, il confronto sarebbe falsato e non si fa.
        var before: Totals?
        if let weeks = period.weeks, let first = all.first?.day {
            let from = Dates.add(-7 * weeks, to: start), to = Dates.add(-7 * weeks, to: end)
            if first < Dates.add(7, to: from) { before = Totals(all.lazy.filter { $0.day >= from && $0.day < to }.map(\.run)) }
        }

        let beats = runs.filter { ($0.avgHr ?? 0) > 0 && ($0.durationS ?? 0) > 0 }
        let beatTime = beats.reduce(0) { $0 + $1.durationS! }
        heart = beats.isEmpty ? nil : (beats.reduce(0) { $0 + $1.avgHr! * $1.durationS! } / beatTime, beats.count)

        let monthly = end.timeIntervalSince(start) / 86400 > 371
        var volume: [Bucket] = [], from = monthly ? calendar.dateInterval(of: .month, for: start)!.start : start, next = 0
        while from < end {
            let to = monthly ? calendar.date(byAdding: .month, value: 1, to: from)! : Dates.add(7, to: from)
            var items: [Run] = []
            while next < inside.count, inside[next].day < to {
                items.append(inside[next].run)
                next += 1
            }
            volume.append(Bucket(id: volume.count, start: from, totals: Totals(items)))
            from = to
        }

        // Km degli ultimi 7 giorni e media settimanale degli ultimi 28. Prima di 28 giorni di storico la media direbbe il falso.
        var byDay: [String: Double] = [:]
        for one in all { byDay[String(one.run.date.prefix(10)), default: 0] += one.run.km }
        var days: [Date] = [], sums = [0.0], day = Dates.add(-28, to: start)
        while day < end {
            days.append(day)
            sums.append(sums[sums.count - 1] + (byDay[Dates.iso(day)] ?? 0))
            day = Dates.add(1, to: day)
        }
        let reliable = all.first.map { Dates.add(27, to: calendar.startOfDay(for: $0.day)) } ?? end
        let every = max(1, (days.count - 28) / 160)
        var load: [Load] = []
        for i in days.indices where i >= 28 && ((days.count - 1 - i) % every == 0) {
            load.append(Load(day: days[i], week: sums[i + 1] - sums[i - 6], usual: days[i] >= reliable ? (sums[i + 1] - sums[i - 27]) / 4 : nil))
        }

        // Passo di ogni uscita e media, pesata sulla distanza, dei 28 giorni fino a quel momento
        var paced: [Paced] = [], low = 0, high = 0, metres = 0.0, seconds = 0.0
        for one in inside where one.run.distanceM >= 1000 && (one.run.avgSpeedMps ?? 0) > 0 {
            while high < all.count, all[high].day <= one.day {
                if let time = all[high].run.durationS, time > 0 { metres += all[high].run.distanceM; seconds += time }
                high += 1
            }
            let limit = Dates.add(-28, to: one.day)
            while low < high, all[low].day <= limit {
                if let time = all[low].run.durationS, time > 0 { metres -= all[low].run.distanceM; seconds -= time }
                low += 1
            }
            paced.append(Paced(run: one.run, day: one.day, speed: one.run.avgSpeedMps!, usual: seconds > 1 ? metres / seconds : nil))
        }

        let edges = [0, 5, 10, 15, 21, 30, Double.infinity]
        bins = (0..<6).map { i in
            Bin(id: edges[i + 1].isInfinite ? "30+" : "\(Int(edges[i]))-\(Int(edges[i + 1]))",
                count: runs.filter { $0.km >= edges[i] && $0.km < edges[i + 1] }.count)
        }
        longest = runs.max { $0.distanceM < $1.distanceM }
        // Sotto i 3 km vincerebbe sempre uno scatto
        fastest = runs.filter { $0.distanceM >= 3000 && ($0.avgSpeedMps ?? 0) > 0 }.max { $0.avgSpeedMps! < $1.avgSpeedMps! }
        steepest = runs.filter { ($0.elevationGainM ?? 0) >= 50 }.max { $0.elevationGainM! < $1.elevationGainM! }
        self.period = period
        self.sport = sport
        self.runs = runs
        self.before = before
        self.monthly = monthly
        self.volume = volume
        self.load = load
        self.paced = paced
        now = Totals(runs)
        key = "\(period.rawValue) \(sport.rawValue) \(runs.count) \(now.metres) \(now.seconds) \(Dates.iso(today))"
    }
}

// MARK: - Legami

/// Una misura che si può incrociare con le altre. `more`, `up` e `down` compongono la frase.
struct Measure<Item>: Identifiable {
    let id, label: String
    var color = 0x6f6f7c
    let get: (Item) -> Double?
    let format: (Double) -> String
    var axis: ((Double) -> String)?
    /// Valori bassi in alto o a destra: nel passo "più veloce" viene dopo.
    var invert = false
    var time = false
    let more, up, down: String
}

struct Question: Identifiable, Equatable { let label, x, y, color: String; var id: String { x + y } }

struct Fit {
    enum Strength: String { case none = "Nessun legame chiaro", weak = "Legame debole", medium = "Legame medio", strong = "Legame forte" }
    let r, slope, intercept: Double
    let strength: Strength

    /// Minimi quadrati e correlazione di Pearson. Un legame conta se supera il caso (circa 95%) e non è trascurabile.
    init?(_ xs: [Double], _ ys: [Double]) {
        let n = Double(xs.count)
        guard xs.count >= 8 else { return nil }
        let mx = xs.reduce(0, +) / n, my = ys.reduce(0, +) / n
        var sxx = 0.0, syy = 0.0, sxy = 0.0
        for (x, y) in zip(xs, ys) {
            sxx += (x - mx) * (x - mx)
            syy += (y - my) * (y - my)
            sxy += (x - mx) * (y - my)
        }
        guard sxx > 0, syy > 0 else { return nil }
        slope = sxy / sxx
        intercept = my - slope * mx
        r = sxy / (sxx * syy).squareRoot()
        let size = abs(r), t = size * ((n - 2) / max(1e-9, 1 - r * r)).squareRoot()
        strength = size < 0.2 || t < 2.1 ? .none : size < 0.45 ? .weak : size < 0.7 ? .medium : .strong
    }
}

/// Un tratto di circa 200 metri: campione per campione il rumore nasconderebbe i legami.
struct Stretch {
    let from, to: Double
    let speed: Double
    let heart, power, grade, cadence: Double?

    static func all(_ s: RunDetail.Streams) -> [Stretch] {
        let dist = s.distanceM, time = s.timeS, n = min(dist.count, time.count)
        var out: [Stretch] = [], i = 0
        while i < n - 1 {
            var j = i + 1
            while j < n - 1, dist[j] - dist[i] < 200 { j += 1 }
            let metres = dist[j] - dist[i], seconds = time[j] - time[i]
            if metres < 150 { break }
            func mean(_ values: [Double?]?) -> Double? {
                guard let values else { return nil }
                var sum = 0.0, weight = 0.0
                for k in (i + 1)...j where k < values.count {
                    guard let v = values[k] else { continue }
                    sum += v * (time[k] - time[k - 1])
                    weight += time[k] - time[k - 1]
                }
                return weight > 0 ? sum / weight : nil
            }
            let speed = seconds > 0 ? metres / seconds : 0
            var grade: Double?
            if let alt = s.altitudeM, j < alt.count, let a = alt[i], let b = alt[j] { grade = (b - a) / metres * 100 }
            // I tratti con una sosta dentro non dicono nulla sul ritmo
            if speed > 0.8 {
                out.append(Stretch(from: dist[i] - dist[0], to: dist[j] - dist[0], speed: speed, heart: mean(s.heartRate), power: mean(s.powerW), grade: grade, cadence: mean(s.cadenceSpm)))
            }
            i = j
        }
        return out
    }
}

// MARK: - Cuore

struct HeartZone: Identifiable {
    let id: Int
    let name: String
    let from, to: Double
    static let all = [
        HeartZone(id: 0, name: "Recupero", from: 0, to: 0.6), HeartZone(id: 1, name: "Fondo lento", from: 0.6, to: 0.7),
        HeartZone(id: 2, name: "Medio", from: 0.7, to: 0.8), HeartZone(id: 3, name: "Soglia", from: 0.8, to: 0.9),
        HeartZone(id: 4, name: "Massimale", from: 0.9, to: .infinity),
    ]
    func range(_ top: Double) -> String {
        let low = Int((from * top).rounded(.up))
        if to.isInfinite { return "da \(low)" }
        let high = Int((to * top).rounded(.up)) - 1
        return from == 0 ? "fino a \(high)" : "\(low)-\(high)"
    }
    /// Secondi in ogni zona, dai secondi passati a ogni battito.
    static func seconds(_ beats: [Double: Double], top: Double) -> [Double] {
        var out = Array(repeating: 0.0, count: all.count)
        for (bpm, seconds) in beats { out[all.firstIndex { bpm / top < $0.to } ?? 4] += seconds }
        return out
    }
}
