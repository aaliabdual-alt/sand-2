/* سند: service worker for offline-first app shell. */
const CACHE_PREFIX = 'sind-';
const CACHE_NAME = 'sind-shell-v22';
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-icon.png',
  '/icon-light-32x32.png',
  '/icon-dark-32x32.png',
  '/assets/aistudio/________________cc9ee62a.png',
  '/assets/aistudio/1798221184274_f19c470e.png',
  '/assets/aistudio/1798221313748_bea80055.png',
  '/assets/aistudio/1798221393801_70f5d825.png',
  '/assets/aistudio/IMG-20261225-WA0069_5c62e538.webp',
  '/assets/aistudio/1798222766853_9b0ae732.jpg',
  '/assets/aistudio/1798139165018_4f6f8e91.png',
  '/assets/aistudio/image_88afbce9-154f-4fee-b497-1473ef413e2c_ee419bca.png',
  '/assets/aistudio/1798139905802_dabe51fc.png',
  '/assets/aistudio/image_ff87ac8a-1f1b-40e6-8d44-e449682f119a_390adc3b.png',
  '/assets/aistudio/image_e9ded155-2fe2-4df1-bfeb-95bcc7add063_8ae16c62.png',
  '/assets/aistudio/1798151055210_09711b5d.png',
  '/assets/aistudio/1798140534293_155dbd73.png',
  '/assets/aistudio/1798140251915_5e2d4b18.png',
  '/assets/banners/navy-statement-ready.webp',
  '/assets/banners/navy-record-debts.webp',
  '/assets/banners/navy-reports-pdf.webp',
  '/assets/banners/navy-record-notes.webp',
  '/assets/banners/navy-record-expenses.webp',
  '/assets/banners/navy-smart-assistant.webp',
];

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch('/', { cache: 'reload' });
  if (!response.ok) throw new Error(`App shell request failed: ${response.status}`);

  // Store the actual HTML so the app can open again without a connection.
  await cache.put('/', response.clone());

  // Next.js serves the page's JS/CSS from immutable, same-origin build assets.
  // Cache those files during installation, not only after a later navigation.
  const html = await response.text();
  const assets = new Set(APP_SHELL.slice(1));
  const assetPattern = /(?:src|href)=["']([^"']+)["']/g;
  let match;
  while ((match = assetPattern.exec(html)) !== null) {
    try {
      const url = new URL(match[1], self.location.origin);
      if (url.origin === self.location.origin && (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/fonts/'))) {
        assets.add(`${url.pathname}${url.search}`);
      }
    } catch {
      // Ignore malformed or non-URL attributes in the HTML response.
    }
  }

  await Promise.all([...assets].map(async (asset) => {
    try {
      const assetResponse = await fetch(asset, { cache: 'reload' });
      if (assetResponse.ok) await cache.put(asset, assetResponse);
    } catch {
      // An optional icon or asset must not prevent the app from being installed.
    }
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheAppShell()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Authentication and other API responses must always be fetched live.
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          if (url.pathname === '/') await cache.put('/', response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request)) || (await caches.match('/')) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/_next/static/') ||
      url.pathname.startsWith('/icon') ||
      url.pathname.startsWith('/fonts/') ||
      url.pathname === '/manifest.webmanifest' ||
      url.pathname === '/apple-icon.png' ||
      /\.(?:png|svg|ico|webp|woff2?|css|js|json)$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return Response.error();
      }
    })());
  }
});
