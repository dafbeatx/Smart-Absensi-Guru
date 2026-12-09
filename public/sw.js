/**
 * Smart Absensi Guru - Progressive Web App (PWA) Service Worker
 * Handles offline caching strategies, background sync, and local push reminders
 */

const CACHE_NAME = 'smart-absensi-cache-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.png',
  '/school-logo.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];

// Install Event - Pre-cache core static shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Pre-caching core application shell...');
      return cache.addAll(STATIC_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// Activate Event - Clean up stale caches and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            console.log('[SW] Deleting legacy cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event - Strict Network-Only for Auth & API; Stale-While-Revalidate for Static Shell
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. STRICT NETWORK-ONLY untuk seluruh endpoint autentikasi (/api/auth/*) & Cloudflare Turnstile
  // Tidak pernah menyentuh Cache Storage atau menyajikan respons cache usang.
  if (
    url.pathname.startsWith('/api/auth/') ||
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('challenges.cloudflare.com')
  ) {
    if (request.method === 'GET') {
      event.respondWith(fetch(request, { cache: 'no-store' }));
    }
    return;
  }

  // 2. Skip non-GET requests, Supabase REST/Auth API calls, dan version.json from Cache
  if (
    request.method !== 'GET' ||
    url.pathname.includes('/rest/v1/') ||
    url.pathname.includes('/auth/v1/') ||
    url.hostname.includes('supabase.co') ||
    url.pathname.includes('version.json')
  ) {
    return;
  }

  // 3. OpenStreetMap tile images - Cache First
  if (url.hostname.includes('tile.openstreetmap.org')) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(request).then((networkResponse) => {
          if (networkResponse.ok) {
            const responseClone = networkResponse.clone();
            caches.open('map-tiles-cache').then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 4. Static Assets / Fonts / Images - Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse.ok && request.url.startsWith('http')) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {
          // If offline and request is for page navigation, fallback to root index.html
          if (request.mode === 'navigate') {
            return caches.match('/index.html') || caches.match('/');
          }
          return cachedResponse;
        });

      return cachedResponse || fetchPromise;
    })
  );
});

// Push, Notification Click, and Reminder Handlers — Single Source of Truth in /sw-push-handler.js
// Prevents listener duplication between manual /sw.js (dev/fallback) and VitePWA Workbox dist/sw.js.
try {
  importScripts('/sw-push-handler.js');
} catch (err) {
  console.warn('[sw.js] Failed to import /sw-push-handler.js:', err);
}
