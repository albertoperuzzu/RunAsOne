import SwiftUI

struct EventView: View {
    @Environment(Club.self) private var club
    @Environment(\.dismiss) private var dismiss
    let team: Int
    let id: Int
    @StateObject private var details: Feed<Team>
    @StateObject private var next: Feed<[Event]>
    @StateObject private var past: Feed<[Event]>
    @StateObject private var paths: Feed<[RoutePath]>
    @State private var editing = false
    @State private var asking = false
    @State private var failure: String?
    @State private var opened: RoutePath?
    @State private var route: Route3D?

    init(team: Int, id: Int) {
        self.team = team
        self.id = id
        _details = StateObject(wrappedValue: Feed("db/teams/\(team)"))
        _next = StateObject(wrappedValue: Feed("db/teams/\(team)/events"))
        _past = StateObject(wrappedValue: Feed("db/teams/\(team)/past_events"))
        _paths = StateObject(wrappedValue: Feed("paths/team/\(team)"))
    }

    /// Mentre si carica vale ciò che si sa dal calendario.
    private var event: Event? {
        next.value?.first { $0.id == id } ?? past.value?.first { $0.id == id } ?? (next.value == nil || past.value == nil ? club.calendar?.first { $0.id == id } : nil)
    }
    private var over: Bool { past.value?.contains { $0.id == id } ?? false }
    private var path: RoutePath? { event?.pathId.flatMap { want in paths.value?.first { $0.id == want } } }
    private var mine: Bool { event?.creatorId != nil && event?.creatorId == club.me?.id }
    private var canEditPhotos: Bool { mine || details.value?.isAdmin == true }
    private var gone: Bool { next.value != nil && past.value != nil && event == nil }

    var body: some View {
        ScenePage(title: event?.name ?? "Uscita", light: event?.light ?? .mattina, ids: details.value?.members.map(\.id) ?? club.squad(team), sport: event?.scene ?? .run, height: 440) {
            await load()
        } head: {
            if let event {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(Dates.name(event.start)), ore \(event.time)").font(.callout.weight(.semibold))
                    BigTitle(event.name, size: 66)
                    Text([details.value?.name ?? event.teamName ?? "", over ? "già fatta" : ""].filter { !$0.isEmpty }.joined(separator: ", ")).font(.subheadline.weight(.medium))
                }
                .shadow(color: .black.opacity(0.25), radius: 5).padding(.horizontal, 20)
            }
        } content: {
            if gone { Empty(title: "Non c'è più", text: "Questa uscita è stata eliminata.") } else {
                Loaded(value: event, error: next.error ?? past.error, blank: .event) { await load() } content: { sections($0) }
            }
        }
        .toolbar {
            if mine, !over {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Modifica", systemImage: "pencil") { editing = true }
                    Button("Elimina", systemImage: "trash") { asking = true }
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            if let event, !over, next.value != nil, let url = maps(event.startPlace) {
                Link(destination: url) { Pill(title: "Portami al ritrovo") }.buttonStyle(Press()).padding(.horizontal, 18).padding(.bottom, 8)
                    .shadow(color: .black.opacity(0.2), radius: 12, y: 6)
            }
        }
        .task { await load() }
        .onChange(of: path?.id, initial: true) {
            let points = path?.summaryPolyline.map(decodePolyline) ?? []
            route = points.count > 1 ? Route3D(lat: points.map { $0[0] }, lng: points.map { $0[1] }) : nil
        }
        .sheet(isPresented: $editing, onDismiss: { Task { await load() } }) { if let event { EventForm(teams: club.teams ?? [], team: team, event: event) } }
        .sheet(item: $opened) { PathSheet(path: $0) }
        .confirmationDialog("Elimini l'uscita? La squadra non la vedrà più.", isPresented: $asking, titleVisibility: .visible) {
            Button("Elimina", role: .destructive, action: remove)
        }
        .alert("Non riesco a eliminarla", isPresented: .init(get: { failure != nil }, set: { if !$0 { failure = nil } })) {} message: { Text(failure ?? "") }
    }

    private func load() async {
        async let a: Void = details.load()
        async let b: Void = next.load()
        async let c: Void = past.load()
        async let d: Void = paths.load()
        _ = await (a, b, c, d)
    }
    private func remove() {
        Task {
            do {
                try await club.send("DELETE", "db/teams/\(team)/events/\(id)")
                await club.load()
                dismiss()
            } catch { failure = Club.text(error) }
        }
    }
    private func maps(_ place: String) -> URL? {
        var url = URLComponents(string: "https://maps.apple.com/")!
        url.queryItems = [URLQueryItem(name: "q", value: place)]
        return url.url
    }

    @ViewBuilder private func sections(_ event: Event) -> some View {
        let km = event.distanceKm ?? path?.distance.map { $0 / 1000 }
        HStack(alignment: .top, spacing: 12) {
            if let km { Stat("\(Format.km(km)) km", "distanza") }
            if let climb = path?.elevationGain { Stat("\(Format.number(climb)) m", "salita") }
            Stat(event.time, event.startPlace)
        }
        if let route, let path {
            VStack(spacing: 10) {
                RouteBox(route: route).overlay(alignment: .bottomLeading) { Text(path.name).font(.subheadline.weight(.semibold)).foregroundStyle(.white).padding(16) }
                Button { opened = path } label: { Pill(title: "Mappa e GPX", kind: .soft) }.buttonStyle(Press())
            }
        }
        VStack(alignment: .leading, spacing: 6) {
            Text(event.description)
            if let end = event.endPlace, !end.isEmpty { Text("Arrivo: \(end)").foregroundStyle(Color.muted) }
            if let type = event.eventType, !type.isEmpty { Text("Tipo: \(type)").foregroundStyle(Color.muted) }
        }
        if let image = event.eventImgUrl, !image.isEmpty { Remote(path: image).frame(height: 240).clipShape(.rect(cornerRadius: 28)) }
        if let members = details.value?.members {
            VStack(alignment: .leading, spacing: 12) {
                SectionTitle("La squadra")
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 72), spacing: 8)], spacing: 14) {
                    ForEach(members) { member in
                        VStack(spacing: 4) {
                            Portrait(id: member.id, photo: member.profileImgUrl, size: 58)
                            Text(member.name).font(.footnote).lineLimit(1)
                        }
                    }
                }
            }
        }
        if event.photos?.isEmpty == false || canEditPhotos {
            VStack(alignment: .leading, spacing: 12) {
                SectionTitle("Foto")
                PhotoGrid(photos: event.photos ?? [], base: "db/teams/\(team)/events/\(id)/photos", canEdit: canEditPhotos) { await load() }
            }
        }
    }
}

struct Stat: View {
    let value, label: String
    init(_ value: String, _ label: String) { self.value = value; self.label = label }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(value).font(.display(40, .title)).lineLimit(1).minimumScaleFactor(0.5)
            Text(label).font(.footnote).foregroundStyle(Color.muted).lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}

/// Percorso in 3D su fondo mare.
struct RouteBox: View {
    let route: Route3D
    var height: CGFloat = 270
    var body: some View {
        RouteView(route: route).frame(height: height)
            .background(RadialGradient(colors: [Color(hex: 0x2f8287), Color(hex: 0x0e3d42)], center: .init(x: 0.7, y: 0), startRadius: 0, endRadius: 340))
            .clipShape(.rect(cornerRadius: 28))
    }
}

/// Crea o modifica un'uscita. L'anteprima cambia luce con la data e l'ora scelte.
struct EventForm: View {
    @Environment(Club.self) private var club
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    let teams: [TeamSummary]
    let fixed: Int?
    let event: Event?
    let kind: Binding<AddKind>?

    @State private var team: Int
    @State private var name: String
    @State private var start: Date
    @State private var place: String
    @State private var text: String
    @State private var pathId: Int?
    @State private var km: String
    @State private var type: String
    @State private var end: String
    @State private var photo: Data?
    @State private var members: [Member] = []
    /// Chi non viene invitato.
    @State private var left: Set<Int> = []
    @State private var paths: [RoutePath] = []
    @State private var scene = RunnerScene(light: .mattina, ids: [], foot: 30)

    init(teams: [TeamSummary], team: Int? = nil, event: Event? = nil, date: Date? = nil, kind: Binding<AddKind>? = nil) {
        self.teams = teams
        fixed = team
        self.event = event
        self.kind = kind
        let day = date ?? Dates.add(1, to: Date())
        _team = State(initialValue: team ?? teams.first?.id ?? 0)
        _name = State(initialValue: event?.name ?? "")
        _start = State(initialValue: event?.start ?? Dates.calendar.date(bySettingHour: 9, minute: 0, second: 0, of: day) ?? day)
        _place = State(initialValue: event?.startPlace ?? "")
        _text = State(initialValue: event?.description ?? "")
        _pathId = State(initialValue: event?.pathId)
        _km = State(initialValue: Format.field(event?.distanceKm))
        _type = State(initialValue: event?.eventType ?? "")
        _end = State(initialValue: event?.endPlace ?? "")
    }

    /// Le uscite vecchie hanno un tipo scritto a mano: resta tra le scelte.
    private var types: [String] {
        let known = SceneSport.allCases.map(\.label)
        guard let own = event?.eventType, !own.isEmpty, !known.contains(own) else { return known }
        return known + [own]
    }
    private var mates: [Member] { members.filter { $0.id != club.me?.id } }
    private var ready: Bool { team != 0 && ![name, place, text].contains { $0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } }

    var body: some View {
        FormSheet(title: event == nil ? "Nuova uscita" : "Modifica uscita", action: event == nil ? "Crea" : "Salva", ready: ready, save: save) {
            KindPicker(kind: kind)
            if teams.isEmpty {
                Section {
                    Text("Per organizzare un'uscita serve una squadra. Gare e promemoria invece puoi già segnarli.")
                    Button("Vai alle squadre") {
                        dismiss()
                        router.tab = .teams
                    }
                }
            } else {
                fields
            }
        }
        .environment(\.locale, Dates.italian)
        .task(id: team) {
            guard team != 0 else { return }
            scene.setSquad(club.squad(team))
            async let crew: Team? = try? Club.shared.fetch("db/teams/\(team)")
            async let routes: [RoutePath]? = try? Club.shared.fetch("paths/team/\(team)")
            let (found, list) = await (crew, routes)
            members = found?.members ?? []
            paths = list ?? []
        }
    }

    @ViewBuilder private var fields: some View {
        Section {
            ZStack(alignment: .topLeading) {
                RunnerView(scene: scene, sport: SceneSport(type: type))
                Text(name.isEmpty ? "Dove si va?" : name).font(.display(38)).lineLimit(1).minimumScaleFactor(0.5).foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.3), radius: 4).padding(14)
            }
            .frame(height: 170).listRowInsets(EdgeInsets())
            .onChange(of: start, initial: true) { scene.setLight(lightFor(start)) }
        }
        Section {
            if event == nil, fixed == nil, teams.count > 1 {
                Picker("Squadra", selection: $team) { ForEach(teams) { Text($0.name).tag($0.id) } }
                    .onChange(of: team) { left = []; pathId = nil }
            }
            TextField("Nome, per esempio Lungo del sabato", text: $name)
            DatePicker("Quando", selection: $start)
            TextField("Ritrovo, per esempio Darsena, Milano", text: $place)
            TextField("Ritmo, pause, cosa portare", text: $text, axis: .vertical).lineLimit(3...8)
        }
        Section("Se vuoi") {
            if !paths.isEmpty || pathId != nil {
                Picker("Percorso", selection: $pathId) {
                    Text("Nessuno").tag(Int?.none)
                    ForEach(paths) { Text($0.name).tag(Int?.some($0.id)) }
                }
                .onChange(of: pathId) {
                    if km.isEmpty, let metres = paths.first(where: { $0.id == pathId })?.distance { km = Format.field((metres / 100).rounded() / 10) }
                }
            }
            TextField("Km", text: $km).keyboardType(.decimalPad)
            Picker("Tipo", selection: $type) {
                Text("Non indicato").tag("")
                ForEach(types, id: \.self) { Text($0).tag($0) }
            }
            TextField("Arrivo, se è diverso", text: $end)
            PhotoField(title: "Foto del posto", data: $photo, current: event?.eventImgUrl)
        }
        if event == nil, !mates.isEmpty {
            Section {
                ForEach(mates) { mate in
                    Toggle(isOn: .init(get: { !left.contains(mate.id) }, set: { if $0 { left.remove(mate.id) } else { left.insert(mate.id) } })) {
                        HStack { Portrait(id: mate.id, photo: mate.profileImgUrl, size: 32); Text(mate.name) }
                    }
                }
            } header: {
                HStack {
                    Text("Chi avvisare")
                    Spacer()
                    Button(left.isEmpty ? "Nessuno" : "Tutti") { left = left.isEmpty ? Set(mates.map(\.id)) : [] }.font(.footnote.weight(.semibold))
                }
            }
        }
    }

    private func save() async throws {
        var form = Form()
        form.add("name", name)
        form.add("description", text)
        form.add("date", Dates.iso(start))
        form.add("hour", Dates.text(start, "HH:mm"))
        form.add("start_place", place)
        form.add("end_place", end)
        form.add("event_type", type)
        form.add("distance_km", Format.value(km).map { "\($0)" })
        form.add("path_id", pathId.map { "\($0)" })
        form.add("image", file: photo, as: "foto.jpg", type: "image/jpeg")
        if event == nil {
            let invited = mates.filter { !left.contains($0.id) }.map { "\($0.id)" }
            form.add("invite", left.isEmpty ? "all" : invited.isEmpty ? "none" : invited.joined(separator: ","))
        }
        try await club.send(event == nil ? "POST" : "PUT", "db/teams/\(team)/" + (event.map { "events/\($0.id)" } ?? "create_event"), .form(form))
        await club.load()
    }
}
