/**
 * Game Hub — Service Worker
 * Простой кэширующий SW для офлайн-доступа к статике.
 * Использует стратегию "Cache First" для статических ресурсов.
 */

const CACHE_NAME = 'gamehub-v1';

const PRECACHE_URLS = [
    '/',
    '/index.html',
];

// Установка — кэшируем основные ресурсы
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(PRECACHE_URLS);
        }).then(() => self.skipWaiting()),
    );
});

// Активация — очищаем старые кэши
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) => {
            return Promise.all(
                names
                    .filter((name) => name !== CACHE_NAME)
                    .map((name) => caches.delete(name)),
            );
        }).then(() => self.clients.claim()),
    );
});

// Стратегия: Cache First, fallback to Network
self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request).then((cached) => {
            return cached || fetch(event.request).then((response) => {
                // Кэшируем успешные ответы (только JS/CSS/HTML)
                if (response.ok && /\.(js|css|html|json|png|svg)$/.test(event.request.url)) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                }
                return response;
            });
        }).catch(() => {
            // Offline fallback
            return caches.match('/index.html');
        }),
    );
});
