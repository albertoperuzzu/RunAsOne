import BackgroundTasks
import SwiftUI
import UserNotifications

@main
struct RunAsOneApp: App {
    static let refreshTask = "app.runasone.ios.refresh"

    @UIApplicationDelegateAdaptor private var delegate: AppDelegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            if let name = SceneGallery.wanted { SceneGallery(name: name) } else { root }
            #else
            root
            #endif
        }
        .onChange(of: phase) { _, now in
            switch now {
            case .active: Task { await SyncEngine.shared.opened() }
            case .background: Self.scheduleRefresh()
            default: break
            }
        }
        // Rete di sicurezza: se una notifica di Salute si perde, e per tenere viva la sessione.
        .backgroundTask(.appRefresh(Self.refreshTask)) {
            await Self.scheduleRefresh()
            await SyncEngine.shared.refresh()
        }
    }

    private var root: some View {
        RootView().environment(SyncEngine.shared).environment(Club.shared).environment(Router.shared)
    }

    private static func scheduleRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: refreshTask)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 6 * 3600)
        try? BGTaskScheduler.shared.submit(request)
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    /// iOS riapre l'app in background quando arriva una corsa: gli osservatori di Salute
    /// vanno registrati qui, altrimenti la notifica si perde.
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        SyncEngine.shared.start()
        return true
    }

    /// Un tocco sull'avviso apre la squadra.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        if let team = response.notification.request.content.userInfo["team"] as? Int { Router.shared.open(.team(team), in: .teams) }
    }
}
