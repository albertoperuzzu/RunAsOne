import SwiftUI

/// Mentre una pagina si carica si vede già la sua forma: ogni pezzo sta dove arriverà quello vero.
struct Bone: View {
    var width: CGFloat?
    var height: CGFloat = 14
    var radius: CGFloat = 7
    var color = Color(hex: 0xe3e3ea)
    var body: some View {
        RoundedRectangle(cornerRadius: radius).fill(color)
            .frame(width: width, height: height).frame(maxWidth: width == nil ? .infinity : nil, alignment: .leading)
    }
}

/// Una luce che passa sui segnaposto. Con "riduci movimento" restano fermi.
private struct Gleam: ViewModifier {
    @State private var moved = false
    @Environment(\.accessibilityReduceMotion) private var still

    func body(content: Content) -> some View {
        content
            .overlay {
                if !still {
                    GeometryReader { box in
                        LinearGradient(colors: [.white.opacity(0), .white.opacity(0.75), .white.opacity(0)], startPoint: .leading, endPoint: .trailing)
                            .frame(width: box.size.width * 0.5)
                            .scaleEffect(y: 3).rotationEffect(.degrees(12))
                            .offset(x: moved ? box.size.width * 1.2 : -box.size.width * 0.8)
                            .animation(.easeInOut(duration: 1.25).delay(0.25).repeatForever(autoreverses: false), value: moved)
                    }
                    .mask { content }
                    .allowsHitTesting(false)
                }
            }
            .onAppear { moved = true }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Sto caricando")
    }
}
extension View {
    func gleaming() -> some View { modifier(Gleam()) }
}

struct Skeleton: View {
    enum Kind { case week, runs, calendar, tickets, teams, paths, notices, team, posts, event, run, trend }
    let kind: Kind
    init(_ kind: Kind) { self.kind = kind }

    var body: some View {
        VStack(alignment: .leading, spacing: 26) { parts }
            .frame(maxWidth: .infinity, alignment: .leading)
            .gleaming()
    }

    @ViewBuilder private var parts: some View {
        switch kind {
        case .week:
            week
            row
            chart(84)
        case .runs:
            line
            VStack(alignment: .leading, spacing: 10) {
                HStack { Bone(width: 150, height: 20); Spacer(); Bone(width: 64) }
                Bone(width: 190, height: 66, radius: 14).padding(.vertical, 8)
                rows(4)
            }
        case .calendar:
            month
            tickets(2)
        case .tickets: tickets(3)
        case .teams: VStack(spacing: 12) { ForEach(0..<3, id: \.self) { _ in team } }
        case .paths:
            stats
            VStack(spacing: 10) { rows(4) }
        case .notices:
            Card(spacing: 20) {
                ForEach(0..<5, id: \.self) { i in
                    HStack(spacing: 14) {
                        Bone(width: 46, height: 46, radius: 23)
                        VStack(alignment: .leading, spacing: 8) { Bone(width: i.isMultiple(of: 2) ? 210 : 170); Bone(width: 70, height: 11) }
                    }
                }
            }
        case .team:
            Bone(height: 32, radius: 9)
            Bone(height: 54, radius: 27)
            post
        case .posts:
            post
            post
        case .event:
            stats
            Bone(height: 270, radius: 28)
            words
            HStack(spacing: 14) { ForEach(0..<4, id: \.self) { _ in Bone(width: 58, height: 58, radius: 29) } }
        case .run:
            Bone(width: 170, height: 24)
            Card(spacing: 22) {
                ForEach(0..<3, id: \.self) { _ in
                    HStack(alignment: .top, spacing: 12) {
                        Bone(width: 24, height: 24, radius: 12)
                        VStack(alignment: .leading, spacing: 8) { Bone(width: 180, height: 16); Bone(height: 12); Bone(width: 140, height: 12) }
                    }
                }
            }
            chart(190)
        case .trend:
            HStack(spacing: 6) { ForEach(0..<4, id: \.self) { _ in Bone(width: 84, height: 44, radius: 22) } }
            Bone(width: 220, height: 72, radius: 14)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 2), spacing: 10) {
                ForEach(0..<4, id: \.self) { _ in Card(spacing: 8) { Bone(width: 60, height: 12); Bone(width: 100, height: 30, radius: 9) } }
            }
            chart(170)
        }
    }

    private var week: some View {
        VStack(alignment: .leading, spacing: 8) {
            Bone(width: 160, height: 20)
            Bone(width: 110)
            Bone(width: 170, height: 66, radius: 14).padding(.vertical, 8)
            HStack(alignment: .bottom, spacing: 7) {
                ForEach(0..<7, id: \.self) { i in
                    VStack(spacing: 7) { Bone(height: [12, 56, 12, 92, 12, 70, 12][i], radius: 12); Bone(width: 10, height: 12) }
                }
            }
            .frame(height: 128, alignment: .bottom)
        }
    }
    private var line: some View { Bone(height: 72, radius: 24, color: .white).overlay(alignment: .leading) { Bone(width: 190, height: 16).padding(.leading, 20) } }
    private var row: some View {
        HStack(spacing: 14) {
            Bone(width: 76, height: 76, radius: 18)
            VStack(alignment: .leading, spacing: 9) { Bone(width: 90, height: 11); Bone(width: 160, height: 16); Bone(width: 130, height: 12) }
            Spacer(minLength: 0)
        }
        .padding(10).background(.white, in: .rect(cornerRadius: 26))
    }
    private func rows(_ count: Int) -> some View { ForEach(0..<count, id: \.self) { _ in row } }
    private func chart(_ height: CGFloat) -> some View {
        Card(spacing: 14) {
            HStack { Bone(width: 150, height: 18); Spacer(); Bone(width: 70, height: 12) }
            Bone(height: height, radius: 16)
        }
    }
    private var stats: some View {
        HStack(spacing: 12) { ForEach(0..<3, id: \.self) { _ in VStack(alignment: .leading, spacing: 8) { Bone(height: 30, radius: 9); Bone(width: 54, height: 11) } } }
    }
    private var words: some View { VStack(alignment: .leading, spacing: 9) { Bone(); Bone(); Bone(width: 180) } }
    private var month: some View {
        VStack(spacing: 14) {
            HStack { Bone(width: 150, height: 20); Spacer(); Bone(width: 44, height: 44, radius: 22); Bone(width: 44, height: 44, radius: 22) }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                ForEach(0..<35, id: \.self) { _ in Bone(height: 44, radius: 14) }
            }
        }
    }
    private func tickets(_ count: Int) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Bone(width: 120, height: 20)
            ForEach(0..<count, id: \.self) { _ in
                HStack(spacing: 14) {
                    Bone(width: 92, height: 92, radius: 0)
                    VStack(alignment: .leading, spacing: 9) { Bone(width: 150, height: 16); Bone(width: 110, height: 12) }
                    Spacer(minLength: 0)
                }
                .background(.white).clipShape(.rect(cornerRadius: 24))
            }
        }
    }
    private var team: some View {
        VStack(alignment: .leading, spacing: 10) {
            Bone(width: 200, height: 40, radius: 12)
            Bone(width: 110)
            Spacer(minLength: 16)
            HStack(spacing: -11) { ForEach(0..<3, id: \.self) { _ in Bone(width: 40, height: 40, radius: 20).overlay(Circle().stroke(.white, lineWidth: 2.5)) } }
        }
        .padding(20).frame(maxWidth: .infinity, minHeight: 190, alignment: .leading).background(.white, in: .rect(cornerRadius: 28))
    }
    private var post: some View {
        Card(spacing: 16) {
            HStack(spacing: 12) {
                Bone(width: 44, height: 44, radius: 22)
                VStack(alignment: .leading, spacing: 8) { Bone(width: 110, height: 15); Bone(width: 70, height: 11) }
            }
            words
        }
    }
}

/// Titolo in arrivo sopra una scena.
struct HeadBones: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Bone(width: 130, height: 16, color: .white.opacity(0.35))
            Bone(width: 250, height: 52, radius: 14, color: .white.opacity(0.35))
            Bone(width: 170, height: 14, color: .white.opacity(0.35))
        }
        .gleaming()
    }
}

/// Dove arriverà il percorso in 3D.
struct RouteBones: View {
    var body: some View {
        Ellipse().stroke(.white.opacity(0.2), style: StrokeStyle(lineWidth: 6, lineCap: .round))
            .frame(width: 250, height: 104).rotationEffect(.degrees(-8))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .gleaming()
    }
}
