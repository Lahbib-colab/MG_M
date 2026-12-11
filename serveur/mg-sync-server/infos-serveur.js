#!/usr/bin/env node
/*
 * MG Divertissement – infos du serveur de synchronisation
 * Affiche : l'adresse à saisir dans l'application, le code d'appairage (avec le temps restant),
 * l'état du serveur et du certificat, les tablettes déjà appairées.
 *
 *   ./infos-serveur.sh              affiche les infos une fois
 *   ./infos-serveur.sh --suivre     rafraîchit toutes les 2 s (pratique pendant l'appairage ; Ctrl+C pour quitter)
 *   ./infos-serveur.sh --copier     copie aussi le résultat dans Téléchargements (lisible depuis le gestionnaire de fichiers)
 *
 * Options : --data <dossier>  --cert <fichier.crt>  --port <n>
 * Aucune dépendance : Node.js ≥ 18 (déjà nécessaire au serveur).
 */
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), cp = require("child_process"), http = require("http"), https = require("https");

const AV = process.argv.slice(2);
const opt = (k, d) => { const i = AV.indexOf("--" + k); if (i < 0) return d; const v = AV[i + 1]; return v && !v.startsWith("--") ? v : true; };
const DIR = __dirname;
const DATA = path.resolve(opt("data", path.join(DIR, "data")));
const CERT = path.resolve(opt("cert", path.join(DIR, "certs", "server.crt")));
const TTY = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (n, t) => TTY ? "\x1b[" + n + "m" + t + "\x1b[0m" : t;
const ok = t => c("32", "✔ ") + t, ko = t => c("31", "✘ ") + t, warn = t => c("33", "⚠ ") + t, bold = t => c("1", t), dim = t => c("2", t);
const strip = t => t.replace(/\x1b\[[0-9;]*m/g, "");

const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const isPrivate = a => { const m = String(a).match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/); if (!m) return false; const x = +m[1], y = +m[2]; return x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 169 && y === 254); };
const run = (cmd, args) => { try { return cp.execFileSync(cmd, args, { encoding: "utf8", timeout: 2500, stdio: ["ignore", "pipe", "ignore"] }); } catch { return ""; } };

/* ---- adresses IP de la tablette (plusieurs méthodes : Android en masque souvent certaines) ---- */
function localIPs() {
  const set = new Set();
  try { for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === "IPv4" && !a.internal) set.add(a.address); } catch { /* ignore */ }
  for (const m of run("ifconfig", []).matchAll(/inet (?:addr:)?(\d+\.\d+\.\d+\.\d+)/g)) set.add(m[1]);
  for (const m of run("ip", ["-4", "-o", "addr"]).matchAll(/inet (\d+\.\d+\.\d+\.\d+)/g)) set.add(m[1]);
  return [...set].filter(isPrivate);
}
/* ---- certificat : adresses pour lesquelles il est valable, et date de fin ---- */
function certInfo() {
  if (!fs.existsSync(CERT)) return null;
  let san = run("openssl", ["x509", "-in", CERT, "-noout", "-ext", "subjectAltName"]);
  if (!san) san = run("openssl", ["x509", "-in", CERT, "-noout", "-text"]);
  const ips = [...san.matchAll(/IP Address:(\d+\.\d+\.\d+\.\d+)/g)].map(m => m[1]).filter(a => a !== "127.0.0.1");
  const end = (run("openssl", ["x509", "-in", CERT, "-noout", "-enddate"]).match(/notAfter=(.*)/) || [])[1];
  return { ips, end: end ? new Date(end.trim()) : null, readable: !!san };
}
/* ---- le serveur répond-il ? ---- */
function ping(port, tls) {
  return new Promise(res => {
    const m = tls ? https : http;
    const rq = m.get({ host: "127.0.0.1", port, path: "/healthz", rejectUnauthorized: false, timeout: 1500 }, r => {
      let b = ""; r.on("data", d => b += d); r.on("end", () => { try { const j = JSON.parse(b); res(j && j.mgsync ? j : null); } catch { res(null); } });
    });
    rq.on("error", () => res(null)); rq.on("timeout", () => { rq.destroy(); res(null); });
  });
}
const fmtCode = s => String(s).replace(/^(\d{3})(\d{3})$/, "$1 $2");
const fmtDur = ms => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60); return m ? m + " min " + String(s % 60).padStart(2, "0") + " s" : s + " s"; };

async function build() {
  const L = [], J = readJSON(path.join(DATA, "serveur-infos.json")), cert = certInfo();
  let tls = J ? !!J.tls : !!cert, port = +opt("port", 0) || (J && J.port) || (tls ? 8443 : 8080);
  let st = await ping(port, tls);
  if (!st) { const alt = await ping(port, !tls); if (alt) { st = alt; tls = !tls; } }     // le serveur répond avec l'autre protocole
  const running = !!st; if (st) tls = !!st.tls;
  const ips = [...new Set([...(J && J.addrs || []).filter(isPrivate), ...localIPs()])];
  const certIPs = cert ? cert.ips : [];

  L.push("═══════════════════════════════════════════");
  L.push(bold("  MG Divertissement · Serveur de synchronisation"));
  L.push("═══════════════════════════════════════════");

  /* état du serveur */
  L.push("");
  if (running) L.push(ok("Serveur en marche (" + (tls ? "HTTPS" : "HTTP simple") + ", port " + port + ")"));
  else L.push(ko("Serveur arrêté ou injoignable") + "\n    Lancez-le dans Termux :  " + bold("./start-termux.sh"));
  if (!cert) L.push(tls ? warn("Aucun certificat trouvé") : warn("Pas de certificat : l'application ne pourra pas se connecter en wss://\n    Créez-le :  ./make-certs.sh " + (ips[0] || "192.168.43.1")));
  else {
    const days = cert.end ? Math.floor((cert.end - Date.now()) / 864e5) : null;
    if (days !== null && days < 0) L.push(ko("Certificat expiré : relancez ./make-certs.sh puis réinstallez ca.crt"));
    else if (certIPs.length) L.push(ok("Certificat valable pour " + certIPs.join(", ") + (days !== null ? dim("  (encore " + days + " jours)") : "")));
    else L.push(warn("Certificat présent, adresses non lisibles (openssl absent ? pkg install openssl-tool)"));
  }

  /* adresse à saisir */
  let host = ips.find(a => certIPs.includes(a)) || (certIPs.length && !ips.length ? certIPs[0] : "") || ips[0] || "";
  let note = "";
  if (!host) { host = "192.168.43.1"; note = "Adresse habituelle d'un point d'accès Android : à vérifier (Paramètres > Point d'accès).\n    Aucune adresse n'a pu être lue automatiquement."; }
  else if (!ips.length) note = "Adresse déduite du certificat (la tablette n'a pas permis de lire ses adresses).";
  else if (cert && certIPs.length && !certIPs.includes(host)) note = ko("Le certificat n'est PAS valable pour " + host + ".") + "\n    Relancez :  ./make-certs.sh " + host + "\n    puis réinstallez ca.crt sur les deux tablettes.";
  const scheme = tls ? "https" : "http", ws = tls ? "wss" : "ws";
  L.push("", bold("ADRESSE À SAISIR DANS L'APPLICATION"), "  " + c("1;36", ws + "://" + host + ":" + port + "/sync"));
  if (note) L.push("  " + note);
  if (ips.length > 1) L.push(dim("  Autres adresses de cette tablette : " + ips.filter(a => a !== host).join(", ")));

  /* code d'appairage */
  let code = J && J.code, exp = J && J.exp;
  if (!code) { try { const f = path.join(DATA, "pairing-code.txt"); code = fs.readFileSync(f, "utf8").trim(); exp = fs.statSync(f).mtimeMs + 600e3; } catch { /* aucun code */ } }
  L.push("", bold("CODE D'APPAIRAGE"));
  if (!code) L.push("  " + dim("(aucun : le serveur n'a jamais démarré)"));
  else if (!running) L.push("  " + dim(fmtCode(code) + "  (ancien code : démarrez le serveur pour en obtenir un valide)"));
  else if (exp && Date.now() > exp) L.push("  " + warn("Code expiré. Le serveur en crée un nouveau dans quelques secondes : relancez cette commande."));
  else L.push("  " + c("1;32", fmtCode(code)) + (exp ? "      " + dim("valable encore " + fmtDur(exp - Date.now())) : ""));
  if (code && running) L.push(dim("  Il change après chaque appairage réussi (donc un nouveau code pour la 2e tablette)."));

  /* appareils */
  let names = J && J.devices, max = J && J.max;
  if (!names) { const S = readJSON(path.join(DATA, "state.json")); if (S) names = (S.order || []).filter(i => S.devices && S.devices[i]).map(i => S.devices[i].name); }
  if (names) L.push("", bold("TABLETTES APPAIRÉES") + " : " + names.length + " sur " + (max || 2), ...(names.length ? names.map((n, i) => "  " + (i + 1) + ". " + n + (i === 0 ? dim("  (maître)") : "")) : ["  " + dim("aucune pour l'instant")]));

  /* télécommande iPhone */
  const SR = readJSON(path.join(DATA, "state.json")), rm = (J && J.remotes) || [], known = SR && SR.remotes ? Object.keys(SR.remotes).length : 0;
  if (rm.length || known) L.push("", bold("TÉLÉCOMMANDE") + " : " + (rm.length ? rm.join(", ") + " (connectée)" : known + " jumelée" + (known > 1 ? "s" : "") + ", non connectée"));
  else L.push("", bold("TÉLÉCOMMANDE") + " : " + dim("aucune"));
  if (J && J.iphone && J.iphone.length) L.push("  iPhone, sans rien taper : tablette > MG Multimédia > Réglages > Connecter l'iPhone, puis scanner le QR", "  (ou ouvrir dans Safari : " + J.iphone[0] + " puis saisir le code ci-dessus)");

  /* liens utiles */
  L.push("", bold("À OUVRIR DANS CHROME SUR CHAQUE TABLETTE"), "  Test du réseau :  " + scheme + "://" + host + ":" + port + "/diag", "  Application    :  " + scheme + "://" + host + ":" + port + "/");
  L.push("", dim("Mis à jour à " + new Date().toLocaleTimeString("fr-FR")));
  return L.join("\n");
}

async function main() {
  const follow = AV.includes("--suivre");
  const once = async () => {
    const out = await build();
    if (follow && TTY) process.stdout.write("\x1bc");
    console.log(out + (follow ? "\n" + dim("(Ctrl+C pour quitter)") : ""));
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(path.join(DATA, "infos-serveur.txt"), strip(out) + "\n"); } catch { /* ignore */ }
    return out;
  };
  const out = await once();
  if (AV.includes("--copier")) {
    const dl = path.join(os.homedir(), "storage", "downloads");
    if (fs.existsSync(dl)) { fs.writeFileSync(path.join(dl, "MG-serveur-infos.txt"), strip(out) + "\n"); console.log("\n" + ok("Copié dans Téléchargements : MG-serveur-infos.txt")); }
    else console.log("\n" + warn("Dossier Téléchargements inaccessible : tapez d'abord  termux-setup-storage  et acceptez l'autorisation."));
  }
  if (follow) setInterval(once, 2000);
}
main();
