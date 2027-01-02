import SwiftUI

/// Uscite delle squadre, gare e promemoria. Si tocca un giorno per aggiungere.
struct CalendarView: View {
    @Environment(Club.self) private var club
    /// Mesi avanti rispetto a questo.
    @State private var ahead = 0
    @State private var adding: Adding?
    @State private var editing: Item?

    private struct Adding: Identifiable { let id = UUID(); let date: Date? }
    private struct Day: Identifiable { let date: Date; let events: [Event]; let items: [Item]; var id: Date { date } }

    private var today: Date { Dates.calendar.startOfDay(for: Date()) }
    private var days: [Day] {
        let events = Dictionary(grouping: club.calendar ?? []) { Dates.calendar.startOfDay(for: $0.start) }
        let items = Dictionary(grouping: club.items ?? []) { Dates.calendar.startOfDay(for: $0.day) }
        return Set(events.keys).union(items.keys).filter { $0 >= today }.sorted().map { day in
            Day(date: day, events: (events[day] ?? []).sorted { $0.start < $1.start }, items: items[day] ?? [])
        }
    }

    var body: some View {
        let days = days, next = days.first { !$0.events.isEmpty }?.events.first
        ScenePage(title: "Calendario", light: next?.light ?? .mattina, ids: club.squad(next?.teamId)) {
            await club.load()
        } head: {
            BigTitle("Calendario").padding(.horizontal, 20)
        } content: {
            Loaded(value: club.calendar, error: club.error, blank: .calendar) { await club.load() } content: { _ in
                month(days)
                if days.isEmpty {
                    Empty(title: "Strada libera", text: "Niente in programma. Tocca un giorno per aggiungere un'uscita, una gara o un promemoria.", action: "Aggiungi") {
                        adding = Adding(date: nil)
                    }
                }
                ForEach(days) { day in
                    VStack(alignment: .leading, spacing: 10) {
                        SectionTitle(Dates.name(day.date))
                        ForEach(day.events) { event in
                            NavigationLink(value: Place.event(team: event.teamId ?? 0, id: event.id)) { EventTicket(event: event) }.buttonStyle(Press())
                        }
                        ForEach(day.items) { item in ItemTicket(item: item) { editing = item } }
                    }
                }
            }
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Aggiungi al calendario", systemImage: "plus") { adding = Adding(date: nil) } } }
        .sheet(item: $adding) { AddSheet(date: $0.date) }
        .sheet(item: $editing) { ItemForm(race: $0.race, item: $0) }
    }

    private func month(_ busy: [Day]) -> some View {
        let calendar = Dates.calendar
        let first = calendar.date(byAdding: .month, value: ahead, to: calendar.dateInterval(of: .month, for: Date())!.start)!
        let count = calendar.range(of: .day, in: .month, for: first)!.count
        let blank = (calendar.component(.weekday, from: first) + 5) % 7
        return VStack(spacing: 10) {
            HStack {
                SectionTitle(Dates.text(first, "LLLL yyyy").capitalizedFirst)
                Spacer()
                RoundArrow(icon: "chevron.left", label: "Mese precedente", off: ahead == 0) { ahead -= 1 }
                RoundArrow(icon: "chevron.right", label: "Mese successivo") { ahead += 1 }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                ForEach(Array("LMMGVSD".enumerated()), id: \.offset) { _, letter in
                    Text(String(letter)).font(.footnote.weight(.medium)).foregroundStyle(Color.muted).accessibilityHidden(true)
                }
                ForEach(-blank..<count, id: \.self) { i in
                    if i < 0 { Color.clear.frame(height: 44) } else { cell(Dates.add(i, to: first), busy) }
                }
            }
        }
        .sensoryFeedback(.selection, trigger: ahead)
    }

    @ViewBuilder private func cell(_ date: Date, _ busy: [Day]) -> some View {
        let number = "\(Dates.calendar.component(.day, from: date))", found = busy.first { $0.date == date }
        if date < today {
            Text(number).foregroundStyle(Color.muted.opacity(0.5)).frame(maxWidth: .infinity, minHeight: 44).accessibilityHidden(true)
        } else {
            let names = (found?.events.map(\.name) ?? []) + (found?.items.map(\.name) ?? [])
            Button { adding = Adding(date: date) } label: {
                Text(number).font(.body.weight(found == nil ? .regular : .bold)).foregroundStyle(found == nil ? Color.ink : .white)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background { mark(found).clipShape(.rect(cornerRadius: 14)) }
                    .overlay { if date == today { RoundedRectangle(cornerRadius: 14).stroke(Color.ink, lineWidth: 2) } }
            }
            .buttonStyle(Press(scale: 0.9))
            .accessibilityLabel(([Dates.name(date)] + names).joined(separator: ", ") + ". Aggiungi")
        }
    }

    @ViewBuilder private func mark(_ day: Day?) -> some View {
        if let event = day?.events.first { Sky(light: event.light) } else if let items = day?.items {
            if items.contains(where: \.race) { LinearGradient(colors: [.hot2, .hot], startPoint: .top, endPoint: .bottom) } else { Color.ink }
        }
    }
}

struct RoundArrow: View {
    let icon, label: String
    var off = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: icon).font(.subheadline.bold()).frame(width: 44, height: 44).background(Color(hex: 0xe4e4ea), in: .circle)
        }
        .buttonStyle(Press(scale: 0.88)).disabled(off).opacity(off ? 0.35 : 1).accessibilityLabel(label)
    }
}

/// Biglietto: a sinistra il cielo di quell'ora, o il segno di gara e promemoria.
struct Ticket<Left: View, Right: View>: View {
    @ViewBuilder let left: Left
    @ViewBuilder let right: Right
    var body: some View {
        HStack(spacing: 0) {
            left.frame(width: 92).frame(maxHeight: .infinity)
            VStack(alignment: .leading, spacing: 2) { right }
                .padding(14).frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(minHeight: 92).fixedSize(horizontal: false, vertical: true)
        .background(.white).clipShape(.rect(cornerRadius: 24)).foregroundStyle(Color.ink)
        .contentShape(.rect(cornerRadius: 24))
    }
}

struct EventTicket: View {
    let event: Event
    var past = false
    var body: some View {
        Ticket {
            VStack(spacing: 0) {
                Text(event.time).font(.display(34, .title)).lineLimit(1).minimumScaleFactor(0.6)
                Text(Dates.text(event.start, "d MMM")).font(.footnote.weight(.medium))
            }
            .foregroundStyle(.white).frame(maxWidth: .infinity, maxHeight: .infinity).background { Sky(light: event.light) }
            .saturation(past ? 0.35 : 1)
        } right: {
            Text(event.name).font(.headline).multilineTextAlignment(.leading)
            Text([event.startPlace, event.distanceKm.map { "\(Format.km($0)) km" }].compactMap { $0 }.joined(separator: ", "))
                .font(.subheadline).foregroundStyle(Color.muted).multilineTextAlignment(.leading)
            if let team = event.teamName { Text(team).font(.subheadline).foregroundStyle(Color.muted) }
        }
        .accessibilityElement(children: .combine)
    }
}

struct ItemTicket: View {
    let item: Item
    let open: () -> Void

    private var facts: String {
        item.race ? [item.place, item.distanceKm.map { "\(Format.number($0, 3)) km" }, item.elevationM.map { "\(Format.number($0)) m D+" }]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ") : item.notes ?? ""
    }

    var body: some View {
        Ticket {
            VStack(spacing: 2) {
                if let hour = item.hour { Text(Dates.text(Dates.parse("\(item.date)T\(hour.prefix(5)):00"), "H:mm")).font(.display(34, .title)) } else {
                    Image(systemName: item.race ? "flag.checkered" : "ticket.fill").font(.title2)
                }
                Text(Dates.text(item.day, "d MMM")).font(.footnote.weight(.medium))
            }
            .foregroundStyle(.white).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(item.race ? AnyShapeStyle(LinearGradient(colors: [.hot2, .hot], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color.ink))
        } right: {
            Text(item.name).font(.headline)
            if !facts.isEmpty { Text(facts).font(.subheadline).foregroundStyle(Color.muted) }
            if item.title != nil { Text(item.race ? "Gara" : "Promemoria pettorale").font(.subheadline).foregroundStyle(Color.muted) }
            if let url = item.url.flatMap(URL.init), item.url?.isEmpty == false {
                Link(destination: url) { Label("Sito della gara", systemImage: "arrow.up.right").font(.subheadline.weight(.semibold)) }
                    .foregroundStyle(Color.hotText).frame(minHeight: 44)
            }
        }
        .onTapGesture(perform: open)
        .accessibilityAction(named: "Modifica", open)
    }
}

enum AddKind: String, CaseIterable, Identifiable {
    case event = "Uscita", race = "Gara", bib = "Pettorale"
    var id: Self { self }
}

/// Un solo foglio per aggiungere uscita, gara o promemoria.
private struct AddSheet: View {
    @Environment(Club.self) private var club
    let date: Date?
    @State private var kind = AddKind.event

    var body: some View {
        switch kind {
        case .event: EventForm(teams: club.teams ?? [], date: date, kind: $kind)
        case .race: ItemForm(race: true, date: date, kind: $kind).id(kind)
        case .bib: ItemForm(race: false, date: date, kind: $kind).id(kind)
        }
    }
}

struct KindPicker: View {
    let kind: Binding<AddKind>?
    var body: some View {
        if let kind {
            Section {
                Picker("Cosa aggiungi", selection: kind) { ForEach(AddKind.allCases) { Text($0.rawValue).tag($0) } }
                    .pickerStyle(.segmented).listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            }
        }
    }
}

/// Gara o promemoria per il pettorale.
struct ItemForm: View {
    let race: Bool
    var item: Item?
    var kind: Binding<AddKind>?
    @State private var date: Date
    @State private var title: String
    @State private var notes: String
    @State private var place: String
    @State private var url: String
    @State private var km: String
    @State private var climb: String
    @State private var timed: Bool
    @State private var hour: Date

    init(race: Bool, item: Item? = nil, date: Date? = nil, kind: Binding<AddKind>? = nil) {
        self.race = race
        self.item = item
        self.kind = kind
        _date = State(initialValue: item?.day ?? date ?? Date())
        _title = State(initialValue: item?.title ?? "")
        _notes = State(initialValue: item?.notes ?? "")
        _place = State(initialValue: item?.place ?? "")
        _url = State(initialValue: item?.url ?? "")
        _km = State(initialValue: Format.field(item?.distanceKm))
        _climb = State(initialValue: Format.field(item?.elevationM))
        _timed = State(initialValue: item?.hour != nil)
        _hour = State(initialValue: Dates.parse("2027-01-01T\(item?.hour?.prefix(5) ?? "09:00"):00"))
    }

    var body: some View {
        FormSheet(title: item != nil ? (race ? "Gara" : "Promemoria") : race ? "Nuova gara" : "Promemoria",
                  action: item == nil ? "Aggiungi" : "Salva",
                  ready: race || !title.trimmingCharacters(in: .whitespaces).isEmpty,
                  delete: item == nil ? nil : race ? "Elimina la gara" : "Elimina il promemoria",
                  remove: {
                      try await Club.shared.send("DELETE", "calendar_items/\(item!.id)")
                      await Club.shared.load()
                  }, save: save) {
            KindPicker(kind: kind)
            Section {
                DatePicker("Giorno", selection: $date, in: (item == nil ? Dates.calendar.startOfDay(for: Date()) : .distantPast)..., displayedComponents: .date)
                TextField(race ? "Nome, per esempio Maratona di Milano" : "Titolo, per esempio Comprare il pettorale", text: $title)
            } footer: { if !race { Text("Lo vedi solo tu.") } }
            if race {
                Section {
                    TextField("Luogo", text: $place)
                    Toggle("Ora di partenza", isOn: $timed.animation())
                    if timed { DatePicker("Partenza", selection: $hour, displayedComponents: .hourAndMinute) }
                    TextField("Sito della gara", text: $url).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    TextField("Km", text: $km).keyboardType(.decimalPad)
                    TextField("Dislivello in metri", text: $climb).keyboardType(.numberPad)
                } header: { Text("Se li sai già") } footer: { Text("Lo vedi solo tu.") }
            } else {
                Section { TextField("Note: prezzo, scadenza, certificato medico", text: $notes, axis: .vertical).lineLimit(3...8) }
            }
        }
        .environment(\.locale, Dates.italian)
    }

    private func save() async throws {
        let link = url.trimmingCharacters(in: .whitespaces)
        var body: [String: Any?] = ["kind": race ? "race" : "bib", "date": Dates.iso(date), "title": title]
        if race {
            body["place"] = place
            body["hour"] = .some(timed ? Dates.text(hour, "HH:mm") : nil)
            body["url"] = link.isEmpty || link.lowercased().hasPrefix("http") ? link : "https://" + link
            body["distance_km"] = .some(Format.value(km))
            body["elevation_m"] = .some(Format.value(climb))
        } else {
            body["notes"] = notes
        }
        try await Club.shared.send(item == nil ? "POST" : "PUT", item.map { "calendar_items/\($0.id)" } ?? "calendar_items", .json(body))
        await Club.shared.load()
    }
}
