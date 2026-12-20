package fr.mgdiv

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.AudioAttributes
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Bundle
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import android.util.Base64
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.Locale

/**
 * Enveloppe Android de l'application MG Divertissement.
 *  - affiche l'application web en plein écran (WebView) ;
 *  - permet d'importer des médias (sélecteur de fichiers) ;
 *  - expose à la page un pont "MGNative" : liste des applications installées et ouverture par nom de paquet.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val picker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val cb = fileCallback ?: return@registerForActivityResult
        fileCallback = null
        val data = r.data
        var uris: Array<Uri>? = null
        if (r.resultCode == Activity.RESULT_OK && data != null) {
            val clip = data.clipData
            uris = when {
                clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                data.data != null -> arrayOf(data.data!!)
                else -> null
            }
        }
        cb.onReceiveValue(uris)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        web = WebView(this)
        setContentView(web)
        immersive()

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            // La page est en https (GitHub Pages) mais la tablette 2 doit joindre ws://<IP tablette 1>:8080 (non chiffré,
            // réseau local) : sans cette autorisation Chromium bloque la connexion (contenu mixte).
            // Les liens externes s'ouvrent hors de la WebView (voir shouldOverrideUrlLoading).
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web.addJavascriptInterface(Bridge(), "MGNative")

        // Serveur de synchronisation intégré : démarre avec l'application, sans Termux.
        // Les messages destinés à cette tablette arrivent dans la page via window.onMGCommand(jsonString).
        SyncService.commandListener = { json ->
            val js = "window.onMGCommand&&window.onMGCommand(" + JSONObject.quote(json) + ")"
            runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(js, null) }
        }
        SyncService.start(this)
        initTts()

        val startHost = Uri.parse(BuildConfig.START_URL).host
        pageHost = startHost

        web.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                currentHost = try { Uri.parse(url).host } catch (_: Exception) { null }
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val url = uri.toString()
                if (url.startsWith("intent:")) {
                    try {
                        val i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                        i.addCategory(Intent.CATEGORY_BROWSABLE)
                        i.component = null
                        i.selector = null
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(i)
                    } catch (_: Exception) { }
                    return true
                }
                if ((uri.scheme == "http" || uri.scheme == "https") && uri.host == startHost) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (_: ActivityNotFoundException) { }
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            /** Supprime le grand triangle « lecture » affiché par défaut par la WebView avant la première image. */
            override fun getDefaultVideoPoster(): Bitmap? =
                Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    picker.launch(params.createIntent())
                    true
                } catch (_: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })

        if (savedInstanceState == null) web.loadUrl(BuildConfig.START_URL) else web.restoreState(savedInstanceState)

    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }

    // ───────────── Accès réseau pour l'importation de listes M3U / jaquettes ─────────────
    // Une page https ne peut pas lire la plupart des serveurs IPTV (pas d'en-tête CORS). L'application Android, elle, le peut.
    // Réservé à la page de l'application (hôte de START_URL) ; http et https uniquement ; 24 Mo maximum ; résultat envoyé par morceaux.
    private val netPool = Executors.newFixedThreadPool(4)
    private val netUa = "Mozilla/5.0 (Linux; Android 11; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
    @Volatile private var pageHost: String? = null
    @Volatile private var currentHost: String? = null

    private fun jsFetch(id: String, o: JSONObject) {
        val js = "window.onMGFetch&&window.onMGFetch(" + JSONObject.quote(id) + "," + JSONObject.quote(o.toString()) + ")"
        runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(js, null) }
    }

    private fun doFetch(id: String, first: String, optsJson: String) {
        try {
            val opts = try { JSONObject(optsJson) } catch (_: Exception) { JSONObject() }
            val binary = opts.optString("as") == "blob"
            val timeout = opts.optInt("timeout", 15000).coerceIn(3000, 60000)
            var url = first
            var hops = 0
            var conn: HttpURLConnection
            while (true) {
                if (!(url.startsWith("http://") || url.startsWith("https://"))) throw java.io.IOException("adresse non autorisée")
                conn = URL(url).openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = false      // redirections http <-> https suivies à la main
                conn.connectTimeout = timeout
                conn.readTimeout = timeout
                conn.setRequestProperty("User-Agent", netUa)
                conn.setRequestProperty("Accept", "*/*")
                val ref = opts.optString("referer")
                if (ref.startsWith("http://") || ref.startsWith("https://")) {   // beaucoup de serveurs vidéo vérifient la page d'où vient la demande
                    conn.setRequestProperty("Referer", ref)
                    try { val ru = URL(ref); conn.setRequestProperty("Origin", ru.protocol + "://" + ru.authority) } catch (_: Exception) {}
                }
                conn.setRequestProperty("Accept-Language", "fr-FR,fr;q=0.9,en;q=0.5")
                val code = conn.responseCode
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    val loc = conn.getHeaderField("Location") ?: break
                    url = URL(URL(url), loc).toString()
                    conn.disconnect()
                    if (++hops > 6) throw java.io.IOException("trop de redirections")
                    continue
                }
                break
            }
            val status = conn.responseCode
            val ct = conn.contentType ?: ""
            jsFetch(id, JSONObject().put("kind", "head").put("status", status).put("ct", ct).put("finalUrl", url))
            val stream = (if (status >= 400) conn.errorStream else conn.inputStream) ?: throw java.io.IOException("réponse vide")
            val max = 24 * 1024 * 1024
            val bos = ByteArrayOutputStream()
            val buf = ByteArray(32 * 1024)
            stream.use { s -> while (true) { val n = s.read(buf); if (n < 0) break; bos.write(buf, 0, n); if (bos.size() > max) throw java.io.IOException("fichier trop volumineux (24 Mo maximum)") } }
            conn.disconnect()
            val bytes = bos.toByteArray()
            if (binary) {
                val step = 300_000                          // multiple de 3 : chaque morceau base64 se décode seul
                var i = 0
                while (i < bytes.size) {
                    val e = minOf(i + step, bytes.size)
                    jsFetch(id, JSONObject().put("kind", "chunk").put("data", Base64.encodeToString(bytes, i, e - i, Base64.NO_WRAP)))
                    i = e
                }
            } else {
                val cs = Regex("charset=([\\w-]+)", RegexOption.IGNORE_CASE).find(ct)?.groupValues?.get(1)
                val text = try { String(bytes, charset(cs ?: "UTF-8")) } catch (_: Exception) { String(bytes, Charsets.UTF_8) }
                var i = 0
                while (i < text.length) {
                    var e = minOf(i + 200_000, text.length)
                    if (e < text.length && Character.isHighSurrogate(text[e - 1])) e--   // ne coupe pas une paire de substitution
                    jsFetch(id, JSONObject().put("kind", "chunk").put("data", text.substring(i, e)))
                    i = e
                }
            }
            jsFetch(id, JSONObject().put("kind", "end"))
        } catch (e: Exception) {
            jsFetch(id, JSONObject().put("kind", "error").put("error", e.message ?: e.javaClass.simpleName))
        }
    }

    // ───────────── Synthèse vocale Android (annonces de la télécommande) ─────────────
    // La voix du navigateur (speechSynthesis) exige un geste de l'utilisateur sur la tablette : impossible pour une
    // commande reçue de l'iPhone. Le moteur Android TextToSpeech n'a pas cette contrainte.
    private var tts: TextToSpeech? = null
    @Volatile private var ttsReady = false
    @Volatile private var ttsFailed = false
    private var pending: Pair<String, String>? = null

    private fun initTts() {
        tts = TextToSpeech(applicationContext) { status ->
            if (status != TextToSpeech.SUCCESS) { ttsFailed = true; Log.w("MGTts", "moteur vocal indisponible ($status)"); return@TextToSpeech }
            val t = tts ?: return@TextToSpeech
            t.setAudioAttributes(AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(id: String?) {}
                override fun onDone(id: String?) { speakEnded() }
                @Deprecated("API 21") override fun onError(id: String?) { speakEnded() }
            })
            ttsReady = true
            pending?.let { pending = null; speakNow(it.first, it.second) }
        }
    }

    private fun speakEnded() {
        runOnUiThread { if (::web.isInitialized) web.evaluateJavascript("window.onMGSpeakEnd&&window.onMGSpeakEnd()", null) }
    }

    private fun speakNow(text: String, lang: String): String {
        val t = tts ?: return "no-engine"
        t.setLanguage(Locale.forLanguageTag(lang.ifEmpty { "fr-FR" }))   // si la langue manque, la voix par défaut est utilisée
        val r = t.speak(text, TextToSpeech.QUEUE_ADD, null, "mg" + System.nanoTime())
        return if (r == TextToSpeech.SUCCESS) "ok" else "error:$r"
    }

    override fun onDestroy() {
        // Le service (et le serveur) continue de tourner ; on coupe seulement le lien vers cette WebView.
        SyncService.commandListener = null
        tts?.shutdown()
        super.onDestroy()
    }

    override fun onPause() { super.onPause(); web.onPause() }
    override fun onResume() { super.onResume(); web.onResume() }

    private fun immersive() {
        val c = WindowInsetsControllerCompat(window, window.decorView)
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        c.hide(WindowInsetsCompat.Type.systemBars())
    }

    /** Pont JavaScript : window.MGNative */
    inner class Bridge {
        @JavascriptInterface
        fun version(): String = "8"

        /** Applications installées qui ont une icône de lanceur : [{pkg, name, icon (PNG base64)}] */
        @JavascriptInterface
        fun apps(): String {
            val pm = packageManager
            val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val out = JSONArray()
            val seen = HashSet<String>()
            for (ri in pm.queryIntentActivities(intent, 0)) {
                val pkg = ri.activityInfo.packageName
                if (pkg == packageName || !seen.add(pkg)) continue
                val o = JSONObject()
                o.put("pkg", pkg)
                o.put("name", ri.loadLabel(pm).toString())
                try { o.put("icon", iconBase64(ri.loadIcon(pm))) } catch (_: Exception) { o.put("icon", "") }
                out.put(o)
            }
            return out.toString()
        }

        /** Ouvre l'application indiquée (nom de paquet). Retourne false si elle est absente. */
        @JavascriptInterface
        fun launch(pkg: String): Boolean {
            val i = packageManager.getLaunchIntentForPackage(pkg) ?: return false
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return try { startActivity(i); true } catch (_: Exception) { false }
        }

        // ── Serveur de synchronisation intégré (remplace Termux) ──

        /** {running, port, ip, ips[], url:"ws://IP:8080", code, requireCode, clients[], error} */
        @JavascriptInterface
        fun serverInfo(): String = SyncService.info(this@MainActivity)

        /** Redémarre le serveur (libère puis rouvre le port) et renvoie l'état. */
        @JavascriptInterface
        fun restartServer(): String { SyncService.restart(this@MainActivity); return SyncService.info(this@MainActivity) }

        /** Envoie un message JSON {"type":…,"to":…} de cette tablette vers les clients connectés. */
        @JavascriptInterface
        fun broadcast(json: String): Boolean = SyncService.instance?.hostSend(json) ?: false

        /** Nouveau code d'appairage à 6 chiffres (les clients déjà connectés restent connectés). */
        @JavascriptInterface
        fun regenerateCode(): String = SyncService.regenerateCode(this@MainActivity)

        /** true = le code est exigé des appareils du réseau (recommandé). */
        @JavascriptInterface
        fun setRequireCode(on: Boolean) = SyncService.setRequireCode(this@MainActivity, on)

        /** 200 dernières lignes du journal du serveur. */
        @JavascriptInterface
        fun syncLog(): String = SyncService.logLines()

        /** Annonce vocale par le moteur Android : "ok", "no-engine" ou "error:…". Fin signalée par window.onMGSpeakEnd(). */
        @JavascriptInterface
        fun speak(text: String, lang: String): String {
            val t = text.take(300)
            if (ttsFailed) return "no-engine"
            if (!ttsReady) { pending = t to lang; return "ok" }   // moteur en cours d'initialisation : dit dès qu'il est prêt
            return speakNow(t, lang)
        }

        /** Récupère une adresse http(s) sans restriction CORS. Résultat : window.onMGFetch(id, json) (head, chunk…, end | error). */
        @JavascriptInterface
        fun fetchStart(id: String, url: String, opts: String) {
            if (currentHost != pageHost) { jsFetch(id, JSONObject().put("kind", "error").put("error", "page non autorisée")); return }
            netPool.execute { doFetch(id, url, opts) }
        }

        /** Batterie de la tablette : {"level":0-100,"charging":true|false} */
        @JavascriptInterface
        fun battery(): String {
            val i = this@MainActivity.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return "{}"
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            val st = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val o = JSONObject()
            o.put("level", if (level >= 0 && scale > 0) level * 100 / scale else JSONObject.NULL)
            o.put("charging", st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL)
            return o.toString()
        }

        /** Volume système (flux média) en pourcentage, 0-100. */
        @JavascriptInterface
        fun systemVolume(): Int {
            val am = this@MainActivity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            return if (max > 0) am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / max else 0
        }

        /** Règle le volume système (flux média) : pct entre 0 et 100. */
        @JavascriptInterface
        fun setSystemVolume(pct: Int): Boolean = try {
            val am = this@MainActivity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            am.setStreamVolume(AudioManager.STREAM_MUSIC, Math.round(pct.coerceIn(0, 100) * max / 100f), 0)
            true
        } catch (_: Exception) { false }

        /** Interrompt les annonces en cours. */
        @JavascriptInterface
        fun stopSpeak() { tts?.stop() }

        /**
         * « Éteint » l'écran : verrouille la tablette (veille). Android n'autorise pas une application
         * à éteindre complètement la tablette. Retourne "ok", "admin" (autorisation à donner sur la
         * tablette, l'écran de demande s'ouvre) ou "erreur".
         */
        @JavascriptInterface
        fun sleepScreen(): String = try {
            val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as android.app.admin.DevicePolicyManager
            val cn = android.content.ComponentName(this@MainActivity, AdminReceiver::class.java)
            if (dpm.isAdminActive(cn)) { dpm.lockNow(); "ok" }
            else {
                runOnUiThread {
                    try {
                        startActivity(Intent(android.app.admin.DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                            .putExtra(android.app.admin.DevicePolicyManager.EXTRA_DEVICE_ADMIN, cn)
                            .putExtra(android.app.admin.DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                                "Permet à MG Remote de verrouiller l'écran de la tablette. Aucune autre autorisation n'est demandée."))
                    } catch (_: Exception) {}
                }
                "admin"
            }
        } catch (_: Exception) { "erreur" }

        /** Vrai si l'autorisation de verrouiller l'écran est déjà donnée. */
        @JavascriptInterface
        fun sleepReady(): Boolean = try {
            (getSystemService(Context.DEVICE_POLICY_SERVICE) as android.app.admin.DevicePolicyManager)
                .isAdminActive(android.content.ComponentName(this@MainActivity, AdminReceiver::class.java))
        } catch (_: Exception) { false }

        /** Ouvre les réglages Android (Wi-Fi, Bluetooth, etc.). */
        @JavascriptInterface
        fun openSettings(): Boolean = try {
            startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true
        } catch (_: Exception) { false }
    }

    private fun iconBase64(d: android.graphics.drawable.Drawable): String {
        val size = 96
        val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        d.setBounds(0, 0, size, size)
        d.draw(canvas)
        val bos = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.PNG, 90, bos)
        return Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP)
    }
}
