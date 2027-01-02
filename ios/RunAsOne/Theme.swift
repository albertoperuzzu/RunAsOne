import SwiftUI

extension Color {
    static let ink = Color(hex: 0x101014)
    static let muted = Color(hex: 0x66666e)
    static let paper = Color(hex: 0xf2f2f7)
    static let rule = Color(hex: 0xdedee5)
    static let hot = Color(hex: 0xff4b2b)
    static let hot2 = Color(hex: 0xff8a3c)
    /// Accento leggibile come testo su sfondo chiaro.
    static let hotText = Color(hex: 0xc9300f)
}

extension Font {
    /// Sofia Sans Extra Condensed corsivo, come sul sito. Segue la dimensione del testo scelta in iOS.
    static func display(_ size: CGFloat, _ style: TextStyle = .largeTitle) -> Font { .custom("RunAsOneDisplay-Black", size: size, relativeTo: style) }
    static func displayBold(_ size: CGFloat, _ style: TextStyle = .title2) -> Font { .custom("RunAsOneDisplay-Bold", size: size, relativeTo: style) }
}

struct Logo: View {
    var body: some View {
        (Text("Run") + Text("As").foregroundStyle(.white.opacity(0.62)) + Text("One"))
            .font(.displayBold(27)).foregroundStyle(.white)
            .accessibilityLabel("RunAsOne")
    }
}

/// Si preme e rimbalza, come sul sito.
struct Press: ButtonStyle {
    var scale = 0.97
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

struct Pill: View {
    enum Kind { case ink, white, clear, soft }
    let title: String
    var kind = Kind.ink
    var busy = false

    var body: some View {
        ZStack {
            Text(title).opacity(busy ? 0 : 1)
            if busy { ProgressView().tint(kind == .ink || kind == .clear ? .white : .ink) }
        }
        .font(.headline)
        .foregroundStyle(kind == .ink || kind == .clear ? Color.white : .ink)
        .padding(.horizontal, 20)
        .frame(maxWidth: .infinity, minHeight: 54)
        .background {
            switch kind {
            case .ink: Capsule().fill(Color.ink)
            case .white: Capsule().fill(.white)
            case .soft: Capsule().fill(Color(hex: 0xe4e4ea))
            case .clear: Capsule().fill(.white.opacity(0.18)).stroke(.white.opacity(0.5))
            }
        }
        .contentShape(.capsule)
    }
}

struct GlassIcon: View {
    let name: String
    var body: some View {
        Image(systemName: name).font(.system(size: 18, weight: .semibold)).foregroundStyle(.white)
            .frame(width: 46, height: 46)
            .background(.white.opacity(0.22), in: .circle)  // niente sfocatura: sopra la scena andrebbe rifatta a ogni fotogramma
            .overlay(Circle().stroke(.white.opacity(0.4)))
            .contentShape(.circle)
    }
}

/// Numero che sale fino al suo valore.
struct CountUp: View {
    let value: Double
    var seconds = 1.5
    let format: (Double) -> String
    @State private var shown = 0.0
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        Rolling(value: shown, format: format)
            .onAppear { go() }
            .onChange(of: value) { go() }
            .accessibilityLabel(format(value))
    }
    private func go() {
        withAnimation(still ? nil : .timingCurve(0.16, 1, 0.3, 1, duration: seconds)) { shown = value }
    }
    private struct Rolling: View, Animatable {
        var value: Double
        let format: (Double) -> String
        nonisolated var animatableData: Double {
            get { value }
            set { value = newValue }
        }
        var body: some View { Text(format(value)).monospacedDigit() }
    }
}

struct Card<Content: View>: View {
    var spacing: CGFloat = 14
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.white, in: .rect(cornerRadius: 26))
    }
}

/// Il foglio chiaro che sale sopra l'illustrazione.
struct Sheet<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 26) { content }
            .padding(.horizontal, 18).padding(.top, 24).padding(.bottom, 40)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.paper, in: .rect(topLeadingRadius: 34, topTrailingRadius: 34))
            .foregroundStyle(Color.ink)
            .padding(.top, -34)
    }
}

struct SectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.title3.bold()).accessibilityAddTraits(.isHeader) }
}

/// Pettorale appuntato con quattro spille.
struct Bib: ViewModifier {
    func body(content: Content) -> some View {
        content
            .foregroundStyle(Color.ink)
            .background(alignment: .top) { LinearGradient(colors: [.hot, .hot2], startPoint: .leading, endPoint: .trailing).frame(height: 28) }
            .background(.white)
            .clipShape(.rect(cornerRadius: 10))
            .overlay {
                VStack {
                    HStack { pin; Spacer(); pin }
                    Spacer()
                    HStack { pin; Spacer(); pin }
                }
                .padding(8).allowsHitTesting(false).accessibilityHidden(true)
            }
            .shadow(color: .black.opacity(0.22), radius: 20, y: 14)
    }
    private var pin: some View {
        Circle().fill(RadialGradient(colors: [.white, Color(hex: 0xa8a8b2), Color(hex: 0x77777f)], center: .init(x: 0.35, y: 0.3), startRadius: 0, endRadius: 10))
            .frame(width: 13, height: 13).shadow(color: .black.opacity(0.3), radius: 1, y: 1)
    }
}

/// Ora e batteria bianche sopra le scene, nere sul foglio. SwiftUI non lo lascia scegliere con il tema chiaro.
private struct StatusBar: ViewModifier {
    let light: Bool
    func body(content: Content) -> some View { content.onAppear(perform: set).onChange(of: light, set) }
    private func set() { UIApplication.shared.setStatusBarStyle(light ? .lightContent : .darkContent, animated: true) }
}
extension View {
    func statusBar(light: Bool) -> some View { modifier(StatusBar(light: light)) }

    /// Da iOS 26 chi scorre ha un velo opaco in alto: sopra la scena taglierebbe il titolo.
    @ViewBuilder func clearTop(_ on: Bool) -> some View {
        if #available(iOS 26, *) { scrollEdgeEffectHidden(on, for: .top) } else { self }
    }
}

/// Senza barra in alto, il testo che scorre non deve finire sotto l'orologio.
struct TopVeil: ViewModifier {
    let on: Bool
    func body(content: Content) -> some View {
        ZStack(alignment: .top) {
            content
            Color.clear.frame(height: 0).background(.bar, ignoresSafeAreaEdges: .top).opacity(on ? 1 : 0).animation(.easeOut(duration: 0.2), value: on)
        }
    }
}
