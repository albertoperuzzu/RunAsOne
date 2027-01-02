import MapKit
import SwiftUI

// I capitoli di una corsa dopo i grafici: passo, cuore, potenza, salite, legami, mappa.

extension Chapter {
    static let told = Chapter(id: "lettura", title: "Com'è andata"), charts = Chapter(id: "grafici", title: "Metro per metro")
    static let pace = Chapter(id: "passo", title: "Passo"), heart = Chapter(id: "cuore", title: "Cuore")
    static let power = Chapter(id: "potenza", title: "Potenza"), ground = Chapter(id: "salite", title: "Salite")
    static let links = Chapter(id: "legami", title: "Legami")

    /// Senza dati non c'è la voce nel menu.
    static func of(_ story: RunStory) -> [Chapter] {
        let d = story.detail
        return [
            d.analysis?.notes.isEmpty == false ? told : nil,
            story.tracks.isEmpty ? nil : charts,
            d.splits.count > 1 || !d.bestEfforts.isEmpty ? pace : nil,
            story.beats.isEmpty ? nil : heart,
            d.analysis?.power == nil ? nil : power,
            (d.analysis?.terrain?.count ?? 0) > 1 ? ground : nil,
            story.stretches.count < 3 ? nil : links,
        ].compactMap { $0 }
    }
}

/// Quello che sta sotto la piega arriva un attimo dopo: aprire la pagina non deve mai scattare.
struct Later<Content: View>: View {
    let milliseconds: Int
    @ViewBuilder let content: Content
    @State private var ready = false
    var body: some View {
        if ready { content } else {
            Color.clear.frame(height: 600).task {
                try? await Task.sleep(for: .milliseconds(milliseconds))
                ready = true
            }
        }
    }
}

func stretchName(_ from: Double, _ to: Double) -> String { "dal km \(Format.km(from / 1000)) al \(Format.km(to / 1000))" }

// MARK: - Passo

struct PaceChapter: View {
    let detail: RunDetail
    let ride: Bool
    let reading: Reading

    var body: some View {
        ChapterBox(chapter: .pace, text: "Dove hai spinto e dove hai mollato", reading: reading) {
            if let halves = detail.analysis?.halves, halves.firstMps > 0, halves.secondMps > 0 {
                Card(spacing: 10) {
                    Heading(title: "Prima e seconda metà", text: !ride && detail.analysis?.adjustedAvgMps != nil ? "Passo al netto di salite e discese, così si confrontano davvero" : nil)
                    Figures(items: [
                        Figure(label: "Prima metà", value: rate(halves.firstMps)),
                        Figure(label: "Seconda metà", value: rate(halves.secondMps)),
                    ])
                    if !ride, let flat = detail.analysis?.adjustedAvgMps {
                        Text("Tolte salite e discese, su tutta la corsa è come aver tenuto \(rate(flat)) in piano.").font(.subheadline).foregroundStyle(Color.muted)
                    }
                }
            }
            if detail.splits.count > 1 { splits }
            if !ride, !detail.bestEfforts.isEmpty { efforts }
        }
    }
    private func rate(_ mps: Double) -> String { Rate.text(Rate.value(mps, ride), ride) }

    private var splits: some View {
        let splits = detail.splits
        // L'ultimo pezzo può essere corto: non può vincere
        let fastest = splits.filter { $0.distanceM > 900 }.min { $0.paceSKm < $1.paceSKm }
        let best = splits.map(\.paceSKm).min() ?? 1
        let climbs = splits.contains { $0.elevationGainM != nil }, hearts = splits.contains { $0.avgHr != nil }
        return Card(spacing: 8) {
            Heading(title: "Km per km", text: "Barra più lunga, più veloce. In nero il migliore")
            HStack(spacing: 8) {
                Text("Km").frame(width: 32, alignment: .leading)
                Text(ride ? "Velocità" : "Passo").frame(maxWidth: .infinity, alignment: .leading)
                if climbs { Text("Salita").frame(width: 48, alignment: .trailing) }
                if hearts { Text("Cuore").frame(width: 44, alignment: .trailing) }
            }
            .font(.caption).foregroundStyle(Color.muted).accessibilityHidden(true)
            ForEach(splits) { s in
                HStack(spacing: 8) {
                    Text(s.distanceM > 995 ? "\(s.index)" : Format.number(s.distanceM / 1000, 1)).foregroundStyle(Color.muted).frame(width: 32, alignment: .leading)
                    Gauge(share: best / max(s.paceSKm, 1), color: s.id == fastest?.id ? .ink : Metric.pace.color,
                          text: ride ? Format.number(3600 / max(s.paceSKm, 1), 1) : Format.clock(s.paceSKm))
                    if climbs { Text(s.elevationGainM.map { "\(Format.number($0)) m" } ?? "").frame(width: 48, alignment: .trailing) }
                    if hearts { Text(s.avgHr.map { Format.number($0) } ?? "").frame(width: 44, alignment: .trailing) }
                }
                .font(.subheadline.monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Chilometro \(s.index), \(ride ? "\(Format.number(3600 / max(s.paceSKm, 1), 1)) chilometri orari" : "\(Format.spoken(s.paceSKm)) al chilometro")\(s.elevationGainM.map { ", \(Format.number($0)) metri di salita" } ?? "")\(s.avgHr.map { ", \(Format.number($0)) battiti" } ?? "")\(s.id == fastest?.id ? ", il più veloce" : "")")
            }
        }
    }

    private var efforts: some View {
        Card(spacing: 4) {
            Heading(title: "I tratti più veloci", text: "Il meglio che hai tenuto su ogni distanza")
            ForEach(detail.bestEfforts) { e in
                HStack {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(name(e.distanceM)).font(.headline)
                        if let start = e.startM { Text("dal km \(Format.km(start / 1000))").font(.footnote).foregroundStyle(Color.muted) }
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 0) {
                        Text(Format.clock(e.durationS)).font(.display(30, .title2))
                        Text("\(Format.clock(e.paceSKm)) /km").font(.footnote).foregroundStyle(Color.muted)
                    }
                }
                .padding(.vertical, 6).accessibilityElement(children: .combine)
                if e.id != detail.bestEfforts.last?.id { Divider() }
            }
        }
    }
    private func name(_ metres: Double) -> String {
        switch metres {
        case 21000..<21200: "Mezza maratona"
        case 42195: "Maratona"
        case ..<1000: "\(Format.number(metres)) m"
        default: "\(Format.number(metres / 1000)) km"
        }
    }
}

// MARK: - Cuore

struct HeartChapter: View {
    let detail: RunDetail
    let beats: [Double: Double]
    /// Il battito più alto mai registrato, se non si conosce quello vero.
    let highest: Double
    let reading: Reading
    /// La massima scritta da chi corre. Zero: non l'ha scritta.
    @AppStorage("cuore.massima") private var own = 0
    @State private var asking = false
    @State private var text = ""

    private static let tones = [0xeeb4c8, 0xe07fa3, 0xd14f80, 0xb01f55, 0x720f36].map { Color(hex: $0) }

    var body: some View {
        let heart = detail.analysis?.heart, run = detail.activity
        let top = own > 0 ? Double(own) : highest, seconds = HeartZone.seconds(beats, top: max(top, 1))
        let total = max(seconds.reduce(0, +), 1), most = max(seconds.max() ?? 1, 1)
        ChapterBox(chapter: .heart, text: "Quanto è costata al tuo cuore", reading: reading) {
            Card(spacing: 16) {
                Figures(items: [
                    Figure(label: "Media", value: run.avgHr.map { Format.number($0) } ?? "n.d.", color: Metric.heart.color),
                    Figure(label: "Massima", value: (run.maxHr ?? beats.keys.max()).map { Format.number($0) } ?? "n.d."),
                ] + (heart?.driftPct.map { [Figure(label: "Deriva", value: "\(Format.number(max($0, 0)))%")] } ?? []))
                if let heart, let drift = heart.driftPct {
                    Text(heart.firstHr.flatMap { a in heart.secondHr.map { "Tolti i primi 10 minuti, prima metà a \(Format.number(a)) bpm, seconda a \(Format.number($0)). " } } ?? "").font(.subheadline)
                        + Text(drift < 5 ? "A parità di sforzo il cuore ha retto bene fino in fondo." : "La deriva dice quanto in più lavora il cuore, a parità di sforzo, nella seconda parte. Sotto il 5% è un buon segno.")
                        .font(.subheadline).foregroundStyle(Color.muted)
                }
            }
            Card(spacing: 14) {
                Heading(title: "Tempo nelle zone", text: own > 0 ? "Calcolate sulla tua massima" : "Calcolate sul battito più alto che hai registrato")
                ForEach(HeartZone.all) { zone in
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(zone.name).font(.subheadline.weight(.semibold))
                            Text("\(zone.range(top)) bpm").font(.footnote).foregroundStyle(Color.muted)
                            Spacer(minLength: 4)
                            Text(Format.clock(seconds[zone.id])).font(.footnote.monospacedDigit()).foregroundStyle(Color.muted)
                            Text("\(Format.number(seconds[zone.id] / total * 100))%").font(.displayBold(22, .title3)).frame(minWidth: 44, alignment: .trailing)
                        }
                        Capsule().fill(Color.paper).frame(height: 10).overlay(alignment: .leading) {
                            GeometryReader { box in
                                if seconds[zone.id] > 0 { Capsule().fill(Self.tones[zone.id]).frame(width: max(10, box.size.width * seconds[zone.id] / most)) }
                            }
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
                Divider()
                Button {
                    text = own > 0 ? "\(own)" : ""
                    asking = true
                } label: {
                    HStack {
                        Text("La tua frequenza massima").font(.subheadline)
                        Spacer()
                        Text("\(Format.number(top)) bpm").font(.subheadline.weight(.semibold)).foregroundStyle(Color.hotText)
                        Image(systemName: "pencil").font(.footnote.bold()).foregroundStyle(Color.hotText)
                    }
                    .frame(minHeight: 44).contentShape(.rect)
                }
                .buttonStyle(Press())
            }
        }
        .alert("La tua frequenza massima", isPresented: $asking) {
            TextField("Battiti al minuto", text: $text).keyboardType(.numberPad)
            Button("Salva") { if let value = Int(text), (120...230).contains(value) { own = value } }
            if own > 0 { Button("Usa la più alta registrata") { own = 0 } }
            Button("Annulla", role: .cancel) {}
        } message: {
            Text("Da 120 a 230. Se la conosci, le zone diventano precise.")
        }
    }
}

// MARK: - Potenza

struct PowerChapter: View {
    let power: RunDetail.Power
    let perKm: [Double]
    let reading: Reading
    @State private var picked: Int?

    var body: some View {
        ChapterBox(chapter: .power, text: "Lo sforzo vero, che salite e vento non nascondono", reading: reading) {
            Card(spacing: 16) {
                Figures(items: [
                    Figure(label: "Media", value: power.avg.map { "\(Format.number($0)) W" } ?? "n.d.", color: Metric.power.color),
                    Figure(label: "Massima", value: "\(Format.number(power.max)) W"),
                ])
                if let first = power.first, let second = power.second {
                    Divider()
                    Figures(items: [
                        Figure(label: "Prima metà", value: "\(Format.number(first)) W"),
                        Figure(label: "Seconda metà", value: "\(Format.number(second)) W"),
                    ])
                }
            }
            if perKm.count > 1 {
                let low = perKm.filter { $0 > 0 }.min() ?? 0
                Card(spacing: 12) {
                    Heading(title: "Watt km per km", text: picked.flatMap { perKm.indices.contains($0) ? "Km \($0 + 1): \(Format.number(perKm[$0])) W" : nil } ?? "Dal più basso, \(Format.number(low)) W, al più alto, \(Format.number(perKm.max() ?? 0)) W")
                    Columns(key: "watt", columns: perKm.enumerated().map { .init(label: "\($0.offset + 1)", value: $0.element) }, color: Metric.power.color, unit: "", picked: $picked)
                        .frame(height: 170)
                }
            }
            if !power.best.isEmpty {
                Card(spacing: 12) {
                    Heading(title: "I tuoi valori migliori", text: "La media più alta che hai tenuto per quel tempo")
                    ForEach(power.best, id: \.seconds) { b in
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 0) {
                                Text(b.seconds == 60 ? "1 minuto" : "\(Format.number(b.seconds / 60)) minuti").font(.subheadline.weight(.semibold))
                                Text(stretchName(b.startM, b.endM)).font(.caption).foregroundStyle(Color.muted)
                            }
                            .frame(width: 128, alignment: .leading)
                            Gauge(share: b.watts / max(power.best[0].watts, 1), color: Metric.power.color, text: "\(Format.number(b.watts)) W")
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .sensoryFeedback(.selection, trigger: picked)
    }
}

// MARK: - Salite

struct GroundChapter: View {
    let terrain: [RunDetail.Terrain]
    let flat: Double?
    let ride: Bool
    let reading: Reading

    private func look(_ name: String) -> (title: String, icon: String, color: Color) {
        switch name {
        case "salita": ("Salita", "arrow.up.right", Metric.climb.color)
        case "discesa": ("Discesa", "arrow.down.right", Color(hex: 0x8fc3c4))
        default: ("Piano", "arrow.right", Color(hex: 0xb4b4c0))
        }
    }

    var body: some View {
        let total = max(terrain.reduce(0) { $0 + $1.distanceM }, 1)
        ChapterBox(chapter: .ground, text: "Salita e discesa contano dal 2% di pendenza", reading: reading) {
            Card(spacing: 16) {
                GeometryReader { box in
                    HStack(spacing: 3) {
                        ForEach(terrain, id: \.name) { t in
                            RoundedRectangle(cornerRadius: 5).fill(look(t.name).color).frame(width: max(4, (box.size.width - Double(terrain.count - 1) * 3) * t.distanceM / total))
                        }
                    }
                }
                .frame(height: 14).accessibilityHidden(true)
                Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 12) {
                    GridRow {
                        Text("")
                        ForEach(terrain, id: \.name) { t in
                            VStack(alignment: .leading, spacing: 1) {
                                Label(look(t.name).title, systemImage: look(t.name).icon).labelStyle(Tight()).font(.subheadline.weight(.semibold))
                                Text("\(Format.km(t.distanceM / 1000)) km").font(.footnote).foregroundStyle(Color.muted)
                            }
                        }
                    }
                    row(ride ? "Velocità" : "Passo") { Rate.value($0.speedMps, ride).map { short($0) } }
                    if !ride { row("In piano") { Rate.value($0.adjustedMps, false).map { short($0) } } }
                    if terrain.contains(where: { $0.avgHr != nil }) { row("Cuore") { $0.avgHr.map { Format.number($0) } } }
                    if terrain.contains(where: { $0.avgPower != nil }) { row("Watt") { $0.avgPower.map { Format.number($0) } } }
                }
                if !ride {
                    Text("\"In piano\" è il passo che avresti tenuto in pianura con lo stesso sforzo." + (flat.map { " Su tutta la corsa: \(Rate.text(Rate.value($0, false), false))." } ?? ""))
                        .font(.footnote).foregroundStyle(Color.muted)
                }
            }
        }
    }
    private func short(_ value: Double) -> String { ride ? Format.number(value, 1) : Format.clock(value) }
    private func row(_ title: String, _ value: @escaping (RunDetail.Terrain) -> String?) -> some View {
        GridRow(alignment: .firstTextBaseline) {
            Text(title).font(.footnote).foregroundStyle(Color.muted)
            ForEach(terrain, id: \.name) { t in
                Text(value(t) ?? "n.d.").font(.display(28, .title2)).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityLabel("\(title), \(t.name): \(value(t) ?? "non disponibile")")
            }
        }
    }
    private struct Tight: LabelStyle {
        func makeBody(configuration: Configuration) -> some View { HStack(spacing: 3) { configuration.icon.font(.caption.bold()); configuration.title }.lineLimit(1).minimumScaleFactor(0.7) }
    }
}

// MARK: - Legami

struct LinksChapter: View {
    let key: String
    let stretches: [Stretch]
    let ride: Bool
    let reading: Reading

    var body: some View {
        ChapterBox(chapter: .links, text: "Cosa influenza cosa: ogni punto è un tratto di circa 200 metri", reading: reading) {
            LinkChart(items: stretches, key: key, measures: Self.measures(ride), questions: Self.questions, what: "tratti", caution: "Vale per questa corsa, non dice qual è la causa.",
                      name: { stretchName($0.from, $0.to).capitalizedFirst })
        }
    }
    private static let questions = [
        Question(label: "Pendenza e passo", x: "grade", y: "pace", color: "heart"), Question(label: "Cuore lungo la corsa", x: "km", y: "heart", color: "grade"),
        Question(label: "Potenza e passo", x: "power", y: "pace", color: "grade"), Question(label: "Cadenza e passo", x: "cadence", y: "pace", color: "km"),
    ]
    private static func measures(_ ride: Bool) -> [Measure<Stretch>] {
        [
            .pace(ride) { $0.speed }, .heart { $0.heart }, .power { $0.power },
            Measure(id: "grade", label: "Pendenza", color: 0x2f8287, get: { $0.grade }, format: { "\(Format.number($0, 1))%" }, more: "Dove la strada sale di più", up: "la pendenza cresce", down: "la pendenza cala"),
            .cadence { $0.cadence },
            Measure(id: "km", label: "Punto della corsa", get: { $0.from / 1000 }, format: { "km \(Format.km($0))" }, more: "Andando avanti nella corsa", up: "sei più avanti nella corsa", down: "sei più indietro nella corsa"),
        ]
    }
}

// MARK: - Mappa

struct RunMap: View {
    let name: String
    let line: [CLLocationCoordinate2D]
    let marks: [(km: Int, at: CLLocationCoordinate2D)]
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Map {
                MapPolyline(coordinates: line).stroke(Color.hot, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                ForEach(marks, id: \.km) { mark in
                    Annotation("", coordinate: mark.at) {
                        Text("\(mark.km)").font(.caption.bold()).foregroundStyle(.white).frame(minWidth: 22, minHeight: 22).background(Color.ink, in: .circle).overlay(Circle().stroke(.white, lineWidth: 2))
                    }
                }
                if let first = line.first { Marker("Partenza", systemImage: "flag.fill", coordinate: first).tint(Color.ink) }
                if let last = line.last { Marker("Arrivo", systemImage: "flag.checkered", coordinate: last).tint(Color.hot) }
            }
            .mapStyle(.standard(elevation: .realistic)).mapControls { MapCompass(); MapScaleView() }
            .navigationTitle(name).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() } } }
        }
        .tint(.hotText)
    }
}
