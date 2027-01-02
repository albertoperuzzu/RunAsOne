import PhotosUI
import SwiftUI
import UserNotifications

struct ProfileView: View {
    @Environment(SyncEngine.self) private var engine
    @Environment(Club.self) private var club
    @Environment(\.dismiss) private var dismiss
    @State private var editing: EditField.Kind?
    @State private var leaving = false
    @State private var resending = false
    @State private var photo: PhotosPickerItem?
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    let id = club.me?.id ?? engine.profile?.userId ?? 1
                    let portrait = club.me?.profileImgUrl
                    HStack(spacing: 16) {
                        PhotosPicker(selection: $photo, matching: .images) {
                            Portrait(id: id, photo: portrait, size: 84)
                                .opacity(saving ? 0.4 : 1).overlay { if saving { ProgressView() } }
                                .overlay(alignment: .bottomTrailing) {
                                    Image(systemName: "camera.fill").font(.footnote).foregroundStyle(.white).frame(width: 30, height: 30).background(Color.ink, in: .circle)
                                }
                        }
                        .buttonStyle(.plain).disabled(saving).accessibilityLabel("Cambia foto")
                        VStack(alignment: .leading, spacing: 0) {
                            Text(club.me?.name ?? engine.profile?.nickname ?? "Il tuo profilo").font(.display(44)).lineLimit(1).minimumScaleFactor(0.5)
                            if let me = club.me {
                                Text("\(me.teamsCount) \(me.teamsCount == 1 ? "squadra" : "squadre"), \(me.pathsCount) \(me.pathsCount == 1 ? "percorso" : "percorsi")")
                                    .font(.subheadline).foregroundStyle(Color.muted)
                            }
                        }
                    }
                    if let error { Text(error).font(.subheadline).foregroundStyle(Color.hotText) }
                }
                Section {
                    row("Nome", club.me?.name, .name)
                    row("Email", club.me?.email, .email)
                    row("Password", "••••••••", .password)
                }
                .disabled(club.me == nil)
                AlertsSection()
                Section {
                    LabeledContent("Da questo iPhone") { Text("\(engine.sentCount)").accessibilityIdentifier("sentCount") }
                    if engine.skippedCount > 0 { LabeledContent("Già presenti da altre fonti", value: "\(engine.skippedCount)") }
                    if engine.rejectedCount > 0 { LabeledContent("Non leggibili", value: "\(engine.rejectedCount)") }
                    LabeledContent("In tutto su RunAsOne", value: engine.runs.map { "\($0.count)" } ?? "n.d.")
                    Button("Controlla adesso") { Task { await engine.sync() } }.disabled(engine.sending != nil)
                    Button("Rimanda tutte le corse") { resending = true }.disabled(engine.sending != nil)
                        .confirmationDialog("Serve solo se sul sito mancano delle corse. Non crea doppioni.", isPresented: $resending, titleVisibility: .visible) {
                            Button("Rimanda tutto") {
                                dismiss()
                                Task { await engine.resendAll() }
                            }
                        }
                } header: { Text("Corse") } footer: {
                    TimelineView(.periodic(from: .now, by: 30)) { _ in
                        Text("\(checked). Arrivano da sole quando sblocchi l'iPhone dopo la corsa. Non chiudere l'app scorrendola via, o iOS smette di svegliarla.")
                    }
                }
                Section {
                    Link("Apri il sito", destination: API.site)
                    ShareLink("Manda il link al computer", item: API.site)
                } header: { Text("Da computer") } footer: {
                    Text("Entra con la stessa email: trovi le stesse corse, squadre e uscite, con l'analisi completa.")
                }
                Section {
                    Link("Privacy", destination: API.site.appending(path: "privacy.html"))
                    Link("Termini", destination: API.site.appending(path: "terms.html"))
                    Button("Esci", role: .destructive) { leaving = true }
                        .confirmationDialog("Le corse nuove non arriveranno più finché non rientri.", isPresented: $leaving, titleVisibility: .visible) {
                            Button("Esci dall'account", role: .destructive) {
                                dismiss()
                                Router.shared.reset()
                                engine.logout()
                            }
                        }
                } footer: { Text("Versione \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")") }
            }
            .navigationTitle("Profilo").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() } } }
        }
        .tint(.hotText)
        .sheet(item: $editing) { EditField(kind: $0, me: club.me) }
        .onChange(of: photo) { if let photo { send(photo) } }
    }

    private func row(_ label: String, _ value: String?, _ kind: EditField.Kind) -> some View {
        Button { editing = kind } label: {
            LabeledContent(label) { HStack { Text(value ?? ""); Image(systemName: "chevron.right").font(.caption.bold()).opacity(0.5) } }.foregroundStyle(Color.ink)
        }
    }

    private func send(_ item: PhotosPickerItem) {
        photo = nil
        saving = true
        error = nil
        Task {
            defer { saving = false }
            guard let small = await shrink(item) else { error = "Questa foto non si apre, scegline un'altra."; return }
            do {
                struct Reply: Decodable { let filename: String }
                var form = Form()
                form.add("file", file: small, as: "profilo.jpg", type: "image/jpeg")
                let reply = try await Cache.decoder.decode(Reply.self, from: club.send("POST", "handle_profile/upload_image", .form(form)))
                try await club.send("PUT", "handle_profile/update_image", .json(["profile_img_url": reply.filename]))
                await club.load()
            } catch { self.error = Club.text(error) }
        }
    }

    private var checked: String {
        guard let last = engine.lastSync else { return "Primo controllo in corso" }
        if Date().timeIntervalSince(last) < 60 { return "Aggiornato adesso" }
        return "Aggiornato " + last.formatted(.relative(presentation: .named).locale(Dates.italian))
    }
}

private struct EditField: View {
    enum Kind: String, Identifiable { case name, email, password; var id: Self { self } }
    let kind: Kind
    @State private var text: String
    @State private var old = ""
    @State private var new = ""

    init(kind: Kind, me: Me?) {
        self.kind = kind
        _text = State(initialValue: kind == .email ? me?.email ?? "" : me?.name ?? "")
    }

    private var ready: Bool {
        switch kind {
        case .name: !text.trimmingCharacters(in: .whitespaces).isEmpty
        case .email: text.contains("@")
        case .password: !old.isEmpty && new.count >= 8
        }
    }

    var body: some View {
        FormSheet(title: kind == .name ? "Il tuo nome" : kind == .email ? "La tua email" : "Password", ready: ready, save: save) {
            switch kind {
            case .name: Section { TextField("Nome", text: $text).textContentType(.name) }
            case .email:
                Section { TextField("Email", text: $text).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled() } footer: {
                    Text("Dalla prossima volta entri con questa, anche sul sito.")
                }
            case .password:
                Section {
                    SecureField("Password attuale", text: $old).textContentType(.password)
                    SecureField("Password nuova", text: $new).textContentType(.newPassword)
                } footer: { Text("Almeno 8 caratteri.") }
            }
        }
        .presentationDetents([.medium])
    }

    private func save() async throws {
        let value = text.trimmingCharacters(in: .whitespaces)
        switch kind {
        case .name: try await Club.shared.send("PUT", "handle_profile/update_name", .json(["name": value]))
        case .email: try await Club.shared.send("PUT", "handle_profile/update_email", .json(["email": value]))
        case .password: try await Club.shared.send("PUT", "handle_profile/update_password", .json(["old_password": old, "new_password": new]))
        }
        await SyncEngine.shared.refreshProfile()
    }
}

/// Avvisi sul telefono per le novità delle squadre.
private struct AlertsSection: View {
    @State private var state: UNAuthorizationStatus?
    var body: some View {
        Section {
            switch state {
            case .authorized, .provisional, .ephemeral: LabeledContent("Avvisi", value: "Attivi")
            case .denied: Link("Attiva gli avvisi nelle Impostazioni", destination: URL(string: UIApplication.openNotificationSettingsURLString)!)
            default: Button("Attiva gli avvisi") { Task { await askAlerts(); await read() } }
            }
        } footer: { Text("Uscite nuove e messaggi delle squadre. Arrivano quando iOS sveglia l'app, non all'istante.") }
            .task { await read() }
    }
    private func read() async { state = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus }
}

@MainActor func askAlerts() async {
    _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])
    await Club.shared.load()
}

struct NoticesView: View {
    @Environment(Club.self) private var club
    @Environment(Router.self) private var router
    @State private var canAsk = false

    var body: some View {
        ScenePage(title: "Notifiche", light: .notte, ids: club.squad()) { await club.load() } head: {
            BigTitle("Notifiche").padding(.horizontal, 20)
        } content: {
            if canAsk {
                Card(spacing: 10) {
                    Text("Avvisi sul telefono").font(.headline)
                    Text("Uscite nuove e messaggi delle squadre, anche ad app chiusa.").font(.subheadline).foregroundStyle(Color.muted)
                    Button { Task { await askAlerts(); await check() } } label: { Pill(title: "Attiva") }.buttonStyle(Press())
                }
            }
            Loaded(value: club.notices, error: club.error, blank: .notices) { await club.load() } content: { notices in
                if notices.isEmpty { Empty(title: "Tutto tranquillo", text: "Quando la squadra scrive o crea un'uscita, lo vedi qui.") } else {
                    Card(spacing: 4) { ForEach(notices) { row($0) } }
                }
            }
        }
        .toolbar {
            if club.unread > 0 { ToolbarItem(placement: .topBarTrailing) { Button("Segna tutte come lette", systemImage: "checkmark") { Task { await club.readAll() } } } }
        }
        .task { await check() }
    }

    private func row(_ notice: Notice) -> some View {
        Button {
            Task { await club.read(notice) }
            router.push(Place.team(notice.teamId))
        } label: {
            HStack(spacing: 14) {
                Group { if notice.teamImageUrl != nil { Remote(path: notice.teamImageUrl) } else { teamGradient(notice.teamId) } }
                    .frame(width: 46, height: 46).clipShape(.circle)
                VStack(alignment: .leading, spacing: 1) {
                    Text(notice.message).font(.subheadline.weight(notice.isRead ? .regular : .semibold)).multilineTextAlignment(.leading)
                    Text(Dates.ago(notice.createdAt)).font(.footnote).foregroundStyle(Color.muted)
                }
                Spacer(minLength: 0)
                if !notice.isRead { Circle().fill(Color.hot).frame(width: 10, height: 10).accessibilityLabel("Da leggere") }
            }
            .padding(.vertical, 8).contentShape(.rect)
        }
        .buttonStyle(Press())
    }
    private func check() async { canAsk = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .notDetermined }
}
