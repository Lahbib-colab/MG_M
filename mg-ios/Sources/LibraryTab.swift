import SwiftUI

/// Onglet « Bibliothèque » : films, musique et chaînes de la tablette. Recherche, genres, lecture en un appui, ajout de films par lien.
struct LibraryTab: View {
    @ObservedObject var client: SyncClient
    @State private var cat = "films"
    @State private var query = ""
    @State private var genre = ""
    @State private var byGenre = true
    @State private var showAdd = false
    @State private var showSend = false

    private let cats: [(String, String)] = [("films", "Films"), ("musique", "Musique"), ("tv", "Chaînes TV")]

    private var all: [LibItem] { client.library[cat] ?? [] }

    private var genres: [String] {
        guard cat == "films" else { return [] }
        let set = Set(all.map { $0.genre }.filter { !$0.isEmpty })
        return set.sorted()
    }

    private var items: [LibItem] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        var l = all
        if cat == "films" && !genre.isEmpty { l = l.filter { genre == "∅" ? $0.genre.isEmpty : $0.genre == genre } }
        if !q.isEmpty { l = l.filter { ($0.title + " " + $0.sub + " " + $0.genre).lowercased().contains(q) } }
        return l
    }

    /// Films regroupés par genre (si activé et aucun filtre de genre), sinon une seule section sans titre.
    private var sections: [(String, [LibItem])] {
        let l = items
        guard cat == "films" && byGenre && genre.isEmpty && !genres.isEmpty else { return [("", l)] }
        var out: [(String, [LibItem])] = []
        for g in genres {
            let part = l.filter { $0.genre == g }
            if !part.isEmpty { out.append((g, part)) }
        }
        let rest = l.filter { $0.genre.isEmpty }
        if !rest.isEmpty { out.append(("Sans genre", rest)) }
        return out
    }

    private var loading: Bool {
        guard let t = client.libTotal[cat] else { return true }
        return all.count < t
    }

    var body: some View {
        ZStack {
            Backdrop()
            VStack(spacing: 12) {
                PageTitle("Bibliothèque") {
                    HStack(spacing: 10) {
                        iconButton("square.and.arrow.up", "Envoyer des fichiers") { showSend = true }
                        iconButton("plus", "Ajouter par lien") { showAdd = true }
                        iconButton("arrow.clockwise", "Actualiser") { client.requestLibrary(cat) }
                    }
                }
                PillPicker(options: cats, selection: $cat)
                searchField
                if !genres.isEmpty { genreBar }
                if !client.libMessage.isEmpty {
                    Label(client.libMessage, systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote).foregroundColor(Theme.orange)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                list
            }
            .padding(.horizontal, 20).padding(.top, 12)
        }
        .sheet(isPresented: $showAdd) { AddLinksView(client: client) }
        .sheet(isPresented: $showSend) { SendFilesView(client: client) }
        .onAppear { if client.library[cat] == nil { client.requestLibrary(cat) } }
        .onChange(of: cat) { c in
            genre = ""
            if client.library[c] == nil { client.requestLibrary(c) }
        }
    }

    private func iconButton(_ symbol: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.tap()
            action()
        } label: {
            Image(systemName: symbol)
                .font(.system(size: 17, weight: .semibold)).foregroundColor(.white)
                .frame(width: 42, height: 42)
                .background(.ultraThinMaterial, in: Circle())
                .overlay(Circle().strokeBorder(Color.white.opacity(0.14), lineWidth: 1))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(label)
    }

    private var searchField: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").foregroundColor(.secondary)
            TextField("Rechercher dans la tablette", text: $query)
                .autocapitalization(.none).disableAutocorrection(true)
            if !query.isEmpty {
                Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundColor(.secondary) }
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(Capsule().strokeBorder(Color.white.opacity(0.12), lineWidth: 1))
    }

    private var genreBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                genreChip("Par genre", on: byGenre && genre.isEmpty, color: Theme.violet) {
                    byGenre.toggle()
                    genre = ""
                }
                genreChip("Tous", on: genre.isEmpty && !byGenre, color: Theme.accent) { genre = ""; byGenre = false }
                ForEach(genres, id: \.self) { g in
                    genreChip(g, on: genre == g, color: Theme.accent) { genre = (genre == g ? "" : g) }
                }
                if all.contains(where: { $0.genre.isEmpty }) {
                    genreChip("Sans genre", on: genre == "∅", color: Theme.accent) { genre = (genre == "∅" ? "" : "∅") }
                }
            }
        }
    }

    private func genreChip(_ t: String, on: Bool, color: Color, action: @escaping () -> Void) -> some View {
        Button {
            Haptic.tap()
            withAnimation(.easeInOut(duration: 0.2)) { action() }
        } label: {
            Text(t).font(.system(size: 14, weight: .semibold, design: .rounded))
                .foregroundColor(on ? .white : .secondary)
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(on ? color : Color.white.opacity(0.08), in: Capsule())
        }
        .buttonStyle(PressStyle())
    }

    // MARK: Liste
    @ViewBuilder private var list: some View {
        if items.isEmpty {
            VStack(spacing: 10) {
                Spacer()
                if loading {
                    ProgressView()
                    Text("Chargement depuis la tablette…").foregroundColor(.secondary)
                } else {
                    Image(systemName: "tray").font(.system(size: 36)).foregroundColor(.secondary)
                    Text(query.isEmpty ? "Rien dans cette catégorie sur la tablette." : "Aucun résultat.").foregroundColor(.secondary)
                }
                Spacer()
            }
            .frame(maxWidth: .infinity)
        } else {
            ScrollView(showsIndicators: false) {
                LazyVStack(spacing: 8, pinnedViews: []) {
                    ForEach(sections, id: \.0) { sec in
                        if !sec.0.isEmpty {
                            HStack {
                                Text(sec.0).font(.system(size: 18, weight: .bold, design: .rounded))
                                Text("\(sec.1.count)").font(.subheadline).foregroundColor(.secondary)
                                Spacer()
                            }
                            .padding(.top, 10).padding(.horizontal, 4)
                        }
                        ForEach(sec.1) { it in row(it) }
                    }
                    if loading { ProgressView().padding(10) }
                }
                .padding(.bottom, 20)
            }
        }
    }

    private func row(_ it: LibItem) -> some View {
        let current = it.id == client.tablet.mediaId
        return Button {
            Haptic.tap()
            client.playItem(cat: cat, item: it)
        } label: {
            HStack(spacing: 14) {
                ZStack {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(current ? Theme.accent : Color.white.opacity(0.10))
                        .frame(width: 48, height: 48)
                    Image(systemName: iconName(it, current))
                        .font(.system(size: 19, weight: .semibold))
                        .foregroundColor(current ? .white : .secondary)
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(it.title).font(.system(size: 16, weight: .semibold, design: .rounded)).foregroundColor(.primary).lineLimit(2)
                    if !subLine(it).isEmpty {
                        Text(subLine(it)).font(.caption).foregroundColor(.secondary).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                if client.libPlaying == it.id { ProgressView() }
                else { Image(systemName: "play.fill").font(.system(size: 13)).foregroundColor(.secondary) }
            }
            .padding(10)
            .glass(20)
        }
        .buttonStyle(PressStyle())
    }

    private func subLine(_ it: LibItem) -> String {
        [it.genre, it.sub].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private func iconName(_ it: LibItem, _ current: Bool) -> String {
        if current { return client.player.playing ? "waveform" : "pause.fill" }
        switch cat {
        case "musique": return "music.note"
        case "tv": return "tv"
        default: return "film"
        }
    }
}

// MARK: - Ajout de liens

/// Collez un ou plusieurs liens (page de film, site, liste M3U, flux m3u8) : la tablette les analyse, trouve le titre et la jaquette,
/// puis les ajoute à Films & Séries, prêts à être lancés depuis la bibliothèque.
struct AddLinksView: View {
    @ObservedObject var client: SyncClient
    @Environment(\.presentationMode) private var presentation
    @State private var text = ""

    private var count: Int { SyncClient.extractURLs(text).count }

    var body: some View {
        ZStack {
            Backdrop()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Text("Ajouter des films").font(.system(size: 28, weight: .bold, design: .rounded))
                        Spacer()
                        Button("Fermer") { presentation.wrappedValue.dismiss() }.foregroundColor(.secondary)
                    }
                    Text("Un lien par ligne. La tablette cherche la vidéo, le titre et la jaquette, puis l'ajoute à Films & Séries.")
                        .font(.footnote).foregroundColor(.secondary)
                    TextEditor(text: $text)
                        .frame(minHeight: 150)
                        .padding(10)
                        .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                        .autocapitalization(.none).disableAutocorrection(true)
                    HStack {
                        Button {
                            if let s = UIPasteboard.general.string { text += (text.isEmpty || text.hasSuffix("\n") ? "" : "\n") + s }
                        } label: { Label("Coller", systemImage: "doc.on.clipboard") }
                        Spacer()
                        Text(count == 0 ? "Aucun lien" : (count == 1 ? "1 lien" : "\(count) liens")).font(.footnote).foregroundColor(.secondary)
                        if !text.isEmpty { Button("Effacer") { text = ""; client.clearAddResult() }.foregroundColor(.secondary) }
                    }
                    BigButton(title: client.addBusy ? "Analyse en cours…" : "Envoyer à la tablette", symbol: "paperplane.fill", busy: client.addBusy) {
                        client.addLinks(text)
                    }
                    .disabled(count == 0 || client.addBusy)
                    .opacity(count == 0 || client.addBusy ? 0.55 : 1)
                    if client.addBusy && !client.addProgress.isEmpty {
                        Text(client.addProgress).font(.footnote).foregroundColor(.secondary)
                    }
                    if let r = client.addResult { resultView(r) }
                }
                .padding(20)
            }
        }
        .preferredColorScheme(.dark)
    }

    @ViewBuilder private func resultView(_ r: AddResult) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if !r.error.isEmpty && r.added == 0 {
                Label(r.error, systemImage: "exclamationmark.triangle.fill").foregroundColor(Theme.orange)
            } else {
                Label(r.added == 1 ? "1 film ajouté sur la tablette" : "\(r.added) films ajoutés sur la tablette", systemImage: "checkmark.circle.fill")
                    .foregroundColor(Theme.green).font(.headline)
                if r.duplicates > 0 { Text("\(r.duplicates) déjà présent\(r.duplicates > 1 ? "s" : "")").font(.footnote).foregroundColor(.secondary) }
                ForEach(Array(r.titles.enumerated()), id: \.offset) { _, t in
                    Text("• " + t).font(.callout)
                }
                if r.toCheck > 0 {
                    Text("\(r.toCheck) titre\(r.toCheck > 1 ? "s" : "") à vérifier sur la tablette (Films & Séries).").font(.footnote).foregroundColor(Theme.orange)
                }
            }
            if !r.failed.isEmpty {
                Text("Sans résultat :").font(.footnote.bold()).padding(.top, 4)
                ForEach(Array(r.failed.enumerated()), id: \.offset) { _, f in Text(f).font(.footnote).foregroundColor(.secondary) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .glass(22)
    }
}
