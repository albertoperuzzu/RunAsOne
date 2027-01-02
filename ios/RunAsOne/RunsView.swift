import SwiftUI

/// Tutte le corse, mese per mese, e da dove arrivano.
struct RunsView: View {
    @EnvironmentObject private var engine: SyncEngine
    @EnvironmentObject private var club: Club
    @StateObject private var garmin = Garmin()
    @State private var web: WebPage?
    @State private var connecting = false

    private struct Month: Identifiable { let id: String; var runs: [Run]; var km: Double { runs.filter(\.onFoot).reduce(0) { $0 + $1.km } } }
    private var months: [Month] {
        var out: [Month] = []
        for run in engine.runs ?? [] {
            let name = Dates.text(run.day, "LLLL yyyy").capitalizedFirst
            if out.last?.id == name { out[out.count - 1].runs.append(run) } else { out.append(Month(id: name, runs: [run])) }
        }
        return out
    }
    private var linked: Bool { engine.profile?.garmin == true }

    var body: some View {
        ScenePage(title: "Corse", light: .alba, ids: [club.me?.id ?? engine.profile?.userId ?? 1], height: 300, cheers: engine.arrivals) {
            if linked { await garmin.sync() }
            await engine.sync()
        } head: {
            BigTitle("Corse").padding(.horizontal, 20)
        } content: {
            Loaded(value: engine.runs, error: engine.message) { await engine.sync() } content: { runs in
                if runs.isEmpty { EmptyCard() } else {
                    Button { web = WebPage(title: "Analisi", path: "analysis") } label: {
                        Row(icon: "chart.xyaxis.line", title: "Analisi completa", text: "Andamento, cuore, potenza e percorso. Da computer rende di più")
                    }
                    .buttonStyle(Press())
                }
                LazyVStack(alignment: .leading, spacing: 10) {
                    ForEach(Array(months.enumerated()), id: \.element.id) { i, month in
                        if i == 0 {
                            HStack { SectionTitle(month.id); Spacer(); Text("\(month.runs.count) \(month.runs.count == 1 ? "corsa" : "corse")").foregroundStyle(Color.muted) }
                            HStack(alignment: .firstTextBaseline, spacing: 6) {
                                CountUp(value: month.km, format: Format.km).font(.display(92)).kerning(-2)
                                Text("km").font(.displayBold(30)).foregroundStyle(Color.muted)
                            }
                            .accessibilityElement(children: .combine)
                        } else {
                            HStack { SectionTitle(month.id); Spacer(); Text("\(Format.km(month.km)) km").foregroundStyle(Color.muted) }.padding(.top, 16)
                        }
                        ForEach(month.runs) { run in NavigationLink(value: run) { RunRow(run: run) }.buttonStyle(Press()) }
                    }
                }
                sources
            }
        }
        .sheet(item: $web, onDismiss: { Task { await engine.refreshProfile(); await engine.reloadRuns() } }) { WebScreen(page: $0) }
        .sheet(isPresented: $connecting) { GarminForm { garmin.importAll() } }
    }

    private var sources: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle("Da dove arrivano")
            Row(icon: "applewatch", title: "Apple Watch", text: engine.sentCount == 1 ? "1 corsa da questo iPhone" : "\(engine.sentCount) corse da questo iPhone", arrow: false)
            if linked {
                Button { garmin.importAll() } label: {
                    Row(icon: "square.and.arrow.down", title: "Importa tutto lo storico Garmin", text: garmin.status ?? "Le corse nuove arrivano tirando giù questa pagina", busy: garmin.busy)
                }
                .buttonStyle(Press()).disabled(garmin.busy)
            } else if let status = garmin.status { Text(status).font(.subheadline).foregroundStyle(Color.muted) }
            Button { connecting = true } label: { Row(icon: "link", title: linked ? "Ricollega Garmin" : "Collega Garmin", text: linked ? "Se le corse non arrivano più" : "Per chi corre con un orologio Garmin") }
                .buttonStyle(Press())
            Button { web = WebPage(title: "Collegamenti", path: "activities") } label: { Row(icon: "safari", title: "Ultrahuman e Strava", text: "Si collegano e si vedono sul sito, quando sono attivi") }
                .buttonStyle(Press())
        }
    }
}

struct Row: View {
    let icon, title, text: String
    var arrow = true
    var busy = false
    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: icon).font(.title3).foregroundStyle(Color.hot).frame(width: 32)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Color.muted).multilineTextAlignment(.leading)
            }
            Spacer(minLength: 0)
            if busy { ProgressView() } else if arrow { Image(systemName: "chevron.right").font(.footnote.bold()).opacity(0.5) }
        }
        .padding(16).foregroundStyle(Color.ink).background(.white, in: .rect(cornerRadius: 24)).contentShape(.rect(cornerRadius: 24))
        .accessibilityElement(children: .combine)
    }
}

/// Garmin lo legge il server: l'app gli chiede solo di farlo.
@MainActor
final class Garmin: ObservableObject {
    @Published private(set) var status: String?
    @Published private(set) var busy = false

    func sync() async {
        do { try await Club.shared.send("GET", "garmin_api/syncActivities") } catch { status = Club.text(error) }
    }

    /// Lo storico arriva a blocchi di circa 20 attività.
    func importAll() {
        guard !busy else { return }
        busy = true
        status = "Cerco le tue corse su Garmin"
        Task {
            struct Reply: Decodable { let imported, nextStart: Int; let done: Bool; let oldestDate: String? }
            var start = 0, imported = 0
            do {
                while true {
                    let data = try await Club.shared.send("POST", "garmin_api/importHistory?start=\(start)")
                    let reply = try Cache.decoder.decode(Reply.self, from: data)
                    imported += reply.imported
                    if reply.done || reply.nextStart <= start { break }
                    start = reply.nextStart
                    status = "\(imported) corse importate" + (reply.oldestDate.map { ", fino a \(Dates.text(Dates.parse(String($0.prefix(10)) + "T12:00:00"), "LLLL yyyy"))" } ?? "")
                }
                status = "Storico completo: \(imported) corse nuove"
            } catch {
                status = Club.text(error) + (imported > 0 ? " Prima ne ho importate \(imported)." : "")
            }
            await SyncEngine.shared.reloadRuns()
            busy = false
        }
    }
}

private struct GarminForm: View {
    let connected: () -> Void
    @State private var email = ""
    @State private var password = ""
    @State private var code = ""
    @State private var needCode = false
    @State private var busy = false
    @State private var error: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            SwiftUI.Form {
                if let error { Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(Color.hotText) } }
                Section {
                    if needCode {
                        TextField("Codice", text: $code).keyboardType(.numberPad).textContentType(.oneTimeCode)
                    } else {
                        TextField("Email Garmin", text: $email).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                        SecureField("Password Garmin", text: $password)
                    }
                } footer: {
                    Text(needCode ? "Garmin ti ha mandato un codice, per email o nell'app. Scrivilo qui." : "Entra con il tuo account Garmin Connect. La password serve solo per il collegamento e non viene salvata.")
                }
            }
            .disabled(busy)
            .navigationTitle("Garmin").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else {
                        Button(needCode ? "Conferma" : "Collega", action: send).bold().disabled(needCode ? code.isEmpty : email.isEmpty || password.isEmpty)
                    }
                }
            }
        }
        .tint(.hotText)
    }

    private func send() {
        busy = true
        error = nil
        Task {
            do {
                struct Reply: Decodable { let mfaRequired: Bool? }
                let data = try await Club.shared.send("POST", needCode ? "garmin/connect/mfa" : "garmin/connect",
                                                      .json(needCode ? ["code": code.trimmingCharacters(in: .whitespaces)] : ["email": email, "password": password]))
                if !needCode, (try? Cache.decoder.decode(Reply.self, from: data))?.mfaRequired == true { needCode = true } else {
                    await SyncEngine.shared.refreshProfile()
                    connected()
                    dismiss()
                }
            } catch { self.error = Club.text(error) }
            busy = false
        }
    }
}
