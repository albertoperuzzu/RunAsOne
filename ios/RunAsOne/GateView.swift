import SwiftUI

struct RootView: View {
    @EnvironmentObject private var engine: SyncEngine

    var body: some View {
        ZStack {
            switch engine.step {
            case .login: GateView().transition(.opacity)
            case .consent: ConsentView().transition(.opacity)
            case .home: MainView().transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.45), value: engine.step)
        .preferredColorScheme(.light)
    }
}

/// Ingresso e accesso: un'unica scena, che cambia luce quando si passa dall'uno all'altro.
struct GateView: View {
    @EnvironmentObject private var engine: SyncEngine
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var scene = RunnerScene(light: lightFor(Date()), ids: [1, 2, 3, 4, 5], foot: 250)
    @State private var signing = false
    @State private var creating = false
    @State private var leaving = false
    @State private var landed = false
    private let now = lightFor(Date())

    var body: some View {
        ZStack {
            Color(Palette.of(signing ? loginLight : now).ground).ignoresSafeArea()
            RunnerView(scene: scene).ignoresSafeArea()
            if signing { login } else { welcome }
        }
        .foregroundStyle(.white)
        .statusBar(light: true)
        .onAppear {
            if engine.message != nil { open() }  // sessione scaduta: si va dritti all'accesso
            withAnimation(still ? nil : .spring(duration: 0.7, bounce: 0.25)) { landed = true }
        }
    }

    private var loginLight: Light { now == .tramonto ? .notte : .tramonto }

    private func open(creating: Bool = false) {
        self.creating = creating
        scene.setLight(loginLight)
        scene.footTo = 96
        withAnimation(still ? nil : .spring(duration: 0.6, bounce: 0.3)) { signing = true }
    }
    private func close() {
        scene.setLight(now)
        scene.footTo = 250
        withAnimation(still ? nil : .spring(duration: 0.5)) { signing = false }
    }

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: -26) {
                ForEach(Array(["Run", "As", "One"].enumerated()), id: \.offset) { i, word in
                    Text(word)
                        .offset(x: landed ? 0 : -320)
                        .animation(still ? nil : .spring(duration: 0.7, bounce: 0.2).delay(Double(i) * 0.07), value: landed)
                }
            }
            .font(.custom("RunAsOneDisplay-Black", fixedSize: 128)).kerning(-3)
            .accessibilityElement(children: .ignore).accessibilityLabel("RunAsOne").accessibilityAddTraits(.isHeader)
            Text("Corri con Apple Watch.\nIl resto arriva da solo.").font(.title3.weight(.semibold)).padding(.top, 4)
            Spacer()
            VStack(spacing: 10) {
                Button { open() } label: { Pill(title: "Accedi", kind: .white) }
                Button { open(creating: true) } label: { Pill(title: "Crea un account", kind: .clear) }
                HStack(spacing: 24) {
                    Link("Privacy", destination: API.site.appending(path: "privacy.html"))
                    Link("Termini", destination: API.site.appending(path: "terms.html"))
                }
                .font(.footnote).underline().frame(minHeight: 44)
            }
            .buttonStyle(Press(scale: 0.96))
        }
        .padding(.horizontal, 20)
        .transition(.move(edge: .leading).combined(with: .opacity))
    }

    private var login: some View {
        ScrollView {
            VStack(spacing: 12) {
                HStack {
                    Button(action: close) { GlassIcon(name: "chevron.left") }.accessibilityLabel("Indietro")
                    Spacer()
                    Logo()
                }
                LoginBib(creating: $creating, leaving: leaving) {
                    leaving = true
                    scene.cheer()
                    scene.zoomTo = 1.28
                    if !still { try? await Task.sleep(for: .milliseconds(820)) }
                    await engine.enter()
                }
            }
            .padding(.horizontal, 20)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .transition(.move(edge: .top).combined(with: .opacity))
    }
}

/// Pettorale appuntato con quattro spille: qui si scrivono email e password.
private struct LoginBib: View {
    @EnvironmentObject private var engine: SyncEngine
    @Binding var creating: Bool
    let leaving: Bool
    let onEnter: () async -> Void

    /// Sul simulatore la password suggerita da iOS blocca il campo: nelle prove si spegne.
    #if DEBUG
    private static let suggests = !DebugSeed.enabled
    #else
    private static let suggests = true
    #endif

    private enum Field { case name, email, password }
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @State private var visible = false
    @State private var error: String?
    @State private var busy = false
    @State private var shakes = 0.0
    @State private var failures = 0
    @FocusState private var focus: Field?

    var body: some View {
        VStack(spacing: 11) {
            Text(creating ? "In squadra" : "Bentornati").font(.display(66)).kerning(-1).lineLimit(1).minimumScaleFactor(0.5).accessibilityAddTraits(.isHeader)
            Text(creating ? "Bastano nome, email e password" : "La squadra ti aspetta").font(.subheadline).foregroundStyle(Color.muted).padding(.top, -12)
            if creating {
                TextField("Nome", text: $name)
                    .textContentType(.name).submitLabel(.next).focused($focus, equals: .name).onSubmit { focus = .email }
                    .modifier(Box(on: focus == .name))
            }
            TextField("Email", text: $email)
                .textContentType(.username).keyboardType(.emailAddress)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .submitLabel(.next).focused($focus, equals: .email).onSubmit { focus = .password }
                .modifier(Box(on: focus == .email))
            HStack {
                Group {
                    if visible { TextField("Password", text: $password) } else { SecureField("Password", text: $password) }
                }
                .textContentType(creating && Self.suggests ? .newPassword : .password).textInputAutocapitalization(.never).autocorrectionDisabled()
                .submitLabel(.go).focused($focus, equals: .password).onSubmit(send)
                Button { visible.toggle() } label: {
                    Image(systemName: visible ? "eye.slash" : "eye").foregroundStyle(Color.muted).frame(width: 44, height: 44)
                }
                .accessibilityLabel(visible ? "Nascondi password" : "Mostra password")
            }
            .modifier(Box(on: focus == .password))
            if let text = error ?? engine.message {
                Text(text).font(.subheadline.weight(.medium)).foregroundStyle(Color.hotText).multilineTextAlignment(.center)
            }
            Button(action: send) { Pill(title: leaving ? "Via!" : creating ? "Crea l'account" : "Entra", busy: busy && !leaving) }
                .buttonStyle(Press(scale: 0.96)).disabled(busy)
            Button(creating ? "Ho già un account" : "Crea un account") {
                error = nil
                withAnimation(.spring(duration: 0.4)) { creating.toggle() }
            }
            .font(.subheadline.weight(.semibold)).foregroundStyle(Color.muted).frame(minHeight: 44).padding(.vertical, -8).disabled(busy)
        }
        .padding(EdgeInsets(top: 42, leading: 20, bottom: 22, trailing: 20))
        .modifier(Bib())
        .modifier(Shake(amount: shakes))
        .offset(y: leaving ? -700 : 0)
        .rotationEffect(.degrees(leaving ? 14 : 0), anchor: .top)
        .animation(.easeIn(duration: 0.7).delay(0.1), value: leaving)
        .sensoryFeedback(.error, trigger: failures)
        .sensoryFeedback(.success, trigger: leaving)
    }

    private func send() {
        guard !busy else { return }
        let mail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        let who = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if creating, who.isEmpty { return stop("Scrivi il tuo nome.", .name) }
        if mail.isEmpty { return stop("Scrivi l'email.", .email) }
        if creating, !mail.contains("@") { return stop("Controlla l'email.", .email) }
        if password.isEmpty { return stop("Scrivi la password.", .password) }
        if creating, password.count < 8 { return stop("La password vuole almeno 8 caratteri.", .password) }
        busy = true
        error = nil
        Task {
            do {
                if creating {
                    try await engine.register(name: who, email: mail, password: password)
                    creating = false  // se l'accesso non riesce, si riprova da qui senza registrarsi due volte
                }
                try await engine.login(email: mail, password: password)
                focus = nil
                await onEnter()
            } catch let failure as URLError {
                stop(failure.code == .timedOut ? "RunAsOne non risponde. Riprova." : "Connessione assente. Riprova.", nil)
            } catch {
                stop(error.localizedDescription, .password)
            }
            busy = false
        }
    }
    private func stop(_ text: String, _ field: Field?) {
        error = text
        failures += 1
        if let field { focus = field }
        withAnimation(.linear(duration: 0.4)) { shakes += 1 }
    }

    private struct Box: ViewModifier {
        let on: Bool
        func body(content: Content) -> some View {
            content.padding(.horizontal, 16).frame(minHeight: 52)
                .background(Color.paper, in: .rect(cornerRadius: 15))
                .overlay(RoundedRectangle(cornerRadius: 15).stroke(on ? Color.hot : .clear, lineWidth: 2))
        }
    }
    private struct Shake: GeometryEffect {
        var amount: Double
        var animatableData: Double {
            get { amount }
            set { amount = newValue }
        }
        func effectValue(size: CGSize) -> ProjectionTransform {
            ProjectionTransform(CGAffineTransform(translationX: 9 * sin(amount * .pi * 6), y: 0))
        }
    }
}

struct ConsentView: View {
    @EnvironmentObject private var engine: SyncEngine
    @State private var busy = false
    @State private var scene: RunnerScene?

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                ZStack(alignment: .bottomLeading) {
                    if let scene { RunnerView(scene: scene) }
                }
                .frame(height: 300)
                Sheet {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Collega l'Apple Watch").font(.display(50)).minimumScaleFactor(0.6).lineLimit(1).accessibilityAddTraits(.isHeader)
                        Text("Una volta sola, poi le corse arrivano da sole qui e sul sito.").foregroundStyle(Color.muted)
                    }
                    Card {
                        row("figure.run", "Cosa leggo da Salute", "Corse ed escursioni, anche passate: percorso, distanza, battito, passo, potenza, passi. Nient'altro.")
                        row("person.2.fill", "Cosa vede il tuo team", "Data, distanza, tempo e percorso delle corse.")
                        row("lock.fill", "Cosa vedi solo tu", "Battito, potenza e tutta l'analisi.")
                    }
                    VStack(spacing: 12) {
                        Text(steps).font(.subheadline).foregroundStyle(Color.muted)
                        if let message = engine.message { Text(message).font(.subheadline.weight(.medium)).foregroundStyle(Color.hotText) }
                        Button {
                            busy = true
                            Task {
                                await engine.connectHealth()
                                busy = false
                            }
                        } label: { Pill(title: "Continua", busy: busy) }
                            .buttonStyle(Press(scale: 0.96)).disabled(busy)
                        Link("Informativa sulla privacy", destination: API.site.appending(path: "privacy.html"))
                            .font(.subheadline).foregroundStyle(Color.ink).frame(minHeight: 44)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .ignoresSafeArea(edges: .top)
        .background(Color.paper.ignoresSafeArea())
        .scrollBounceBehavior(.basedOnSize)
        .onAppear { scene = scene ?? RunnerScene(light: .alba, ids: [engine.profile?.userId ?? 1], foot: 62) }
    }

    /// Da iOS 27 Salute chiede in due schermate, e nella seconda quante corse passate condividere.
    private var steps: LocalizedStringKey {
        if #available(iOS 27, *) {
            "Ora seleziona **tutti gli argomenti**, scorri in fondo e premi **Continua**. Poi scegli **Tutti i dati** e premi **Consenti**."
        } else {
            "Nella prossima schermata premi **Attiva tutte**, poi **Consenti**."
        }
    }

    private func row(_ icon: String, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: icon).font(.title3).foregroundStyle(Color.hot).frame(width: 30)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Color.muted)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
