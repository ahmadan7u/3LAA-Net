// Offline shell: the app files are cached so it opens with no internet.
const CACHE = 'nono-v4';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'voice.js', 'config.js', 'manifest.webmanifest', 'fonts/cairo-arabic.woff2', 'fonts/cairo-latin.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // database calls go straight to the network
  // Network first (so updates arrive), falling back to the cache when offline.
  // A slow connection must not hold the app: after 3 seconds the cached copy is used.
  const fromCache = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'));
  const fromNet = fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  });
  e.respondWith(new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      fromCache().then((r) => { if (!done && r) { done = true; resolve(r); } });
    }, 3000);
    fromNet.then((res) => { if (!done) { done = true; clearTimeout(timer); resolve(res); } })
      .catch(() => { clearTimeout(timer); fromCache().then((r) => { if (!done) { done = true; resolve(r || Response.error()); } }); });
  }));
});
