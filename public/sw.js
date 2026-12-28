/* سند: service worker for offline-first app shell. */
const CACHE_PREFIX = 'sind-';
const CACHE_NAME = 'sind-shell-v27';
const DEV_HOST_PATTERN = /^(?:localhost|127\.0\.0\.1|ais-dev-)/i;

function isValidAssetResponse(pathname, response) {
  if (!response || !response.ok) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (/\.js$/i.test(pathname)) return !contentType.includes('text/html');
  if (/\.css$/i.test(pathname)) return !contentType.includes('text/html');
  if (/\.json$/i.test(pathname) || pathname === '/manifest.webmanifest') return !contentType.includes('text/html');
  return true;
}
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-icon.png',
  '/icon-light-32x32.png',
  '/icon-dark-32x32.png',
  '/assets/optimized/app-icon.webp',
  '/assets/optimized/sanad-logo-navy.webp',
  '/assets/optimized/sanad-logo-navy-wide.webp',
  '/assets/optimized/sanad-logo-white-red.webp',
  '/assets/optimized/sanad-logo-white-navy.webp',
  '/assets/optimized/pattern-navy.webp',
  '/assets/optimized/pattern-crimson.webp',
  '/assets/optimized/crimson-overview.webp',
  '/assets/optimized/crimson-statement.webp',
  '/assets/optimized/crimson-debts.webp',
  '/assets/optimized/crimson-expenses.webp',
  '/assets/optimized/crimson-assistant.webp',
  '/assets/optimized/crimson-search.webp',
  '/assets/optimized/crimson-reports.webp',
  '/assets/optimized/crimson-notes.webp',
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
      const assetPath = new URL(asset, self.location.origin).pathname;
      if (isValidAssetResponse(assetPath, assetResponse)) await cache.put(asset, assetResponse);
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
  if (DEV_HOST_PATTERN.test(self.location.hostname)) return;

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
      if (isValidAssetResponse(url.pathname, cached)) return cached;
      if (cached) {
        const cache = await caches.open(CACHE_NAME);
        await cache.delete(request);
      }
      try {
        const response = await fetch(request);
        if (isValidAssetResponse(url.pathname, response)) {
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
