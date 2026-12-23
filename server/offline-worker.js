self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files))),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('openbox-app-') && key !== cacheName) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const url = new URL(request.url)
  const path =
    url.pathname === new URL(self.registration.scope).pathname ? './index.html' : url.href.split('?')[0]
  event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(path)) || fetch(request)))
})
