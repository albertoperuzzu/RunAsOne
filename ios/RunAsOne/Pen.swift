import SwiftUI

/// Colore 0...255, con le stesse miscele del sito.
typealias RGB = SIMD3<Double>

func rgb(_ hex: Int) -> RGB { RGB(Double(hex >> 16 & 255), Double(hex >> 8 & 255), Double(hex & 255)) }
func mix(_ a: RGB, _ b: RGB, _ t: Double) -> RGB { a + (b - a) * t }
func clamp(_ v: Double, _ a: Double = 0, _ b: Double = 1) -> Double { max(a, min(b, v)) }
/// Caso ripetibile: stesso numero, stesso albero.
func hash(_ n: Double) -> Double {
    let s = sin(n * 127.1 + 11.7) * 43758.5453
    return s - s.rounded(.down)
}

extension Color {
    init(_ c: RGB, _ alpha: Double = 1) {
        self.init(.sRGB, red: c.x / 255, green: c.y / 255, blue: c.z / 255, opacity: alpha)
    }
    init(hex: Int) { self.init(rgb(hex)) }
}

/// Le chiamate del canvas del sito sopra GraphicsContext: la scena resta la stessa riga per riga.
struct Pen {
    private(set) var ctx: GraphicsContext
    private var saved: [GraphicsContext] = []
    private var path = Path()

    init(_ ctx: GraphicsContext) { self.ctx = ctx }

    mutating func save() { saved.append(ctx) }
    mutating func restore() { if let last = saved.popLast() { ctx = last } }
    mutating func translate(_ x: Double, _ y: Double) { ctx.translateBy(x: x, y: y) }
    mutating func scale(_ s: Double) { ctx.scaleBy(x: s, y: s) }
    mutating func rotate(_ radians: Double) { ctx.rotate(by: .radians(radians)) }
    mutating func clip() { ctx.clip(to: path) }
    mutating func clip(_ path: Path) { ctx.clip(to: path) }
    mutating func concat(_ matrix: CGAffineTransform) { ctx.concatenate(matrix) }

    mutating func begin() { path = Path() }
    mutating func move(_ x: Double, _ y: Double) { path.move(to: CGPoint(x: x, y: y)) }
    mutating func line(_ x: Double, _ y: Double) {
        if path.isEmpty { move(x, y) } else { path.addLine(to: CGPoint(x: x, y: y)) }
    }
    mutating func quad(_ cx: Double, _ cy: Double, _ x: Double, _ y: Double) {
        path.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: cx, y: cy))
    }
    mutating func curve(_ ax: Double, _ ay: Double, _ bx: Double, _ by: Double, _ x: Double, _ y: Double) {
        path.addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: ax, y: ay), control2: CGPoint(x: bx, y: by))
    }
    mutating func arc(_ x: Double, _ y: Double, _ r: Double, _ from: Double, _ to: Double) {
        path.addArc(center: CGPoint(x: x, y: y), radius: r, startAngle: .radians(from), endAngle: .radians(to), clockwise: false)
    }
    mutating func circle(_ x: Double, _ y: Double, _ r: Double) {
        path.addEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
    }
    mutating func ellipse(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ turn: Double = 0) {
        let box = Path(ellipseIn: CGRect(x: -rx, y: -ry, width: rx * 2, height: ry * 2))
        path.addPath(box, transform: CGAffineTransform(translationX: x, y: y).rotated(by: turn))
    }
    mutating func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double) { path.addRect(CGRect(x: x, y: y, width: w, height: h)) }
    mutating func round(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ r: Double) {
        path.addRoundedRect(in: CGRect(x: x, y: y, width: w, height: h), cornerSize: CGSize(width: r, height: r))
    }
    mutating func close() { path.closeSubpath() }

    func fill(_ color: RGB, _ alpha: Double = 1) { ctx.fill(path, with: .color(Color(color, alpha))) }
    func fill(_ shading: GraphicsContext.Shading) { ctx.fill(path, with: shading) }
    func fill(_ path: Path, _ shading: GraphicsContext.Shading) { ctx.fill(path, with: shading) }
    func stroke(_ color: RGB, _ alpha: Double = 1, width: Double) {
        ctx.stroke(path, with: .color(Color(color, alpha)), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
    }
    func stroke(_ path: Path, _ color: RGB, _ alpha: Double = 1, width: Double) {
        ctx.stroke(path, with: .color(Color(color, alpha)), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
    }
    func dashes(_ color: RGB, width: Double, _ dash: [CGFloat], phase: Double) {
        ctx.stroke(path, with: .color(Color(color)), style: StrokeStyle(lineWidth: width, lineCap: .butt, dash: dash, dashPhase: phase))
    }
    /// Linea spezzata con le estremità tonde.
    func trace(_ points: [CGPoint], _ width: Double, _ color: RGB, _ alpha: Double = 1) {
        var path = Path()
        path.addLines(points)
        stroke(path, color, alpha, width: width)
    }
    func poly(_ points: [CGPoint], _ color: RGB, _ alpha: Double = 1) {
        var path = Path()
        path.addLines(points)
        path.closeSubpath()
        ctx.fill(path, with: .color(Color(color, alpha)))
    }
    func disc(_ x: Double, _ y: Double, _ r: Double, _ color: RGB) {
        ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(Color(color)))
    }
    func rect(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ color: RGB, _ alpha: Double = 1) {
        ctx.fill(Path(CGRect(x: x, y: y, width: w, height: h)), with: .color(Color(color, alpha)))
    }
    func rect(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ shading: GraphicsContext.Shading) {
        ctx.fill(Path(CGRect(x: x, y: y, width: w, height: h)), with: shading)
    }

    /// Segmento che si assottiglia, con le estremità tonde: braccia e gambe.
    mutating func limb(_ a: CGPoint, _ b: CGPoint, _ ra: Double, _ rb: Double, _ color: RGB) {
        let angle = atan2(b.y - a.y, b.x - a.x)
        begin()
        arc(a.x, a.y, ra, angle + .pi / 2, angle + .pi * 1.5)
        arc(b.x, b.y, rb, angle - .pi / 2, angle + .pi / 2)
        close()
        fill(color)
    }
}
