// מטמון לעבודה בלי אינטרנט. להעלות VERSION יחד עם שם קובץ ה-HTML
const VERSION = '0.3.0';
const PREFIX = 'soundboard-'; // אותו דומיין משותף לפרויקטים אחרים ב-GitHub Pages, לכן מוחקים רק את שלנו
const CACHE = PREFIX + VERSION;
const FILES = ['./', 'index.html', 'remote.html', 'lib/qrcode.js', `soundboard-v${VERSION}.html`, 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-mask-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const r = await fetch(e.request);
      // קישור לגרסה ישנה שכבר לא קיימת מוביל לגרסה הנוכחית
      if (r.status === 404 && e.request.mode === 'navigate') return cache.match('index.html');
      return r;
    } catch (err) {
      if (e.request.mode === 'navigate') return cache.match('index.html');
      throw err;
    }
  })());
});
