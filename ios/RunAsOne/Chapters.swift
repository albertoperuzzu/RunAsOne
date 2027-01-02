import Observation
import SwiftUI

/// Le pagine di analisi si leggono a capitoli: prima la risposta, poi le prove. Il menu in alto dice dove si è.
struct Chapter: Identifiable, Hashable { let id, title: String }

@Observable
final class Reading {
    /// Capitoli il cui titolo è già passato sotto il menu.
    private(set) var passed: Set<String> = []
    func mark(_ id: String, _ on: Bool) {
        if on, !passed.contains(id) { passed.insert(id) } else if !on, passed.contains(id) { passed.remove(id) }
    }
}

struct ChapterBar: View {
    let chapters: [Chapter]
    let reading: Reading
    let go: (String) -> Void

    var body: some View {
        let at = chapters.last { reading.passed.contains($0.id) }?.id ?? chapters.first?.id
        ScrollViewReader { bar in
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(chapters) { chapter in
                        Button { go(chapter.id) } label: { Chip(title: chapter.title, on: chapter.id == at) }
                            .buttonStyle(Press(scale: 0.94)).accessibilityAddTraits(chapter.id == at ? .isSelected : []).id(chapter.id)
                    }
                }
                .padding(.horizontal, 18).padding(.vertical, 6)
            }
            .scrollIndicators(.hidden)
            .onChange(of: at) { if let at { withAnimation(.easeOut(duration: 0.25)) { bar.scrollTo(at, anchor: .center) } } }
        }
        .background(Color.paper)
        .overlay(alignment: .bottom) { Color.rule.frame(height: 1) }
        .sensoryFeedback(.selection, trigger: at)
    }
}

/// La pagina con il suo menu dei capitoli, che compare quando la testata è passata.
struct Chaptered<Content: View>: View {
    let chapters: [Chapter]
    let reading: Reading?
    let on: Bool
    @ViewBuilder let content: Content
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        ScrollViewReader { page in
            ZStack(alignment: .top) {
                content
                if on, chapters.count > 1, let reading {
                    ChapterBar(chapters: chapters, reading: reading) { id in
                        withAnimation(still ? nil : .easeInOut(duration: 0.45)) { page.scrollTo(id, anchor: .top) }
                    }
                    .transition(.opacity)
                }
            }
            .animation(.easeOut(duration: 0.2), value: on)
        }
    }
}

struct Chip: View {
    let title: String
    let on: Bool
    var body: some View {
        Text(title).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 44)
            .foregroundStyle(on ? Color.white : .ink).background(on ? Color.ink : .white, in: .capsule)
            .contentShape(.capsule)
    }
}

/// Un capitolo: titolo, una riga che dice cosa ci si legge, poi i riquadri.
struct ChapterBox<Content: View>: View {
    let chapter: Chapter
    var text: String?
    let reading: Reading
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(chapter.title).font(.display(40)).accessibilityAddTraits(.isHeader)
                if let text { Text(text).font(.subheadline).foregroundStyle(Color.muted) }
            }
            // Saltando qui il titolo deve fermarsi sotto la barra e il menu, non in cima allo schermo
            .overlay(alignment: .top) {
                Color.clear.frame(height: 1).id(chapter.id).alignmentGuide(.top) { _ in 176 }.allowsHitTesting(false).accessibilityHidden(true)
            }
            .onGeometryChange(for: Bool.self) { $0.frame(in: .scrollView).minY < 210 } action: { reading.mark(chapter.id, $0) }
            content
        }
        .padding(.top, 10)
    }
}

/// Numeri in fila: ognuno con il colore della sua misura.
struct Figure: Identifiable {
    let label, value: String
    var color: Color?
    var note: String?
    var id: String { label }
}
struct Figures: View {
    let items: [Figure]
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            ForEach(items) { item in
                VStack(alignment: .leading, spacing: 1) {
                    HStack(spacing: 5) {
                        if let color = item.color { Circle().fill(color).frame(width: 8, height: 8) }
                        Text(item.label).font(.footnote).foregroundStyle(Color.muted).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    Text(item.value).font(.display(32, .title)).lineLimit(1).minimumScaleFactor(0.5)
                    if let note = item.note { Text(note).font(.caption).foregroundStyle(Color.muted).lineLimit(2) }
                }
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            }
        }
    }
}

/// Titolo di un riquadro con una riga di spiegazione.
struct Heading: View {
    let title: String
    var text: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.headline).accessibilityAddTraits(.isHeader)
            if let text { Text(text).font(.footnote).foregroundStyle(Color.muted).fixedSize(horizontal: false, vertical: true) }
        }
    }
}

/// Barra orizzontale con il valore dentro.
struct Gauge: View {
    let share: Double
    let color: Color
    var text = ""
    var body: some View {
        Color.clear.frame(height: 28).overlay(alignment: .leading) {
            GeometryReader { box in
                RoundedRectangle(cornerRadius: 8).fill(color).frame(width: max(text.isEmpty ? 4 : 64, box.size.width * clamp(share)))
                    .overlay(alignment: .leading) {
                        Text(text).font(.custom("RunAsOneDisplay-Bold", fixedSize: 19)).foregroundStyle(.white).lineLimit(1).padding(.leading, 10)
                    }
            }
        }
    }
}

enum Tone {
    static let distance = Color(hex: 0xf2431f), time = Color(hex: 0x3d3d4a), stride = Color(hex: 0x7b6a58)
}
