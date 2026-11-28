const V = "tminv-v2";
const FILES = ["./", "index.html", "app.js", "style.css", "config.js", "graph.js", "xlsx-inventar.js", "inventory-core.js", "catalog.json",
  "manifest.webmanifest", "icon-192.png", "icon-512.png", "vendor/jszip.min.js", "vendor/zxing-reader.iife.js", "vendor/zxing_reader.wasm", "vendor/msal-browser.min.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;               // Bilder (S3) & Graph nicht cachen
  e.respondWith(fetch(e.request).then(r => { caches.open(V).then(c => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request)));
});
