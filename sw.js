/* Service worker: saves the whole app on the device so it opens with no internet.
   All files are saved together under one version name, so old and new files never get mixed.
   WHEN YOU CHANGE ANY APP FILE: change VERSION below (and add new files to SHELL). The tests check this list. */
const VERSION = 'marisa-1.8.13-more-karinderia-photos';
const SHELL = [
  '/', '/index.html', '/manifest.webmanifest', '/favicon.svg',
  '/css/style.css', '/css/paper-58.css', '/css/paper-80.css', '/css/paper-a4.css',
  '/js/app.js', '/js/backup.js', '/js/backupflow.js', '/js/charts.js', '/js/csv.js', '/js/dashboard.js', '/js/dates.js', '/js/db.js', '/js/done.js', '/js/home.js', '/js/expenses.js', '/js/gastos.js', '/js/period.js', '/js/foods.js', '/js/icons.js', '/js/install.js', '/js/keypad.js', '/js/menu.js', '/js/money.js', '/js/product-images.js', '/js/pay.js', '/js/pin.js', '/js/printer-connection.js', '/js/print.js', '/js/qr.js', '/js/reason.js', '/js/receive.js', '/js/records.js', '/js/refund.js', '/js/reportnav.js', '/js/sales.js', '/js/sell.js', '/js/settings.js', '/js/stats.js', '/js/text-en.js', '/js/text-taglish.js', '/js/text.js', '/js/ui.js',
  '/img/products/bulalo.jpg', '/img/products/nilaga.jpg', '/img/products/giniling.jpg', '/img/products/longganisa.jpg', '/img/products/hotdog.jpg', '/img/products/tocino.jpg', '/img/products/adobong-baboy.jpg', '/img/products/adobong-manok.jpg', '/img/products/adobong-pusit.jpg', '/img/products/beef-caldereta.jpg', '/img/products/beef-mechado.jpg', '/img/products/bistek-tagalog.jpg', '/img/products/chicken-afritada.jpg', '/img/products/chicken-curry.jpg', '/img/products/chicken-tinola.jpg', '/img/products/chopsuey.jpg', '/img/products/dinuguan.jpg', '/img/products/escabeche.jpg', '/img/products/fried-chicken.jpg', '/img/products/fried-galunggong.jpg', '/img/products/fried-pork-chop.jpg', '/img/products/fried-tilapia.jpg', '/img/products/ginataang-hipon.jpg', '/img/products/ginataang-isda.jpg', '/img/products/ginataang-kalabasa-at-sitaw.jpg', '/img/products/ginisang-ampalaya.jpg', '/img/products/ginisang-gulay.jpg', '/img/products/ginisang-pechay.jpg', '/img/products/ginisang-repolyo.jpg', '/img/products/ginisang-sayote.jpg', '/img/products/ginisang-sitaw.jpg', '/img/products/kanin.jpg', '/img/products/lechon-kawali.jpg', '/img/products/laing.jpg', '/img/products/monggo.jpg', '/img/products/paksiw-na-isda.jpg', '/img/products/paksiw-na-pata.jpg', '/img/products/pinakbet.jpg', '/img/products/pork-adobo.jpg', '/img/products/pork-bbq.jpg', '/img/products/pork-giniling.jpg', '/img/products/pork-menudo.jpg', '/img/products/pork-sinigang.jpg', '/img/products/pritong-isda.jpg', '/img/products/regular-ulam.jpg', '/img/products/sardinas-with-egg.jpg', '/img/products/sinangag.jpg', '/img/products/sinigang-na-isda.jpg', '/img/products/tapa.jpg', '/img/products/tortang-talong.jpg',
  '/img/home.jpg', '/img/sample-qr.png', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png', '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // cache: 'reload' = always fetch fresh copies, never the browser's older saved ones
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await cache.match('/index.html')) || fetch(req);
    try { return await fetch(req); } catch { return new Response('', { status: 504 }); }
  })());
});
