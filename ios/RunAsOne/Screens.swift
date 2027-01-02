import SwiftUI

extension Color {
    static let ink = Color(red: 0.063, green: 0.063, blue: 0.078)
    static let muted = Color(red: 0.4, green: 0.4, blue: 0.43)
    static let paper = Color(red: 0.949, green: 0.949, blue: 0.969)
}

struct RootView: View {
    @EnvironmentObject private var engine: SyncEngine

    var body: some View {
        switch engine.step {
        case .login: LoginView()
        case .consent: ConsentView()
        case .home: HomeView()
        }
    }
}

/// Testata illustrata e foglio, come nel sito.
struct Page<Content: View>: View {
    let title: String
    let subtitle: String
    @ViewBuilder let content: Content

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                Color.clear.frame(height: 300)
                    .background(alignment: .center) {
                        Image("Hero").resizable().scaledToFill().frame(height: 440).accessibilityHidden(true)
                    }
                    .clipped()
                    .overlay(alignment: .bottomLeading) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(title)
                                .font(.system(size: 46, weight: .black).width(.condensed).italic())
                                .minimumScaleFactor(0.6).lineLimit(1)
                                .accessibilityAddTraits(.isHeader)
                            Text(subtitle).font(.callout.weight(.medium))
                        }
                        .foregroundStyle(.white)
                        .shadow(color: .black.opacity(0.35), radius: 8, y: 1)
                        .padding(.horizontal, 20).padding(.bottom, 48)
                    }
                VStack(alignment: .leading, spacing: 18) { content }
                    .padding(.horizontal, 18).padding(.vertical, 26)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.paper, in: .rect(topLeadingRadius: 34, topTrailingRadius: 34))
                    .padding(.top, -34)
            }
        }
        .background(Color.paper)
        .ignoresSafeArea(edges: .top)
        .scrollBounceBehavior(.basedOnSize)
        .foregroundStyle(Color.ink)
        .preferredColorScheme(.light)
    }
}

struct Card<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 14) { content }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.white, in: .rect(cornerRadius: 24))
    }
}

struct MainButton: View {
    let title: String
    var busy = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                Text(title).opacity(busy ? 0 : 1)
                if busy { ProgressView().tint(.white) }
            }
            .font(.headline).foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(Color.ink, in: .capsule)
        }
        .disabled(busy)
    }
}

struct ErrorText: View {
    let text: String?
    var body: some View {
        if let text { Text(text).font(.subheadline.weight(.medium)).foregroundStyle(Color.accentColor) }
    }
}

struct LoginView: View {
    @EnvironmentObject private var engine: SyncEngine
    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false

    var body: some View {
        Page(title: "RunAsOne", subtitle: "Le corse del tuo Apple Watch, da sole.") {
            VStack(spacing: 12) {
                TextField("Email", text: $email)
                    .textContentType(.username).keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .submitLabel(.next)
                    .modifier(Field())
                SecureField("Password", text: $password)
                    .textContentType(.password).submitLabel(.go).onSubmit(login)
                    .modifier(Field())
            }
            ErrorText(text: error ?? engine.message)
            MainButton(title: "Accedi", busy: busy, action: login)
            Link("Non hai un account? Crealo sul sito", destination: API.site)
                .font(.subheadline).frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private func login() {
        guard !email.isEmpty, !password.isEmpty, !busy else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                try await engine.login(email: email.trimmingCharacters(in: .whitespaces), password: password)
            } catch is URLError {
                error = "Connessione assente. Riprova."
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private struct Field: ViewModifier {
        func body(content: Content) -> some View {
            content.padding(.horizontal, 18).frame(minHeight: 54).background(.white, in: .rect(cornerRadius: 18))
        }
    }
}

struct ConsentView: View {
    @EnvironmentObject private var engine: SyncEngine
    @State private var busy = false

    var body: some View {
        Page(title: "Collega Salute", subtitle: "Una volta sola, poi fa tutto da sé.") {
            Card {
                row("figure.run", "Cosa leggo", "Corse ed escursioni, anche passate: percorso, distanza, battito, passo, potenza, passi. Nient'altro.")
                row("person.2", "Cosa vede il tuo team", "Data, distanza, tempo e percorso delle corse.")
                row("lock", "Cosa vedi solo tu", "Battito, potenza e tutta l'analisi.")
            }
            Text("Nella prossima schermata premi \"Attiva tutte\", poi \"Consenti\".")
                .font(.subheadline).foregroundStyle(Color.muted)
            ErrorText(text: engine.message)
            MainButton(title: "Continua", busy: busy) {
                busy = true
                Task {
                    await engine.connectHealth()
                    busy = false
                }
            }
            Link("Informativa sulla privacy", destination: API.site.appending(path: "privacy.html"))
                .font(.subheadline).frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private func row(_ icon: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon).font(.title3).foregroundStyle(Color.accentColor).frame(width: 30)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Color.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct HomeView: View {
    @EnvironmentObject private var engine: SyncEngine
    @State private var leaving = false

    var body: some View {
        Page(title: engine.sending == nil ? "Tutto a posto" : "Invio le corse", subtitle: subtitle) {
            Card {
                if let sending = engine.sending {
                    ProgressView(value: Double(sending.done), total: Double(max(sending.total, 1)))
                    Text("\(sending.done) di \(sending.total)").font(.subheadline).foregroundStyle(Color.muted)
                } else if engine.sentCount == 0, engine.lastSync != nil {
                    Text("Nessuna corsa trovata").font(.headline)
                    Text("Se ne hai già fatte, manca il permesso: apri Salute, tocca la foto profilo, App, RunAsOne e attiva tutto.")
                        .font(.subheadline).foregroundStyle(Color.muted)
                    Link("Apri Salute", destination: URL(string: "x-apple-health://")!).font(.headline).frame(minHeight: 44)
                } else {
                    Text("\(engine.sentCount)").font(.system(size: 54, weight: .black).width(.condensed).italic())
                        .accessibilityIdentifier("sentCount")
                    Text(engine.sentCount == 1 ? "corsa inviata a RunAsOne" : "corse inviate a RunAsOne")
                        .font(.subheadline).foregroundStyle(Color.muted)
                }
            }
            ErrorText(text: engine.message)
            Text("Corri con Apple Watch e basta. La corsa arriva qui quando sblocchi l'iPhone. Non chiudere l'app scorrendola via, o iOS smette di svegliarla.")
                .font(.subheadline).foregroundStyle(Color.muted)
            MainButton(title: "Controlla adesso", busy: engine.sending != nil) { Task { await engine.sync() } }
            HStack {
                Link("Apri RunAsOne", destination: API.site)
                Spacer()
                Button("Esci") { leaving = true }.foregroundStyle(Color.muted)
            }
            .font(.subheadline.weight(.semibold)).frame(minHeight: 44)
        }
        .confirmationDialog("Le corse nuove non arriveranno più finché non rientri.", isPresented: $leaving, titleVisibility: .visible) {
            Button("Esci", role: .destructive) { engine.logout() }
        }
    }

    private var subtitle: String {
        guard let last = engine.lastSync else { return "Primo controllo in corso." }
        return "Ultimo controllo: " + last.formatted(.relative(presentation: .named).locale(Locale(identifier: "it_IT")))
    }
}
