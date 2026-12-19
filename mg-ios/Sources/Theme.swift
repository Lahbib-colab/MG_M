import SwiftUI
import UIKit

/// Habillage commun de MG Remote : fond lumineux, cartes en verre, boutons à effet de pression.
enum Theme {
    static let accent = Color(red: 0.95, green: 0.20, blue: 0.24)
    static let blue = Color(red: 0.25, green: 0.55, blue: 1.0)
    static let green = Color(red: 0.20, green: 0.80, blue: 0.45)
    static let orange = Color(red: 1.0, green: 0.62, blue: 0.15)
    static let violet = Color(red: 0.62, green: 0.40, blue: 0.95)
    static let teal = Color(red: 0.20, green: 0.75, blue: 0.80)
    static let pink = Color(red: 1.0, green: 0.38, blue: 0.62)
    static let base = Color(red: 0.04, green: 0.05, blue: 0.09)
}

enum Haptic {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func firm() { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
    static func ok() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func warn() { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
}

/// Fond : nuit profonde avec deux halos (rouge MG en haut à droite, bleu en bas à gauche).
struct Backdrop: View {
    var body: some View {
        ZStack {
            Theme.base
            RadialGradient(colors: [Theme.accent.opacity(0.30), Color.clear], center: .topTrailing, startRadius: 10, endRadius: 440)
            RadialGradient(colors: [Theme.blue.opacity(0.26), Color.clear], center: .bottomLeading, startRadius: 10, endRadius: 520)
        }
        .ignoresSafeArea()
    }
}

struct GlassModifier: ViewModifier {
    var radius: CGFloat
    func body(content: Content) -> some View {
        content
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .strokeBorder(Color.white.opacity(0.14), lineWidth: 1)
            )
    }
}

extension View {
    /// Carte « verre dépoli » aux coins continus.
    func glass(_ radius: CGFloat = 26) -> some View { modifier(GlassModifier(radius: radius)) }
}

/// Effet de pression : le bouton se rétracte légèrement sous le doigt.
struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

/// Titre de page (grand, arrondi) avec zone d'actions à droite.
struct PageTitle<Trailing: View>: View {
    let title: String
    let trailing: Trailing
    init(_ title: String, @ViewBuilder trailing: () -> Trailing) {
        self.title = title
        self.trailing = trailing()
    }
    var body: some View {
        HStack(alignment: .center) {
            Text(title).font(.system(size: 32, weight: .bold, design: .rounded))
            Spacer()
            trailing
        }
    }
}

/// Petite pastille d'information (icône + texte).
struct Chip: View {
    let symbol: String
    let text: String
    var color: Color = .secondary
    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: symbol).font(.system(size: 11, weight: .bold))
            Text(text).font(.system(size: 12, weight: .semibold, design: .rounded)).lineLimit(1)
        }
        .foregroundColor(color)
        .padding(.horizontal, 10).padding(.vertical, 6)
        .background(color.opacity(0.14), in: Capsule())
    }
}

/// Titre de section au-dessus d'une carte.
struct SectionLabel: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 12, weight: .semibold, design: .rounded))
            .foregroundColor(.secondary)
            .padding(.horizontal, 6)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Bouton principal plein (dégradé) ou secondaire (verre).
struct BigButton: View {
    let title: String
    let symbol: String
    var tint: Color = Theme.accent
    var filled = true
    var busy = false
    let action: () -> Void
    @ViewBuilder private var bg: some View {
        if filled {
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(LinearGradient(colors: [tint, tint.opacity(0.7)], startPoint: .topLeading, endPoint: .bottomTrailing))
        } else {
            RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.white.opacity(0.10))
        }
    }
    var body: some View {
        Button {
            Haptic.firm()
            action()
        } label: {
            HStack(spacing: 8) {
                if busy { ProgressView().tint(.white) } else { Image(systemName: symbol) }
                Text(title).fontWeight(.semibold)
            }
            .font(.system(size: 17, design: .rounded))
            .frame(maxWidth: .infinity).padding(.vertical, 15)
            .foregroundColor(.white)
            .background(bg)
        }
        .buttonStyle(PressStyle())
    }
}

/// Sélecteur à pastilles (remplace le contrôle segmenté d'iOS, plus lisible sur fond sombre).
struct PillPicker: View {
    let options: [(String, String)]
    @Binding var selection: String
    var body: some View {
        HStack(spacing: 4) {
            ForEach(options, id: \.0) { o in
                Button {
                    Haptic.tap()
                    withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { selection = o.0 }
                } label: {
                    Text(o.1)
                        .font(.system(size: 14, weight: .semibold, design: .rounded))
                        .frame(maxWidth: .infinity).padding(.vertical, 9)
                        .foregroundColor(selection == o.0 ? .white : .secondary)
                        .background(selection == o.0 ? Theme.accent : Color.clear, in: Capsule())
                }
                .buttonStyle(PressStyle())
            }
        }
        .padding(4)
        .background(.ultraThinMaterial, in: Capsule())
    }
}

/// 3725000 ms -> "1:02:05", 65000 ms -> "1:05".
func formatClock(_ ms: Int) -> String {
    let s = max(0, ms / 1000)
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60)
                     : String(format: "%d:%02d", s / 60, s % 60)
}

/// En-tête commun : titre de page + pastilles d'état de la tablette (connexion, batterie, verrou, profil enfant).
struct StatusStrip: View {
    @ObservedObject var client: SyncClient
    var body: some View {
        let t = client.tablet
        let low = (t.battery ?? 100) <= 15 && t.charging != true
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                if client.link == .retrying {
                    Chip(symbol: "wifi.exclamationmark", text: "Reconnexion…", color: Theme.orange)
                }
                ForEach(["tablet1", "tablet2"], id: \.self) { role in
                    let on = client.devices.contains { $0.role == role }
                    Chip(symbol: "ipad.landscape", text: role == "tablet1" ? "Tablette 1" : "Tablette 2", color: on ? Theme.green : Color.gray)
                }
                if let b = t.battery {
                    Chip(symbol: t.charging == true ? "bolt.fill" : "battery.50", text: "\(b) %", color: low ? Theme.accent : Color.secondary)
                }
                if t.locked == true { Chip(symbol: "lock.fill", text: "Bloqué", color: Theme.accent) }
                if t.kids == true { Chip(symbol: "face.smiling.fill", text: "Mode enfant", color: Theme.orange) }
            }
            .padding(.vertical, 2)
        }
    }
}
