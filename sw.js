/* 旅遊點餐攻略 Service Worker：離線可用（日本地下街、收訊差也能打開點餐單） */
const VERSION = 'V3.7.0';
const CACHE = `menu-guide-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  './assets/style.css',
  './assets/app.js',
  './assets/importer.js',
  './assets/i18n.js',
  './assets/cloud.js',
  './assets/planner-link.js',
  './assets/icon.svg',
  './assets/og-image.png',
  './data/default-shops.js',
  './manifest.webmanifest'
];
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com', 'www.gstatic.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', e => {
  // cache: 'reload' 略過瀏覽器 HTTP 快取（GitHub Pages 預設 max-age=600），確保抓到最新檔案
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('menu-guide-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 同源檔案：網路優先且一律向伺服器確認是否更新（no-cache），離線時退回快取
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' }).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // CDN（字型、圖示、Firebase SDK、pdf.js）：先用快取、背景更新
  if (CDN_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.open(CACHE).then(c => c.match(req).then(hit => {
        const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      }))
    );
  }
  // 其他（Firestore、Gemini API）不經快取
});
