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
    let skin, hair, top, short, cap: RGB
    var shoe: RGB
    var style: Style
    var long: Bool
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

typealias Tone = (RGB) -> RGB
let rad = Double.pi / 180

// Ciclo di corsa: angoli chiave (gradi) lungo la falcata, 0 = appoggio
private let thighRun: [(Double, Double)] = [(0, 30), (0.15, 8), (0.35, -24), (0.5, -10), (0.65, 22), (0.8, 52), (0.9, 44)]
private let kneeRun: [(Double, Double)] = [(0, 14), (0.15, 36), (0.35, 16), (0.5, 72), (0.65, 108), (0.8, 82), (0.9, 32)]
private let footRun: [(Double, Double)] = [(0, 14), (0.15, 0), (0.35, -52), (0.5, -86), (0.65, -70), (0.8, -18), (0.9, 8)]

// Passo di chi cammina, per le escursioni
private let thighWalk: [(Double, Double)] = [(0, 24), (0.15, 15), (0.35, -5), (0.5, -20), (0.62, -11), (0.75, 15), (0.88, 29)]
private let kneeWalk: [(Double, Double)] = [(0, 5), (0.15, 15), (0.35, 6), (0.5, 22), (0.62, 54), (0.75, 58), (0.88, 20)]
private let footWalk: [(Double, Double)] = [(0, 18), (0.15, 0), (0.35, 0), (0.5, -36), (0.62, -58), (0.75, -22), (0.88, 12)]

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

func step(_ o: CGPoint, _ length: Double, _ degrees: Double) -> CGPoint {
    CGPoint(x: o.x + length * sin(degrees * rad), y: o.y + length * cos(degrees * rad))
}

/// Testa di profilo, rivolta a destra. Raggio circa 7.
func drawHead(_ g: inout Pen, _ look: Look, _ tone: Tone, swing: Double) {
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
    g.begin(); g.move(3.3, 3.5); g.quad(4.7, 5.1, 6.5, 3.5); g.stroke(ink, 0.75, width: 0.7)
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
private func runner(_ g: inout Pen, _ person: Look, _ phase: Double, _ pal: Palette, jump: Double, sport: SceneSport) -> CGPoint {
    let walk = sport == .hike
    let thigh = walk ? thighWalk : thighRun, knee = walk ? kneeWalk : kneeRun, foot = walk ? footWalk : footRun
    var look = person
    if walk {
        look.long = true
        look.shoe = rgb(0x8a5230)
    }
    let tone: Tone = { mix($0, pal.tint, pal.warm) }
    let far: Tone = { tone(mix($0, pal.ground, 0.3)) }
    let q = phase.truncatingRemainder(dividingBy: 0.5)
    let lift = q > 0.33 ? sin((q - 0.33) / 0.17 * .pi) * 3.6 : -sin(q / 0.33 * .pi) * 1.1
    /// Altezza del bacino con il piede a terra: camminando uno dei due lo tocca sempre.
    func stand(_ p: Double) -> Double {
        let th = angle(thigh, p), shin = th - angle(knee, p), toe = max(0, sin(-angle(foot, p) * rad) * 9)
        return 23.5 * cos(th * rad) + 23 * cos(shin * rad) + 4.4 + toe
    }
    let height = walk ? max(stand(phase), stand(phase + 0.5)) : 48.5 + lift
    let hip = CGPoint(x: 0, y: -(height + jump))
    let lean = (walk ? 12 : sport == .trail ? 15 : 9) + sin(phase * 4 * .pi) * (walk ? 0.7 : 1.5)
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
        let ua = walk ? 14 - 20 * cos((p - 0.9) * 2 * .pi) : -10 - 40 * cos((p - 0.8) * 2 * .pi), el = step(s0, 14, ua)
        let bend = walk ? 62 : 92 + 16 * cos((p - 0.3) * 2 * .pi), wr = step(el, 12.5, ua + bend)
        if walk {  // bastoncino: puntato in appoggio, sollevato quando torna avanti
            let up = max(0, sin((p - 0.42) * 2 * .pi)) * 7, tip = CGPoint(x: wr.x - 13 + up * 0.8, y: -up - jump)
            g.trace([CGPoint(x: wr.x + 1, y: wr.y - 4), tip], 1.7, c(RGB(60, 64, 78)))
            g.trace([CGPoint(x: tip.x - 2.5, y: tip.y - 4), CGPoint(x: tip.x + 3.5, y: tip.y - 4.5)], 1.5, c(RGB(255, 75, 43)))
        }
        g.limb(el, wr, 2.7, 2.1, c(look.skin))
        g.limb(s0, el, 3.3, 2.7, c(look.skin))
        g.limb(s0, step(s0, 6.5, ua), 4.1, 3.9, c(look.top))
        g.begin(); g.circle(wr.x, wr.y, 2.7); g.fill(c(look.skin))
    }

    arm(&g, phase + 0.5, far)
    leg(&g, phase + 0.5, far)
    leg(&g, phase, tone)
    g.limb(neck, hd, 3, 3, far(look.skin))
    if walk {  // zaino con materassino
        let bag = mix(look.short, RGB(255, 138, 60), 0.55)
        g.save()
        g.translate(sh.x, sh.y)
        g.rotate(lean * rad)
        g.begin(); g.round(-22, -6, 18, 31, 7); g.fill(tone(bag))
        g.begin(); g.round(-24, 9, 11, 13, 4); g.fill(tone(mix(bag, pal.ground, 0.35)))
        g.limb(CGPoint(x: -19, y: -9), CGPoint(x: -8, y: -9), 4.2, 4.2, tone(RGB(47, 130, 135)))
        g.restore()
    }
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
    if walk {  // spallaccio
        g.trace([CGPoint(x: sh.x - 4, y: sh.y - 2), CGPoint(x: sh.x + 4.5, y: sh.y + 6), CGPoint(x: sh.x + 1, y: sh.y + 18)], 2.3, tone(mix(look.short, pal.ground, 0.3)))
    }
    if sport == .trail {  // gilet idrico con borraccia
        let vest = tone(RGB(32, 36, 52))
        g.save()
        g.translate(sh.x, sh.y)
        g.rotate(lean * rad)
        g.begin(); g.round(-11.5, -3, 8.5, 19, 4); g.fill(vest)
        g.trace([CGPoint(x: -5, y: -3), CGPoint(x: 3, y: 1), CGPoint(x: 4, y: 12), CGPoint(x: -6, y: 14)], 2.6, vest)
        g.begin(); g.round(2, 1.5, 5, 9, 2); g.fill(tone(RGB(120, 215, 235)))
        g.restore()
    }
    g.save()
    g.translate(hd.x, hd.y)
    g.rotate(lean * 0.3 * rad)
    drawHead(&g, look, tone, swing: sin(phase * 4 * .pi + 1) * 1.7)
    if walk { hikingHat(&g, look, tone) }
    if pal.night > 0.5 {
        g.rect(-7, -5.6, 13.4, 1.9, rgb(0x20222e))
        g.begin(); g.circle(6.9, -4.7, 1.7); g.fill(rgb(0xfffbe0))
    }
    g.restore()
    arm(&g, phase, tone)
    return CGPoint(x: hd.x + 7, y: hd.y - 4.5)
}

/// Cappellino tecnico con visiera, oppure una fascia per chi ha i capelli raccolti o ricci.
private func hikingHat(_ g: inout Pen, _ look: Look, _ tone: Tone) {
    func p(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x, y: y) }
    if look.style == .ricci || look.style == .bun {
        g.trace([p(-7.4, -4.6), p(-1, -6.3), p(6, -5.7)], 3.2, tone(RGB(47, 130, 135)))
        g.trace([p(-7.2, -4.9), p(-1, -6.6), p(5.9, -6)], 0.8, tone(RGB(255, 197, 49)))
        return
    }
    let white = RGB(255, 255, 255), cap = tone(mix(look.top, RGB(24, 30, 48), 0.72)), bright = tone(mix(look.top, white, 0.2))
    g.begin()
    g.move(-7.5, -3.2)
    g.curve(-8.4, -13, 5.2, -13.6, 6.5, -4.7)
    g.close()
    g.fill(cap)
    g.begin()
    g.move(-7.5, -3.3)
    g.curve(-8, -9, -5, -11, -2.4, -11)
    g.quad(-3.6, -7, -2.6, -3.9)
    g.close()
    g.fill(mix(cap, white, 0.2))
    g.begin()
    g.move(5.4, -6)
    g.quad(11, -5.8, 13.2, -2.9)
    g.quad(9, -4, 5.6, -3.8)
    g.close()
    g.fill(bright)
    g.trace([p(-7.3, -3.7), p(6.2, -4.7)], 1.3, bright)
    g.poly([p(1, -9.4), p(3.6, -6.3), p(-0.6, -6.3)], white, 0.9)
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
            drawHead(&g, look, { $0 }, swing: 0.6)
        }
        .frame(width: size, height: size)
        .clipShape(.circle)
        .accessibilityHidden(true)
    }
}

// MARK: - Scena

final class RunnerScene {
    private struct Runner { let id: Int; let look: Look; var x: Double?; var jump = -9.0; var foot = 0; var lip: Double? }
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
    private var land = Land(sport: .run)
    /// Il luogo di prima, mentre sfuma in quello nuovo.
    private var old: Land?
    private var fade = 0.0
    private var W = 0.0

    /// Salti in MTB: distanza tra le rampe, lunghezza e altezza.
    private static let lip = 1300.0, ramp = 74.0, kick = 17.0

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

    /// Cambia sport: il luogo di prima sfuma in quello nuovo.
    func setSport(_ sport: SceneSport) {
        guard sport != land.sport else { return }
        if t > 0, !still {
            old = land
            fade = 1
        }
        land = Land(sport: sport)
        dust = []
        for i in squad.indices { squad[i].lip = nil }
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

    /// Quota del terreno rispetto alla strada piana (negativa = più in alto).
    private func rise(_ x: Double) -> Double {
        let amp = land.sport.world.amp
        guard amp > 0 else { return 0 }
        let u = x + land.dist
        return -(x - W / 2) * land.sport.tilt(W) + amp * (sin(u * 0.011) + 0.45 * sin(u * 0.027 + 1))
    }
    private func ramp(_ x: Double) -> Double {
        guard land.sport == .mtb else { return 0 }
        let rest = (x + land.dist).truncatingRemainder(dividingBy: Self.lip), u = rest < 0 ? rest + Self.lip : rest
        return u < Self.ramp ? Self.kick * pow(u / Self.ramp, 1.7) : 0
    }

    /// Denti di roccia o punte di alberi.
    private func tooth(_ x: Double, _ w: Double, _ h: Double) -> Double {
        let i = (x / w).rounded(.down), f = x / w - i
        return (1 - abs(f * 2 - 1)) * h * (0.45 + hash(i) * 0.55)
    }
    /// Torri dolomitiche.
    private func towers(_ x: Double) -> Double {
        func tall(_ j: Double) -> Double { hash(j + 50) > 0.5 ? 62 + hash(j + 3) * 48 : 20 + hash(j + 3) * 26 }
        let i = (x / 62).rounded(.down), e = clamp((x / 62 - i - 0.5) / 0.5), q = e * e * (3 - 2 * e)
        return tall(i) + (tall(i + 1) - tall(i)) * q + tooth(x, 41, 46) + tooth(x, 17, 15) + tooth(x, 7, 5)
    }

    private func ridge(_ x: Double, _ k: Int) -> Double {
        switch (land.sport, k) {
        case (.ride, 0): return 30 + sin(x * 0.008) * 22 + sin(x * 0.019 + 1) * 8
        case (.ride, 1): return 24 + sin(x * 0.009 + 2) * 20
        case (.ride, 2): return 22 + sin(x * 0.008 + 0.6) * 18
        case (.trail, 0):
            let big = pow(1 - abs(sin(x * 0.0056 + 0.5)), 1.1) * 150, small = (1 - abs(sin(x * 0.019 + 1.3))) * 36
            return big + small + tooth(x, 23, 13) + tooth(x, 9, 5)
        case (.trail, 1):
            let big = (1 - abs(sin(x * 0.0076 + 2))) * 92, small = (1 - abs(sin(x * 0.027))) * 20
            return big + small + tooth(x, 15, 8)
        case (.mtb, 0): return 44 + sin(x * 0.0092) * 24 + sin(x * 0.02) * 8
        case (.mtb, 1): return 38 + sin(x * 0.0085 + 2) * 20 + tooth(x, 12, 13)
        case (.mtb, 2): return 40 + sin(x * 0.0105) * 12 + tooth(x, 18, 26)
        case (.hike, 0): return towers(x)
        default: break
        }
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
    /// Il luogo di uno sport: quanto si è corso e i profili già pronti.
    private struct Land {
        let sport: SceneSport
        var dist = 0.0
        var hills = Array(repeating: Strip(), count: 4)
        var snow = Strip()
        var rocks = [Massif(), Massif()]
    }

    private func strip(_ old: Strip, _ off: Double, _ W: Double, _ make: (_ from: Double, _ to: Double) -> Path) -> Strip {
        if old.from <= off - 4, old.to >= off + W + 6 { return old }
        let from = ((off - 8) / 12).rounded(.down) * 12, to = from + W + 640  // passo fisso: il profilo non trema quando si rifà
        return Strip(from: from, to: to, path: make(from, to))
    }

    /// Quota zero sulla linea di base; il fondo scende oltre la strada, che poi lo copre.
    private func layer(_ g: inout Pen, _ W: Double, _ base: Double, _ off: Double, _ k: Int, _ color: RGB, _ low: RGB) {
        let pitch = land.sport == .run ? 4.0 : 3.0
        land.hills[k] = strip(land.hills[k], off, W) { from, to in
            var path = Path()
            path.move(to: CGPoint(x: from, y: 400))
            for x in stride(from: from, through: to, by: pitch) { path.addLine(to: CGPoint(x: x, y: -ridge(x, k))) }
            path.addLine(to: CGPoint(x: to, y: 400))
            path.closeSubpath()
            return path
        }
        g.save()
        // Le colline vicine seguono un po' la pendenza del sentiero
        let lean = k == 3 ? -0.7 * land.sport.tilt(W) : 0
        g.concat(CGAffineTransform(a: 1, b: lean, c: 0, d: 1, tx: -off, ty: base - lean * (off + W / 2)))
        g.fill(land.hills[k].path, Self.vertical(-90, 46, [(color, 1, 0), (low, 1, 1)]))
        g.restore()
    }

    /// Neve sulle cime.
    private func peaks(_ g: inout Pen, _ W: Double, _ base: Double, _ off: Double, _ color: RGB) {
        land.snow = strip(land.snow, off, W) { from, to in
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
        g.fill(land.snow.path, .color(Color(color, 0.92)))
        g.restore()
    }

    /// Volume sulle cime, dentro il profilo già disegnato.
    private func rocks(_ g: inout Pen, _ W: Double, _ base: Double, _ off: Double, _ k: Int, _ pal: Palette, _ tint: RGB) {
        let right = pal.sx > 0.5
        if !land.rocks[k].covers(off, W, sunOnRight: right) {
            let from = ((off - 8) / 12).rounded(.down) * 12
            land.rocks[k] = Massif(from: from, to: from + W + 640, level: k, dolomite: land.sport == .hike, sunOnRight: right) { ridge($0, k) }
        }
        g.save()
        g.translate(-off, base)
        g.clip(land.hills[k].path)
        land.rocks[k].draw(&g, off, W, pal, tint)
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
    private func prop(_ g: inout Pen, _ x: Double, _ y: Double, _ r: Double, _ pal: Palette) {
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
        W = size.width
        land.dist += dt * land.sport.world.speed

        if var past = old {
            fade -= dt / 0.7
            if fade <= 0 || still {
                old = nil
            } else {
                past.dist += dt * past.sport.world.speed
                swap(&land, &past)
                paint(ctx, size, dt, live: false)
                swap(&land, &past)
                old = past
                var over = ctx
                over.opacity = 1 - fade
                over.drawLayer { paint($0, size, dt, live: true) }
                return
            }
        }
        paint(ctx, size, dt, live: true)
    }

    /// live: false per il luogo che sta sfumando, che non muove né squadra né polvere.
    private func paint(_ ctx: GraphicsContext, _ size: CGSize, _ dt: Double, live: Bool) {
        var g = Pen(ctx)
        let W = size.width, sport = land.sport, dist = land.dist, t = self.t
        let pal = self.pal.at(sport), night = pal.night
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
        if sport == .run || sport == .trail { peaks(&g, W, H * 0.69, dist * 0.05, mix(pal.m1, pal.sun, 0.62 - night * 0.47)) }
        if sport == .trail || sport == .hike { rocks(&g, W, H * 0.69, dist * 0.05, 0, pal, pal.m1) }
        layer(&g, W, H * 0.725, dist * 0.11, 1, pal.m2, mix(pal.m2, pal.low, 0.3))
        if sport == .trail { rocks(&g, W, H * 0.725, dist * 0.11, 1, pal, pal.m2) }
        layer(&g, W, H * 0.765, dist * 0.24, 2, pal.m3, mix(pal.m3, pal.hill, 0.5))
        layer(&g, W, H * 0.805, dist * 0.42, 3, pal.hill, sport == .hike ? mix(pal.hill, pal.tree, 0.3) : pal.tree)
        do {
            let off = dist * 0.42, cell = 58.0, a = ((off - 80) / cell).rounded(.down)
            for i in stride(from: a, to: a + W / cell + 4, by: 1) where hash(i + 7) > 0.3 {
                let x = i * cell + hash(i) * 30 - off
                let y = H * 0.805 - ridge(x + off, 3) + 5 - (x - W / 2) * sport.tilt(W) * 0.7
                if sport == .run {
                    prop(&g, x, y, i, pal)
                } else if sport == .ride {
                    let k = hash(i + 40)
                    prop(&g, x, y, k > 0.46 && k < 0.8 ? i + 0.5 : i, pal)
                } else {
                    drawFarProp(&g, sport, x, y, i, pal)
                }
            }
        }
        func top(_ x: Double) -> Double { road + rise(x) }
        if sport != .run {
            let cell = sport == .mtb ? 150.0 : 260.0, a = (dist / cell).rounded(.down) - 2
            for i in stride(from: a, to: a + W / cell + 4, by: 1) {
                let x = i * cell + hash(i + 70) * cell * 0.3 - dist
                drawRoadside(&g, sport, x, top(x) - 17, i, pal)
            }
        }
        let surface = Self.vertical(road - 20, road + 26, [(pal.road, 1, 0), (mix(pal.road, pal.ground, 0.5), 1, 1)])
        if sport.world.amp == 0 {
            g.rect(-W, road - 20, W * 3, 48, surface)
            g.rect(-W, road + 24, W * 3, size.height, pal.ground)
        } else {
            func ground(_ drop: Double) -> Path {
                var path = Path()
                path.move(to: CGPoint(x: -10, y: size.height + 80))
                for x in stride(from: -10, through: W + 14, by: 6) { path.addLine(to: CGPoint(x: x, y: top(x) + drop)) }
                path.addLine(to: CGPoint(x: W + 20, y: top(W + 20) + drop))
                path.addLine(to: CGPoint(x: W + 20, y: size.height + 80))
                path.closeSubpath()
                return path
            }
            g.fill(ground(-20), surface)
            g.fill(ground(24), .color(Color(pal.ground)))
        }
        if sport == .ride {  // riga laterale e mezzeria
            let paint = mix(RGB(255, 255, 255), pal.ground, 0.1 + night * 0.5)
            g.rect(-10, road - 16, W + 20, 1.6, paint, 0.9)
            for x in stride(from: -dist.truncatingRemainder(dividingBy: 92) - 46, to: W + 50, by: 92) { g.rect(x, road + 16, 46, 3, paint, 0.9) }
        }
        if sport == .mtb { drawRamps(&g, W, pal, top) }
        do {
            let a = (dist / 26).rounded(.down) - 2
            for i in stride(from: a, to: a + W / 26 + 5, by: 1) {
                let x = i * 26 + hash(i) * 20 - dist, wide = 1 + hash(i + 9) * (sport == .trail ? 6 : 3.4)
                g.begin(); g.ellipse(x, top(x) - 10 + hash(i + 2) * 28, wide, sport == .trail ? 1.8 : 0.9)
                g.fill(mix(pal.road, pal.ground, 0.35), sport == .ride ? 0.25 : 0.6)
            }
        }
        drawSquad(&g, W, H, road, dt, pal, live: live)

        if live { dust = dust.compactMap { p in
            var p = p
            p.a -= dt * 1.1
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.vy += 26 * dt
            return p.a > 0 ? p : nil
        } }
        for p in dust where live {
            g.begin(); g.circle(p.x, p.y, p.r * (1.6 - p.a))
            g.fill(mix(pal.road, RGB(255, 255, 255), 0.4 - night * 0.3), p.a)
        }
        do {  // primo piano: erba e papaveri
            let off = dist * 1.5, cell = 15.0, a = (off / cell).rounded(.down) - 3
            for i in stride(from: a, to: a + W / cell + 7, by: 1) {
                let x = i * cell + hash(i) * 12 - off, y = top(x) + 31 + hash(i + 4) * 7, h = (10 + hash(i + 1) * 16) * (sport == .trail ? 0.6 : 1)
                let b = sin(t * 3 + i) * 2 - 5
                if sport == .trail, hash(i + 21) > 0.9 {
                    drawRock(&g, x, y + 8, 1.1, mix(pal.ground, pal.road, 0.25), mix(pal.ground, pal.road, 0.5))
                    continue
                }
                g.begin(); g.move(x, y + 6); g.quad(x, y - h * 0.5, x + b, y - h)
                g.stroke(mix(pal.ground, pal.hill, hash(i + 6) * 0.8), width: 2.6)
                bloom(&g, sport, i, x, y, h, b, pal)
            }
        }
        g.restore()
    }

    /// Cosa cresce tra l'erba in primo piano: papaveri, fiori di montagna, girasoli, felci.
    private func bloom(_ g: inout Pen, _ sport: SceneSport, _ i: Double, _ x: Double, _ y: Double, _ h: Double, _ b: Double, _ pal: Palette) {
        let luck = hash(i + 13), night = pal.night
        func flower(_ color: RGB) { g.disc(x + b, y - h - 1, 3.4, mix(color, pal.ground, night * 0.7)) }
        switch sport {
        case .run: if luck > 0.84 { flower(RGB(255, 75, 43)) }
        case .trail: if luck > 0.93 { flower(RGB(190, 150, 240)) }
        case .hike:
            let colors = [RGB(255, 255, 255), RGB(255, 211, 77), RGB(124, 108, 240)]
            if luck > 0.68 { flower(colors[i < 0 ? 0 : Int(i) % 3]) }
        case .mtb:
            guard luck > 0.6 else { return }
            let green = mix(pal.hill, pal.m3, 0.5)
            for q in 1..<6 {
                let e = Double(q) / 6, px = x + b * e * e, py = y - h * 1.1 * e, leaf = 6 * (1.1 - e)
                g.trace([CGPoint(x: px - leaf, y: py - 3), CGPoint(x: px, y: py), CGPoint(x: px + leaf, y: py - 3)], 1.7, green)
            }
        case .ride:
            guard luck > 0.8 else { return }
            let petals = mix(rgb(0xffc531), pal.ground, night * 0.7), cy = y - h - 9
            g.trace([CGPoint(x: x + b, y: y - h), CGPoint(x: x + b, y: cy)], 2.4, mix(pal.ground, pal.hill, 0.35))
            for q in 0..<8 {
                let a = Double(q) * 0.785
                g.disc(x + b + cos(a) * 5, cy + sin(a) * 5, 2.7, petals)
            }
            g.disc(x + b, cy, 3.9, mix(rgb(0x5a3218), pal.ground, night * 0.6))
        }
    }

    /// Rampe di terra da cui si salta in MTB.
    private func drawRamps(_ g: inout Pen, _ W: Double, _ pal: Palette, _ top: (Double) -> Double) {
        let dist = land.dist, long = Self.ramp, kick = Self.kick
        var x0 = (dist / Self.lip).rounded(.down) * Self.lip - dist
        while x0 < W + 10 {
            var slope: [CGPoint] = []
            for u in stride(from: 0, to: long, by: 6) {
                let up: Double = kick * pow(u / long, 1.7)
                slope.append(CGPoint(x: x0 + u, y: top(x0 + u) - up - 8))
            }
            slope.append(CGPoint(x: x0 + long, y: top(x0 + long) - kick - 8))
            let start = CGPoint(x: x0, y: top(x0) + 12), end = CGPoint(x: x0 + long + 7, y: top(x0 + long) + 12)
            g.poly([start] + slope + [end], mix(pal.road, pal.ground, 0.38))
            g.trace(slope, 3, mix(pal.road, pal.sun, 0.3))
            x0 += Self.lip
        }
    }

    private func drawSquad(_ g: inout Pen, _ W: Double, _ H: Double, _ road: Double, _ dt: Double, _ pal: Palette, live: Bool) {
        let sport = land.sport, world = sport.world, bike = sport.bike, dist = land.dist
        let n = squad.count, S = min(1.24, W / 330, H / 220) * (bike ? 0.94 : 1), night = pal.night
        let gap = min(world.gap * S, (W - (bike ? 118 : 74)) / Double(max(1, n - 1)))
        spots = Array(repeating: (0, 0, 0), count: n)
        // Prima chi sta dietro, poi chi sta davanti
        for i in Array(squad.indices.filter { $0 % 2 == 0 } + squad.indices.filter { $0 % 2 == 1 }).reversed() {
            let index = Double(i), look = squad[i].look, s = S * look.h * 0.98
            let goal = W / 2 - (index - Double(n - 1) / 2) * gap + sin(t * 0.5 + index * 1.7) * 5
            let x = still ? goal : squad[i].x.map { live ? $0 + (goal - $0) * (1 - exp(-dt * 2.6)) : $0 } ?? goal
            if live { squad[i].x = x }
            let y = road + rise(x) + (i % 2 == 1 ? -7 : 9) - ramp(x), phase = t * world.cad * (1 + Double(i % 3) * 0.013) + index * 0.37
            if sport == .mtb, live {  // al bordo della rampa si decolla
                let lip = ((x + dist - Self.ramp) / Self.lip).rounded(.down)
                if let before = squad[i].lip, lip > before { squad[i].jump = t }
                squad[i].lip = lip
            }
            let air = sport == .mtb ? 0.78 : 0.62, j = t - squad[i].jump, flying = j >= 0 && j < air
            let arc = flying ? sin(j / air * .pi) : 0
            let jump = arc * 34 + (flying && sport == .mtb ? Self.kick * (1 - j / air) : 0)
            spots[i] = (W / 2 + (x - W / 2) * zoom, road + (y - road) * zoom, s * zoom)
            g.begin(); g.ellipse(x + 2, y + 1.5, (25 - jump * 0.25) * s * 0.8, 3.4 * s)
            g.fill(pal.ground, 0.3 - jump * 0.004)
            g.save()
            g.translate(x, y)
            g.scale(s)
            let lamp: CGPoint
            if bike {
                let b = 28 * s, ahead = ramp(x + b)
                let ya = rise(x - b) - ramp(x - b), yb = rise(x + b) - (ahead > 0 ? ahead : ramp(x))
                g.translate(0, -jump)
                g.rotate(flying ? -0.24 + j / air * 0.38 : atan2(yb - ya, 2 * b))
                lamp = drawRider(&g, look, flying && sport == .mtb ? 0.02 : phase, wheel: dist / (20 * s), pal, mtb: sport == .mtb, air: arc)
            } else {
                lamp = runner(&g, look, phase, pal, jump: jump, sport: sport)
            }
            g.restore()
            if night > 0.5 {
                let lx = x + lamp.x * s, ly = y + lamp.y * s, beam = RGB(255, 246, 205)
                g.begin()
                g.move(lx, ly); g.line(lx + 150, ly + 18); g.line(lx + 118, ly + 96)
                g.close()
                g.fill(.radialGradient(Self.gradient([(beam, night - 0.5, 0), (beam, 0, 1)]),
                                       center: CGPoint(x: lx, y: ly), startRadius: 2, endRadius: 150))
            }
            guard live, !still else { continue }
            if sport == .mtb, !flying, Double.random(in: 0..<1) < dt * 26 {
                dust.append(Dust(x: x - 30 * s, y: y, vx: -90 - .random(in: 0..<90), vy: -22 - .random(in: 0..<46),
                                 a: 0.5, r: 1.4 + .random(in: 0..<2.4)))
            }
            let stride = Int(phase * 2)
            if !bike, sport != .hike, squad[i].foot != stride {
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
    var sport = SceneSport.run
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var pokes = 0
    @State private var onScreen = true

    private var paused: Bool { hidden || still || !onScreen || phase != .active }

    var body: some View {
        TimelineView(.animation(minimumInterval: Motion.frame, paused: paused)) { time in
            Canvas(opaque: true) { ctx, size in
                scene.still = still
                scene.setSport(sport)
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
