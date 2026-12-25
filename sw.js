const CACHE = "au-quotidien-v86";
const FILES = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-180.png", "img/minaret.svg", "fonts/cormorant-italic-600.woff2", "fonts/arefruqaa.woff2",
  "data/journee.json", "data/jeune.json", "data/alimentation.json", "data/nawafil.json", "data/sourates.json", "data/themes.json", "data/versions.json",
  "data/coran_ar.json", "data/coran_hamidullah.json", "data/coran_maash.json", "data/coran_montada.json", "data/hadiths.json", "data/fiqh.json", "data/duas.json"]
  .concat(Array.from({ length: 28 }, (_, i) => "audio/lettres/" + String(i + 1).padStart(2, "0") + ".mp3"));
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Réseau d'abord pour la page et les données (les mises à jour s'affichent tout de suite), cache en secours hors ligne
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // Polices de l'écran d'accueil : cache d'abord, elles ne changent pas et doivent être là dès l'ouverture
  if (/\/fonts\/[^/]+\.woff2$/.test(url.pathname)) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
    return;
  }
  // Voix des lettres : cache d'abord (hors ligne), par morceaux si le lecteur le demande (Safari l'exige)
  if (/\/audio\/lettres\/[^/]+\.mp3$/.test(url.pathname)) { e.respondWith(sonLettre(e.request)); return; }
  e.respondWith(fetch(e.request, { cache: "no-cache" }).catch(() => fetch(e.request)).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});

async function sonLettre(req) {
  const res = await caches.match(req.url) || await fetch(req.url);
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!res.ok || !m) return res;
  const buf = await res.arrayBuffer(), a = +m[1], z = Math.min(m[2] ? +m[2] : Infinity, buf.byteLength - 1);
  if (a > z) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${buf.byteLength}` } });
  return new Response(buf.slice(a, z + 1), { status: 206, headers: { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Content-Length": String(z - a + 1), "Content-Range": `bytes ${a}-${z}/${buf.byteLength}` } });
}

// Notifications envoyées par le serveur Nahar
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Nahar", {
    body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "icons/icon-192.png", badge: "icons/badge-96.png",
    vibrate: [200, 100, 200], data: { url: d.url || "./#chemin" }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || "./#chemin", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(L => {
    for (const c of L) if (c.url.startsWith(self.registration.scope) && "focus" in c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return clients.openWindow(url);
  }));
});

// Abonnement renouvelé par le téléphone : on le remplace aussitôt sur le serveur
const PUSH_URL = "https://yawm-notifs.reflexions-sami.workers.dev";
self.addEventListener("pushsubscriptionchange", e => {
  e.waitUntil((async () => {
    const old = e.oldSubscription;
    let sub = e.newSubscription;
    if (!sub) {
      const key = old && old.options && old.options.applicationServerKey;
      if (!key) return;
      sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    }
    await fetch(PUSH_URL + "/resub", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ old: old ? old.endpoint : "", sub: sub.toJSON() }) });
  })().catch(() => {}));
});
