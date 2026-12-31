// Закат: 5 на 5 — service worker: офлайн-кэш игры
const VERSION = 'zakat-v1.0.0';
const OLD_PREFIXES = ['bp-v', 'zakat-v'];
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './vendor/three.min.js',
  './vendor/GLTFLoader.js',
  './js/zakat/config.js',
  './js/zakat/town.js',
  './js/zakat/sim.js',
  './js/zakat/audio.js',
  './js/zakat/view.js',
  './js/zakat/ui.js',
  './js/zakat/main.js',
  './assets/fps/fonts/oswald-cyrillic-700-normal.woff2',
  './assets/fps/fonts/oswald-latin-700-normal.woff2',
  './assets/fps/guns/AssaultRifle2_1.glb',
  './assets/fps/guns/AssaultRifle_1.glb',
  './assets/fps/guns/Pistol_1.glb',
  './assets/fps/guns/Pistol_3.glb',
  './assets/fps/guns/Revolver_1.glb',
  './assets/fps/guns/Shotgun_1.glb',
  './assets/fps/guns/SniperRifle_1.glb',
  './assets/fps/guns/SubmachineGun_2.glb',
  './version.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Download every file into the new version's cache. An incomplete install
// never becomes active, so a failed update leaves the last version playable.
const version = VERSION.replace(/^zakat-v/, '');
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const clients = await self.clients.matchAll({ includeUncontrolled:true, type:'window' });
    let count = 0;
    function progress() {
      for (const c of clients) c.postMessage({ type:'UPDATE', version, progress:100 * count / CORE.length });
    }
    progress();
    const queue = CORE.slice();
    async function download() {
      while (queue.length) {
        const path = queue.shift();
        await cache.add(new Request(path, { cache:'reload' }));
        count++;
        progress();
      }
    }
    const results = await Promise.allSettled(Array.from({length:6}, download));
    if (results.some(r => r.status === 'rejected')) throw Error('Incomplete release');
    const manifest = await (await cache.match('./version.json')).json();
    if (manifest.version !== version) throw Error('Inconsistent release');
  })());
});
self.addEventListener('message', e => {
  if (e.data?.type === 'STATUS') e.source.postMessage({type:'UPDATE', version, ready:true});
  if (e.data?.type === 'APPLY') e.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== VERSION && OLD_PREFIXES.some(p => key.startsWith(p))) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname === '/ws' || url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const cached = await cache.match(req.mode === 'navigate' ? './index.html' : req);
    return cached || fetch(req);
  }));
});
