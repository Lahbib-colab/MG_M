/*
 * MG Divertissement – player.js
 *  1. Analyse des listes M3U (chaînes, logos, groupes) et des playlists HLS (qualités, direct ou VOD).
 *  2. Extraction de vidéos m3u8 + jaquettes depuis un lien : page web, liste M3U, fichier m3u8, JSON.
 *  3. Réseau avec repli : accès direct, puis relais du serveur Termux (si la tablette est appairée), puis relais personnalisé.
 *  4. Lecteur HLS renforcé (lecture native du navigateur) : chargement, reconnexion automatique, détection de blocage,
 *     choix de la qualité, retour au direct, messages d'erreur clairs.
 * Aucune dépendance. Les parties sans navigateur (analyse, extraction sans DOM) se testent sous Node.
 */
(function (root) {
  "use strict";
  const MGP = {};

  /* ============================================================ outils */
  const decodeEnt = s => String(s).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x2F;/gi, "/");
  const absUrl = (u, base) => { try { u = decodeEnt(String(u).trim()); if (!u || /^(javascript|data|blob|about):/i.test(u)) return ""; return new URL(u, base || undefined).href; } catch { return ""; } };
  const isHttp = u => /^https?:\/\//i.test(u || "");
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  /* Un « titre » qui n'en est pas un : libellé de qualité (HD, 720p), de serveur, de langue ou mot générique de lecteur. */
  const WEAK = /^(hd|sd|fhd|uhd|4k|2k|8k|auto|automatique|default|defaut|défaut|source|original|hls|m3u8|mp4|video|vidéo|stream|streaming|live|direct|high|low|medium|normal|main|backup|primary|secondary|server|serveur|lecteur|player|embed|play|lire|loading|chargement|untitled|index|home|accueil|vf|vo|vostfr|vf ?hd|vf ?sd|multi|fr|en|\d{3,4}p?|\d+ ?(k|m)bps|(server|serveur|lecteur|player|source|video|vidéo|hd|sd) ?\d{1,2}|(vf|vostfr|vo) ?\d?)$/i;
  /* « ofbax », « server1 » : le libellé d'une source de lecteur, pas un titre. Reconnu au nom d'hôte du flux ou de la page. */
  const hostish = (t, ...urls) => { t = String(t || "").trim().toLowerCase(); if (!t || /\s/.test(t)) return false; return urls.some(u => { try { return new URL(u).hostname.toLowerCase().split(".").some(w => w.length > 2 && (w === t || w.replace(/\d+$/, "") === t.replace(/\d+$/, ""))); } catch { return false; } }) || /^(server|serveur|source|player|lecteur|mirror|miroir|host|cdn|vid|video|stream)\s*\d*$/.test(t); };
  const weakTitle = t => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length < 3 || WEAK.test(t) || /^[\d\W_]+$/.test(t); };
  /* Une image qui ne représente pas le film : image par défaut du lecteur, logo, fond, sprite… (d'après son adresse). */
  const GENERIC_IMG = /(?:^|[\/_.-])(placeholder|default|defaut|blank|noimage|no-image|no_image|nopic|loading|loader|spinner|sprite|logo|favicon|banner-?ad|stars?|starfield|bg|background|fond|black|dark|cover-?default|poster-?default|thumb-?default|player|jwplayer|videojs|spacer|pixel|1x1)(?:[\/_.-]|$)/i;
  const genericImg = u => GENERIC_IMG.test(String(u || "").split("?")[0]);
  const clean = s => decodeEnt(String(s || "")).replace(/\s+/g, " ").trim().slice(0, 140);
  /* Un lien de flux HLS : extension .m3u8 ou .m3u (avec ou sans paramètres), ou « m3u8 » dans l'adresse. */
  const isM3u8 = u => /\.m3u8?(?:[?#&]|$)|m3u8/i.test(String(u || ""));
  MGP.isHls = u => /\.m3u8(?:[?#&]|$)|m3u8/i.test(String(u || ""));
  MGP.hostOf = hostOf;

  /* « Mon film | MonSite » ou « MonSite - Mon film » -> « Mon film » (seulement si l'autre partie ressemble au nom du site). */
  function cleanTitle(t, site, host) {
    t = clean(t); if (!t) return "";
    const h = String(host || "").toLowerCase().replace(/^www\./, ""), names = [site, h, h.replace(/\.[a-z]{2,}$/i, "")].filter(Boolean).map(x => String(x).toLowerCase());
    const hit = x => names.some(n => n && (x.toLowerCase().includes(n) || n.includes(x.toLowerCase())));
    let m = t.match(/^(.*?)\s+[|\-–—·»:]\s+([^|\-–—·»:]{2,40})$/); if (m && hit(m[2])) return m[1].trim();
    m = t.match(/^([^|\-–—·»:]{2,40})\s+[|\-–—·»:]\s+(.*)$/); if (m && hit(m[1])) return m[2].trim();
    return t;
  }
  /* Titre d'une page de streaming : « Regarder Mon film en streaming VF - Site » -> « Mon film ». Prudent : jamais plus de 2 caractères perdus. */
  function pageTitle(t, site, host) {
    let x = cleanTitle(t, site, host); if (!x) return "";
    const y = x.replace(/^(regarder|voir|revoir|t[ée]l[ée]charger|streaming)\s*[:\-–]?\s+(?:le\s+film\s+|la\s+s[ée]rie\s+|en\s+streaming\s+)?/i, "")
      .replace(/\s*[-–|:·(\[]?\s*(?:en\s+)?(?:streaming|stream|t[ée]l[ée]chargement|download)\b.*$/i, "")
      .replace(/\s*[-–|·(\[]\s*(?:film\s+)?complet\b.*$/i, "").replace(/\s+film\s+complet\b.*$/i, "").replace(/\s*[-–|·(\[]\s*(?:vf|vostfr|vo|hd|fhd|1080p|720p)(?:\s+(?:vf|vostfr|vo|hd))*\s*[)\]]?\s*$/i, "").trim();
    return weakTitle(y) ? (weakTitle(x) ? "" : x) : y;
  }
  function titleFromUrl(u) {
    try {
      const segs = new URL(u).pathname.split("/").filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
      const idLike = x => /^[0-9a-f]{12,}$/i.test(x) || /^\d{5,}$/.test(x) || /^[A-Za-z0-9_-]{22,}$/.test(x) && !/[ _-].*[ _-]/.test(x) || /^(hls\d*|v\d+|cdn\d*|vod|media|content|files?|uploads?|stream\d*)$/i.test(x);
      let n = segs.pop() || ""; n = n.replace(/\.[a-z0-9]{2,5}$/i, "");
      while ((/^(index|master|playlist|manifest|chunklist|main|stream|live|hls|video|default|prog_index|mono|stereo)$/i.test(n) || idLike(n)) && segs.length) n = segs.pop();
      if (idLike(n)) return hostOf(u);
      n = n.replace(/[-_.+]+/g, " ").trim();
      return n ? n.charAt(0).toUpperCase() + n.slice(1) : hostOf(u);
    } catch { return ""; }
  }
  MGP.titleFromUrl = titleFromUrl;

  /* ============================================================ noms de films propres
   * « |FR| Avatar.2009.1080p.BluRay.x264-GROUPE », « [VF] AVATAR (2009) HD », « Breaking_Bad_S02E03_MULTI_720p »
   * -> { title: "Avatar (2009)", base: "Avatar", year: 2009, quality: "1080p", lang: "VF" } / « Breaking Bad – S02E03 ». */
  const STRONG = new Set(("2160p 1440p 1080p 1080i 720p 576p 480p 4k uhd fhd hdr hdr10 hdr10+ dolby hevc x264 x265 h264 h265 h.264 h.265 avc av1 10bit 8bit bluray blu-ray bdrip brrip bdremux remux web-dl webdl webrip web-rip hdtv hdrip dvdrip dvdscr hdcam hdts tvrip ac3 eac3 dts dts-hd truehd aac aac2.0 ddp5.1 dd5.1 dd+ atmos truefrench subfrench vostfr vff vfq vfi vof mkv mp4 avi m3u8").split(" "));
  const SOFT = new Set(("french multi multi-vf2 vf vf2 vo fr en eng english hd sd web dvd cam ts extended unrated imax proper repack internal limited remastered integrale intégrale complet complete film movie vod").split(" "));
  const isYearTok = t => { const m = /^[(\[]?((?:19|20)\d\d)[)\]]?$/.exec(t); return m && +m[1] <= new Date().getFullYear() + 1 ? +m[1] : 0; };
  const SMALL = new Set("de du des et the of and in on at to for au aux en sur dans par pour d l".split(" "));
  function titleCase(s) {
    return s.split(" ").map((w, i) => { const lw = w.toLowerCase(); if (i > 0 && SMALL.has(lw)) return lw; return lw.replace(/(^|[-'’(\[:])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); }).join(" ");
  }
  function cleanName(raw) {
    const out = { raw: String(raw || ""), title: "", base: "", year: 0, season: 0, episode: 0, quality: "", lang: "" };
    let s = decodeEnt(String(raw || "")).replace(/\.(mkv|mp4|avi|m4v|ts|mov|m3u8?)$/i, "").normalize("NFC").trim();
    if (!s) return out;
    // 1. séparateurs de nom de fichier (points, soulignés, tirets) -> espaces
    const sp = (s.match(/ /g) || []).length, dots = (s.match(/[._]/g) || []).length;
    if (dots >= 2 && dots >= sp) s = s.replace(/[._]+/g, " ");
    else if (sp === 0 && (s.match(/-/g) || []).length >= 2) s = s.replace(/-+/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    // 2. étiquettes de tête : « |FR| », « [VF] », « FR - », « FILMS : »
    const before = s; let prev;
    do { prev = s;
      s = s.replace(/^\s*[\[(|{]\s*([A-Za-z0-9+\/ -]{1,14})\s*[\])|}]\s*/, (m, a) => /^[A-Z0-9+\/ -]{1,14}$/.test(a) || STRONG.has(a.toLowerCase()) || SOFT.has(a.toLowerCase()) ? "" : m);
      s = s.replace(/^\s*(?:FR|VF|VFF|VFQ|VOSTFR|VO|EN|MULTI|VOD|FILMS?|SERIES?|SÉRIES?|MOVIES?|4K|UHD|FHD|HD|NEW|TOP)\s*[-:|»>–—]+\s*/i, "");
    } while (s !== prev);
    if (!s) s = before;
    // 3. saison / épisode
    let m;
    if ((m = /\bS(\d{1,2})\s?[ ._-]?E(\d{1,3})(?:\s?-?\s?E?(\d{1,3}))?\b/i.exec(s)) || (m = /\b(\d{1,2})x(\d{2,3})\b/i.exec(s)) || (m = /\bsaison\s*(\d{1,2})\s*[-,]?\s*[ée]pisode\s*(\d{1,3})/i.exec(s))) {
      out.season = +m[1]; out.episode = +m[2]; s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length);
    } else if ((m = /\bS(\d{1,2})\b/.exec(s)) && m.index > 0) { out.season = +m[1]; s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length); }
    // 4. groupes entre ( ) [ ] qui ne contiennent que des mentions techniques / une année : retirés (l'année est gardée)
    s = s.replace(/[(\[]([^()\[\]]{1,40})[)\]]/g, (all, inner) => {
      const toks = inner.toLowerCase().split(/[\s,._+-]+/).filter(Boolean);
      if (!toks.length) return " ";
      if (toks.every(t => STRONG.has(t) || SOFT.has(t) || isYearTok(t))) { toks.forEach(t => { const y = isYearTok(t); if (y) out.year = y; }); return " "; }
      return all;
    });
    // 5. coupure au premier terme technique (hors 1er mot) ; l'année borne le titre
    let toks = s.split(" ").filter(Boolean), cut = toks.length;
    for (let i = 1; i < toks.length; i++) {
      const t = toks[i].toLowerCase().replace(/[()\[\],]/g, ""), y = isYearTok(t);
      if (STRONG.has(t)) { cut = i; break; }
      if (y) {
        const rest = toks.slice(i + 1).map(x => x.toLowerCase().replace(/[()\[\],]/g, "")).filter(x => !/^[-–—|:·]+$/.test(x)), nx = rest[0];
        const paren = /^[(\[]/.test(toks[i]);
        if (paren || !nx || STRONG.has(nx) || SOFT.has(nx) || isYearTok(nx) || /^\d{3,4}[pi]$/.test(nx) || /^(x|h)\.?26\d/.test(nx)) { out.year = out.year || y; cut = i; break; }
      }
    }
    const junk = toks.slice(cut).map(x => x.toLowerCase().replace(/[()\[\],]/g, ""));
    const q = junk.find(x => /^(2160p|1440p|1080p|1080i|720p|576p|480p|4k|uhd)$/.test(x)); if (q) out.quality = q === "uhd" ? "4K" : q.toUpperCase() === q ? q : q.replace(/p$/, "p").replace(/^4k$/, "4K");
    const lg = junk.find(x => /^(truefrench|vff|vfq|vfi|vf|vostfr|subfrench|multi|vo)$/.test(x)); if (lg) out.lang = lg === "truefrench" || lg === "vff" || lg === "vfq" || lg === "vfi" ? "VF" : lg === "subfrench" ? "VOSTFR" : lg.toUpperCase();
    toks = toks.slice(0, cut);
    // 6. mentions faibles en fin de titre (« Avatar FR HD »)
    while (toks.length > 1) { const t = toks[toks.length - 1].toLowerCase().replace(/[()\[\],]/g, ""); if (SOFT.has(t) || /^[-–—|:]+$/.test(t)) { if (!out.lang && /^(vf|vo|multi|fr|french)$/.test(t)) out.lang = t === "french" || t === "fr" ? "VF" : t.toUpperCase(); toks.pop(); } else break; }
    let base = toks.join(" ").replace(/\s*[-–—|:·]+\s*$/, "").replace(/^[-–—|:·\s]+/, "").replace(/\s+/g, " ").trim();
    const letters = base.replace(/[^\p{L}]/gu, "");
    if (letters.length >= 3 && (base === base.toUpperCase() || base === base.toLowerCase()) && (base.includes(" ") || letters.length > 5)) base = titleCase(base);
    if (!base) { out.title = clean(raw); out.base = out.title; return out; }
    out.base = base;
    out.title = out.season || out.episode ? base + " – S" + String(out.season).padStart(2, "0") + (out.episode ? "E" + String(out.episode).padStart(2, "0") : "") : (out.year ? base + " (" + out.year + ")" : base);
    return out;
  }
  MGP.cleanName = cleanName;
  /* Applique cleanName à une liste (films) : titre propre, année, saison/épisode, qualité. Deux entrées de même titre qui ne diffèrent que par la qualité sont distinguées. */
  MGP.nameItems = items => {
    items.forEach(it => { if (it.nameDone) return; const raw = it.raw || it.title || ""; if (it.auto || weakTitle(raw)) { it.nameDone = true; return; } const c = cleanName(raw); it.raw = raw; it.title = c.title || raw; it.base = c.base; it.year = c.year; it.season = c.season; it.episode = c.episode; it.quality = c.quality; it.lang = c.lang; it.nameDone = true; });
    const by = new Map(); items.forEach(it => { const k = it.title; if (!by.has(k)) by.set(k, []); by.get(k).push(it); });
    by.forEach(l => { if (l.length > 1) { const qs = new Set(l.map(x => x.quality + "|" + x.lang)); if (qs.size > 1) l.forEach(x => { const t = [x.quality, x.lang].filter(Boolean).join(" "); if (t) x.title += " · " + t; }); } });
    return items;
  };

  /* ============================================================ analyse M3U / HLS */
  function parseAttrs(s) { const o = {}, re = /([A-Za-z0-9_-]+)=("([^"]*)"|[^,\s]*)/g; let m; while ((m = re.exec(s))) o[m[1].toLowerCase()] = m[3] !== undefined ? m[3] : m[2]; return o; }
  function parseExtinf(line) {
    const body = line.slice(8); let q = false, ci = -1;
    for (let i = 0; i < body.length; i++) { const c = body[i]; if (c === '"') q = !q; else if (c === "," && !q) { ci = i; break; } }
    const meta = ci < 0 ? body : body.slice(0, ci), name = ci < 0 ? "" : body.slice(ci + 1).trim();
    const a = parseAttrs(meta.replace(/^\s*-?[\d.]+/, ""));
    return { dur: parseFloat(meta), name: name || a["tvg-name"] || "", logo: a["tvg-logo"] || a["logo"] || "", group: a["group-title"] || "", id: a["tvg-id"] || "" };
  }
  const levelLabel = v => v.h ? v.h + "p" : v.bw ? (v.bw / 1e6).toFixed(1).replace(".", ",") + " Mb/s" : "Qualité";
  MGP.levelLabel = levelLabel;

  function plTitle(L) {
    const pl = L.find(l => l.startsWith("#PLAYLIST:")); if (pl) return clean(pl.slice(10));
    for (const l of L) if (l.startsWith("#EXT-X-SESSION-DATA:")) { const a = parseAttrs(l.slice(20)); if (/title|name/i.test(a["data-id"] || "") && a.value) return clean(a.value); }
    return "";
  }
  /* Retourne { kind: "master" | "media" | "list" | "unknown", ... } */
  function parseM3U(text, base) {
    text = String(text || "").replace(/^\uFEFF/, "");
    const L = text.split(/\r?\n/).map(l => l.trim());
    const tags = L.filter(l => l.startsWith("#EXT"));
    if (!tags.length && !L.some(l => isHttp(l))) return { kind: "unknown" };
    if (L.some(l => l.startsWith("#EXT-X-STREAM-INF"))) {
      const variants = [], media = [];
      for (let i = 0; i < L.length; i++) {
        if (L[i].startsWith("#EXT-X-STREAM-INF:")) {
          const a = parseAttrs(L[i].slice(18)); let j = i + 1; while (j < L.length && (!L[j] || L[j].startsWith("#"))) j++;
          const url = absUrl(L[j] || "", base); if (!url) continue;
          const r = (a.resolution || "").match(/(\d+)x(\d+)/);
          variants.push({ url, bw: +a.bandwidth || 0, avg: +a["average-bandwidth"] || 0, w: r ? +r[1] : 0, h: r ? +r[2] : 0, codecs: a.codecs || "", fps: +a["frame-rate"] || 0 });
        } else if (L[i].startsWith("#EXT-X-MEDIA:")) { const a = parseAttrs(L[i].slice(13)); media.push({ type: a.type, name: a.name, lang: a.language, uri: a.uri ? absUrl(a.uri, base) : "", def: a.default === "YES" }); }
      }
      const seen = new Set(), uniq = variants.filter(v => !seen.has(v.url) && seen.add(v.url));
      uniq.sort((x, y) => (y.h - x.h) || (y.bw - x.bw)); uniq.forEach(v => v.label = levelLabel(v));
      return { kind: "master", variants: uniq, media, title: plTitle(L) };
    }
    if (L.some(l => /^#EXT-X-(TARGETDURATION|MEDIA-SEQUENCE|ENDLIST|PLAYLIST-TYPE|MAP|KEY|PROGRAM-DATE-TIME)/.test(l))) {
      const ended = L.some(l => l.startsWith("#EXT-X-ENDLIST")), vod = L.some(l => /^#EXT-X-PLAYLIST-TYPE:VOD/.test(l));
      let dur = 0, n = 0; for (const l of L) if (l.startsWith("#EXTINF:")) { dur += parseFloat(l.slice(8)) || 0; n++; }
      const key = L.find(l => l.startsWith("#EXT-X-KEY:")), km = key ? (parseAttrs(key.slice(11)).method || "NONE") : "NONE";
      return { kind: "media", live: !(ended || vod), duration: dur, segments: n, encrypted: km !== "NONE", method: km, title: plTitle(L) };
    }
    const entries = []; let pend = null, grp = "";
    for (const l of L) {
      if (!l) continue;
      if (l.startsWith("#EXTINF:")) pend = parseExtinf(l);
      else if (l.startsWith("#EXTGRP:")) grp = l.slice(8).trim();
      else if (l.startsWith("#")) continue;
      else { const url = absUrl(l, base); if (!isHttp(url)) { pend = null; continue; } entries.push({ url, name: clean(pend && pend.name), logo: pend && pend.logo ? absUrl(pend.logo, base) : "", group: clean((pend && pend.group) || grp), id: (pend && pend.id) || "", dur: pend ? pend.dur : 0 }); pend = null; }
    }
    const hd = L.find(l => /^#EXTM3U/i.test(l)) || "", epg = [];
    for (const m of hd.matchAll(/(?:url-tvg|x-tvg-url|tvg-url)\s*=\s*"([^"]+)"/gi)) m[1].split(",").map(x => x.trim()).filter(isHttp).forEach(x => { if (!epg.includes(x)) epg.push(x); });
    return entries.length ? { kind: "list", entries, epg } : { kind: "unknown" };
  }
  MGP.parseM3U = parseM3U;

  /* ============================================================ extraction de vidéos + jaquettes */
  const IMG_KEY = /^(image|images|img|poster|posterurl|poster_url|thumbnail|thumbnails|thumbnailurl|thumbnail_url|thumb|thumburl|thumb_url|cover|coverurl|cover_url|jaquette|logo|icon|artwork|picture|still|preview|previewimage|screenshot|stream_icon|backdrop|banner|imageurl|image_url|tvg-logo)$/i;
  const TITLE_KEY = /^(title|name|label|titre|nom|headline|episodetitle|episode_title|tvg-name|video_title|videotitle|programme)$/i;
  const IMG_EXT = /\.(?:jpe?g|png|webp|gif|avif|bmp|svg)(?:[?#]|$)/i;
  const looksUrl = s => typeof s === "string" && s.length > 3 && s.length < 2000 && (/^(https?:)?\/\//i.test(s) || /^\.{0,2}\//.test(s) || IMG_EXT.test(s));
  const pickStr = v => typeof v === "string" ? v : Array.isArray(v) ? (v.map(pickStr).find(Boolean) || "") : (v && typeof v === "object") ? pickStr(v.url || v.src || v.href || v.contentUrl || v.large || v.medium || v.small || "") : "";

  function walkJson(node, base, out, stack) {
    stack = stack || [];
    if (typeof node === "string") {
      if (isM3u8(node) && /^(https?:)?\/\/|^\.{0,2}\/|\.m3u8/i.test(node) && node.length < 2500) out.push({ raw: node, ctx: stack.filter(x => x && typeof x === "object" && !Array.isArray(x)).slice().reverse() });
      return;
    }
    if (Array.isArray(node)) { for (const x of node) walkJson(x, base, out, stack); return; }
    if (node && typeof node === "object") { stack.push(node); for (const k of Object.keys(node)) walkJson(node[k], base, out, stack); stack.pop(); }
  }
  function fromJson(data, base) {
    const hits = []; walkJson(data, base, hits, []);
    const items = [];
    for (const h of hits) {
      const url = absUrl(h.raw, base); if (!isHttp(url)) continue;
      let image = "", title = "";
      for (const o of h.ctx) {
        for (const k of Object.keys(o)) {
          if (!image && IMG_KEY.test(k)) { const v = pickStr(o[k]); if (looksUrl(v) && !genericImg(v)) image = absUrl(v, base); }
          if (!title && TITLE_KEY.test(k) && typeof o[k] === "string" && o[k].trim() && !isM3u8(o[k]) && !weakTitle(o[k])) title = clean(o[k]);
        }
        if (image && title) break;
      }
      items.push({ url, title, image });
    }
    return items;
  }

  /* Cherche, dans un texte quelconque (script, JSON mal formé, page sans DOM), les adresses m3u8 et, autour d'elles, une image et un titre. */
  /* Une adresse peut apparaître telle quelle, ou échappée dans du JSON (https:\/\/hôte\/a.m3u8, \u002F, \u0026). */
  const CH = String.raw`(?:[^\s"'<>\\)\]]|\\/|\\u002[Ff]|\\u0026)`;
  const URL_IN_TEXT = new RegExp(String.raw`(?:https?:)?(?:\\?/){2}` + CH + String.raw`+?\.m3u8?(?:\?` + CH + String.raw`*)?|(?:\.{0,2}/|[A-Za-z0-9_-]+/)` + CH + String.raw`*?\.m3u8(?:\?` + CH + String.raw`*)?`, "gi");
  const unesc = s => s.replace(/\\u002[Ff]/g, "/").replace(/\\\//g, "/").replace(/\\u0026/g, "&").replace(/\\+$/, "");
  function scanText(text, base) {
    const out = [];
    URL_IN_TEXT.lastIndex = 0; let m;
    while ((m = URL_IN_TEXT.exec(text))) {
      const raw = unesc(m[0]); let url = absUrl(raw.startsWith("//") ? "https:" + raw : raw, base); if (!isHttp(url)) continue;
      const a = Math.max(0, m.index - 700), b = Math.min(text.length, m.index + m[0].length + 700), win = text.slice(a, b), at = m.index - a;
      const best = (re, valid) => { let bm, d = 1e9, v = ""; re.lastIndex = 0; while ((bm = re.exec(win))) { const val = unesc(bm[2]); if (valid && !valid(val)) continue; const dist = Math.abs(bm.index - at); if (dist < d) { d = dist; v = val; } } return v; };
      const image = best(/["']?(poster|image|thumbnail|thumb|cover|preview|jaquette|artwork|img)["']?\s*[:=]\s*["']([^"'\s]+)["']/gi, v => looksUrl(v) && !genericImg(v));
      const title = best(/["']?(title|name|titre)["']?\s*[:=]\s*["']([^"']{2,140})["']/gi, v => !isM3u8(v) && !looksUrl(v) && !weakTitle(v));
      out.push({ url, title: clean(title), image: image ? absUrl(image, base) : "" });
    }
    return out;
  }

  /* ---- DOM : associe chaque vidéo à son image et à son titre en restant dans son conteneur ---- */
  const LAZY = ["data-src", "data-lazy-src", "data-original", "data-lazy", "data-img", "data-image", "data-thumb", "data-thumbnail", "data-poster", "data-cover", "data-bg", "poster", "src"];
  function srcsetFirst(v) { return (String(v || "").split(",")[0] || "").trim().split(/\s+/)[0] || ""; }
  function imgOfEl(el) {
    if (!el || !el.getAttribute) return "";
    for (const k of LAZY) { const v = el.getAttribute(k); if (v && (looksUrl(v)) && (el.tagName === "IMG" || k !== "src") && !/^data:/i.test(v) && !genericImg(v)) return v; }
    const ss = el.getAttribute("srcset") || el.getAttribute("data-srcset"); if (ss) return srcsetFirst(ss);
    const st = el.getAttribute("style"); if (st) { const m = st.match(/url\(["']?([^"')]+)/i); if (m) return m[1]; }
    return "";
  }
  const BADIMG = /logo|icon|avatar|sprite|flag|emoji|pixel|spacer|blank|loader|spinner|badge|button|btn_/i;
  function imageIn(node) {
    let v = imgOfEl(node); if (v) return v;
    const pv = node.querySelector && node.querySelector("video[poster]"); if (pv) return pv.getAttribute("poster");
    const list = node.querySelectorAll ? node.querySelectorAll("img,picture source,[data-poster],[data-thumb],[data-bg],[style*='background']") : [];
    for (const el of list) {
      const w = +(el.getAttribute("width") || 999), h = +(el.getAttribute("height") || 999); if (w < 40 || h < 40) continue;
      const hint = (el.getAttribute("alt") || "") + " " + (el.className || "") + " " + (el.getAttribute("src") || ""); if (el.tagName === "IMG" && BADIMG.test(hint)) continue;
      v = imgOfEl(el); if (v) return v;
    }
    return "";
  }
  function titleIn(node, self) {
    for (const k of ["data-title", "title", "aria-label", "data-name", "alt"]) { const v = node.getAttribute && node.getAttribute(k); if (v && !isM3u8(v) && !weakTitle(v)) return v; }
    if (self) return "";
    const q = node.querySelector && node.querySelector("[itemprop=name],h1,h2,h3,h4,h5,[class*=title],[class*=name],a[title],img[alt]");
    if (q) { const t = q.getAttribute("title") || q.getAttribute("alt") || q.textContent; if (t && !isM3u8(t) && !weakTitle(t)) return t; }
    if (/^(A|LI|FIGURE|ARTICLE)$/.test(node.tagName)) { const t = (node.textContent || "").replace(/\s+/g, " ").trim(); if (t.length < 160 && !isM3u8(t) && !weakTitle(t)) return t; }
    return "";
  }
  function fromDom(html, pageUrl) {
    let doc; try { doc = new DOMParser().parseFromString(html, "text/html"); } catch { return null; }
    const bh = doc.querySelector("base[href]"), base = bh ? (absUrl(bh.getAttribute("href"), pageUrl) || pageUrl) : pageUrl;
    const items = [], re = new RegExp(URL_IN_TEXT.source, "gi");
    const urlsOf = s => { const r = []; re.lastIndex = 0; let m; while ((m = re.exec(s))) { const raw = unesc(m[0]); const u = absUrl(raw.startsWith("//") ? "https:" + raw : raw, base); if (isHttp(u)) r.push(u); } return r; };
    const distinctIn = node => new Set(urlsOf(node.innerHTML || "")).size;
    /* 1) attributs des éléments : video/source/a/div[data-src]/meta… */
    for (const el of doc.querySelectorAll("*")) {
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE") continue;
      for (const at of el.attributes) {
        if (!/m3u8/i.test(at.value)) continue;
        for (const u of urlsOf(at.value)) {
          let image = "", title = "";
          const own = el.closest ? el.closest("video") : null; if (own && own.getAttribute("poster")) image = own.getAttribute("poster");
          title = titleIn(el, true); if (!image) image = imgOfEl(el);
          let node = el;
          for (let d = 0; node && node.tagName !== "BODY" && d < 7 && (!image || !title); d++, node = node.parentElement) {
            if (node !== el && distinctIn(node) > 1) break;
            if (!image) image = imageIn(node); if (!title) title = titleIn(node, false);
          }
          items.push({ url: u, title: clean(title), image: image ? absUrl(image, base) : "" });
        }
      }
    }
    /* 2) scripts : JSON (JSON-LD, __NEXT_DATA__, config de lecteur) puis recherche dans le texte */
    for (const sc of doc.querySelectorAll("script")) {
      const t = sc.textContent || ""; if (!/m3u8/i.test(t)) continue;
      const type = (sc.getAttribute("type") || "").toLowerCase(); let done = false;
      if (/json/.test(type) || /^\s*[\[{]/.test(t)) { try { items.push(...fromJson(JSON.parse(t), base)); done = true; } catch { /* pas du JSON pur */ } }
      if (!done) items.push(...scanText(t, base));
    }
    /* 3) métadonnées de la page : og:title / og:image, JSON-LD (Movie, VideoObject, Episode…), twitter:, h1, <title> */
    const mc = n => { const e = doc.querySelector(n); return e ? e.getAttribute("content") || e.getAttribute("href") || "" : ""; };
    const site = mc('meta[property="og:site_name"]') || mc('meta[name="application-name"]'), host = hostOf(pageUrl);
    const titles = [], imgs = [];
    const hostWords = host.toLowerCase().split(".").filter(w => w.length > 2);
    const addT = v => { const c = pageTitle(v, site, host); if (c && !weakTitle(c) && !hostWords.includes(c.toLowerCase()) && !(site && c.toLowerCase() === String(site).toLowerCase()) && !titles.includes(c)) titles.push(c); };
    const addI = v => { v = v && !/^data:/i.test(v) ? absUrl(v, base) : ""; if (v && !genericImg(v) && !imgs.includes(v)) imgs.push(v); };
    addT(mc('meta[property="og:title"]')); addI(mc('meta[property="og:image"]')); addI(mc('meta[property="og:image:url"]'));
    for (const sc of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try { const isMedia = n => [].concat(n["@type"] || []).some(x => /^(Movie|VideoObject|Episode|TVEpisode|TVSeries|CreativeWork)$/i.test(x));
        const walk = n => { if (Array.isArray(n)) return n.forEach(walk); if (n && typeof n === "object") { if (isMedia(n)) { if (typeof n.name === "string") addT(n.name); addI(pickStr(n.image)); addI(pickStr(n.thumbnailUrl)); } Object.values(n).forEach(walk); } }; walk(JSON.parse(sc.textContent)); } catch { /* JSON-LD invalide */ }
    }
    addT(mc('meta[name="twitter:title"]')); addI(mc('meta[name="twitter:image"]')); addI(mc('link[rel="image_src"]'));
    const h1 = doc.querySelector("h1"); if (h1) addT(h1.textContent); addT(doc.title || "");
    /* L'affiche d'une page de film est l'image placée à côté du titre (h1), pas le logo du site ni l'image de départ du lecteur. */
    let near = ""; const h1el = doc.querySelector("h1");
    if (h1el) { let node = h1el.parentElement; for (let d = 0; node && node.tagName !== "BODY" && d < 5 && !near; d++, node = node.parentElement) {
      for (const im of node.querySelectorAll("img")) { if (im.closest("nav,header,footer,video,[class*=player],[class*=menu],[class*=logo]")) continue; const w = +(im.getAttribute("width") || 999), hh = +(im.getAttribute("height") || 999); if (w < 60 || hh < 60) continue; const u = absUrl(imgOfEl(im) || im.getAttribute("src") || "", base); if (u && !/^data:/i.test(u) && !genericImg(u)) { near = u; break; } } } }
    if (near && !imgs.includes(near)) imgs.push(near);   // repli : les images des métadonnées (og:image…) passent avant
    const meta = { title: titles[0] || "", titles, image: imgs[0] || "", images: imgs, site, pageUrl, near };
    const uniq = new Set(items.map(i => i.url));
    if (uniq.size === 1) MGP.applyMeta(items, meta);
    /* 3 bis) tout ce que la page contient comme titres et images possibles, avec leur provenance : pour le choix manuel et le diagnostic */
    const cand = { titles: [], images: [] };
    const cT = (t, src) => { t = clean(t); if (t && t.length < 160 && !isM3u8(t) && !cand.titles.some(x => x.t === t)) cand.titles.push({ t, src, weak: weakTitle(t) }); };
    const cI = (u, src) => { u = u && !/^data:/i.test(u) ? absUrl(u, base) : ""; if (isHttp(u) && !cand.images.some(x => x.u === u)) cand.images.push({ u, src, generic: genericImg(u) }); };
    for (const [n, src] of [['meta[property="og:title"]', "og:title"], ['meta[name="twitter:title"]', "twitter:title"], ['meta[name="title"]', "meta title"], ['meta[itemprop="name"]', "itemprop"]]) { const v = mc(n); if (v) { const c2 = pageTitle(v, site, host); if (c2 && c2 !== clean(v)) cT(c2, src + " (nettoyé)"); cT(v, src); } }
    if (doc.title) { const c2 = pageTitle(doc.title, site, host); if (c2 && c2 !== clean(doc.title)) cT(c2, "<title> (nettoyé)"); cT(doc.title, "<title>"); }
    [...doc.querySelectorAll("h1,h2")].slice(0, 5).forEach(h => cT(h.textContent, h.tagName.toLowerCase()));
    titles.forEach(t => cT(t, "page"));
    for (const it of items) { if (it.title) cT(it.title, "près de la vidéo"); }
    for (const [n, src] of [['meta[property="og:image"]', "og:image"], ['meta[property="og:image:url"]', "og:image"], ['meta[name="twitter:image"]', "twitter:image"], ['link[rel="image_src"]', "image_src"]]) cI(mc(n), src);
    for (const v of doc.querySelectorAll("video[poster]")) cI(v.getAttribute("poster"), "poster de la vidéo");
    for (const it of items) { if (it.image) cI(it.image, "près de la vidéo"); (it.alts || []).forEach(a => cI(a, "page")); }
    let nimg = 0; for (const im of doc.querySelectorAll("img")) { if (nimg >= 10) break; const w = +(im.getAttribute("width") || 999), hh = +(im.getAttribute("height") || 999); if (w < 60 || hh < 60) continue; const u = imgOfEl(im) || im.getAttribute("src"); if (u) { cI(u, "image de la page"); nimg++; } }
    for (const sc of doc.querySelectorAll("script")) { const t = sc.textContent || ""; if (!/m3u8/i.test(t)) continue;
      for (const m of t.matchAll(/["']?(title|name|titre|label)["']?\s*[:=]\s*["']([^"']{2,140})["']/gi)) { const v = unesc(m[2]); if (!looksUrl(v)) cT(v, "script (" + m[1] + ")"); }
      for (const m of t.matchAll(/["']?(poster|image|thumbnail|thumb|cover|preview|jaquette|artwork|img)["']?\s*[:=]\s*["']([^"'\s]+)["']/gi)) { const v = unesc(m[2]); if (looksUrl(v)) cI(v, "script (" + m[1] + ")"); } }
    /* 4) pages liées (iframe / lecteur intégré) : renvoyées à l'appelant pour une analyse en un niveau */
    const frames = [...doc.querySelectorAll("iframe[src],iframe[data-src]")].map(f => absUrl(f.getAttribute("src") || f.getAttribute("data-src"), base)).filter(isHttp);
    return { items, frames: [...new Set(frames)].slice(0, 4), pageTitle: clean(doc.title || ""), meta, cand };
  }

  function finalize(items, pageUrl) {
    const map = new Map();
    for (const it of items) {
      if (!it || !isHttp(it.url)) continue;
      const prev = map.get(it.url);
      if (!prev) map.set(it.url, { url: it.url, title: it.title || "", image: it.image || "", group: it.group || "", tid: it.tid || "", auto: !!it.auto, alts: (it.alts || []).slice() });
      else { if (!prev.title && it.title) prev.title = it.title; if (!prev.image && it.image) prev.image = it.image; if (!prev.group && it.group) prev.group = it.group; if (it.alts) prev.alts = [...new Set([...(prev.alts || []), ...it.alts])]; }
    }
    const out = [...map.values()];
    out.forEach(i => { if (!i.title) { i.title = titleFromUrl(i.url) || hostOf(i.url); i.auto = true; } });
    const count = {}; out.forEach(i => count[i.title] = (count[i.title] || 0) + 1);
    const seen = {}; out.forEach(i => { if (count[i.title] > 1) { seen[i.title] = (seen[i.title] || 0) + 1; i.title += " (" + seen[i.title] + ")"; } });
    return out;
  }

  /* Point d'entrée : texte reçu (page, liste, m3u8, JSON) -> { kind, items, frames, note } */
  /* Lecteurs qui cachent l'adresse du flux : JavaScript « packé » (eval(function(p,a,c,k,e,d)…) et chaînes base64 (atob). Le texte décodé est ajouté à la page pour être analysé comme le reste. */
  const b36 = (n, a) => (n < a ? "" : b36(Math.floor(n / a), a)) + ((n %= a) > 35 ? String.fromCharCode(n + 29) : n.toString(36));
  function hiddenText(t) {
    if (!/eval\(function\(p,a,c,k|atob\(/.test(t)) return "";
    let out = "";
    for (const m of t.matchAll(/\}\('((?:[^'\\]|\\.)*)',\s*(\d+),\s*(\d+),\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/g)) {
      try { let p = m[1].replace(/\\(['\\])/g, "$1"); const a = +m[2]; let c = +m[3]; const k = m[4].split("|");
        while (c--) if (k[c]) p = p.replace(new RegExp("\\b" + b36(c, a) + "\\b", "g"), k[c]);
        out += "\n" + p; } catch { /* paquet illisible */ }
    }
    for (const m of t.matchAll(/atob\(\s*["']([A-Za-z0-9+/=_-]{16,})["']\s*\)/g)) { try { out += "\n" + (typeof atob === "function" ? atob(m[1].replace(/-/g, "+").replace(/_/g, "/")) : Buffer.from(m[1], "base64").toString()); } catch { /* base64 invalide */ } }
    return out;
  }
  function extract(text, o) {
    o = o || {}; const url = o.url || "", ct = String(o.contentType || "").toLowerCase(); let t = String(text || "").trim();
    if (/<\/?(html|script|body)/i.test(t)) { const h = hiddenText(t); if (h) { t = t.replace(/eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('(?:[^'\\]|\\.)*',\s*\d+,\s*\d+,\s*'(?:[^'\\]|\\.)*'\.split\('\|'\)[^)]*\)\)/g, ""); t += "\n<script>" + h.replace(/<\/script/gi, "<\\/script") + "</script>"; } }
    if (!t) return { kind: "empty", items: [], frames: [], note: "Le contenu est vide." };
    if (/^#EXTM3U/i.test(t) || (/^#EXT/m.test(t) && /\.m3u8?(?:[?#]|$)/i.test(url)) || /mpegurl/.test(ct)) {
      const p = parseM3U(t, url);
      if (p.kind === "list") return { kind: "list", items: finalize(p.entries.map(e => ({ url: e.url, title: e.name, image: e.logo, group: e.group, tid: e.id })), url), frames: [], note: "", epg: p.epg || [] };
      if (p.kind === "master" || p.kind === "media") return { kind: "hls", items: finalize([{ url, title: p.title || o.title || "" }], url), frames: [], note: p.kind === "master" ? "Flux unique avec " + p.variants.length + " qualité(s)." : "Flux unique." };
    }
    if (/json/.test(ct) || /^[\[{]/.test(t)) { try { const items = finalize(fromJson(JSON.parse(t), url), url); return { kind: "json", items, frames: [], note: items.length ? "" : "Aucun lien m3u8 dans ces données." }; } catch { /* continue : texte */ } }
    let items = [], frames = [], pageTitle = "";
    const d = (typeof DOMParser !== "undefined") ? fromDom(t, url) : null;
    let meta = null, cand = null; if (d) { items = d.items; frames = d.frames; pageTitle = d.pageTitle; meta = d.meta; cand = d.cand; } else items = scanText(t, url);
    items = finalize(items, url);
    const note = items.length ? "" : "Aucun lien .m3u8 dans le code de cette page.";
    const mi = t.search(/m3u8/i), snip = mi < 0 ? "" : t.slice(Math.max(0, mi - 350), mi + 250).replace(/\s+/g, " ");
    return { kind: "html", items, frames, pageTitle, note, meta, cand, snip, size: t.length, pageUrl: url };
  }
  MGP.extract = extract;
  MGP.finalize = items => finalize(items, "");
  /* Une seule vidéo trouvée : elle prend le titre et l'image de la page qui la contient (le titre déduit de l'adresse est remplacé). */
  MGP.applyMeta = (items, meta) => {
    if (!meta || items.length !== 1) return items; const i = items[0], imgs = meta.images || (meta.image ? [meta.image] : []);
    if (meta.title && (!i.title || i.auto || weakTitle(i.title) || hostish(i.title, i.url, meta.pageUrl))) { i.title = meta.title; i.auto = false; }
    else if (meta.title) {
      /* Le titre trouvé près du lien vidéo peut être un texte sans rapport (« Swift Streamlined Safe » sur toutes les pages d'un site). S'il ne ressemble à aucun titre de la page
       * alors que deux titres de la page (h1, <title>, og:title…) se confirment l'un l'autre, c'est celui de la page qui est le bon. */
      const nz = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
      const rel = (a, b) => { a = nz(a); b = nz(b); return a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)); };
      const pt = [...new Set([meta.title, ...(meta.titles || [])])].filter(t => t && !weakTitle(t));
      if (!pt.some(p => rel(p, i.title))) {
        const sc = p => pt.filter(q => q !== p && rel(p, q)).length, best = pt.map((p, k) => [p, sc(p), k]).filter(x => x[1] >= 1).sort((a, b) => b[1] - a[1] || a[2] - b[2])[0];
        if (best) { i.titleWas = i.title; i.title = best[0]; i.auto = false; }
      }
    }
    if (!i.image && imgs[0]) i.image = imgs[0];
    i.alts = [...new Set([...(i.alts || []), ...imgs.filter(x => x !== i.image)])];   // autres images candidates, essayées si la première est une image par défaut
    return items;
  };
  /* Texte à copier pour comprendre pourquoi un titre ou une jaquette n'a pas été trouvé (les valeurs de paramètres longs, souvent des jetons, sont abrégées). */
  const redact = x => String(x || "").replace(/([?&;][A-Za-z0-9_%-]{1,24}=)[^&"'\s)\]]{14,}/g, "$1…");
  MGP.diag = (r, o) => {
    o = o || {}; const L = ["MG Divertissement · diagnostic d'extraction", "Page : " + redact(o.url || "(texte collé)") + (o.via ? "  [accès : " + o.via + "]" : "") + (o.ct ? "  [" + o.ct.split(";")[0] + "]" : "") + (r.size ? "  [" + r.size + " caractères]" : ""), "Type reconnu : " + r.kind + " · vidéos m3u8 : " + (r.items || []).length];
    (r.items || []).forEach((i, k) => L.push((k + 1) + ". " + redact(i.url) + "\n   titre : " + (i.title || "—") + (i.auto ? " (déduit de l'adresse)" : "") + "\n   image : " + redact(i.image || "—")));
    const c = r.cand; if (c) { L.push("Titres candidats :"); c.titles.slice(0, 14).forEach(x => L.push(" - [" + x.src + "]" + (x.weak ? " (écarté)" : "") + " " + x.t)); L.push("Images candidates :"); c.images.slice(0, 14).forEach(x => L.push(" - [" + x.src + "]" + (x.generic ? " (générique)" : "") + " " + redact(x.u))); }
    if (r.frames && r.frames.length) L.push("Pages liées (iframe) : " + r.frames.map(redact).join(" ; "));
    if (r.snip) L.push("Autour du premier lien m3u8 :\n" + redact(r.snip));
    if (r.note) L.push("Note : " + r.note);
    return L.join("\n");
  };
  MGP.weakTitle = weakTitle; MGP.genericImg = genericImg; MGP.pageTitle = pageTitle;

  /* ============================================================ réseau avec repli */
  MGP.net = { proxy: null, tpl: null };   // proxy() -> { base, id, token } | null ; tpl() -> "https://relais/?u={url}"
  const why = e => e && e.status ? "réponse " + e.status : e && e.name === "AbortError" ? "délai dépassé" : "accès refusé par le navigateur (CORS) ou pas de connexion";
  async function one(u, as, ms) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 12000);
    try {
      const r = await fetch(u, { signal: c.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
      if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      const ct = r.headers.get("content-type") || "";
      const data = as === "blob" ? await r.blob() : await r.text();
      return { data, ct, finalUrl: r.headers.get("x-final-url") || r.url || u };
    } finally { clearTimeout(t); }
  }
  /* Accès réseau de l'application Android (APK) : pas de restriction CORS, redirections suivies, gros fichiers par morceaux. */
  const hasNative = () => typeof window !== "undefined" && window.MGNative && typeof window.MGNative.fetchStart === "function";
  const nfPend = new Map(); let nfSeq = 0;
  if (typeof window !== "undefined") window.onMGFetch = (id, json) => { const p = nfPend.get(id); if (!p) return; let m; try { m = JSON.parse(json); } catch { return; } p(m); };
  function nativeFetch(url, as, ms, ref) {
    return new Promise((resolve, reject) => {
      const id = "f" + (++nfSeq), parts = []; let st = 0, ct = "", fin = url;
      const timer = setTimeout(() => { nfPend.delete(id); const e = new Error("délai dépassé"); e.name = "AbortError"; reject(e); }, (ms || 15000) + 5000);
      nfPend.set(id, m => {
        if (m.kind === "head") { st = m.status; ct = m.ct || ""; fin = m.finalUrl || url; }
        else if (m.kind === "chunk") parts.push(m.data);
        else { clearTimeout(timer); nfPend.delete(id);
          if (m.kind === "error") return reject(new Error(m.error || "erreur réseau"));
          if (st >= 400) { const e = new Error("HTTP " + st); e.status = st; return reject(e); }
          try { const data = as === "blob" ? new Blob(parts.map(b => Uint8Array.from(atob(b), c => c.charCodeAt(0))), { type: ct.split(";")[0].trim() || "application/octet-stream" }) : parts.join(""); resolve({ data, ct, finalUrl: fin }); }
          catch (e) { reject(e); } }
      });
      try { window.MGNative.fetchStart(id, url, JSON.stringify({ as: as === "blob" ? "blob" : "text", timeout: ms || 15000, referer: ref || "" })); } catch (e) { clearTimeout(timer); nfPend.delete(id); reject(e); }
    });
  }
  /* as: "text" | "blob". Essaie dans l'ordre : direct, accès Android (APK), serveur MG, relais personnalisé. */
  async function get(url, as, o) {
    o = o || {}; const reasons = [];
    try { return Object.assign(await one(url, as, o.timeout), { via: "direct" }); } catch (e) { reasons.push("accès direct : " + why(e)); }
    if (o.direct) { const e = new Error(reasons.join(" ; ")); e.reasons = reasons; throw e; }
    if (hasNative()) { try { return Object.assign(await nativeFetch(url, as, o.timeout || 18000, o.referer), { via: "tablette" }); } catch (e) { reasons.push("accès Android : " + (e && e.status ? "réponse " + e.status : (e && e.message) || "échec")); } }
    const px = MGP.net.proxy && MGP.net.proxy();
    if (px) { try { return Object.assign(await one(px.base + "?u=" + encodeURIComponent(url) + "&id=" + encodeURIComponent(px.id) + "&k=" + encodeURIComponent(px.token), as, o.timeout || 18000), { via: "serveur" }); } catch (e) { reasons.push("serveur MG : " + why(e)); } }
    else if (!hasNative()) reasons.push("serveur MG : tablette non appairée");
    const tpl = MGP.net.tpl && MGP.net.tpl();
    if (tpl) { try { const u = /\{url\}/.test(tpl) ? tpl.replace("{url}", encodeURIComponent(url)) : tpl + encodeURIComponent(url); return Object.assign(await one(u, as, o.timeout || 18000), { via: "relais" }); } catch (e) { reasons.push("relais personnalisé : " + why(e)); } }
    const err = new Error("Impossible de récupérer cette adresse (" + reasons.join(" ; ") + ")"); err.reasons = reasons; throw err;
  }
  MGP.fetchText = (u, o) => get(u, "text", o);
  MGP.fetchRaw = (u, o) => get(u, "blob", o);   // contenu brut (guides XMLTV, éventuellement compressés)
  MGP.fetchBlob = async (u, o) => {
    const r = await get(u, "blob", o), b = r.data;
    if (!b || b.size < 120) throw new Error("image vide");
    if (!/^image\//i.test(b.type || "")) { const h = new Uint8Array(await b.slice(0, 12).arrayBuffer()), s = String.fromCharCode(...h); if (!(/^(\x89PNG|\xFF\xD8\xFF|GIF8|RIFF)/.test(s) || /<svg/i.test(await b.slice(0, 300).text()))) throw new Error("ce n'est pas une image"); }
    return r;
  };

  /* ============================================================ page d'accueil / catalogue d'un site
   * Une page d'accueil ne contient pas de flux : elle contient des fiches (lien + affiche + titre). On les liste ; la page de chaque
   * fiche n'est lue qu'au moment de l'ajout (MGP.resolvePage). */
  const NAVLINK = /(login|connexion|inscription|register|signup|contact|dmca|privacy|cgu|cgv|mentions|faq|tag\/|category|categorie|genre\/|page\/\d|\/#|facebook|twitter|telegram|discord|whatsapp|mailto:|javascript:)/i;
  MGP.catalog = function (html, pageUrl) {
    let doc; try { doc = new DOMParser().parseFromString(html, "text/html"); } catch { return []; }
    const bh = doc.querySelector("base[href]"), base = bh ? (absUrl(bh.getAttribute("href"), pageUrl) || pageUrl) : pageUrl;
    const out = [], seen = new Set(), self = String(pageUrl).split("#")[0];
    for (const a of doc.querySelectorAll("a[href]")) {
      const u = absUrl(a.getAttribute("href"), base); if (!isHttp(u) || u.split("#")[0] === self || seen.has(u) || NAVLINK.test(u) || /\.(jpe?g|png|gif|webp|css|js|zip|rar)(\?|$)/i.test(u)) continue;
      const img = a.querySelector("img,[data-src],[style*=background]"); if (!img) continue;
      let src = imgOfEl(img) || img.getAttribute("data-src") || img.getAttribute("data-lazy-src") || img.getAttribute("src") || ""; src = absUrl(src, base);
      if (!src || /^data:/i.test(src) || genericImg(src)) src = "";
      const t = [a.getAttribute("title"), img.getAttribute && img.getAttribute("alt"), (a.querySelector("h1,h2,h3,h4,h5,[class*=title],[class*=name]") || {}).textContent, a.textContent].map(x => clean(x)).find(x => x && !weakTitle(x) && x.length < 140) || "";
      if (!t || !src) continue;
      seen.add(u); out.push({ url: "", pageUrl: u, title: t, image: src, group: "" });
      if (out.length >= 300) break;
    }
    // des cartes de navigation (menu, bannières) partagent souvent la même image : une liste où tout est identique n'est pas un catalogue
    const imgs = new Set(out.map(x => x.image)); return out.length >= 3 && imgs.size >= Math.min(3, out.length) ? out : [];
  };
  /* Lit la page d'une fiche : première vidéo trouvée (page puis lecteurs intégrés), avec titre et image de la page si besoin. */
  MGP.resolvePage = async function (pageUrl) {
    const r = await get(pageUrl, "text", { timeout: 20000 }), fu = r.finalUrl || pageUrl, x = extract(r.data, { url: fu, contentType: r.ct });
    const d = await MGP.deep(x, fu); if (!d.items.length) return null;
    const rr = { items: d.items, meta: d.meta, cand: d.cand, pageUrl: fu };
    MGP.applyMeta(rr.items, rr.meta); MGP.applyCand(rr);
    const it = rr.items[0]; it.server = d.server; return it;
  };
  /* Pages suivantes d'un catalogue : rel=next, « Suivant / Next / » », /page/N. */
  MGP.nextPages = function (html, pageUrl) {
    let doc; try { doc = new DOMParser().parseFromString(html, "text/html"); } catch { return []; }
    const out = [], add = h => { const u = absUrl(h, pageUrl); if (isHttp(u) && u.split("#")[0] !== pageUrl.split("#")[0] && !out.includes(u)) out.push(u); };
    const rn = doc.querySelector('link[rel="next"],a[rel="next"]'); if (rn) add(rn.getAttribute("href"));
    for (const a of doc.querySelectorAll("a[href]")) { const t = (a.textContent || "").trim(), h = a.getAttribute("href") || ""; if (/^(suivant|suivante|next|page suivante|»|›|>>?)$/i.test(t) || /(?:\/page\/\d+|[?&]page=\d+|[?&]p=\d+)/i.test(h) && /^\d+$/.test(t)) add(h); }
    const cur = (pageUrl.match(/(?:\/page\/|[?&]page=|[?&]p=)(\d+)/i) || [])[1]; const n = cur ? +cur : 1;
    return out.filter(u => { const m = u.match(/(?:\/page\/|[?&]page=|[?&]p=)(\d+)/i); return !m || +m[1] === n + 1; }).slice(0, 1);
  };
  /* Analyse complète d'un site : fiches de la page (et des pages suivantes), puis lecture de chaque fiche pour en tirer le flux m3u8.
   * Le titre et l'affiche de la fiche (ce que l'on voit sur le site) priment sur ceux déduits de la page vidéo. */
  MGP.crawl = async function (html, pageUrl, o) {
    o = o || {}; const maxCards = o.maxCards || 120, maxPages = o.maxPages || 4, cards = [], seen = new Set(); let pages = 1, cur = html, curUrl = pageUrl;
    for (;;) {
      for (const c of MGP.catalog(cur, curUrl)) if (!seen.has(c.pageUrl) && cards.length < maxCards) { seen.add(c.pageUrl); cards.push(c); }
      if (cards.length >= maxCards || pages >= maxPages) break;
      const nx = MGP.nextPages(cur, curUrl)[0]; if (!nx) break;
      try { if (o.progress) o.progress({ phase: "pages", pages, cards: cards.length }); const r = await get(nx, "text", { timeout: 20000 }); cur = r.data; curUrl = r.finalUrl || nx; pages++; } catch { break; }
    }
    const out = []; let k = 0, done = 0, fail = 0;
    const work = async () => { while (k < cards.length) { const c = cards[k++]; let it = null;
      try { it = await MGP.resolvePage(c.pageUrl); } catch { /* fiche inaccessible */ }
      done++; if (o.progress) o.progress({ phase: "fiches", done, total: cards.length, found: out.length });
      if (!it || !it.url) { fail++; continue; }
      out.push({ url: it.url, title: c.title, image: c.image || it.image || "", alts: [...(it.alts || []), ...(it.image && it.image !== c.image ? [it.image] : [])], group: c.group || "", pageUrl: c.pageUrl, auto: false }); } };
    await Promise.all([work(), work(), work(), work()]);
    const order = new Map(cards.map((c, i) => [c.pageUrl, i])); out.sort((a, b) => order.get(a.pageUrl) - order.get(b.pageUrl));
    return { items: out, cards: cards.length, pages, fail };
  };
  /* Remonte jusqu'au serveur qui héberge la vidéo : page -> lecteur intégré (iframe) -> lecteur du lecteur… (3 niveaux, 8 pages au plus).
   * Chaque niveau est lu avec la page précédente comme référent (l'accès Android l'envoie : beaucoup de serveurs vidéo l'exigent).
   * Titres et images de tous les niveaux sont gardés : la page d'origine d'abord, le lecteur ensuite. */
  MGP.deep = async function (root, rootUrl, o) {
    o = o || {}; const maxFetch = o.max || 8, maxDepth = o.depth || 3, seen = new Set([rootUrl]), metas = root.meta ? [root.meta] : [], cands = root.cand ? [root.cand] : [], chain = [rootUrl];
    let items = (root.items || []).slice(), q = (root.frames || []).map(u => ({ u, d: 1, ref: rootUrl })), n = 0, server = "";
    while (!items.length && q.length && n < maxFetch) {
      const { u, d, ref } = q.shift(); if (seen.has(u)) continue; seen.add(u); n++;
      try {
        if (o.progress) o.progress(n, u);
        const g = await get(u, "text", { timeout: 15000, referer: ref }), fu = g.finalUrl || u, y = extract(g.data, { url: fu, contentType: g.ct });
        if (y.meta) metas.push(y.meta); if (y.cand) cands.push(y.cand); chain.push(fu);
        if (y.items.length) { items = y.items; server = hostOf(fu); break; }
        if (d < maxDepth) (y.frames || []).forEach(f => q.push({ u: f, d: d + 1, ref: fu }));
      } catch { /* lecteur inaccessible */ }
    }
    const uniq = a => [...new Set(a.filter(Boolean))];
    const meta = metas.length ? { title: (metas.find(m => m.title) || {}).title || "", titles: uniq(metas.flatMap(m => m.titles || [])), image: (metas.find(m => m.image) || {}).image || "", images: uniq(metas.flatMap(m => m.images || [])), site: (metas.find(m => m.site) || {}).site || "" } : null;
    const cand = cands.length ? { titles: cands.flatMap(c => c.titles || []).filter((x, i, a) => a.findIndex(y => y.t === x.t) === i), images: cands.flatMap(c => c.images || []).filter((x, i, a) => a.findIndex(y => y.u === x.u) === i) } : null;
    return { items: finalize(items, rootUrl), meta, cand, chain, server };
  };
  /* Une seule vidéo, titre encore déduit de l'adresse (« ofbax ») : on prend le meilleur titre trouvé dans la page. */
  MGP.applyCand = r => {
    if (!r || !r.items || r.items.length !== 1) return;
    const i = r.items[0]; if (!(i.auto || weakTitle(i.title) || hostish(i.title, i.url, r.pageUrl))) return;
    const hs = [...hostOf(i.url).toLowerCase().split("."), ...hostOf(r.pageUrl || "").toLowerCase().split("."), ...String((r.meta && r.meta.site) || "").toLowerCase().split(/\s+/)].filter(w => w.length > 2);
    const ok = t => t && !weakTitle(t) && t.length < 100 && !hs.includes(t.toLowerCase()) && !/^https?:/i.test(t);
    const order = ["og:title", "twitter:title", "h1", "h2", "itemprop", "près de la vidéo", "script", "meta title", "<title>"];
    const rank = x => { const k = order.findIndex(o => String(x.src || "").startsWith(o)); return k < 0 ? 99 : k; };
    const c = ((r.cand && r.cand.titles) || []).filter(x => !x.weak && ok(x.t) && rank(x) < 99).sort((a, b) => rank(a) - rank(b))[0];
    const t = c ? pageTitle(c.t, r.meta && r.meta.site, hostOf(r.pageUrl || "")) || c.t : "";
    if (ok(t)) { i.title = t; i.auto = false; }
  };

  /* ============================================================ listes imbriquées
   * Une liste M3U peut pointer vers d'autres listes (.m3u, get.php, playlist.php) : on les suit (2 niveaux, 25 listes au plus)
   * pour récupérer tout le contenu. Les flux .m3u8 restent des vidéos. */
  const looksLikeList = u => /\.m3u(?:[?#]|$)/i.test(u) || /(?:get|playlist|list)\.php(?:\?|$)/i.test(u);
  MGP.looksLikeList = looksLikeList;
  MGP.expand = async function (items, o) {
    o = o || {}; const maxFetch = o.max || 25, maxDepth = o.depth || 2; let fetched = 0, followed = 0; const seenList = new Set(o.root ? [o.root] : []);
    async function step(list, depth) {
      const out = [];
      for (const it of list) {
        if (looksLikeList(it.url) && seenList.has(it.url)) continue;   // liste déjà lue (boucle) : on ne la garde pas comme vidéo
        if (depth < maxDepth && fetched < maxFetch && looksLikeList(it.url)) {
          seenList.add(it.url); fetched++;
          try {
            if (o.progress) o.progress(fetched, it);
            const r = await get(it.url, "text", { timeout: 20000 }), p = parseM3U(r.data, r.finalUrl || it.url);
            if (p.kind === "list" && p.entries.length) {
              followed++;
              const sub = p.entries.map(e => ({ url: e.url, title: e.name, image: e.logo, group: e.group || it.title || it.group || "" }));
              out.push(...await step(sub, depth + 1)); continue;
            }
          } catch { /* liste imbriquée inaccessible : l'entrée reste telle quelle */ }
        }
        out.push(it);
      }
      return out;
    }
    const res = await step(items, 0);
    return { items: res, followed };
  };

  /* ============================================================ jaquettes manquantes (Wikipédia, sans clé)
   * Cherche l'article du film ou de la série et prend son image principale (en général l'affiche). Prudent : le titre de l'article
   * doit correspondre au titre cherché (et à l'année si elle est connue), sinon aucune image n'est proposée. */
  const normT = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " et ").replace(/[^a-z0-9]+/g, " ").trim();
  const posterCache = new Map();
  MGP.poster = async function (base, year, kind, o) {
    base = String(base || "").trim(); if (base.length < 2) return "";
    const key = normT(base) + "|" + (year || "") + "|" + (kind || ""); if (posterCache.has(key)) return posterCache.get(key);
    const want = normT(base); let found = "";
    const langs = o && o.langs || ["fr", "en"];
    outer: for (const lang of langs) {
      const qs = kind === "serie" ? [base + (lang === "fr" ? " série télévisée" : " TV series"), base] : [base + (year ? " " + year : "") + " film", base + " film"];
      for (const q of qs) {
        const u = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=5&prop=pageimages&piprop=thumbnail&pithumbsize=500&gsrsearch=" + encodeURIComponent(q);
        let j; try { const r = await get(u, "text", { timeout: 9000 }); j = JSON.parse(r.data); } catch { continue; }
        const pages = Object.values((j && j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
        for (const p of pages) {
          if (!p.thumbnail || !p.thumbnail.source) continue;
          const par = (/\(([^)]*)\)\s*$/.exec(p.title) || [])[1] || "", tt = normT(p.title.replace(/\s*\([^)]*\)\s*$/, ""));
          if (tt !== want && !(want.length >= 5 && (tt.startsWith(want + " ") || want.startsWith(tt + " ")) && Math.abs(tt.length - want.length) <= 12)) continue;
          const py = (/(?:19|20)\d\d/.exec(par) || [])[0];
          if (year && py && +py !== +year) continue;
          if (kind === "serie" ? /\b(film|movie)\b/i.test(par) && !/s[ée]rie|series|tv/i.test(par) : /s[ée]rie|tv series|television|album|jeu vid|video game/i.test(par)) continue;
          found = p.thumbnail.source; break outer;
        }
      }
    }
    posterCache.set(key, found); return found;
  };

  /* ============================================================ genres (classement des films)
   * genreOf(texte) : reconnaît un genre dans un libellé de groupe (« FR | Films d'action ») ou dans la première phrase d'un article
   * (« film d'animation américain »). C'est le mot-clé qui apparaît le plus tôt qui gagne. genre(titre, année) : le cherche sur Wikipédia. */
  MGP.GENRES = ["Action", "Aventure", "Animation", "Comédie", "Drame", "Fantastique", "Science-fiction", "Horreur", "Thriller", "Policier", "Romance", "Guerre", "Western", "Documentaire", "Famille", "Musical", "Historique", "Biopic"];
  const GRX = [["Animation", /animation|anim[ée]|dessin anim|cartoon/], ["Documentaire", /documentaire|documentary/], ["Western", /western|spaghetti/], ["Guerre", /guerre|war film|war drama|militaire/], ["Horreur", /horreur|[ée]pouvante|horror|slasher|gore/],
    ["Science-fiction", /science[- ]fiction|sci[- ]?fi|space opera|dystopi|anticipation/], ["Fantastique", /fantastique|fantasy|f[ée]erique|magique/], ["Thriller", /thriller|suspense|espionnage|spy|psychologique/], ["Policier", /policier|polar\b|crime|criminel|film noir|enqu[êe]te|gangster|mafia|heist|braquage/],
    ["Biopic", /biopic|biographi|biography/], ["Musical", /musical|com[ée]die musicale|musique/], ["Romance", /romance|romantique|romantic|sentimental|amour/], ["Comédie", /com[ée]die|comedy|humoristique|com[ée]dique/],
    ["Aventure", /aventure|adventure/], ["Action", /\baction\b|arts martiaux|martial arts|catastrophe|disaster/], ["Drame", /drame|drama\b|dramatique/], ["Famille", /famille|family|familial|jeunesse|enfant/], ["Historique", /historique|historical|p[ée]plum|costume|epic|[ée]pop[ée]e/]];
  MGP.genreOf = function (t) {
    t = String(t || "").toLowerCase().normalize("NFC"); if (!t) return ""; let best = "", at = 1e9;
    for (const [g, rx] of GRX) { const m = rx.exec(t); if (m && m.index < at) { at = m.index; best = g; } }
    return best;
  };
  const genreCache = new Map();
  MGP.genre = async function (base, year, kind, o) {
    base = String(base || "").trim(); if (base.length < 2) return "";
    const key = normT(base) + "|" + (year || "") + "|" + (kind || ""); if (genreCache.has(key)) return genreCache.get(key);
    const want = normT(base); let found = "";
    outer: for (const lang of (o && o.langs || ["fr", "en"])) {
      const qs = kind === "serie" ? [base + (lang === "fr" ? " série télévisée" : " TV series"), base] : [base + (year ? " " + year : "") + " film", base + " film"];
      for (const q of qs) {
        const u = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=0&gsrlimit=5&prop=extracts&exintro=1&explaintext=1&exsentences=2&exlimit=5&gsrsearch=" + encodeURIComponent(q);
        let j; try { const r = await get(u, "text", { timeout: 9000 }); j = JSON.parse(r.data); } catch { continue; }
        const pages = Object.values((j && j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
        for (const p of pages) {
          if (!p.extract) continue;
          const par = (/\(([^)]*)\)\s*$/.exec(p.title) || [])[1] || "", tt = normT(p.title.replace(/\s*\([^)]*\)\s*$/, ""));
          if (tt !== want && !(want.length >= 5 && (tt.startsWith(want + " ") || want.startsWith(tt + " ")) && Math.abs(tt.length - want.length) <= 12)) continue;
          const py = (/(?:19|20)\d\d/.exec(par) || [])[0]; if (year && py && +py !== +year) continue;
          if (kind !== "serie" && /s[ée]rie|tv series|television|album|jeu vid|video game/i.test(par)) continue;
          const g = MGP.genreOf(p.extract.split(/\n/)[0].slice(0, 260)); if (g) { found = g; break outer; }
        }
      }
    }
    genreCache.set(key, found); return found;
  };

  /* ============================================================ Xtream Codes (serveur + identifiant + mot de passe) */
  const XT = {};
  /* « host:port », « http://host:port/ », ou une adresse get.php / player_api.php collée en entier -> origine du serveur (avec son éventuel dossier). */
  XT.norm = s => { s = String(s || "").trim(); if (!s) return ""; if (!/^https?:\/\//i.test(s)) s = "http://" + s; try { const u = new URL(s); return u.origin + u.pathname.replace(/\/(player_api|get|panel_api|xmltv)\.php.*$/i, "").replace(/\/+$/, ""); } catch { return ""; } };
  /* Adresse M3U d'un fournisseur Xtream (get.php?username=…&password=…) -> { server, user, pass }, sinon null. */
  XT.fromUrl = u => { try { const x = new URL(u), user = x.searchParams.get("username"), pass = x.searchParams.get("password"); return user && pass && /\.php$/i.test(x.pathname) ? { server: XT.norm(x.origin + x.pathname), user, pass } : null; } catch { return null; } };
  XT.url = (c, id, ext) => c.server + "/live/" + encodeURIComponent(c.user) + "/" + encodeURIComponent(c.pass) + "/" + id + "." + (ext || "m3u8");
  XT.api = async (c, action, extra) => {
    const q = "username=" + encodeURIComponent(c.user) + "&password=" + encodeURIComponent(c.pass) + (action ? "&action=" + action : "") + (extra || "");
    const r = await get(c.server + "/player_api.php?" + q, "text", { timeout: action ? 60000 : 20000 });
    try { return { json: JSON.parse(r.data), via: r.via }; } catch { throw new Error("Ce serveur ne répond pas comme un serveur Xtream (réponse illisible : adresse ou port incorrect ?)."); }
  };
  /* Vérifie les identifiants. Retourne { info: { status, exp, max, act, trial }, via }. */
  XT.login = async c => {
    const { json, via } = await XT.api(c, ""), ui = json && json.user_info;
    if (!ui) throw new Error("Ce serveur ne répond pas comme un serveur Xtream.");
    if (+ui.auth !== 1) throw new Error("Identifiant ou mot de passe refusé par le serveur.");
    const st = String(ui.status || "Active"); if (!/^active$/i.test(st)) throw new Error("Compte non actif (" + st + ").");
    return { info: { status: st, exp: ui.exp_date && +ui.exp_date ? +ui.exp_date * 1000 : 0, max: +ui.max_connections || 0, act: +ui.active_cons || 0, trial: String(ui.is_trial) === "1", formats: ui.allowed_output_formats || [] }, via };
  };
  /* Chaînes en direct : [{ sid, name, logo, group, url, epg }] */
  XT.live = async c => {
    const [cats, str] = await Promise.all([XT.api(c, "get_live_categories"), XT.api(c, "get_live_streams")]);
    const cm = new Map(); (Array.isArray(cats.json) ? cats.json : []).forEach(x => cm.set(String(x.category_id), clean(x.category_name)));
    const list = Array.isArray(str.json) ? str.json : [];
    return { via: str.via, channels: list.filter(x => x && x.stream_id != null).map(x => ({ sid: x.stream_id, title: clean(x.name), image: isHttp(x.stream_icon) ? x.stream_icon : "", group: cm.get(String(x.category_id)) || "Sans catégorie", epg: x.epg_channel_id || "", tid: x.epg_channel_id || "", url: XT.url(c, x.stream_id) })) };
  };
  MGP.xtream = XT;
  /* Une page https ne peut pas lire un flux http:// (contenu mixte bloqué par le navigateur). */
  MGP.mixed = u => typeof location !== "undefined" && location.protocol === "https:" && /^http:\/\//i.test(String(u || ""));

  /* ============================================================ lecteur HLS renforcé (lecture native du navigateur) */
  const DELAYS = [1500, 3000, 5000, 8000, 12000, 15000];
  MGP.nativeHls = () => { try { return !!document.createElement("video").canPlayType("application/vnd.apple.mpegurl"); } catch { return false; } };
  const MSG = {
    1: "Lecture interrompue.", 2: "Problème de connexion avec le flux.", 3: "Le flux est endommagé ou son format n'est pas lisible.",
    4: "Flux introuvable, expiré, ou format non pris en charge par ce navigateur."
  };

  function Player(video, cb) { this.v = video; this.cb = cb || {}; this.state = "idle"; this.live = false; this.levels = null; this.level = -1; this.master = ""; this._h = []; this._t = []; this._id = 0; }
  Player.prototype._set = function (s, x) { this.state = s; if (this.cb.onstate) this.cb.onstate(s, x || {}); };
  Player.prototype._on = function (ev, fn) { const f = fn.bind(this); this.v.addEventListener(ev, f); this._h.push([ev, f]); };
  Player.prototype._clear = function () { this._h.forEach(([e, f]) => this.v.removeEventListener(e, f)); this._h = []; this._t.forEach(t => { clearTimeout(t); clearInterval(t); }); this._t = []; };
  Player.prototype.load = function (url, o) {
    o = o || {}; this._clear(); const id = ++this._id; this.url = this.src = url; this.live = !!o.live; this.hint = !!o.live; this.probeLive = undefined; this.attempt = 0; this.startAt = +o.start || 0; this.levels = null; this.level = -1; this.master = ""; this.stall = 0; this.lastT = -1; this.playedOnce = false;
    if (MGP.isHls(url) && !MGP.nativeHls()) { this._set("error", { fatal: true, title: "Ce navigateur ne lit pas le HLS (m3u8)", detail: "Utilisez une version récente de Chrome ou de Safari.", noRetry: true }); return; }
    const v = this.v;
    this._on("loadedmetadata", () => { this._applyLive(); if (this._pendingSeek && isFinite(v.duration) && !this.live) { try { v.currentTime = Math.min(this._pendingSeek, Math.max(0, v.duration - 3)); } catch { /* ignoré */ } } this._pendingSeek = 0; });
    this._on("waiting", () => { clearTimeout(this._w); this._w = setTimeout(() => { if (!v.paused && v.readyState < 3) this._set("buffering"); }, 700); });
    this._on("stalled", () => { clearTimeout(this._w); this._w = setTimeout(() => { if (!v.paused && v.readyState < 3) this._set("buffering"); }, 1200); });
    this._on("playing", () => { clearTimeout(this._w); clearTimeout(this._rt); this.playedOnce = true; this._set("playing"); clearTimeout(this._ok); this._ok = setTimeout(() => { this.attempt = 0; }, 6000); });
    this._on("canplay", () => { if (!v.paused && this.state !== "playing") this._set("playing"); });
    this._on("pause", () => { if (!v.ended && this.state !== "error" && this.state !== "reconnecting") this._set("paused"); });
    this._on("ended", () => { if (this.live) this._again("Le direct s'est arrêté."); else this._set("ended"); });
    this._on("error", () => { const e = v.error, c = e ? e.code : 0; if (c === 1) return; this._again(MSG[c] || "Erreur de lecture.", c); });
    this._t.push(setInterval(() => this._watch(), 3000));
    this._attach(); this._probe(url, id);
  };
  /* Direct ou non : la playlist fait foi (pas de #EXT-X-ENDLIST = direct) ; sinon la durée annoncée ; sinon l'indication de l'appelant. */
  Player.prototype._applyLive = function () {
    const v = this.v; let L;
    if (this.probeLive !== undefined) L = this.probeLive; else if (v.duration === Infinity) L = true; else if (v.readyState >= 1) L = false; else L = this.hint;
    if (L !== this.live) { this.live = L; if (this.cb.onlive) this.cb.onlive(L); }
  };
  Player.prototype._attach = function () {
    const v = this.v; this._pendingSeek = this.startAt || 0; this._set("loading");
    try { v.src = this.src; v.load(); } catch { /* ignoré */ }
    const p = v.play(); if (p && p.catch) p.catch(() => { /* démarrage automatique refusé : l'utilisateur appuiera sur lecture */ if (v.paused && this.state === "loading") this._set("paused"); });
  };
  /* Lit le « master » pour proposer les qualités et savoir s'il s'agit d'un direct (accès direct uniquement : sinon pas de menu). */
  Player.prototype._probe = async function (url, id) {
    if (!MGP.isHls(url)) return;
    try {
      const r = await get(url, "text", { direct: true, timeout: 7000 }); if (id !== this._id) return;
      const p = parseM3U(r.data, r.finalUrl || url);
      if (p.kind === "master") {
        if (p.variants.length > 1) { this.levels = p.variants; this.master = url; if (this.cb.onlevels) this.cb.onlevels(p.variants); }
        try { const r2 = await get(p.variants[0].url, "text", { direct: true, timeout: 6000 }); if (id !== this._id) return; const q = parseM3U(r2.data, r2.finalUrl || p.variants[0].url); if (q.kind === "media") { this.probeLive = q.live; this._applyLive(); } } catch { /* variante illisible : on se fie à la durée */ }
      } else if (p.kind === "media") { this.probeLive = p.live; this._applyLive(); if (p.encrypted && p.method !== "AES-128" && this.cb.onnote) this.cb.onnote("Flux chiffré (" + p.method + ") : la lecture peut échouer."); }
    } catch { /* pas d'accès aux playlists (CORS) : la lecture continue sans menu de qualité */ }
  };
  Player.prototype._again = function (reason, code) {
    if (this.state === "reconnecting") return;
    const max = (this.live || this.hint) ? DELAYS.length : 3;
    if (this.attempt >= max) { this._set("error", { fatal: true, title: this.playedOnce ? "Le flux s'est interrompu" : "Impossible de lire ce flux", detail: reason + ((this.live || this.hint) ? " Vérifiez l'adresse et la connexion." : ""), code }); return; }
    const delay = DELAYS[Math.min(this.attempt, DELAYS.length - 1)]; this.attempt++;
    this._set("reconnecting", { n: this.attempt, of: max, delay, reason });
    clearTimeout(this._rt); this._rt = setTimeout(() => this._reload(), delay); this._t.push(this._rt);
  };
  Player.prototype._healthy = function () { const v = this.v; return !v.paused && !v.error && v.readyState >= 3 && !v.ended; };
  Player.prototype._reload = function () { clearTimeout(this._rt); if (this._healthy()) { this._set("playing"); return; }  const t = this.v.currentTime; this.startAt = !this.live && t > 2 ? t : (this.startAt || 0); this._attach(); if (this.probeLive === undefined || !this.levels) this._probe(this.url, this._id); };
  Player.prototype._watch = function () {
    const v = this.v; if (this.state !== "playing" && this.state !== "buffering") { this.stall = 0; return; }
    if (v.paused) { this.stall = 0; return; }
    if (Math.abs(v.currentTime - this.lastT) < 0.05) { this.stall += 3; } else { this.stall = 0; this.lastT = v.currentTime; }
    if (this.stall >= 15) { this.stall = 0; this._again("Plus d'image depuis 15 secondes."); }
  };
  Player.prototype.retry = function () { this.attempt = 0; this._reload(); };
  Player.prototype.setLevel = function (i) {
    if (!this.levels) return; this.level = i; const keep = this.live ? 0 : this.v.currentTime;
    this.src = i < 0 ? this.master : this.levels[i].url; this.startAt = keep; this.attempt = 0; this._attach(); if (this.cb.onlevel) this.cb.onlevel(i);
  };
  Player.prototype.behind = function () { const s = this.v.seekable; return this.live && s && s.length ? Math.max(0, s.end(s.length - 1) - this.v.currentTime) : 0; };
  Player.prototype.goLive = function () { const s = this.v.seekable; if (s && s.length) { try { this.v.currentTime = Math.max(0, s.end(s.length - 1) - 0.8); } catch { /* ignoré */ } } this.v.play().catch(() => { }); };
  Player.prototype.info = function () {
    const v = this.v, b = v.buffered; let ahead = 0; for (let i = 0; i < b.length; i++) if (v.currentTime >= b.start(i) && v.currentTime <= b.end(i)) ahead = b.end(i) - v.currentTime;
    const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
    return { size: v.videoWidth ? v.videoWidth + "×" + v.videoHeight : "", ahead, dropped: q ? q.droppedVideoFrames : 0, live: this.live, behind: this.behind(), level: this.level, state: this.state, attempt: this.attempt };
  };
  Player.prototype.destroy = function (keepSrc) { this._id++; this._clear(); clearTimeout(this._w); clearTimeout(this._ok); this.state = "idle"; this.levels = null; if (!keepSrc) { try { this.v.removeAttribute("src"); this.v.load(); } catch { /* ignoré */ } } };
  MGP.Player = Player;

  root.MGP = MGP;
  if (typeof module !== "undefined" && module.exports) module.exports = MGP;
})(typeof window !== "undefined" ? window : globalThis);
