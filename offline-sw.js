// shows /offline.html when a nexus page can't load because the wifi dropped.
// it only steps in for page loads that fail - everything else goes straight to the network
// untouched, and phosphur / games keep their own workers.
const CACHE = "offline-v2";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
   event.waitUntil(
      caches.open(CACHE)
         .then((cache) => cache.addAll([
            OFFLINE,
            "/storage/fonts/google/poppins-latin-400.woff2",
            "/storage/fonts/google/poppins-latin-600.woff2",
            "/storage/fonts/google/poppins-latin-700.woff2"
         ]))
         .then(() => self.skipWaiting())
   );
});

self.addEventListener("activate", (event) => {
   event.waitUntil((async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith("offline-") && name !== CACHE)
         .map((name) => caches.delete(name)));
      if (self.registration.navigationPreload) {
         await self.registration.navigationPreload.enable();
      }
      await self.clients.claim();
   })());
});

self.addEventListener("fetch", (event) => {
   const request = event.request;
   // the offline page's fonts come from the saved copies when there's no wifi
   if (request.method === "GET" && request.url.includes("/storage/fonts/google/poppins-latin-")) {
      event.respondWith(fetch(request).catch(() => caches.match(request)));
      return;
   }

   if (request.mode !== "navigate" || request.method !== "GET") {
      return;
   }

   event.respondWith((async () => {
      try {
         const preloaded = await event.preloadResponse;
         if (preloaded) {
            return preloaded;
         }
         return await fetch(request);
      } catch (error) {
         const offline = await caches.match(OFFLINE);
         return offline || Response.error();
      }
   })());
});
