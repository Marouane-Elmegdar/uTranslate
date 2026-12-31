const CACHE_NAME = "utranslate-mobile-v28-dashboard-push-filter";
const SCREENSHOT_CACHE_NAME = "utranslate-tolgee-screenshots-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./workspace-parts.js",
  "./icu-bundle.js",
  "./native-bridge-bundle.js",
  "./cloud-sync-bundle.js",
  "./manifest.webmanifest",
  "./app-icon.svg",
  "./themes/palette-1.css",
  "./themes/palette-2.css",
  "./themes/palette-3.css",
  "./themes/palette-4.css",
  "./themes/palette-5.css",
  "./themes/palette-6.css",
  "./themes/palette-7.css"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key !== CACHE_NAME && key !== SCREENSHOT_CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (
    event.request.destination === "image" &&
    requestUrl.origin === "https://translation.ulearning.app" &&
    requestUrl.pathname.startsWith("/screenshots/")
  ) {
    event.respondWith(
      caches.open(SCREENSHOT_CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        try {
          const response = await fetch(event.request);
          if (response.ok || response.type === "opaque")
            cache.put(event.request, response.clone()).catch(() => {});
          return response;
        } catch (error) {
          const fallback = await cache.match(event.request);
          if (fallback) return fallback;
          throw error;
        }
      }),
    );
    return;
  }
  if (requestUrl.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("./index.html"))),
  );
});
