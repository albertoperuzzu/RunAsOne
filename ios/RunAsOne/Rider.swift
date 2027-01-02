import SwiftUI

/// Bici e ciclista, come in frontend/src/design/scene.ts.

private func pt(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x, y: y) }
private func along(_ a: CGPoint, _ b: CGPoint, _ t: Double) -> CGPoint { pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) }

/// Articolazione in mezzo a due punti (ginocchio o gomito). side: da che parte piega.
private func joint(_ a: CGPoint, _ b: CGPoint, _ l1: Double, _ l2: Double, _ side: Double) -> CGPoint {
    let dx: Double = b.x - a.x, dy: Double = b.y - a.y
    let n = hypot(dx, dy), d = min(n, l1 + l2 - 0.05)
    let k: Double = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    let h: Double = max(0, l1 * l1 - k * k).squareRoot()
    return pt(a.x + (dx * k + dy * h * side) / n, a.y + (dy * k - dx * h * side) / n)
}

private func helmet(_ g: inout Pen, _ color: RGB, _ tone: Tone, visor: Bool) {
    let dark = tone(mix(color, RGB(20, 20, 40), 0.55))
    g.trace([pt(-2, -2), pt(0.5, 7)], 0.9, tone(RGB(30, 30, 40)))
    g.begin()
    g.move(-9.4, -1.6)
    g.curve(-11, -12.5, 3, -15, 8, -5.6)
    g.quad(0, -4.4, -9.4, -1.6)
    g.fill(tone(color))
    for (a, b, l) in [(-6.4, -7.0, 4.4), (-1.6, -9.0, 5.0), (3.0, -8.4, 3.2)] {
        g.trace([pt(a, b), pt(a + l, b - 0.6 + l * 0.18)], 1.5, dark)
    }
    if visor { g.poly([pt(3.5, -8.6), pt(13.6, -7.4), pt(13, -5.9), pt(6, -5)], dark) }
}

/// Disegna chi pedala con le ruote a terra nell'origine. Restituisce dove sta il faro.
/// wheel: angolo delle ruote; ph: giro di pedali; air: 0...1 mentre è in volo.
func drawRider(_ g: inout Pen, _ look: Look, _ ph: Double, wheel: Double, _ pal: Palette, mtb: Bool, air: Double) -> CGPoint {
    let tone: Tone = { mix($0, pal.tint, pal.warm) }
    let far: Tone = { tone(mix($0, pal.ground, 0.32)) }
    let wr = mtb ? 20 : 19.5
    let rear = pt(-26, -wr), front = pt(mtb ? 30 : 27, -wr), bb = pt(-3, -17)
    let up = mtb ? 5 * air : 0  // in volo ci si alza dalla sella
    let beat = sin(ph * 4 * .pi)
    let hip = pt(-12 - up, -53.5 - up * 1.3 + beat * 0.5)
    let lean = (mtb ? 33 : 43) + beat * 0.8
    let sh = step(hip, -28, -lean), grip = mtb ? pt(21.5, -60) : pt(25, -56.5)
    let ink = tone(RGB(28, 28, 38)), steel = tone(RGB(196, 200, 210)), frame = tone(look.shoe)

    func foot(_ p: Double) -> CGPoint { pt(bb.x + cos(p * 2 * .pi) * 10, bb.y + sin(p * 2 * .pi) * 10) }
    func leg(_ g: inout Pen, _ p: Double, _ c: Tone) {
        let pd = foot(p), an = pt(pd.x - 3.6, pd.y - 5), kn = joint(hip, an, 23.5, 23, 1)
        let calf = look.long ? c(look.short) : c(look.skin)
        g.limb(kn, an, 4, 2.5, calf)
        g.limb(hip, kn, 6.6, 4.1, calf)
        g.limb(an, along(an, kn, 0.17), 2.6, 2.7, c(RGB(245, 245, 245)))
        if !look.long { g.limb(hip, along(hip, kn, 0.6), 7.2, mtb ? 6.5 : 5.6, c(look.short)) }
        g.limb(pt(an.x - 0.6, an.y + 1.6), pt(pd.x + 4.4, pd.y - 1.4), 2.9, 1.9, c(mix(look.shoe, RGB(255, 255, 255), 0.5)))
    }
    func arm(_ g: inout Pen, _ c: Tone) {
        let s0 = pt(sh.x + 0.6, sh.y + 2.4), el = joint(s0, grip, 14, 12.5, -1)
        g.limb(el, grip, 2.7, 2.1, c(look.skin))
        g.limb(s0, el, 3.3, 2.7, c(look.skin))
        g.limb(s0, along(s0, el, 0.47), 4.1, 3.9, c(look.top))
        g.disc(grip.x, grip.y, 2.8, c(RGB(30, 30, 40)))
    }

    arm(&g, far)
    g.trace([bb, foot(ph + 0.5)], 2, ink)
    leg(&g, ph + 0.5, far)
    for w in [rear, front] {
        let tyre = mtb ? 4.6 : 2.3
        g.begin()
        for i in 0..<7 {
            let a = wheel + Double(i) * .pi / 7, dx = cos(a) * wr, dy = sin(a) * wr
            g.move(w.x - dx, w.y - dy)
            g.line(w.x + dx, w.y + dy)
        }
        g.stroke(tone(RGB(200, 205, 215)), 0.7, width: 0.5)
        g.begin(); g.circle(w.x, w.y, wr - tyre / 2); g.stroke(ink, width: tyre)
        if mtb {  // tasselli
            g.begin(); g.circle(w.x, w.y, wr); g.dashes(ink, width: 1.6, [2.2, 2.4], phase: -wheel * wr)
        }
        g.begin(); g.circle(w.x, w.y, wr - tyre - 0.6); g.stroke(steel, width: 1)
        g.disc(w.x, w.y, 2.2, steel)
    }
    let seat = pt(-10.5, mtb ? -40 : -44), headT = pt(mtb ? 17.5 : 18, -52), headB = pt(mtb ? 20 : 19.5, -43)
    g.trace([rear, bb], 1.9, frame)
    g.trace([rear, seat], 1.7, frame)
    g.trace([headB, front], mtb ? 3.6 : 2.2, mtb ? ink : frame)
    if mtb { g.trace([headB, pt(headB.x + 4.6, headB.y + 9)], 2.6, steel) }
    g.trace([seat, bb, headB, headT, seat], mtb ? 3.6 : 3, frame)
    g.trace([seat, pt(-12, -47.5)], 2, steel)
    g.limb(pt(-17.5, -48.3), pt(-6.5, -47.6), 1.9, 1.2, ink)
    if mtb {
        g.trace([headT, pt(18.5, -57), pt(22, -60)], 2.2, ink)
    } else {
        g.trace([headT, pt(18, -56), pt(24, -57.2), pt(27.4, -54), pt(26, -48.5), pt(22.4, -47.6)], 2, ink)
    }
    g.disc(bb.x, bb.y, 4.6, ink)
    g.disc(bb.x, bb.y, 2, steel)
    g.trace([bb, foot(ph)], 2.4, steel)
    leg(&g, ph, tone)
    let hd = step(sh, -13.5, -lean * 0.62)
    g.limb(step(sh, -4, -lean * 0.8), hd, 3, 3, far(look.skin))
    g.save()  // stesso busto della corsa, inclinato sul manubrio
    g.translate(hip.x, hip.y)
    g.rotate(lean * rad)
    g.begin()
    g.move(-6.8, -1.5)
    g.quad(-8.6, -16, -6.4, -29.5)
    g.quad(-2, -33.6, 3.8, -31)
    g.quad(8.2, -21, 6.6, -0.6)
    g.close()
    g.fill(tone(look.top))
    g.clip()
    g.begin(); g.ellipse(7.5, -12, 4.6, 18, 0.1)
    g.fill(tone(mix(look.top, pal.ground, 0.3)), 0.5)
    g.restore()
    g.save()
    g.translate(hd.x, hd.y)
    g.rotate((mtb ? 2 : 6) * rad)
    var under = look
    if look.style != .coda { under.style = .corti }
    drawHead(&g, under, tone, swing: beat * 1.4)
    helmet(&g, mix(look.top, RGB(255, 255, 255), 0.25), tone, visor: mtb)
    g.restore()
    arm(&g, tone)
    return pt(grip.x + 3, grip.y)
}
