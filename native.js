/*
 * MG Divertissement — écouteur des commandes du serveur natif (APK Android)
 * ------------------------------------------------------------------------
 * Chargé par index.html après sync.js. Ne fait rien hors de l'APK (MGNative absent) : la version Chrome n'est pas modifiée.
 *
 * L'APK appelle :  window.onMGCommand("<json>")
 * Le JSON reçu a la forme  {"type":"playback","action":"seek","positionMs":93000,"from":"remote","ts":1734000000000}
 *
 * Messages gérés
 *   playback   {"action":"play"|"pause"|"stop"|"next"|"prev"|"seek", "positionMs": 93000}
 *   alert      {"kind":"announce"|"seatbelt"|"chime", "text":"…", "lang":"fr-FR"}
 *   volume     {"value":0..100}   (volume système de la tablette)
 *   library    {"action":"list","cat":"films|musique|tv"}  →  messages library {cat,total,offset,items[{id,title,sub}]}
 *              {"action":"play","cat","id"}               →  message library {action:"played",ok,error}
 *              {"action":"addLinks","urls":[…]}           →  library {action:"addProgress",text} puis {action:"added",ok,n,dup,total,titles,bad,check,error}
 *   nav        {"to":"home|films|musique|livres|photos|jeux|tv|apps"}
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
    // La vidéo réellement affichée (lecteur ouvert) passe avant les éléments cachés (vignettes, aperçus).
    const ov = document.getElementById("ovV"), shown = ov && ov.classList.contains("on") ? els.find((e) => e.tagName === "VIDEO" && ov.contains(e)) : null;
    if (shown) return shown;
    return els.find((e) => e.tagName === "VIDEO" && !e.paused) || els.find((e) => !e.paused) || els[0] || null;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reply = (o) => { try { N.broadcast(JSON.stringify(Object.assign({ to: "remote" }, o))); } catch (_) {} };

  /* ── bibliothèque : liste des films / musiques / chaînes TV de la tablette, lecture sur ordre de l'iPhone ── */
  const LIB_CATS = ["films", "musique", "tv"];
  async function libItems(cat) {
    if (cat === "tv") {
      const a = typeof tvAll === "function" ? tvAll() : [];
      return a.map((c) => ({ id: String(c.id), title: c.name || "Chaîne", sub: c.group || "" }));
    }
    let l = await dbAll(cat);
    l.sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }));
    l = l.filter((x) => (typeof vis === "function" ? vis(x) : true));   // profil enfant : seulement les contenus autorisés
    try { if (typeof thumbMap === "function") await thumbMap(); } catch (_) {}   // titres / artistes déjà connus
    return l.map((it) => {
      const meta = (typeof META_CACHE !== "undefined" && META_CACHE.get(it.id)) || {};
      const o = { id: it.id, title: String(typeof titleOf === "function" ? titleOf(it) : it.name).slice(0, 120), sub: String(meta.artist || "").slice(0, 80) };
      if (cat === "films" && it.genre) o.g = String(it.genre).slice(0, 30);
      return o;
    });
  }
  async function libList(m) {
    if (!LIB_CATS.includes(m.cat) || typeof dbAll !== "function") return reply({ type: "library", action: "list", cat: m.cat, reqId: m.reqId, ok: false, error: "catégorie indisponible" });
    const items = (await libItems(m.cat)).slice(0, 2000), total = items.length, CH = 50;
    if (!total) return reply({ type: "library", cat: m.cat, reqId: m.reqId, total: 0, offset: 0, items: [] });
    for (let off = 0; off < total; off += CH) {     // morceaux de 50 : chaque message reste très en dessous de 64 Ko
      reply({ type: "library", cat: m.cat, reqId: m.reqId, total, offset: off, items: items.slice(off, off + CH) });
      await sleep(30);
    }
  }
  /* Liens envoyés depuis la remote : la tablette les analyse (titre, jaquette, serveur vidéo) et les ajoute à Films & Séries, prêts à lancer. */
  let addBusy = false;
  async function libAddLinks(m) {
    const out = { type: "library", action: "added", reqId: m.reqId, ok: false, n: 0, dup: 0, total: 0, titles: [], bad: [], check: 0, error: "" };
    try {
      if (addBusy) throw new Error("un ajout est déjà en cours sur la tablette");
      if (typeof REMLOCK !== "undefined" && REMLOCK) throw new Error("contenu bloqué : touchez « Autoriser »");
      if (typeof mgImportLinks !== "function") throw new Error("mettez la page de la tablette à jour (build 68 ou plus)");
      const urls = (Array.isArray(m.urls) ? m.urls : []).map(String).slice(0, 20);
      if (!urls.length) throw new Error("aucun lien reçu");
      addBusy = true;
      let last = 0;
      const r = await mgImportLinks(urls, (t) => { const now = Date.now(); if (now - last > 700) { last = now; reply({ type: "library", action: "addProgress", reqId: m.reqId, text: String(t).slice(0, 120) }); } });
      Object.assign(out, r, { ok: true });
      if (!r.n && !r.dup) out.error = "aucune vidéo trouvée dans ces liens";
    } catch (e) { out.error = String((e && e.message) || e); }
    finally { addBusy = false; }
    reply(out);
  }
  /* ───────── Réception de fichiers envoyés par la remote : musique, livres ePub, photos ─────────
     upload/begin {id,cat,name,mime,size,chunks} → upload/ready ; upload/chunk {id,seq,data(base64)} → upload/ack ;
     upload/end {id} → upload/done {ok,title,dup,error}. Un seul envoi à la fois, 80 Mo maximum par fichier. */
  const UP = { cur: null, max: 80 * 1024 * 1024 };
  const AUDIO_RE = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav)$/i, IMG_RE = /\.(jpe?g|png|gif|webp|heic)$/i;
  const MIME = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", wav: "audio/wav", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", epub: "application/epub+zip" };
  const cleanName = (n) => String(n || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  const extOf = (n) => (String(n).match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();
  function checkKind(cat, name) {
    if (cat === "musique") return AUDIO_RE.test(name) ? "" : "format audio non pris en charge (mp3, m4a, aac, ogg, flac, wav)";
    if (cat === "livres") return /\.epub$/i.test(name) ? "" : "seuls les livres ePub (.epub) sont acceptés";
    if (cat === "photos") return /\.(jpe?g|png|gif|webp)$/i.test(name) ? "" : "photos acceptées : jpeg, jpg, png";
    return "catégorie inconnue";
  }
  async function ingest(cat, name, blob) {
    const type = MIME[extOf(name)] || blob.type || "application/octet-stream";
    const file = new File([blob], name, { type });
    const have = (await dbAll(cat)).find((i) => i.name === name && i.blob && i.blob.size === file.size);
    if (have) return { dup: true, title: name };
    if (cat === "livres") {
      let info;
      try { info = await readEpub(file); } catch (e) { throw new Error(e && e.drm ? "livre protégé (DRM), non lisible" : "fichier ePub illisible"); }
      const id = await dbPut({ cat: "livres", name, blob: file, type: "application/epub+zip" });
      await saveBookMeta(id, info);
      return { title: String(info.title || name).slice(0, 80) };
    }
    if (cat === "musique") {
      const id = await dbPut({ cat: "musique", name, blob: file, type });
      try { await extractAudio(id, file, null, name); } catch (_) {}
      return { title: name.replace(/\.[^.]+$/, "") };
    }
    await dbPut({ cat: "photos", name, blob: file, type });
    return { title: name };
  }
  /* ───────── Conversion en mp3 (encodeur LAME, lamejs) : décodage par le navigateur de la tablette, puis encodage par blocs avec progression ───────── */
  const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
  const MAX_CONVERT_SEC = 20 * 60;
  async function loadLame() {
    if (window.lamejs && window.lamejs.Mp3Encoder) return;
    await new Promise((ok, ko) => { const s = document.createElement("script"); s.src = "lame.min.js"; s.onload = ok; s.onerror = () => ko(new Error("encodeur mp3 indisponible : mettez la page de la tablette à jour")); document.head.appendChild(s); });
    if (!window.lamejs || !window.lamejs.Mp3Encoder) throw new Error("encodeur mp3 indisponible");
  }
  async function toMp3(file, kbps, onPct) {
    kbps = [96, 128, 160, 192, 256, 320].includes(Number(kbps)) ? Number(kbps) : 192;
    await loadLame();
    onPct(0, "Lecture du fichier");
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error("décodage audio indisponible sur cette tablette");
    const ctx = new AC();
    let buf;
    try { buf = await ctx.decodeAudioData(await file.arrayBuffer()); }
    catch (_) { throw new Error("format audio non décodable par la tablette"); }
    finally { try { ctx.close(); } catch (_) {} }
    if (buf.duration > MAX_CONVERT_SEC) throw new Error("morceau trop long pour la conversion (20 min maximum)");
    let chans = Math.min(2, buf.numberOfChannels), rate = buf.sampleRate, L = buf.getChannelData(0), R = chans > 1 ? buf.getChannelData(1) : null;
    if (!MP3_RATES.includes(rate)) {   // fréquences rares (96 kHz…) : rééchantillonnage à 44,1 kHz
      onPct(2, "Rééchantillonnage");
      const off = new OfflineAudioContext(chans, Math.ceil(buf.duration * 44100), 44100), src = off.createBufferSource();
      src.buffer = buf; src.connect(off.destination); src.start();
      const rb = await off.startRendering(); rate = 44100; L = rb.getChannelData(0); R = chans > 1 ? rb.getChannelData(1) : null;
    }
    const enc = new window.lamejs.Mp3Encoder(chans, rate, kbps), parts = [], total = L.length, STEP = 1152 * 16;
    const i16 = (f, a, b) => { const o = new Int16Array(b - a); for (let i = a; i < b; i++) { const v = Math.max(-1, Math.min(1, f[i])); o[i - a] = v < 0 ? v * 32768 : v * 32767; } return o; };
    let lastYield = Date.now();
    for (let p = 0; p < total; p += STEP) {
      const e = Math.min(total, p + STEP), l = i16(L, p, e), d = chans > 1 ? enc.encodeBuffer(l, i16(R, p, e)) : enc.encodeBuffer(l);
      if (d.length) parts.push(new Uint8Array(d));
      if (Date.now() - lastYield > 120) { onPct(5 + Math.round(90 * e / total), "Conversion"); await new Promise((r) => setTimeout(r, 0)); lastYield = Date.now(); }
    }
    const tail = enc.flush(); if (tail.length) parts.push(new Uint8Array(tail));
    onPct(98, "Finalisation");
    return new Blob(parts, { type: "audio/mpeg" });
  }
  /* Convertit en mp3 si besoin (musique, format différent de mp3) ; garde les étiquettes (titre, artiste, pochette) du fichier d'origine. */
  async function ingestAudio(name, blob, o, onPct) {
    if (!(o && o.convert) || /\.mp3$/i.test(name)) return ingest("musique", name, blob);
    const mp3 = await toMp3(new File([blob], name), o.kbps, onPct);
    const out = name.replace(/\.[^.]+$/, "") + ".mp3";
    const have = (await dbAll("musique")).find((i) => i.name === out && i.blob && i.blob.size === mp3.size);
    if (have) return { dup: true, title: out };
    const file = new File([mp3], out, { type: "audio/mpeg" });
    const id = await dbPut({ cat: "musique", name: out, blob: file, type: "audio/mpeg" });
    try { await extractAudio(id, new File([blob], name, { type: MIME[extOf(name)] || blob.type }), null, out); } catch (_) {}
    return { title: out.replace(/\.[^.]+$/, ""), converted: true };
  }
  function refreshLib(cat) { try { if (typeof renderLib === "function" && document.getElementById("v-lib").classList.contains("on")) renderLib(); if (typeof counts === "function") counts(); } catch (_) {} }
  async function recvUpload(m) {
    const r = (o) => reply(Object.assign({ type: "upload", id: m.id }, o));
    try {
      if (m.action === "begin") {
        if (typeof REMLOCK !== "undefined" && REMLOCK) throw new Error("contenu bloqué : touchez « Autoriser » sur la tablette");
        if (typeof dbPut !== "function") throw new Error("mettez la page de la tablette à jour");
        if (UP.cur && Date.now() - UP.cur.t < 60000) throw new Error("un envoi est déjà en cours");
        const name = cleanName(m.name), cat = String(m.cat), size = Number(m.size) || 0, chunks = Number(m.chunks) || 0;
        const bad = checkKind(cat, name); if (bad) throw new Error(bad);
        if (size <= 0 || size > UP.max) throw new Error("fichier trop volumineux (80 Mo maximum)");
        if (chunks <= 0 || chunks > 2000) throw new Error("envoi invalide");
        UP.cur = { id: m.id, cat, name, size, chunks, parts: [], got: 0, t: Date.now(), convert: !!m.convert && cat === "musique", kbps: m.kbps };
        return r({ action: "ready" });
      }
      const u = UP.cur;
      if (!u || u.id !== m.id) throw new Error("envoi inconnu : recommencez");
      u.t = Date.now();
      if (m.action === "chunk") {
        if (m.seq !== u.parts.length) throw new Error("morceau manquant");
        const bin = atob(String(m.data || "")), a = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        u.parts.push(a); u.got += a.length;
        if (u.got > u.size + 4) throw new Error("taille dépassée");
        return r({ action: "ack", seq: m.seq });
      }
      if (m.action === "end") {
        u.t = Date.now() + 900000;   // conversion en cours : pas de nouvel envoi avant la fin
        if (u.got !== u.size || u.parts.length !== u.chunks) throw new Error("fichier incomplet (" + u.got + " / " + u.size + " octets)");
        const blob = new Blob(u.parts);
        let lastP = 0;
        const res = u.cat === "musique"
          ? await ingestAudio(u.name, blob, u, (pct, text) => { const n = Date.now(); if (n - lastP > 350 || pct >= 98) { lastP = n; r({ action: "convert", pct, text }); } })
          : await ingest(u.cat, u.name, blob);
        refreshLib(u.cat);
        UP.cur = null;
        return r({ action: "done", ok: true, dup: !!res.dup, title: res.title, converted: !!res.converted });
      }
      throw new Error("action inconnue");
    } catch (e) {
      if (UP.cur && UP.cur.id === m.id) UP.cur = null;
      r({ action: m.action === "end" ? "done" : "error", ok: false, error: String((e && e.message) || e) });
    }
  }
  /* Liens directs vers un fichier audio : la tablette le télécharge et l'ajoute à Musique (pas de conversion : les pages web comme YouTube ne sont pas prises en charge). */
  async function libAddAudio(m) {
    const out = { type: "library", action: "added", reqId: m.reqId, ok: false, n: 0, dup: 0, total: 0, titles: [], bad: [], check: 0, error: "" };
    try {
      if (addBusy) throw new Error("un ajout est déjà en cours sur la tablette");
      if (typeof REMLOCK !== "undefined" && REMLOCK) throw new Error("contenu bloqué : touchez « Autoriser »");
      const urls = (Array.isArray(m.urls) ? m.urls : []).map(String).filter((u) => /^https?:\/\/\S{4,2000}$/i.test(u)).slice(0, 10);
      if (!urls.length) throw new Error("aucun lien reçu");
      addBusy = true; out.total = urls.length; let lastPr = 0;
      for (let k = 0; k < urls.length; k++) {
        const u = urls[k], host = (() => { try { return new URL(u).hostname; } catch (_) { return "lien"; } })();
        reply({ type: "library", action: "addProgress", reqId: m.reqId, text: "Téléchargement " + (k + 1) + " / " + urls.length + " : " + host });
        try {
          if (/(^|\.)(soundcloud\.com|snd\.sc)$/i.test(host)) {
            if (typeof addSoundCloud !== "function") throw new Error("mettez la page de la tablette à jour");
            const sc = await addSoundCloud([u]); out.n += sc.n; out.dup += sc.dup; out.titles.push(...sc.titles); out.bad.push(...sc.bad);
            continue;
          }
          if (/youtu\.?be|dailymotion|vimeo|spotify|deezer/i.test(host)) throw new Error("page web, pas un fichier audio");
          const r = await MGP.fetchBlob(u, { timeout: 180000 });
          const b = r.data, ct = String(b.type || "");
          let name = cleanName(decodeURIComponent((new URL(u).pathname.split("/").pop() || "")));
          if (!AUDIO_RE.test(name)) { const e = { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/flac": "flac", "audio/wav": "wav", "audio/x-wav": "wav" }[ct.split(";")[0]]; if (!e) throw new Error("ce n'est pas un fichier audio direct"); name = (name.replace(/\.[^.]*$/, "") || "Morceau " + Date.now()) + "." + e; }
          if (b.size > UP.max) throw new Error("fichier trop volumineux (80 Mo maximum)");
          const res = await ingestAudio(name, b, m, (pct, text) => { const n = Date.now(); if (n - lastPr > 500) { lastPr = n; reply({ type: "library", action: "addProgress", reqId: m.reqId, text: text + " " + pct + " % : " + name.slice(0, 40) }); } });
          if (res.dup) out.dup++; else { out.n++; out.titles.push(res.title); }
        } catch (e) { let t = String((e && e.message) || e); if (/image/i.test(t)) t = "ce n'est pas un fichier audio direct"; out.bad.push(host + " : " + t.slice(0, 60)); }
      }
      refreshLib("musique");
      out.ok = true;
      if (!out.n && !out.dup) out.error = "aucun fichier audio ajouté";
    } catch (e) { out.error = String((e && e.message) || e); }
    finally { addBusy = false; }
    reply(out);
  }
  async function libPlay(m) {
    const out = { type: "library", action: "played", cat: m.cat, id: m.id, reqId: m.reqId, ok: false, error: "" };
    try {
      if (typeof REMLOCK !== "undefined" && REMLOCK) throw new Error("contenu bloqué : touchez « Autoriser »");
      if (m.cat === "tv") {
        const c = (typeof tvAll === "function" ? tvAll() : []).find((x) => String(x.id) === String(m.id));
        if (!c) throw new Error("chaîne introuvable");
        window.open("tv"); await sleep(500); tvPlay(c);
      } else {
        if (!LIB_CATS.includes(m.cat)) throw new Error("catégorie inconnue");
        const it = (await dbAll(m.cat)).find((x) => String(x.id) === String(m.id));
        if (!it || (typeof vis === "function" && !vis(it))) throw new Error("fichier introuvable");
        openItem(it);
      }
      await sleep(900);
      const el = activeMedia();
      out.ok = true;
      if (!el || el.paused) out.error = "lecture non démarrée : touchez une fois l'écran de la tablette";
    } catch (e) { out.error = String((e && e.message) || e); }
    reply(out);
  }

  /* Section affichée sur la tablette : home, films, musique, tv, livres, photos, jeux, apps. */
  function currentSection() {
    const v = document.querySelector(".view.on"), id = v ? v.id : "";
    if (id === "v-games") return "jeux";
    if (id === "v-apps") return "apps";
    if (id === "v-lib" && typeof cat !== "undefined") return String(cat);
    return "home";
  }
  const tvActive = () => { try { const sp = document.getElementById("tvSplit"); return !!sp && sp.classList.contains("on") && typeof TV !== "undefined" && !!TV.cur; } catch (_) { return false; } };
  const handlers = {
    /* ── bibliothèque ── */
    async library(m) { if (m.action === "play") return libPlay(m); if (m.action === "addLinks") return libAddLinks(m); if (m.action === "addAudioLinks") return libAddAudio(m); return libList(m); },
    async upload(m) { return recvUpload(m); },

    /* ── radio : lecture d'une station par son nom (liste Radio France, sinon annuaire en ligne) ── */
    async radio(m) {
      const r = await exec({ cmd: "radio", op: m.op === "stop" ? "stop" : "play", name: String(m.name || "").slice(0, 80) });
      reply({ type: "radio", action: "played", ok: r.ok, error: r.error || "" });
    },

    /* ── navigation dans les menus de la tablette ── */
    async nav(m) {
      const to = String(m.to || "");
      // Un lecteur vidéo ouvert recouvre tout l'écran : on le ferme pour que le menu demandé soit visible.
      const ov = document.getElementById("ovV");
      if (ov && ov.classList.contains("on")) { const x = ov.querySelector("[data-ovx]"); if (x) x.click(); await sleep(250); }
      if (to === "home") { const b = document.getElementById("btnHome"); if (b) b.click(); return; }
      if (["films", "musique", "livres", "photos", "jeux", "tv", "apps"].includes(to) && typeof window.open === "function") window.open(to, true, true);
    },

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
        case "stop": {
          // Arrête la lecture et ferme le lecteur vidéo.
          document.querySelectorAll("video,audio").forEach((e) => { try { e.pause(); } catch (_) {} });
          const ov = document.getElementById("ovV");
          if (ov && ov.classList.contains("on")) { const x = ov.querySelector("[data-ovx]"); if (x) x.click(); }
          return;
        }
        case "next":
        case "prev": {
          // Chaînes TV : zapping. Sinon piste suivante / précédente : les boutons de la barre du bas (musique).
          if (tvActive() && typeof tvZap === "function") { tvZap(m.action === "next" ? 1 : -1); return; }
          const b = document.getElementById(m.action === "next" ? "tNext" : "tPrev");
          if (b && !b.disabled) { b.click(); return; }
          // Film en cours : film suivant / précédent de la liste (même ordre que la bibliothèque de la remote).
          const v = activeMedia();
          if (v && v.tagName === "VIDEO" && typeof curFilm !== "undefined" && curFilm && typeof dbAll === "function") {
            const items = await libItems("films"), i = items.findIndex((x) => String(x.id) === String(curFilm.id));
            if (i >= 0 && items.length > 1) {
              const j = (i + (m.action === "next" ? 1 : -1) + items.length) % items.length;
              await libPlay({ cat: "films", id: items[j].id, reqId: "nav" });
              return;
            }
          }
          log(m.action, "indisponible (aucune piste ni film suivant)");
          return;
        }
        case "fullscreen": {   // plein écran du lecteur TV / vidéo (bascule)
          if (tvActive() && typeof tvFs === "function") { await tvFs(); return; }
          const b = document.getElementById("fsBtn"); if (b && b.offsetParent !== null) b.click(); else log("plein écran indisponible");
          return;
        }
        case "skip": {   // avance / recul relatif : {"deltaMs": ±10000}, calculé ici sur la vraie position (pas de décalage dû au réseau)
          const el = activeMedia(), d = Number(m.deltaMs);
          if (!el || !isFinite(d) || (isFinite(el.duration) === false && d > 0 && el.currentTime === 0)) return log("skip ignoré", m);
          const dur = isFinite(el.duration) ? el.duration : Infinity;
          el.currentTime = Math.max(0, Math.min(dur - 0.5, el.currentTime + d / 1000));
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

    /* ── profil : {"type":"profile","action":"kids"} bascule sur le profil enfant ; {"action":"adult","pin":"1234"} revient au profil adulte (code vérifié ici) ── */
    async profile(m) {
      const out = { type: "profile", action: "result", op: m.action, reqId: m.reqId, ok: false, error: "", kids: false };
      try {
        if (typeof PROF === "undefined" || typeof switchProfile !== "function") throw new Error("mettez la page de la tablette à jour (build 70 ou plus)");
        const kidsNow = typeof isKids === "function" && isKids();
        if (m.action === "kids") {
          if (!kidsNow) { const k = PROF.find((x) => x.kids); if (!k) throw new Error("aucun profil enfant : créez-en un dans les réglages"); await switchProfile(k.id, true); }
        } else if (m.action === "adult") {
          if (kidsNow) {
            if (Date.now() < (typeof unlockUntil !== "undefined" ? unlockUntil : 0)) throw new Error("trop d'essais : patientez une minute");
            const pin = typeof cfg === "function" ? cfg("pin") : "";
            if (pin && String(m.pin || "") !== String(pin)) { try { if (++unlockFail >= 5) { unlockFail = 0; unlockUntil = Date.now() + 60000; } } catch (_) {} throw new Error("code incorrect"); }
            const lastId = (window.LS && LS.get("mg.lastAdult", "")) || "";
            const a = PROF.find((x) => x.id === lastId && !x.kids) || PROF.find((x) => !x.kids);
            if (!a) throw new Error("aucun profil adulte");
            await switchProfile(a.id, true);
          }
        } else throw new Error("action inconnue");
        out.ok = true;
      } catch (e) { out.error = String((e && e.message) || e); }
      out.kids = typeof isKids === "function" && isKids();
      reply(out);
    },

    /* ── alimentation : {"type":"power","action":"sleep"} stoppe la lecture et verrouille l'écran de la tablette ── */
    async power(m) {
      const out = { type: "profile", action: "result", op: "power", reqId: m.reqId, ok: false, error: "", kids: typeof isKids === "function" && isKids() };
      try {
        if (m.action !== "sleep") throw new Error("action inconnue");
        const N = window.MGNative;
        if (!N || typeof N.sleepScreen !== "function") throw new Error("disponible dans l'application Android (mettez l'APK à jour)");
        try { await handlers.playback({ type: "playback", action: "stop" }); } catch (_) {}
        const r = String(N.sleepScreen());
        if (r === "admin") throw new Error("autorisation à accepter une fois sur la tablette (écran de demande ouvert), puis réessayez");
        if (r !== "ok") throw new Error("verrouillage impossible");
        out.ok = true;
      } catch (e) { out.error = String((e && e.message) || e); }
      reply(out);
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
    Promise.resolve().then(() => h(m)).catch((e) => log("échec", m.type, e)).then(() => { if (m.type !== "presence" && m.type !== "upload") setTimeout(pushState, 350); });
  };

  /* ── état de la tablette publié toutes les 2 s (et juste après une commande) : lecteur, batterie, volume, verrou ── */
  function snapshot() {
    const el = activeMedia(), h = host();
    let base = {}, locked = false;
    try { if (h && h.state) { const st = h.state(); base = st.snap || {}; locked = !!st.locked; } } catch (_) {}
    const st = { type: "state", to: "all", playing: !!el && !el.paused && !el.ended, positionMs: 0, durationMs: null, media: base.media || "", locked };
    if (el) { st.positionMs = Math.round(el.currentTime * 1000); if (isFinite(el.duration)) st.durationMs = Math.round(el.duration * 1000); }
    try {   // élément en cours de lecture (pour le surligner dans la liste de l'iPhone)
      const it = el && el.tagName === "VIDEO" ? (typeof curFilm !== "undefined" ? curFilm : null) : (typeof cur !== "undefined" ? cur : null);
      if (it && it.id != null) st.mediaId = String(it.id);
    } catch (_) {}
    try { st.section = currentSection(); } catch (_) {}
    st.radio = base.radio || "";
    try { st.kids = typeof isKids === "function" && isKids(); } catch (_) {}
    try { st.tv = tvActive(); st.fs = typeof tvIsFs === "function" && tvIsFs(); } catch (_) {}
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
