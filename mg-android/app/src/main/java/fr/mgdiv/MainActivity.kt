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

        web.webViewClient = object : WebViewClient() {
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
        fun version(): String = "6"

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
