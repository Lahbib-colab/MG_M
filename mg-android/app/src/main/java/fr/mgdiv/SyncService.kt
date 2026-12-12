package fr.mgdiv

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.ArrayDeque
import java.util.Collections
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Service de premier plan qui héberge [SyncWebSocketServer].
 *
 * Pourquoi un service : le serveur survit à la mise en arrière-plan de l'activité (écran éteint,
 * autre application au premier plan) et la notification discrète empêche Android de le tuer.
 * Les démarrages/arrêts passent par un thread unique : pas de course entre « stop » et « start »,
 * donc pas de port resté bloqué.
 */
class SyncService : Service() {

    companion object {
        const val PORT = 8080
        private const val ACTION_RESTART = "fr.mgdiv.sync.RESTART"
        private const val CHANNEL = "mg_sync"
        private const val NOTIF_ID = 8080
        private const val RETRY_DELAY_S = 10L
        private const val MAX_RETRIES = 6
        private const val PREFS = "mgsync"

        @Volatile var instance: SyncService? = null

        /** Reçoit chaque message JSON destiné à la WebView de cette tablette (appelé hors thread principal). */
        @Volatile var commandListener: ((String) -> Unit)? = null

        private val logBuf = ArrayDeque<String>()
        private val clock = SimpleDateFormat("HH:mm:ss", Locale.FRANCE)

        /** Journal : logcat (tag MGSync) + 200 dernières lignes consultables depuis la page (MGNative.syncLog). */
        fun log(msg: String) {
            Log.i("MGSync", msg)
            synchronized(logBuf) {
                logBuf.addLast(clock.format(Date()) + "  " + msg)
                while (logBuf.size > 200) logBuf.removeFirst()
            }
        }

        fun logLines(): String = synchronized(logBuf) { logBuf.joinToString("\n") }

        fun start(ctx: Context) = launch(ctx, null)
        fun restart(ctx: Context) = launch(ctx, ACTION_RESTART)

        private fun launch(ctx: Context, action: String?) {
            val i = Intent(ctx, SyncService::class.java).setAction(action)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
        }

        // ── code d'appairage (6 chiffres, conservé entre deux lancements) ──
        fun pairingCode(ctx: Context): String {
            val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            p.getString("code", null)?.let { return it }
            return regenerateCode(ctx)
        }

        fun regenerateCode(ctx: Context): String {
            val c = "%06d".format(SecureRandom().nextInt(1_000_000))
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("code", c).apply()
            log("Nouveau code d'appairage généré")
            return c
        }

        fun requireCode(ctx: Context): Boolean =
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("requireCode", true)

        fun setRequireCode(ctx: Context, on: Boolean) {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("requireCode", on).apply()
            log(if (on) "Code d'appairage exigé" else "Code d'appairage NON exigé (réseau de confiance uniquement)")
        }

        /** Adresses IPv4 privées de la tablette, Wi-Fi / point d'accès en premier. */
        fun localIps(): List<String> {
            val found = ArrayList<Pair<Int, String>>()
            try {
                for (ni in Collections.list(NetworkInterface.getNetworkInterfaces() ?: return emptyList())) {
                    if (!ni.isUp || ni.isLoopback) continue
                    val n = ni.name.lowercase(Locale.ROOT)
                    val prio = when {
                        n.startsWith("wlan") || n.startsWith("ap") || n.startsWith("swlan") -> 0
                        n.startsWith("rndis") || n.startsWith("eth") -> 1
                        else -> 2
                    }
                    for (a in Collections.list(ni.inetAddresses)) {
                        if (a is Inet4Address && !a.isLoopbackAddress && a.isSiteLocalAddress) found.add(prio to a.hostAddress!!)
                    }
                }
            } catch (_: Exception) { }
            return found.sortedBy { it.first }.map { it.second }.distinct()
        }

        /** JSON d'état pour la page : {running, port, ip, ips, url, code, requireCode, clients, error}. */
        fun info(ctx: Context): String {
            val s = instance
            val ips = localIps()
            val o = JSONObject()
            o.put("running", s?.server?.started == true)
            o.put("port", PORT)
            o.put("ip", ips.firstOrNull() ?: JSONObject.NULL)
            o.put("ips", JSONArray(ips))
            o.put("url", if (ips.isNotEmpty()) "ws://${ips[0]}:$PORT" else JSONObject.NULL)
            o.put("code", pairingCode(ctx))
            o.put("requireCode", requireCode(ctx))
            o.put("clients", s?.server?.roster() ?: JSONArray())
            o.put("error", s?.lastError ?: JSONObject.NULL)
            return o.toString()
        }
    }

    // Tous les démarrages / arrêts passent par ce thread unique.
    private val worker = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "mg-sync-ctl") }

    @Volatile var server: SyncWebSocketServer? = null
        private set
    @Volatile var lastError: String? = null
        private set
    private var generation = 0
    private var retries = 0
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        // Évite que le CPU s'endorme (écran éteint) : la tablette est sur l'alimentation du véhicule.
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MG:sync").apply { setReferenceCounted(false); acquire() }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Obligatoire dans les 5 s qui suivent startForegroundService().
        ServiceCompat.startForeground(this, NOTIF_ID, notification("Démarrage…"),
            if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0)
        val restart = intent?.action == ACTION_RESTART
        worker.execute {
            if (restart) retries = 0
            if (restart || server == null) bringUp()
        }
        return START_STICKY // Android relance le service s'il est tué
    }

    /** (Re)crée le serveur. Appelé uniquement depuis [worker]. */
    private fun bringUp() {
        val gen = ++generation
        stopServer()
        lastError = null
        log("Démarrage du serveur (port $PORT)…")
        val s = SyncWebSocketServer(
            port = PORT,
            codeProvider = { pairingCode(this) },
            requireCode = { requireCode(this) },
            log = { log(it) },
            toHost = { msg -> commandListener?.invoke(msg) },
            onStarted = {
                if (gen == generation) { retries = 0; updateNotification() }
            },
            onFailed = { e ->
                // Le plus souvent : port 8080 déjà pris (ancien serveur Termux encore actif).
                worker.execute {
                    if (gen != generation) return@execute
                    lastError = e.message ?: e.javaClass.simpleName
                    log("Impossible d'ouvrir le port $PORT : $lastError")
                    updateNotification()
                    if (retries < MAX_RETRIES) {
                        retries++
                        log("Nouvel essai dans ${RETRY_DELAY_S} s ($retries/$MAX_RETRIES)")
                        worker.schedule(Runnable { if (gen == generation) bringUp() }, RETRY_DELAY_S, TimeUnit.SECONDS)
                    }
                }
            }
        )
        server = s
        s.start() // non bloquant : le serveur tourne dans son propre thread
        updateNotification()
    }

    private fun stopServer() {
        val s = server ?: return
        server = null
        s.shutdown() // ferme les clients et libère le port (reuseAddr évite TIME_WAIT)
    }

    /** Message de la WebView hôte vers les clients. */
    fun hostSend(json: String): Boolean = server?.fromHost(json) ?: false

    override fun onDestroy() {
        generation++
        instance = null
        // Hors thread principal : stop() peut attendre la fermeture des sockets.
        worker.execute { stopServer(); wakeLock?.let { if (it.isHeld) it.release() }; worker.shutdown() }
        super.onDestroy()
    }

    // ─────────────────────────────────── notification ───────────────────────────────────

    private fun notification(text: String): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Synchronisation MG", NotificationManager.IMPORTANCE_LOW))
        }
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("MG Divertissement : synchronisation")
            .setContentText(text)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    private fun updateNotification() {
        val s = server
        val text = when {
            s?.started == true -> "Serveur actif : ${localIps().firstOrNull() ?: "?"}:$PORT"
            lastError != null -> "Port $PORT indisponible : $lastError"
            else -> "Démarrage…"
        }
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIF_ID, notification(text))
    }
}
