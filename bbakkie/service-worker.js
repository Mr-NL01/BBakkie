const CACHE_NAME = "bbakkie-v36";

const ASSETS = [
  "./",
  "index.html",
  "css/core.css",
  "js/shared/motion.js",
  "inner-clock.html",
  "css/inner-clock.css",
  "js/inner-clock/config.js",
  "js/inner-clock/engine.js",
  "js/inner-clock/ui.js",
  "js/inner-clock/main.js",
  "mexen.html",
  "css/mexen.css",
  "js/mexen/config.js",
  "js/mexen/engine.js",
  "js/mexen/ui.js",
  "js/mexen/main.js",
  "dertigen.html",
  "css/dertigen.css",
  "js/dertigen/config.js",
  "js/dertigen/engine.js",
  "js/dertigen/ui.js",
  "js/dertigen/main.js",
  "jas-boek.html",
  "css/jas-boek.css",
  "js/jas-boek/config.js",
  "js/jas-boek/engine.js",
  "js/jas-boek/storage.js",
  "js/jas-boek/ui.js",
  "js/jas-boek/main.js",
  "manifest.webmanifest",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/favicon.png",
];

self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's HTTP cache, so a new version is
  // filled with the files on the server, never with stale copies.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" }))))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

// Cache-first: static files only, no push, no background sync.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
