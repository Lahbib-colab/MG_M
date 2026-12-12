import Foundation
import UIKit

/// Appareil connecté au serveur de la tablette 1 (liste envoyée par le serveur).
struct Device: Identifiable, Hashable {
    let id: String
    let role: String
    let name: String

    var title: String {
        switch role {
        case "tablet1": return "Tablette 1"
        case "tablet2": return "Tablette 2"
        default: return name.isEmpty ? "Télécommande" : name
        }
    }
    var isTablet: Bool { role.hasPrefix("tablet") }
}

/// État du lecteur, tel que la tablette le publie toutes les 2 s (message "state").
struct PlayerState: Equatable {
    var playing = false
    var positionMs = 0
    var durationMs: Int? = nil
    var known = false
}

enum LinkState: Equatable {
    case idle
    case connecting
    case connected
    case retrying
    case failed(String)
}

/// Client WebSocket du serveur MG intégré à l'APK (protocole : mg-android/docs/SYNC-NATIF.md).
/// - se connecte en ws://IP:8080, s'identifie par "hello" (rôle remote + code à 6 chiffres) ;
/// - se reconnecte tout seul après une coupure (délai croissant, 15 s maximum) ;
/// - ne réessaie pas si le serveur a refusé explicitement (code faux, 4 télécommandes déjà connectées).
@MainActor
final class SyncClient: ObservableObject {
    @Published private(set) var link: LinkState = .idle
    @Published private(set) var devices: [Device] = []
    @Published private(set) var player = PlayerState()
    /// Retour de la dernière commande (vide si tout va bien).
    @Published private(set) var feedback = ""
    @Published private(set) var journal: [String] = []

    private var task: URLSessionWebSocketTask?
    private let session: URLSession = {
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 8     // échec rapide si l'adresse est fausse
        c.waitsForConnectivity = false
        return URLSession(configuration: c)
    }()
    private var generation = 0
    private var retry = 0
    private var seq = 0
    private var wanted = false
    private var lastServerError: String?
    private var host = ""
    private var code = ""
    private var name = ""
    private var pingTask: Task<Void, Never>?
    private var retryTask: Task<Void, Never>?

    // MARK: Connexion

    /// Accepte « 192.168.43.1 », « 192.168.43.1:8080 » ou « ws://192.168.43.1:8080 ».
    static func normalize(_ raw: String) -> String {
        var h = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        for p in ["ws://", "wss://", "http://", "https://"] where h.lowercased().hasPrefix(p) { h = String(h.dropFirst(p.count)) }
        while h.hasSuffix("/") { h.removeLast() }
        if !h.isEmpty && !h.contains(":") { h += ":8080" }
        return h
    }

    func connect(host: String, code: String, name: String) {
        self.host = Self.normalize(host)
        self.code = code.trimmingCharacters(in: .whitespaces)
        self.name = name.isEmpty ? "iPhone" : name
        wanted = true
        retry = 0
        retryTask?.cancel()
        open()
    }

    func disconnect() {
        wanted = false
        retryTask?.cancel()
        close()
        devices = []
        link = .idle
    }

    /// À appeler au retour au premier plan : iOS coupe les sockets des applications en veille.
    func resumeIfNeeded() {
        guard wanted, link != .connected, link != .connecting else { return }
        retryTask?.cancel()
        retry = 0
        open()
    }

    private func open() {
        close()
        guard let url = URL(string: "ws://\(host)"), !host.isEmpty else {
            link = .failed("Adresse invalide")
            wanted = false
            return
        }
        generation += 1
        let g = generation
        lastServerError = nil
        link = (link == .connected || link == .retrying) ? .retrying : .connecting
        let t = session.webSocketTask(with: url)
        task = t
        t.resume()
        // Mis en file par iOS jusqu'à l'ouverture de la connexion.
        sendRaw(["type": "hello", "role": "remote", "name": name, "code": code])
        receive(t, g)
        startPing(g)
        note("Connexion à \(host)…")
    }

    private func close() {
        generation += 1 // invalide les callbacks de l'ancienne connexion
        pingTask?.cancel()
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }

    private func receive(_ t: URLSessionWebSocketTask, _ g: Int) {
        t.receive { [weak self] result in
            Task { @MainActor in
                guard let self = self, g == self.generation else { return }
                switch result {
                case .success(let message):
                    if case .string(let s) = message { self.handle(s) }
                    self.receive(t, g)
                case .failure:
                    self.lost()
                }
            }
        }
    }

    private func lost() {
        close()
        devices = []
        guard wanted else { link = .idle; return }
        if let e = lastServerError {      // refus explicite du serveur : inutile de réessayer
            link = .failed(e)
            wanted = false
            note("Refusé : \(e)")
            return
        }
        retry += 1
        let delay = min(Double(1 << min(retry, 4)), 15)
        link = (retry <= 1 && link == .connecting) ? .failed("Tablette injoignable, nouvel essai…") : .retrying
        note("Connexion perdue, nouvel essai dans \(Int(delay)) s")
        retryTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            guard !Task.isCancelled, let self = self, self.wanted else { return }
            self.open()
        }
    }

    private func startPing(_ g: Int) {
        pingTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard let self = self, g == self.generation else { return }
                self.sendRaw(["type": "ping"])
            }
        }
    }

    // MARK: Messages reçus

    private func handle(_ s: String) {
        guard let data = s.data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let type = o["type"] as? String else { return }
        switch type {
        case "welcome":
            link = .connected
            retry = 0
            applyRoster(o["clients"])
            if let st = o["state"] as? [String: Any] { applyState(st) }
            note("Connecté à la tablette")
        case "presence":
            applyRoster(o["clients"])
        case "state":
            applyState(o)
        case "ack":
            let n = (o["delivered"] as? Int) ?? 0
            feedback = n == 0 ? "Aucune tablette n'a reçu la commande." : ""
        case "error":
            lastServerError = (o["error"] as? String) ?? "Erreur du serveur"
        default:
            break
        }
    }

    private func applyRoster(_ any: Any?) {
        guard let arr = any as? [[String: Any]] else { return }
        devices = arr.compactMap { d in
            guard let id = d["id"] as? String, let role = d["role"] as? String else { return nil }
            return Device(id: id, role: role, name: (d["name"] as? String) ?? "")
        }
    }

    private func applyState(_ o: [String: Any]) {
        player = PlayerState(
            playing: (o["playing"] as? Bool) ?? false,
            positionMs: (o["positionMs"] as? Int) ?? 0,
            durationMs: o["durationMs"] as? Int,
            known: true
        )
    }

    // MARK: Commandes

    func play() { send(["type": "playback", "action": "play"]) }
    func pause() { send(["type": "playback", "action": "pause"]) }
    func togglePlay() { player.playing ? pause() : play() }

    func seek(ms: Int) {
        var v = max(0, ms)
        if let d = player.durationMs, d > 0 { v = min(v, d) }
        player.positionMs = v
        send(["type": "playback", "action": "seek", "positionMs": v])
    }
    func skip(seconds: Int) { seek(ms: player.positionMs + seconds * 1000) }

    func announce(_ text: String) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        send(["type": "alert", "kind": "announce", "text": String(t.prefix(300))])
    }
    func seatbelt() { send(["type": "alert", "kind": "seatbelt"]) }
    func permission(_ grant: Bool) { send(["type": "permission", "grant": grant]) }

    private func send(_ obj: [String: Any]) {
        guard link == .connected else { feedback = "Non connecté à la tablette."; return }
        seq += 1
        var o = obj
        o["id"] = "i\(seq)"
        o["to"] = "all"
        feedback = ""
        sendRaw(o)
    }

    private func sendRaw(_ obj: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: obj),
              let s = String(data: data, encoding: .utf8) else { return }
        task?.send(.string(s)) { _ in }
    }

    private func note(_ s: String) {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        journal.append("\(f.string(from: Date()))  \(s)")
        if journal.count > 100 { journal.removeFirst(journal.count - 100) }
    }
}
