import SwiftUI

struct TeamsView: View {
    @Environment(Club.self) private var club
    @Environment(Router.self) private var router
    @State private var creating = false

    var body: some View {
        ScenePage(title: "Squadre", light: .tramonto, ids: club.squad()) { await club.load() } head: {
            BigTitle("Squadre").padding(.horizontal, 20)
        } content: {
            Loaded(value: club.teams, error: club.error, blank: .teams) { await club.load() } content: { teams in
                if teams.isEmpty {
                    Empty(title: "Corri in compagnia", text: "Crea una squadra e invita i tuoi compagni, oppure aspetta un invito: lo trovi in Home.", action: "Crea squadra") { creating = true }
                }
                VStack(spacing: 12) {
                    ForEach(teams) { team in
                        NavigationLink(value: Place.team(team.id)) { card(team) }.buttonStyle(Press())
                    }
                }
            }
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Nuova squadra", systemImage: "plus") { creating = true } } }
        .sheet(isPresented: $creating) { TeamForm { router.open(.team($0), in: .teams) } }
    }

    private func card(_ team: TeamSummary) -> some View {
        let count = team.members.count
        return VStack(alignment: .leading, spacing: 2) {
            Text(team.name).font(.display(46)).lineLimit(2).minimumScaleFactor(0.5).multilineTextAlignment(.leading)
            Text((count == 1 ? "Solo tu, per ora" : "\(count) persone") + (team.isAdmin ? ", la gestisci tu" : "")).font(.subheadline.weight(.medium))
            Spacer(minLength: 16)
            Crew(ids: team.members.map(\.id))
        }
        .foregroundStyle(.white).padding(20).frame(maxWidth: .infinity, minHeight: 190, alignment: .leading)
        .background {
            ZStack {
                if team.imageUrl != nil { Remote(path: team.imageUrl) }
                teamGradient(team.id).opacity(team.imageUrl == nil ? 1 : 0.78)
            }
        }
        .clipShape(.rect(cornerRadius: 28)).contentShape(.rect(cornerRadius: 28))
    }
}

struct TeamForm: View {
    var team: Team?
    let saved: (Int) -> Void
    @State private var name: String
    @State private var photo: Data?

    init(team: Team? = nil, saved: @escaping (Int) -> Void) {
        self.team = team
        self.saved = saved
        _name = State(initialValue: team?.name ?? "")
    }

    var body: some View {
        FormSheet(title: team == nil ? "Nuova squadra" : "Modifica squadra", action: team == nil ? "Crea" : "Salva",
                  ready: !name.trimmingCharacters(in: .whitespaces).isEmpty && (team != nil || photo != nil), save: save) {
            Section {
                TextField("Nome, per esempio Runners Navigli", text: $name)
                PhotoField(title: "Foto della squadra", data: $photo, current: team?.imageUrl)
            } footer: { if team == nil { Text("Servono un nome e una foto: si vede in copertina.") } }
        }
    }

    private func save() async throws {
        var form = Form()
        form.add("name", name)
        form.add("image", file: photo, as: "squadra.jpg", type: "image/jpeg")
        struct Reply: Decodable { let teamId: Int }
        let data = try await Club.shared.send(team == nil ? "POST" : "PUT", team.map { "db/teams/\($0.id)" } ?? "db/create_team", .form(form))
        let id = try team?.id ?? Cache.decoder.decode(Reply.self, from: data).teamId
        await Club.shared.load()
        saved(id)
    }
}

struct TeamView: View {
    @Environment(Club.self) private var club
    let id: Int
    @StateObject private var team: Feed<Team>
    @StateObject private var next: Feed<[Event]>
    @StateObject private var past: Feed<[Event]>
    @StateObject private var paths: Feed<[RoutePath]>
    @StateObject private var posts: Feed<[Post]>
    @State private var page = Page.board
    @State private var open: Open?

    private enum Page: String, CaseIterable, Identifiable {
        case board = "Bacheca", events = "Uscite", paths = "Percorsi", people = "Persone"
        var id: Self { self }
    }
    private enum Open: Identifiable {
        case team(Team), event, path(RoutePath), post(Post?)
        var id: String {
            switch self {
            case .team: "squadra"
            case .event: "uscita"
            case .path(let path): "percorso\(path.id)"
            case .post(let post): "messaggio\(post?.id ?? 0)"
            }
        }
    }

    init(id: Int) {
        self.id = id
        _team = StateObject(wrappedValue: Feed("db/teams/\(id)"))
        _next = StateObject(wrappedValue: Feed("db/teams/\(id)/events"))
        _past = StateObject(wrappedValue: Feed("db/teams/\(id)/past_events"))
        _paths = StateObject(wrappedValue: Feed("paths/team/\(id)"))
        _posts = StateObject(wrappedValue: Feed("db/teams/\(id)/posts"))
    }

    private var summary: TeamSummary? { club.teams?.first { $0.id == id } }
    private var upcoming: [Event] { (next.value ?? []).sorted { $0.start < $1.start } }
    private var done: [Event] { (past.value ?? []).sorted { $0.start > $1.start } }

    var body: some View {
        ScenePage(title: team.value?.name ?? summary?.name ?? "Squadra", light: upcoming.first?.light ?? .mattina,
                  ids: team.value?.members.map(\.id) ?? club.squad(id)) {
            await load()
        } head: {
            HStack(spacing: 14) {
                if let image = team.value?.imageUrl ?? summary?.imageUrl {
                    Remote(path: image).frame(width: 64, height: 64).clipShape(.circle).overlay(Circle().stroke(.white, lineWidth: 2))
                }
                BigTitle(team.value?.name ?? summary?.name ?? "", lines: 1)
            }
            .padding(.horizontal, 20)
        } content: {
            Loaded(value: team.value, error: team.error, blank: .team) { await load() } content: { team in
                Picker("Sezione", selection: $page) { ForEach(Page.allCases) { Text($0.rawValue).tag($0) } }.pickerStyle(.segmented)
                switch page {
                case .board: board(team)
                case .events: events
                case .paths: routes
                case .people: People(team: team) { await load(); await club.load() }
                }
            }
        }
        .toolbar {
            if let team = team.value, team.isAdmin {
                ToolbarItem(placement: .topBarTrailing) { Button("Modifica squadra", systemImage: "pencil") { open = .team(team) } }
            }
        }
        // Tornando da un'uscita modificata o eliminata l'elenco va riletto
        .onAppear { Task { await load() } }
        .sheet(item: $open, onDismiss: { Task { await load() } }) { what in
            switch what {
            case .team(let team): TeamForm(team: team) { _ in }
            case .event: EventForm(teams: club.teams ?? [], team: id)
            case .path(let path): PathSheet(path: path)
            case .post(let post): PostForm(team: id, post: post, events: upcoming + done)
            }
        }
    }

    private func load() async {
        async let a: Void = team.load()
        async let b: Void = next.load()
        async let c: Void = past.load()
        async let d: Void = paths.load()
        async let e: Void = posts.load()
        _ = await (a, b, c, d, e)
    }

    @ViewBuilder private var events: some View {
        Loaded(value: next.value, error: next.error, blank: .tickets) { await load() } content: { _ in
            VStack(alignment: .leading, spacing: 10) {
                if upcoming.isEmpty { Empty(title: "Strada libera", text: "Nessuna uscita in programma.") }
                ForEach(upcoming) { event in
                    NavigationLink(value: Place.event(team: id, id: event.id)) { EventTicket(event: event) }.buttonStyle(Press())
                }
                Button { open = .event } label: { Pill(title: "Nuova uscita") }.buttonStyle(Press())
            }
            if !done.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    SectionTitle("Già corse")
                    ForEach(done) { event in
                        NavigationLink(value: Place.event(team: id, id: event.id)) { EventTicket(event: event, past: true) }.buttonStyle(Press())
                    }
                }
            }
        }
    }

    @ViewBuilder private var routes: some View {
        Loaded(value: paths.value, error: paths.error, blank: .paths) { await load() } content: { paths in
            if paths.isEmpty { Empty(title: "Ancora nessuna traccia", text: "I percorsi caricati dai compagni compaiono qui.") }
            VStack(spacing: 10) { ForEach(paths) { path in Button { open = .path(path) } label: { PathRow(path: path) }.buttonStyle(Press()) } }
        }
    }

    @ViewBuilder private func board(_ team: Team) -> some View {
        Button { open = .post(nil) } label: { Pill(title: "Scrivi alla squadra") }.buttonStyle(Press())
        Loaded(value: posts.value, error: posts.error, blank: .posts) { await load() } content: { posts in
            if posts.isEmpty { Empty(title: "Silenzio, per ora", text: "Foto, cambi di orario, complimenti: scrivi il primo messaggio.") }
            ForEach(posts) { post in card(post, canEdit: post.user.id == club.me?.id || team.isAdmin) }
        }
    }

    private func card(_ post: Post, canEdit: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if let photo = post.photoUrl, !photo.isEmpty { Remote(path: photo).frame(height: 220) }
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 12) {
                    Portrait(id: post.user.id, photo: post.user.profileImgUrl, size: 44)
                    VStack(alignment: .leading) {
                        Text(post.user.name).font(.headline)
                        Text(Dates.ago(post.createdAt)).font(.footnote).foregroundStyle(Color.muted)
                    }
                    Spacer()
                    if canEdit {
                        Button { open = .post(post) } label: { Image(systemName: "pencil").frame(width: 44, height: 44).background(Color.paper, in: .circle) }
                            .buttonStyle(Press(scale: 0.88)).accessibilityLabel("Modifica \(post.title)")
                    }
                }
                Text(post.title).font(.title3.bold())
                Text(post.description)
                if let event = post.event {
                    NavigationLink(value: Place.event(team: id, id: event.id)) {
                        Label(event.name, systemImage: "calendar").font(.subheadline.weight(.semibold)).lineLimit(1)
                            .padding(.horizontal, 14).frame(minHeight: 44).background(Color.paper, in: .capsule)
                    }
                    .buttonStyle(Press())
                }
                if post.photos?.isEmpty == false || canEdit {
                    PhotoGrid(photos: post.photos ?? [], base: "db/teams/\(id)/posts/\(post.id)/photos", canEdit: canEdit) { await posts.load() }
                }
            }
            .padding(18)
        }
        .frame(maxWidth: .infinity, alignment: .leading).background(.white).clipShape(.rect(cornerRadius: 28))
    }
}

private struct PostForm: View {
    let team: Int
    let post: Post?
    let events: [Event]
    @State private var title: String
    @State private var text: String
    @State private var event: Int?
    @State private var photo: Data?

    init(team: Int, post: Post?, events: [Event]) {
        self.team = team
        self.post = post
        self.events = events
        _title = State(initialValue: post?.title ?? "")
        _text = State(initialValue: post?.description ?? "")
        _event = State(initialValue: post?.eventId)
    }

    private var path: String { "db/teams/\(team)/posts" + (post.map { "/\($0.id)" } ?? "") }

    var body: some View {
        FormSheet(title: post == nil ? "Alla squadra" : "Modifica", action: post == nil ? "Pubblica" : "Salva",
                  ready: ![title, text].contains { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty },
                  delete: post == nil ? nil : "Elimina il messaggio",
                  remove: { try await Club.shared.send("DELETE", path) }, save: save) {
            Section {
                TextField("Titolo, per esempio Che mattinata", text: $title)
                TextField("Messaggio", text: $text, axis: .vertical).lineLimit(4...12)
            }
            Section("Se vuoi") {
                if !events.isEmpty {
                    Picker("Uscita collegata", selection: $event) {
                        Text("Nessuna").tag(Int?.none)
                        ForEach(events) { Text($0.name).tag(Int?.some($0.id)) }
                    }
                }
                PhotoField(title: "Foto in cima al messaggio", data: $photo, current: post?.photoUrl)
            }
        }
    }

    private func save() async throws {
        var form = Form()
        form.add("title", title)
        form.add("description", text)
        form.add("event_id", event.map { "\($0)" })
        form.add("photo", file: photo, as: "foto.jpg", type: "image/jpeg")
        try await Club.shared.send(post == nil ? "POST" : "PUT", path, .form(form))
    }
}

private struct People: View {
    let team: Team
    let changed: () async -> Void
    @State private var email = ""
    @State private var busy = false
    @State private var error: String?
    @State private var sent: String?
    @State private var removing: Member?

    var body: some View {
        Card(spacing: 14) {
            ForEach(team.members) { member in
                HStack(spacing: 14) {
                    Portrait(id: member.id, photo: member.profileImgUrl, size: 48)
                    VStack(alignment: .leading) {
                        Text(member.name).font(.headline)
                        if member.role == "admin" { Text("Gestisce la squadra").font(.footnote).foregroundStyle(Color.muted) }
                    }
                    Spacer()
                    if team.isAdmin, member.role != "admin" {
                        Button("Togli") { removing = member }.font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 44)
                            .background(Color.paper, in: .capsule).accessibilityLabel("Togli \(member.name)")
                    }
                }
            }
        }
        .confirmationDialog("Togli \(removing?.name ?? "")?", isPresented: .init(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible, presenting: removing) { member in
            Button("Togli dalla squadra", role: .destructive) {
                run {
                    try await Club.shared.send("DELETE", "handle_invites/\(team.id)/remove_member/\(member.id)")
                    await changed()
                }
            }
        } message: { _ in Text("Potrai invitare di nuovo questa persona.") }
        if let error { Text(error).font(.subheadline.weight(.medium)).foregroundStyle(Color.hotText) }
        if team.isAdmin {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle("Invita qualcuno")
                TextField("Email con cui è iscritto a RunAsOne", text: $email)
                    .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.send).onSubmit(invite)
                    .padding(.horizontal, 16).frame(minHeight: 52).background(.white, in: .rect(cornerRadius: 16))
                if let sent { Label("Invito mandato a \(sent)", systemImage: "checkmark.circle.fill").font(.subheadline).foregroundStyle(Color(hex: 0x1d8a5a)) }
                Button(action: invite) { Pill(title: "Manda l'invito", busy: busy) }.buttonStyle(Press()).disabled(busy || !email.contains("@"))
            }
        }
    }

    private func invite() {
        let to = email.trimmingCharacters(in: .whitespaces)
        guard to.contains("@"), !busy else { return }
        sent = nil
        run {
            try await Club.shared.send("POST", "handle_invites/teams/\(team.id)/invite", .fields([("email", to)]))
            sent = to
            email = ""
        }
    }
    private func run(_ work: @escaping () async throws -> Void) {
        busy = true
        error = nil
        Task {
            do { try await work() } catch { self.error = Club.text(error) }
            busy = false
        }
    }
}
