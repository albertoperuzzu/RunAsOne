import ImageIO
import PhotosUI
import SwiftUI

/// Lo scheletro di ogni schermata: illustrazione viva in alto, foglio chiaro che ci scorre sopra.
struct ScenePage<Head: View, Content: View>: View {
    let title: String
    var light: Light
    var ids: [Int]
    var sport = SceneSport.run
    var height: CGFloat = 360
    var cheers = 0
    /// Al posto della squadra, un percorso in 3D.
    var route: Route3D?
    /// Capitoli della pagina, per il menu che resta in alto.
    var chapters: [Chapter] = []
    var reading: Reading?
    let refresh: () async -> Void
    @ViewBuilder let head: Head
    @ViewBuilder let content: Content

    @State private var scene: RunnerScene?
    @State private var gone = false
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        Chaptered(chapters: chapters, reading: reading, on: gone) { page }
            .background(Color.paper.ignoresSafeArea())
            .statusBar(light: !gone)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(gone ? .visible : .hidden, for: .navigationBar)
            .toolbarColorScheme(gone ? .light : .dark, for: .navigationBar)
            .toolbar { ToolbarItem(placement: .principal) { Text(title).font(.headline).foregroundStyle(Color.ink).opacity(gone ? 1 : 0) } }
            .onAppear { scene = scene ?? RunnerScene(light: light, ids: ids, foot: 62) }
            .onChange(of: light) { scene?.setLight(light) }
            .onChange(of: ids) { scene?.setSquad(ids) }
            .onChange(of: cheers) { scene?.cheer() }
    }

    private var page: some View {
        ScrollView {
            VStack(spacing: 0) {
                ZStack(alignment: .topLeading) {
                    if let route {
                        RouteView(route: route, hidden: gone).padding(.top, 96).padding(.bottom, 34)
                            .background(RadialGradient(colors: [Color(hex: 0x2f8287), Color(hex: 0x0e3d42)], center: .init(x: 0.7, y: 0), startRadius: 0, endRadius: 420))
                    } else if let scene {
                        RunnerView(scene: scene, hidden: gone, sport: sport)
                            .visualEffect { [still] view, box in
                                // L'illustrazione scorre più lenta del foglio, e si allunga quando si tira giù
                                let y = box.frame(in: .scrollView).minY, height = max(box.size.height, 1)
                                return view.scaleEffect(y > 0 ? 1 + y / height : 1, anchor: .bottom).offset(y: y < 0 && !still ? -y * 0.38 : 0)
                            }
                    }
                    head.foregroundStyle(.white).padding(.top, 104)
                }
                .frame(height: height)
                .onGeometryChange(for: Bool.self) { $0.frame(in: .scrollView).maxY < 110 } action: { gone = $0 }
                Sheet { content }
            }
        }
        .ignoresSafeArea(edges: .top)
        .clearTop(!gone)
        .refreshable { await Task { await refresh() }.value }  // se la pagina si ridisegna SwiftUI annulla il giro: qui no
    }
}

struct BigTitle: View {
    let text: String
    var size: CGFloat = 62
    var lines = 2
    init(_ text: String, size: CGFloat = 62, lines: Int = 2) { self.text = text; self.size = size; self.lines = lines }
    var body: some View {
        Text(text).font(.display(size)).kerning(-0.8).lineLimit(lines).minimumScaleFactor(0.5)
            .shadow(color: .black.opacity(0.15), radius: 8).accessibilityAddTraits(.isHeader)
    }
}

/// Volto di una persona: la sua foto, oppure il suo personaggio.
struct Portrait: View {
    let id: Int
    var photo: String?
    var size: CGFloat = 44
    var body: some View {
        if let url = Club.shared.file(photo) {
            Picture(url: url, side: size) { Face(id: id, size: size) }
                .frame(width: size, height: size).clipShape(.circle).accessibilityHidden(true)
        } else {
            Face(id: id, size: size)
        }
    }
}

struct Crew: View {
    let ids: [Int]
    var size: CGFloat = 40
    var body: some View {
        HStack(spacing: -11) {
            ForEach(ids.prefix(5), id: \.self) { Face(id: $0, size: size).overlay(Circle().stroke(.white, lineWidth: 2.5)) }
            if ids.count > 5 { Text("+\(ids.count - 5)").font(.subheadline.weight(.semibold)).padding(.leading, 20) }
        }
        .accessibilityHidden(true)
    }
}

struct Remote: View {
    let path: String?
    /// Lato più lungo sullo schermo, in punti.
    var side: CGFloat = 400
    var body: some View {
        Color.clear.overlay { Picture(url: Club.shared.file(path), side: side) { Color.rule } }.clipped()
    }
}

/// Foto già ridotte alla misura in cui si vedono, tenute in memoria: scorrendo non si riaprono.
enum Pictures {
    private static let ready: NSCache<NSString, UIImage> = {
        let ready = NSCache<NSString, UIImage>()
        ready.totalCostLimit = 64 << 20
        return ready
    }()
    private static func key(_ url: URL, _ pixels: Int) -> NSString { "\(pixels) \(url.absoluteString)" as NSString }

    static func known(_ url: URL, _ pixels: Int) -> UIImage? { ready.object(forKey: key(url, pixels)) }

    static func load(_ url: URL, _ pixels: Int) async -> UIImage? {
        guard let data = try? await URLSession.shared.data(from: url).0, !Task.isCancelled,
              let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
              let small = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceShouldCacheImmediately: true, kCGImageSourceThumbnailMaxPixelSize: pixels,
              ] as CFDictionary)
        else { return nil }
        let image = UIImage(cgImage: small)
        ready.setObject(image, forKey: key(url, pixels), cost: small.bytesPerRow * small.height)
        return image
    }
}

struct Picture<Blank: View>: View {
    let url: URL?
    let side: CGFloat
    @ViewBuilder let blank: Blank
    @State private var loaded: (url: URL, image: UIImage)?
    @Environment(\.displayScale) private var scale

    /// Un ritaglio quadrato di una foto larga ha bisogno di un po' di margine.
    private var pixels: Int { Int((side * scale * 1.5).rounded()) }

    var body: some View {
        ZStack {
            if let url, let image = loaded.flatMap({ $0.url == url ? $0.image : nil }) ?? Pictures.known(url, pixels) {
                Image(uiImage: image).resizable().scaledToFill().transition(.opacity)
            } else { blank }
        }
        .task(id: url) {
            guard let url, Pictures.known(url, pixels) == nil, let image = await Pictures.load(url, pixels), !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) { loaded = (url, image) }
        }
    }
}

struct Empty: View {
    let title, text: String
    var action: String?
    var run: () -> Void = {}
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.display(42))
            Text(text).foregroundStyle(Color.muted)
            if let action { Button(action: run) { Pill(title: action) }.buttonStyle(Press()).padding(.top, 8) }
        }
        .padding(.vertical, 8)
    }
}

/// Carica, errore o contenuto: una regola sola per tutte le schermate.
struct Loaded<Value, Content: View>: View {
    let value: Value?
    let error: String?
    /// Che forma avrà la pagina: si vede subito, al posto di una rotellina.
    let blank: Skeleton.Kind
    let retry: () async -> Void
    @ViewBuilder let content: (Value) -> Content
    var body: some View {
        Group {
            if let value { content(value) } else if let error {
                Empty(title: "Non si carica", text: error, action: "Riprova") { Task { await retry() } }
            } else { Skeleton(blank).transition(.opacity) }
        }
        .animation(.easeOut(duration: 0.25), value: value == nil)
    }
}

/// Foglio con un modulo: salva, mostra l'errore, si chiude da solo quando va bene.
struct FormSheet<Fields: View>: View {
    let title: String
    var action = "Salva"
    var ready = true
    /// Testo del pulsante rosso, se si può eliminare.
    var delete: String?
    var remove: () async throws -> Void = {}
    let save: () async throws -> Void
    @ViewBuilder let fields: Fields

    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var error: String?
    @State private var asking = false
    @State private var done = 0
    @State private var failed = 0

    var body: some View {
        NavigationStack {
            SwiftUI.Form {
                if let error { Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(Color.hotText) } }
                fields
                if let delete {
                    Section { Button(delete, role: .destructive) { asking = true } }
                        .confirmationDialog("\(delete)?", isPresented: $asking, titleVisibility: .visible) {
                            Button("Elimina", role: .destructive) { run(remove) }
                        }
                }
            }
            .disabled(busy)
            .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button(action) { run(save) }.bold().disabled(!ready) }
                }
            }
        }
        .tint(.hotText)
        .interactiveDismissDisabled(busy)
        .sensoryFeedback(.success, trigger: done)
        .sensoryFeedback(.error, trigger: failed)
    }

    private func run(_ work: @escaping () async throws -> Void) {
        busy = true
        error = nil
        Task {
            do {
                try await work()
                done += 1
                dismiss()
            } catch {
                self.error = Club.text(error)
                failed += 1
            }
            busy = false
        }
    }
}

/// Scelta di una foto. Si rimpicciolisce prima dell'invio: il server rifiuta quelle da più di 4 MB.
struct PhotoField: View {
    let title: String
    @Binding var data: Data?
    var current: String?
    @State private var item: PhotosPickerItem?
    @State private var failed = false

    var body: some View {
        let hasCurrent = Club.shared.file(current) != nil
        PhotosPicker(selection: $item, matching: .images) {
            HStack(spacing: 14) {
                Group {
                    if let data, let image = UIImage(data: data) { Image(uiImage: image).resizable().scaledToFill() } else if hasCurrent {
                        Remote(path: current, side: 56)
                    } else {
                        Image(systemName: "photo.badge.plus").font(.title3).foregroundStyle(Color.muted)
                    }
                }
                .frame(width: 56, height: 56).background(Color.paper).clipShape(.rect(cornerRadius: 14))
                VStack(alignment: .leading) {
                    Text(title).foregroundStyle(Color.ink)
                    Text(failed ? "Questa foto non si apre, scegline un'altra" : data == nil && current == nil ? "Scegli dal rullino" : "Tocca per cambiarla")
                        .font(.footnote).foregroundStyle(failed ? Color.hotText : .muted)
                }
            }
        }
        .onChange(of: item) {
            guard let item else { return }
            Task {
                let small = await shrink(item)
                failed = small == nil
                if let small { data = small }
            }
        }
    }
}

func shrink(_ item: PhotosPickerItem) async -> Data? {
    guard let raw = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: raw) else { return nil }
    let scale = min(1, 1800 / max(image.size.width, image.size.height, 1))
    let size = CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded())
    let small = await image.byPreparingThumbnail(ofSize: size) ?? image
    return small.jpegData(compressionQuality: 0.82)
}

/// Galleria di un'uscita o di un messaggio. `base` è il percorso delle sue foto sul server.
struct PhotoGrid: View {
    let photos: [Photo]
    let base: String
    let canEdit: Bool
    let changed: () async -> Void
    @State private var picked: [PhotosPickerItem] = []
    @State private var open: Photo?
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if !photos.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 92), spacing: 8)], spacing: 8) {
                    ForEach(photos) { photo in
                        Button { open = photo } label: { Remote(path: photo.photoUrl, side: 130).aspectRatio(1, contentMode: .fit).clipShape(.rect(cornerRadius: 16)) }
                            .buttonStyle(Press()).accessibilityLabel("Apri la foto")
                    }
                }
            }
            if canEdit {
                PhotosPicker(selection: $picked, maxSelectionCount: 10, matching: .images) {
                    Label(busy ? "Carico" : "Aggiungi foto", systemImage: "camera.fill").font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 14).frame(minHeight: 44).background(Color(hex: 0xececf1), in: .capsule).foregroundStyle(Color.ink)
                }
                .disabled(busy)
            }
            if let error { Text(error).font(.subheadline).foregroundStyle(Color.hotText) }
        }
        .onChange(of: picked) { if !picked.isEmpty { add() } }
        .fullScreenCover(item: $open) { photo in
            Lightbox(photos: photos, start: photo, remove: canEdit ? { id in
                do {
                    try await Club.shared.send("DELETE", "\(base)/\(id)")
                    open = nil
                    await changed()
                } catch { self.error = Club.text(error) }
            } : nil)
        }
    }

    private func add() {
        let items = picked
        picked = []
        busy = true
        error = nil
        Task {
            var failed = 0
            for item in items {
                var form = Form()
                form.add("photo", file: await shrink(item), as: "foto.jpg", type: "image/jpeg")
                do { try await Club.shared.send("POST", base, .form(form)) } catch { failed += 1 }
            }
            await changed()
            busy = false
            if failed > 0 { error = failed == 1 ? "Una foto non è stata caricata." : "\(failed) foto non sono state caricate." }
        }
    }
}

private struct Lightbox: View {
    let photos: [Photo]
    @State var start: Photo
    let remove: ((Int) async -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var asking = false

    var body: some View {
        NavigationStack {
            TabView(selection: $start) {
                ForEach(photos) { photo in
                    AsyncImage(url: Club.shared.file(photo.photoUrl)) { $0.resizable().scaledToFit() } placeholder: { Bone(height: 280, radius: 0, color: .white.opacity(0.14)).gleaming() }.tag(photo)
                }
            }
            .tabViewStyle(.page)
            .background(.black)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Chiudi") { dismiss() } }
                if remove != nil { ToolbarItem(placement: .destructiveAction) { Button("Elimina", systemImage: "trash") { asking = true } } }
            }
            .toolbarColorScheme(.dark, for: .navigationBar)
            .confirmationDialog("Elimini la foto?", isPresented: $asking, titleVisibility: .visible) {
                Button("Elimina", role: .destructive) { Task { await remove?(start.id) } }
            }
        }
        .preferredColorScheme(.dark)
    }
}
