import SwiftUI

/// Annonce prête à l'emploi (texte prononcé par la tablette).
struct Preset: Identifiable {
    let id: String
    let title: String
    let symbol: String
    let color: Color
    let text: String
}

let presets: [Preset] = [
    Preset(id: "food", title: "Interdit de manger", symbol: "nosign", color: Theme.orange, text: "Merci de ne pas manger à bord du véhicule."),
    Preset(id: "drink", title: "Pas de boissons", symbol: "cup.and.saucer.fill", color: Theme.teal, text: "Merci de ne pas boire à bord, pour ne pas salir le véhicule."),
    Preset(id: "smoke", title: "Interdit de fumer", symbol: "flame.fill", color: Theme.accent, text: "Il est interdit de fumer ou de vapoter à bord."),
    Preset(id: "feet", title: "Pieds sur les sièges", symbol: "figure.stand", color: Theme.violet, text: "Merci de ne pas mettre les pieds sur les sièges."),
    Preset(id: "doors", title: "Portes et vitres", symbol: "car.side.fill", color: Theme.blue, text: "Merci de ne pas toucher aux portes ni aux vitres pendant le trajet."),
    Preset(id: "noise", title: "Moins de bruit", symbol: "speaker.slash.fill", color: Theme.pink, text: "Merci de parler moins fort, le conducteur doit rester concentré."),
    Preset(id: "stop", title: "Arrêt bientôt", symbol: "pause.circle.fill", color: Theme.orange, text: "Nous allons bientôt nous arrêter. Préparez vos affaires."),
    Preset(id: "arrive", title: "Bientôt arrivés", symbol: "flag.checkered", color: Theme.green, text: "Nous arrivons bientôt à destination. Pensez à ranger la tablette et à ne rien oublier."),
]

/// Onglet « Annonces » : annonces vocales sur la tablette, ceinture, carillon, message libre et raccourcis personnels.
struct AnnouncesTab: View {
    @ObservedObject var client: SyncClient
    @AppStorage("customPresets") private var customRaw = ""
    @State private var message = ""
    @State private var sent = ""

    private var customs: [String] { customRaw.split(separator: "\n").map(String.init) }
    private var cleaned: String { message.trimmingCharacters(in: .whitespacesAndNewlines) }
    private let cols = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

    var body: some View {
        ZStack {
            Backdrop()
            ScrollView {
                VStack(spacing: 16) {
                    PageTitle("Annonces") { EmptyView() }
                    StatusStrip(client: client)
                    seatbeltButton
                    LazyVGrid(columns: cols, spacing: 12) {
                        ForEach(presets) { p in
                            tile(p.title, p.symbol, p.color) { client.announce(p.text); flash(p.title) }
                        }
                        ForEach(customs, id: \.self) { t in
                            tile(t, "star.fill", Theme.orange) { client.announce(t); flash(t) }
                                .contextMenu {
                                    Button(role: .destructive) { removeCustom(t) } label: { Label("Supprimer ce raccourci", systemImage: "trash") }
                                }
                        }
                    }
                    composer
                    if !sent.isEmpty {
                        Label("Envoyé : \(sent)", systemImage: "checkmark.circle.fill")
                            .font(.footnote.weight(.semibold)).foregroundColor(Theme.green).lineLimit(1)
                            .transition(.opacity)
                    }
                    if !client.feedback.isEmpty {
                        Label(client.feedback, systemImage: "exclamationmark.circle.fill")
                            .font(.callout).foregroundColor(Theme.orange)
                    }
                }
                .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 24)
            }
        }
    }

    private var seatbeltButton: some View {
        Button {
            Haptic.warn()
            client.seatbelt()
            flash("Ceinture")
        } label: {
            HStack(spacing: 14) {
                Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 26))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Ceinture de sécurité").font(.system(size: 19, weight: .bold, design: .rounded))
                    Text("Annonce vocale immédiate").font(.caption).opacity(0.85)
                }
                Spacer()
                Image(systemName: "speaker.wave.2.fill")
            }
            .foregroundColor(.white).padding(18)
            .background(
                RoundedRectangle(cornerRadius: 26, style: .continuous)
                    .fill(LinearGradient(colors: [Theme.orange, Theme.accent], startPoint: .topLeading, endPoint: .bottomTrailing))
            )
            .shadow(color: Theme.orange.opacity(0.35), radius: 16, y: 8)
        }
        .buttonStyle(PressStyle())
    }

    private func tile(_ title: String, _ symbol: String, _ color: Color, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.tap()
            action()
        } label: {
            VStack(alignment: .leading, spacing: 10) {
                Image(systemName: symbol).font(.system(size: 20, weight: .semibold)).foregroundColor(color)
                    .frame(width: 40, height: 40)
                    .background(color.opacity(0.16), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                Text(title).font(.system(size: 15, weight: .semibold, design: .rounded)).foregroundColor(.primary)
                    .multilineTextAlignment(.leading).lineLimit(2)
                    .frame(maxWidth: .infinity, minHeight: 38, alignment: .topLeading)
            }
            .padding(14).glass(22)
        }
        .buttonStyle(PressStyle())
    }

    private var composer: some View {
        VStack(spacing: 12) {
            HStack {
                Label("Message libre", systemImage: "text.bubble.fill").font(.headline)
                Spacer()
                Button {
                    Haptic.tap()
                    client.chime()
                    flash("Carillon")
                } label: { Chip(symbol: "bell.fill", text: "Carillon", color: Theme.blue) }
                .buttonStyle(PressStyle())
            }
            TextField("Écrivez ce que la tablette doit dire", text: $message)
                .padding(14)
                .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            HStack(spacing: 10) {
                Button {
                    Haptic.tap()
                    addCustom(cleaned)
                } label: {
                    Label("Raccourci", systemImage: "star")
                        .font(.system(size: 15, weight: .semibold, design: .rounded)).foregroundColor(.white)
                        .frame(maxWidth: .infinity).padding(.vertical, 13)
                        .background(Color.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(PressStyle())
                .disabled(cleaned.isEmpty || customs.count >= 8)
                .opacity(cleaned.isEmpty || customs.count >= 8 ? 0.5 : 1)
                BigButton(title: "Annoncer", symbol: "megaphone.fill") {
                    client.announce(cleaned)
                    flash(cleaned)
                    message = ""
                }
                .disabled(cleaned.isEmpty)
                .opacity(cleaned.isEmpty ? 0.5 : 1)
            }
            if !customs.isEmpty {
                Text("Maintenez un raccourci pour le supprimer.").font(.caption).foregroundColor(.secondary)
            }
        }
        .padding(16).glass()
    }

    private func flash(_ s: String) {
        withAnimation { sent = s }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if sent == s { withAnimation { sent = "" } } }
    }

    private func addCustom(_ t: String) {
        let v = t.replacingOccurrences(of: "\n", with: " ")
        guard !v.isEmpty, !customs.contains(v), customs.count < 8 else { return }
        customRaw = (customs + [v]).joined(separator: "\n")
    }

    private func removeCustom(_ t: String) { customRaw = customs.filter { $0 != t }.joined(separator: "\n") }
}
