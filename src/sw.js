// The build replaces these two lines with the real version and file list.
const VERSION = "__VERSION__";
const FILES = ["__FILES__"];
const PREFIX = "pocket-puzzles-", CACHE = PREFIX + VERSION;

// All or nothing: if any file fails, the previous version stays in charge.
self.addEventListener("install", e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try { await cache.addAll(FILES.map(f => new Request(f, { cache: "reload" }))); }
  catch (err) { await caches.delete(CACHE); throw err; }
  await self.skipWaiting();
})()));

self.addEventListener("activate", e => e.waitUntil((async () => {
  // Keep one older version, in case a page from it is still loading.
  const old = (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE);
  await Promise.all(old.slice(0, -1).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

// Saved copy first, so a weak signal never holds up a game. New versions arrive in the background.
self.addEventListener("fetch", e => {
  const { request } = e;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = request.mode === "navigate" ? await cache.match("./") : (await cache.match(request)) ?? (await caches.match(request));
    return hit ?? fetch(request);
  })());
});
