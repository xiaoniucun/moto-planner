/* 離線支援。版本字串由 build.mjs 依內容雜湊填入。
 * 程式本體：先用快取，新版在背景下載，使用者按「更新」或下次完全關閉重開才換。
 * 底圖：有網路就抓新的並留一份，沒網路才用看過的那份。路線與天氣由程式自己存，這裡不碰。 */
const APP = 'twmoto-app-cda192ec3d8f', TILE = 'twmoto-tile', DATA = 'twmoto-data', MAX_TILES = 3000;
const SHELL = ['./', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
const TILE_HOST = /^(wmts\.nlsc\.gov\.tw|tile\.openstreetmap\.org)$/;
let n = 0;
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))));
// 同一個 github.io 網域可能有別的專案，只清自己的舊快取
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('twmoto-app-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
async function trim(c) { const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - MAX_TILES))) await c.delete(k); }
/** 有存過的圖磚最多等網路 1.5 秒：山路只剩一格訊號時，連線常常不失敗也不回應 */
async function tile(req, e) {
  const c = await caches.open(TILE).catch(() => null), hit = c ? await c.match(req).catch(() => null) : null;
  const net = fetch(req).then(r => {
    if (c && r.ok) e.waitUntil(c.put(req, r.clone()).then(() => (++n % 100 ? null : trim(c))).catch(() => {}));
    return r;
  });
  if (!hit) return net;
  e.waitUntil(net.catch(() => {}));
  return Promise.race([net.then(r => (r.ok ? r : hit), () => hit), new Promise(ok => setTimeout(ok, 1500, hit))]);
}
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (TILE_HOST.test(u.hostname)) return e.respondWith(tile(r, e));
  if (u.origin !== location.origin) return;
  // 店家資料：檔名帶內容雜湊，存一份就不再下載；換新檔時刪舊檔
  if (/\/shops-[0-9a-f]+\.txt$/.test(u.pathname)) return e.respondWith(caches.open(DATA).then(async c => {
    const hit = await c.match(r); if (hit) return hit; const res = await fetch(r);
    if (res.ok) e.waitUntil(c.put(r, res.clone()).then(() => c.keys()).then(ks => Promise.all(ks.filter(k => k.url !== r.url).map(k => c.delete(k)))).catch(() => {}));
    return res;
  }));
  const home = r.mode === 'navigate' && (u.href.split(/[?#]/)[0] === self.registration.scope || /\/index\.html$/.test(u.pathname));
  e.respondWith(caches.open(APP).then(c => c.match(home ? './' : r)).then(hit => hit || fetch(r)));
});
