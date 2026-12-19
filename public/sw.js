const CACHE_VERSION = 'v2-__BUILD_ID__';
const SHELL_CACHE = `dukaansathi-shell-${CACHE_VERSION}`;
const DATA_CACHE = `dukaansathi-data-${CACHE_VERSION}`;

const BASE_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const BUILT_PRECACHE_ASSETS = [/* __PRECACHE_INJECT__ */];
const PRECACHE_URLS = Array.from(new Set([...BASE_SHELL_ASSETS, ...BUILT_PRECACHE_ASSETS]));

const GOOGLE_FONT_CSS_URL =
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';

async function safePrecache(cache, urls) {
  await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetch(new Request(url, { cache: 'reload' }));
        if (response && (response.ok || response.type === 'opaque')) {
          await cache.put(url, response);
        }
      } catch {
        // Skip optional/external asset failures during install
      }
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await safePrecache(cache, PRECACHE_URLS);
      await safePrecache(cache, [GOOGLE_FONT_CSS_URL]);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, DATA_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !validCaches.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isStaticAsset(url) {
  const p = url.pathname;
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    return true;
  }
  if (url.origin !== self.location.origin) return false;
  return (
    p.startsWith('/assets/') ||
    p.startsWith('/seed-products/') ||
    p === '/manifest.json' ||
    p === '/manifest.webmanifest' ||
    p === '/icon.svg' ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff|woff2|ttf|css|js)$/i.test(p)
  );
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req, { ignoreVary: true });
  if (cached) return cached;

  const networkRes = await fetch(req);
  if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
    cache.put(req, networkRes.clone()).catch(() => {});
  }
  return networkRes;
}

async function networkFirstApi(req) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const networkRes = await fetch(req);
    if (networkRes && networkRes.ok) {
      cache.put(req, networkRes.clone()).catch(() => {});
    }
    return networkRes;
  } catch {
    const cached = await cache.match(req);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ offline: true, error: 'Offline — cached data unavailable' }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}

async function networkFirstNavigate(req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const networkRes = await fetch(req);
    if (networkRes && networkRes.ok) {
      cache.put('/', networkRes.clone()).catch(() => {});
      cache.put('/index.html', networkRes.clone()).catch(() => {});
    }
    return networkRes;
  } catch {
    const cachedIndex = (await cache.match('/index.html')) || (await cache.match('/'));
    if (cachedIndex) return cachedIndex;
    const anyShell = await caches.match('/');
    if (anyShell) return anyShell;
    return new Response(
      '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DukaanSathi Offline</title></head><body style="font-family:sans-serif;padding:2rem;background:#F7F7F4;color:#111814"><h1>DukaanSathi</h1><p>Offline mode ready. Please reload once connected.</p></body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.pathname === '/sw.js') return;

  // Navigation requests: network-first with cached app shell fallback (never browser error page)
  if (req.mode === 'navigate') {
    event.respondWith(networkFirstNavigate(req));
    return;
  }

  // API requests: network-first with cache fallback
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstApi(req));
    return;
  }

  // Vite dev source files (only in dev mode): network-first with cache fallback so updates show immediately while offline works
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/src/') || url.pathname.startsWith('/@vite') || url.pathname.startsWith('/node_modules/'))
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const res = await fetch(req);
          if (res && res.ok) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        } catch {
          const cached = await cache.match(req);
          if (cached) return cached;
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // Built static assets, icons, manifest, seed images & Google Fonts: cache-first
  if (isStaticAsset(url)) {
    event.respondWith(
      cacheFirst(req, SHELL_CACHE).catch(async () => {
        const cached = await caches.match(req);
        return cached || new Response('', { status: 504 });
      })
    );
  }
});
