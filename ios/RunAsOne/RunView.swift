import Charts
import MapKit
import SwiftUI
import UniformTypeIdentifiers

/// Misure della corsa. Colori uguali all'analisi del sito (frontend/src/analysis/ui.tsx).
enum Metric: String, CaseIterable, Identifiable {
    case pace = "Passo", heart = "Battito", power = "Potenza", climb = "Quota", cadence = "Cadenza", stride = "Falcata"
    var id: Self { self }

    var color: Color {
        switch self {
        case .pace: Color(hex: 0x1673bd)
        case .heart: Color(hex: 0xc9245f)
        case .power: Color(hex: 0x6d3fc4)
        case .climb: Color(hex: 0x2f8287)
        case .cadence: Color(hex: 0xa8650c)
        case .stride: Hue.stride
        }
    }
    func title(_ ride: Bool) -> String { self == .pace && ride ? "Velocità" : rawValue }
    func unit(_ ride: Bool) -> String {
        switch self {
        case .pace: ride ? "km/h" : "al km"
        case .heart: "bpm"
        case .power: "watt"
        case .climb: "m"
        case .cadence: "passi al minuto"
        case .stride: "m a passo"
        }
    }
    /// Sul percorso: dal chiaro al rosso.
    var legend: (low: String, high: String) {
        switch self {
        case .pace: ("più lento", "più veloce")
        case .climb: ("più in basso", "più in alto")
        default: ("più basso", "più alto")
        }
    }
    func values(_ s: RunDetail.Streams) -> [Double?]? {
        switch self {
        case .pace: s.speedMps  // si disegna la velocità, così "su" vuol dire più veloce; si legge il passo
        case .heart: s.heartRate
        case .power: s.powerW
        case .climb: s.altitudeM
        case .cadence: s.cadenceSpm
        case .stride:  // metri al minuto diviso passi al minuto; camminando non dice nulla
            s.cadenceSpm.flatMap { steps in
                s.speedMps.map { speed in steps.indices.map { i in
                    guard i < speed.count, let c = steps[i], c > 120, let v = speed[i], v > 0.5 else { return nil }
                    return v * 60 / c
                } }
            }
        }
    }
    func text(_ v: Double, _ ride: Bool = false) -> String {
        switch self {
        case .pace: ride ? Format.number(v * 3.6, 1) : v > 0.3 ? Format.clock(1000 / v) : "fermo"
        case .stride: Format.number(v, 2)
        default: Format.number(v)
        }
    }
    /// Per il passo le tacche cadono su ritmi tondi, 5:00 e 5:30, non su velocità tonde.
    func ticks(_ low: Double, _ high: Double, _ ride: Bool) -> [Double] {
        guard self == .pace else { return niceTicks(low, high, 4) }
        if ride { return niceTicks(low * 3.6, high * 3.6, 4).map { $0 / 3.6 } }
        return niceTicks(1000 / high, 1000 / max(low, 0.8), 4, time: true).map { 1000 / $0 }
    }
}

/// Una misura lungo la corsa, ridotta a circa 150 punti.
struct Track {
    struct Point: Identifiable { let id: Int; let km, value: Double; let piece: Int }
    let points: [Point]
    let low, high: Double
    var mean: Double

    init?(_ metric: Metric, _ s: RunDetail.Streams) { self.init(metric, metric.values(s), s) }

    init?(_ metric: Metric, _ values: [Double?]?, _ s: RunDetail.Streams) {
        guard let raw = values, let first = s.distanceM.first, let last = s.distanceM.last, last - first > 100 else { return nil }
        let count = 150, width = (last - first) / Double(count)
        var sums = Array(repeating: (v: 0.0, n: 0.0), count: count), total = (v: 0.0, n: 0.0)
        for i in raw.indices where i < s.distanceM.count {
            guard let v = raw[i] else { continue }
            let k = min(count - 1, Int((s.distanceM[i] - first) / width))
            sums[k].v += v
            sums[k].n += 1
            total.v += v
            total.n += 1
        }
        guard total.n > 10 else { return nil }
        // Dove il sensore tace la linea si interrompe, non si inventa
        var found: [Point] = [], piece = 0, gap = 0
        for k in 0..<count {
            guard sums[k].n > 0 else { gap += 1; continue }
            if gap > 3 { piece += 1 }
            gap = 0
            found.append(Point(id: k, km: (Double(k) + 0.5) * width / 1000, value: sums[k].v / sums[k].n, piece: piece))
        }
        let sorted = found.map(\.value).sorted()
        points = found
        // Le soste non devono schiacciare il resto del grafico
        low = sorted[Int(Double(sorted.count - 1) * (metric == .pace ? 0.03 : 0))]
        high = sorted[sorted.count - 1]
        mean = metric == .pace ? (last - first) / max((s.timeS.last ?? 1) - (s.timeS.first ?? 0), 1) : total.v / total.n
    }
    func near(_ km: Double) -> Point? { points.min { abs($0.km - km) < abs($1.km - km) } }
}

/// Una corsa pronta da mostrare: serie, grafici e percorso si preparano fuori dal thread dello schermo.
struct RunStory {
    let detail: RunDetail
    var tracks: [Metric: Track] = [:]
    /// Il passo che lo stesso sforzo avrebbe dato in piano.
    var flat: Track?
    var route: Route3D?
    var stretches: [Stretch] = []
    /// Secondi passati a ogni battito.
    var beats: [Double: Double] = [:]
    var watts: [Double] = []
    var line: [CLLocationCoordinate2D] = []
    var marks: [(km: Int, at: CLLocationCoordinate2D)] = []

    static func read(_ data: Data, _ simple: [[Double]]?) async throws -> RunStory {
        let detail = try Cache.decoder.decode(RunDetail.self, from: data), ride = detail.activity.category == "ride"
        var story = RunStory(detail: detail)
        story.route = route(detail, simple)
        guard let s = detail.streams else {
            story.line = (simple ?? []).filter { $0.count == 2 }.map { CLLocationCoordinate2D(latitude: $0[0], longitude: $0[1]) }
            return story
        }
        for metric in Metric.allCases where !(ride && metric == .stride) { story.tracks[metric] = Track(metric, s) }
        // La media è quella della testata: due numeri diversi per la stessa cosa confondono
        if let speed = detail.activity.avgSpeedMps, speed > 0 { story.tracks[.pace]?.mean = speed }
        if let heart = detail.activity.avgHr { story.tracks[.heart]?.mean = heart }
        if !ride { story.flat = Track(.pace, detail.analysis?.adjustedMps, s) }
        story.stretches = Stretch.all(s)
        if let heart = s.heartRate {
            for i in 1..<max(1, min(heart.count, s.timeS.count)) { if let v = heart[i], v > 0 { story.beats[v, default: 0] += s.timeS[i] - s.timeS[i - 1] } }
        }
        let first = s.distanceM.first ?? 0
        if let power = s.powerW {
            var sums = Array(repeating: (v: 0.0, n: 0.0), count: detail.splits.count)
            for i in power.indices where i < s.distanceM.count {
                let k = Int((s.distanceM[i] - first) / 1000)
                if let v = power[i], v > 0, sums.indices.contains(k) { sums[k].v += v; sums[k].n += 1 }
            }
            story.watts = sums.map { $0.n > 0 ? $0.v / $0.n : 0 }
        }
        if let lat = s.lat, let lng = s.lng {
            let count = min(lat.count, lng.count, s.distanceM.count), every = max(1, count / 800)
            let gap = [1, 2, 5, 10, 20].first { (s.distanceM.last ?? 0) - first <= Double($0) * 15000 } ?? 50
            var next = gap
            for i in 0..<count {
                guard let y = lat[i], let x = lng[i] else { continue }
                let at = CLLocationCoordinate2D(latitude: y, longitude: x)
                if i % every == 0 || i == count - 1 { story.line.append(at) }
                if s.distanceM[i] - first >= Double(next) * 1000 { story.marks.append((next, at)); next += gap }
            }
        }
        return story
    }

    /// Dalle serie, con la quota vera; se mancano, dalla traccia ridotta.
    static func route(_ detail: RunDetail, _ simple: [[Double]]?) -> Route3D? {
        if let s = detail.streams, let lat = s.lat, let lng = s.lng {
            let rows = lat.indices.filter { lat[$0] != nil && $0 < lng.count && lng[$0] != nil && $0 < s.distanceM.count }
            if rows.count > 10 {
                return Route3D(lat: rows.map { lat[$0]! }, lng: rows.map { lng[$0]! },
                               altitude: s.altitudeM.map { alt in rows.map { $0 < alt.count ? alt[$0] : nil } },
                               distance: rows.map { s.distanceM[$0] })
            }
        }
        guard let simple, simple.count > 1, simple.allSatisfy({ $0.count == 2 }) else { return nil }
        return Route3D(lat: simple.map { $0[0] }, lng: simple.map { $0[1] })
    }
}

struct RunView: View {
    @Environment(SyncEngine.self) private var engine
    @Environment(\.accessibilityReduceMotion) private var still
    let run: Run

    @State private var story: RunStory?
    @State private var route: Route3D?
    @State private var metric = Metric.pace
    @State private var scrub = Scrub()
    @State private var error: String?
    @State private var heroGone = false
    @State private var saving = false

    @State private var mapping = false
    @State private var reading = Reading()

    private var detail: RunDetail? { story?.detail }
    private var tracks: [Metric: Track] { story?.tracks ?? [:] }
    private var shown: Run { detail?.activity ?? run }
    private var ride: Bool { run.category == "ride" }

    var body: some View {
        Chaptered(chapters: story.map(Chapter.of) ?? [], reading: reading, on: heroGone) { page }
        .background(Color.paper.ignoresSafeArea())
        .statusBar(light: !heroGone)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(heroGone ? .visible : .hidden, for: .navigationBar)
        .toolbarColorScheme(heroGone ? .light : .dark, for: .navigationBar)
        .toolbar {
            if heroGone { ToolbarItem(placement: .principal) { Text(run.name).font(.headline).foregroundStyle(Color.ink) } }
            ToolbarItemGroup(placement: .topBarTrailing) {
                if route != nil {
                    Button { route?.replay() } label: { Image(systemName: "arrow.counterclockwise") }.accessibilityLabel("Rivedi il percorso")
                }
                if let detail {
                    Menu {
                        ShareLink(item: poster(detail), preview: SharePreview(run.name)) { Label("Condividi la cartolina", systemImage: "photo") }
                        if route != nil {
                            ShareLink(item: gpx, preview: SharePreview(run.name)) { Label("Condividi il GPX", systemImage: "point.topleft.down.to.point.bottomright.curvepath") }
                            Button("Salva tra i percorsi", systemImage: "plus") { saving = true }
                        }
                    } label: { Image(systemName: "square.and.arrow.up") }
                        .accessibilityLabel("Condividi la corsa")
                }
            }
        }
        .sheet(isPresented: $saving) { SaveAsPath(run: run) }
        .sheet(isPresented: $mapping) { RunMap(name: run.name, line: story?.line ?? [], marks: story?.marks ?? []) }
        .task { await load() }
        .sensoryFeedback(.selection, trigger: metric)
    }

    private var page: some View {
        ScrollView {
            VStack(spacing: 0) {
                hero
                Sheet {
                    if let story { sections(story) } else if let error {
                        Card(spacing: 6) {
                            Text("Non si carica").font(.display(34))
                            Text(error).foregroundStyle(Color.muted)
                            Button("Riprova") { Task { await load() } }.font(.headline).frame(minHeight: 44)
                        }
                    } else {
                        Skeleton(.run).transition(.opacity)
                    }
                }
            }
        }
        .ignoresSafeArea(edges: .top)
        .clearTop(!heroGone)
    }

    /// Si disegna solo quando la si condivide.
    private func poster(_ detail: RunDetail) -> PosterFile {
        let run = shown, simple = engine.routes[run.id]
        return PosterFile { Poster.png(run, RunStory.route(detail, simple)) }
    }

    private var gpx: GPXFile {
        let id = run.id
        return GPXFile(name: run.name) { try await Club.shared.send("GET", "garmin_api/\(id)/export_gpx") }
    }

    private func load() async {
        error = nil
        do {
            try await engine.detail(run.id) { show($0) }
        } catch is URLError {
            error = "Connessione assente."
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func show(_ fresh: RunStory) {
        withAnimation(.easeOut(duration: 0.25)) { story = fresh }
        if tracks[metric] == nil { metric = Metric.allCases.first { tracks[$0] != nil } ?? .pace }
        if route == nil { route = fresh.route }
    }

    // MARK: Testata

    private var hero: some View {
        VStack(spacing: 0) {
            Text("\(Dates.text(run.day, "EEEE d MMMM").capitalizedFirst), \(Dates.text(run.day, "H:mm"))").font(.callout.weight(.medium)).opacity(0.9)
            Text(run.name).font(.title2.bold()).multilineTextAlignment(.center).accessibilityAddTraits(.isHeader)
            ZStack {
                if let route {
                    RouteView(route: route, scrub: scrub, km: run.km, tint: tint(route), hidden: heroGone)
                } else if detail == nil, error == nil {
                    RouteBones().transition(.opacity)
                }
            }
            .frame(height: route == nil && detail != nil ? 24 : 250)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                CountUp(value: run.km, seconds: 2.6, format: Format.km).font(.custom("RunAsOneDisplay-Black", fixedSize: 138)).kerning(-4)
                Text("km").font(.custom("RunAsOneDisplay-Bold", fixedSize: 42))
            }
            .lineLimit(1).minimumScaleFactor(0.6)
            .accessibilityElement(children: .ignore).accessibilityLabel("\(Format.km(run.km)) chilometri")
            HStack(alignment: .top) {
                if let time = shown.durationS { stat("Tempo", time, Format.clock, Format.spoken(time)) }
                if shown.onFoot, let pace = shown.pace { stat("Passo", pace, Format.clock, "\(Format.spoken(pace)) al chilometro") }
                if ride, let speed = shown.avgSpeedMps { stat("Velocità", speed * 3.6, { Format.number($0, 1) }, "\(Format.number(speed * 3.6, 1)) chilometri orari") }
                if let hr = shown.avgHr { stat("Battito", hr, { Format.number($0) }, "\(Format.number(hr)) battiti al minuto") }
                if let climb = shown.elevationGainM { stat("Salita", climb, { "\(Format.number($0)) m" }, "\(Format.number(climb)) metri") }
            }
            .padding(.top, 4)
        }
        .foregroundStyle(.white)
        .padding(.top, 104).padding(.bottom, 62).padding(.horizontal, 16)
        .frame(maxWidth: .infinity)
        .background { Sky(light: run.light) }
        .onGeometryChange(for: Bool.self) { $0.frame(in: .scrollView).maxY < 110 } action: { heroGone = $0 }
    }

    private func stat(_ label: String, _ value: Double, _ format: @escaping (Double) -> String, _ spoken: String) -> some View {
        VStack(spacing: 0) {
            Text(label).font(.footnote.weight(.medium)).opacity(0.85)
            CountUp(value: value, seconds: 2.6, format: format).font(.display(36, .title)).lineLimit(1).minimumScaleFactor(0.6)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore).accessibilityLabel("\(label): \(spoken)")
    }

    private func tint(_ route: Route3D) -> [Double] {
        guard let track = tracks[metric], let end = track.points.last?.km, track.high > track.low else { return [] }
        var i = 0
        return route.points.map { p in
            let km = p.share * end
            while i < track.points.count - 1, track.points[i].km < km { i += 1 }
            return clamp((track.points[i].value - track.low) / (track.high - track.low))
        }
    }

    // MARK: Foglio

    /// Prima la risposta, poi le prove: com'è andata, i grafici, e da lì passo, cuore, potenza, salite e legami.
    @ViewBuilder private func sections(_ story: RunStory) -> some View {
        let d = story.detail
        if let notes = d.analysis?.notes, !notes.isEmpty {
            ChapterBox(chapter: .told, reading: reading) {
                Card(spacing: 18) { ForEach(notes, id: \.self) { note($0) } }
                if let tips = d.analysis?.improve, !tips.isEmpty { next(tips) }
            }
        }
        if let reason = d.streamsError {
            Card(spacing: 4) {
                Text("Solo il riepilogo").font(.headline)
                Text(reason).font(.subheadline).foregroundStyle(Color.muted)
            }
        }
        if !tracks.isEmpty {
            Later(milliseconds: 250) {
                ChapterBox(chapter: .charts, text: "Tieni il dito sul grafico per leggere ogni punto", reading: reading) {
                    chart
                    mapButton
                }
            }
        } else { mapButton }
        // Uno alla volta: tutti insieme terrebbero fermo lo schermo
        if d.splits.count > 1 || !d.bestEfforts.isEmpty { Later(milliseconds: 500) { PaceChapter(detail: d, ride: ride, reading: reading) } }
        if !story.beats.isEmpty {
            Later(milliseconds: 620) { HeartChapter(detail: d, beats: story.beats, highest: max(engine.log?.topHeart ?? 0, story.beats.keys.max() ?? 0), reading: reading) }
        }
        if let power = d.analysis?.power { Later(milliseconds: 740) { PowerChapter(power: power, perKm: story.watts, reading: reading) } }
        if let terrain = d.analysis?.terrain, terrain.count > 1 {
            Later(milliseconds: 860) { GroundChapter(terrain: terrain, flat: d.analysis?.adjustedAvgMps, ride: ride, reading: reading) }
        }
        if story.stretches.count > 2 {
            Later(milliseconds: 980) { LinksChapter(key: "\(run.id) \(story.stretches.count)", stretches: story.stretches, ride: ride, reading: reading) }
        }
    }

    @ViewBuilder private var mapButton: some View {
        if let story, story.line.count > 1 {
            Button { mapping = true } label: { Row(icon: "map.fill", title: "Vedi sulla mappa", text: "Il percorso con i chilometri segnati") }.buttonStyle(Press())
        }
    }

    private func next(_ tips: [RunDetail.Tip]) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("La prossima volta").font(.display(34)).accessibilityAddTraits(.isHeader)
            ForEach(tips.indices, id: \.self) { i in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text("\(i + 1)").font(.display(28, .title2)).foregroundStyle(Color.hot2).frame(width: 18, alignment: .leading)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(tips[i].title).font(.headline)
                        Text(tips[i].text).font(.subheadline).foregroundStyle(.white.opacity(0.82))
                    }
                }
            }
        }
        .foregroundStyle(.white)
        .padding(20).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.ink, in: .rect(cornerRadius: 26))
    }

    private var chart: some View {
        Card(spacing: 12) {
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(Metric.allCases.filter { tracks[$0] != nil }) { m in
                        Button { scrub.move(nil); metric = m } label: {
                            Text(m.title(ride)).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 44)
                                .foregroundStyle(m == metric ? Color.white : .ink)
                                .background(m == metric ? Color.ink : .paper, in: .capsule)
                        }
                        .buttonStyle(Press(scale: 0.94)).accessibilityAddTraits(m == metric ? .isSelected : [])
                    }
                }
            }
            .scrollIndicators(.hidden).scrollClipDisabled()
            if let track = tracks[metric] { plot(track) }
        }
    }

    @ViewBuilder private func plot(_ track: Track) -> some View {
        Readout(metric: metric, track: track, ride: ride, scrub: scrub)
        Plot(metric: metric, track: track, flat: metric == .pace ? story?.flat : nil, ride: ride, end: max(run.km, track.points.last?.km ?? 0), scrub: scrub).equatable()
            .frame(height: 210)
            .id(metric)
            .transition(.opacity)
            .animation(still ? nil : .easeOut(duration: 0.25), value: metric)
            .accessibilityLabel("\(metric.title(ride)) lungo la corsa, media \(metric.text(track.mean, ride)) \(metric.unit(ride))")
        if metric == .pace, story?.flat != nil {
            HStack(spacing: 8) {
                Capsule().fill(Color(hex: 0xb4b4c0)).frame(width: 18, height: 3)
                Text("in piano, a parità di sforzo")
            }
            .font(.footnote).foregroundStyle(Color.muted).accessibilityHidden(true)
        }
        if route != nil {
            HStack(spacing: 8) {
                Text(metric.legend.low)
                Capsule().fill(LinearGradient(colors: [Color(hex: 0xfff3a0), .hot], startPoint: .leading, endPoint: .trailing))
                    .overlay(Capsule().stroke(Color.rule)).frame(width: 64, height: 8)
                Text(metric.legend.high)
                Spacer()
                Text("sul percorso")
            }
            .font(.footnote).foregroundStyle(Color.muted).accessibilityHidden(true)
        }
    }

    private func note(_ note: RunDetail.Note) -> some View {
        let (icon, color): (String, Color) = switch note.tone {
        case "good": ("checkmark.circle.fill", Color(hex: 0x1d8a5a))
        case "watch": ("exclamationmark.triangle.fill", .hotText)
        default: ("info.circle.fill", .muted)
        }
        return HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon).foregroundStyle(color).font(.title3)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline) {
                    Text(note.title).font(.headline)
                    Spacer(minLength: 4)
                    if let value = note.value { Text(value).font(.displayBold(24, .title3)).fixedSize() }
                }
                Text(note.text).font(.subheadline).foregroundStyle(Color.muted)
                if let span = note.span, span.count == 2 { Text(stretchName(span[0], span[1]).capitalizedFirst).font(.footnote.weight(.semibold)).padding(.top, 2) }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Il valore sotto il dito, o la media.
private struct Readout: View {
    let metric: Metric
    let track: Track
    let ride: Bool
    let scrub: Scrub

    var body: some View {
        let point = scrub.km.flatMap(track.near)
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(metric.text(point?.value ?? track.mean, ride)).font(.display(46)).monospacedDigit()
                Text(metric.unit(ride)).font(.subheadline).foregroundStyle(Color.muted)
                Spacer()
                Text(point.map { "al km \(Format.km($0.km))" } ?? (metric == .climb ? "quota media" : "media")).font(.subheadline).foregroundStyle(Color.muted)
            }
            Text("Da \(metric.text(track.low, ride)) a \(metric.text(track.high, ride))").font(.footnote.monospacedDigit()).foregroundStyle(Color.muted)
        }
    }
}

/// Il grafico. Centinaia di segni: si costruisce una volta per misura, il dito ci passa sopra senza rifarlo.
private struct Plot: View, Equatable {
    let metric: Metric
    let track: Track
    let flat: Track?
    let ride: Bool
    let end: Double
    let scrub: Scrub

    nonisolated static func == (a: Plot, b: Plot) -> Bool {
        a.metric == b.metric && a.end == b.end && a.track.points.count == b.track.points.count && a.track.mean == b.track.mean && a.flat?.mean == b.flat?.mean
    }

    private var pad: Double { max((track.high - track.low) * 0.12, metric == .pace ? 0.1 : metric == .stride ? 0.02 : 3) }
    // Ci deve stare anche la linea "in piano": tagliata sul bordo sembrerebbe piatta
    private var floor: Double { max(0, min(track.low, flat?.low ?? track.low) - pad) }
    private var top: Double { max(track.high, flat?.high ?? track.high) + pad }

    var body: some View {
        let floor = floor, top = top, scrub = scrub
        Chart {
            if let flat {
                ForEach(flat.points) { p in
                    LineMark(x: .value("km", p.km), y: .value("in piano", min(max(p.value, floor), top)), series: .value("tratto", "piano \(p.piece)"))
                        .foregroundStyle(Color(hex: 0xb4b4c0)).lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round)).interpolationMethod(.monotone)
                }
            }
            ForEach(track.points) { p in
                // Chi si ferma finisce sul bordo, non fuori dal grafico
                let y = max(p.value, floor)
                AreaMark(x: .value("km", p.km), yStart: .value("base", floor), yEnd: .value(metric.rawValue, y), series: .value("tratto", "\(p.piece)"))
                    .foregroundStyle(LinearGradient(colors: [metric.color.opacity(0.26), metric.color.opacity(0.02)], startPoint: .top, endPoint: .bottom))
                    .interpolationMethod(.monotone)
                LineMark(x: .value("km", p.km), y: .value(metric.rawValue, y), series: .value("tratto", "\(p.piece)"))
                    .foregroundStyle(metric.color).lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .interpolationMethod(.monotone)
            }
        }
        .chartXScale(domain: 0...end, range: .plotDimension(endPadding: 10))
        .chartYScale(domain: floor...top)
        .chartXSelection(value: Binding(get: { scrub.last }, set: { scrub.move($0) }))
        .chartXAxis { AxisMarks(values: .automatic(desiredCount: 5)) { v in AxisValueLabel { if let km = v.as(Double.self) { Text(Format.km(km)) } } } }
        .chartYAxis {
            AxisMarks(position: .leading, values: metric.ticks(floor, top, ride)) { v in
                AxisGridLine().foregroundStyle(Color.rule)
                AxisValueLabel { if let y = v.as(Double.self) { Text(metric.text(y, ride)) } }
            }
        }
        .chartOverlay { proxy in
            Pointer(proxy: proxy, track: track, floor: floor, color: metric.color, scrub: scrub).allowsHitTesting(false)
        }
    }
}

private struct Pointer: View {
    let proxy: ChartProxy
    let track: Track
    let floor: Double
    let color: Color
    let scrub: Scrub

    var body: some View {
        GeometryReader { box in
            if let point = scrub.km.flatMap(track.near), let frame = proxy.plotFrame,
               let x = proxy.position(forX: point.km), let y = proxy.position(forY: max(point.value, floor)) {
                let area = box[frame]
                Rectangle().fill(Color.ink.opacity(0.35)).frame(width: 1, height: area.height).position(x: area.minX + x, y: area.midY)
                Circle().fill(color).stroke(.white, lineWidth: 2.5).frame(width: 12, height: 12).position(x: area.minX + x, y: area.minY + y)
            }
        }
    }
}

/// Cielo dell'ora in cui si è corso, che scende nel colore della terra: il testo bianco si legge sempre.
struct Sky: View {
    let light: Light
    var body: some View {
        let p = Palette.of(light)
        LinearGradient(stops: [
            .init(color: Color(mix(p.top, p.ground, 0.12)), location: 0),
            .init(color: Color(mix(p.m2, p.top, 0.45)), location: 0.42),
            .init(color: Color(p.hill), location: 0.74),
            .init(color: Color(p.ground), location: 1),
        ], startPoint: .top, endPoint: .bottom)
    }
}

struct PosterFile: Transferable {
    let draw: @MainActor @Sendable () -> Data?

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .png) { file in
            guard let data = await file.draw() else { throw CocoaError(.fileWriteUnknown) }
            return data
        }
    }
}

/// Cartolina verticale da condividere.
struct Poster: View {
    let run: Run
    let route: Route3D?

    @MainActor static func png(_ run: Run, _ route: Route3D?) -> Data? {
        route?.still = true
        let renderer = ImageRenderer(content: Poster(run: run, route: route))
        renderer.scale = 3
        return renderer.uiImage?.pngData()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Logo()
            Text(Dates.text(run.day, "EEEE d MMMM yyyy").capitalizedFirst).font(.system(size: 15, weight: .medium)).opacity(0.85).padding(.top, 2)
            if let route {
                Canvas { ctx, size in route.draw(ctx, size, at: Date()) }.frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Spacer()
            }
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(Format.km(run.km)).font(.custom("RunAsOneDisplay-Black", fixedSize: 150)).kerning(-4)
                Text("km").font(.custom("RunAsOneDisplay-Bold", fixedSize: 44))
            }
            .lineLimit(1).minimumScaleFactor(0.6)
            HStack(spacing: 24) {
                if let time = run.durationS { stat("Tempo", Format.clock(time)) }
                if run.onFoot, let pace = run.pace { stat("Passo", "\(Format.clock(pace)) /km") }
                if let climb = run.elevationGainM { stat("Salita", "\(Format.number(climb)) m") }
            }
        }
        .foregroundStyle(.white)
        .padding(28)
        .frame(width: 360, height: 640, alignment: .leading)
        .background { Sky(light: run.light) }
        .environment(\.dynamicTypeSize, .large)
    }
    private func stat(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label).font(.system(size: 13, weight: .medium)).opacity(0.8)
            Text(value).font(.custom("RunAsOneDisplay-Black", fixedSize: 34))
        }
    }
}
