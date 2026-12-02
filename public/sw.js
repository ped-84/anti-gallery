const CACHE_NAME = 'artgasht-pwa-v1.184';

const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json?v=1.184',
  './favicon.ico?v=1.184',
  './favicon.svg?v=1.184',
  './favicon.png',
  './favicon-32x32.png',
  './favicon-48x48.png',
  './favicon-96x96.png',
  './favicon-144x144.png',
  './favicon-16x16.png',
  './icons/brand-logo-icon.svg?v=1.184',
  './icons/brand-logo-icon-dark.svg?v=1.184',
  './icons/brand-logo-icon.png',
  './icons/brand-logo-icon-dark.png',
  './icons/brand-logo-orange.png',
  './icons/brand-wordmark-light.svg?v=1.184',
  './icons/brand-wordmark-dark.svg?v=1.184',
  './icons/brand-wordmark-light.png?v=1.184',
  './icons/brand-wordmark-dark.png?v=1.184',
  './icons/icon-192.png?v=1.184',
  './icons/icon-512.png?v=1.184',
  './icons/icon-maskable-192.png?v=1.184',
  './icons/icon-maskable-512.png?v=1.184',
  './icons/apple-touch-icon.png?v=1.184',
  './icons/apple-touch-icon-152.png?v=1.184',
  './icons/apple-touch-icon-167.png?v=1.184',
  './icons/apple-touch-icon-120.png?v=1.184',
  './icons/shortcut-curated-96.png',
  './icons/shortcut-curated-192.png',
  './icons/shortcut-openings-96.png',
  './icons/shortcut-openings-192.png',
  './screenshots/mobile.png',
  './screenshots/desktop.png',
  './fonts/shabnam/Shabnam-FD.woff2',
  './fonts/shabnam/Shabnam-Bold-FD.woff2',
  './fonts/shabnam/Shabnam-Medium-FD.woff2',
  './fonts/ubuntu/Ubuntu-Regular.woff2',
  './fonts/ubuntu/Ubuntu-Medium.woff2',
  './fonts/ubuntu/Ubuntu-Bold.woff2',
  './fonts/philosopher/Philosopher-Regular.woff2',
  './fonts/philosopher/Philosopher-Regular-ext.woff2',
  './fonts/philosopher/Philosopher-Bold.woff2',
  './fonts/philosopher/Philosopher-Bold-ext.woff2',
  './fonts/fateme/Fateme.woff'
];

// Install: Cache essential assets safely with Promise.allSettled so no single asset aborts installation
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        STATIC_ASSETS.map((url) =>
          cache.add(url).catch((err) => {
            console.warn(`PWA Pre-cache skipped for ${url}:`, err);
          })
        )
      );
    })
  );
});

// Activate: Remove stale caches & claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: Network-First for navigation & HTML, Cache-First for static fonts/images
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Only handle GET requests
  if (request.method !== 'GET') return;

  // Never cache dynamic API, health check, or upload endpoints (image proxy is cacheable)
  if (url.pathname.startsWith('/api') || url.pathname === '/health') {
    if (!url.pathname.startsWith('/api/image-proxy')) {
      return;
    }
  }

  // Always Network-First for HTML navigation so updates are instant
  if (request.mode === 'navigate' || url.pathname.endsWith('index.html') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(async () => {
          const isEn = url.pathname === '/en' || url.pathname.startsWith('/en/');
          const cached =
            (isEn ? await caches.match('/en') : null) ||
            (await caches.match('./index.html')) ||
            (await caches.match('./')) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/'));
          if (cached) return cached;
          return new Response(
            isEn
              ? '<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Art Gasht</title></head><body style="background:#131722;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;margin:0;"><p>Connecting to Art Gasht...</p></body></html>'
              : '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>آرت‌گشت</title></head><body style="background:#131722;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;margin:0;"><p>در حال برقراری ارتباط با آرت‌گشت...</p></body></html>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // Bypass cross-origin telemetry/analytics/APIs (Neshan tiles, Google maps, etc.)
  if (url.origin !== self.location.origin) {
    // Cache third-party exhibition images from galleryinfo.ir with stale-while-revalidate
    if (url.hostname.includes('galleryinfo.ir')) {
      event.respondWith(
        caches.match(request).then((cached) => {
          const fetchPromise = fetch(request, { mode: 'no-cors' }).then((res) => {
            if (res && (res.status === 200 || res.type === 'opaque')) {
              const resClone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, resClone));
            }
            return res;
          }).catch(() => cached);
          return cached || fetchPromise;
        })
      );
      return;
    }

    // Cache Iranian Neshan SDK if requested
    if (url.hostname.includes('static.neshan.org')) {
      event.respondWith(
        caches.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((res) => {
            if (res && res.status === 200) {
              const resClone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, resClone));
            }
            return res;
          }).catch(() => cached);
        })
      );
    }
    return;
  }

  // Stale-While-Revalidate for local assets
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return networkResponse;
      }).catch((err) => {
        return cachedResponse;
      });

      return cachedResponse || fetchPromise;
    })
  );
});

// App Capabilities: Background Sync for offline resilience
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-exhibitions') {
    event.waitUntil(
      fetch('./api/galleries')
        .then((res) => res.json())
        .catch(() => {})
    );
  }
});

// App Capabilities: Periodic Background Sync for live data freshness
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'periodic-exhibitions-update') {
    event.waitUntil(
      fetch('./api/galleries')
        .then((res) => res.json())
        .catch(() => {})
    );
  }
});

// App Capabilities: Push Notifications for new exhibitions
self.addEventListener('push', (event) => {
  try {
    const data = event.data ? event.data.json() : {};
    const title = data.title || 'آرت‌گشت | رویداد جدید هنری';
    const options = {
      body: data.body || 'نمایشگاه‌های جدید این هفته تهران فعال شدند.',
      icon: './icons/icon-192.png',
      badge: './icons/brand-logo-icon.png',
      dir: 'rtl',
      lang: 'fa',
      data: { url: data.url || './' }
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {}
});

// Notification click interaction
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || './';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
