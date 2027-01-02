import SwiftUI

/// Cosa si incontra in ogni sport: piante, rocce, rifugi, bordo strada, cime. Come in frontend/src/design/scene.ts.

private func pt(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x, y: y) }
private let white = RGB(255, 255, 255)

private func conifer(_ g: inout Pen, _ x: Double, _ y: Double, _ h: Double, _ c: RGB) {
    g.rect(x - h * 0.03, y - h * 0.2, h * 0.06, h * 0.28, c)
    g.begin()
    for (b, t, w) in [(0.1, 0.56, 0.25), (0.34, 0.78, 0.2), (0.58, 1.0, 0.14)] {
        let side = w * h, low = y - h * b, mid = y - h * (b + 0.1), top = y - h * t
        g.move(x, top)
        g.quad(x + side * 0.4, mid, x + side, low)
        g.quad(x, y - h * (b - 0.05), x - side, low)
        g.quad(x - side * 0.4, mid, x, top)
    }
    g.fill(c)
}

func drawRock(_ g: inout Pen, _ x: Double, _ y: Double, _ s: Double, _ c: RGB, _ light: RGB) {
    g.poly([pt(x - 15 * s, y), pt(x - 11 * s, y - 9 * s), pt(x - 2 * s, y - 14 * s), pt(x + 9 * s, y - 10 * s), pt(x + 15 * s, y)], c)
    g.poly([pt(x - 2 * s, y - 14 * s), pt(x + 9 * s, y - 10 * s), pt(x + 4 * s, y - 6 * s), pt(x - 5 * s, y - 8 * s)], light)
}

/// Sullo sfondo vicino, al posto di cipressi e campanili.
func drawFarProp(_ g: inout Pen, _ sport: SceneSport, _ x: Double, _ y: Double, _ r: Double, _ pal: Palette) {
    let k = hash(r + 40), s = 0.8 + hash(r) * 0.5, night = pal.night
    let stone = mix(pal.road, pal.m2, 0.4)
    switch sport {
    case .run, .ride: break
    case .trail:
        if k < 0.45 {
            conifer(&g, x, y, 46 * s, pal.tree)
        } else {
            drawRock(&g, x, y + 5, 1.1 * s + 0.3, mix(stone, pal.ground, 0.25), mix(stone, pal.sun, 0.35))
        }
    case .mtb:
        conifer(&g, x, y, (70 + 40 * k) * s, pal.tree)
        conifer(&g, x + 26, y + 3, (48 + 34 * hash(r + 8)) * s, mix(pal.tree, pal.hill, 0.45))
    case .hike:
        if k < 0.4 {
            conifer(&g, x, y, 52 * s, pal.tree)
        } else if k < 0.72, r.truncatingRemainder(dividingBy: 6) == 0 {
            hut(&g, x, y, pal)
        } else if k < 0.72 {  // mucca al pascolo
            let body = mix(rgb(0xf3ece2), pal.ground, 0.05 + night * 0.6), spot = mix(rgb(0x6b4130), pal.ground, night * 0.6)
            for a in [-8.0, -5, 5, 8] { g.rect(x + a - 1, y - 7, 2, 9, body) }
            g.limb(pt(x - 7, y - 11), pt(x + 7, y - 11), 5, 5, body)
            g.disc(x - 3, y - 12, 3.4, spot)
            g.disc(x + 6, y - 9, 2.6, spot)
            g.limb(pt(x + 13, y - 13), pt(x + 16, y - 8), 2.8, 2, spot)
        } else {
            drawRock(&g, x, y + 4, s, mix(stone, pal.ground, 0.2), mix(stone, pal.sun, 0.4))
        }
    }
}

/// Rifugio con bandiera.
private func hut(_ g: inout Pen, _ x: Double, _ y: Double, _ pal: Palette) {
    let night = pal.night
    let glow = night * 0.95 + (pal.warm > 0.2 && night < 0.5 ? 0.5 : 0)
    g.rect(x - 24, y - 13, 48, 20, mix(rgb(0xefe6d6), pal.ground, 0.06 + night * 0.66))
    g.rect(x - 24, y - 27, 48, 15, mix(rgb(0x7a4a2c), pal.ground, 0.15 + night * 0.6))
    g.poly([pt(x - 31, y - 25), pt(x, y - 44), pt(x + 31, y - 25)], mix(rgb(0xa33a28), pal.ground, 0.12 + night * 0.6))
    for a in [-17.0, -3, 11] { g.rect(x + a, y - 23, 6, 7, mix(pal.tree, RGB(255, 205, 110), glow)) }
    g.trace([pt(x + 38, y + 6), pt(x + 38, y - 44)], 1.4, pal.tree)
    for (i, c) in [0x2f9d5a, 0xf5f2ea, 0xe0402f].enumerated() {
        g.rect(x + 39 + Double(i) * 5, y - 44, 5, 10, mix(rgb(c), pal.ground, night * 0.5))
    }
}

/// A bordo strada, alla velocità del terreno.
func drawRoadside(_ g: inout Pen, _ sport: SceneSport, _ x: Double, _ y: Double, _ r: Double, _ pal: Palette) {
    let k = hash(r + 61), stone = mix(pal.road, pal.m2, 0.4)
    func lit(_ hex: Int) -> RGB { mix(mix(rgb(hex), pal.tint, pal.warm * 0.6), pal.ground, pal.night * 0.6) }
    switch sport {
    case .run: break
    case .ride:
        if k < 0.55 {  // guardrail
            for i in 0...4 { g.rect(x + Double(i) * 46 - 2, y - 16, 4, 18, lit(0x7d8494)) }
            g.rect(x - 6, y - 19, 196, 9, lit(0xc9ced8))
            g.rect(x - 6, y - 15.5, 196, 2, lit(0x949cab))
        } else if k < 0.8 {  // pietra chilometrica
            g.begin()
            g.move(x - 9, y + 2)
            g.line(x - 9, y - 16)
            g.arc(x, y - 16, 9, .pi, 2 * .pi)
            g.line(x + 9, y + 2)
            g.fill(lit(0xf4f1ea))
            g.begin(); g.arc(x, y - 16, 9, .pi, 2 * .pi); g.fill(lit(0xe0402f))
        } else {
            for a in [0.0, 90] {
                g.rect(x + a - 2.5, y - 24, 5, 26, lit(0xf4f1ea))
                g.rect(x + a - 2.5, y - 20, 5, 5, lit(0xe0402f))
            }
        }
    case .trail:
        if k < 0.3 {  // bandierina del tracciato
            g.trace([pt(x, y + 3), pt(x, y - 30)], 1.6, lit(0xf4f1ea))
            g.poly([pt(x, y - 31), pt(x + 17, y - 26), pt(x, y - 20)], lit(0xff4b2b))
        } else if k < 0.5 {  // ometto di pietre
            for (i, (a, s)) in [(0.0, 1.0), (1, 0.75), (-1, 0.52), (0, 0.34)].enumerated() {
                g.begin(); g.ellipse(x + a, y - 2 - Double(i) * 6.4, 13 * s, 4.2)
                g.fill(mix(stone, i % 2 == 1 ? pal.sun : pal.ground, 0.25))
            }
        } else {
            drawRock(&g, x, y + 4, 0.8 + k, mix(stone, pal.ground, 0.3), mix(stone, pal.sun, 0.35))
        }
    case .mtb:
        if k < 0.55 {
            conifer(&g, x, y + 2, 120 + 60 * hash(r + 3), mix(pal.tree, pal.ground, 0.35))
        } else if k < 0.75 {  // tronco tagliato
            g.limb(pt(x - 24, y - 5), pt(x + 24, y - 5), 7, 7, lit(0x7a4f30))
            g.disc(x + 24, y - 5, 6.6, lit(0xd9a871))
            g.disc(x + 24, y - 5, 3.4, lit(0xb98550))
        } else {
            drawRock(&g, x, y + 3, 1, mix(stone, pal.ground, 0.5), mix(stone, pal.hill, 0.3))
        }
    case .hike:
        if k < 0.3 {  // segnavia
            g.trace([pt(x, y + 4), pt(x, y - 50)], 4, lit(0x7a4a2c))
            for (h, d) in [(-47.0, 1.0), (-34, -1)] {
                let top = y + h
                g.poly([pt(x - 20 * d, top), pt(x + 18 * d, top), pt(x + 26 * d, top + 5), pt(x + 18 * d, top + 10), pt(x - 20 * d, top + 10)], lit(0xf4f1ea))
                g.rect(x - 20 * d - (d < 0 ? 5 : 0), top, 5, 10, lit(0xd83a2a))
            }
        } else if k < 0.65 {  // staccionata
            for i in 0..<4 {
                let post = x + Double(i) * 38
                g.trace([pt(post, y + 3), pt(post, y - 19)], 4, lit(0x8a5a38))
            }
            for h in [-15.0, -7] { g.trace([pt(x - 6, y + h), pt(x + 120, y + h + 1)], 2.8, lit(0xa06f48)) }
        } else {  // sasso con il segno bianco e rosso
            drawRock(&g, x, y + 4, 1.1, mix(stone, pal.ground, 0.2), mix(stone, pal.sun, 0.4))
            g.rect(x - 6, y - 5, 9, 2.6, lit(0xd83a2a))
            g.rect(x - 6, y - 2.4, 9, 2.6, lit(0xffffff))
        }
    }
}

// MARK: - Cime

/// Dà volume alle cime: versante in ombra, spigolo in luce, canaloni, cenge. Le forme si calcolano una volta per un
/// tratto largo e poi si spostano, come i profili delle colline; i colori seguono la luce a ogni fotogramma.
struct Massif {
    private struct Peak {
        let from, to, top: Double
        let dark, light: Path
        let gullies: [(path: Path, snow: Bool)]
        let ledges: [(path: Path, dark: Bool)]
    }
    private static let pitch = 3.0

    private(set) var from = 0.0, to = -1.0
    private var side = 0.0
    private var dolomite = false
    private var peaks: [Peak] = []

    init() {}

    func covers(_ off: Double, _ W: Double, sunOnRight: Bool) -> Bool {
        from <= off - 4 && to >= off + W + 6 && side == (sunOnRight ? -1 : 1)
    }

    init(from: Double, to: Double, level: Int, dolomite: Bool, sunOnRight: Bool, ridge: (Double) -> Double) {
        self.from = from
        self.to = to
        self.dolomite = dolomite
        let side: Double = sunOnRight ? -1 : 1
        self.side = side
        let st = Self.pitch, a = Int((from - 260) / st), n = Int((to - from + 520) / st)
        let hs = (0..<n).map { ridge(Double(a + $0) * st) }
        let win = dolomite ? 7 : 11, least: Double = dolomite ? 58 : level == 0 ? 70 : 48
        let tops = (win..<(n - win)).filter { i in
            hs[i] > least && (1...win).allSatisfy { hs[i] > hs[i - $0] && hs[i] >= hs[i + $0] }
        }
        let known = Set(tops)
        func X(_ i: Int) -> Double { Double(a + i) * st }

        peaks = tops.map { (t: Int) -> Peak in
            let id = Double(a + t), h = hs[t], x = X(t)
            // Crinale a zigzag dalla cima al piede
            func rib(_ drift: Double, _ seed: Double) -> [CGPoint] {
                (0..<8).map { (step: Int) -> CGPoint in
                    let j = Double(step), shake = step > 0 ? (hash(id * 0.37 + j + seed) - 0.5) * 11 : 0
                    return pt(x - side * drift * h * (j / 7) + shake, -h + h * j / 7)
                }
            }
            // Versante in ombra: segue il profilo fino alla sella
            var flank: [CGPoint] = [], i = t, low = h
            let turn = Int(side)
            while i > 0, i < n - 1, abs(i - t) < 80, hs[i] < low + 9 {
                low = min(low, hs[i])
                flank.append(pt(X(i), -hs[i]))
                i += turn
                if known.contains(i) { break }
            }
            let end = X(i - turn)
            flank.append(pt(end - (end - x) * 0.45, 4))

            let edge = rib(0.07, 0), inner = rib(0.2, 5)
            var gullies: [(path: Path, snow: Bool)] = []
            for j in 0..<3 {
                let j = Double(j), sx = x + (hash(id + j * 7) - 0.5) * h * 0.55
                let at = Int((sx / st).rounded()) - a, height = hs.indices.contains(at) ? hs[at] : 0
                let length = height * (0.35 + hash(id + j) * 0.3)
                guard length >= 14 else { continue }
                let w = 2 + hash(id + j + 3) * 2.4, y = 7 - height
                gullies.append((Self.shape([pt(sx, y), pt(sx + w, y + length * 0.4), pt(sx - 1, y + length), pt(sx - w, y + length * 0.5)]),
                                dolomite && j != 1))
            }
            var ledges: [(path: Path, dark: Bool)] = []
            if dolomite {  // cenge orizzontali, tipiche della dolomia
                for j in 1..<5 {
                    let n = Double(j), y = -h + h * (0.16 + n * 0.15), w = 7 + h * 0.05 * n
                    let c = x + (hash(id + n * 3) - 0.5) * 12
                    var line = Path()
                    line.addLines([pt(c - w, y + 1.5), pt(c - w * 0.2, y - 0.6), pt(c + w, y + 1)])
                    ledges.append((line, j % 2 == 1))
                }
            }
            return Peak(from: min(end, x - h * 0.4) - 12, to: max(end, x + h * 0.4) + 12, top: -h,
                        dark: Self.shape(flank + edge.reversed()), light: Self.shape(edge + inner.dropFirst().reversed()),
                        gullies: gullies, ledges: ledges)
        }
    }

    private static func shape(_ points: [CGPoint]) -> Path {
        var path = Path()
        path.addLines(points)
        path.closeSubpath()
        return path
    }

    /// Con l'origine sulla linea di base e l'asse x in coordinate del mondo.
    func draw(_ g: inout Pen, _ off: Double, _ W: Double, _ pal: Palette, _ tint: RGB) {
        let dark = mix(mix(tint, pal.m3, 0.42), pal.top, 0.16), light = mix(tint, pal.sun, 0.5 - pal.night * 0.25)
        let snow = mix(mix(pal.sun, pal.cloud, 0.4), pal.ground, pal.night * 0.55)
        func fade(_ c: RGB, _ q: Double, _ y: Double) -> GraphicsContext.Shading {
            .linearGradient(Gradient(stops: [.init(color: Color(c, q), location: 0), .init(color: Color(c, q * 0.6), location: 0.75), .init(color: Color(c, 0), location: 1)]),
                            startPoint: pt(0, y), endPoint: pt(0, 4))
        }
        for peak in peaks where peak.to > off - 10 && peak.from < off + W + 10 {
            g.fill(peak.dark, fade(dark, 0.85, peak.top))
            g.fill(peak.light, fade(light, 0.75, peak.top))
            for one in peak.gullies { g.fill(one.path, .color(Color(one.snow ? snow : dark, 0.7))) }
            for one in peak.ledges { g.stroke(one.path, one.dark ? dark : light, 0.6, width: 1.3) }
        }
    }
}
