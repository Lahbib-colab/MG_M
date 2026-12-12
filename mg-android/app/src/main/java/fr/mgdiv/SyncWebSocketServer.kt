package fr.mgdiv

import org.java_websocket.WebSocket
import org.java_websocket.drafts.Draft
import org.java_websocket.drafts.Draft_6455
import org.java_websocket.extensions.DefaultExtension
import org.java_websocket.extensions.IExtension
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.protocols.IProtocol
import org.java_websocket.protocols.Protocol
import org.java_websocket.server.WebSocketServer
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetSocketAddress
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Serveur WebSocket de synchronisation MG (remplace le serveur Node.js de Termux).
 *
 * Écoute sur 0.0.0.0:<port> (réseau local / point d'accès Wi-Fi de la tablette 1).
 * Ne jamais rediriger ce port vers Internet.
 *
 * ── Rôles ──────────────────────────────────────────────────────────────────────────
 *  La tablette qui exécute ce serveur est la tablette 1 (hôte). Sa WebView reçoit les
 *  messages par le pont natif (window.onMGCommand) et en envoie par MGNative.broadcast().
 *  Les clients WebSocket sont : "remote" (iPhone, jusqu'à 4), "tablet1", "tablet2"
 *  (un seul client par rôle de tablette : une nouvelle connexion remplace l'ancienne).
 *
 * ── Protocole (JSON texte, un objet par message) ──────────────────────────────────
 *  client → serveur, premier message obligatoire (5 s max) :
 *      {"type":"hello","role":"remote|tablet1|tablet2","name":"iPhone de Lahbib","code":"123456"}
 *      (le code à 6 chiffres n'est exigé que hors boucle locale, voir [requireCode])
 *  serveur → client :
 *      {"type":"welcome","id":"c3","role":"remote","clients":[…],"state":{…}|null,"playback":{…}|null,"serverTime":…}
 *      {"type":"presence","clients":[{"id","role","name","local"}…]}      (à chaque arrivée / départ)
 *      {"type":"ack","ref":"<id du message>","delivered":2}                (si le message portait un "id")
 *      {"type":"error","error":"…"}
 *  tout autre message (playback, alert, permission, state, …) est relayé tel quel aux autres
 *  clients, enrichi de "from" (rôle de l'expéditeur) et "ts" (heure serveur, ms).
 *  Champ optionnel "to" : "all" (défaut) | "tablet1" | "tablet2" | "tablets" | "remote" | "host".
 *      "host" et "tablet1" atteignent aussi la WebView de la tablette qui héberge le serveur.
 *  Les messages "state" et "playback" sont mémorisés et renvoyés dans "welcome" (état courant).
 *  ping → pong (en plus des ping/pong WebSocket gérés par la bibliothèque).
 */
class SyncWebSocketServer(
    port: Int,
    /** Code d'appairage courant (relu à chaque connexion : le régénérer ne demande pas de redémarrage). */
    private val codeProvider: () -> String,
    /** true : les clients distants doivent présenter le code. La boucle locale en est dispensée. */
    private val requireCode: () -> Boolean,
    private val log: (String) -> Unit,
    /** Message JSON destiné à la WebView de la tablette hôte (déjà enrichi de from/ts). */
    private val toHost: (String) -> Unit,
    private val onStarted: () -> Unit,
    private val onFailed: (Exception) -> Unit
) : WebSocketServer(
    InetSocketAddress(port), // adresse joker = 0.0.0.0
    // Trames limitées à 64 Ko : un client malveillant ne peut pas saturer la mémoire de la tablette.
    // IMPORTANT : DefaultExtension et Protocol("") doivent être listés explicitement. Avec des listes vides, le serveur
    // rejette (404 « WebSocket Upgrade Failure ») tout client qui envoie Sec-WebSocket-Extensions, dont iOS (URLSession).
    listOf<Draft>(Draft_6455(listOf<IExtension>(DefaultExtension()), listOf<IProtocol>(Protocol("")), MAX_FRAME))
) {
    companion object {
        const val MAX_FRAME = 64 * 1024
        const val HOST_ROLE = "tablet1"
        val ROLES = setOf("remote", "tablet1", "tablet2")
        const val MAX_REMOTES = 4
        const val HELLO_TIMEOUT_S = 5L
        const val MAX_BAD_CODES = 5
        const val BAN_WINDOW_MS = 60_000L
    }

    private class Client(val id: String, val role: String, val name: String, val addr: String, val local: Boolean)

    /** Connexions identifiées (après "hello" valide). */
    private val clients = ConcurrentHashMap<WebSocket, Client>()
    private val pending = ConcurrentHashMap.newKeySet<WebSocket>()
    private val badCodes = ConcurrentHashMap<String, Pair<Int, Long>>() // ip -> (échecs, début de fenêtre)
    private val timers = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "mg-sync-timers").apply { isDaemon = true } }

    @Volatile private var lastState: JSONObject? = null
    @Volatile private var lastPlayback: JSONObject? = null
    @Volatile private var seq = 0
    @Volatile var started = false
        private set

    init {
        // Évite « Address already in use » après un redémarrage rapide (socket en TIME_WAIT).
        setReuseAddr(true)
        setTcpNoDelay(true)
        // Détecte les liaisons mortes (Wi-Fi coupé) : ping toutes les 20 s, fermeture sans pong.
        setConnectionLostTimeout(20)
    }

    // ─────────────────────────── cycle de vie de la bibliothèque ───────────────────────────

    override fun onStart() {
        started = true
        log("Serveur démarré sur le port $port (0.0.0.0)")
        onStarted()
    }

    override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
        log("Connexion de ${addr(conn)} (en attente de hello)")
        pending.add(conn)
        // Une connexion qui ne s'identifie pas est fermée : pas de socket « fantôme » ouverte.
        timers.schedule(Runnable {
            if (pending.remove(conn)) {
                log("${addr(conn)} : pas de hello en ${HELLO_TIMEOUT_S} s, fermeture")
                conn.close(4001, "hello attendu")
            }
        }, HELLO_TIMEOUT_S, TimeUnit.SECONDS)
    }

    override fun onClose(conn: WebSocket, code: Int, reason: String?, remote: Boolean) {
        pending.remove(conn)
        val c = clients.remove(conn)
        if (c != null) {
            log("Déconnexion ${c.role} « ${c.name} » (${c.addr}) code=$code ${reason ?: ""}".trim())
            broadcastPresence()
        } else {
            log("Fermeture de ${addr(conn)} avant identification (code=$code)")
        }
    }

    override fun onError(conn: WebSocket?, ex: Exception?) {
        val e = ex ?: return
        log("ERREUR ${if (conn != null) addr(conn) else "serveur"} : ${e.javaClass.simpleName} ${e.message ?: ""}".trim())
        // Pas de socket liée à l'erreur et serveur jamais démarré → échec de liaison (port déjà pris…).
        if (conn == null && !started) onFailed(e)
    }

    override fun onMessage(conn: WebSocket, message: String) {
        if (message.length > MAX_FRAME) { conn.close(1009, "message trop gros"); return }
        val obj = try { JSONObject(message) } catch (_: Exception) { return sendError(conn, "JSON invalide") }
        val type = obj.optString("type")
        val me = clients[conn]

        if (me == null) {                       // pas encore identifié
            if (type != "hello") return sendError(conn, "hello attendu en premier")
            return handleHello(conn, obj)
        }
        when (type) {
            "hello" -> sendError(conn, "déjà identifié")
            "ping" -> conn.safeSend("""{"type":"pong","ts":${System.currentTimeMillis()}}""")
            "" -> sendError(conn, "champ type manquant")
            else -> {
                val n = relay(conn, me.role, obj)
                val id = obj.optString("id")
                if (id.isNotEmpty()) conn.safeSend(JSONObject().put("type", "ack").put("ref", id).put("delivered", n).toString())
            }
        }
    }

    // ─────────────────────────────────── identification ───────────────────────────────────

    private fun handleHello(conn: WebSocket, o: JSONObject) {
        val ip = conn.remoteSocketAddress?.address
        val isLocal = ip?.isLoopbackAddress == true
        val key = ip?.hostAddress ?: "?"
        val role = o.optString("role")
        if (role !in ROLES) return reject(conn, 4002, "rôle inconnu (remote, tablet1 ou tablet2)")

        if (requireCode() && !isLocal) {
            val (fails, since) = badCodes[key] ?: (0 to 0L)
            val now = System.currentTimeMillis()
            if (fails >= MAX_BAD_CODES && now - since < BAN_WINDOW_MS) return reject(conn, 4029, "trop de tentatives, réessayez dans 1 minute")
            val given = o.optString("code")
            // Comparaison à temps constant (pas de fuite par le temps de réponse).
            if (!MessageDigest.isEqual(given.toByteArray(), codeProvider().toByteArray())) {
                val reset = now - since >= BAN_WINDOW_MS
                badCodes[key] = (if (reset) 1 else fails + 1) to (if (reset) now else since)
                log("Code refusé pour $key (${role})")
                return reject(conn, 4003, "code d'appairage incorrect")
            }
            badCodes.remove(key)
        }

        // Un seul client par tablette : la nouvelle connexion remplace l'ancienne (reconnexion après coupure Wi-Fi).
        if (role != "remote") {
            clients.entries.firstOrNull { it.value.role == role }?.let { (old, c) ->
                log("${c.role} « ${c.name} » remplacée par une nouvelle connexion")
                clients.remove(old); old.close(4000, "remplacée")
            }
        } else if (clients.values.count { it.role == "remote" } >= MAX_REMOTES) {
            return reject(conn, 4004, "4 télécommandes maximum")
        }

        val name = o.optString("name").take(40).ifEmpty { role }
        val c = Client("c${++seq}", role, name, addr(conn), isLocal)
        pending.remove(conn)
        clients[conn] = c
        log("Identifié : $role « $name » (${c.addr}) id=${c.id}")

        conn.safeSend(JSONObject()
            .put("type", "welcome").put("id", c.id).put("role", role)
            .put("clients", roster())
            .put("state", lastState ?: JSONObject.NULL)
            .put("playback", lastPlayback ?: JSONObject.NULL)
            .put("serverTime", System.currentTimeMillis()).toString())
        broadcastPresence()
    }

    private fun reject(conn: WebSocket, code: Int, why: String) {
        log("Refus ${addr(conn)} : $why")
        conn.safeSend(JSONObject().put("type", "error").put("error", why).toString())
        pending.remove(conn)
        conn.close(code, why)
    }

    // ─────────────────────────────────────── routage ───────────────────────────────────────

    /** Relaie un message d'un client. Retourne le nombre de destinataires (hôte compris). */
    private fun relay(sender: WebSocket?, fromRole: String, o: JSONObject): Int {
        val to = o.optString("to", "all").ifEmpty { "all" }
        o.put("from", fromRole).put("ts", System.currentTimeMillis())
        // Mémorisation de l'état courant, renvoyé aux nouveaux arrivants.
        when (o.optString("type")) {
            "state" -> lastState = JSONObject(o.toString())
            "playback" -> lastPlayback = JSONObject(o.toString())
        }
        val text = o.toString()
        var n = 0
        for ((ws, c) in clients) {
            if (ws === sender) continue
            val hit = to == "all" || to == c.role || (to == "tablets" && c.role.startsWith("tablet"))
            if (hit && ws.safeSend(text)) n++
        }
        // La WebView de la tablette hôte reçoit aussi les messages "all", "host" et "tablet1".
        if (sender != null && (to == "all" || to == "host" || to == HOST_ROLE)) { toHost(text); n++ }
        return n
    }

    /** Message émis par la WebView de la tablette hôte (MGNative.broadcast). */
    fun fromHost(json: String): Boolean {
        val o = try { JSONObject(json) } catch (_: Exception) { return false }
        if (o.optString("type").isEmpty()) return false
        relay(null, HOST_ROLE, o)
        return true
    }

    private fun broadcastPresence() {
        val msg = JSONObject().put("type", "presence").put("clients", roster()).toString()
        clients.keys.forEach { it.safeSend(msg) }
        toHost(msg)
    }

    /** Liste des appareils connectés, hôte compris. */
    fun roster(): JSONArray {
        val a = JSONArray()
        a.put(JSONObject().put("id", "host").put("role", HOST_ROLE).put("name", "Tablette hôte").put("local", true))
        clients.values.forEach { a.put(JSONObject().put("id", it.id).put("role", it.role).put("name", it.name).put("addr", it.addr).put("local", it.local)) }
        return a
    }

    /** Ferme proprement toutes les connexions puis libère le port. À appeler hors du thread principal. */
    fun shutdown() {
        try {
            timers.shutdownNow()
            clients.keys.forEach { try { it.close(1001, "serveur arrêté") } catch (_: Exception) {} }
            stop(1000)
        } catch (_: Exception) { /* déjà arrêté / jamais démarré */ }
        log("Serveur arrêté")
    }

    // ─────────────────────────────────────── utilitaires ───────────────────────────────────────

    private fun addr(c: WebSocket): String = c.remoteSocketAddress?.address?.hostAddress ?: "?"

    private fun sendError(c: WebSocket, why: String) {
        c.safeSend(JSONObject().put("type", "error").put("error", why).toString())
    }

    private fun WebSocket.safeSend(text: String): Boolean = try { if (isOpen) { send(text); true } else false } catch (_: Exception) { false }
}
