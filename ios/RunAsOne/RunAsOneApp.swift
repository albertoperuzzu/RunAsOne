import BackgroundTasks
import SwiftUI

@main
struct RunAsOneApp: App {
    static let refreshTask = "app.runasone.ios.refresh"

    @UIApplicationDelegateAdaptor private var delegate: AppDelegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView().environmentObject(SyncEngine.shared)
        }
        .onChange(of: phase) { _, now in
            switch now {
            case .active: Task { await SyncEngine.shared.sync() }
            case .background: Self.scheduleRefresh()
            default: break
            }
        }
        // Rete di sicurezza: se una notifica di Salute si perde, e per tenere viva la sessione.
        .backgroundTask(.appRefresh(Self.refreshTask)) {
            await Self.scheduleRefresh()
            await SyncEngine.shared.sync()
        }
    }

    private static func scheduleRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: refreshTask)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 6 * 3600)
        try? BGTaskScheduler.shared.submit(request)
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    /// iOS riapre l'app in background quando arriva una corsa: gli osservatori di Salute
    /// vanno registrati qui, altrimenti la notifica si perde.
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        SyncEngine.shared.start()
        return true
    }
}
