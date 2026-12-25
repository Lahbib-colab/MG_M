const V = "mg-media-v157";
// Fichiers INDISPENSABLES : tout ou rien. S'il en manque un, la nouvelle version n'est pas installée (l'ancienne continue de marcher)
// et elle est retentée à la vérification suivante.
const CORE = ["./", "./index.html", "./sync.js", "./player.js", "./native.js", "./manifest.webmanifest"];
// Fichiers FACULTATIFS (icônes, images de fond) : gardés s'ils sont là ; leur absence ne bloque jamais une mise à jour.
const EXTRA = ["./lame.min.js", "./splash.mp4", "./splash-poster.jpg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "./icons/logo-mg.png", "./icons/maskable-192.png", "./icons/monochrome-512.png", "./icons/apple-touch-icon.png", "./icons/favicon-48.png", "./icons/shortcut-96.png", "./icons/radio/france-inter.jpg", "./icons/radio/rtl.jpg", "./icons/radio/nrj.jpg", "./icons/radio/radio-nova.jpg", "./icons/radio/europe-1.jpg", "./icons/radio/fun-radio.jpg", "./icons/radio/franceinfo.jpg", "./icons/radio/skyrock.jpg", "./icons/jeux/morpion.webp", "./icons/jeux/memory.webp", "./icons/jeux/p4.webp", "./icons/jeux/pfc.webp", "./icons/jeux/nombre.webp", "./icons/jeux/g2048.webp", "./icons/jeux/snake.webp", "./icons/jeux/casse.webp", "./icons/jeux/mines.webp", "./icons/jeux/simon.webp", "./icons/jeux/taquin.webp", "./icons/jeux/quiest.webp", "./icons/jeux/motsmeles.webp", "./icons/jeux/pendu.webp", "./icons/jeux/uno.webp", "./icons/radio/rfm.jpg", "./icons/radio/nostalgie.jpg", "./icons/radio/rmc.jpg", "./icons/radio/france-culture.jpg", "./icons/radio/radio-orient.jpg", "./icons/radio/jazz-radio.jpg", "./icons/radio/m-radio.jpg", "./icons/radio/cherie-fm.jpg", "./icons/radio/fip.jpg", "./icons/radio/generation-882.jpg", "./icons/radio/mouv.jpg", "./icons/radio/virgin-radio.jpg", "./icons/radio/oui-fm.jpg", "./icons/radio/sud-radio.jpg", "./icons/bg-habitacle.webp", "./icons/bg-habitacle-flou.webp"];
const get = u => fetch(new Request(u, { cache: "reload" })).then(r => { if (!r.ok) throw new Error(u + " " + r.status); return r; });
// Les fichiers sont toujours redemandés au réseau (cache: "reload") : sinon un hébergement qui garde les fichiers quelques minutes
// (GitHub Pages : 10 min) ferait copier d'anciens fichiers dans le cache de la nouvelle version.
// Contrôle de cohérence : index.html doit porter le même numéro de build que ce sw.js, sinon une ancienne page serait figée
// dans le nouveau cache (et la mise à jour serait proposée à chaque ouverture). Dans ce cas l'installation échoue et sera retentée.
self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(V);
  try {
    const core = await Promise.all(CORE.map(async u => [u, await get(u)]));
    const want = +V.match(/(\d+)$/)[1], html = await core.find(x => x[0] === "./index.html")[1].clone().text(), m = html.match(/APP_BUILD=(\d+)/);
    if (!m || +m[1] !== want) throw new Error("index.html est en build " + (m ? m[1] : "?") + " au lieu de " + want);
    for (const [u, r] of core) await c.put(u, r);
    await Promise.all(EXTRA.map(u => get(u).then(r => c.put(u, r)).catch(() => {})));
  } catch (err) { await caches.delete(V); throw err; }
  await self.skipWaiting();
})()));
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (/\/(healthz|diag|proxy|pair-qr\.svg|pair-state|connexion)$/.test(u.pathname)) return; // état du serveur local : jamais depuis le cache
  if (u.pathname.endsWith("/sw.js") || u.searchParams.has("_chk")) return; // toujours depuis le réseau : détection des nouvelles versions et diagnostic
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r).then(res => {
    const copy = res.clone(); caches.open(V).then(c => c.put(r, copy)); return res;
  }).catch(() => caches.match("./index.html"))));
});
