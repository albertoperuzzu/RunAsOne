import Charts
import SwiftUI
import UniformTypeIdentifiers

/// Misure della corsa. Colori uguali all'analisi del sito (frontend/src/analysis/ui.tsx).
enum Metric: String, CaseIterable, Identifiable {
    case pace = "Passo", heart = "Battito", power = "Potenza", climb = "Quota", cadence = "Cadenza"
    var id: Self { self }

    var color: Color {
        switch self {
        case .pace: Color(hex: 0x1673bd)
        case .heart: Color(hex: 0xc9245f)
        case .power: Color(hex: 0x6d3fc4)
        case .climb: Color(hex: 0x2f8287)
        case .cadence: Color(hex: 0xa8650c)
        }
    }
    var unit: String {
        switch self {
        case .pace: "al km"
        case .heart: "bpm"
        case .power: "watt"
        case .climb: "m"
        case .cadence: "passi al minuto"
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
        }
    }
    func text(_ v: Double) -> String { self == .pace ? (v > 0.3 ? Format.clock(1000 / v) : "fermo") : Format.number(v) }
}

/// Una misura lungo la corsa, ridotta a circa 150 punti.
struct Track {
    struct Point: Identifiable { let id: Int; let km, value: Double; let piece: Int }
    let points: [Point]
    let low, high, mean: Double

    init?(_ metric: Metric, _ s: RunDetail.Streams) {
        guard let raw = metric.values(s), let first = s.distanceM.first, let last = s.distanceM.last, last - first > 100 else { return nil }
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
    let tracks: [Metric: Track]
    let route: Route3D?

    static func read(_ data: Data, _ simple: [[Double]]?) async throws -> RunStory {
        let detail = try Cache.decoder.decode(RunDetail.self, from: data)
        var tracks: [Metric: Track] = [:]
        if let s = detail.streams { for metric in Metric.allCases { tracks[metric] = Track(metric, s) } }
        return RunStory(detail: detail, tracks: tracks, route: route(detail, simple))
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

    @State private var detail: RunDetail?
    @State private var route: Route3D?
    @State private var tracks: [Metric: Track] = [:]
    @State private var metric = Metric.pace
    @State private var scrub = Scrub()
    @State private var error: String?
    @State private var heroGone = false
    @State private var saving = false

    private var shown: Run { detail?.activity ?? run }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                hero
                Sheet {
                    if let detail { sections(detail) } else if let error {
                        Card(spacing: 6) {
                            Text("Non si carica").font(.display(34))
                            Text(error).foregroundStyle(Color.muted)
                            Button("Riprova") { Task { await load() } }.font(.headline).frame(minHeight: 44)
                        }
                    } else {
                        ProgressView().frame(maxWidth: .infinity, minHeight: 200)
                    }
                }
            }
        }
        .ignoresSafeArea(edges: .top)
        .background(Color.paper.ignoresSafeArea())
        .clearTop(!heroGone)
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
        .task { await load() }
        .sensoryFeedback(.selection, trigger: metric)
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
        detail = fresh.detail
        tracks = fresh.tracks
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

    @ViewBuilder private func sections(_ d: RunDetail) -> some View {
        if !tracks.isEmpty { chart }
        if let reason = d.streamsError {
            Card(spacing: 4) {
                Text("Solo il riepilogo").font(.headline)
                Text(reason).font(.subheadline).foregroundStyle(Color.muted)
            }
        }
        if let notes = d.analysis?.notes, !notes.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle("Com'è andata")
                Card(spacing: 18) { ForEach(notes, id: \.self) { note($0) } }
            }
        }
        if let tips = d.analysis?.improve, !tips.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Text("La prossima volta").font(.display(40)).accessibilityAddTraits(.isHeader)
                ForEach(tips, id: \.self) { tip in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(tip.title).font(.headline)
                        Text(tip.text).font(.subheadline).foregroundStyle(.white.opacity(0.82))
                    }
                }
            }
            .foregroundStyle(.white)
            .padding(20).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.ink, in: .rect(cornerRadius: 26))
        }
        if run.onFoot, d.splits.count > 1 { splits(d.splits) }
        if run.onFoot, !d.bestEfforts.isEmpty { efforts(d.bestEfforts) }
    }

    private var chart: some View {
        Card(spacing: 12) {
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(Metric.allCases.filter { tracks[$0] != nil }) { m in
                        Button { scrub.move(nil); metric = m } label: {
                            Text(m.rawValue).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 44)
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
        Readout(metric: metric, track: track, scrub: scrub)
        Plot(metric: metric, track: track, end: max(run.km, track.points.last?.km ?? 0), scrub: scrub).equatable()
            .frame(height: 190)
            .id(metric)
            .transition(.opacity)
            .animation(still ? nil : .easeOut(duration: 0.25), value: metric)
            .accessibilityLabel("\(metric.rawValue) lungo la corsa, media \(metric.text(track.mean)) \(metric.unit)")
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
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func splits(_ splits: [RunDetail.Split]) -> some View {
        // L'ultimo pezzo può essere corto: non può vincere
        let fastest = splits.filter { $0.distanceM > 900 }.min { $0.paceSKm < $1.paceSKm }
        let best = splits.map(\.paceSKm).min() ?? 1
        return VStack(alignment: .leading, spacing: 10) {
            SectionTitle("Km per km")
            Card(spacing: 6) {
                ForEach(splits) { s in
                    HStack(spacing: 10) {
                        Text(s.distanceM > 995 ? "\(s.index)" : Format.number(s.distanceM / 1000, 2)).font(.subheadline.monospacedDigit())
                            .foregroundStyle(Color.muted).frame(width: 34, alignment: .leading)
                        GeometryReader { box in
                            RoundedRectangle(cornerRadius: 8).fill(Metric.pace.color.opacity(s.id == fastest?.id ? 1 : 0.72))
                                .frame(width: max(64, box.size.width * best / s.paceSKm))
                                .overlay(alignment: .leading) {
                                    Text(Format.clock(s.paceSKm)).font(.custom("RunAsOneDisplay-Bold", fixedSize: 20)).foregroundStyle(.white).padding(.leading, 10)
                                }
                                .overlay(alignment: .trailing) {
                                    if s.id == fastest?.id { Image(systemName: "bolt.fill").font(.footnote).foregroundStyle(.white).padding(.trailing, 10) }
                                }
                        }
                        .frame(height: 30)
                        if let hr = s.avgHr {
                            HStack(spacing: 3) {
                                Image(systemName: "heart.fill").font(.caption2).foregroundStyle(Metric.heart.color)
                                Text(Format.number(hr)).font(.subheadline.monospacedDigit())
                            }
                            .frame(width: 52, alignment: .trailing)
                        }
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Chilometro \(s.index), \(Format.spoken(s.paceSKm)) al chilometro\(s.avgHr.map { ", \(Format.number($0)) battiti" } ?? "")\(s.id == fastest?.id ? ", il più veloce" : "")")
                }
            }
        }
    }

    private func efforts(_ efforts: [RunDetail.Effort]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("I tratti più veloci")
            Card(spacing: 0) {
                ForEach(efforts) { e in
                    HStack(alignment: .firstTextBaseline) {
                        Text(name(e.distanceM)).font(.headline)
                        Spacer()
                        Text("\(Format.clock(e.paceSKm)) al km").font(.subheadline).foregroundStyle(Color.muted)
                        Text(Format.clock(e.durationS)).font(.display(30, .title2)).frame(minWidth: 76, alignment: .trailing)
                    }
                    .padding(.vertical, 8)
                    .accessibilityElement(children: .combine)
                    if e.id != efforts.last?.id { Divider() }
                }
            }
        }
    }
    private func name(_ metres: Double) -> String {
        switch metres {
        case 21097.5: "Mezza maratona"
        case 42195: "Maratona"
        case ..<1000: "\(Format.number(metres)) m"
        default: "\(Format.number(metres / 1000)) km"
        }
    }
}

/// Il valore sotto il dito, o la media.
private struct Readout: View {
    let metric: Metric
    let track: Track
    let scrub: Scrub

    var body: some View {
        let point = scrub.km.flatMap(track.near)
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(metric.text(point?.value ?? track.mean)).font(.display(46)).monospacedDigit()
            Text(metric.unit).font(.subheadline).foregroundStyle(Color.muted)
            Spacer()
            Text(point.map { "al km \(Format.km($0.km))" } ?? (metric == .climb ? "quota media" : "media")).font(.subheadline).foregroundStyle(Color.muted)
        }
    }
}

/// Il grafico. Centinaia di segni: si costruisce una volta per misura, il dito ci passa sopra senza rifarlo.
private struct Plot: View, Equatable {
    let metric: Metric
    let track: Track
    let end: Double
    let scrub: Scrub

    nonisolated static func == (a: Plot, b: Plot) -> Bool {
        a.metric == b.metric && a.end == b.end && a.track.points.count == b.track.points.count && a.track.mean == b.track.mean
    }

    private var pad: Double { max((track.high - track.low) * 0.12, metric == .pace ? 0.1 : 3) }
    private var floor: Double { max(0, track.low - pad) }

    var body: some View {
        let floor = floor, scrub = scrub
        Chart(track.points) { p in
            // Chi si ferma finisce sul bordo, non fuori dal grafico
            let y = max(p.value, floor)
            AreaMark(x: .value("km", p.km), yStart: .value("base", floor), yEnd: .value(metric.rawValue, y), series: .value("tratto", p.piece))
                .foregroundStyle(LinearGradient(colors: [metric.color.opacity(0.26), metric.color.opacity(0.02)], startPoint: .top, endPoint: .bottom))
                .interpolationMethod(.monotone)
            LineMark(x: .value("km", p.km), y: .value(metric.rawValue, y), series: .value("tratto", p.piece))
                .foregroundStyle(metric.color).lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                .interpolationMethod(.monotone)
        }
        .chartXScale(domain: 0...end, range: .plotDimension(endPadding: 10))
        .chartYScale(domain: floor...(track.high + pad))
        .chartXSelection(value: Binding(get: { scrub.last }, set: { scrub.move($0) }))
        .chartXAxis { AxisMarks(values: .automatic(desiredCount: 5)) { v in AxisValueLabel { if let km = v.as(Double.self) { Text(Format.km(km)) } } } }
        .chartYAxis {
            AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { v in
                AxisGridLine().foregroundStyle(Color.rule)
                AxisValueLabel { if let y = v.as(Double.self) { Text(metric.text(y)) } }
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
