/*
 * MG Divertissement — écouteur des commandes du serveur natif (APK Android)
 * ------------------------------------------------------------------------
 * EXEMPLE À INTÉGRER dans l'application web (https://lahbib-colab.github.io/MG_M/), par exemple
 * dans un <script src="native-listener.js"></script> placé APRÈS le script principal de index.html.
 * Il ne fait rien hors de l'APK (MGNative absent) : la version Chrome n'est pas modifiée.
 *
 * L'APK appelle :  window.onMGCommand("<json>")
 * Le JSON reçu a la forme  {"type":"playback","action":"seek","positionMs":93000,"from":"remote","ts":1734000000000}
 *
 * Messages gérés
 *   playback   {"action":"play"|"pause"|"seek", "positionMs": 93000}
 *   alert      {"kind":"announce"|"seatbelt", "text":"…", "lang":"fr-FR"}
 *   permission {"grant": true|false}          true = autoriser le contenu, false = le bloquer
 *   presence   (informatif) liste des appareils connectés
 */
(function () {
  "use strict";
  if (!window.MGNative) return; // hors APK : rien à faire

  const log = (...a) => { try { console.log("[MGNative]", ...a); } catch (_) {} };

  /* Réutilise l'hôte de télécommande déjà présent dans l'application (lecture, verrou, annonces vocales). */
  const host = () => window.MGRemoteHost || null;
  const exec = (m) => new Promise((resolve) => {
    const h = host();
    if (!h) return resolve({ ok: false, error: "MGRemoteHost absent" });
    try { h.exec(m, (ok, error) => resolve({ ok: !!ok, error })); }
    catch (e) { resolve({ ok: false, error: String(e) }); }
  });

  /* Lecteur actif : la vidéo si elle a une source, sinon l'audio. Adaptez ce sélecteur si besoin. */
  function activeMedia() {
    const els = Array.from(document.querySelectorAll("video,audio")).filter((e) => e.getAttribute("src") || e.currentSrc);
    return els.find((e) => e.tagName === "VIDEO" && !e.paused) || els.find((e) => !e.paused) || els[0] || null;
  }

  const handlers = {
    /* ── lecture ── */
    async playback(m) {
      switch (m.action) {
        case "play":
        case "pause": {
          // MGRemoteHost gère le blocage de contenu et les erreurs (« rien à lire », « contenu bloqué »).
          const r = await exec({ cmd: "sync", action: m.action });
          if (!r.ok) log("playback", m.action, "refusé :", r.error);
          return;
        }
        case "seek": {
          const el = activeMedia();
          const ms = Number(m.positionMs);
          if (!el || !isFinite(ms) || ms < 0) return log("seek ignoré", m);
          // Compense le trajet réseau si le message est daté (horloges des appareils non synchronisées : à utiliser avec prudence).
          el.currentTime = Math.min(ms / 1000, isFinite(el.duration) ? el.duration : ms / 1000);
          return;
        }
        default: log("action playback inconnue :", m.action);
      }
    },

    /* ── annonces / sécurité ── */
    async alert(m) {
      const texts = { seatbelt: "Veuillez attacher votre ceinture de sécurité." };
      const text = String(m.text || texts[m.kind] || "").slice(0, 300);
      if (!text) return;
      const r = await exec({ cmd: "tts", text, lang: m.lang || "fr-FR" }); // voix + bandeau + baisse du volume du média
      if (!r.ok) log("annonce refusée :", r.error);
    },

    /* ── permission de contenu (contrôle parental / verrouillage) ── */
    async permission(m) {
      await exec({ cmd: m.grant ? "unlock" : "lock" });
    },

    /* ── informatif ── */
    presence(m) { window.dispatchEvent(new CustomEvent("mg-presence", { detail: m.clients || [] })); },
    welcome() {}, ack() {}, pong() {}, error(m) { log("erreur serveur :", m.error); },
  };

  /* Point d'entrée appelé par l'APK. Ne lève jamais d'exception vers le code natif. */
  window.onMGCommand = function (raw) {
    let m;
    try { m = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { return log("JSON invalide", e); }
    if (!m || typeof m.type !== "string") return;
    const h = handlers[m.type];
    if (!h) return log("type inconnu :", m.type);
    Promise.resolve().then(() => h(m)).catch((e) => log("échec", m.type, e));
  };

  /* ── envoi vers les autres appareils (iPhone, tablette 2) : état du lecteur toutes les 2 s ── */
  function pushState() {
    const el = activeMedia();
    const st = el
      ? { type: "state", to: "all", playing: !el.paused && !el.ended, positionMs: Math.round(el.currentTime * 1000), durationMs: isFinite(el.duration) ? Math.round(el.duration * 1000) : null }
      : { type: "state", to: "all", playing: false, positionMs: 0, durationMs: null };
    try { window.MGNative.broadcast(JSON.stringify(st)); } catch (_) {}
  }
  setInterval(pushState, 2000);

  /* ── affichage de l'adresse à saisir sur l'iPhone ── */
  window.mgServerInfo = () => { try { return JSON.parse(window.MGNative.serverInfo()); } catch (_) { return null; } };
  log("écouteur actif", window.mgServerInfo());
})();

/*
 * ── Tablette 2 (autre APK / autre navigateur) : client du serveur de la tablette 1 ──────────────
 *
 *   const info = { ip: "192.168.43.1", code: "123456" };               // affichés sur la tablette 1 (serverInfo)
 *   const ws = new WebSocket(`ws://${info.ip}:8080`);
 *   ws.onopen    = () => ws.send(JSON.stringify({ type: "hello", role: "tablet2", name: "Lenovo 2", code: info.code }));
 *   ws.onmessage = (e) => window.onMGCommand(e.data);                 // même gestionnaire que sur la tablette 1
 *   ws.onclose   = () => setTimeout(reconnect, 2000);                 // reconnexion automatique (à écrire : backoff)
 */
