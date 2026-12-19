import SwiftUI

/// Onglet « Tablette » : état, navigation dans les menus, accès au contenu, mode enfant, connexion.
struct TabletTab: View {
    @ObservedObject var client: SyncClient
    @State private var confirmSleep = false
    @State private var showPin = false
    @State private var showLog = false

    private struct Dest: Identifiable {
        let id: String
        let title: String
        let symbol: String
        let color: Color
    }

    private let dests: [Dest] = [
        Dest(id: "home", title: "Accueil", symbol: "house.fill", color: Theme.blue),
        Dest(id: "films", title: "Films", symbol: "film.fill", color: Theme.accent),
        Dest(id: "musique", title: "Musique", symbol: "music.note", color: Theme.pink),
        Dest(id: "tv", title: "TV", symbol: "tv.fill", color: Theme.violet),
        Dest(id: "livres", title: "Livres", symbol: "book.fill", color: Theme.orange),
        Dest(id: "jeux", title: "Jeux", symbol: "gamecontroller.fill", color: Theme.green),
        Dest(id: "photos", title: "Photos", symbol: "photo.fill", color: Theme.teal),
        Dest(id: "apps", title: "Apps", symbol: "square.grid.2x2.fill", color: Color.gray),
    ]

    var body: some View {
        ZStack {
            Backdrop()
            ScrollView {
                VStack(spacing: 16) {
                    PageTitle("Tablette") { EmptyView() }
                    StatusStrip(client: client)
                    statusCard
                    SectionLabel("Aller à")
                    destGrid
                    if !client.feedback.isEmpty {
                        Label(client.feedback, systemImage: "exclamationmark.circle.fill")
                            .font(.footnote).foregroundColor(Theme.orange)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    SectionLabel("Contenu")
                    accessCard
                    SectionLabel("Mode enfant")
                    kidsCard
                    SectionLabel("Alimentation")
                    powerCard
                    SectionLabel("Connexion")
                    connectionCard
                }
                .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 24)
            }
        }
        .sheet(isPresented: $showPin) {
            PinSheet(title: "Code adulte", subtitle: "Saisissez le code à 4 chiffres de la tablette pour quitter le mode enfant.") { pin in
                client.adultMode(pin: pin)
            }
        }
        .sheet(isPresented: $showLog) { LogSheet(client: client) }
    }

    // MARK: État
    private var statusCard: some View {
        let t = client.tablet
        let low = (t.battery ?? 100) <= 15 && t.charging != true
        return HStack(spacing: 16) {
            ZStack {
                Circle().stroke(Color.white.opacity(0.12), lineWidth: 8)
                Circle()
                    .trim(from: 0, to: CGFloat(min(100, max(0, t.battery ?? 0))) / 100)
                    .stroke(low ? Theme.accent : Theme.green, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Image(systemName: t.charging == true ? "bolt.fill" : "ipad.landscape")
                    .foregroundColor(low ? Theme.accent : Color.white)
            }
            .frame(width: 70, height: 70)
            VStack(alignment: .leading, spacing: 4) {
                Text(t.battery.map { "\($0) %" } ?? "Batterie inconnue")
                    .font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundColor(low ? Theme.accent : Color.primary)
                Text(t.charging == true ? "En charge" : (low ? "Batterie faible" : "Sur batterie"))
                    .font(.subheadline).foregroundColor(.secondary)
                if !t.media.isEmpty {
                    Label(t.media, systemImage: client.player.playing ? "play.fill" : "pause.fill")
                        .font(.caption).foregroundColor(.secondary).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(16).glass()
    }

    // MARK: Navigation
    private var destGrid: some View {
        let cols = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]
        return LazyVGrid(columns: cols, spacing: 10) {
            ForEach(dests) { d in
                Button {
                    Haptic.firm()
                    client.navigate(d.id)
                } label: {
                    VStack(spacing: 8) {
                        Image(systemName: d.symbol).font(.system(size: 22, weight: .semibold)).foregroundColor(d.color)
                            .frame(width: 46, height: 46)
                            .background(d.color.opacity(0.16), in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                        Text(d.title).font(.system(size: 12, weight: .semibold, design: .rounded)).foregroundColor(.primary).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 12)
                    .glass(20)
                    .overlay(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .strokeBorder(d.color, lineWidth: client.tablet.section == d.id ? 2 : 0)
                            .allowsHitTesting(false)
                    )
                }
                .buttonStyle(PressStyle())
            }
        }
    }

    // MARK: Accès au contenu
    private var accessCard: some View {
        VStack(spacing: 12) {
            HStack {
                Label(client.tablet.locked == true ? "Contenu bloqué" : "Contenu autorisé",
                      systemImage: client.tablet.locked == true ? "lock.fill" : "lock.open.fill")
                    .font(.headline).foregroundColor(client.tablet.locked == true ? Theme.accent : Theme.green)
                Spacer()
            }
            HStack(spacing: 12) {
                BigButton(title: "Autoriser", symbol: "lock.open.fill", tint: Theme.green, filled: client.tablet.locked == true) { client.permission(true) }
                BigButton(title: "Bloquer", symbol: "lock.fill", tint: Theme.accent, filled: client.tablet.locked != true) { client.permission(false) }
            }
            Text("Bloquer met la lecture en pause et masque le contenu de la tablette.").font(.caption).foregroundColor(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(16).glass()
    }

    // MARK: Mode enfant
    private var kidsCard: some View {
        let kids = client.tablet.kids
        return VStack(spacing: 12) {
            HStack(spacing: 12) {
                Image(systemName: "face.smiling.fill").font(.system(size: 22)).foregroundColor(Theme.orange)
                    .frame(width: 44, height: 44)
                    .background(Theme.orange.opacity(0.16), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(kids == true ? "Mode enfant actif" : "Mode adulte").font(.headline)
                    Text(kids == nil ? "Mettez la tablette à jour pour piloter le profil." : "Enfants : Films, Livres et Jeux uniquement. Réglages bloqués.")
                        .font(.caption).foregroundColor(.secondary)
                }
                Spacer(minLength: 0)
            }
            if kids == true {
                BigButton(title: "Repasser en mode adulte", symbol: "person.fill.checkmark", tint: Theme.blue, busy: client.profileBusy) { showPin = true }
            } else if kids == false {
                BigButton(title: "Activer le mode enfant", symbol: "face.smiling", tint: Theme.orange, busy: client.profileBusy) { client.kidsMode() }
            }
            if !client.profileMsg.isEmpty {
                Label(client.profileMsg, systemImage: "exclamationmark.triangle.fill").font(.footnote).foregroundColor(Theme.orange)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(16).glass()
    }

    // MARK: Alimentation
    private var powerCard: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                Image(systemName: "power").font(.system(size: 22)).foregroundColor(Theme.accent)
                    .frame(width: 44, height: 44)
                    .background(Theme.accent.opacity(0.16), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Éteindre la tablette").font(.headline)
                    Text("Arrête la lecture et verrouille l'écran (veille). Pour la rallumer, appuyez sur son bouton.")
                        .font(.caption).foregroundColor(.secondary)
                }
                Spacer(minLength: 0)
            }
            BigButton(title: "Éteindre l'écran", symbol: "power", tint: Theme.accent, busy: client.profileBusy) { confirmSleep = true }
        }
        .padding(16).glass()
        .alert("Éteindre la tablette ?", isPresented: $confirmSleep) {
            Button("Annuler", role: .cancel) {}
            Button("Éteindre", role: .destructive) { Haptic.firm(); client.sleepTablet() }
        } message: { Text("La lecture sera arrêtée et l'écran verrouillé.") }
    }

    // MARK: Connexion
    private var connectionCard: some View {
        VStack(spacing: 12) {
            ForEach(["tablet1", "tablet2"], id: \.self) { role in
                let on = client.devices.contains { $0.role == role }
                HStack {
                    Circle().fill(on ? Theme.green : Color.gray).frame(width: 10, height: 10)
                    Text(role == "tablet1" ? "Tablette 1 (serveur)" : "Tablette 2")
                    Spacer()
                    Text(on ? "connectée" : "absente").font(.footnote).foregroundColor(.secondary)
                }
            }
            HStack(spacing: 12) {
                BigButton(title: "Diagnostic", symbol: "stethoscope", tint: Theme.blue, filled: false) { showLog = true }
                BigButton(title: "Déconnexion", symbol: "rectangle.portrait.and.arrow.right", tint: Theme.accent, filled: false) { client.disconnect() }
            }
        }
        .padding(16).glass()
    }
}

// MARK: - Saisie du code adulte

struct PinSheet: View {
    let title: String
    let subtitle: String
    let onDone: (String) -> Void
    @Environment(\.presentationMode) private var presentation
    @State private var pin = ""

    private let keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"]

    var body: some View {
        ZStack {
            Backdrop()
            VStack(spacing: 22) {
                Text(title).font(.system(size: 26, weight: .bold, design: .rounded)).padding(.top, 28)
                Text(subtitle).font(.footnote).foregroundColor(.secondary).multilineTextAlignment(.center).padding(.horizontal, 30)
                HStack(spacing: 16) {
                    ForEach(0..<4, id: \.self) { i in
                        Circle().fill(i < pin.count ? Color.white : Color.white.opacity(0.15)).frame(width: 16, height: 16)
                    }
                }
                .padding(.vertical, 6)
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 14) {
                    ForEach(keys, id: \.self) { k in
                        if k.isEmpty { Color.clear.frame(height: 64) }
                        else { keyButton(k) }
                    }
                }
                .padding(.horizontal, 36)
                Button("Annuler") { presentation.wrappedValue.dismiss() }.foregroundColor(.secondary).padding(.top, 4)
                Spacer()
            }
        }
        .preferredColorScheme(.dark)
    }

    private func keyButton(_ k: String) -> some View {
        Button {
            Haptic.tap()
            if k == "⌫" { if !pin.isEmpty { pin.removeLast() } }
            else if pin.count < 4 {
                pin += k
                if pin.count == 4 {
                    let code = pin
                    onDone(code)
                    presentation.wrappedValue.dismiss()
                }
            }
        } label: {
            Text(k).font(.system(size: 26, weight: .semibold, design: .rounded)).foregroundColor(.white)
                .frame(maxWidth: .infinity).frame(height: 64)
                .background(.ultraThinMaterial, in: Circle())
        }
        .buttonStyle(PressStyle())
    }
}

// MARK: - Diagnostic

struct LogSheet: View {
    @ObservedObject var client: SyncClient
    @Environment(\.presentationMode) private var presentation

    var body: some View {
        ZStack {
            Backdrop()
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Diagnostic").font(.system(size: 28, weight: .bold, design: .rounded))
                    Spacer()
                    Button("Fermer") { presentation.wrappedValue.dismiss() }.foregroundColor(.secondary)
                }
                Text("Journal des échanges avec la tablette (utile si une commande ne passe pas).").font(.footnote).foregroundColor(.secondary)
                ScrollView {
                    VStack(alignment: .leading, spacing: 6) {
                        if client.journal.isEmpty { Text("Rien à signaler.").foregroundColor(.secondary) }
                        ForEach(Array(client.journal.reversed().enumerated()), id: \.offset) { _, l in
                            Text(l).font(.system(size: 12, design: .monospaced)).foregroundColor(.primary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .padding(14)
                }
                .glass(20)
            }
            .padding(20)
        }
        .preferredColorScheme(.dark)
    }
}
