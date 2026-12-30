// Caches the app shell so it opens without internet. Sync requests are never cached.
const CACHE = "bikelog-shell-v8";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE);
      const html = await (await fetch("/", { cache: "reload" })).text();
      const assets = [
        ...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
      ].map((m) => m[1]);
      await c.addAll([
        "/",
        "/manifest.webmanifest",
        "/loader/loader.css",
        "/loader/designs.js",
        "/loader/loader.js",
        "/favicon.ico",
        "/favicon-16x16.png",
        "/favicon-32x32.png",
        "/apple-touch-icon.png",
        "/android-chrome-192x192.png",
        "/android-chrome-512x512.png",
        ...assets,
      ]);
      ["/loader/loader.mp3"].forEach((asset) => {
        fetch(asset)
          .then((response) =>
            response.status === 200 ? c.put(asset, response) : undefined,
          )
          .catch(() => {});
      });
      self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("bikelog-shell-") && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.status === 200) {
          const copy = r.clone();
          caches
            .open(CACHE)
            .then((c) =>
              c.put(e.request.mode === "navigate" ? "/" : e.request, copy),
            );
        }
        return r;
      })
      .catch(
        async () =>
          (await caches.match(e.request.mode === "navigate" ? "/" : e.request, {
            ignoreVary: true,
          })) || Response.error(),
      ),
  );
});
