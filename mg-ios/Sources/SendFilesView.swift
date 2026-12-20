import SwiftUI
import UIKit
import PhotosUI
import UniformTypeIdentifiers

/// Sélecteur de photos (iOS 14+), plusieurs à la fois, sans demander d'autorisation.
struct PhotoPicker: UIViewControllerRepresentable {
    let onPick: ([(name: String, data: Data)]) -> Void

    func makeUIViewController(context: Context) -> PHPickerViewController {
        var cfg = PHPickerConfiguration()
        cfg.filter = .images
        cfg.selectionLimit = 20
        let vc = PHPickerViewController(configuration: cfg)
        vc.delegate = context.coordinator
        return vc
    }
    func updateUIViewController(_ vc: PHPickerViewController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(onPick) }

    final class Coordinator: NSObject, PHPickerViewControllerDelegate {
        let onPick: ([(name: String, data: Data)]) -> Void
        init(_ f: @escaping ([(name: String, data: Data)]) -> Void) { onPick = f }
        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            picker.dismiss(animated: true)
            guard !results.isEmpty else { return }
            let group = DispatchGroup()
            var out: [(name: String, data: Data)] = []
            let lock = NSLock()
            for r in results {
                group.enter()
                let sug = r.itemProvider.suggestedName
                r.itemProvider.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
                    if let d = data, let p = UploadCenter.photoPayload(d, suggested: sug) { lock.lock(); out.append(p); lock.unlock() }
                    group.leave()
                }
            }
            group.notify(queue: .main) { self.onPick(out) }
        }
    }
}

/// Envoi de musique, de livres ePub et de photos vers la tablette, ou de liens directs vers des fichiers audio.
struct SendFilesView: View {
    @ObservedObject var client: SyncClient
    @Environment(\.presentationMode) private var presentation
    @State private var kind = "musique"
    @State private var showFiles = false
    @State private var showPhotos = false
    @State private var links = ""
    @State private var notice = ""
    @AppStorage("mgConvertMp3") private var convert = true
    @AppStorage("mgMp3Kbps") private var kbps = 192

    private let kinds: [(String, String)] = [("musique", "Musique"), ("livres", "Livres"), ("photos", "Photos")]

    private var types: [UTType] {
        if kind == "musique" { return [.audio, .mp3, .mpeg4Audio, .wav, .aiff] }
        return [UTType(filenameExtension: "epub") ?? .data, .data]
    }

    var body: some View {
        ZStack {
            Backdrop()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Text("Envoyer à la tablette").font(.system(size: 28, weight: .bold, design: .rounded))
                        Spacer()
                        Button("Fermer") { presentation.wrappedValue.dismiss() }.foregroundColor(.secondary)
                    }
                    PillPicker(options: kinds, selection: $kind)
                    Text(help).font(.footnote).foregroundColor(.secondary)

                    if kind == "musique" { convertCard }
                    if kind == "photos" {
                        BigButton(title: "Choisir des photos", symbol: "photo.on.rectangle", busy: false) { showPhotos = true }
                    } else {
                        BigButton(title: kind == "musique" ? "Choisir des morceaux" : "Choisir des livres ePub", symbol: "folder", busy: false) { showFiles = true }
                    }
                    if !notice.isEmpty { Text(notice).font(.footnote).foregroundColor(Theme.orange) }

                    if kind == "musique" { linksSection }

                    UploadList(center: client.uploads)
                }
                .padding(20)
            }
        }
        .fileImporter(isPresented: $showFiles, allowedContentTypes: types, allowsMultipleSelection: true) { res in
            if case .success(let urls) = res { load(urls) }
        }
        .sheet(isPresented: $showPhotos) {
            PhotoPicker { photos in
                for p in photos { client.uploads.enqueue(cat: "photos", name: p.name, data: p.data) }
            }
        }
    }

    private var help: String {
        switch kind {
        case "musique": return "mp3, m4a, aac, ogg, flac ou wav, 80 Mo maximum par fichier. La tablette lit le titre, l'artiste et la pochette."
        case "livres": return "Livres au format ePub (sans protection DRM), 80 Mo maximum par fichier."
        default: return "Photos jpeg, jpg ou png (les photos HEIC de l'iPhone sont converties en jpeg)."
        }
    }

    private var convertCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Toggle(isOn: $convert) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Convertir en mp3").font(.headline)
                    Text("Les fichiers m4a, flac, wav, ogg… sont convertis par la tablette (encodeur LAME) avant d'être ajoutés. Les mp3 restent inchangés.")
                        .font(.caption).foregroundColor(.secondary)
                }
            }
            .tint(Theme.accent)
            if convert {
                Picker("Qualité", selection: $kbps) {
                    Text("128 kb/s").tag(128)
                    Text("192 kb/s").tag(192)
                    Text("256 kb/s").tag(256)
                    Text("320 kb/s").tag(320)
                }
                .pickerStyle(.segmented)
            }
        }
        .padding(16).glass(22)
    }

    @ViewBuilder private var linksSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionLabel("Ou par lien direct")
            Text("Lien vers un fichier audio (mp3, m4a…) : la tablette le télécharge et l'ajoute à Musique. Les liens SoundCloud (titre ou playlist) sont ajoutés à Musique et lus en ligne avec le lecteur SoundCloud. YouTube, Spotify… ne sont pas pris en charge.")
                .font(.footnote).foregroundColor(.secondary)
            TextEditor(text: $links)
                .frame(minHeight: 90)
                .padding(10)
                .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                .autocapitalization(.none).disableAutocorrection(true)
            BigButton(title: client.addBusy ? "Téléchargement en cours…" : "Envoyer les liens", symbol: "link", busy: client.addBusy) {
                client.addAudioLinks(links, convert: convert, kbps: kbps)
            }
            .disabled(SyncClient.extractURLs(links).isEmpty || client.addBusy)
            .opacity(SyncClient.extractURLs(links).isEmpty || client.addBusy ? 0.55 : 1)
            if client.addBusy { ProgressView().tint(Theme.accent) }
            if client.addBusy && !client.addProgress.isEmpty { Text(client.addProgress).font(.footnote).foregroundColor(.secondary) }
            if let r = client.addResult {
                VStack(alignment: .leading, spacing: 4) {
                    if !r.error.isEmpty && r.added == 0 {
                        Label(r.error, systemImage: "exclamationmark.triangle.fill").foregroundColor(Theme.orange)
                    } else {
                        Label(r.added == 1 ? "1 morceau ajouté" : "\(r.added) morceaux ajoutés", systemImage: "checkmark.circle.fill").foregroundColor(Theme.green)
                    }
                    ForEach(Array(r.failed.enumerated()), id: \.offset) { _, f in Text(f).font(.footnote).foregroundColor(.secondary) }
                }
                .frame(maxWidth: .infinity, alignment: .leading).padding(16).glass(22)
            }
        }
    }

    private func load(_ urls: [URL]) {
        notice = ""
        for u in urls {
            let ok = u.startAccessingSecurityScopedResource()
            defer { if ok { u.stopAccessingSecurityScopedResource() } }
            let size = (try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            if size > UploadCenter.maxBytes { client.uploads.reject(cat: kind, name: u.lastPathComponent, reason: "trop volumineux (80 Mo maximum)"); continue }
            guard let d = try? Data(contentsOf: u) else { client.uploads.reject(cat: kind, name: u.lastPathComponent, reason: "fichier illisible"); continue }
            client.uploads.enqueue(cat: kind, name: u.lastPathComponent, data: d, convert: convert, kbps: kbps)
        }
    }
}

/// Avancement des envois en cours et terminés.
struct UploadList: View {
    @ObservedObject var center: UploadCenter

    var body: some View {
        if !center.jobs.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    SectionLabel("Envois")
                    Spacer()
                    if !center.busy { Button("Effacer") { center.clearFinished() }.font(.footnote).foregroundColor(.secondary) }
                }
                ForEach(center.jobs) { j in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 8) {
                            Image(systemName: symbol(j)).foregroundColor(color(j))
                            Text(j.name).font(.callout).lineLimit(1)
                            Spacer(minLength: 0)
                        }
                        if case .sending(let p) = j.state {
                            ProgressView(value: p).tint(Theme.accent)
                            Text("Envoi à la tablette · \(Int(p * 100)) %").font(.footnote).foregroundColor(.secondary)
                        }
                        if case .converting(let p, let t) = j.state {
                            ProgressView(value: p).tint(Theme.green)
                            Text("\(t) · \(Int(p * 100)) %").font(.footnote).foregroundColor(.secondary)
                        }
                        if case .done(let t) = j.state { Text(t).font(.footnote).foregroundColor(.secondary) }
                        if case .failed(let e) = j.state { Text(e).font(.footnote).foregroundColor(Theme.orange) }
                        if case .waiting = j.state { Text("En attente").font(.footnote).foregroundColor(.secondary) }
                    }
                    .padding(14).frame(maxWidth: .infinity, alignment: .leading).glass(18)
                }
            }
        }
    }

    private func symbol(_ j: UploadJob) -> String {
        switch j.state {
        case .done: return "checkmark.circle.fill"
        case .failed: return "exclamationmark.triangle.fill"
        default: return j.cat == "musique" ? "music.note" : (j.cat == "livres" ? "book.fill" : "photo.fill")
        }
    }
    private func color(_ j: UploadJob) -> Color {
        switch j.state {
        case .done: return Theme.green
        case .failed: return Theme.orange
        default: return Theme.accent
        }
    }
}
