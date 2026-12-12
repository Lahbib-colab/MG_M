/*
 * MG Divertissement — écouteur des commandes du serveur natif (APK Android)
 * ------------------------------------------------------------------------
 * Chargé par index.html après sync.js. Ne fait rien hors de l'APK (MGNative absent) : la version Chrome n'est pas modifiée.
 *
 * L'APK appelle :  window.onMGCommand("<json>")
 * Le JSON reçu a la forme  {"type":"playback","action":"seek","positionMs":93000,"from":"remote","ts":1734000000000}
 *
 * Messages gérés
 *   playback   {"action":"play"|"pause"|"next"|"prev"|"seek", "positionMs": 93000}
 *   alert      {"kind":"announce"|"seatbelt"|"chime", "text":"…", "lang":"fr-FR"}
 *   volume     {"value":0..100}   (volume système de la tablette)
 *   permission {"grant": true|false}          true = autoriser le contenu, false = le bloquer
 *   presence   (informatif) liste des appareils connectés
 */
(function () {
  "use strict";
  // Hors APK, ou APK ancien (pont v2 sans serveur intégré) : rien à faire, l'application reste inchangée.
  const N = window.MGNative;
  if (!N || typeof N.broadcast !== "function" || typeof N.serverInfo !== "function") return;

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
        case "next":
        case "prev": {
          // Piste suivante / précédente : les boutons de la barre du bas (musique). Sans média, rien n'est fait.
          const b = document.getElementById(m.action === "next" ? "tNext" : "tPrev");
          if (b && !b.disabled) b.click(); else log(m.action, "indisponible (aucune piste chargée)");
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
      if (m.kind === "chime") { try { if (typeof sfx !== "undefined") sfx.chime2(); } catch (_) {} return; }  // simple carillon, sans voix
      const texts = { seatbelt: "Veuillez attacher votre ceinture de sécurité." };
      const text = String(m.text || texts[m.kind] || "").slice(0, 300);
      if (!text) return;
      const r = await exec({ cmd: "tts", text, lang: m.lang || "fr-FR" }); // voix + bandeau + baisse du volume du média
      if (!r.ok) log("annonce refusée :", r.error);
    },

    /* ── volume : {"type":"volume","value":0..100}. Volume SYSTÈME de la tablette (celui des haut-parleurs / de la sortie audio) si le pont le permet. ── */
    async volume(m) {
      const v = Math.max(0, Math.min(100, Math.round(Number(m.value))));
      if (!isFinite(v)) return;
      if (typeof N.setSystemVolume === "function") { try { N.setSystemVolume(v); } catch (e) { log("volume système refusé", e); } }
      else await exec({ cmd: "volume", value: v });   // repli : volume de l'application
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
    Promise.resolve().then(() => h(m)).catch((e) => log("échec", m.type, e)).then(() => { if (m.type !== "presence") setTimeout(pushState, 350); });
  };

  /* ── état de la tablette publié toutes les 2 s (et juste après une commande) : lecteur, batterie, volume, verrou ── */
  function snapshot() {
    const el = activeMedia(), h = host();
    let base = {}, locked = false;
    try { if (h && h.state) { const st = h.state(); base = st.snap || {}; locked = !!st.locked; } } catch (_) {}
    const st = { type: "state", to: "all", playing: !!el && !el.paused && !el.ended, positionMs: 0, durationMs: null, media: base.media || "", locked };
    if (el) { st.positionMs = Math.round(el.currentTime * 1000); if (isFinite(el.duration)) st.durationMs = Math.round(el.duration * 1000); }
    // batterie : Android natif (fiable), sinon API du navigateur
    let bat = null;
    try { if (typeof N.battery === "function") bat = JSON.parse(N.battery()); } catch (_) {}
    if (bat && typeof bat.level === "number") { st.battery = bat.level; st.charging = !!bat.charging; }
    else { if (base.battery != null) st.battery = base.battery; if (base.charging != null) st.charging = base.charging; }
    // volume : système si disponible, sinon celui de l'application
    try { if (typeof N.systemVolume === "function") st.volume = N.systemVolume(); else if (base.volume != null) st.volume = base.volume; } catch (_) {}
    return st;
  }
  function pushState() { try { N.broadcast(JSON.stringify(snapshot())); } catch (_) {} }
  setInterval(pushState, 2000);
  window.mgPushState = pushState;

  /* ── affichage de l'adresse à saisir sur l'iPhone ── */
  window.mgServerInfo = () => { try { return JSON.parse(N.serverInfo()); } catch (_) { return null; } };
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
