import SwiftUI

struct HomeView: View {
    @Environment(SyncEngine.self) private var engine
    @Environment(Club.self) private var club
    @Environment(Router.self) private var router
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var scene: RunnerScene?
    @State private var heroGone = false
    @State private var profileOpen = false
    @State private var proposing = false
    @State private var creating = false
    /// Uscita in vista nel carosello.
    @State private var at: Int?

    private var events: [Event] { Array((club.calendar ?? []).filter { $0.start > Date(timeIntervalSinceNow: -7200) }.sorted { $0.start < $1.start }.prefix(6)) }
    private var shown: Event? { events.first { $0.id == at } ?? events.first }

    /// Paesaggio e personaggi seguono l'ultima attività. Finché lo storico si legge vale quella dell'altra volta.
    private var sport: SceneSport {
        if let log = engine.log { return log.runs.first?.scene ?? .run }
        return UserDefaults.standard.string(forKey: sportKey).flatMap(SceneSport.init(rawValue:)) ?? .run
    }
    private var sportKey: String { "sport.\(engine.profile?.userId ?? 0)" }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                hero
                Sheet {
                    SyncStatus()
                    ForEach(club.invites) { InviteBib(invite: $0) }
                    if let log = engine.log {
                        if log.runs.isEmpty { if engine.sending == nil, engine.lastSync != nil { EmptyCard() } } else { content(log) }
                    } else if engine.message == nil {
                        Skeleton(.week).transition(.opacity)
                    }
                    if let teams = club.teams, !teams.isEmpty { strip(teams) }
                }
            }
        }
        .ignoresSafeArea(edges: .top)
        .background(Color.paper.ignoresSafeArea())
        .modifier(TopVeil(on: heroGone))
        .clearTop(!heroGone)
        .statusBar(light: !heroGone)
        .refreshable { await Task { await engine.refresh() }.value }
        .toolbar(.hidden, for: .navigationBar)
        .sheet(isPresented: $profileOpen) { ProfileView() }
        .sheet(isPresented: $proposing) { EventForm(teams: club.teams ?? []) }
        .sheet(isPresented: $creating) { TeamForm { router.open(.team($0), in: .teams) } }
        .sensoryFeedback(.success, trigger: engine.arrivals)
        .sensoryFeedback(.selection, trigger: at)
        .onChange(of: engine.arrivals) { scene?.cheer() }
        .onAppear {
            scene = scene ?? RunnerScene(light: shown?.light ?? lightFor(Date()), ids: club.squad(shown?.teamId), foot: 62)
            dress()
        }
        .onChange(of: shown) { dress() }
        .onChange(of: sport, initial: true) { UserDefaults.standard.set(sport.rawValue, forKey: sportKey) }
        .onChange(of: club.teams) { dress() }
        .onChange(of: engine.lastSync) { dress() }
    }

    /// La scena prende la luce dell'uscita in vista e chi ci corre.
    private func dress() {
        scene?.setLight(shown?.light ?? lightFor(Date()))
        scene?.setSquad(club.squad(shown?.teamId))
    }

    // MARK: Testata

    private var hero: some View {
        ZStack(alignment: .topLeading) {
            if let scene {
                RunnerView(scene: scene, hidden: heroGone, sport: sport)
                    .visualEffect { [still] view, box in
                        // L'illustrazione scorre più lenta del foglio, e si allunga quando si tira giù
                        let y = box.frame(in: .scrollView).minY, height = max(box.size.height, 1)
                        return view
                            .scaleEffect(y > 0 ? 1 + y / height : 1, anchor: .bottom)
                            .offset(y: y < 0 && !still ? -y * 0.38 : 0)
                    }
            }
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 10) {
                    Logo()
                    Spacer()
                    NavigationLink(value: Place.notices) {
                        GlassIcon(name: "bell.fill").overlay(alignment: .topTrailing) {
                            if club.unread > 0 {
                                Text("\(min(club.unread, 99))").font(.caption.bold()).padding(.horizontal, 6).frame(minWidth: 20, minHeight: 20)
                                    .background(Color.hot, in: .capsule).offset(x: 4, y: -3)
                            }
                        }
                    }
                    .buttonStyle(Press(scale: 0.88)).accessibilityLabel(club.unread > 0 ? "Notifiche, \(club.unread) da leggere" : "Notifiche")
                    Button { profileOpen = true } label: {
                        Portrait(id: club.me?.id ?? engine.profile?.userId ?? 1, photo: club.me?.profileImgUrl, size: 46).overlay(Circle().stroke(.white, lineWidth: 2))
                    }
                    .buttonStyle(Press(scale: 0.88)).accessibilityLabel("Il tuo profilo")
                }
                .padding(.horizontal, 20)
                if !events.isEmpty { deck } else if club.calendar == nil, club.error == nil { HeadBones().padding(.horizontal, 20) } else { greeting }
            }
            .foregroundStyle(.white)
            .padding(.top, 62)
        }
        .frame(height: 470)
        .clipped()
        .onGeometryChange(for: Bool.self) { $0.frame(in: .scrollView).maxY < 62 } action: { heroGone = $0 }
    }

    private var deck: some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(events) { event in
                        NavigationLink(value: Place.event(team: event.teamId ?? 0, id: event.id)) { slide(event) }
                            .buttonStyle(Press(scale: 0.98)).containerRelativeFrame(.horizontal).id(event.id)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.paging).scrollPosition(id: $at).scrollIndicators(.hidden)
            if events.count > 1 {
                HStack(spacing: 6) {
                    ForEach(events) { event in
                        Capsule().frame(width: event.id == shown?.id ? 22 : 6, height: 6).opacity(event.id == shown?.id ? 1 : 0.5)
                    }
                }
                .animation(.spring(duration: 0.35), value: at).padding(.horizontal, 20).accessibilityHidden(true)
            }
        }
    }

    private func slide(_ event: Event) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(Dates.name(event.start)), ore \(event.time)").font(.callout.weight(.semibold))
            BigTitle(event.name, size: 64).multilineTextAlignment(.leading)
            Text([event.teamName, event.startPlace, event.distanceKm.map { "\(Format.km($0)) km" }].compactMap { $0 }.joined(separator: ", "))
                .font(.subheadline.weight(.medium)).lineLimit(2).multilineTextAlignment(.leading)
        }
        .shadow(color: .black.opacity(0.25), radius: 5)
        .padding(.horizontal, 20).frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
    }

    private var greeting: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(engine.profile?.nickname.map { "Ciao \($0)" } ?? "Ciao").font(.callout.weight(.semibold)).shadow(color: .black.opacity(0.25), radius: 4)
            Headline()
            if let teams = club.teams, club.calendar != nil {
                Button { if teams.isEmpty { creating = true } else { proposing = true } } label: {
                    Text(teams.isEmpty ? "Crea la tua squadra" : "Proponi un'uscita").font(.subheadline.bold()).foregroundStyle(Color.ink)
                        .padding(.horizontal, 18).frame(minHeight: 44).background(.white, in: .capsule)
                }
                .buttonStyle(Press()).padding(.top, 8)
            }
        }
        .padding(.horizontal, 20)
    }

    // MARK: Corse e squadre

    @ViewBuilder private func content(_ log: RunLog) -> some View {
        WeekView(log: log) { router.push($0) }
        if let last = log.runs.first {
            NavigationLink(value: last) { RunRow(run: last, dark: true, caption: "\(last.scene.last), \(Dates.name(last.day).lowercased())") }
                .buttonStyle(Press())
        }
        TrendView(log: log)
    }

    private func strip(_ teams: [TeamSummary]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle("Le tue squadre")
            ScrollView(.horizontal) {
                HStack(spacing: 12) {
                    ForEach(teams) { team in
                        NavigationLink(value: Place.team(team.id)) {
                            VStack(alignment: .leading) {
                                Text(team.name).font(.display(34)).lineLimit(2).minimumScaleFactor(0.6).multilineTextAlignment(.leading)
                                Spacer(minLength: 12)
                                Crew(ids: team.members.map(\.id), size: 36)
                            }
                            .foregroundStyle(.white).padding(16).frame(width: 190, height: 150, alignment: .leading)
                            .background(teamGradient(team.id), in: .rect(cornerRadius: 26))
                        }
                        .buttonStyle(Press())
                    }
                }
            }
            .scrollIndicators(.hidden).scrollClipDisabled()
        }
    }
}

private struct Headline: View {
    @Environment(SyncEngine.self) private var engine
    @Environment(Club.self) private var club

    var body: some View {
        let text = text
        BigTitle(text, size: 64).contentTransition(.opacity).animation(.default, value: text)
    }
    private var text: String {
        if engine.sending != nil { return "Arrivano le corse" }
        if let last = engine.runs?.first, Dates.calendar.isDateInToday(last.day) { return "Corsa fatta" }
        return club.teams?.isEmpty == true ? "Manca la squadra" : "Chi propone?"
    }
}

/// Cambia a ogni corsa inviata: sta per conto suo, così il resto della Home non si ridisegna.
private struct SyncStatus: View {
    @Environment(SyncEngine.self) private var engine
    @Environment(Club.self) private var club

    var body: some View {
        if let sending = engine.sending {
            Card(spacing: 10) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Porto le corse su RunAsOne").font(.headline)
                    Spacer()
                    Text("\(sending.done) di \(sending.total)").font(.subheadline.monospacedDigit()).foregroundStyle(Color.muted)
                }
                ProgressView(value: Double(sending.done), total: Double(max(sending.total, 1))).tint(Color.hot)
                    .animation(.easeOut, value: sending.done)
                if sending.total > 2 {
                    Text("Tieni l'app aperta finché finisce: a telefono bloccato Salute non si legge.")
                        .font(.footnote).foregroundStyle(Color.muted)
                }
            }
        } else if let message = engine.message ?? club.error {
            Card(spacing: 6) {
                Label(message, systemImage: "wifi.exclamationmark").font(.subheadline.weight(.medium))
                Button("Riprova adesso") { Task { await engine.refresh() } }.font(.subheadline.bold()).frame(minHeight: 44)
            }
        }
    }
}

/// Invito a una squadra: un pettorale da prendere o lasciare.
struct InviteBib: View {
    @Environment(SyncEngine.self) private var engine
    let invite: Invite
    @State private var busy = false
    @State private var error: String?
    @State private var joined = 0

    var body: some View {
        VStack(spacing: 10) {
            Text(engine.profile?.nickname.map { "\($0), ti vogliono in squadra" } ?? "Ti vogliono in squadra").font(.subheadline).foregroundStyle(Color.muted)
            Text(invite.team.name).font(.display(48)).lineLimit(2).minimumScaleFactor(0.5).multilineTextAlignment(.center)
            if let error { Text(error).font(.subheadline).foregroundStyle(Color.hotText) }
            HStack(spacing: 10) {
                Button { answer(true) } label: { Pill(title: "Ci sto", busy: busy) }
                Button { answer(false) } label: { Pill(title: "No, grazie", kind: .soft) }
            }
            .buttonStyle(Press(scale: 0.95)).disabled(busy)
        }
        .padding(EdgeInsets(top: 42, leading: 18, bottom: 24, trailing: 18)).frame(maxWidth: .infinity)
        .modifier(Bib())
        .rotationEffect(.degrees(-1.2))
        .sensoryFeedback(.success, trigger: joined)
    }

    private func answer(_ yes: Bool) {
        busy = true
        error = nil
        Task {
            do {
                try await Club.shared.send(yes ? "POST" : "DELETE", "handle_invites/invites/\(invite.id)/\(yes ? "accept" : "reject")")
                if yes { joined += 1 }
                await Club.shared.load()
            } catch { self.error = Club.text(error) }
            busy = false
        }
    }
}

/// Se non c'è nulla può mancare il permesso: iOS non lo dice alle app, quindi si spiega dove guardare.
struct EmptyCard: View {
    var body: some View {
        Card(spacing: 8) {
            Text("Ancora nessuna corsa").font(.display(38))
            Text("Corri con l'app Allenamento di Apple Watch e la trovi qui.").foregroundStyle(Color.muted)
            Text("Ne hai già fatte? Allora manca il permesso: apri Salute, tocca la foto profilo, poi App, RunAsOne, e attiva tutto.")
                .font(.subheadline).foregroundStyle(Color.muted)
            Link(destination: URL(string: "x-apple-health://")!) { Pill(title: "Apri Salute") }.padding(.top, 6)
        }
    }
}

struct RunRow: View {
    @Environment(SyncEngine.self) private var engine
    let run: Run
    var dark = false
    var caption: String?

    var body: some View {
        HStack(spacing: 14) {
            RouteGlyph(points: engine.routes[run.id], seed: run.id).equatable()
            VStack(alignment: .leading, spacing: 1) {
                Text(caption ?? Dates.name(run.day)).font(.footnote).foregroundStyle(dark ? .white.opacity(0.7) : Color.muted)
                Text(run.name).font(.headline).lineLimit(1)
                Text(numbers).font(.subheadline).foregroundStyle(dark ? .white.opacity(0.8) : Color.muted).lineLimit(2)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.footnote.bold()).opacity(0.5)
        }
        .padding(EdgeInsets(top: 10, leading: 10, bottom: 10, trailing: 16))
        .foregroundStyle(dark ? Color.white : .ink)
        .background(dark ? Color.ink : .white, in: .rect(cornerRadius: 26))
        .contentShape(.rect(cornerRadius: 26))
        .accessibilityElement(children: .combine)
        .task(id: run.id) { await engine.loadRoutes(near: run) }
    }

    private var numbers: String {
        var parts = ["\(Format.km(run.km)) km"]
        if let time = run.durationS { parts.append(Format.clock(time)) }
        if run.onFoot, let pace = run.pace { parts.append("\(Format.clock(pace)) al km") }
        return parts.joined(separator: ", ")
    }
}

/// I km giorno per giorno, con le frecce per tornare indietro.
private struct WeekView: View {
    let log: RunLog
    let open: (Run) -> Void
    @State private var back = 0
    @State private var grown = false
    @Environment(\.accessibilityReduceMotion) private var still

    private struct Day: Identifiable { let id: Int; let date: Date; let runs: [Run]; var km: Double { runs.reduce(0) { $0 + $1.km } } }

    private var start: Date { Dates.add(-7 * back, to: Dates.monday(Date())) }

    var body: some View {
        let start = start
        let days = (0..<7).map { i in
            let date = Dates.add(i, to: start)
            return Day(id: i, date: date, runs: log.on(date))
        }
        let total = days.reduce(0) { $0 + $1.km }, top = max(1, days.map(\.km).max() ?? 1)
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 0) {
                    SectionTitle(back == 0 ? "La tua settimana" : back == 1 ? "Settimana scorsa" : "\(back) settimane fa")
                    Text("\(Dates.text(start, "d MMM")) al \(Dates.text(Dates.add(6, to: start), "d MMM"))")
                        .font(.subheadline).foregroundStyle(Color.muted)
                }
                Spacer()
                RoundArrow(icon: "chevron.left", label: "Settimana precedente", off: start <= Dates.monday(log.runs.last?.day ?? Date())) { back += 1 }
                RoundArrow(icon: "chevron.right", label: "Settimana successiva", off: back == 0) { back -= 1 }
            }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                CountUp(value: total, format: Format.km).font(.display(92)).kerning(-2)
                Text("km").font(.displayBold(30)).foregroundStyle(Color.muted)
            }
            .accessibilityElement(children: .ignore).accessibilityLabel("\(Format.km(total)) chilometri")
            HStack(alignment: .bottom, spacing: 7) {
                ForEach(days) { day in
                    if let run = day.runs.first {
                        Button { open(run) } label: { bar(day, top) }.buttonStyle(Press(scale: 0.94))
                            .accessibilityLabel("\(Dates.text(day.date, "EEEE")), \(Format.km(day.km)) chilometri")
                    } else {
                        bar(day, top).accessibilityHidden(true)
                    }
                }
            }
            .frame(height: 128, alignment: .bottom)
        }
        .onAppear { grown = true }
        .sensoryFeedback(.selection, trigger: back)
    }

    private func bar(_ day: Day, _ top: Double) -> some View {
        let today = Dates.calendar.isDateInToday(day.date), on = day.km > 0
        return VStack(spacing: 7) {
            RoundedRectangle(cornerRadius: 12)
                .fill(on ? AnyShapeStyle(LinearGradient(colors: [.hot2, .hot], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color.rule))
                .frame(height: on ? (grown || still ? 32 + day.km / top * 66 : 12) : 12)
                .overlay(alignment: .top) {
                    if on {
                        Text(Format.km(day.km)).font(.custom("RunAsOneDisplay-Bold", fixedSize: 19)).foregroundStyle(Color(hex: 0x2a0a02))
                            .lineLimit(1).minimumScaleFactor(0.6).padding(.top, 5).padding(.horizontal, 2)
                    }
                }
                .overlay { if today { RoundedRectangle(cornerRadius: 15).stroke(Color.ink, lineWidth: 2).padding(-4) } }
                .animation(still ? nil : .spring(duration: 0.9, bounce: 0.3).delay(0.1 + Double(day.id) * 0.06), value: grown)
                .animation(still ? nil : .spring(duration: 0.5, bounce: 0.25), value: day.km)
            Text(["L", "M", "M", "G", "V", "S", "D"][day.id]).font(.footnote.weight(today ? .bold : .medium))
                .foregroundStyle(today ? Color.ink : .muted)
        }
        .frame(maxWidth: .infinity).contentShape(.rect)
    }
}

/// Dodici settimane a colpo d'occhio. Si tocca una barra per leggerla.
private struct TrendView: View {
    let log: RunLog
    @State private var picked: Int?

    var body: some View {
        let this = Dates.monday(Date())
        let weeks = (0..<12).map { i -> (start: Date, km: Double) in
            let start = Dates.add(-7 * (11 - i), to: this)
            return (start, log.km(weekOf: start))
        }
        let top = max(1, weeks.map(\.km).max() ?? 1), past = weeks.dropLast().map(\.km)
        // La settimana in corso è a metà: non entra nella media
        let mean = past.reduce(0, +) / Double(past.count)
        if weeks.filter({ $0.km > 0 }).count > 1 {
            Card(spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    SectionTitle("Ultime 12 settimane")
                    Spacer()
                    Text(picked.map { "\(Dates.text(weeks[$0].start, "d MMM")): \(Format.km(weeks[$0].km)) km" } ?? "\(Format.km(mean)) km di media")
                        .font(.subheadline).foregroundStyle(Color.muted)
                }
                HStack(alignment: .bottom, spacing: 5) {
                    ForEach(weeks.indices, id: \.self) { i in
                        RoundedRectangle(cornerRadius: 5)
                            .fill(weeks[i].km == 0 ? Color.rule : i == (picked ?? 11) ? .hot : Color(hex: 0xffb9a3))
                            .frame(height: max(5, weeks[i].km / top * 84))
                            .frame(maxWidth: .infinity, maxHeight: 84, alignment: .bottom)
                            .contentShape(.rect)
                            .onTapGesture { picked = picked == i ? nil : i }
                            .accessibilityElement()
                            .accessibilityLabel("Settimana del \(Dates.text(weeks[i].start, "d MMMM")), \(Format.km(weeks[i].km)) chilometri")
                    }
                }
                .frame(height: 84)
                .animation(.easeOut(duration: 0.2), value: picked)
                .sensoryFeedback(.selection, trigger: picked)
                Divider()
                NavigationLink(value: Place.trend) {
                    HStack {
                        Text("Guarda l'analisi").font(.subheadline.weight(.semibold))
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote.bold()).opacity(0.5)
                    }
                    .frame(minHeight: 32).contentShape(.rect)
                }
                .buttonStyle(Press())
            }
        }
    }
}
