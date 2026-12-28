/* global files, revision */
const scope = self.registration.scope;
const prefix = "tianshu-mobile-shell:" + scope + ":";
const name = prefix + revision;
const assets = new Set(files.map((file) => new URL(file, scope).href));
const home = new URL("index.html", scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(name).then((cache) =>
    cache.addAll([...assets].map((url) => new Request(url, { cache: "reload", credentials: "omit" })))));
});

// Keep the previous revision alive while an older page still uses its chunks.
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== name) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Authorization")) return;
  const url = request.url.split("#", 1)[0];
  if (request.mode === "navigate" && (url === scope || url === home)) {
    event.respondWith(fetch(request).catch(() => caches.open(name).then((cache) => cache.match(home))));
  } else if (assets.has(url)) {
    event.respondWith(caches.open(name).then(async (cache) => await cache.match(url) || fetch(request)));
  }
});
