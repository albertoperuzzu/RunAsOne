import Charts
import Observation
import SwiftUI

/// Punto toccato in un grafico. Vive fuori dalla pagina: toccare ridisegna solo il segno e la scheda sotto.
@Observable
final class Picked { var index: Int? }

/// Nuvola di punti con una linea, toccabile. Si costruisce una volta per `key`.
struct Scatter: View {
    struct Dot: Equatable { let x, y: Double; var color = Color(hex: 0xb4b4c0) }
    struct Scale {
        let low, high: Double
        let ticks: [Double]
        let text: (Double) -> String
    }
    let key: String
    let dots: [Dot]
    var line: [(x: Double, y: Double)] = []
    var lineColor = Color.ink
    var dashed = false
    let x, y: Scale
    let picked: Picked

    var body: some View {
        Field(key: key, dots: dots, line: line, lineColor: lineColor, dashed: dashed, x: x, y: y, picked: picked).equatable()
    }

    private struct Field: View, Equatable {
        let key: String
        let dots: [Dot]
        let line: [(x: Double, y: Double)]
        let lineColor: Color
        let dashed: Bool
        let x, y: Scale
        let picked: Picked

        nonisolated static func == (a: Field, b: Field) -> Bool { a.key == b.key }

        var body: some View {
            Chart {
                ForEach(dots.indices, id: \.self) { i in
                    PointMark(x: .value("x", dots[i].x), y: .value("y", dots[i].y)).symbolSize(dots.count > 120 ? 36 : 64).foregroundStyle(dots[i].color)
                }
                ForEach(line.indices, id: \.self) { i in
                    LineMark(x: .value("x", line[i].x), y: .value("y", line[i].y), series: .value("linea", 0)).foregroundStyle(lineColor)
                        .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round, dash: dashed ? [2, 7] : []))
                }
            }
            .chartXScale(domain: x.low...x.high).chartYScale(domain: y.low...y.high)
            .chartXAxis { AxisMarks(values: x.ticks) { v in AxisValueLabel { if let n = v.as(Double.self) { Text(x.text(n)) } } } }
            .chartYAxis {
                AxisMarks(position: .leading, values: y.ticks) { v in
                    AxisGridLine().foregroundStyle(Color.rule)
                    AxisValueLabel { if let n = v.as(Double.self) { Text(y.text(n)) } }
                }
            }
            .chartOverlay { proxy in
                GeometryReader { box in
                    if let frame = proxy.plotFrame {
                        let area = box[frame]
                        Color.clear.contentShape(.rect).onTapGesture { touch in
                            picked.index = near(CGPoint(x: touch.x - area.minX, y: touch.y - area.minY), proxy)
                        }
                        Mark(proxy: proxy, dots: dots, area: area, picked: picked).allowsHitTesting(false)
                    }
                }
            }
        }

        private func near(_ touch: CGPoint, _ proxy: ChartProxy) -> Int? {
            var best: Int?, least = 34.0 * 34
            for (i, dot) in dots.enumerated() {
                guard let px = proxy.position(forX: dot.x), let py = proxy.position(forY: dot.y) else { continue }
                let far = (px - touch.x) * (px - touch.x) + (py - touch.y) * (py - touch.y)
                if far < least { least = far; best = i }
            }
            return best
        }
    }

    private struct Mark: View {
        let proxy: ChartProxy
        let dots: [Dot]
        let area: CGRect
        let picked: Picked
        var body: some View {
            if let i = picked.index, dots.indices.contains(i), let x = proxy.position(forX: dots[i].x), let y = proxy.position(forY: dots[i].y) {
                Circle().fill(Color.ink).stroke(.white, lineWidth: 3).frame(width: 16, height: 16).position(x: area.minX + x, y: area.minY + y)
            }
        }
    }
}

/// Cosa influenza cosa: due misure a confronto e una terza nel colore. Prima la risposta in parole, poi il grafico.
struct LinkChart<Item>: View {
    let items: [Item]
    /// Cambia quando cambiano i dati.
    let key: String
    let measures: [Measure<Item>]
    let questions: [Question]
    /// "corse" oppure "tratti".
    let what, caution: String
    let name: (Item) -> String
    var open: ((Item) -> Void)?

    @State private var pick: Question?
    @State private var picked = Picked()

    private struct Plotted { let item: Item; let x, y: Double; let c: Double? }
    private var usable: [Measure<Item>] { measures.filter { m in items.lazy.filter { m.get($0) != nil }.prefix(3).count == 3 } }

    var body: some View {
        let usable = usable, ids = Set(usable.map(\.id)), asked = questions.filter { ids.contains($0.x) && ids.contains($0.y) }
        Card(spacing: 14) {
            if let choice = pick.flatMap({ ids.contains($0.x) && ids.contains($0.y) ? $0 : nil }) ?? asked.first,
               let x = usable.first(where: { $0.id == choice.x }), let y = usable.first(where: { $0.id == choice.y }) {
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        ForEach(asked) { q in
                            Button { choose(q) } label: {
                                Text(q.label).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 44)
                                    .foregroundStyle(q.id == choice.id ? Color.white : .ink).background(q.id == choice.id ? Color.ink : .paper, in: .capsule)
                            }
                            .buttonStyle(Press(scale: 0.94)).accessibilityAddTraits(q.id == choice.id ? .isSelected : [])
                        }
                    }
                }
                .scrollIndicators(.hidden).scrollClipDisabled()
                plot(x, y, usable.first { $0.id == choice.color }, choice)
                Divider()
                pickers(usable, choice)
            } else {
                Text("Servono almeno tre \(what) con due misure in comune.").font(.subheadline).foregroundStyle(Color.muted)
            }
        }
        .sensoryFeedback(.selection, trigger: pick)
    }

    private func choose(_ q: Question) {
        picked.index = nil
        pick = q
    }

    @ViewBuilder private func plot(_ x: Measure<Item>, _ y: Measure<Item>, _ c: Measure<Item>?, _ choice: Question) -> some View {
        let points = items.compactMap { item in
            x.get(item).flatMap { a in y.get(item).map { Plotted(item: item, x: a, y: $0, c: c?.get(item)) } }
        }
        if points.count < 3 {
            Text("Servono almeno tre \(what) con queste due misure insieme.").font(.subheadline).foregroundStyle(Color.muted)
        } else {
            let fit = Fit(points.map(\.x), points.map(\.y)), shades = points.compactMap(\.c), low = shades.min() ?? 0, high = shades.max() ?? 0
            let sx = scale(points.map(\.x), x, 4), sy = scale(points.map(\.y), y, 5)
            // Una misura "al contrario" si disegna col segno cambiato: in alto e a destra sta sempre il meglio
            let fx = x.invert ? -1.0 : 1, fy = y.invert ? -1.0 : 1
            VStack(alignment: .leading, spacing: 3) {
                Text(fit?.strength.rawValue ?? "Ancora troppo pochi dati").font(.title3.bold())
                if let fit, fit.strength != .none { Text("\(x.more), \(fit.r > 0 ? y.up : y.down).").font(.body) }
                Text("\(points.count) \(what). \(caution)").font(.footnote).foregroundStyle(Color.muted)
            }
            .accessibilityElement(children: .combine)
            HStack(spacing: 4) {
                Text("\(y.label) rispetto a \(x.label.lowercased())").font(.footnote.weight(.semibold))
                Spacer(minLength: 8)
            }
            Scatter(
                key: "\(key) \(x.id) \(y.id) \(c?.id ?? "")",
                dots: points.map { Scatter.Dot(x: $0.x * fx, y: $0.y * fy, color: shade($0.c, low, high, c)) },
                line: fit.flatMap { fit in
                    guard fit.strength != .none else { return nil }
                    return [points.map(\.x).min()!, points.map(\.x).max()!].map { ($0 * fx, (fit.intercept + fit.slope * $0) * fy) }.sorted { $0.0 < $1.0 }
                } ?? [],
                dashed: true, x: sx, y: sy, picked: picked
            )
            .frame(height: 270)
            .accessibilityLabel("\(y.label) e \(x.label), \(points.count) \(what)")
            if let c, high > low {
                HStack(spacing: 6) {
                    Text("\(c.label):").fontWeight(.semibold)
                    Text(c.format(low))
                    HStack(spacing: 2) { ForEach(0..<5, id: \.self) { RoundedRectangle(cornerRadius: 3).fill(Self.tint(c.color, $0)).frame(width: 14, height: 8) } }
                    Text(c.format(high))
                }
                .font(.caption).foregroundStyle(Color.muted).lineLimit(1).minimumScaleFactor(0.7).accessibilityHidden(true)
            }
            Detail(picked: picked, points: points, name: name, x: x, y: y, color: c, open: open)
        }
    }

    /// Si formattano data e misure solo per il punto toccato.
    private struct Detail: View {
        let picked: Picked
        let points: [Plotted]
        let name: (Item) -> String
        let x, y: Measure<Item>
        let color: Measure<Item>?
        let open: ((Item) -> Void)?

        private func values(_ point: Plotted) -> String {
            var lines = ["\(x.label): \(x.format(point.x))", "\(y.label): \(y.format(point.y))"]
            if let color, let value = point.c { lines.append("\(color.label): \(color.format(value))") }
            return lines.joined(separator: ", ")
        }

        var body: some View {
            if let i = picked.index, points.indices.contains(i) {
                let point = points[i]
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(name(point.item)).font(.subheadline.weight(.semibold))
                        Text(values(point)).font(.footnote).foregroundStyle(Color.muted)
                    }
                    Spacer(minLength: 0)
                    if let open { Button("Apri") { open(point.item) }.font(.subheadline.bold()).foregroundStyle(Color.hotText).frame(minWidth: 44, minHeight: 44) }
                }
                .padding(.horizontal, 14).padding(.vertical, 8).background(Color.paper, in: .rect(cornerRadius: 16))
            } else {
                Text("Tocca un punto per leggerlo.").font(.footnote).foregroundStyle(Color.muted)
            }
        }
    }

    private func pickers(_ usable: [Measure<Item>], _ now: Question) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Scegli tu le misure").font(.subheadline.weight(.semibold))
            menu("In verticale", usable.filter { $0.id != now.x }, now.y) { choose(Question(label: "", x: now.x, y: $0, color: now.color)) }
            menu("In orizzontale", usable.filter { $0.id != now.y }, now.x) { choose(Question(label: "", x: $0, y: now.y, color: now.color)) }
            menu("Colore dei punti", usable, now.color, none: true) { choose(Question(label: "", x: now.x, y: now.y, color: $0)) }
        }
    }
    private func menu(_ title: String, _ options: [Measure<Item>], _ now: String, none: Bool = false, _ set: @escaping (String) -> Void) -> some View {
        HStack {
            Text(title).font(.subheadline)
            Spacer()
            Picker(title, selection: Binding(get: { options.contains { $0.id == now } ? now : "" }, set: set)) {
                if none || !options.contains(where: { $0.id == now }) { Text("Nessuno").tag("") }
                ForEach(options) { Text($0.label).tag($0.id) }
            }
            .labelsHidden().tint(.hotText)
        }
        .frame(minHeight: 44)
    }

    private func scale(_ values: [Double], _ m: Measure<Item>, _ count: Int) -> Scatter.Scale {
        let lo = values.min()!, hi = values.max()!, pad = hi > lo ? (hi - lo) * 0.08 : 1, sign = m.invert ? -1.0 : 1
        let ticks = niceTicks(lo - pad, hi + pad, count, time: m.time), text = m.axis ?? m.format
        return .init(low: m.invert ? -(hi + pad) : lo - pad, high: m.invert ? -(lo - pad) : hi + pad, ticks: ticks.map { $0 * sign }, text: { text($0 * sign) })
    }
    /// Cinque toni della stessa tinta, dal valore più basso (chiaro) al più alto (scuro).
    private static func tint(_ hex: Int, _ step: Int) -> Color {
        let base = rgb(hex), white = RGB(255, 255, 255), black = RGB(0, 0, 0)
        return Color([mix(white, base, 0.38), mix(white, base, 0.68), base, mix(black, base, 0.74), mix(black, base, 0.46)][step])
    }
    private func shade(_ v: Double?, _ low: Double, _ high: Double, _ c: Measure<Item>?) -> Color {
        guard let v, let c, high > low else { return Color(hex: 0x6f6f7c) }
        return Self.tint(c.color, min(4, Int((v - low) / (high - low) * 5)))
    }
}
