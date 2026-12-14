import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { defineConfig } from 'vite'

const STATIC_PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/apple-touch-icon.png',
  '/android-chrome-192x192.png',
  '/android-chrome-512x512.png',
  '/logo.png',
  '/logo-320.png',
  '/icons.svg',
]

const SERVICE_WORKER_BODY = String.raw`
async function storeResponse(cache, key, response) {
  if (!response.headers.has('vary')) {
    await cache.put(key, response);
    return;
  }
  const headers = new Headers(response.headers);
  headers.delete('vary');
  const body = await response.clone().arrayBuffer();
  await cache.put(key, new Response(body, { status: response.status, statusText: response.statusText, headers }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      for (const url of PRECACHE_URLS) {
        try {
          const response = await fetch(url, { cache: 'no-store' });
          if (response && response.ok) await storeResponse(cache, url, response);
        } catch {
          try {
            const retry = await fetch(url);
            if (retry && retry.ok) await storeResponse(cache, url, retry);
          } catch { /* keep installing; runtime fetch remains as fallback */ }
        }
      }
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.indexOf('blacqvibes-') === 0 && key !== STATIC_CACHE)
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.get('range')) return;
  if (url.pathname.indexOf('/api/') === 0 || url.pathname.indexOf('/listen/') === 0) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('/index.html').then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => storeResponse(cache, '/index.html', copy)).catch(() => undefined);
        }
          return response;
        });
      }),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (
          response &&
          response.ok &&
          !(response.headers.get('content-type') || '').includes('text/html') &&
          (url.pathname.indexOf('/assets/') === 0 ||
            /\.(?:js|css|png|jpg|jpeg|svg|ico|webp|woff2?)$/.test(url.pathname))
        ) {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => storeResponse(cache, request, copy)).catch(() => undefined);
        }
        return response;
      });
    }),
  );
});
`

function buildServiceWorkerSource(cacheName, precacheUrls) {
  return [
    'const STATIC_CACHE = ' + JSON.stringify(cacheName) + ';',
    'const PRECACHE_URLS = ' + JSON.stringify(precacheUrls) + ';',
    SERVICE_WORKER_BODY,
  ].join('\n')
}

function blacqvibesServiceWorker() {
  return {
    name: 'blacqvibes-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assetFileNames = Object.keys(bundle)
        .filter((fileName) => /\.(?:js|css)$/.test(fileName))
        .sort();
      const hash = createHash('sha256');
      for (const fileName of assetFileNames) {
        const asset = bundle[fileName];
        const size = asset.code?.length ?? asset.source?.length ?? 0;
        hash.update(fileName + ':' + size + '\n');
      }
      const cacheName = 'blacqvibes-' + hash.digest('hex').slice(0, 12);
      const precacheUrls = [
        ...STATIC_PRECACHE_URLS,
        ...assetFileNames.map((fileName) => '/' + fileName),
      ];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: buildServiceWorkerSource(cacheName, precacheUrls),
      });
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), blacqvibesServiceWorker()],
})
