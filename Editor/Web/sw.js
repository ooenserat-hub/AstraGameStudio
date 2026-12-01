const CACHE = 'astra-shell-v8';
const CORE = ['/', '/style.css', '/app.mjs', '/screens/dashboard.mjs', '/screens/projects.mjs', '/screens/engines.mjs', '/screens/integrations.mjs', '/screens/assets.mjs', '/screens/games.mjs', '/screens/search.mjs', '/screens/discovery.mjs', '/screens/scene-studio.mjs', '/screens/tasks.mjs', '/screens/plugins.mjs', '/screens/settings.mjs', '/manifest.webmanifest', '/icon.svg', '/game/', '/scene/', '/scene-runtime.js', '/scene-camera.mjs', '/scene-groups.mjs', '/scene-hierarchy.mjs', '/scene-transactions.mjs', '/collision-geometry.mjs', '/game.css', '/game.js'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && (url.pathname.startsWith('/screens/') || CORE.includes(url.pathname))) {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (request.mode === 'navigate') return (await caches.match(url.pathname === '/game/' ? '/game/' : '/')) || Response.error();
      throw error;
    }
  })());
});
