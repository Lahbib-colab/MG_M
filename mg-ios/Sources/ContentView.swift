import SwiftUI
import UIKit

private let bg = Color(red: 0.05, green: 0.06, blue: 0.08)
private let card = Color(white: 1, opacity: 0.07)
private let accent = Color(red: 0.86, green: 0.12, blue: 0.16)

private func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }

private func clock(_ ms: Int) -> String {
    let s = max(0, ms / 1000)
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60)
                     : String(format: "%d:%02d", s / 60, s % 60)
}

struct ContentView: View {
    @StateObject private var client = SyncClient()
    @AppStorage("host") private var host = ""
    @AppStorage("code") private var code = ""
    @AppStorage("name") private var name = "iPhone"
    @Environment(\.scenePhase) private var phase

    var body: some View {
        ZStack {
            bg.ignoresSafeArea()
            if client.link == .connected || (client.link == .retrying && client.hasSession) {
                ControlView(client: client)
            } else {
                ConnectView(client: client, host: $host, code: $code, name: $name)
            }
        }
        .preferredColorScheme(.dark)
        .onAppear {
            if !host.isEmpty && !code.isEmpty && client.link == .idle {
                client.connect(host: host, code: code, name: name)
            }
        }
        .onChange(of: phase) { p in
            if p == .active { client.resumeIfNeeded() }
        }
    }
}

// MARK: - Écran de connexion

struct ConnectView: View {
    @ObservedObject var client: SyncClient
    @Binding var host: String
    @Binding var code: String
    @Binding var name: String

    private var busy: Bool { client.link == .connecting }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("MG Remote").font(.largeTitle.bold())
                Text("Contrôle de la tablette arrière")
                    .foregroundColor(.secondary)

                VStack(alignment: .leading, spacing: 14) {
                    field("Adresse de la tablette", "192.168.43.1", text: $host, keyboard: .numbersAndPunctuation)
                    field("Code à 6 chiffres", "123456", text: $code, keyboard: .numberPad)
                    field("Nom de cet iPhone", "iPhone", text: $name, keyboard: .default)
                }
                .padding(16).background(card).cornerRadius(16)

                if case .failed(let why) = client.link {
                    Label(why, systemImage: "exclamationmark.triangle.fill")
                        .foregroundColor(.orange).font(.callout)
                }

                Button {
                    tap()
                    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                    client.connect(host: host, code: code, name: name)
                } label: {
                    HStack {
                        if busy { ProgressView().tint(.white) }
                        Text(busy ? "Connexion…" : "Se connecter").bold()
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 14)
                    .background(accent).foregroundColor(.white).cornerRadius(14)
                }
                .disabled(busy || host.isEmpty || code.count != 6)
                .opacity(busy || host.isEmpty || code.count != 6 ? 0.5 : 1)

                Text("L'adresse et le code s'affichent dans l'application MG de la tablette 1 (Synchronisation). Utilisez le Wi-Fi de la voiture ou le point d'accès de la tablette.")
                    .font(.footnote).foregroundColor(.secondary)
            }
            .padding(20)
        }
    }

    private func field(_ title: String, _ placeholder: String, text: Binding<String>, keyboard: UIKeyboardType) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.caption).foregroundColor(.secondary)
            TextField(placeholder, text: text)
                .keyboardType(keyboard)
                .autocapitalization(.none)
                .disableAutocorrection(true)
                .padding(12).background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
        }
    }
}

// MARK: - Écran de contrôle

/// Annonces prêtes à l'emploi (texte prononcé par la tablette).
private struct Preset: Identifiable {
    let id: String
    let title: String
    let symbol: String
    let text: String
}

private let presets: [Preset] = [
    Preset(id: "food", title: "Interdit de manger", symbol: "nosign", text: "Merci de ne pas manger à bord du véhicule."),
    Preset(id: "drink", title: "Pas de boissons", symbol: "nosign", text: "Merci de ne pas boire à bord, pour ne pas salir le véhicule."),
    Preset(id: "smoke", title: "Interdit de fumer", symbol: "flame.fill", text: "Il est interdit de fumer ou de vapoter à bord."),
    Preset(id: "feet", title: "Pieds sur les sièges", symbol: "exclamationmark.bubble.fill", text: "Merci de ne pas mettre les pieds sur les sièges."),
    Preset(id: "doors", title: "Portes et vitres", symbol: "exclamationmark.bubble.fill", text: "Merci de ne pas toucher aux portes ni aux vitres pendant le trajet."),
    Preset(id: "noise", title: "Moins de bruit", symbol: "speaker.slash.fill", text: "Merci de parler moins fort, le conducteur doit rester concentré."),
    Preset(id: "stop", title: "Arrêt bientôt", symbol: "pause.circle.fill", text: "Nous allons bientôt nous arrêter. Préparez vos affaires."),
    Preset(id: "arrive", title: "Bientôt arrivés", symbol: "flag.checkered", text: "Nous arrivons bientôt à destination. Pensez à ranger la tablette et à ne rien oublier."),
]

struct ControlView: View {
    @ObservedObject var client: SyncClient
    @AppStorage("customPresets") private var customRaw = ""
    @State private var dragging = false
    @State private var dragValue = 0.0
    @State private var volDragging = false
    @State private var volValue = 0.0
    @State private var lastVolSend = Date.distantPast
    @State private var mutedFrom: Int? = nil
    @State private var message = ""
    @State private var sent = ""
    @State private var showLibrary = false
    @State private var showAddLinks = false

    private var customs: [String] { customRaw.split(separator: "\n").map(String.init) }

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                header
                if client.link == .retrying {
                    Label("Connexion perdue, reconnexion…", systemImage: "wifi.exclamationmark")
                        .foregroundColor(.orange).font(.callout)
                }
                tabletCard
                menuCard
                player
                volumeCard
                announces
                access
                if !client.feedback.isEmpty {
                    Label(client.feedback, systemImage: "exclamationmark.circle.fill")
                        .foregroundColor(.orange).font(.callout)
                }
                Button("Se déconnecter") { tap(); client.disconnect() }
                    .foregroundColor(.secondary).padding(.top, 8)
            }
            .padding(20)
        }
        .sheet(isPresented: $showLibrary) { LibraryView(client: client) }
        .sheet(isPresented: $showAddLinks) { AddLinksView(client: client) }
    }

    // MARK: En-tête : tablettes joignables
    private var header: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("MG Remote").font(.title2.bold())
            HStack(spacing: 8) {
                ForEach(["tablet1", "tablet2"], id: \.self) { role in
                    let on = client.devices.contains { $0.role == role }
                    HStack(spacing: 6) {
                        Circle().fill(on ? Color.green : Color.gray).frame(width: 9, height: 9)
                        Text(role == "tablet1" ? "Tablette 1" : "Tablette 2").font(.footnote)
                    }
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(card).cornerRadius(10)
                }
                Spacer()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: État de la tablette : batterie, contenu, morceau en cours
    private var tabletCard: some View {
        let t = client.tablet
        let low = (t.battery ?? 100) <= 15 && t.charging != true
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("La tablette").font(.headline)
                Spacer()
                if let l = t.locked {
                    Label(l ? "Contenu bloqué" : "Contenu autorisé", systemImage: l ? "lock.fill" : "lock.open.fill")
                        .font(.footnote).foregroundColor(l ? .red : .green)
                }
            }
            HStack(spacing: 10) {
                Image(systemName: batterySymbol(t.battery)).foregroundColor(low ? .red : .primary)
                if let b = t.battery {
                    Text("\(b) %").font(.title3.monospacedDigit().bold()).foregroundColor(low ? .red : .primary)
                    if t.charging == true { Label("en charge", systemImage: "bolt.fill").font(.footnote).foregroundColor(.green) }
                    else if low { Text("batterie faible").font(.footnote).foregroundColor(.red) }
                } else {
                    Text("Batterie inconnue").foregroundColor(.secondary)
                }
                Spacer()
            }
            if !t.media.isEmpty {
                Label(t.media, systemImage: client.player.playing ? "play.fill" : "pause.fill")
                    .font(.footnote).foregroundColor(.secondary).lineLimit(2)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).background(card).cornerRadius(16)
    }

    private func batterySymbol(_ level: Int?) -> String {
        guard let l = level else { return "battery.0" }
        return l > 75 ? "battery.100" : l > 25 ? "battery.50" : l > 10 ? "battery.25" : "battery.0"
    }

    // MARK: Menu de la tablette
    private var menuCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Menu de la tablette").font(.headline)
            Button { tap(); showLibrary = true } label: {
                Label("Films, musique et chaînes : choisir et lancer", systemImage: "list.and.film")
                    .frame(maxWidth: .infinity).padding(.vertical, 14)
                    .background(accent).foregroundColor(.white).cornerRadius(12).font(.callout.bold())
            }
            Button { tap(); showAddLinks = true } label: {
                Label("Ajouter des films par lien", systemImage: "link.badge.plus")
                    .frame(maxWidth: .infinity).padding(.vertical, 14)
                    .background(Color(white: 1, opacity: 0.12)).foregroundColor(.white).cornerRadius(12).font(.callout.bold())
            }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                navButton("Accueil", "house.fill", "home")
                navButton("Films", "film.fill", "films")
                navButton("Musique", "music.note", "musique")
                navButton("Chaînes TV", "tv.fill", "tv")
                navButton("Jeux", "gamecontroller.fill", "jeux")
                navButton("Photos", "photo.fill", "photos")
            }
            Button { tap(); client.stopPlayback() } label: {
                Label("Arrêter la lecture", systemImage: "stop.fill").frame(maxWidth: .infinity).padding(.vertical, 12)
                    .background(Color(white: 1, opacity: 0.1)).foregroundColor(.white).cornerRadius(10)
            }
        }
        .padding(16).background(card).cornerRadius(16)
    }

    private func navButton(_ title: String, _ symbol: String, _ to: String) -> some View {
        Button { tap(); client.navigate(to) } label: {
            VStack(spacing: 6) {
                Image(systemName: symbol).font(.title3)
                Text(title).font(.caption2.weight(.medium)).lineLimit(1)
            }
            .foregroundColor(.white).frame(maxWidth: .infinity, minHeight: 58)
            .background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
        }
    }

    // MARK: Lecture
    private var player: some View {
        let dur = Double(client.player.durationMs ?? 0)
        let pos = dragging ? dragValue : Double(client.player.positionMs)
        return VStack(spacing: 14) {
            HStack(spacing: 22) {
                round("backward.end.fill", 44) { client.previous() }
                round("gobackward.10", 52) { client.skip(seconds: -10) }
                round(client.player.playing ? "pause.fill" : "play.fill", 78, filled: true) { client.togglePlay() }
                round("goforward.10", 52) { client.skip(seconds: 10) }
                round("forward.end.fill", 44) { client.next() }
            }
            VStack(spacing: 4) {
                Slider(
                    value: Binding(get: { pos }, set: { dragValue = $0 }),
                    in: 0...max(dur, 1),
                    onEditingChanged: { editing in
                        if editing { dragging = true; dragValue = Double(client.player.positionMs) }
                        else { client.seek(ms: Int(dragValue)); dragging = false }
                    }
                )
                .accentColor(accent)
                .disabled(dur <= 0)
                HStack {
                    Text(clock(Int(pos))); Spacer()
                    Text(dur > 0 ? clock(Int(dur)) : "--:--")
                }
                .font(.caption.monospacedDigit()).foregroundColor(.secondary)
            }
            if !client.player.known {
                Text("En attente de l'état du lecteur de la tablette.").font(.caption).foregroundColor(.secondary)
            }
        }
        .padding(16).frame(maxWidth: .infinity).background(card).cornerRadius(16)
    }

    // MARK: Volume (volume système de la tablette)
    private var volumeCard: some View {
        let cur = client.tablet.volume ?? 0
        let shown = volDragging ? volValue : Double(cur)
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Volume").font(.headline)
                Spacer()
                Text(client.tablet.volume == nil ? "--" : "\(Int(shown)) %").font(.callout.monospacedDigit()).foregroundColor(.secondary)
            }
            HStack(spacing: 12) {
                Button { tap(); toggleMute() } label: {
                    Image(systemName: (client.tablet.volume ?? 1) == 0 ? "speaker.slash.fill" : "speaker.fill")
                        .frame(width: 40, height: 40).background(Color(white: 1, opacity: 0.1)).clipShape(Circle())
                }
                Slider(
                    value: Binding(get: { shown }, set: { v in
                        volValue = v
                        if Date().timeIntervalSince(lastVolSend) > 0.15 { lastVolSend = Date(); client.setVolume(Int(v)) }
                    }),
                    in: 0...100,
                    onEditingChanged: { editing in
                        if editing { volDragging = true; volValue = Double(cur) }
                        else { client.setVolume(Int(volValue)); volDragging = false; mutedFrom = nil }
                    }
                )
                .accentColor(accent)
                Image(systemName: "speaker.wave.3.fill").foregroundColor(.secondary)
            }
            HStack(spacing: 10) {
                stepButton("−10") { client.setVolume(cur - 10) }
                stepButton("+10") { client.setVolume(cur + 10) }
                Spacer()
            }
        }
        .padding(16).background(card).cornerRadius(16)
    }

    private func stepButton(_ t: String, action: @escaping () -> Void) -> some View {
        Button { tap(); action() } label: {
            Text(t).font(.callout.bold()).frame(width: 64, height: 36)
                .background(Color(white: 1, opacity: 0.1)).cornerRadius(10)
        }
    }

    private func toggleMute() {
        let cur = client.tablet.volume ?? 0
        if cur > 0 { mutedFrom = cur; client.setVolume(0) }
        else { client.setVolume(mutedFrom ?? 40); mutedFrom = nil }
    }

    // MARK: Annonces et sécurité
    private var announces: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Annonces").font(.headline)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                presetButton("Ceinture de sécurité", "exclamationmark.triangle.fill", .orange) { client.seatbelt(); flash("Ceinture") }
                ForEach(presets) { p in
                    presetButton(p.title, p.symbol, .white) { client.announce(p.text); flash(p.title) }
                }
                ForEach(customs, id: \.self) { t in
                    presetButton(t, "star.fill", .yellow) { client.announce(t); flash(t) }
                        .contextMenu {
                            Button(role: .destructive) { removeCustom(t) } label: { Label("Supprimer ce raccourci", systemImage: "trash") }
                        }
                }
            }
            HStack {
                TextField("Message personnalisé", text: $message)
                    .padding(12).background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
                Button {
                    tap(); client.announce(message); flash(message); message = ""
                } label: { Image(systemName: "megaphone.fill").padding(12).background(accent).foregroundColor(.white).cornerRadius(10) }
                .disabled(message.trimmingCharacters(in: .whitespaces).isEmpty)
            }
            HStack(spacing: 10) {
                Button {
                    tap(); addCustom(message)
                } label: { Label("Enregistrer comme raccourci", systemImage: "star") .font(.footnote) }
                .disabled(message.trimmingCharacters(in: .whitespaces).isEmpty || customs.count >= 8)
                Spacer()
                Button { tap(); client.chime(); flash("Carillon") } label: { Label("Carillon", systemImage: "bell.fill").font(.footnote) }
            }
            if !sent.isEmpty {
                Label("Envoyé : \(sent)", systemImage: "checkmark.circle.fill").font(.footnote).foregroundColor(.green).lineLimit(1)
            }
        }
        .padding(16).background(card).cornerRadius(16)
    }

    private func presetButton(_ title: String, _ symbol: String, _ color: Color, action: @escaping () -> Void) -> some View {
        Button { tap(); action() } label: {
            HStack(spacing: 8) {
                Image(systemName: symbol).foregroundColor(color)
                Text(title).font(.footnote.weight(.medium)).multilineTextAlignment(.leading).lineLimit(2).foregroundColor(.white)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12).padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: 48)
            .background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
        }
    }

    private func flash(_ s: String) {
        sent = s
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if sent == s { sent = "" } }
    }
    private func addCustom(_ t: String) {
        let v = t.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\n", with: " ")
        guard !v.isEmpty, !customs.contains(v), customs.count < 8 else { return }
        customRaw = (customs + [v]).joined(separator: "\n")
    }
    private func removeCustom(_ t: String) { customRaw = customs.filter { $0 != t }.joined(separator: "\n") }

    // MARK: Accès au contenu
    private var access: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Contenu de la tablette").font(.headline)
            HStack(spacing: 12) {
                Button { tap(); client.permission(true) } label: {
                    Label("Autoriser", systemImage: "lock.open.fill").frame(maxWidth: .infinity).padding(.vertical, 12)
                        .background(Color.green.opacity(0.25)).foregroundColor(.green).cornerRadius(10)
                }
                Button { tap(); client.permission(false) } label: {
                    Label("Bloquer", systemImage: "lock.fill").frame(maxWidth: .infinity).padding(.vertical, 12)
                        .background(Color.red.opacity(0.25)).foregroundColor(.red).cornerRadius(10)
                }
            }
            Text("Bloquer met la lecture en pause et masque le contenu de la tablette.").font(.caption).foregroundColor(.secondary)
        }
        .padding(16).background(card).cornerRadius(16)
    }

    private func round(_ symbol: String, _ size: CGFloat, filled: Bool = false, action: @escaping () -> Void) -> some View {
        Button { tap(); action() } label: {
            Image(systemName: symbol)
                .font(.system(size: size * 0.42, weight: .semibold))
                .frame(width: size, height: size)
                .background(filled ? accent : Color(white: 1, opacity: 0.1))
                .foregroundColor(.white)
                .clipShape(Circle())
        }
    }
}


// MARK: - Bibliothèque de la tablette : liste, recherche, lecture

struct LibraryView: View {
    @ObservedObject var client: SyncClient
    @Environment(\.dismiss) private var dismiss
    @State private var cat = "films"
    @State private var query = ""

    private let cats = [("films", "Films"), ("musique", "Musique"), ("tv", "Chaînes TV")]

    private var items: [LibItem] {
        let all = client.library[cat] ?? []
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? all : all.filter { ($0.title + " " + $0.sub).lowercased().contains(q) }
    }
    private var loading: Bool {
        guard let t = client.libTotal[cat] else { return true }
        return (client.library[cat]?.count ?? 0) < t
    }

    var body: some View {
        NavigationView {
            VStack(spacing: 0) {
                Picker("Catégorie", selection: $cat) {
                    ForEach(cats, id: \.0) { Text($0.1).tag($0.0) }
                }
                .pickerStyle(.segmented).padding(.horizontal, 16).padding(.vertical, 10)

                if !client.libMessage.isEmpty {
                    Label(client.libMessage, systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote).foregroundColor(.orange).padding(.horizontal, 16).padding(.bottom, 6)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                if items.isEmpty {
                    Spacer()
                    if loading { ProgressView("Chargement depuis la tablette…") }
                    else { Text(query.isEmpty ? "Rien dans cette catégorie sur la tablette." : "Aucun résultat.").foregroundColor(.secondary) }
                    Spacer()
                } else {
                    List(items) { it in
                        Button { UIImpactFeedbackGenerator(style: .light).impactOccurred(); client.playItem(cat: cat, item: it) } label: {
                            HStack(spacing: 12) {
                                Image(systemName: icon(for: it))
                                    .foregroundColor(it.id == client.tablet.mediaId ? accent : .secondary).frame(width: 24)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(it.title).foregroundColor(.primary).lineLimit(2)
                                    if !it.sub.isEmpty { Text(it.sub).font(.caption).foregroundColor(.secondary).lineLimit(1) }
                                }
                                Spacer()
                                if client.libPlaying == it.id { ProgressView() }
                            }
                        }
                    }
                    .listStyle(.plain)
                    if loading { ProgressView().padding(8) }
                }
            }
            .navigationTitle("Bibliothèque")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) { Button("Fermer") { dismiss() } }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { client.requestLibrary(cat) } label: { Image(systemName: "arrow.clockwise") }
                }
            }
            .searchable(text: $query, prompt: "Rechercher")
        }
        .preferredColorScheme(.dark)
        .onAppear { if client.library[cat] == nil { client.requestLibrary(cat) } }
        .onChange(of: cat) { c in if client.library[c] == nil { client.requestLibrary(c) } }
    }

    private func icon(for it: LibItem) -> String {
        if it.id == client.tablet.mediaId { return client.player.playing ? "play.circle.fill" : "pause.circle.fill" }
        switch cat {
        case "musique": return "music.note"
        case "tv": return "tv"
        default: return "film"
        }
    }
}

// MARK: Ajout de liens
/// Collez un ou plusieurs liens (page de film, site, liste M3U, flux m3u8) : la tablette les analyse, trouve le titre et la jaquette,
/// puis les ajoute à Films & Séries, prêts à être lancés depuis la liste de la remote.
struct AddLinksView: View {
    @ObservedObject var client: SyncClient
    @Environment(\.presentationMode) private var presentation
    @State private var text = ""

    private var count: Int { SyncClient.extractURLs(text).count }

    var body: some View {
        NavigationView {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text("Un lien par ligne. La tablette cherche la vidéo, le titre et la jaquette, puis l'ajoute à Films & Séries.")
                        .font(.footnote).foregroundColor(.secondary)
                    TextEditor(text: $text)
                        .frame(minHeight: 150)
                        .padding(8)
                        .background(Color(white: 1, opacity: 0.08)).cornerRadius(10)
                        .autocapitalization(.none).disableAutocorrection(true)
                    HStack {
                        Button {
                            if let s = UIPasteboard.general.string { text += (text.isEmpty || text.hasSuffix("\n") ? "" : "\n") + s }
                        } label: { Label("Coller", systemImage: "doc.on.clipboard") }
                        Spacer()
                        Text(count == 0 ? "Aucun lien" : (count == 1 ? "1 lien" : "\(count) liens")).font(.footnote).foregroundColor(.secondary)
                        if !text.isEmpty { Button("Effacer") { text = ""; client.clearAddResult() }.foregroundColor(.secondary) }
                    }
                    Button {
                        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                        client.addLinks(text)
                    } label: {
                        HStack {
                            if client.addBusy { ProgressView().progressViewStyle(CircularProgressViewStyle(tint: .white)) }
                            Text(client.addBusy ? "Analyse en cours…" : "Envoyer à la tablette").bold()
                        }
                        .frame(maxWidth: .infinity).padding(.vertical, 14)
                        .background(count == 0 || client.addBusy ? Color.gray.opacity(0.4) : Color.accentColor)
                        .foregroundColor(.white).cornerRadius(12)
                    }
                    .disabled(count == 0 || client.addBusy)
                    if client.addBusy && !client.addProgress.isEmpty {
                        Text(client.addProgress).font(.footnote).foregroundColor(.secondary)
                    }
                    if let r = client.addResult { resultView(r) }
                }
                .padding(20)
            }
            .navigationBarTitle("Ajouter des films", displayMode: .inline)
            .navigationBarItems(trailing: Button("Fermer") { presentation.wrappedValue.dismiss() })
        }
    }

    @ViewBuilder private func resultView(_ r: AddResult) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if !r.error.isEmpty && r.added == 0 {
                Label(r.error, systemImage: "exclamationmark.triangle.fill").foregroundColor(.orange)
            } else {
                Label(r.added == 1 ? "1 film ajouté sur la tablette" : "\(r.added) films ajoutés sur la tablette", systemImage: "checkmark.circle.fill")
                    .foregroundColor(.green).font(.headline)
                if r.duplicates > 0 { Text("\(r.duplicates) déjà présent\(r.duplicates > 1 ? "s" : "")").font(.footnote).foregroundColor(.secondary) }
                ForEach(Array(r.titles.enumerated()), id: \.offset) { _, t in
                    Text("• " + t).font(.callout)
                }
                if r.toCheck > 0 {
                    Text("\(r.toCheck) titre\(r.toCheck > 1 ? "s" : "") à vérifier sur la tablette (Films & Séries).").font(.footnote).foregroundColor(.orange)
                }
            }
            if !r.failed.isEmpty {
                Text("Sans résultat :").font(.footnote.bold()).padding(.top, 4)
                ForEach(Array(r.failed.enumerated()), id: \.offset) { _, f in Text(f).font(.footnote).foregroundColor(.secondary) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color(white: 1, opacity: 0.08)).cornerRadius(12)
    }
}
