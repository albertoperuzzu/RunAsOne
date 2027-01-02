#if DEBUG
import SwiftUI

/// Solo per le prove: la scena di uno sport con due luci, senza accesso né server.
/// Si apre con RUNASONE_SCENE=trail; con "cambia" passa da uno sport all'altro.
struct SceneGallery: View {
    static let wanted = ProcessInfo.processInfo.environment["RUNASONE_SCENE"]

    let name: String
    @State private var day = RunnerScene(light: .mattina, ids: [1, 2, 3, 4, 5], foot: 62)
    @State private var night = RunnerScene(light: .tramonto, ids: [2, 4, 1], foot: 62)
    @State private var turn = 0

    private var sport: SceneSport { SceneSport(rawValue: name) ?? SceneSport.allCases[turn % SceneSport.allCases.count] }

    var body: some View {
        VStack(spacing: 4) {
            RunnerView(scene: day, sport: sport)
            RunnerView(scene: night, sport: sport)
        }
        .ignoresSafeArea()
        .overlay(alignment: .bottom) { Text("Scena \(sport.rawValue)").font(.caption).padding(6).background(.white, in: .capsule) }
        .task {
            if name == "notte" { night.setLight(.notte) }
            guard name == "cambia" else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1.5))
                turn += 1
            }
        }
    }
}
#endif
