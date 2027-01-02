import Foundation

/// Sport con una scena propria, nell'ordine in cui si scelgono. Come frontend/src/lib/sport.ts.
enum SceneSport: String, CaseIterable, Identifiable {
    case run, trail, ride, mtb, hike

    var id: String { rawValue }
    /// Il nome che finisce nel tipo di un'uscita: lo stesso del sito.
    var label: String {
        switch self {
        case .run: "Corsa"
        case .trail: "Trail"
        case .ride: "Bici"
        case .mtb: "MTB"
        case .hike: "Escursionismo"
        }
    }
    var last: String {
        switch self {
        case .run: "Ultima corsa"
        case .trail: "Ultimo trail"
        case .ride: "Ultimo giro in bici"
        case .mtb: "Ultimo giro in MTB"
        case .hike: "Ultima escursione"
        }
    }

    /// Dal tipo delle varie fonti (trail_running, MountainBikeRide, "Bici da corsa"). Nel dubbio si corre.
    init(type: String?) {
        let t = (type ?? "").lowercased()
        func any(_ words: String...) -> Bool { words.contains { t.contains($0) } }
        if any("mountain", "mtb") {
            self = .mtb
        } else if any("trail") {
            self = .trail
        } else if any("hik", "walk", "escurs", "cammin", "trek") {
            self = .hike
        } else if any("bik", "cycl", "ride", "bici", "cicl") {
            self = .ride
        } else {
            self = .run
        }
    }

    var bike: Bool { self == .ride || self == .mtb }

    /// speed: punti al secondo del terreno; cad: cicli al secondo; amp: ondulazione; tilt: pendenza (+ sale); gap: distanza tra le persone.
    struct World { let speed, cad, amp, tilt, gap: Double }
    var world: World {
        switch self {
        case .run: World(speed: 150, cad: 1.42, amp: 0, tilt: 0, gap: 68)
        case .trail: World(speed: 135, cad: 1.36, amp: 6, tilt: 0.12, gap: 70)
        case .ride: World(speed: 330, cad: 1.35, amp: 0, tilt: 0, gap: 92)
        case .mtb: World(speed: 235, cad: 1.05, amp: 7, tilt: -0.05, gap: 112)
        case .hike: World(speed: 78, cad: 0.82, amp: 4, tilt: 0.06, gap: 76)
        }
    }
    /// Pendenza sullo schermo: con uno largo il dislivello tra i bordi resta lo stesso.
    func tilt(_ W: Double) -> Double {
        let most = (self == .trail ? 92.0 : 44.0) / max(W, 1)
        return max(-most, min(most, world.tilt))
    }
}

extension Run {
    var scene: SceneSport { SceneSport(type: activityType ?? category) }
}
extension Event {
    var scene: SceneSport { SceneSport(type: eventType) }
}

extension Palette {
    /// I colori del luogo, sotto la stessa luce della scena.
    func at(_ sport: SceneSport) -> Palette {
        guard sport != .run else { return self }
        var p = self
        func to(_ key: WritableKeyPath<Palette, RGB>, _ hex: Int, _ q: Double) {
            let lit = mix(mix(rgb(hex), tint, warm * 0.55), ground, night * 0.72)
            p[keyPath: key] = mix(self[keyPath: key], lit, q)
        }
        switch sport {
        case .run: break
        case .ride:
            to(\.m2, 0x8fa96a, 0.45); to(\.m3, 0xa9a84e, 0.6); to(\.hill, 0xd9a441, 0.72)
            to(\.road, 0x6d7182, 0.85); to(\.ground, 0x3a3a22, 0.4)
        case .trail:
            to(\.m1, 0x8fa3bd, 0.5); to(\.m2, 0x6d829c, 0.5); to(\.m3, 0x56737a, 0.5)
            to(\.hill, 0x4d6b55, 0.5); to(\.road, 0xb3a894, 0.75)
        case .mtb:
            to(\.m2, 0x5d9a78, 0.5); to(\.m3, 0x2f7350, 0.65); to(\.hill, 0x1d5638, 0.7)
            to(\.tree, 0x123d29, 0.7); to(\.road, 0xa8612f, 0.8); to(\.ground, 0x2c1d14, 0.6)
        case .hike:
            to(\.m1, 0xd9a58c, 0.65); to(\.m2, 0x7fa07c, 0.5); to(\.m3, 0x6fa356, 0.6)
            to(\.hill, 0x7db04f, 0.7); to(\.road, 0xcdb083, 0.7); to(\.ground, 0x1f4426, 0.5)
        }
        return p
    }
}
