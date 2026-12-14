// Install support and a fallback copy of the game files.
// Game files: always fetched fresh (so an update is never half old, half new); the saved copy is used only if the network fails.
// Google fonts: saved copy first, they never change.
const CACHE = 'kpc-v3';
const CORE = ['./', 'index.html', 'css/game.css', 'js/main.js', 'js/scene.js', 'js/audio.js', 'js/shared/config.js', 'js/shared/sim.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  const fonts = u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com';
  if (u.origin !== location.origin && !fonts) return;
  if (u.pathname === '/ws' || u.pathname === '/healthz' || u.pathname.startsWith('/sounds/')) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const key = r.mode === 'navigate' ? 'index.html' : r;
    const saved = () => c.match(key, { ignoreSearch: r.mode === 'navigate' });
    if (fonts) { const hit = await saved(); if (hit) return hit; }
    try { const res = await fetch(r); if (res.ok || res.type === 'opaque') c.put(key, res.clone()); return res; }
    catch (err) { const hit = await saved(); if (hit) return hit; throw err; }
  }));
});
