import Foundation
import UIKit

/// Un fichier en cours d'envoi vers la tablette (musique, livre ePub ou photo).
struct UploadJob: Identifiable {
    enum State { case waiting, sending(Double), converting(Double, String), done(String), failed(String) }
    let id: String
    let name: String
    let cat: String
    var state: State = .waiting
}

/// File d'envoi des fichiers vers la tablette, par morceaux de 192 Ko (le serveur de la tablette relaie des messages texte).
/// Un fichier à la fois ; chaque morceau est confirmé par la tablette avant le suivant.
@MainActor
final class UploadCenter: ObservableObject {
    @Published private(set) var jobs: [UploadJob] = []
    private var queue: [(id: String, data: Data, convert: Bool, kbps: Int)] = []
    private var replies: [String: [String: Any]] = [:]
    private var running = false
    private var counter = 0
    private unowned let client: SyncClient
    nonisolated static let maxBytes = 80 * 1024 * 1024
    private let chunk = 192 * 1024

    init(client: SyncClient) { self.client = client }

    var busy: Bool { jobs.contains { if case .waiting = $0.state { return true }; if case .sending = $0.state { return true }; if case .converting = $0.state { return true }; return false } }

    func clearFinished() {
        jobs.removeAll { if case .done = $0.state { return true }; if case .failed = $0.state { return true }; return false }
    }

    /// Ajoute un fichier à la file ; refuse tout de suite ce que la tablette n'acceptera pas.
    func enqueue(cat: String, name: String, data: Data, convert: Bool = false, kbps: Int = 192) {
        counter += 1
        let id = "u\(Int(Date().timeIntervalSince1970))\(counter)"
        var job = UploadJob(id: id, name: name, cat: cat)
        if data.isEmpty { job.state = .failed("fichier vide") }
        else if data.count > UploadCenter.maxBytes { job.state = .failed("trop volumineux (80 Mo maximum)") }
        jobs.append(job)
        if case .failed = job.state { return }
        queue.append((id, data, convert && cat == "musique", kbps))
        if !running { Task { await run() } }
    }

    /// Fichier refusé d'emblée (illisible, trop volumineux) : affiché dans la liste sans rien envoyer.
    func reject(cat: String, name: String, reason: String) {
        counter += 1
        var job = UploadJob(id: "r\(counter)", name: name, cat: cat)
        job.state = .failed(reason)
        jobs.append(job)
    }

    /// Réponse de la tablette (message "upload").
    func handle(_ o: [String: Any]) {
        guard let id = o["id"] as? String else { return }
        if (o["action"] as? String) == "convert" {
            set(id, .converting(Double((o["pct"] as? Int) ?? Int((o["pct"] as? Double) ?? 0)) / 100, (o["text"] as? String) ?? "Conversion"))
            return
        }
        replies[id] = o
    }

    private func set(_ id: String, _ s: UploadJob.State) {
        if let i = jobs.firstIndex(where: { $0.id == id }) { jobs[i].state = s }
    }

    private func wait(_ id: String, _ actions: Set<String>, seconds: Double) async -> [String: Any]? {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if let r = replies[id], let a = r["action"] as? String, actions.contains(a) { return r }
            try? await Task.sleep(nanoseconds: 30_000_000)
        }
        return nil
    }

    private func run() async {
        running = true
        while !queue.isEmpty {
            let (id, data, convert, kbps) = queue.removeFirst()
            guard let job = jobs.first(where: { $0.id == id }) else { continue }
            await send(job, data, convert: convert, kbps: kbps)
        }
        running = false
    }

    private func send(_ job: UploadJob, _ data: Data, convert: Bool, kbps: Int) async {
        let id = job.id
        guard client.link == .connected else { set(id, .failed("non connecté à la tablette")); return }
        let n = (data.count + chunk - 1) / chunk
        set(id, .sending(0))
        replies[id] = nil
        client.sendToTablet(["type": "upload", "action": "begin", "id": id, "cat": job.cat, "name": job.name,
                             "size": data.count, "chunks": n, "convert": convert, "kbps": kbps])
        guard let ready = await wait(id, ["ready", "error"], seconds: 20) else {
            set(id, .failed("la tablette ne répond pas (mettez la page et l'APK à jour)")); return
        }
        if (ready["action"] as? String) == "error" { set(id, .failed((ready["error"] as? String) ?? "refusé par la tablette")); return }
        for i in 0..<n {
            let part = data.subdata(in: (i * chunk)..<min(data.count, (i + 1) * chunk))
            replies[id] = nil
            client.sendToTablet(["type": "upload", "action": "chunk", "id": id, "seq": i, "data": part.base64EncodedString()])
            guard let ack = await wait(id, ["ack", "error"], seconds: 30) else { set(id, .failed("connexion perdue pendant l'envoi")); return }
            if (ack["action"] as? String) == "error" { set(id, .failed((ack["error"] as? String) ?? "erreur de la tablette")); return }
            set(id, .sending(Double(i + 1) / Double(n)))
        }
        replies[id] = nil
        client.sendToTablet(["type": "upload", "action": "end", "id": id])
        guard let done = await wait(id, ["done", "error"], seconds: convert ? 1200 : 60) else { set(id, .failed("la tablette n'a pas confirmé")); return }
        if (done["ok"] as? Bool) == true {
            set(id, .done((done["dup"] as? Bool) == true ? "déjà présent" : (((done["title"] as? String) ?? "ajouté") + ((done["converted"] as? Bool) == true ? " · converti en mp3" : ""))))
        } else {
            set(id, .failed((done["error"] as? String) ?? "échec"))
        }
    }

    /// Photo choisie dans la photothèque : JPEG ou PNG conservés, le reste (HEIC…) converti en JPEG.
    nonisolated static func photoPayload(_ data: Data, suggested: String?) -> (name: String, data: Data)? {
        let isPNG = data.starts(with: [0x89, 0x50, 0x4E, 0x47])
        let isJPEG = data.starts(with: [0xFF, 0xD8, 0xFF])
        var base = (suggested ?? "").replacingOccurrences(of: "/", with: "-")
        if let dot = base.lastIndex(of: ".") { base = String(base[..<dot]) }
        if base.isEmpty { base = "Photo " + String(Int(Date().timeIntervalSince1970)) }
        if isPNG || isJPEG { return (base + (isPNG ? ".png" : ".jpg"), data) }
        guard let img = UIImage(data: data), let jpg = img.jpegData(compressionQuality: 0.9) else { return nil }
        return (base + ".jpg", jpg)
    }
}
