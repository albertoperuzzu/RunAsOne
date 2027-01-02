import Observation
import SwiftUI

/// Percorso in 3D: si disegna, ruota da solo e si gira col dito. L'altezza del muro è la quota vera, se c'è.
final class Route3D {
    struct Point { var x, y: Double; var height = 0.0; var share = 0.0 }

    /// Colore di ogni punto, 0...1 tra `low` e `high`. Cambia con la misura scelta nel grafico.
    /// Vuoto: dall'inizio alla fine della corsa.
    var tint: [Double] = []
    var low = rgb(0xfff3a0), high = rgb(0xff4b2b)
    /// Punto segnato dal dito sul grafico, in frazione della distanza.
    var mark: Double?
    var still = false

    let points: [Point]
    private var rot = -0.5, spin = 0.22, p = 0.0
    private var lastDrag: Double?
    private var last: Date?

    /// Coordinate GPS in un quadrato da -1 a 1, nord in alto, al massimo circa 220 punti.
    init(lat: [Double], lng: [Double], altitude: [Double?]? = nil, distance: [Double]? = nil) {
        guard lat.count > 1, lat.count == lng.count else { points = []; return }
        let k = cos(lat[0] * .pi / 180), xs = lng.map { $0 * k }, ys = lat.map { -$0 }
        let x0 = xs.min()!, x1 = xs.max()!, y0 = ys.min()!, y1 = ys.max()!, half = max(max(x1 - x0, y1 - y0) / 2, 1e-7)
        let heights = altitude?.compactMap { $0 } ?? [], floor = heights.min() ?? 0
        // Sotto i 40 m di dislivello il rilievo resta basso: in pianura non si disegnano montagne
        let range = max((heights.max() ?? 0) - floor, 40)
        let total = max(distance?.last ?? Double(lat.count - 1), 1e-7), every = max(1, lat.count / 220)
        var known = floor
        points = lat.indices.filter { $0 % every == 0 || $0 == lat.count - 1 }.map { i in
            if let altitude, altitude.indices.contains(i), let value = altitude[i] { known = value }
            return Point(x: (xs[i] - (x0 + x1) / 2) / half, y: (ys[i] - (y0 + y1) / 2) / half,
                         height: (known - floor) / range, share: (distance?[i] ?? Double(i)) / total)
        }
    }

    func drag(_ x: Double) {
        if let lastDrag {
            let d = (x - lastDrag) * 0.011
            rot -= d
            spin = clamp(-d * 40, -5, 5)
        }
        lastDrag = x
    }
    func drop() { lastDrag = nil }
    func replay() { p = 0 }
    func finish() { p = 1 }

    func draw(_ ctx: GraphicsContext, _ size: CGSize, at now: Date) {
        let dt = min(max(now.timeIntervalSince(last ?? now), 0), 0.05), W = size.width, H = size.height
        last = now
        p = still ? 1 : min(1, p + dt / 2.6)
        if lastDrag == nil {
            spin += ((still ? 0 : 0.22) - spin) * (1 - exp(-dt * 1.6))
            rot += spin * dt
        }
        let radius = min(W * 0.41, H * 0.6), cs = cos(rot), sn = sin(rot), wall = 12.0, relief = min(H * 0.2, 54)
        func place(_ x: Double, _ y: Double, _ z: Double) -> (p: CGPoint, depth: Double) {
            let X = x * cs - y * sn, Y = x * sn + y * cs, k = 1 / (1 - Y * 0.24)
            return (CGPoint(x: W / 2 + X * radius * k, y: H * 0.58 + Y * radius * 0.5 * k - z * k), Y)
        }
        for i in -5...5 {
            for j in -5...5 {
                let r = hypot(Double(i), Double(j)) / 5
                guard r <= 1.05 else { continue }
                let q = place(Double(i) * 0.27, Double(j) * 0.27, 0).p
                ctx.fill(Path(ellipseIn: CGRect(x: q.x - 1.3, y: q.y - 1.3, width: 2.6, height: 2.6)),
                         with: .color(.white.opacity(0.24 * (1.1 - r))))
            }
        }
        guard points.count > 1 else { return }
        let n = points.count - 1, shown = max(1, Int((Double(n) * (1 - pow(1 - p, 2.2))).rounded()))
        let ground = points.map { place($0.x, $0.y, 0) }, top = points.map { place($0.x, $0.y, wall + $0.height * relief).p }
        let order = (0..<shown).sorted { ground[$0].depth + ground[$0 + 1].depth < ground[$1].depth + ground[$1 + 1].depth }
        for i in order {
            let color = mix(low, high, clamp(tint.count == points.count ? tint[i] : Double(i) / Double(n)))
            var side = Path()
            side.addLines([ground[i].p, ground[i + 1].p, top[i + 1], top[i]])
            ctx.fill(side, with: .color(Color(color, 0.32)))
            var edge = Path()
            edge.addLines([top[i], top[i + 1]])
            ctx.stroke(edge, with: .color(Color(color)), style: StrokeStyle(lineWidth: 4, lineCap: .round))
        }
        func dot(_ c: CGPoint, _ r: Double, _ color: Color) {
            ctx.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)), with: .color(color))
        }
        let end = mark.map { m in top[points.firstIndex { $0.share >= m } ?? n] } ?? top[shown]
        let pulse = (now.timeIntervalSinceReferenceDate / 0.9).truncatingRemainder(dividingBy: 1)
        if !still { dot(end, 7 + pulse * 13, .white.opacity(0.4 * (1 - pulse))) }
        dot(end, mark == nil ? 6.5 : 9, .white)
        dot(end, mark == nil ? 3.4 : 5.5, Color(high))
    }
}

/// Il punto scelto sul grafico. Vive fuori dalla pagina: spostare il dito ridisegna solo chi lo segue.
@Observable
final class Scrub {
    private(set) var km: Double?
    /// Lo stesso valore per chi lo scrive soltanto.
    @ObservationIgnored private(set) var last: Double?
    func move(_ to: Double?) {
        last = to
        if km != to { km = to }
    }
}

/// Un fotogramma ogni sessantesimo; la metà quando si risparmia batteria o il telefono scotta.
enum Motion {
    static var frame: Double {
        let info = ProcessInfo.processInfo
        return info.isLowPowerModeEnabled || info.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue ? 1.0 / 30 : 1.0 / 60
    }
}

struct RouteView: View {
    let route: Route3D
    /// Il dito sul grafico, e quanto è lunga la corsa.
    var scrub: Scrub?
    var km = 1.0
    var tint: [Double] = []
    var high = rgb(0xff4b2b)
    var hidden = false
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var onScreen = true
    /// Con "riduci movimento" la vista si ridisegna solo quando la si gira.
    @State private var turns = 0

    var body: some View {
        let mark = scrub?.km.map { $0 / max(km, 0.01) }
        TimelineView(.animation(minimumInterval: Motion.frame, paused: still || hidden || !onScreen || phase != .active)) { time in
            Canvas { ctx, size in
                _ = turns
                route.still = still
                route.mark = mark
                route.high = high
                if route.tint != tint { route.tint = tint }
                route.draw(ctx, size, at: time.date)
            }
        }
        .contentShape(.rect)
        // Il gesto parte solo in orizzontale: in verticale la pagina deve scorrere
        .gesture(DragGesture(minimumDistance: 14)
            .onChanged { route.drag($0.location.x); turns += 1 }
            .onEnded { _ in route.drop() })
        .onAppear { onScreen = true }
        .onDisappear { onScreen = false }
        .accessibilityElement()
        .accessibilityLabel("Percorso in 3D")
    }
}

/// Miniatura della forma del percorso.
struct RouteGlyph: View, Equatable {
    let points: [[Double]]?
    let seed: Int
    private static let tiles = [(0xc4566f, 0x3a2a6e), (0x2f8287, 0x0e3d42), (0xf08d62, 0xa5607f), (0x1673bd, 0x0e3d42)]

    var body: some View {
        let tile = Self.tiles[abs(seed) % Self.tiles.count]
        Canvas { ctx, size in
            let style = StrokeStyle(lineWidth: 3.6, lineCap: .round, lineJoin: .round)
            let s = size.width / 76
            var line = Path()
            if let points, points.count > 1, points.allSatisfy({ $0.count == 2 }) {
                let route = Route3D(lat: points.map { $0[0] }, lng: points.map { $0[1] })
                line.addLines(route.points.map { CGPoint(x: ($0.x * 23 + 38) * s, y: ($0.y * 23 + 38) * s) })
                ctx.stroke(line, with: .color(Color(hex: 0xffe14d)), style: style)
            } else {
                line.move(to: CGPoint(x: 20 * s, y: 50 * s))
                line.addCurve(to: CGPoint(x: 38 * s, y: 36 * s), control1: CGPoint(x: 28 * s, y: 30 * s), control2: CGPoint(x: 32 * s, y: 46 * s))
                line.addCurve(to: CGPoint(x: 56 * s, y: 26 * s), control1: CGPoint(x: 44 * s, y: 26 * s), control2: CGPoint(x: 48 * s, y: 22 * s))
                ctx.stroke(line, with: .color(.white.opacity(0.55)), style: StrokeStyle(lineWidth: 3.6, lineCap: .round, dash: [1, 8]))
            }
        }
        .frame(width: 76, height: 76)
        .background(RadialGradient(colors: [Color(hex: tile.0), Color(hex: tile.1)], center: .init(x: 0.6, y: 0.2), startRadius: 0, endRadius: 76))
        .clipShape(.rect(cornerRadius: 18))
        .accessibilityHidden(true)
    }
}
