#!/usr/bin/env node
/*
 * MG Divertissement – serveur local de synchronisation (v1.0)
 * Aucune dépendance : HTTP(S) + WebSocket (RFC 6455) implémentés avec les modules Node.js standard.
 * Réseau local uniquement : les connexions hors réseau privé sont refusées.
 *
 *   node sync-server.js [--app ../mg-multimedia] [--remote ../mg-remote] [--remote-port 8080] [--addr 192.168.43.1] [--port 8443] [--plain] [--data ./data]
 *                       [--cert certs/server.crt --key certs/server.key] [--sim-latency 40,25]
 */
"use strict";
const http = require("http"), https = require("https"), fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os"), dns = require("dns").promises, net = require("net"), QR = require("./qr.js");

/* ------------------------------------------------------------------ configuration */
const AV = process.argv.slice(2);
const arg = (k, d) => { const i = AV.indexOf("--" + k); if (i < 0) return d; const v = AV[i + 1]; return v && !v.startsWith("--") ? v : true; };
const DIR = __dirname;
const DATA = path.resolve(arg("data", path.join(DIR, "data")));
const LOGS = path.join(DATA, "logs");
fs.mkdirSync(LOGS, { recursive: true });
const CERT = path.resolve(arg("cert", path.join(DIR, "certs", "server.crt")));
const KEY = path.resolve(arg("key", path.join(DIR, "certs", "server.key")));
const TLS = fs.existsSync(CERT) && fs.existsSync(KEY) && !arg("plain", false);
const PORT = +arg("port", TLS ? 8443 : 8080);
const HOST = arg("host", "0.0.0.0");
const APP = arg("app", null) ? path.resolve(arg("app")) : null;
const REMOTE = arg("remote", null) ? path.resolve(arg("remote")) : null;   /* télécommande iPhone servie sur /remote/ */
const PLAIN_PORT = TLS && (REMOTE || APP) ? (+arg("remote-port", 8080) || 0) : 0;   /* port HTTP simple (sans certificat) : iPhone et tablettes se connectent par QR, sans installer ca.crt */
const SIM = (() => { const v = arg("sim-latency", null); if (!v || v === true) return null; const [b, j] = String(v).split(",").map(Number); return { base: b || 0, jit: j || 0 }; })();
const CFG = { maxDevices: 2, preferredMaster: "", maxTransferMB: 1024, lead: 600, graceMs: 5000, allowedOrigins: [] };
try { Object.assign(CFG, JSON.parse(fs.readFileSync(path.join(DATA, "config.json"), "utf8"))); } catch { /* valeurs par défaut */ }
const PAIR_TTL = (+arg("pair-ttl", 600) || 600) * 1000;   // durée de validité du code d'appairage (secondes, 600 par défaut)
const MAXP = 1 << 20;            // charge utile maximale d'une trame (1 Mo)
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/* ------------------------------------------------------------------ journal */
const LOGF = path.join(LOGS, "sync.log");
function log(level, msg, data) {
  const line = new Date().toISOString() + " " + level.padEnd(5) + " " + msg + (data !== undefined ? " " + JSON.stringify(data) : "");
  console.log(line);
  try { fs.appendFileSync(LOGF, line + "\n"); if (fs.statSync(LOGF).size > 1e6) fs.renameSync(LOGF, LOGF + ".1"); } catch { /* journal best effort */ }
}

/* ------------------------------------------------------------------ état persistant (appareils appairés) */
const SF = path.join(DATA, "state.json");
let ST = { secret: crypto.randomBytes(32).toString("hex"), devices: {}, order: [] };
try { ST = Object.assign(ST, JSON.parse(fs.readFileSync(SF, "utf8"))); } catch { /* premier démarrage */ }
const saveState = () => fs.writeFileSync(SF, JSON.stringify(ST, null, 1), { mode: 0o600 });
saveState();
const REM = new Map(), TEL = new Map(), RC = new Map();   // télécommandes connectées, télémétrie des tablettes, commandes en attente d'accusé
const tokenOf = id => crypto.createHmac("sha256", ST.secret).update(id).digest("base64url");
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* ------------------------------------------------------------------ appairage */
let PAIR = null, ADDRS = [];
function lanAddrs() {
  const a = []; try { for (const l of Object.values(os.networkInterfaces())) for (const x of l || []) if (x.family === "IPv4" && !x.internal) a.push(x.address); } catch { /* Android restreint parfois la liste */ }
  return a;
}
// État lisible par infos-serveur.sh : adresses, port, code d'appairage et son échéance, appareils appairés.
let lastInfos = "";
function writeInfos() {
  try {
    const names = (ST.order || []).filter(id => ST.devices[id]).map(id => ST.devices[id].name);
    const j = JSON.stringify({ pid: process.pid, port: PORT, tls: TLS, addrs: ADDRS, code: PAIR && PAIR.code, exp: PAIR && PAIR.exp, ttl: PAIR_TTL, devices: names, remotes: [...REM.values()].map(r => r.name), max: CFG.maxDevices, iphone: REMOTE ? ADDRS.map(a => (PLAIN_PORT || !TLS ? "http" : "https") + "://" + a + ":" + (PLAIN_PORT || PORT) + "/remote/") : [] }, null, 1);
    if (j !== lastInfos) { fs.writeFileSync(path.join(DATA, "serveur-infos.json"), j, { mode: 0o600 }); lastInfos = j; }
  } catch { /* ignore */ }
}
function newPair(quiet) {
  PAIR = { code: String(crypto.randomInt(0, 1e6)).padStart(6, "0"), exp: Date.now() + PAIR_TTL };
  try { fs.writeFileSync(path.join(DATA, "pairing-code.txt"), PAIR.code + "\n", { mode: 0o600 }); } catch { /* ignore */ }
  writeInfos();
  const min = Math.round(PAIR_TTL / 6e4);
  if (quiet) console.log("  Nouveau code d'appairage : " + PAIR.code + "  (le précédent a expiré)");
  else console.log("\n  ┌──────────────────────────────────────────┐\n  │  CODE D'APPAIRAGE : " + PAIR.code + "  (valable " + (min >= 1 ? min + " min" : Math.round(PAIR_TTL / 1e3) + " s") + ")  │\n  └──────────────────────────────────────────┘\n");
}
newPair();
const pairTries = new Map();     // ip -> [horodatages]
function pairAllowed(ip) { const now = Date.now(), l = (pairTries.get(ip) || []).filter(t => now - t < 60e3); l.push(now); pairTries.set(ip, l); return l.length <= 5; }

/* ------------------------------------------------------------------ réseau privé uniquement */
function isPrivate(addr) {
  if (!addr) return false;
  addr = addr.replace(/^::ffff:/, "");
  if (addr === "::1" || /^fe80:/i.test(addr) || /^f[cd][0-9a-f]{2}:/i.test(addr)) return true;
  const m = addr.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/); if (!m) return false;
  const a = +m[1], b = +m[2];
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/* ------------------------------------------------------------------ HTTP : application statique + diagnostic */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webm": "video/webm", ".mp4": "video/mp4" };
const DIAG = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Diagnostic MG Sync</title>
<body style="font:16px system-ui;background:#0b1220;color:#e8eefc;padding:20px;max-width:640px;margin:auto"><h2>Diagnostic de connexion</h2><pre id="o" style="white-space:pre-wrap;line-height:1.5">Connexion…</pre>
<script>
const o=document.getElementById("o"),L=[];const log=t=>{L.push(t);o.textContent=L.join("\\n")};
log("Page : "+location.origin+(isSecureContext?"  (contexte sécurisé ✔)":"  (contexte NON sécurisé ✘)"));
let ws;try{ws=new WebSocket((location.protocol==="https:"?"wss":"ws")+"://"+location.host+"/sync")}catch(e){log("Échec : "+e)}
const rtts=[];ws.onerror=()=>log("Erreur de connexion. Si la page est en https, vérifiez que le certificat de l'autorité (ca.crt) est installé sur la tablette.");
ws.onopen=()=>{log("WebSocket ouvert ✔");let n=0;const t=setInterval(()=>{if(n++>=20){clearInterval(t);const s=[...rtts].sort((a,b)=>a-b),m=s[s.length>>1]||0,j=s.length?s[s.length-1]-s[0]:0;log("\\nRTT médian : "+m.toFixed(1)+" ms | min "+(s[0]||0).toFixed(1)+" | max "+(s[s.length-1]||0).toFixed(1)+" | écart "+j.toFixed(1)+" ms");log(m<30?"Qualité : excellente ✔":m<80?"Qualité : correcte":"Qualité : faible – rapprochez les tablettes ou réduisez le trafic Wi-Fi");ws.close();return}ws.send(JSON.stringify({t:"diag",c:performance.now()}))},150)};
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.t==="diag")rtts.push(performance.now()-m.c)};
</script>`;

/* ------------------------------------------------------------------ relais (optionnel) : /proxy?u=<adresse>&id=<tablette>&k=<jeton>
 * Permet à une tablette APPAIRÉE de récupérer une page, une liste M3U ou une image que le navigateur n'a pas le droit d'ouvrir
 * directement (blocage CORS) : l'application s'en sert pour extraire des vidéos m3u8 et leurs jaquettes depuis un lien.
 * Garde-fous : jeton de la tablette obligatoire, GET seulement, http(s) seulement, boucle locale et liens-locaux refusés, 25 Mo max, 15 s max. */
const PROXY_MAX = 25 * 1048576, PROXY_UA = "Mozilla/5.0 (Linux; Android 13; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
const badHost = ip => net.isIP(ip) === 4 ? /^(127\.|0\.|169\.254\.)/.test(ip) : net.isIP(ip) === 6 ? /^(::1$|::$|fe[89ab])/i.test(ip) || /^::ffff:(127\.|0\.|169\.254\.)/i.test(ip) : true;
async function proxyReq(req, res, q, hdr) {
  const cors = { ...hdr, "access-control-allow-origin": "*", "cache-control": "no-store" };
  const fail = (c, m) => { res.writeHead(c, { ...cors, "content-type": "text/plain; charset=utf-8" }); res.end(m); };
  const id = String(q.get("id") || ""), k = String(q.get("k") || "");
  if (!ST.devices[id] || !safeEq(k, tokenOf(id))) { log("WARN", "Relais : authentification refusée", { ip: req.socket.remoteAddress }); return fail(401, "Appareil non appairé"); }
  let u; try { u = new URL(String(q.get("u") || "")); } catch { return fail(400, "Adresse invalide"); }
  try {
    for (let hop = 0; hop < 5; hop++) {
      if (!/^https?:$/.test(u.protocol)) return fail(400, "Seules les adresses http(s) sont acceptées");
      const host = u.hostname.replace(/^\[|\]$/g, "");
      const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
      if (!addrs.length || addrs.some(a => badHost(a.address))) return fail(403, "Adresse refusée (boucle locale ou lien-local)");
      const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "user-agent": PROXY_UA, accept: "*/*", "accept-language": "fr,en;q=0.8" } });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = new URL(r.headers.get("location"), u); continue; }
      const chunks = []; let n = 0;
      for await (const c of r.body) { n += c.length; if (n > PROXY_MAX) return fail(413, "Réponse trop volumineuse (25 Mo maximum)"); chunks.push(c); }
      log("INFO", "Relais", { host: u.hostname, status: r.status, ko: Math.round(n / 1024) });
      res.writeHead(r.status, { ...cors, "content-type": r.headers.get("content-type") || "application/octet-stream", "x-final-url": u.href, "access-control-expose-headers": "x-final-url" });
      return res.end(Buffer.concat(chunks));
    }
    return fail(508, "Trop de redirections");
  } catch (e) { return fail(502, "Le serveur n'a pas pu joindre cette adresse : " + (e.cause && e.cause.code || e.name || "erreur")); }
}
/* ------------------------------------------------------------------ connexion simplifiée de l'iPhone (QR code) */
const norm = a => String(a || "").replace(/^::ffff:/, "");
// Seule la tablette qui héberge le serveur (connexion venant de sa propre adresse) peut afficher le QR : il contient le code d'appairage.
const selfReq = req => { const r = norm(req.socket.remoteAddress), l = norm(req.socket.localAddress); return r === l || r === "::1" || r.startsWith("127."); };
function bestAddr(req) {
  if (typeof arg("addr", null) === "string") return arg("addr");      // --addr 192.168.43.1 : impose l'adresse annoncée dans le QR
  const l = norm(req.socket.localAddress);
  if (net.isIPv4(l) && !l.startsWith("127.")) return l;
  const a = ADDRS.length ? ADDRS : lanAddrs();
  return a.find(x => /^192\.168\.\d+\.1$|^172\.20\.10\.1$/.test(x)) || a[0] || null;     // de préférence l'adresse du point d'accès
}
function remoteLink(req, tablette) {
  if (tablette ? !APP : !REMOTE) return null;
  const ip = bestAddr(req); if (!ip) return null;
  if (!PAIR || Date.now() > PAIR.exp) newPair(true);
  const proto = PLAIN_PORT || !TLS ? "http" : "https";
  return { url: proto + "://" + ip + ":" + (PLAIN_PORT || PORT) + (tablette ? "/" : "/remote/") + "#c=" + PAIR.code, ip, code: PAIR.code, exp: PAIR.exp };
}
function cardSvg(L) {
  const q = QR.svg(L.url, 300).replace("<svg ", '<svg x="30" y="24" '), c = L.code.slice(0, 3) + " " + L.code.slice(3);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 436" width="360" height="436"><rect width="360" height="436" rx="26" fill="#fff"/>${q}<text x="180" y="374" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-size="40" font-weight="700" fill="#0b0f17" letter-spacing="3">${c}</text><text x="180" y="410" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-size="15" fill="#5b6575">Visez ce QR avec l’appareil photo de l’iPhone</text></svg>`;
}
const CONNEXION = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connecter l'iPhone</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f17;color:#e8eefc;font:16px/1.5 system-ui,Arial,sans-serif}main{width:min(92vw,520px);text-align:center;padding:20px 0}h1{font-size:26px;margin:0 0 6px}p{color:#9aa6bd;margin:6px 0}img{width:min(78vw,56vh,380px);border-radius:22px;margin:16px 0;background:#fff}ol{text-align:left;color:#c4cee3;padding-left:22px}#s{margin-top:14px;padding:12px;border-radius:14px;background:#141c2c;font-weight:600}#s.ok{background:#0f3d2b;color:#6ee7a8}</style></head><body><main>
<h1>Connecter l’iPhone</h1><p>Aucune adresse ni code à taper.</p><img id="q" alt="QR code de connexion" src="/pair-qr.svg">
<ol><li>Ouvrez l’appareil photo de l’iPhone.</li><li>Visez le QR code et touchez le lien qui s’affiche.</li><li>La télécommande s’ouvre et se connecte toute seule.</li></ol><div id="s">En attente de l’iPhone…</div></main>
<script>let last="";async function t(){try{const r=await fetch("/pair-state",{cache:"no-store"}),j=await r.json();if(j.code!==last){last=j.code;document.getElementById("q").src="/pair-qr.svg?t="+Date.now()}
const s=document.getElementById("s");if(j.remotes.length){s.className="ok";s.textContent="✓ Connecté : "+j.remotes.join(", ")}else{s.className="";s.textContent=j.ok?"En attente de l’iPhone…":"Télécommande non disponible sur ce serveur"}}catch{document.getElementById("s").textContent="Serveur injoignable"}}t();setInterval(t,3000)</script></body></html>`;
/* Appairage automatique de la tablette qui héberge le serveur : elle obtient le code sans rien taper.
   Réservé à cette tablette (connexion venant de sa propre adresse) ET à l'application MG (en-tête Origin contrôlé par le navigateur). */
const AUTO_ORIGINS = ["https://lahbib-colab.github.io"];
function originOk(o, req) {
  if (AUTO_ORIGINS.includes(o)) return true;
  try { const u = new URL(o); const h = u.hostname; if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return true; const l = norm(req.socket.localAddress); return h === l || h === bestAddr(req); } catch { return false; }
}
function autoPair(req, res, hdr) {
  const o = req.headers.origin || "", h = { ...hdr, "cache-control": "no-store", "content-type": "application/json", vary: "Origin" };
  if (!selfReq(req) || (o && !originOk(o, req))) { res.writeHead(403, h); return res.end('{"ok":false}'); }
  if (o) h["access-control-allow-origin"] = o;
  if (!PAIR || Date.now() > PAIR.exp) newPair(true);
  res.writeHead(200, h); return res.end(JSON.stringify({ ok: true, code: PAIR.code, tablets: [...DEV.values()].length }));
}
function onHttp(req, res, plain) {
  if (!isPrivate(req.socket.remoteAddress)) { res.writeHead(403); return res.end(); }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  let p; try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400); return res.end(); }
  const hdr = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
  if (p === "/healthz") { res.writeHead(200, { ...hdr, "access-control-allow-origin": "*", "content-type": "application/json", "cache-control": "no-store" }); return res.end(JSON.stringify({ mgsync: 1, v: 1, tls: TLS, qr: 1, remote: !!REMOTE, app: !!APP, self: selfReq(req), time: Date.now() })); }
  if (plain && p === "/" && !APP) { res.writeHead(302, { ...hdr, location: "/remote/" }); return res.end(); }
  if (p === "/auto-pair") return autoPair(req, res, hdr);
  if (p === "/pair-qr.svg" || p === "/connexion" || p === "/pair-state") {
    if (!selfReq(req)) { res.writeHead(403, { ...hdr, "content-type": "text/plain; charset=utf-8" }); return res.end("Cette page ne s'ouvre que sur la tablette qui héberge le serveur."); }
    const L = remoteLink(req, new URL(req.url, "http://x").searchParams.get("pour") === "tablette"), no = { ...hdr, "cache-control": "no-store" };
    if (p === "/pair-state") { res.writeHead(200, { ...no, "content-type": "application/json" }); return res.end(JSON.stringify({ ok: !!L, code: PAIR && PAIR.code, exp: PAIR && PAIR.exp, remotes: [...REM.values()].map(r => r.name) })); }
    if (p === "/connexion") { res.writeHead(200, { ...no, "content-type": "text/html; charset=utf-8" }); return res.end(CONNEXION); }
    if (!L) { res.writeHead(404, { ...no, "content-type": "text/plain; charset=utf-8" }); return res.end(REMOTE ? "Adresse du serveur introuvable (point d'accès Wi-Fi activé ?)" : "Le serveur n'a pas été lancé avec la télécommande (dossier mg-remote introuvable)."); }
    res.writeHead(200, { ...no, "content-type": "image/svg+xml" }); return res.end(cardSvg(L));
  }
  if (p === "/proxy") return proxyReq(req, res, new URL(req.url, "http://x").searchParams, hdr);
  if (p === "/diag") { res.writeHead(200, { ...hdr, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(DIAG); }
  let ROOT = APP;
  if (REMOTE && (p === "/remote" || p.startsWith("/remote/"))) {
    if (p === "/remote") { res.writeHead(302, { ...hdr, location: "/remote/" }); return res.end(); }
    ROOT = REMOTE; p = p.slice(7);
  }
  if (!ROOT) { res.writeHead(404, hdr); return res.end("Serveur de synchronisation MG. Ouvrez /diag pour tester la connexion."); }
  const f = path.normalize(path.join(ROOT, p === "/" ? "index.html" : p));
  if (f !== ROOT && !f.startsWith(ROOT + path.sep)) { res.writeHead(403, hdr); return res.end(); }
  fs.stat(f, (e, s) => {
    if (e || !s.isFile()) { res.writeHead(404, hdr); return res.end("404"); }
    res.writeHead(200, { ...hdr, "content-type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream", "content-length": s.size, "cache-control": "no-cache" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(f).pipe(res);
  });
}

/* ------------------------------------------------------------------ WebSocket (RFC 6455) minimal */
class Conn {
  constructor(sock, ip, origin) {
    this.sock = sock; this.ip = ip; this.origin = origin; this.buf = Buffer.alloc(0); this.parts = []; this.psize = 0; this.op = 0;
    this.dev = null; this.closed = false; this.lastPong = Date.now(); this.rate = { t: 0, c: 0 }; this.pre = 0;
    this.bias = SIM ? Math.random() * SIM.jit : 0; this.lastAt = 0;
    sock.setNoDelay(true);
    sock.on("data", d => this.onData(d));
    sock.on("close", () => this.onClose());
    sock.on("error", () => { /* géré par close */ });
  }
  onData(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    try { while (this.parse()); } catch (e) { this.close(1002); }
  }
  parse() {
    const b = this.buf; if (b.length < 2) return false;
    const fin = !!(b[0] & 128), op = b[0] & 15, masked = !!(b[1] & 128);
    let len = b[1] & 127, o = 2;
    if (len === 126) { if (b.length < 4) return false; len = b.readUInt16BE(2); o = 4; }
    else if (len === 127) { if (b.length < 10) return false; const l = b.readBigUInt64BE(2); if (l > BigInt(MAXP)) throw new Error("trop grand"); len = Number(l); o = 10; }
    if (len > MAXP || !masked) throw new Error("trame invalide");
    if (b.length < o + 4 + len) return false;
    const mask = b.subarray(o, o + 4), pl = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) pl[i] = b[o + 4 + i] ^ mask[i & 3];
    this.buf = b.subarray(o + 4 + len);
    if (op >= 8) { if (op === 8) { this.close(1000); return false; } if (op === 9) this.frame(10, pl); if (op === 10) this.lastPong = Date.now(); return true; }
    if (op !== 0) this.op = op;
    this.parts.push(pl); this.psize += len; if (this.psize > MAXP) throw new Error("message trop grand");
    if (fin) { const data = this.parts.length === 1 ? this.parts[0] : Buffer.concat(this.parts); this.parts = []; this.psize = 0; this.onMessage(this.op, data); }
    return true;
  }
  frame(op, payload) {
    if (this.closed) return;
    const n = payload.length; let h;
    if (n < 126) h = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); }
    else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    const out = Buffer.concat([h, payload]);
    if (SIM && op !== 8) { const at = Math.max(Date.now() + SIM.base + this.bias + Math.random() * SIM.jit * 0.3, this.lastAt); this.lastAt = at; setTimeout(() => { if (!this.closed) this.sock.write(out); }, at - Date.now()); }
    else this.sock.write(out);
  }
  send(o) { this.frame(1, Buffer.from(JSON.stringify(o))); }
  sendBin(buf) { this.frame(2, buf); }
  close(code = 1000) { if (this.closed) return; try { const b = Buffer.alloc(2); b.writeUInt16BE(code); this.frameRaw(8, b); } catch { /* ignore */ } this.closed = true; this.sock.end(); setTimeout(() => this.sock.destroy(), 500); this.onClose(); }
  frameRaw(op, payload) { this.sock.write(Buffer.concat([Buffer.from([0x80 | op, payload.length]), payload])); }
  onMessage(op, data) {
    // limitation de débit : 100 messages texte par seconde
    if (op === 1) { const now = Date.now(); if (now - this.rate.t > 1000) { this.rate = { t: now, c: 0 }; } if (++this.rate.c > 100) return this.close(1008); }
    if (op === 1) { let m; try { m = JSON.parse(data.toString("utf8")); } catch { return this.close(1003); } if (!m || typeof m.t !== "string") return; onText(this, m); }
    else if (op === 2) onBinary(this, data);
  }
  onClose() { if (this._gone) return; this._gone = true; this.closed = true; onGone(this); }
}

function upgrade(req, sock, plain) {
  const ip = sock.remoteAddress;
  const url = (req.url || "").split("?")[0];
  const key = req.headers["sec-websocket-key"];
  if (url !== "/sync" || !isPrivate(ip) || !key || String(req.headers.upgrade).toLowerCase() !== "websocket") { sock.destroy(); return; }
  const origin = req.headers.origin || "";
  if (CFG.allowedOrigins.length && !CFG.allowedOrigins.includes(origin)) { log("WARN", "Origine refusée", { ip, origin }); sock.destroy(); return; }
  const acc = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
  sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n");
  const c = new Conn(sock, ip, origin); c.plain = !!plain;
  setTimeout(() => { if (!c.dev && !c.rem && !c.closed) c.close(1008); }, 15000); // authentification obligatoire sous 15 s
}

/* ------------------------------------------------------------------ état de la session partagée */
const DEV = new Map();     // id -> {id,name,conn,online,follow,drift,rtt,lib,rev,grace}
let MASTER = null, GRACE = null;
const SES = { mode: "independent", content: null, queue: [], idx: 0, playing: false, pos: 0, posAt: 0, rate: 1, seq: 0, shared: true, openedAt: 0 };
let PEND = null;           // ouverture en attente de « ready »
let LAST = null;           // dernière commande acceptée (gestion des conflits)
const XF = new Map();      // tid -> {receiver, sender, size, t}

const now = () => Date.now();
const online = () => [...DEV.values()].filter(d => d.online);
function expected() { return SES.playing ? SES.pos + (now() - SES.posAt) / 1000 * SES.rate : SES.pos; }
function snap() { return { mode: SES.mode, content: SES.content, queue: SES.queue, idx: SES.idx, playing: SES.playing, pos: SES.pos, posAt: SES.posAt, rate: SES.rate, seq: SES.seq, shared: SES.shared }; }
function presence() {
  return { t: "presence", master: MASTER, mode: SES.mode, shared: SES.shared, devices: [...DEV.values()].map(d => ({ id: d.id, name: d.name, online: d.online, follow: d.follow, drift: d.drift, rtt: d.rtt, libN: d.lib ? d.lib.length : 0 })) };
}
function bc(m, except) { for (const d of DEV.values()) if (d.online && d.id !== except) d.conn.send(m); }
function ensureMaster() {
  const cur = DEV.get(MASTER);
  if (cur && cur.online) return;
  const alive = online();
  if (!alive.length) return;
  const pref = DEV.get(CFG.preferredMaster) || DEV.get(ST.order[0]);
  const next = pref && pref.online ? pref : alive[0];
  if (cur && !cur.online) {                       // maître absent : délai de grâce avant promotion
    if (GRACE) return;
    GRACE = setTimeout(() => { GRACE = null; const c2 = DEV.get(MASTER); if (!c2 || !c2.online) { const a = online(); if (a.length) { MASTER = a[0].id; log("INFO", "Nouveau maître", { id: MASTER }); bc(presence()); } } }, CFG.graceMs);
    return;
  }
  MASTER = next.id; log("INFO", "Maître élu", { id: MASTER, name: next.name });
}

/* ------------------------------------------------------------------ télécommande (iPhone) : jumelage, commandes, état des tablettes
 * La télécommande est un 3e type d'appareil : elle ne compte pas dans maxDevices. Les tablettes sont désignées « t1 » (1re appairée) et « t2 » (2e). */
const slotOf = id => { const i = ST.order.indexOf(id); return i === 0 ? "t1" : i === 1 ? "t2" : null; };
const idOf = s => s === "t1" ? ST.order[0] : s === "t2" ? ST.order[1] : null;
function devState(id) { const d = DEV.get(id), t = TEL.get(id) || {}; return { online: !!(d && d.online), name: (d && d.name) || (ST.devices[id] && ST.devices[id].name) || "", ...t }; }
const toRemotes = m => { for (const r of REM.values()) r.conn.send(m); };
function pushState(id) { const s = slotOf(id); if (s && REM.size) toRemotes({ t: "state", dev: s, ...devState(id) }); }
function remSnapshot() { const devs = {}; for (const s of ["t1", "t2"]) { const id = idOf(s); if (id) devs[s] = devState(id); } return { t: "snapshot", devs }; }
const rerr = (c, code, msg) => c.send({ t: "error", code, msg });
function doPairRemote(c, m) {
  if (!pairAllowed(c.ip)) { rerr(c, "pair", "Trop de tentatives, patientez une minute"); return c.close(1008); }
  const id = String(m.id || ""), name = String(m.name || "Télécommande").replace(/[\u0000-\u001f]/g, " ").slice(0, 40);
  if (!/^[\w-]{8,64}$/.test(id) || ST.devices[id]) return rerr(c, "pair", "Identifiant invalide");
  if (!PAIR || Date.now() > PAIR.exp) newPair();
  ST.remotes = ST.remotes || {};
  const known = !!ST.remotes[id];
  if (!known && Object.keys(ST.remotes).length >= 4) return rerr(c, "pair", "Nombre maximal de télécommandes atteint (4)");
  if (!safeEq(String(m.code || ""), PAIR.code)) { log("WARN", "Code d'appairage incorrect (télécommande)", { ip: c.ip }); return rerr(c, "pair", "Code incorrect"); }
  ST.remotes[id] = { name, created: known ? ST.remotes[id].created : now() }; saveState(); newPair();
  log("INFO", "Télécommande appairée", { id, name });
  c.send({ t: "paired", token: tokenOf(id) }); attachRemote(c, id, name);
}
function doHelloRemote(c, m) {
  const id = String(m.id || "");
  if (!ST.remotes || !ST.remotes[id] || !safeEq(String(m.token || ""), tokenOf(id))) { log("WARN", "Authentification refusée (télécommande)", { ip: c.ip }); rerr(c, "auth", "Appareil non jumelé"); return setTimeout(() => c.close(1008), 100); }
  attachRemote(c, id, String(m.name || ST.remotes[id].name).replace(/[\u0000-\u001f]/g, " ").slice(0, 40));
}
function attachRemote(c, id, name) {
  const old = REM.get(id); if (old && old.conn !== c) { old.conn.rem = null; old.conn.close(1000); }
  const r = { id, name, conn: c, rt: 0, rc: 0 }; REM.set(id, r); c.rem = r;
  log("INFO", "Télécommande connectée", { id, name, ip: c.ip });
  c.send({ t: "ready", v: 1 }); c.send(remSnapshot()); bc({ t: "remote", on: true });   // les tablettes n'envoient leur télémétrie que si quelqu'un l'écoute
}
const RCMDS = new Set(["sync", "unlock", "lock", "volume", "tts", "radio"]);
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
function onRemote(c, m) {
  const r = c.rem;
  if (m.t === "ping") return c.send({ t: "pong", id: clean(m.id, 40), t0: m.t0, ts: now() });
  if (m.t !== "cmd") return;
  const id = clean(m.id, 40), cmd = String(m.cmd || "");
  const t = now(); if (t - r.rt > 1000) { r.rt = t; r.rc = 0; } if (++r.rc > 30) return;      // 30 commandes par seconde au plus
  const target = m.target === "t1" || m.target === "t2" ? [m.target] : ["t1", "t2"];
  const fail = err => target.forEach(slot => c.send({ t: "ack", id, dev: slot, ok: false, err }));
  if (!RCMDS.has(cmd)) return fail("commande inconnue");
  const p = {};
  if (cmd === "sync") {
    if (m.action !== "play" && m.action !== "pause") return fail("action invalide");
    p.action = m.action; const at = +m.at; p.at = isFinite(at) && at > t - 5000 && at < t + 15000 ? Math.round(at) : t + 600; p.lead = Math.max(0, Math.min(10000, Math.round(+m.lead || 0)));
  } else if (cmd === "volume") {
    const v = +m.value; if (!isFinite(v) || v < 0 || v > 100) return fail("volume invalide"); p.value = Math.round(v);
  } else if (cmd === "radio") {
    if (m.op !== "play" && m.op !== "stop") return fail("action radio invalide"); p.op = m.op;
    if (m.op === "play") { p.name = clean(m.name, 80); if (!p.name) return fail("nom de radio vide"); }
  } else if (cmd === "tts") {
    p.text = clean(m.text, 240); if (!p.text) return fail("texte vide"); p.lang = /^[a-z]{2}(-[A-Z]{2})?$/.test(String(m.lang || "")) ? m.lang : "fr-FR";
  }
  for (const slot of target) {
    const tid = idOf(slot), d = tid && DEV.get(tid);
    if (!d || !d.online) { c.send({ t: "ack", id, dev: slot, ok: false, err: tid ? "tablette hors ligne" : "aucune tablette appairée à cet emplacement" }); continue; }
    const key = id + "|" + tid; RC.set(key, { remote: r.id, slot, t });
    d.conn.send({ t: "rcmd", id, cmd, ...p, from: r.name });
    setTimeout(() => { if (RC.delete(key)) { const rr = REM.get(r.id); if (rr) rr.conn.send({ t: "ack", id, dev: slot, ok: false, err: "pas de réponse de la tablette" }); } }, 10000).unref();
  }
  if (cmd !== "volume") log("INFO", "Commande télécommande", { cmd, target: m.target, from: r.name });
}
function cleanTel(m) {
  const n = (v, a, b) => typeof v === "number" && isFinite(v) ? Math.min(b, Math.max(a, Math.round(v))) : undefined, o = {};
  const put = (k, v) => { if (v !== undefined) o[k] = v; };
  put("battery", n(m.battery, 0, 100)); put("charging", typeof m.charging === "boolean" ? m.charging : undefined); put("volume", n(m.volume, 0, 100));
  put("media", typeof m.media === "string" ? clean(m.media, 120) : undefined); put("playing", typeof m.playing === "boolean" ? m.playing : undefined); put("locked", typeof m.locked === "boolean" ? m.locked : undefined); put("radio", typeof m.radio === "string" ? clean(m.radio, 80) : undefined);
  o.seen = now(); return o;
}

/* ------------------------------------------------------------------ messages texte */
function reject(c, code, msg) { c.send({ t: "err", code, msg }); }
function onText(c, m) {
  if (c.rem) return onRemote(c, m);
  if (!c.dev) {
    if (++c.pre > 12) return c.close(1008);
    if (m.t === "diag") return c.send({ t: "diag", c: m.c, s: now() });
    if (m.t === "pair") return m.role === "remote" ? doPairRemote(c, m) : doPair(c, m);
    if (m.t === "hello") return m.role === "remote" ? doHelloRemote(c, m) : doHello(c, m);
    return reject(c, "auth", "Authentification requise");
  }
  const d = c.dev;
  switch (m.t) {
    case "ping": d.rtt = +m.r || d.rtt; c.send({ t: "pong", c: m.c, s: now() }); return;
    case "diag": return c.send({ t: "diag", c: m.c, s: now() });
    case "cmd": return doCmd(d, m);
    case "tel": TEL.set(d.id, { ...(TEL.get(d.id) || {}), ...cleanTel(m) }); pushState(d.id); return;
    case "rack": { const key = clean(m.id, 40) + "|" + d.id, q = RC.get(key); if (!q) return; RC.delete(key); const r = REM.get(q.remote); if (r) r.conn.send({ t: "ack", id: clean(m.id, 40), dev: q.slot, ok: m.ok !== false, err: clean(m.err, 120) }); return; }
    case "rlog": { const s = slotOf(d.id); if (s && REM.size) toRemotes({ t: "log", dev: s, level: m.level === "err" ? "err" : "info", msg: clean(m.msg, 200) }); return; }
    case "ready": return doReady(d, m);
    case "anchor": if (d.id === MASTER && SES.mode === "synced" && SES.content && typeof m.pos === "number" && isFinite(m.pos)) { SES.pos = m.pos; SES.posAt = typeof m.at === "number" ? m.at : now(); SES.playing = !!m.playing; bc({ t: "anchor", pos: SES.pos, at: SES.posAt, playing: SES.playing, from: d.id }, d.id); } return;
    case "getstate": { const s = snap(); s.pos = expected(); s.posAt = now(); return c.send({ t: "state", session: s }); }
    case "drift": d.drift = typeof m.d === "number" ? Math.round(m.d) : d.drift; bc({ t: "peerdrift", id: d.id, d: d.drift }, d.id); return;
    case "lib": if (Array.isArray(m.items) && m.items.length <= 5000) { d.lib = m.items.map(x => ({ fp: String(x.fp).slice(0, 64), cat: String(x.cat).slice(0, 12), name: String(x.name).slice(0, 200), size: +x.size || 0 })); d.rev = String(m.rev || ""); bc({ t: "peerlib", id: d.id, rev: d.rev, items: d.lib }, d.id); } return;
    case "game": {            // parties à deux : simple relais vers l'autre tablette (taille limitée, aucune interprétation)
      if (!m.g || typeof m.g !== "object") return;
      const txt = JSON.stringify(m.g); if (txt.length > 4096) return;
      const o = online().find(x => x.id !== d.id);
      if (o) o.conn.send({ t: "game", from: d.id, g: m.g }); else c.send({ t: "game", from: "srv", g: { op: "peer-offline", gid: m.g.gid } });
      return;
    }
    case "follow": d.follow = !!m.v; bc(presence()); return;
    case "rename": if (typeof m.name === "string") { d.name = m.name.slice(0, 40) || d.name; if (ST.devices[d.id]) { ST.devices[d.id].name = d.name; saveState(); } bc(presence()); } return;
    case "role:swap": { const other = online().find(x => x.id !== MASTER); if (other && d.online) { MASTER = other.id === MASTER ? d.id : other.id; if (GRACE) { clearTimeout(GRACE); GRACE = null; } log("INFO", "Échange de rôles", { master: MASTER }); bc(presence()); } return; }
    case "xfer:req": case "xfer:ok": case "xfer:go": case "xfer:ack": case "xfer:end": case "xfer:deny": case "xfer:abort": case "xfer:done": case "xfer:offer": return doXfer(d, m);
    default: return; // messages inconnus ignorés (aucune commande de volume n'existe dans le protocole)
  }
}

function doPair(c, m) {
  if (!pairAllowed(c.ip)) { reject(c, "rate", "Trop de tentatives, patientez une minute"); return c.close(1008); }
  const id = String(m.id || ""), name = String(m.name || "Tablette").slice(0, 40);
  if (!/^[\w-]{8,64}$/.test(id)) return reject(c, "bad", "Identifiant invalide");
  if (!PAIR || Date.now() > PAIR.exp) newPair();
  const known = !!ST.devices[id];
  if (!known && Object.keys(ST.devices).length >= CFG.maxDevices) return reject(c, "full", "Nombre maximal d'appareils atteint");
  if (!safeEq(String(m.code || ""), PAIR.code)) { log("WARN", "Code d'appairage incorrect", { ip: c.ip }); return reject(c, "code", "Code incorrect"); }
  if (!known) { ST.devices[id] = { name, created: now() }; ST.order.push(id); }
  ST.devices[id].name = name; saveState(); newPair();
  log("INFO", "Appareil appairé", { id, name });
  c.send({ t: "paired", token: tokenOf(id) });
  attach(c, id, name);
}
function doHello(c, m) {
  const id = String(m.id || "");
  if (!ST.devices[id] || !safeEq(String(m.token || ""), tokenOf(id))) { log("WARN", "Authentification refusée", { ip: c.ip }); reject(c, "unauthorized", "Appareil non appairé"); return setTimeout(() => c.close(1008), 100); }
  attach(c, id, String(m.name || ST.devices[id].name).slice(0, 40));
}
function attach(c, id, name) {
  const old = DEV.get(id);
  if (old && old.online && old.conn !== c) { old.conn.dev = null; old.conn.close(1000); }
  const d = old || { id, name, follow: true, drift: 0, rtt: 0, lib: [], rev: "" };
  d.name = name; d.conn = c; d.online = true; d.follow = true; c.dev = d; DEV.set(id, d);
  if (GRACE && MASTER === id) { clearTimeout(GRACE); GRACE = null; }
  ensureMaster();
  log("INFO", "Connecté", { id, name, ip: c.ip, master: MASTER });
  c.send({ t: "welcome", you: id, master: MASTER, time: now(), session: snap(), v: 1, maxTransferMB: CFG.maxTransferMB });
  bc(presence());
  c.send({ t: "remote", on: REM.size > 0 }); pushState(id);
  for (const o of DEV.values()) if (o.id !== id && o.lib && o.lib.length) c.send({ t: "peerlib", id: o.id, rev: o.rev, items: o.lib });
}
function onGone(c) {
  if (c.rem) { const r = c.rem; c.rem = null; if (REM.get(r.id) === r) { REM.delete(r.id); log("INFO", "Télécommande déconnectée", { id: r.id, name: r.name }); bc({ t: "remote", on: REM.size > 0 }); } return; }
  const d = c.dev; if (!d || d.conn !== c) return;
  d.online = false; log("INFO", "Déconnecté", { id: d.id, name: d.name }); pushState(d.id);
  for (const [k, q] of RC) if (k.endsWith("|" + d.id)) { RC.delete(k); const r = REM.get(q.remote); if (r) r.conn.send({ t: "ack", id: k.slice(0, k.lastIndexOf("|")), dev: q.slot, ok: false, err: "tablette déconnectée" }); }
  for (const [tid, x] of XF) if (x.receiver === d.id || x.sender === d.id) { const o = DEV.get(x.receiver === d.id ? x.sender : x.receiver); if (o && o.online) o.conn.send({ t: "xfer:abort", tid, why: "L'autre tablette s'est déconnectée" }); XF.delete(tid); }
  if (PEND) { PEND.expect.delete(d.id); if (!PEND.expect.size) finishOpen(); }
  ensureMaster(); bc(presence());
}

/* ----- commandes de lecture ----- */
const OPS = new Set(["open", "play", "pause", "seek", "rate", "stop", "mode", "shared", "queue"]);
let lastCmdAt = new Map();
function doCmd(d, m) {
  const op = String(m.op || ""), a = m.a && typeof m.a === "object" ? m.a : {};
  if (!OPS.has(op)) return d.conn.send({ t: "nack", op, reason: "commande inconnue" });
  const t = now(), win = (lastCmdAt.get(d.id) || []).filter(x => t - x < 1000); win.push(t); lastCmdAt.set(d.id, win);
  if (win.length > 20) return d.conn.send({ t: "nack", op, reason: "trop de commandes" });
  if (op === "mode") {
    const mode = a.mode === "synced" ? "synced" : "independent";
    if (mode === SES.mode) return d.conn.send({ t: "ack", op });
    SES.mode = mode; if (mode === "independent") { SES.content = null; SES.playing = false; PEND = null; } SES.seq++;
    log("INFO", "Mode", { mode, by: d.id }); bc({ t: "mode", mode, seq: SES.seq, session: snap() }); bc(presence()); return;
  }
  if (op === "shared") { if (d.id !== MASTER) return d.conn.send({ t: "nack", op, reason: "réservé au maître" }); SES.shared = !!a.v; bc(presence()); return; }
  if (SES.mode !== "synced") return d.conn.send({ t: "nack", op, reason: "mode indépendant" });
  if (!SES.shared && d.id !== MASTER) return d.conn.send({ t: "nack", op, reason: "contrôle réservé au maître" });
  // conflit : une commande d'un autre appareil dans les 300 ms qui suivent celle du maître est refusée
  if (LAST && LAST.id !== d.id && LAST.id === MASTER && d.id !== MASTER && t - LAST.t < 300) { log("INFO", "Conflit : commande ignorée", { op, from: d.id }); return d.conn.send({ t: "nack", op, reason: "conflit (le maître est prioritaire)" }); }
  const pos = typeof a.pos === "number" && isFinite(a.pos) && a.pos >= 0 ? a.pos : null;
  const lead = Math.max(CFG.lead, 3 * Math.max(...online().map(x => x.rtt || 20)) + 250);
  switch (op) {
    case "open": {
      const fp = String(a.fp || "").slice(0, 64); if (!fp) return d.conn.send({ t: "nack", op, reason: "contenu invalide" });
      if (SES.content && SES.content.fp === fp && t - SES.openedAt < 1500) return d.conn.send({ t: "ack", op });   // doublon (fin de piste simultanée)
      SES.content = { fp, cat: String(a.cat || "").slice(0, 12), name: String(a.name || "").slice(0, 200), size: +a.size || 0 };
      SES.queue = Array.isArray(a.queue) ? a.queue.slice(0, 500).map(x => String(x).slice(0, 64)) : [];
      SES.idx = Math.max(0, SES.queue.indexOf(fp)); SES.playing = false; SES.pos = pos || 0; SES.posAt = t; SES.openedAt = t; SES.seq++;
      const expect = new Set(online().filter(x => x.follow).map(x => x.id));
      PEND = { seq: SES.seq, expect, missing: [], autoplay: a.autoplay !== false, pos: SES.pos, timer: setTimeout(finishOpen, 9000) };
      bc({ t: "open", seq: SES.seq, content: SES.content, pos: SES.pos, queue: SES.queue, idx: SES.idx, from: d.id });
      break;
    }
    case "play": if (!SES.content || pos === null) return d.conn.send({ t: "nack", op, reason: "rien à lire" });
      SES.playing = true; SES.pos = pos; SES.posAt = t + lead; SES.seq++; bc({ t: "play", seq: SES.seq, at: SES.posAt, pos, rate: SES.rate, from: d.id }); break;
    case "pause": if (!SES.content || pos === null) return d.conn.send({ t: "nack", op, reason: "rien à lire" });
      SES.playing = false; SES.pos = pos; SES.posAt = t + 120; SES.seq++; bc({ t: "pause", seq: SES.seq, at: SES.posAt, pos, from: d.id }); break;
    case "seek": if (!SES.content || pos === null) return d.conn.send({ t: "nack", op, reason: "rien à lire" });
      if (SES.playing) { SES.pos = pos; SES.posAt = t + lead; SES.seq++; bc({ t: "play", seq: SES.seq, at: SES.posAt, pos, rate: SES.rate, from: d.id }); }
      else { SES.pos = pos; SES.posAt = t; SES.seq++; bc({ t: "seek", seq: SES.seq, pos, from: d.id }); } break;
    case "rate": { const r = +a.rate; if (!(r >= 0.5 && r <= 2)) return d.conn.send({ t: "nack", op, reason: "vitesse invalide" }); SES.pos = expected(); SES.posAt = t; SES.rate = r; SES.seq++; bc({ t: "rate", seq: SES.seq, rate: r, pos: SES.pos, at: t, from: d.id }); break; }
    case "queue": SES.queue = Array.isArray(a.queue) ? a.queue.slice(0, 500).map(x => String(x).slice(0, 64)) : []; bc({ t: "queue", queue: SES.queue }); break;
    case "stop": SES.content = null; SES.playing = false; PEND = null; SES.seq++; bc({ t: "stop", seq: SES.seq, from: d.id }); break;
  }
  LAST = { id: d.id, op, t }; d.conn.send({ t: "ack", op, seq: SES.seq });
}
function doReady(d, m) {
  if (!PEND || m.seq !== PEND.seq) return;
  if (!m.have) PEND.missing.push(d.id);
  PEND.expect.delete(d.id);
  if (!PEND.expect.size) finishOpen();
}
function finishOpen() {
  if (!PEND) return; clearTimeout(PEND.timer); const p = PEND; PEND = null;
  PEND_DONE(p);
}
function PEND_DONE(p) {
  const lead = Math.max(CFG.lead, 3 * Math.max(...online().map(x => x.rtt || 20)) + 250), at = now() + lead;
  SES.playing = p.autoplay; SES.pos = p.pos; SES.posAt = at; SES.rate = 1; SES.seq++;
  bc({ t: "start", seq: SES.seq, at, pos: p.pos, play: p.autoplay, missing: p.missing });
}

/* ----- transferts de fichiers (relais, sans stockage) ----- */
function doXfer(d, m) {
  const tid = m.tid >>> 0, to = DEV.get(String(m.to || ""));
  if (!to || !to.online) return d.conn.send({ t: "xfer:abort", tid, why: "L'autre tablette est hors ligne" });
  if (m.t === "xfer:req") {
    if (!(m.size > 0) || m.size > CFG.maxTransferMB * 1048576) return d.conn.send({ t: "xfer:deny", tid, why: "Fichier trop volumineux (maximum " + CFG.maxTransferMB + " Mo)" });
    XF.set(tid, { receiver: d.id, sender: to.id, size: m.size, t: now() });
  } else if (m.t !== "xfer:offer") {
    const x = XF.get(tid); if (!x || (x.receiver !== d.id && x.sender !== d.id)) return;
    if (m.t === "xfer:done" || m.t === "xfer:abort" || m.t === "xfer:deny") XF.delete(tid);
  }
  const out = { ...m, from: d.id }; delete out.to; to.conn.send(out);
}
function onBinary(c, data) {
  const d = c.dev; if (!d || data.length < 41 || data[0] !== 1) return;
  const tid = data.readUInt32BE(1), x = XF.get(tid);
  if (!x || x.sender !== d.id) return;
  const r = DEV.get(x.receiver); if (!r || !r.online) return;
  if (r.conn.sock.writableLength > 16e6) { XF.delete(tid); d.conn.send({ t: "xfer:abort", tid, why: "Réception trop lente" }); return; }
  r.conn.sendBin(data);
}

/* ------------------------------------------------------------------ démarrage */
const server = TLS ? https.createServer({ key: fs.readFileSync(KEY), cert: fs.readFileSync(CERT) }, onHttp) : http.createServer(onHttp);
server.on("upgrade", (q, s) => upgrade(q, s, false));
server.on("clientError", (e, s) => { try { s.destroy(); } catch { /* ignore */ } });
setInterval(() => { const a = lanAddrs(); if (a.length || !ADDRS.length) ADDRS = a; if (!PAIR || Date.now() > PAIR.exp) newPair(true); else writeInfos(); }, 5000).unref();
setInterval(() => { for (const d of DEV.values()) if (d.online) { if (now() - d.conn.lastPong > 20000) { log("WARN", "Délai dépassé", { id: d.id }); d.conn.close(1001); } else d.conn.frame(9, Buffer.alloc(0)); } }, 5000).unref();
let plainServer = null;
if (PLAIN_PORT) {
  plainServer = http.createServer((q, r) => onHttp(q, r, true));
  plainServer.on("upgrade", (q, s) => upgrade(q, s, true));
  plainServer.on("clientError", (e, s) => { try { s.destroy(); } catch { /* ignore */ } });
  plainServer.on("error", e => { log("WARN", "Port iPhone indisponible (la télécommande passera par le port sécurisé)", { port: PLAIN_PORT, m: e.code }); plainServer = null; });
}
server.listen(PORT, HOST, () => {
  if (plainServer) plainServer.listen(PLAIN_PORT, HOST);
  const addrs = lanAddrs(); ADDRS = addrs; writeInfos();
  const proto = TLS ? "https" : "http";
  log("INFO", "Serveur MG Sync démarré", { port: PORT, tls: TLS, app: APP || null, sim: SIM });
  console.log("  Adresses : " + (addrs.length ? addrs.map(a => proto + "://" + a + ":" + PORT).join("  ") : "(à relever dans les réglages Wi-Fi/point d'accès de la tablette)"));
  if (REMOTE) console.log("  iPhone : sur la tablette, MG Multimédia > Réglages > Synchronisation > « Connecter l'iPhone » (QR code), ou ouvrez " + (addrs[0] ? (PLAIN_PORT || !TLS ? "http" : "https") + "://" + addrs[0] + ":" + (PLAIN_PORT || PORT) + "/remote/" : "/remote/") + (PLAIN_PORT ? "  (sans certificat)" : ""));
  console.log("  Diagnostic : " + proto + "://<adresse>:" + PORT + "/diag" + (TLS ? "" : "   ⚠ sans certificat : HTTP simple (voir docs/INSTALLATION.md)") + "\n");
});
process.on("SIGINT", () => { log("INFO", "Arrêt"); process.exit(0); });
process.on("uncaughtException", e => log("ERROR", "Exception", { m: String(e && e.stack || e) }));
