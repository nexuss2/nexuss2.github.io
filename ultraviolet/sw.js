/*global UVServiceWorker,__uv$config*/
// nexus: ultraviolet's service worker (scope /ultraviolet/). requests go out through
// bare-mux, which uses whatever transport the loader page picked (wisp or the bare server)
importScripts('/ultraviolet/uv/uv.bundle.js');
importScripts('/ultraviolet/uv/uv.config.js');
importScripts(__uv$config.sw);

const uv = new UVServiceWorker();

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
    event.respondWith((async () => {
        if (uv.route(event)) {
            return await uv.fetch(event);
        }
        return await fetch(event.request);
    })());
});
