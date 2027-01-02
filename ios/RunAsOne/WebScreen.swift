import SwiftUI
import WebKit

struct WebPage: Identifiable { let title, path: String; var id: String { path } }

/// Una pagina del sito già con l'accesso fatto, per le poche cose che restano sul web.
struct WebScreen: View {
    let page: WebPage
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            Browser(path: page.path).ignoresSafeArea(edges: .bottom)
                .navigationTitle(page.title).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() } } }
        }
        .tint(.hotText)
    }

    private struct Browser: UIViewRepresentable {
        let path: String
        func makeUIView(context: Context) -> WKWebView {
            let config = WKWebViewConfiguration()
            config.websiteDataStore = .nonPersistent()  // la sessione sta solo nel Portachiavi
            let view = WKWebView(frame: .zero, configuration: config)
            view.allowsBackForwardNavigationGestures = true
            let request = URLRequest(url: API.site.appending(path: path))
            if let cookie = SyncEngine.shared.api.webCookie() {
                config.websiteDataStore.httpCookieStore.setCookie(cookie) { view.load(request) }
            } else {
                view.load(request)
            }
            return view
        }
        func updateUIView(_ view: WKWebView, context: Context) {}
    }
}
