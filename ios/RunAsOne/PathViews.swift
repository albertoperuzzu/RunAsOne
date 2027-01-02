import MapKit
import SwiftUI
import UniformTypeIdentifiers

struct PathsView: View {
    @EnvironmentObject private var club: Club
    @StateObject private var feed = Feed<[RoutePath]>("paths/")
    @State private var open: RoutePath?
    @State private var adding = false
    @State private var route: Route3D?

    private var paths: [RoutePath]? { feed.value?.sorted { $0.createdAt > $1.createdAt } }

    var body: some View {
        ScenePage(title: "Percorsi", light: .alba, ids: club.squad(), route: route) { await feed.load() } head: {
            BigTitle("Percorsi").padding(.horizontal, 20).allowsHitTesting(false)
        } content: {
            Loaded(value: paths, error: feed.error) { await feed.load() } content: { paths in
                if paths.isEmpty {
                    Empty(title: "La tua prima traccia", text: "Carica un file GPX: diventa un percorso in 3D da usare nelle uscite. Oppure salva la traccia di una corsa, dal suo menu.", action: "Carica GPX") { adding = true }
                } else {
                    HStack(alignment: .top, spacing: 12) {
                        Stat("\(paths.count)", paths.count == 1 ? "percorso" : "percorsi")
                        Stat("\(Format.number(paths.reduce(0) { $0 + ($1.distance ?? 0) } / 1000)) km", "in tutto")
                        Stat("\(Format.number(paths.reduce(0) { $0 + ($1.elevationGain ?? 0) })) m", "salita")
                    }
                    VStack(spacing: 10) { ForEach(paths) { path in Button { open = path } label: { PathRow(path: path) }.buttonStyle(Press()) } }
                }
            }
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Carica percorso", systemImage: "plus") { adding = true } } }
        .onAppear { Task { await feed.load() } }
        .onChange(of: paths?.first { $0.summaryPolyline != nil }?.id) {
            let points = paths?.first { $0.summaryPolyline != nil }?.summaryPolyline.map(decodePolyline) ?? []
            route = points.count > 1 ? Route3D(lat: points.map { $0[0] }, lng: points.map { $0[1] }) : nil
        }
        .sheet(item: $open, onDismiss: { Task { await feed.load() } }) { PathSheet(path: $0, canDelete: true) }
        .sheet(isPresented: $adding, onDismiss: { Task { await feed.load() } }) { PathForm() }
    }
}

struct PathRow: View {
    let path: RoutePath
    var body: some View {
        HStack(spacing: 14) {
            RouteGlyph(points: path.summaryPolyline.map(decodePolyline), seed: path.id)
            VStack(alignment: .leading, spacing: 1) {
                Text(path.name).font(.headline).lineLimit(2).multilineTextAlignment(.leading)
                Text(path.facts).font(.subheadline).foregroundStyle(Color.muted)
                if let who = path.user?.name { Text("di \(who)").font(.footnote).foregroundStyle(Color.muted) }
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right").font(.footnote.bold()).opacity(0.5)
        }
        .padding(EdgeInsets(top: 10, leading: 10, bottom: 10, trailing: 16))
        .foregroundStyle(Color.ink).background(.white, in: .rect(cornerRadius: 26)).contentShape(.rect(cornerRadius: 26))
        .accessibilityElement(children: .combine)
    }
}

/// File GPX che si scarica solo quando lo si condivide davvero.
struct GPXFile: Transferable {
    static let type = UTType(filenameExtension: "gpx", conformingTo: .xml) ?? .xml
    let name: String
    let load: @Sendable () async throws -> Data

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: type) { file in
            let safe = file.name.components(separatedBy: CharacterSet(charactersIn: "/:\\")).joined(separator: " ")
            let url = URL.temporaryDirectory.appending(path: "\(safe).gpx")
            try await file.load().write(to: url)
            return SentTransferredFile(url)
        }
    }
}

struct PathSheet: View {
    @Environment(\.dismiss) private var dismiss
    let path: RoutePath
    var canDelete = false
    @State private var route: Route3D?
    @State private var line: [CLLocationCoordinate2D] = []
    @State private var asking = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    if let route { RouteBox(route: route, height: 290) }
                    HStack(alignment: .top, spacing: 12) {
                        if let metres = path.distance { Stat("\(Format.km(metres / 1000)) km", "distanza") }
                        if let climb = path.elevationGain { Stat("\(Format.number(climb)) m", "salita") }
                    }
                    if line.count > 1 {
                        Map(interactionModes: [.pan, .zoom]) {
                            MapPolyline(coordinates: line).stroke(Color.hot, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                            Marker("Partenza", systemImage: "flag.fill", coordinate: line[0]).tint(Color.ink)
                        }
                        .frame(height: 280).clipShape(.rect(cornerRadius: 28))
                    }
                    if let photo = path.photoUrl, !photo.isEmpty { Remote(path: photo).frame(height: 240).clipShape(.rect(cornerRadius: 28)) }
                    if let url = Club.shared.file(path.gpxUrl) {
                        ShareLink(item: GPXFile(name: path.name) { try await URLSession.shared.data(from: url).0 }, preview: SharePreview(path.name)) { Pill(title: "Condividi GPX") }
                            .buttonStyle(Press())
                    }
                    if let error { Text(error).font(.subheadline).foregroundStyle(Color.hotText) }
                    if canDelete {
                        Button { asking = true } label: { Pill(title: "Elimina", kind: .soft, busy: busy) }.buttonStyle(Press()).disabled(busy)
                    }
                }
                .padding(18)
            }
            .background(Color.paper.ignoresSafeArea()).foregroundStyle(Color.ink)
            .navigationTitle(path.name).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() } } }
            .confirmationDialog("Elimini il percorso? Le uscite che lo usano restano, ma senza percorso.", isPresented: $asking, titleVisibility: .visible) {
                Button("Elimina", role: .destructive, action: remove)
            }
        }
        .tint(.hotText)
        .onAppear {
            let points = path.summaryPolyline.map(decodePolyline) ?? []
            line = points.map { CLLocationCoordinate2D(latitude: $0[0], longitude: $0[1]) }
            if route == nil, points.count > 1 { route = Route3D(lat: points.map { $0[0] }, lng: points.map { $0[1] }) }
        }
    }

    private func remove() {
        busy = true
        Task {
            do {
                try await Club.shared.send("DELETE", "paths/\(path.id)")
                dismiss()
            } catch { self.error = Club.text(error) }
            busy = false
        }
    }
}

private struct PathForm: View {
    @State private var name = ""
    @State private var gpx: Data?
    @State private var file: String?
    @State private var photo: Data?
    @State private var picking = false
    @State private var wrong = false

    var body: some View {
        FormSheet(title: "Nuovo percorso", action: "Carica", ready: gpx != nil && !name.trimmingCharacters(in: .whitespaces).isEmpty, save: save) {
            Section {
                Button { picking = true } label: {
                    LabeledContent(file ?? "Scegli il file GPX") { Image(systemName: gpx == nil ? "doc.badge.plus" : "checkmark.circle.fill").foregroundStyle(Color.hot) }
                }
                .fileImporter(isPresented: $picking, allowedContentTypes: [GPXFile.type, .xml, .data]) { take($0) }
                TextField("Nome, per esempio Anello dei Navigli", text: $name)
                PhotoField(title: "Foto, se vuoi", data: $photo)
            } footer: { Text(wrong ? "Questo non è un file GPX leggibile, scegline un altro." : "Lo esporti da Garmin, Komoot, Strava e quasi tutte le app di corsa.") }
        }
    }

    private func take(_ result: Result<URL, Error>) {
        guard case .success(let url) = result else { return }
        let allowed = url.startAccessingSecurityScopedResource()
        defer { if allowed { url.stopAccessingSecurityScopedResource() } }
        guard url.pathExtension.lowercased() == "gpx", let data = try? Data(contentsOf: url) else { wrong = true; return }
        wrong = false
        gpx = data
        file = url.lastPathComponent
        if name.isEmpty {
            name = String(url.deletingPathExtension().lastPathComponent.replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ").prefix(60))
        }
    }

    private func save() async throws {
        var form = Form()
        form.add("name", name)
        form.add("gpx_file", file: gpx, as: "percorso.gpx", type: "application/gpx+xml")
        form.add("photo", file: photo, as: "foto.jpg", type: "image/jpeg")
        try await Club.shared.send("POST", "paths/upload", .form(form))
    }
}

/// Salva la traccia di una corsa tra i percorsi.
struct SaveAsPath: View {
    let run: Run
    @State private var name: String
    init(run: Run) {
        self.run = run
        _name = State(initialValue: String(run.name.prefix(60)))
    }
    var body: some View {
        FormSheet(title: "Salva tra i percorsi", ready: !name.trimmingCharacters(in: .whitespaces).isEmpty, save: {
            try await Club.shared.send("POST", "paths/from_activity/\(run.id)", .json(["name": name]))
        }) {
            Section { TextField("Nome", text: $name) } footer: { Text("Lo trovi in Percorsi e lo puoi usare nelle uscite.") }
        }
        .presentationDetents([.medium])
    }
}
