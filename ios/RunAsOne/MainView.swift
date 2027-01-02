import Observation
import SwiftUI

/// Dove siamo: una pila di schermate per ogni scheda.
@MainActor
@Observable
final class Router {
    static let shared = Router()
    enum Tab: Hashable { case home, calendar, teams, paths, runs }

    var tab = Tab.home
    private var stacks: [Tab: NavigationPath] = [:]

    func stack(_ tab: Tab) -> Binding<NavigationPath> {
        _ = stacks[tab]  // letto qui, chi disegna la pila si aggiorna quando cambia
        return Binding(get: { self.stacks[tab] ?? NavigationPath() }, set: { self.stacks[tab] = $0 })
    }
    func push<Value: Hashable>(_ value: Value) { stacks[tab, default: NavigationPath()].append(value) }
    /// Apre una schermata in un'altra scheda, da capo.
    func open(_ place: Place, in tab: Tab) {
        self.tab = tab
        stacks[tab] = NavigationPath([place])
    }
    func reset() {
        tab = .home
        stacks = [:]
    }
}

struct MainView: View {
    @Environment(Router.self) private var router

    var body: some View {
        @Bindable var router = router
        TabView(selection: $router.tab) {
            Stack(tab: .home) { HomeView() }.tabItem { Label("Home", systemImage: "house.fill") }.tag(Router.Tab.home)
            Stack(tab: .calendar) { CalendarView() }.tabItem { Label("Calendario", systemImage: "calendar") }.tag(Router.Tab.calendar)
            Stack(tab: .teams) { TeamsView() }.tabItem { Label("Squadre", systemImage: "person.3.fill") }.tag(Router.Tab.teams)
            Stack(tab: .paths) { PathsView() }.tabItem { Label("Percorsi", systemImage: "point.topleft.down.to.point.bottomright.curvepath.fill") }.tag(Router.Tab.paths)
            Stack(tab: .runs) { RunsView() }.tabItem { Label("Corse", systemImage: "figure.run") }.tag(Router.Tab.runs)
        }
        .tint(.hot)
        .sensoryFeedback(.selection, trigger: router.tab)
        .modifier(MinimizeTabBar())
    }

    private struct Stack<Content: View>: View {
        @Environment(Router.self) private var router
        let tab: Router.Tab
        @ViewBuilder let content: Content
        var body: some View {
            NavigationStack(path: router.stack(tab)) {
                content
                    .navigationDestination(for: Run.self) { RunView(run: $0) }
                    .navigationDestination(for: Place.self) { place in
                        switch place {
                        case .team(let id): TeamView(id: id)
                        case .event(let team, let id): EventView(team: team, id: id)
                        case .notices: NoticesView()
                        case .trend: TrendScreen()
                        }
                    }
            }
            .tint(.primary)  // bianco sulla scena, nero sul foglio
        }
    }
}

/// Su iOS 26 e successivi la barra in basso si riduce da sola scorrendo in basso, come nelle altre app.
private struct MinimizeTabBar: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.tabBarMinimizeBehavior(.onScrollDown)
        } else {
            content
        }
    }
}
