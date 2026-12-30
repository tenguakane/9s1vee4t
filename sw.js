// Офлайн: оболонка з кешу, дані з мережі, а без мережі — останні збережені.
const V = 'svitlo-19';
const SHELL = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css', 'css/themes.css',
  ...['app', 'core', 'views', 'stats', 'month', 'others', 'i18n', 'addr', 'sync', 'share', 'themes', 'colors', 'facts', 'factpage', 'cloud'].map((f) => `js/${f}.js`), 'js/qrcode.mjs',
  ...['fixel-display-latin-600', 'fixel-display-cyrillic-600', 'fixel-text-latin-400', 'fixel-text-cyrillic-400', 'fixel-text-latin-500', 'fixel-text-cyrillic-500'].map((f) => `fonts/${f}-normal.woff2`),
  'icons/icon.svg', 'icons/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  const own = u.origin === location.origin; const data = u.hostname === 'raw.githubusercontent.com' || (own && u.pathname.includes('/data/'));
  if (!own && !data) return;
  if (own && u.search && e.request.mode === 'navigate') { e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit ?? fetch(e.request))); return; } // повернення зі входу: код не кешуємо
  const save = async (res) => { if (res.ok) (await caches.open(V)).put(e.request, res.clone()); return res; };
  if (data) e.respondWith(fetch(e.request).then(save).catch(async () => (await caches.match(e.request)) ?? Response.error()));
  else {
    const net = fetch(e.request, { cache: 'no-cache' }).then(save);
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => { if (hit) { net.catch(() => {}); return hit; } return net; }));
  }
});
