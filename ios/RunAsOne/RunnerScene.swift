import SwiftUI

/// Scena illustrata: paesaggio che scorre, luce che segue l'ora, squadra che corre.
/// È la stessa del sito (frontend/src/design/scene.ts): se cambia una, va cambiata anche l'altra.

enum Light: String { case alba, mattina, tramonto, notte }

struct Palette {
    var top, mid, low, sun, m1, m2, m3, hill, tree, road, ground, cloud, tint: RGB
    /// Sole: posizione in frazione della scena. Notte 0...1. warm: quanta luce ambiente sui personaggi.
    var sx, sy, night, warm: Double

    static func of(_ light: Light) -> Palette {
        switch light {
        case .alba: Palette(
            top: rgb(0x2c4f8f), mid: rgb(0xe98a74), low: rgb(0xffd6a3), sun: rgb(0xfff0cf), m1: rgb(0xd79a93),
            m2: rgb(0xa56f86), m3: rgb(0x6d4f7b), hill: rgb(0x46406f), tree: rgb(0x2f2f59), road: rgb(0xc98d83),
            ground: rgb(0x25264c), cloud: rgb(0xffd9c7), tint: rgb(0xffb38a), sx: 0.66, sy: 0.6, night: 0, warm: 0.22)
        case .mattina: Palette(
            top: rgb(0x1673bd), mid: rgb(0x79c7e6), low: rgb(0xfff0c2), sun: rgb(0xfffbe6), m1: rgb(0xa3cbd9),
            m2: rgb(0x5fa3b4), m3: rgb(0x2f8287), hill: rgb(0x1f6b66), tree: rgb(0x12504f), road: rgb(0xf0cf96),
            ground: rgb(0x0e3d42), cloud: rgb(0xffffff), tint: rgb(0xfff3cf), sx: 0.78, sy: 0.43, night: 0, warm: 0.06)
        case .tramonto: Palette(
            top: rgb(0x3a2a6e), mid: rgb(0xe2525f), low: rgb(0xffb45e), sun: rgb(0xffe9a8), m1: rgb(0xc4566f),
            m2: rgb(0x8b3d68), m3: rgb(0x5b2d5d), hill: rgb(0x3d2350), tree: rgb(0x291a40), road: rgb(0xd97a63),
            ground: rgb(0x1f1436), cloud: rgb(0xff9d86), tint: rgb(0xff7d55), sx: 0.3, sy: 0.62, night: 0.12, warm: 0.28)
        case .notte: Palette(
            top: rgb(0x060a22), mid: rgb(0x13224f), low: rgb(0x33528f), sun: rgb(0xf6f1da), m1: rgb(0x2c4179),
            m2: rgb(0x203163), m3: rgb(0x17254f), hill: rgb(0x111c40), tree: rgb(0x0b1432), road: rgb(0x33466f),
            ground: rgb(0x080f27), cloud: rgb(0x2b3f73), tint: rgb(0x3c5aa8), sx: 0.8, sy: 0.46, night: 1, warm: 0.42)
        }
    }

    func blended(_ b: Palette, _ t: Double) -> Palette {
        func n(_ x: Double, _ y: Double) -> Double { x + (y - x) * t }
        return Palette(
            top: mix(top, b.top, t), mid: mix(mid, b.mid, t), low: mix(low, b.low, t), sun: mix(sun, b.sun, t),
            m1: mix(m1, b.m1, t), m2: mix(m2, b.m2, t), m3: mix(m3, b.m3, t), hill: mix(hill, b.hill, t),
            tree: mix(tree, b.tree, t), road: mix(road, b.road, t), ground: mix(ground, b.ground, t),
            cloud: mix(cloud, b.cloud, t), tint: mix(tint, b.tint, t),
            sx: n(sx, b.sx), sy: n(sy, b.sy), night: n(night, b.night), warm: n(warm, b.warm))
    }
}

// MARK: - Personaggi

/// Ogni persona ha sempre lo stesso aspetto, ricavato dal suo id: uguale nell'app e sul sito.
struct Look {
    enum Style { case coda, ricci, corti, cap, bun }
    let skin, hair, top, short, shoe, cap: RGB
    let style: Style
    let long: Bool
    let h: Double

    private static let skins = [0xe9a986, 0x8a5438, 0xf0bd97, 0xd99a70, 0xf3c6a5, 0xb97a53]
    private static let hairs = [0x3a1f1a, 0x1c1213, 0x6b3f22, 0xc9c4bd, 0xd8893b, 0x2a2226]
    private static let tops = [0xff4b2b, 0xffc531, 0x15b8c9, 0xf4f1ea, 0x7a5cff, 0x2bd48f, 0xff7fae]
    private static let shorts = [0x1b1b2a, 0x5a2a7a, 0x20345e, 0xe0315c, 0x17172a]
    private static let shoes = [0xffe14d, 0xffffff, 0xff6a3d, 0x2bd48f, 0xff8fb0]
    private static let backs = [0xffd2c2, 0xffe6a3, 0xc4ecf0, 0xf8c6d3, 0xdad1ff, 0xcdeedd, 0xffd9e8]
    private static let styles: [Style] = [.coda, .ricci, .corti, .cap, .bun]
    private static let heights = [1, 0.98, 1.08, 1.05, 0.96]

    init(id: Int) {
        let n = max(0, id - 1), turn = n / 5
        func at<T>(_ list: [T], _ shift: Int = 0) -> T { list[(n + turn * shift) % list.count] }
        skin = rgb(at(Self.skins, 1)); hair = rgb(at(Self.hairs, 2)); top = rgb(at(Self.tops))
        short = rgb(at(Self.shorts, 3)); shoe = rgb(at(Self.shoes, 2)); cap = rgb(at(Self.shorts, 3))
        style = at(Self.styles, 1); long = n % 3 == 1; h = at(Self.heights, 2)
    }

    static func background(_ id: Int) -> RGB { rgb(backs[max(0, id - 1) % backs.count]) }
}

private typealias Tone = (RGB) -> RGB
private let rad = Double.pi / 180

// Ciclo di corsa: angoli chiave (gradi) lungo la falcata, 0 = appoggio
private let thigh: [(Double, Double)] = [(0, 30), (0.15, 8), (0.35, -24), (0.5, -10), (0.65, 22), (0.8, 52), (0.9, 44)]
private let knee: [(Double, Double)] = [(0, 14), (0.15, 36), (0.35, 16), (0.5, 72), (0.65, 108), (0.8, 82), (0.9, 32)]
private let foot: [(Double, Double)] = [(0, 14), (0.15, 0), (0.35, -52), (0.5, -86), (0.65, -70), (0.8, -18), (0.9, 8)]

private func angle(_ keys: [(Double, Double)], _ phase: Double) -> Double {
    let p = phase - phase.rounded(.down), n = keys.count
    var i = n - 1
    while keys[i].0 > p { i -= 1 }
    func at(_ j: Int) -> (Double, Double) {
        let wrap = j < 0 ? -1 : j / n, k = keys[((j % n) + n) % n]
        return (k.0 + Double(wrap), k.1)
    }
    let p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
    let h = p2.0 - p1.0, t = (p - p1.0) / h
    let m1 = (p2.1 - p0.1) / (p2.0 - p0.0) * h, m2 = (p3.1 - p1.1) / (p3.0 - p1.0) * h
    let t2 = t * t, t3 = t2 * t
    let a = (2 * t3 - 3 * t2 + 1) * p1.1 + (t3 - 2 * t2 + t) * m1
    return a + (3 * t2 - 2 * t3) * p2.1 + (t3 - t2) * m2
}

private func step(_ o: CGPoint, _ length: Double, _ degrees: Double) -> CGPoint {
    CGPoint(x: o.x + length * sin(degrees * rad), y: o.y + length * cos(degrees * rad))
}

/// Testa di profilo, rivolta a destra. Raggio circa 7.
private func head(_ g: inout Pen, _ look: Look, _ tone: Tone, swing: Double) {
    let skin = tone(look.skin), hair = tone(look.hair), dark = tone(mix(look.skin, RGB(60, 20, 30), 0.28))
    let ink = tone(RGB(35, 22, 30))
    switch look.style {
    case .coda:
        g.begin()
        g.move(-4, -5)
        g.curve(-11, -9 - swing, -17, -3 - swing * 2, -19, 5 - swing * 3)
        g.curve(-15, 2 - swing * 2, -11, 1 - swing, -5, 1)
        g.fill(hair)
    case .bun:
        g.begin(); g.circle(-7.6, -7 - swing * 0.3, 3.9); g.fill(hair)
    case .ricci:
        for (x, y, r) in [(-6.0, -4.0, 5.6), (-3, -9, 5.4), (3, -9.5, 4.4), (-8, 1, 4.6), (-6, 5, 3.6)] {
            g.begin(); g.circle(x, y - swing * 0.25, r); g.fill(hair)
        }
    default: break
    }
    g.begin()
    g.move(-6.6, -1)
    g.curve(-6.8, -9.6, 5.6, -10.4, 6.2, -3.2)
    g.line(6.3, -1.6)
    g.quad(8.7, 0.9, 8.1, 1.7)
    g.quad(6.9, 2.1, 6.6, 2.4)
    g.quad(7, 7.4, 3.2, 7.8)
    g.quad(-1, 7.9, -3.4, 4.2)
    g.quad(-6.2, 3, -6.6, -1)
    g.fill(skin)
    g.begin(); g.ellipse(4.2, -1.4, 0.75, 1.15); g.fill(ink)
    g.begin(); g.arc(4, 3.3, 1.9, 0.25, 1.5); g.stroke(ink, 0.75, width: 0.7)
    g.begin()
    if look.style == .cap {
        g.move(-6.9, 1.6)
        g.quad(-7.8, -5, -5, -6)
        g.line(-2, -4)
        g.line(-3.2, 1.4)
        g.fill(hair)
        g.begin()
        g.move(-7.1, -3.6)
        g.curve(-7, -11.6, 5.4, -11.8, 6.2, -4.6)
        g.line(11.6, -3.4)
        g.quad(11.4, -2.4, 9.6, -2.5)
        g.line(-7.1, -3.2)
        g.fill(tone(look.cap))
    } else {
        g.move(-6.9, 2)
        g.curve(-9.4, -10.6, 3.6, -13, 6.6, -5.2)
        g.curve(3.4, -4.6, 0.6, -6.2, -1.2, -4.6)
        g.quad(-2.2, -2, -3.2, 1.6)
        g.close()
        g.fill(hair)
    }
    g.begin(); g.ellipse(-1.6, 0.6, 1.2, 1.7, 0.1); g.fill(dark)
}

/// Disegna chi corre con i piedi nell'origine. Restituisce dove sta la lampada frontale.
private func runner(_ g: inout Pen, _ look: Look, _ phase: Double, _ pal: Palette, jump: Double) -> CGPoint {
    let tone: Tone = { mix($0, pal.tint, pal.warm) }
    let far: Tone = { tone(mix($0, pal.ground, 0.3)) }
    let q = phase.truncatingRemainder(dividingBy: 0.5)
    let lift = q > 0.33 ? sin((q - 0.33) / 0.17 * .pi) * 3.6 : -sin(q / 0.33 * .pi) * 1.1
    let hip = CGPoint(x: 0, y: -(48.5 + lift + jump))
    let lean = 9 + sin(phase * 4 * .pi) * 1.5
    let sh = step(hip, -28, -lean), neck = step(hip, -33, -lean), hd = step(hip, -41.5, -lean * 0.9)

    func leg(_ g: inout Pen, _ p: Double, _ c: Tone) {
        let th = angle(thigh, p), kn = step(hip, 23.5, th), sa = th - angle(knee, p), an = step(kn, 23, sa)
        let skin = look.long ? c(look.short) : c(look.skin)
        g.limb(kn, an, 4, 2.5, skin)
        g.limb(hip, kn, 6.6, 4.1, skin)
        g.limb(step(an, -3.4, sa), an, 2.7, 2.6, c(RGB(245, 245, 245)))
        if !look.long { g.limb(hip, step(hip, 13.5, th), 7.2, 6.5, c(look.short)) }
        g.save()
        g.translate(an.x, an.y)
        g.rotate(-angle(foot, p) * rad)
        g.begin()
        g.move(-3.6, -1.6)
        g.quad(-0.4, -2.6, 2.4, -1.4)
        g.quad(6, 0.6, 9.4, 1.2)
        g.quad(10.8, 3.2, 9, 3.6)
        g.line(-4, 3.6)
        g.quad(-5, 1, -3.6, -1.6)
        g.fill(c(look.shoe))
        g.begin()
        g.move(-4.4, 2.8)
        g.line(10, 2.8)
        g.quad(10, 4.6, 7.6, 4.5)
        g.line(-3.6, 4.7)
        g.close()
        g.fill(c(RGB(255, 255, 255)))
        g.restore()
    }
    func arm(_ g: inout Pen, _ p: Double, _ c: Tone) {
        let s0 = CGPoint(x: sh.x + 0.4, y: sh.y + 2.4)
        let ua = -10 - 40 * cos((p - 0.8) * 2 * .pi), el = step(s0, 14, ua)
        let wr = step(el, 12.5, ua + 92 + 16 * cos((p - 0.3) * 2 * .pi))
        g.limb(el, wr, 2.7, 2.1, c(look.skin))
        g.limb(s0, el, 3.3, 2.7, c(look.skin))
        g.limb(s0, step(s0, 6.5, ua), 4.1, 3.9, c(look.top))
        g.begin(); g.circle(wr.x, wr.y, 2.7); g.fill(c(look.skin))
    }

    arm(&g, phase + 0.5, far)
    leg(&g, phase + 0.5, far)
    leg(&g, phase, tone)
    g.limb(neck, hd, 3, 3, far(look.skin))
    let w = step(hip, -3, -lean)
    g.save()
    g.begin()
    g.move(w.x - 6.8, w.y + 1.5)
    g.quad(sh.x - 8.4, sh.y + 12, sh.x - 6.4, sh.y - 1.5)
    g.quad(sh.x - 2, sh.y - 5.6, sh.x + 3.8, sh.y - 3)
    g.quad(sh.x + 8.4, sh.y + 7, w.x + 6.6, w.y + 2.4)
    g.close()
    g.fill(tone(look.top))
    g.clip()
    g.begin(); g.ellipse(sh.x - 7.5, sh.y + 14, 5, 19, 0.16)
    g.fill(tone(mix(look.top, pal.ground, 0.3)), 0.55)
    g.restore()
    g.save()
    g.translate(hd.x, hd.y)
    g.rotate(lean * 0.3 * rad)
    head(&g, look, tone, swing: sin(phase * 4 * .pi + 1) * 1.7)
    if pal.night > 0.5 {
        g.rect(-7, -5.6, 13.4, 1.9, rgb(0x20222e))
        g.begin(); g.circle(6.9, -4.7, 1.7); g.fill(rgb(0xfffbe0))
    }
    g.restore()
    arm(&g, phase, tone)
    return CGPoint(x: hd.x + 7, y: hd.y - 4.5)
}

/// Volto illustrato, stesso personaggio della scena.
struct Face: View {
    let id: Int
    var size: CGFloat = 44

    var body: some View {
        Canvas { ctx, box in
            let look = Look(id: id), s = box.width
            var g = Pen(ctx)
            g.rect(0, 0, s, s, Look.background(id))
            g.translate(s * 0.49, s * 0.53)
            g.scale(s / 31)
            g.begin(); g.ellipse(-1.5, 16.5, 10.5, 7); g.fill(look.top)
            g.limb(CGPoint(x: -1.4, y: 4), CGPoint(x: -1.6, y: 11), 3.1, 3.4, mix(look.skin, RGB(60, 20, 30), 0.2))
            head(&g, look, { $0 }, swing: 0.6)
        }
        .frame(width: size, height: size)
        .clipShape(.circle)
        .accessibilityHidden(true)
    }
}

// MARK: - Scena

final class RunnerScene {
    private struct Runner { let id: Int; let look: Look; var x: Double?; var jump = -9.0; var foot = 0 }
    private struct Dust { var x, y, vx, vy, a, r: Double }

    /// Punti da lasciare liberi sotto la strada.
    var footTo: Double
    var zoomTo = 1.0
    var still = false

    private var pal: Palette
    private var from: Palette
    private var target: Light
    private var shift = 1.0  // 0...1 nel passaggio da una luce all'altra
    private var foot: Double
    private var zoom = 1.0
    private var t = 0.0
    private var last: Date?
    private var squad: [Runner] = []
    private var spots: [(x: Double, y: Double, s: Double)] = []
    private var dust: [Dust] = []

    init(light: Light, ids: [Int], foot: Double) {
        target = light
        pal = .of(light)
        from = pal
        self.foot = foot
        footTo = foot
        setSquad(ids)
    }

    func setLight(_ light: Light) {
        guard light != target else { return }
        from = pal
        target = light
        shift = still ? 1 : 0
        if still { pal = .of(light) }
    }

    /// Massimo cinque; chi arriva entra di corsa da sinistra.
    func setSquad(_ ids: [Int]) {
        let first = squad.isEmpty
        squad = ids.prefix(5).map { id in
            squad.first { $0.id == id } ?? Runner(id: id, look: Look(id: id), x: first ? nil : -60)
        }
    }

    /// Saltano tutti, uno dopo l'altro.
    func cheer() { for i in squad.indices { squad[i].jump = t + Double(i) * 0.07 } }

    /// Chi viene toccato salta.
    func poke(_ p: CGPoint) -> Bool {
        var hit = false
        for (i, s) in spots.enumerated() where squad.indices.contains(i) {
            if abs(s.x - p.x) < s.s * 26, p.y > s.y - s.s * 108, p.y < s.y + 12 {
                squad[i].jump = t
                hit = true
            }
        }
        return hit
    }

    /// Dopo una pausa la scena riparte da dove era, senza salti.
    func pause() { last = nil }

    private func ridge(_ x: Double, _ k: Int) -> Double {
        switch k {
        case 0:
            let big = pow(1 - abs(sin(x * 0.0092)), 1.25) * 88
            return big + (1 - abs(sin(x * 0.0213 + 1.3))) * 34 + (1 - abs(sin(x * 0.058))) * 7
        case 1: return (1 - abs(sin(x * 0.0075 + 2))) * 46 + sin(x * 0.021) * 11 + sin(x * 0.07) * 2
        case 2: return sin(x * 0.0105 + 0.6) * 17 + sin(x * 0.023) * 8 + 24
        default: return sin(x * 0.0132 + 4) * 9 + sin(x * 0.031) * 3.5 + 13
        }
    }

    /// Un pezzo di paesaggio già disegnato, più largo dello schermo: si sposta, e si rifà solo quando finisce.
    private struct Strip { var from = 0.0, to = -1.0, path = Path() }
    private var hills = Array(repeating: Strip(), count: 4)
    private var snow = Strip()

    private func strip(_ old: Strip, _ off: Double, _ W: Double, _ make: (_ from: Double, _ to: Double) -> Path) -> Strip {
        if old.from <= off - 4, old.to >= off + W + 6 { return old }
        let from = ((off - 8) / 12).rounded(.down) * 12, to = from + W + 640  // passo fisso: il profilo non trema quando si rifà
        return Strip(from: from, to: to, path: make(from, to))
    }

    /// Quota zero sulla linea di base; il fondo scende oltre la strada, che poi lo copre.
    private func layer(_ g: inout Pen, _ W: Double, _ base: Double, _ off: Double, _ k: Int, _ color: RGB, _ low: RGB) {
        hills[k] = strip(hills[k], off, W) { from, to in
            var path = Path()
            path.move(to: CGPoint(x: from, y: 400))
            for x in stride(from: from, through: to, by: 4) { path.addLine(to: CGPoint(x: x, y: -ridge(x, k))) }
            path.addLine(to: CGPoint(x: to, y: 400))
            path.closeSubpath()
            return path
        }
        g.save()
        g.translate(-off, base)
        g.fill(hills[k].path, Self.vertical(-90, 46, [(color, 1, 0), (low, 1, 1)]))
        g.restore()
    }

    /// Neve sulle cime.
    private func peaks(_ g: inout Pen, _ W: Double, _ base: Double, _ off: Double, _ color: RGB) {
        snow = strip(snow, off, W) { from, to in
            var path = Path(), under: [CGPoint] = []
            for x in stride(from: from, through: to, by: 3) {
                let r = ridge(x, 0), low = 74 + 7 * sin(x * 0.33) + 4 * sin(x * 0.81), top = CGPoint(x: x, y: -r)
                if path.isEmpty { path.move(to: top) } else { path.addLine(to: top) }
                under.append(CGPoint(x: x, y: -min(r, low)))
            }
            for p in under.reversed() { path.addLine(to: p) }
            path.closeSubpath()
            return path
        }
        g.save()
        g.translate(-off, base)
        g.fill(snow.path, .color(Color(color, 0.92)))
        g.restore()
    }

    private static func vertical(_ y0: Double, _ y1: Double, _ stops: [(RGB, Double, Double)]) -> GraphicsContext.Shading {
        .linearGradient(gradient(stops), startPoint: CGPoint(x: 0, y: y0), endPoint: CGPoint(x: 0, y: y1))
    }
    private static func gradient(_ stops: [(RGB, Double, Double)]) -> Gradient {
        Gradient(stops: stops.map { .init(color: Color($0.0, $0.1), location: $0.2) })
    }

    private func cloud(_ g: inout Pen, _ x: Double, _ y: Double, _ s: Double) {
        g.begin()
        for (a, b, r) in [(0.0, 0.0, 15.0), (17, -8, 19), (38, -3, 15), (54, 3, 9), (-14, 4, 9)] { g.circle(x + a * s, y + b * s, r * s) }
        g.box(x - 14 * s, y + 3 * s, 68 * s, 10 * s)
        g.fill(pal.cloud, 0.78 - pal.night * 0.35)
    }

    /// Alberi, cascina, campanile.
    private func prop(_ g: inout Pen, _ x: Double, _ y: Double, _ r: Double) {
        let t = pal.tree, s = 0.8 + hash(r) * 0.5, k = hash(r + 40)
        let lit = mix(pal.tree, RGB(255, 205, 110), pal.night * 0.95 + (pal.warm > 0.2 && pal.night < 0.5 ? 0.5 : 0))
        g.begin()
        if k < 0.46 {
            g.move(x, y - 54 * s)
            g.curve(x + 11 * s, y - 28 * s, x + 8 * s, y - 5, x, y - 4)
            g.curve(x - 8 * s, y - 5, x - 11 * s, y - 28 * s, x, y - 54 * s)
            g.fill(t)
            g.rect(x - 1.4, y - 6, 2.8, 10, t)
        } else if k < 0.8 {
            g.box(x - 1.7, y - 24 * s, 3.4, 30 * s)
            for (a, b, q) in [(0.0, -34.0, 14.0), (-11, -26, 10), (11, -27, 11)] { g.circle(x + a * s, y + b * s, q * s) }
            g.fill(t)
        } else if k < 0.92 {
            g.rect(x - 24, y - 20, 48, 28, t)
            g.move(x - 29, y - 19); g.line(x - 17, y - 34); g.line(x + 17, y - 34); g.line(x + 29, y - 19)
            g.fill(t)
            for a in [-16.0, -3, 10] { g.rect(x + a, y - 14, 6, 8, lit) }
        } else {
            g.rect(x - 7, y - 56, 14, 62, t)
            g.move(x - 9, y - 55); g.line(x, y - 76); g.line(x + 9, y - 55)
            g.fill(t)
            g.rect(x + 6, y - 24, 32, 30, t)
            g.begin()
            g.move(x + 3, y - 23); g.line(x + 22, y - 37); g.line(x + 41, y - 23)
            g.fill(t)
            g.begin(); g.arc(x, y - 44, 3, .pi, 2 * .pi); g.fill(lit)
            g.rect(x - 3, y - 44, 6, 7, lit)
        }
    }

    func draw(_ ctx: GraphicsContext, _ size: CGSize, at now: Date) {
        guard size.width > 0, size.height > 0 else { return }
        let dt = still ? 0 : min(max(now.timeIntervalSince(last ?? now), 0), 0.05)
        last = now
        t += dt
        if shift < 1 {
            shift = min(1, shift + dt / 0.9)
            pal = from.blended(.of(target), shift * shift * (3 - 2 * shift))
        }
        let ease = still ? 1 : 1 - exp(-dt * 4.5)
        zoom += (zoomTo - zoom) * ease
        foot += (footTo - foot) * ease

        var g = Pen(ctx)
        let W = size.width, dist = t * 150, night = pal.night, pal = self.pal, t = self.t
        let road = min(size.height * 0.835, size.height - foot), H = road / 0.835
        g.rect(0, 0, W, size.height, Self.vertical(0, H * 0.74, [(pal.top, 1, 0), (pal.mid, 1, 0.6), (pal.low, 1, 1)]))
        if night > 0.02 {
            for i in 0..<70 {
                let i = Double(i), a = (0.35 + 0.65 * abs(sin(t * (0.5 + hash(i) * 1.4) + i))) * night
                g.begin(); g.circle(hash(i + 3) * W, hash(i + 90) * H * 0.5, 0.5 + hash(i + 7) * 1.1)
                g.fill(RGB(255, 255, 255), a)
            }
        }
        // Zoom centrato sulla squadra
        g.save()
        g.translate(W / 2, road)
        g.scale(zoom)
        g.translate(-W / 2, -road)

        let sx = pal.sx * W, sy = max(pal.sy * H, min(198, H * 0.55)), sr = 31 - night * 8
        g.rect(-W, -H, W * 3, H * 3, .radialGradient(
            Self.gradient([(pal.sun, 0.85 - night * 0.45, 0), (pal.sun, 0.28 - night * 0.12, 0.22), (pal.sun, 0, 1)]),
            center: CGPoint(x: sx, y: sy), startRadius: sr * 0.5, endRadius: W * 0.62))
        g.begin(); g.circle(sx, sy, sr); g.fill(pal.sun)
        if night > 0.3 {
            for (a, b, r) in [(-7.0, -5.0, 4.6), (6, 4, 6), (3, -10, 2.7), (-6, 9, 3)] {
                g.begin(); g.circle(sx + a, sy + b, r); g.fill(mix(pal.sun, pal.mid, 0.28), night)
            }
        }
        for i in 0..<4 {
            let i = Double(i), span = W + 170
            let raw = (hash(i + 20) * span * 1.7 - dist * (0.035 + i * 0.008)).truncatingRemainder(dividingBy: span)
            cloud(&g, (raw < 0 ? raw + span : raw) - 90, H * 0.52 + H * hash(i + 5) * 0.13, 0.55 + hash(i) * 0.5)
        }
        if night < 0.5, H > 380 {
            for i in 0..<5 {
                let i = Double(i), x = W * 0.42 + i * 13 + sin(t * 0.4) * 22
                let y = H * 0.46 + abs(i - 2) * 6 + sin(t + i) * 3, f = sin(t * 8 + i) * 3
                g.begin()
                g.move(x - 5, y - f); g.quad(x - 2, y - 2, x, y); g.quad(x + 2, y - 2, x + 5, y - f)
                g.stroke(mix(pal.tree, pal.mid, 0.25), 1 - night * 2, width: 1.6)
            }
        }
        layer(&g, W, H * 0.69, dist * 0.05, 0, pal.m1, mix(pal.m1, pal.low, 0.55))
        peaks(&g, W, H * 0.69, dist * 0.05, mix(pal.m1, pal.sun, 0.62 - night * 0.47))
        layer(&g, W, H * 0.725, dist * 0.11, 1, pal.m2, mix(pal.m2, pal.low, 0.3))
        layer(&g, W, H * 0.765, dist * 0.24, 2, pal.m3, mix(pal.m3, pal.hill, 0.5))
        layer(&g, W, H * 0.805, dist * 0.42, 3, pal.hill, pal.tree)
        do {
            let off = dist * 0.42, cell = 58.0, a = ((off - 80) / cell).rounded(.down)
            for i in stride(from: a, to: a + W / cell + 4, by: 1) where hash(i + 7) > 0.3 {
                let x = i * cell + hash(i) * 30 - off
                prop(&g, x, H * 0.805 - ridge(x + off, 3) + 5, i)
            }
        }
        g.rect(-W, road - 20, W * 3, 48, Self.vertical(road - 20, road + 26, [(pal.road, 1, 0), (mix(pal.road, pal.ground, 0.5), 1, 1)]))
        g.rect(-W, road + 24, W * 3, size.height, pal.ground)
        do {
            let a = (dist / 26).rounded(.down) - 2
            for i in stride(from: a, to: a + W / 26 + 5, by: 1) {
                g.begin(); g.ellipse(i * 26 + hash(i) * 20 - dist, road - 10 + hash(i + 2) * 28, 1 + hash(i + 9) * 3.4, 0.9)
                g.fill(mix(pal.road, pal.ground, 0.35), 0.6)
            }
        }
        drawSquad(&g, W, H, road, dt)

        dust = dust.compactMap { p in
            var p = p
            p.a -= dt * 1.1
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.vy += 26 * dt
            return p.a > 0 ? p : nil
        }
        for p in dust {
            g.begin(); g.circle(p.x, p.y, p.r * (1.6 - p.a))
            g.fill(mix(pal.road, RGB(255, 255, 255), 0.4 - night * 0.3), p.a)
        }
        do {  // primo piano: erba e papaveri
            let off = dist * 1.5, cell = 15.0, a = (off / cell).rounded(.down) - 3
            for i in stride(from: a, to: a + W / cell + 7, by: 1) {
                let x = i * cell + hash(i) * 12 - off, y = road + 31 + hash(i + 4) * 7, h = 10 + hash(i + 1) * 16
                let b = sin(t * 3 + i) * 2 - 5
                g.begin(); g.move(x, y + 6); g.quad(x, y - h * 0.5, x + b, y - h)
                g.stroke(mix(pal.ground, pal.hill, hash(i + 6) * 0.8), width: 2.6)
                if hash(i + 13) > 0.84 {
                    g.begin(); g.circle(x + b, y - h - 1, 3.4)
                    g.fill(mix(RGB(255, 75, 43), pal.ground, night * 0.7))
                }
            }
        }
        g.restore()
    }

    private func drawSquad(_ g: inout Pen, _ W: Double, _ H: Double, _ road: Double, _ dt: Double) {
        let n = squad.count, S = min(1.24, W / 330, H / 220), night = pal.night
        let gap = min(68 * S, (W - 74) / Double(max(1, n - 1)))
        spots = Array(repeating: (0, 0, 0), count: n)
        // Prima chi sta dietro, poi chi sta davanti
        for i in Array(squad.indices.filter { $0 % 2 == 0 } + squad.indices.filter { $0 % 2 == 1 }).reversed() {
            let index = Double(i), look = squad[i].look, s = S * look.h * 0.98
            let goal = W / 2 - (index - Double(n - 1) / 2) * gap + sin(t * 0.5 + index * 1.7) * 5
            let x = still ? goal : squad[i].x.map { $0 + (goal - $0) * (1 - exp(-dt * 2.6)) } ?? goal
            squad[i].x = x
            let y = road + (i % 2 == 1 ? -7 : 9), phase = t * 1.42 * (1 + Double(i % 3) * 0.013) + index * 0.37
            let j = t - squad[i].jump, jump = j >= 0 && j < 0.62 ? sin(j / 0.62 * .pi) * 34 : 0
            spots[i] = (W / 2 + (x - W / 2) * zoom, road + (y - road) * zoom, s * zoom)
            g.begin(); g.ellipse(x + 2, y + 1.5, (25 - jump * 0.25) * s * 0.8, 3.4 * s)
            g.fill(pal.ground, 0.3 - jump * 0.004)
            g.save()
            g.translate(x, y)
            g.scale(s)
            let lamp = runner(&g, look, phase, pal, jump: jump)
            g.restore()
            if night > 0.5 {
                let lx = x + lamp.x * s, ly = y + lamp.y * s, beam = RGB(255, 246, 205)
                g.begin()
                g.move(lx, ly); g.line(lx + 150, ly + 18); g.line(lx + 118, ly + 96)
                g.close()
                g.fill(.radialGradient(Self.gradient([(beam, night - 0.5, 0), (beam, 0, 1)]),
                                       center: CGPoint(x: lx, y: ly), startRadius: 2, endRadius: 150))
            }
            let stride = Int(phase * 2)
            if !still, squad[i].foot != stride {
                squad[i].foot = stride
                for _ in 0..<3 {
                    dust.append(Dust(x: x + 10, y: y, vx: -80 - .random(in: 0..<60), vy: -14 - .random(in: 0..<22),
                                     a: 0.34, r: 1 + .random(in: 0..<1.6)))
                }
            }
        }
    }
}

/// La scena in una vista. Si ferma quando non si vede, per non consumare batteria.
struct RunnerView: View {
    let scene: RunnerScene
    var hidden = false
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var pokes = 0
    @State private var onScreen = true

    private var paused: Bool { hidden || still || !onScreen || phase != .active }

    var body: some View {
        TimelineView(.animation(minimumInterval: Motion.frame, paused: paused)) { time in
            Canvas(opaque: true) { ctx, size in
                scene.still = still
                scene.draw(ctx, size, at: time.date)
            }
        }
        .onChange(of: paused) { scene.pause() }
        .onAppear { onScreen = true }
        .onDisappear { onScreen = false }
        .onTapGesture { point in if scene.poke(point) { pokes += 1 } }
        .sensoryFeedback(.impact(flexibility: .soft), trigger: pokes)
        .accessibilityHidden(true)
    }
}
