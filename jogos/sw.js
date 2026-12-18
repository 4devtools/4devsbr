// Service Worker do aplicativo "Jogos de Tabuleiro" (escopo /jogos/).
// Rede primeiro: as páginas e o kit sempre vêm atualizados; a cópia guardada só é usada sem internet
// (dá para jogar no mesmo celular ou contra o computador offline, nos jogos já abertos antes).
// Pedidos para outros domínios (Firebase, PeerJS, anúncios) não passam por aqui.
const CACHE = 'jogos-v1';
const CORE = ['/jogos/', '/jogos/manifest.json', '/jogos/icon.svg', '/jogos/icon-192.png', '/css/site.css',
  '/jogos/comum/kit.css', '/jogos/comum/kit.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('jogos-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
      if (hit) return hit;
      if (req.mode === 'navigate') { const home = await caches.match('/jogos/'); if (home) return home; }
      throw err;
    }
  })());
});
