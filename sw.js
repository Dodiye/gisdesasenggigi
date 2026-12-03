/* Service worker: membuat aplikasi tetap bisa dibuka tanpa sinyal.
   - File aplikasi: ambil dari jaringan dulu (agar selalu versi terbaru), cadangan dari cache.
   - Library (unpkg): cache dulu.
   - Potongan peta dasar: cache dulu, disimpan maksimal ±6000 potongan.
   - Data Supabase TIDAK di-cache di sini (ditangani aplikasi). */
const APP_CACHE = 'webgis-app-v6', LIB_CACHE = 'webgis-lib-v2', TILE_CACHE = 'webgis-tiles-v1';
const APP_FILES = ['./', './index.html', './style.css', './config.js', './schema.js', './core.js', './ui.js', './admin.js', './osm.js', './merge.js', './warga.js'];
const MAX_TILES = 6000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP_CACHE).then(c => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![APP_CACHE, LIB_CACHE, TILE_CACHE].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const isTile = u => /arcgisonline\.com\/ArcGIS\/rest\/services\/.+\/tile\//.test(u) || /tile\.openstreetmap\.org\//.test(u);
const isLib = u => u.startsWith('https://unpkg.com/');
const isSupabase = u => /supabase\.(co|in)/.test(u);
let trimCount = 0;

async function trimTiles(){
  const c = await caches.open(TILE_CACHE); const keys = await c.keys();
  if (keys.length > MAX_TILES) for (const k of keys.slice(0, keys.length - MAX_TILES)) await c.delete(k);
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = req.url;
  if (isSupabase(url)) return;

  if (isTile(url) || isLib(url)){
    const cacheName = isTile(url) ? TILE_CACHE : LIB_CACHE;
    e.respondWith(caches.open(cacheName).then(async c => {
      const hit = await c.match(req, {ignoreVary:true}); if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque'){ c.put(req, res.clone()); if (cacheName === TILE_CACHE && ++trimCount % 200 === 0) trimTiles(); }
        return res;
      } catch(err){ return hit || Response.error(); }
    }));
    return;
  }

  if (new URL(url).origin === self.location.origin){
    e.respondWith(fetch(req).then(res => {
      if (res.ok){ const copy = res.clone(); caches.open(APP_CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch:true}).then(r => r || caches.match('./index.html'))));
  }
});
