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

/// Un film, un morceau ou une chaîne de la tablette.
struct LibItem: Identifiable, Hashable {
    let id: String
    let title: String
    let sub: String
    var genre: String = ""
}

/// Informations publiées par la tablette (message "state").
struct TabletInfo: Equatable {
    var battery: Int? = nil
    var charging: Bool? = nil
    var volume: Int? = nil
    var media = ""
    var locked: Bool? = nil
    var mediaId: String? = nil
    /// Profil enfant actif sur la tablette (nil = tablette pas à jour).
    var kids: Bool? = nil
    /// Une chaîne TV est en cours / le plein écran TV est actif.
    var tv: Bool? = nil
    var fullscreen: Bool? = nil
    /// Section affichée sur la tablette : home, films, musique, tv, livres, photos, jeux, apps.
    var section: String? = nil
    /// Nom de la radio en cours d'écoute sur la tablette (vide si aucune).
    var radio = ""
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
    @Published private(set) var tablet = TabletInfo()
    /// Bibliothèque de la tablette par catégorie ("films", "musique", "tv").
    @Published private(set) var library: [String: [LibItem]] = [:]
    @Published private(set) var libTotal: [String: Int] = [:]
    /// Retour de la dernière demande de lecture ("" = rien à signaler).
    @Published private(set) var libMessage = ""
    /// Ajout de liens (films) depuis le téléphone : texte de progression, bilan et état.
    @Published private(set) var addBusy = false
    @Published private(set) var addProgress = ""
    @Published private(set) var addResult: AddResult?
    private var addReq = ""
    /// Envoi de fichiers (musique, livres ePub, photos) vers la tablette.
    private(set) lazy var uploads = UploadCenter(client: self)
    @Published private(set) var libPlaying = ""
    /// Dernier message d'erreur de la radio (vide si tout va bien).
    @Published private(set) var radioMsg = ""
    /// Retour de la dernière demande de changement de profil (enfant / adulte).
    @Published private(set) var profileMsg = ""
    @Published private(set) var profileBusy = false
    private var libReq: [String: String] = [:]
    /// Retour de la dernière commande (vide si tout va bien).
    @Published private(set) var feedback = ""
    @Published private(set) var journal: [String] = []
    /// true une fois la tablette réellement jointe (welcome reçu) : évite d'afficher l'écran de contrôle sans connexion.
    @Published private(set) var hasSession = false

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
        hasSession = false
        retryTask?.cancel()
        link = .connecting
        open()
    }

    func disconnect() {
        wanted = false
        retryTask?.cancel()
        close()
        devices = []
        hasSession = false
        tablet = TabletInfo()
        player = PlayerState()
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
        if hasSession { link = .retrying }
        else if case .failed = link { /* garde la cause de l'échec précédent à l'écran pendant le nouvel essai */ }
        else { link = .connecting }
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
                case .failure(let err):
                    self.lost(err, status: (t.response as? HTTPURLResponse)?.statusCode)
                }
            }
        }
    }

    /// Explication lisible d'un échec réseau (code URLError / POSIX).
    private func explain(_ err: Error, status: Int?) -> String {
        let e = err as NSError
        switch (e.domain, e.code) {
        case (NSURLErrorDomain, NSURLErrorBadServerResponse):
            return "Le serveur à \(host) a répondu sans ouvrir la connexion WebSocket\(status.map { " (HTTP \($0))" } ?? "")."
        case (NSURLErrorDomain, NSURLErrorTimedOut):
            return "La tablette ne répond pas à \(host) (délai dépassé). Même Wi-Fi ? Accès « Réseau local » autorisé pour MG Remote (Réglages iPhone) ?"
        case (NSURLErrorDomain, NSURLErrorCannotConnectToHost):
            return "Connexion refusée par \(host) : le serveur de la tablette n'écoute pas sur ce port."
        case (NSURLErrorDomain, NSURLErrorNotConnectedToInternet):
            return "Réseau local bloqué : autorisez « Réseau local » pour MG Remote (Réglages iPhone) et vérifiez le Wi-Fi."
        case (NSURLErrorDomain, NSURLErrorCannotFindHost), (NSURLErrorDomain, NSURLErrorDNSLookupFailed):
            return "Adresse introuvable : \(host)"
        case (NSURLErrorDomain, NSURLErrorAppTransportSecurityRequiresSecureConnection):
            return "iOS refuse la connexion non chiffrée vers cette adresse."
        default:
            return "Échec de connexion (\(e.domain) \(e.code))."
        }
    }

    private func lost(_ err: Error, status: Int?) {
        let why = explain(err, status: status)
        let bad = (err as NSError).code == NSURLErrorBadServerResponse
        close()
        devices = []
        guard wanted else { link = .idle; return }
        if let e = lastServerError {      // refus explicite du serveur : inutile de réessayer
            link = .failed(e)
            hasSession = false
            wanted = false
            note("Refusé : \(e)")
            return
        }
        retry += 1
        let delay = min(Double(1 << min(retry, 4)), 15)
        // Jamais connecté : on reste sur l'écran de connexion avec la vraie cause ; sinon bandeau « reconnexion ».
        link = hasSession ? .retrying : .failed(why + " Nouvel essai dans \(Int(delay)) s…")
        note("\(why) (essai \(retry))")
        if bad && !hasSession { probe() }
        retryTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
            guard !Task.isCancelled, let self = self, self.wanted else { return }
            self.open()
        }
    }

    /// Réponse invalide : demande /healthz en HTTP simple pour savoir QUI répond sur ce port.
    private func probe() {
        guard let url = URL(string: "http://\(host)/healthz") else { return }
        var req = URLRequest(url: url)
        req.timeoutInterval = 3
        let h = host
        URLSession.shared.dataTask(with: req) { data, resp, _ in
            let body = String(data: data ?? Data(), encoding: .utf8) ?? ""
            let code = (resp as? HTTPURLResponse)?.statusCode
            Task { @MainActor [weak self] in
                guard let self = self, self.wanted, !self.hasSession, self.host == h else { return }
                if body.contains("mgsync") {
                    self.link = .failed("Un ancien serveur MG (Termux/Node) répond sur \(h) : arrêtez Termux ou redémarrez la tablette, puis « Redémarrer le serveur ».")
                } else {
                    self.link = .failed("Le serveur de \(h) n'a pas ouvert la connexion WebSocket (réponse HTTP : \(code.map(String.init) ?? "aucune")). Touchez « Redémarrer le serveur » sur la tablette.")
                }
                self.note("Sonde HTTP : \(code.map(String.init) ?? "aucune réponse") \(body.prefix(60))")
            }
        }.resume()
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
            hasSession = true
            retry = 0
            applyRoster(o["clients"])
            if let st = o["state"] as? [String: Any] { applyState(st) }
            note("Connecté à la tablette")
        case "presence":
            applyRoster(o["clients"])
        case "state":
            applyState(o)
        case "library":
            handleLibrary(o)
        case "radio":
            let ok = (o["ok"] as? Bool) ?? false
            let err = (o["error"] as? String) ?? ""
            radioMsg = ok ? "" : (err.isEmpty ? "Radio indisponible." : err)
        case "upload":
            uploads.handle(o)
        case "profile":
            profileBusy = false
            let ok = (o["ok"] as? Bool) ?? false
            profileMsg = ok ? "" : ((o["error"] as? String) ?? "Changement de profil impossible.")
        case "ack":
            let n = (o["delivered"] as? Int) ?? 0
            feedback = n == 0 ? "Aucune tablette n'a reçu la commande." : ""
            note("← reçu par \(n) appareil\(n > 1 ? "s" : "")")
        case "error":
            lastServerError = (o["error"] as? String) ?? "Erreur du serveur"
        default:
            break
        }
    }

    private func handleLibrary(_ o: [String: Any]) {
        switch (o["action"] as? String) ?? "" {
        case "addProgress":
            if let r = o["reqId"] as? String, r == addReq { addProgress = (o["text"] as? String) ?? "" }
            return
        case "added":
            if let r = o["reqId"] as? String, r != addReq { return }
            addBusy = false
            addProgress = ""
            addResult = AddResult(
                ok: (o["ok"] as? Bool) ?? false,
                added: (o["n"] as? Int) ?? 0,
                duplicates: (o["dup"] as? Int) ?? 0,
                total: (o["total"] as? Int) ?? 0,
                titles: (o["titles"] as? [String]) ?? [],
                failed: (o["bad"] as? [String]) ?? [],
                toCheck: (o["check"] as? Int) ?? 0,
                error: (o["error"] as? String) ?? "")
            return
        default:
            break
        }
        if (o["action"] as? String) == "played" {
            libPlaying = ""
            let ok = (o["ok"] as? Bool) ?? false
            let err = (o["error"] as? String) ?? ""
            libMessage = ok ? err : (err.isEmpty ? "Lecture impossible." : err)
            return
        }
        guard let cat = o["cat"] as? String else { return }
        if (o["ok"] as? Bool) == false { libMessage = (o["error"] as? String) ?? "Liste indisponible."; return }
        // On ignore les morceaux d'une ancienne demande.
        if let r = o["reqId"] as? String, let cur = libReq[cat], r != cur { return }
        let total = (o["total"] as? Int) ?? 0
        let offset = (o["offset"] as? Int) ?? 0
        let arr = (o["items"] as? [[String: Any]]) ?? []
        let items = arr.compactMap { d -> LibItem? in
            guard let idv = d["id"] else { return nil }
            return LibItem(id: "\(idv)", title: (d["title"] as? String) ?? "Sans titre", sub: (d["sub"] as? String) ?? "", genre: (d["g"] as? String) ?? "")
        }
        var cur = offset == 0 ? [] : (library[cat] ?? [])
        if cur.count == offset { cur.append(contentsOf: items) }
        library[cat] = cur
        libTotal[cat] = total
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
        tablet = TabletInfo(
            battery: o["battery"] as? Int,
            charging: o["charging"] as? Bool,
            volume: o["volume"] as? Int,
            media: (o["media"] as? String) ?? "",
            locked: o["locked"] as? Bool,
            mediaId: o["mediaId"] as? String,
            kids: o["kids"] as? Bool,
            tv: o["tv"] as? Bool,
            fullscreen: o["fs"] as? Bool,
            section: o["section"] as? String,
            radio: (o["radio"] as? String) ?? ""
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
    /// Avance / recul relatif : la tablette applique le décalage à sa vraie position (plusieurs appuis rapides s'additionnent).
    func skip(seconds: Int) {
        send(["type": "playback", "action": "skip", "deltaMs": seconds * 1000])
        player.positionMs = max(0, player.positionMs + seconds * 1000)
    }

    /// Demande la liste d'une catégorie à la tablette ("films", "musique" ou "tv").
    func requestLibrary(_ cat: String) {
        guard link == .connected else { return }
        seq += 1
        let r = "l\(seq)"
        libReq[cat] = r
        library[cat] = []
        libTotal[cat] = nil
        libMessage = ""
        sendRaw(["type": "library", "action": "list", "cat": cat, "reqId": r, "to": "tablet1"])
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 8_000_000_000)
            guard let self = self, self.libReq[cat] == r, self.libTotal[cat] == nil, self.libMessage.isEmpty else { return }
            self.libMessage = "La tablette ne répond pas. Mettez l'application de la tablette à jour (page en build 60 ou plus) puis réessayez."
        }
    }

    /// Envoie des liens (pages de films, listes M3U, flux m3u8) à la tablette : elle les analyse et les ajoute à Films & Séries.
    func addLinks(_ text: String) {
        guard link == .connected else { addResult = AddResult(ok: false, error: "Non connecté à la tablette."); return }
        let urls = SyncClient.extractURLs(text)
        guard !urls.isEmpty else { addResult = AddResult(ok: false, error: "Aucun lien http ou https dans le texte."); return }
        seq += 1
        let r = "a\(seq)"
        addReq = r
        addBusy = true
        addResult = nil
        addProgress = "Envoi à la tablette…"
        sendRaw(["type": "library", "action": "addLinks", "urls": Array(urls.prefix(20)), "reqId": r, "to": "tablet1"])
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 240_000_000_000)   // l'analyse d'un site peut durer plusieurs minutes
            guard let self = self, self.addReq == r, self.addBusy else { return }
            self.addBusy = false
            self.addProgress = ""
            self.addResult = AddResult(ok: false, error: "La tablette n'a pas répondu. Mettez la page de la tablette à jour (build 68 ou plus) puis réessayez.")
        }
    }

    /// Liens http(s) d'un texte collé : séparés par des retours à la ligne, espaces, virgules ; sans doublon, dans l'ordre.
    static func extractURLs(_ text: String) -> [String] {
        var seen = Set<String>()
        return text.components(separatedBy: CharacterSet(charactersIn: " \n\r\t,;<>\"'"))
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { ($0.hasPrefix("http://") || $0.hasPrefix("https://")) && $0.count > 8 && $0.count <= 2000 }
            .filter { seen.insert($0).inserted }
    }

    func clearAddResult() { addResult = nil }

    /// Lance l'élément sur la tablette.
    func playItem(cat: String, item: LibItem) {
        guard link == .connected else { libMessage = "Non connecté à la tablette."; return }
        seq += 1
        libPlaying = item.id
        libMessage = ""
        sendRaw(["type": "library", "action": "play", "cat": cat, "id": item.id, "reqId": "p\(seq)", "to": "tablet1"])
    }

    /// Ouvre un menu de la tablette : home, films, musique, livres, photos, jeux, tv, apps.
    func navigate(_ to: String) { send(["type": "nav", "to": to]) }
    /// Lance une radio par son nom sur la tablette 1 (Radio France intégrée, sinon annuaire en ligne).
    func playRadio(_ name: String) {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty else { return }
        guard link == .connected else { radioMsg = "Non connecté à la tablette."; return }
        radioMsg = ""
        sendRaw(["type": "radio", "op": "play", "name": String(n.prefix(80)), "to": "tablet1"])
    }

    func stopPlayback() { send(["type": "playback", "action": "stop"]) }

    func next() { send(["type": "playback", "action": "next"]) }
    func previous() { send(["type": "playback", "action": "prev"]) }
    /// Plein écran du lecteur de la tablette (bascule).
    func fullscreen() { send(["type": "playback", "action": "fullscreen"]) }

    /// Profil enfant : la tablette bascule sur le profil enfant (Films, Livres, Jeux seulement).
    func kidsMode() {
        guard link == .connected else { profileMsg = "Non connecté à la tablette."; return }
        seq += 1
        profileBusy = true
        profileMsg = ""
        sendRaw(["type": "profile", "action": "kids", "reqId": "k\(seq)", "to": "tablet1"])
        profileTimeout()
    }

    /// Retour au profil adulte : le code est vérifié par la tablette.
    func adultMode(pin: String) {
        guard link == .connected else { profileMsg = "Non connecté à la tablette."; return }
        seq += 1
        profileBusy = true
        profileMsg = ""
        sendRaw(["type": "profile", "action": "adult", "pin": pin, "reqId": "k\(seq)", "to": "tablet1"])
        profileTimeout()
    }

    /// Verrouille l'écran de la tablette (veille). Android ne permet pas l'extinction complète.
    func sleepTablet() {
        guard link == .connected else { profileMsg = "Non connecté à la tablette."; return }
        seq += 1
        profileBusy = true
        profileMsg = ""
        sendRaw(["type": "power", "action": "sleep", "reqId": "p\(seq)", "to": "tablet1"])
        profileTimeout()
    }

    private func profileTimeout() {
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 6_000_000_000)
            guard let self = self, self.profileBusy else { return }
            self.profileBusy = false
            self.profileMsg = "La tablette n'a pas répondu. Mettez la page de la tablette à jour (build 75 ou plus)."
        }
    }

    func chime() { send(["type": "alert", "kind": "chime"]) }

    /// Volume système de la tablette, 0 à 100.
    func setVolume(_ v: Int) {
        let c = max(0, min(100, v))
        tablet.volume = c
        send(["type": "volume", "value": c])
    }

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
        note("→ \((obj["type"] as? String) ?? "?") \((obj["action"] as? String) ?? (obj["to"] as? String) ?? "")")
        sendRaw(o)
    }

    /// Message adressé à la tablette 1 (utilisé par l'envoi de fichiers).
    func sendToTablet(_ obj: [String: Any]) {
        var o = obj
        o["to"] = "tablet1"
        sendRaw(o)
    }

    /// Liens directs vers des fichiers audio : la tablette les télécharge et les ajoute à Musique.
    func addAudioLinks(_ text: String, convert: Bool = false, kbps: Int = 192) {
        guard link == .connected else { addResult = AddResult(ok: false, error: "Non connecté à la tablette."); return }
        let urls = SyncClient.extractURLs(text)
        guard !urls.isEmpty else { addResult = AddResult(ok: false, error: "Aucun lien http ou https dans le texte."); return }
        seq += 1
        let r = "m\(seq)"
        addReq = r
        addBusy = true
        addResult = nil
        addProgress = "Envoi à la tablette…"
        sendRaw(["type": "library", "action": "addAudioLinks", "urls": Array(urls.prefix(10)), "reqId": r, "convert": convert, "kbps": kbps, "to": "tablet1"])
        Task { [weak self] in
            try? await Task.sleep(nanoseconds: 400_000_000_000)
            guard let self = self, self.addReq == r, self.addBusy else { return }
            self.addBusy = false
            self.addProgress = ""
            self.addResult = AddResult(ok: false, error: "La tablette n'a pas répondu. Mettez la page de la tablette à jour puis réessayez.")
        }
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

/// Bilan d'un ajout de liens, renvoyé par la tablette.
struct AddResult {
    var ok: Bool
    var added: Int = 0
    var duplicates: Int = 0
    var total: Int = 0
    var titles: [String] = []
    var failed: [String] = []
    var toCheck: Int = 0
    var error: String = ""
}
