import Charts
import SwiftUI

/// Tutte le corse insieme, a capitoli: quanto, come ti alleni, quanto vai forte, cosa conta, il meglio.
struct TrendScreen: View {
    @Environment(SyncEngine.self) private var engine
    @Environment(Club.self) private var club
    @State private var period = Period.quarter
    @State private var sport: Sport?
    @State private var data: TrendData?
    @State private var reading = Reading()

    private static let sum = Chapter(id: "sintesi", title: "Sintesi"), training = Chapter(id: "allenamento", title: "Allenamento")
    private static let rate = Chapter(id: "ritmo", title: "Ritmo"), links = Chapter(id: "legami", title: "Legami")
    private static let best = Chapter(id: "record", title: "Record"), all = Chapter(id: "archivio", title: "Archivio")
    private var chapters: [Chapter] { data?.runs.isEmpty == false ? [Self.sum, Self.training, Self.rate, Self.links, Self.best, Self.all] : [] }

    private struct Want: Equatable { let period: Period; let sport: Sport; let runs: Int; let first: Run? }

    var body: some View {
        let sports = engine.log?.sports ?? [], sport = sport.flatMap { sports.contains($0) ? $0 : nil } ?? sports.first ?? .running
        ScenePage(title: "Analisi", light: lightFor(Date()), ids: Array(club.squad().prefix(3)), sport: engine.log?.runs.first?.scene ?? .run, chapters: chapters, reading: reading) {
            await engine.sync()
        } head: {
            BigTitle("Analisi").padding(.horizontal, 20)
        } content: {
            Loaded(value: engine.log, error: engine.message, blank: .trend) { await engine.sync() } content: { log in
                if log.runs.isEmpty { EmptyCard() } else {
                    filters(sports, sport)
                    if let data {
                        if data.runs.isEmpty {
                            Empty(title: "Niente qui", text: "In questo periodo non ci sono uscite. Scegline uno più lungo per ritrovare le tue corse.")
                        } else {
                            ChapterList(chapters: chapters) { chapter in
                                switch chapter {
                                case Self.sum: summary(data)
                                case Self.training: training(data)
                                case Self.rate: rhythm(data)
                                case Self.links: links(data)
                                case Self.best: records(data)
                                case Self.all: ArchiveBox(data: data, chapter: chapter, reading: reading)
                                default: EmptyView()
                                }
                            }
                            .transition(.opacity)
                        }
                    } else { Skeleton(.trend) }
                }
            }
        }
        .task(id: Want(period: period, sport: sport, runs: engine.runs?.count ?? 0, first: engine.runs?.first)) {
            guard let log = engine.log else { return }
            let fresh = await TrendData.make(log, period, sport)
            if !Task.isCancelled { withAnimation(.easeOut(duration: 0.25)) { data = fresh } }
        }
        .sensoryFeedback(.selection, trigger: period)
    }

    private func filters(_ sports: [Sport], _ now: Sport) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(Period.allCases) { p in
                        Button { period = p } label: { Chip(title: p.rawValue, on: p == period) }
                            .buttonStyle(Press(scale: 0.94)).accessibilityAddTraits(p == period ? .isSelected : [])
                    }
                }
            }
            .scrollIndicators(.hidden).scrollClipDisabled()
            if sports.count > 1 {
                HStack {
                    Text("Sport").font(.subheadline).foregroundStyle(Color.muted)
                    Picker("Sport", selection: Binding(get: { now }, set: { sport = $0 })) { ForEach(sports) { Text($0.rawValue).tag($0) } }.tint(.hotText)
                }
            }
        }
    }

    // MARK: Sintesi

    private func summary(_ d: TrendData) -> some View {
        ChapterBox(chapter: Self.sum, text: d.before == nil ? d.period.spoken : "\(d.period.spoken), rispetto al periodo prima", reading: reading) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    CountUp(value: d.now.metres / 1000, format: d.now.metres >= 1e6 ? { Format.number($0) } : Format.km).font(.display(92)).kerning(-2)
                    Text("km").font(.displayBold(30)).foregroundStyle(Color.muted)
                }
                .lineLimit(1).minimumScaleFactor(0.6)
                Text([outings(d.now.count), change(d.now.metres, d.before?.metres)].compactMap { $0 }.joined(separator: ", ")).font(.headline)
            }
            .accessibilityElement(children: .combine)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 2), spacing: 10) {
                tile("Tempo", Format.hours(d.now.seconds), Hue.time, change(d.now.seconds, d.before?.seconds))
                tile("Dislivello", "\(Format.number(d.now.climb)) m", Metric.climb.color, change(d.now.climb, d.before?.climb))
                tile(d.ride ? "Velocità media" : "Passo medio", Rate.text(Rate.value(d.now.speed, d.ride), d.ride), Metric.pace.color, faster(d))
                tile("Cuore medio", d.heart.map { "\(Format.number($0.bpm)) bpm" } ?? "n.d.", Metric.heart.color, d.heart.map { "su \(outings($0.runs))" } ?? "Nessuna corsa con il battito")
            }
        }
    }
    private func tile(_ label: String, _ value: String, _ color: Color, _ note: String?) -> some View {
        Figures(items: [Figure(label: label, value: value, color: color, note: note ?? " ")]).padding(16).background(.white, in: .rect(cornerRadius: 22))
    }
    private func change(_ now: Double, _ before: Double?) -> String? {
        guard let before, before > 0 else { return nil }
        let v = Int(((now / before - 1) * 100).rounded())
        return v == 0 ? "come prima" : "\(abs(v))% in \(v > 0 ? "più" : "meno")"
    }
    private func faster(_ d: TrendData) -> String? {
        guard let a = Rate.value(d.now.speed, d.ride), let b = Rate.value(d.before?.speed, d.ride) else { return nil }
        let gain = d.ride ? ((a - b) * 10).rounded() / 10 : (b - a).rounded()
        if gain == 0 { return "come prima" }
        return (d.ride ? "\(Format.number(abs(gain), 1)) km/h" : "\(Int(abs(gain))) s/km") + " più \(gain > 0 ? "veloce" : "lento")"
    }

    // MARK: Allenamento

    private func training(_ d: TrendData) -> some View {
        ChapterBox(chapter: Self.training, text: "Quanto corri e se stai aumentando troppo in fretta", reading: reading) {
            VolumeCard(data: d)
            if let last = d.load.last {
                Card(spacing: 14) {
                    Heading(title: "Quanto stai caricando", text: "Gli ultimi 7 giorni contro la tua settimana tipica, media degli ultimi 28")
                    Figures(items: [
                        Figure(label: "Ultimi 7 giorni", value: "\(Format.km(last.week)) km", color: Hue.distance),
                        Figure(label: "Settimana tipica", value: last.usual.map { "\(Format.km($0)) km" } ?? "n.d.", color: Hue.time),
                    ])
                    LoadPlot(key: d.key, load: d.load).equatable().frame(height: 190)
                    Text(advice(last)).font(.subheadline)
                }
            }
        }
    }
    private func advice(_ last: TrendData.Load) -> String {
        guard let usual = last.usual else { return "Servono 28 giorni di corse per conoscere la tua settimana tipica." }
        guard usual > 0 else { return "Nelle ultime quattro settimane non hai corso: riparti con calma." }
        let v = Int(((last.week / usual - 1) * 100).rounded())
        if v > 30 { return "Sei il \(v)% sopra la tua settimana tipica: stai salendo in fretta, meglio rallentare." }
        if v < -30 { return "Sei il \(-v)% sotto la tua settimana tipica: è una settimana di scarico." }
        return v == 0 ? "Sei in linea con la tua settimana tipica." : "Sei il \(abs(v))% \(v > 0 ? "sopra" : "sotto") la tua settimana tipica: il carico è regolare."
    }

    // MARK: Ritmo

    private func rhythm(_ d: TrendData) -> some View {
        ChapterBox(chapter: Self.rate, text: "Se stai diventando più veloce, e su quali distanze corri", reading: reading) {
            PaceCard(data: d)
            Card(spacing: 14) {
                Heading(title: "Quanto vai lontano", text: "Uscite per distanza, in km")
                BinPlot(key: d.key, bins: d.bins).equatable().frame(height: 170)
            }
        }
    }

    // MARK: Legami e record

    private func links(_ d: TrendData) -> some View {
        ChapterBox(chapter: Self.links, text: "Cosa influenza cosa: ogni punto è una corsa", reading: reading) {
            LinkChart(items: d.runs, key: d.key, measures: Self.measures(d.ride), questions: Self.questions, what: "corse", caution: "Un legame non dice qual è la causa.",
                      name: { "\($0.name), \(Dates.text($0.day, "d MMM yyyy"))" }) { Router.shared.push($0) }
        }
    }

    private static let questions = [
        Question(label: "Cuore e passo", x: "heart", y: "pace", color: "date"), Question(label: "Salita e passo", x: "climb", y: "pace", color: "heart"),
        Question(label: "Potenza e passo", x: "power", y: "pace", color: "climb"), Question(label: "Distanza e cuore", x: "distance", y: "heart", color: "pace"),
        Question(label: "Rendimento nel tempo", x: "date", y: "beat", color: "distance"),
    ]
    private static func measures(_ ride: Bool) -> [Measure<Run>] {
        [
            .pace(ride) { $0.avgSpeedMps }, .heart { $0.avgHr }, .power { $0.avgPower },
            Measure(id: "climb", label: "Salita al km", color: 0x2f8287, get: { run in run.distanceM > 0 ? run.elevationGainM.map { $0 / run.distanceM * 1000 } : nil },
                    format: { "\(Format.number($0)) m/km" }, axis: { Format.number($0) }, more: "Con più salita", up: "trovi più salita", down: "trovi meno salita"),
            Measure(id: "distance", label: "Distanza", color: 0xf2431f, get: { $0.km }, format: { "\(Format.km($0)) km" }, axis: { "\(Format.number($0)) km" },
                    more: "Nelle corse più lunghe", up: "corri più a lungo", down: "corri meno a lungo"),
            .cadence { $0.avgCadence },
            Measure(id: "beat", label: "Metri per battito", get: { run in run.avgHr.flatMap { hr in hr > 0 ? run.avgSpeedMps.map { $0 * 60 / hr } : nil } },
                    format: { "\(Format.number($0, 2)) m" }, more: "Quando ogni battito rende di più", up: "ogni battito ti porta più lontano", down: "ogni battito ti porta meno lontano"),
            Measure(id: "date", label: "Data", get: { $0.day.timeIntervalSince1970 / 86400 }, format: { Dates.text(Date(timeIntervalSince1970: $0 * 86400), "d MMM yyyy") },
                    axis: { Dates.text(Date(timeIntervalSince1970: $0 * 86400), "d MMM") }, more: "Col passare del tempo", up: "le date sono più recenti", down: "le date sono più vecchie"),
        ]
    }

    private func records(_ d: TrendData) -> some View {
        ChapterBox(chapter: Self.best, text: "Il meglio del periodo", reading: reading) {
            VStack(spacing: 10) {
                if let run = d.longest { record("La più lunga", "\(Format.km(run.km)) km", run, Hue.distance) }
                if let run = d.fastest { record("La più veloce", Rate.text(Rate.value(run.avgSpeedMps, d.ride), d.ride), run, Metric.pace.color) }
                if let run = d.steepest { record("Quella con più salita", "\(Format.number(run.elevationGainM ?? 0)) m", run, Metric.climb.color) }
            }
        }
    }
    private func record(_ title: String, _ value: String, _ run: Run, _ color: Color) -> some View {
        NavigationLink(value: run) {
            HStack(spacing: 14) {
                RouteGlyph(points: engine.routes[run.id], seed: run.id).equatable()
                VStack(alignment: .leading, spacing: 0) {
                    Text(title).font(.footnote).foregroundStyle(Color.muted)
                    Text(value).font(.display(36, .title)).foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.6)
                    Text("\(run.name), \(Dates.text(run.day, "d MMM yyyy"))").font(.footnote).foregroundStyle(Color.muted).lineLimit(1)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.bold()).opacity(0.5)
            }
            .padding(EdgeInsets(top: 10, leading: 10, bottom: 10, trailing: 16))
            .background(.white, in: .rect(cornerRadius: 26)).contentShape(.rect(cornerRadius: 26)).accessibilityElement(children: .combine)
        }
        .buttonStyle(Press())
        .task(id: run.id) { await engine.loadRoutes(near: run) }
    }
}

func outings(_ n: Int) -> String { "\(n) \(n == 1 ? "uscita" : "uscite")" }

extension Measure {
    /// La frase parla dei valori: nel passo un numero più alto vuol dire più lento.
    static func pace(_ ride: Bool, _ speed: @escaping (Item) -> Double?) -> Measure {
        Measure(id: "pace", label: ride ? "Velocità" : "Passo", color: 0x1673bd, get: { Rate.value(speed($0), ride) }, format: { Rate.text($0, ride) },
                axis: ride ? { Format.number($0) } : Format.clock, invert: !ride, time: !ride,
                more: ride ? "Quando vai più forte" : "Quando vai più piano", up: ride ? "vai più forte" : "vai più piano", down: ride ? "vai più piano" : "vai più forte")
    }
    static func heart(_ get: @escaping (Item) -> Double?) -> Measure {
        Measure(id: "heart", label: "Cuore", color: 0xc9245f, get: get, format: { "\(Format.number($0)) bpm" }, axis: { Format.number($0) }, more: "Con più battiti", up: "il cuore sale", down: "il cuore scende")
    }
    static func power(_ get: @escaping (Item) -> Double?) -> Measure {
        Measure(id: "power", label: "Potenza", color: 0x6d3fc4, get: get, format: { "\(Format.number($0)) W" }, axis: { Format.number($0) }, more: "Con più watt", up: "la potenza sale", down: "la potenza scende")
    }
    static func cadence(_ get: @escaping (Item) -> Double?) -> Measure {
        Measure(id: "cadence", label: "Cadenza", color: 0xa8650c, get: get, format: { "\(Format.number($0)) passi/min" }, axis: { Format.number($0) }, more: "Con più passi al minuto", up: "la cadenza sale", down: "la cadenza scende")
    }
}

// MARK: - Riquadri

/// Barre che si toccano per leggerle. L'ultima, se è il periodo in corso, è più chiara.
struct Columns: View {
    struct Column: Equatable { let label: String; let value: Double }
    let key: String
    let columns: [Column]
    let color: Color
    var current = false
    let unit: String
    @Binding var picked: Int?

    var body: some View {
        let top = max(columns.map(\.value).max() ?? 0, 0.1), every = max(1, Int((Double(columns.count) / 5).rounded(.up)))
        Chart(columns.indices, id: \.self) { i in
            BarMark(x: .value("periodo", "\(i)"), y: .value("valore", columns[i].value), width: .ratio(0.72)).cornerRadius(columns.count > 30 ? 2 : 5)
                .foregroundStyle(color.opacity(picked.map { $0 == i ? 1 : 0.35 } ?? (current && i == columns.count - 1 ? 0.5 : 1)))
        }
        .chartYScale(domain: 0...(top * 1.06))
        .chartXSelection(value: Binding(get: { picked.map(String.init) }, set: { if let now = $0.flatMap(Int.init) { picked = now } }))
        .chartXAxis {
            AxisMarks(values: columns.indices.filter { (columns.count - 1 - $0) % every == 0 }.map(String.init)) { v in
                AxisValueLabel(collisionResolution: .greedy) { if let i = v.as(String.self).flatMap(Int.init), columns.indices.contains(i) { Text(columns[i].label) } }
            }
        }
        .chartYAxis {
            AxisMarks(position: .leading, values: niceTicks(0, top, 3)) { v in
                AxisGridLine().foregroundStyle(Color.rule)
                AxisValueLabel { if let y = v.as(Double.self) { Text("\(Format.number(y, 1))\(unit)") } }
            }
        }
    }
}

private struct VolumeCard: View {
    enum Size: String, CaseIterable, Identifiable { case distance = "Distanza", time = "Tempo", climb = "Dislivello"; var id: Self { self } }
    let data: TrendData
    @State private var size = Size.distance
    @State private var picked: Int?

    var body: some View {
        let chosen = picked.flatMap { data.volume.indices.contains($0) ? data.volume[$0] : nil }
        let active = data.volume.filter { $0.totals.count > 0 }.count
        Card(spacing: 14) {
            Heading(title: data.monthly ? "Mese per mese" : "Settimana per settimana", text: "Tocca una barra per leggerla. L'ultima è ancora in corso")
            Picker("Misura", selection: $size) { ForEach(Size.allCases) { Text($0.rawValue).tag($0) } }.pickerStyle(.segmented)
            VStack(alignment: .leading, spacing: 0) {
                Text(text(chosen.map { value($0.totals) } ?? value(data.now) / Double(max(active, 1)))).font(.display(40)).monospacedDigit()
                Text(chosen.map { "\(name($0)), \(outings($0.totals.count))" } ?? "in media \(data.monthly ? "al mese" : "a settimana"), quando corri").font(.footnote).foregroundStyle(Color.muted)
            }
            Columns(key: data.key, columns: data.volume.map { .init(label: Dates.text($0.start, data.monthly ? "MMM yy" : "d MMM"), value: shown($0.totals)) },
                    color: size == .distance ? Hue.distance : size == .time ? Hue.time : Metric.climb.color, current: true, unit: size == .distance ? "" : size == .time ? " h" : " m", picked: $picked)
                .frame(height: 180)
        }
        .onChange(of: data.key) { picked = nil }
        .sensoryFeedback(.selection, trigger: picked)
    }
    private func name(_ b: TrendData.Bucket) -> String { data.monthly ? Dates.text(b.start, "LLLL yyyy").capitalizedFirst : "Settimana del \(Dates.text(b.start, "d MMMM"))" }
    private func value(_ t: Totals) -> Double { size == .distance ? t.metres : size == .time ? t.seconds : t.climb }
    private func shown(_ t: Totals) -> Double { size == .distance ? t.metres / 1000 : size == .time ? t.seconds / 3600 : t.climb }
    private func text(_ v: Double) -> String { size == .distance ? "\(Format.km(v / 1000)) km" : size == .time ? Format.hours(v) : "\(Format.number(v)) m" }
}

private struct LoadPlot: View, Equatable {
    let key: String
    let load: [TrendData.Load]
    nonisolated static func == (a: LoadPlot, b: LoadPlot) -> Bool { a.key == b.key }

    var body: some View {
        Chart(load) { one in
            AreaMark(x: .value("giorno", one.day), y: .value("km", one.week))
                .foregroundStyle(LinearGradient(colors: [Hue.distance.opacity(0.24), Hue.distance.opacity(0.02)], startPoint: .top, endPoint: .bottom))
            LineMark(x: .value("giorno", one.day), y: .value("km", one.week), series: .value("linea", "settimana"))
                .foregroundStyle(Hue.distance).lineStyle(StrokeStyle(lineWidth: 2, lineJoin: .round))
            if let usual = one.usual {
                LineMark(x: .value("giorno", one.day), y: .value("km", usual), series: .value("linea", "tipica"))
                    .foregroundStyle(Hue.time).lineStyle(StrokeStyle(lineWidth: 2.5, lineJoin: .round))
            }
        }
        .chartXAxis { AxisMarks(values: .automatic(desiredCount: 4)) { v in AxisValueLabel { if let day = v.as(Date.self) { Text(Dates.text(day, load.count > 120 ? "MMM yy" : "d MMM")) } } } }
        .chartYAxis {
            AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { v in
                AxisGridLine().foregroundStyle(Color.rule)
                AxisValueLabel { if let y = v.as(Double.self) { Text(Format.number(y)) } }
            }
        }
        .accessibilityLabel("Km degli ultimi 7 giorni, giorno per giorno, con la settimana tipica")
    }
}

private struct BinPlot: View, Equatable {
    let key: String
    let bins: [TrendData.Bin]
    nonisolated static func == (a: BinPlot, b: BinPlot) -> Bool { a.key == b.key }
    var body: some View {
        Chart(bins) { bin in
            BarMark(x: .value("km", bin.id), y: .value("uscite", bin.count), width: .ratio(0.72)).cornerRadius(6).foregroundStyle(Hue.distance)
                .annotation(position: .top, spacing: 4) { Text("\(bin.count)").font(.footnote.weight(.semibold)).foregroundStyle(bin.count == 0 ? Color.muted : .ink) }
        }
        .chartYAxis(.hidden)
        .chartXAxis { AxisMarks { _ in AxisValueLabel() } }
    }
}

private struct PaceCard: View {
    let data: TrendData
    @State private var picked = Picked()

    var body: some View {
        let ride = data.ride, sign = ride ? 1.0 : -1
        let values = data.paced.compactMap { Rate.value($0.speed, ride) }
        Card(spacing: 14) {
            Heading(title: ride ? "La tua velocità" : "Il tuo passo", text: "Più in alto, più veloce. I punti sono le uscite, la linea la media di 28 giorni")
            if values.count < 2 {
                Text("Servono almeno due uscite da più di un km.").font(.subheadline).foregroundStyle(Color.muted)
            } else {
                let low = values.min()!, high = values.max()!, pad = max((high - low) * 0.1, ride ? 0.5 : 5)
                let x0 = data.paced[0].day.timeIntervalSince1970 / 86400, x1 = max(data.paced[data.paced.count - 1].day.timeIntervalSince1970 / 86400, x0 + 1)
                trend(ride)
                Scatter(
                    key: data.key,
                    dots: data.paced.map { .init(x: $0.day.timeIntervalSince1970 / 86400, y: (Rate.value($0.speed, ride) ?? 0) * sign) },
                    line: data.paced.compactMap { one in Rate.value(one.usual, ride).map { (one.day.timeIntervalSince1970 / 86400, $0 * sign) } },
                    lineColor: Metric.pace.color,
                    x: .init(low: x0 - (x1 - x0) * 0.03, high: x1 + (x1 - x0) * 0.03, ticks: (0..<4).map { x0 + (Double($0) + 0.5) / 4 * (x1 - x0) },
                             text: { Dates.text(Date(timeIntervalSince1970: $0 * 86400), x1 - x0 > 200 ? "MMM yy" : "d MMM") }),
                    y: .init(low: ride ? low - pad : -(high + pad), high: ride ? high + pad : -(low - pad), ticks: niceTicks(low - pad, high + pad, 4, time: !ride).map { $0 * sign },
                             text: { ride ? Format.number($0) : Format.clock(-$0) }),
                    picked: picked
                )
                .frame(height: 220)
                .accessibilityLabel("\(ride ? "Velocità" : "Passo") di \(data.paced.count) uscite nel tempo")
                Chosen(data: data, picked: picked)
            }
        }
        .onChange(of: data.key) { picked.index = nil }
    }

    /// La risposta in parole: com'è cambiata la media dall'inizio alla fine del periodo.
    @ViewBuilder private func trend(_ ride: Bool) -> some View {
        let known = data.paced.filter { $0.usual != nil }
        if known.count > 4, let first = Rate.value(known[known.count / 5].usual, ride), let last = Rate.value(known[known.count - 1].usual, ride) {
            let gain = ride ? last - first : first - last, flat = abs(gain) < (ride ? 0.2 : 3)
            VStack(alignment: .leading, spacing: 0) {
                Text(Rate.text(last, ride)).font(.display(40))
                Text("la tua media adesso, " + (flat ? "stabile nel periodo" : "\(ride ? "\(Format.number(abs(gain), 1)) km/h" : "\(Int(abs(gain).rounded())) secondi") più \(gain > 0 ? "veloce" : "lenta") che all'inizio del periodo"))
                    .font(.footnote).foregroundStyle(Color.muted)
            }
        }
    }

    private struct Chosen: View {
        let data: TrendData
        let picked: Picked
        var body: some View {
            if let i = picked.index, data.paced.indices.contains(i) { NavigationLink(value: data.paced[i].run) { RunRow(run: data.paced[i].run) }.buttonStyle(Press()) } else {
                Text("Tocca un punto per vedere quale corsa è.").font(.footnote).foregroundStyle(Color.muted)
            }
        }
    }
}

/// Tutte le uscite del periodo, nell'ordine che si vuole.
private struct ArchiveBox: View {
    enum Order: String, CaseIterable, Identifiable {
        case date = "Data", distance = "Distanza", time = "Tempo", speed = "Passo", climb = "Dislivello", heart = "Cuore", power = "Potenza", cadence = "Cadenza"
        var id: Self { self }
        func value(_ run: Run) -> Double? {
            switch self {
            case .date: run.day.timeIntervalSince1970
            case .distance: run.distanceM
            case .time: run.durationS
            case .speed: run.avgSpeedMps
            case .climb: run.elevationGainM
            case .heart: run.avgHr
            case .power: run.avgPower
            case .cadence: run.avgCadence
            }
        }
        /// Ciò che la riga non dice già.
        func extra(_ run: Run) -> String? {
            switch self {
            case .climb: run.elevationGainM.map { "\(Format.number($0)) m di salita" }
            case .heart: run.avgHr.map { "\(Format.number($0)) bpm" }
            case .power: run.avgPower.map { "\(Format.number($0)) W" }
            case .cadence: run.avgCadence.map { "\(Format.number($0)) passi/min" }
            default: nil
            }
        }
    }
    let data: TrendData
    let chapter: Chapter
    let reading: Reading
    @State private var order = Order.date
    @State private var all = false

    var body: some View {
        let orders = Order.allCases.filter { order in data.runs.contains { order.value($0) != nil } }
        // Per data sono già in ordine inverso. Per le altre misure i valori mancanti vanno in fondo.
        let rows = order == .date ? Array(data.runs.reversed()) : data.runs.sorted { (order.value($0) ?? -1) > (order.value($1) ?? -1) }
        ChapterBox(chapter: chapter, text: "\(outings(rows.count)) nel periodo scelto", reading: reading) {
            HStack {
                Text("In ordine di").font(.subheadline).foregroundStyle(Color.muted)
                Picker("Ordine", selection: $order) { ForEach(orders) { Text($0 == .speed && data.ride ? "Velocità" : $0.rawValue).tag($0) } }.tint(.hotText)
            }
            LazyVStack(spacing: 10) {
                ForEach(all ? rows : Array(rows.prefix(8))) { run in
                    NavigationLink(value: run) { RunRow(run: run, caption: [Dates.text(run.day, "d MMM yyyy"), order.extra(run)].compactMap { $0 }.joined(separator: ", ")) }.buttonStyle(Press())
                }
            }
            if rows.count > 8 { Button { all.toggle() } label: { Pill(title: all ? "Mostra solo le prime" : "Mostra tutte e \(rows.count)", kind: .soft) }.buttonStyle(Press()) }
        }
    }
}
