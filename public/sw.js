// CocoStudy's offline shell. The study sets live in IndexedDB already; this
// only keeps the app itself opening without a connection.
const CACHE = 'cocostudy-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/favicon.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  // Only this site's own GETs: the AI calls and anything cross-origin go straight out.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The server's own answers (who is signed in, is the transcript ready) must never come from a cache.
  if (url.pathname.startsWith('/api/')) return;

  // Pages: the network first, so a new version shows up; the cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // Built assets are named by their content, so a cached copy is never stale.
  event.respondWith(
    caches.match(request).then(
      hit =>
        hit ||
        fetch(request).then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then(cache => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
