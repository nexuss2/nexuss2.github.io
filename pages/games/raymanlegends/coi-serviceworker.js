/*! coi-serviceworker v0.1.7 - Guido Zuidhof and contributors, licensed under MIT */
let coepCredentialless = false;
if (typeof window === 'undefined') {
    self.addEventListener("install", () => self.skipWaiting());
    self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

    self.addEventListener("message", (ev) => {
        if (!ev.data) {
            return;
        } else if (ev.data.type === "deregister") {
            self.registration
                .unregister()
                .then(() => {
                    return self.clients.matchAll();
                })
                .then(clients => {
                    clients.forEach((client) => client.navigate(client.url));
                });
        } else if (ev.data.type === "coepCredentialless") {
            coepCredentialless = ev.data.value;
        }
    });

    // Byte ranges for static servers that ignore Range (e.g. `python -m http.server`).
    // The game runtime reads files in chunks with Range. If the server answers 200
    // with the whole file, keep one full copy in Cache Storage (disk-backed) and
    // answer every later Range request with a slice of it.
    const RANGE_CACHE = 'rl-range-v1';
    const fullFiles = new Map(); // url -> Promise<Blob>
    let serverHasRanges = null;  // unknown until the first Range request
    function isolated(headers) {
        headers.set("Cross-Origin-Embedder-Policy", coepCredentialless ? "credentialless" : "require-corp");
        if (!coepCredentialless) headers.set("Cross-Origin-Resource-Policy", "cross-origin");
        headers.set("Cross-Origin-Opener-Policy", "same-origin");
        return headers;
    }
    function wholeFile(url, first) {
        let pending = fullFiles.get(url);
        if (!pending) {
            pending = (async () => {
                const cache = await caches.open(RANGE_CACHE);
                let hit = await cache.match(url);
                if (!hit) {
                    const response = first && first.status === 200 ? first : await fetch(url, { cache: 'no-store' });
                    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
                    await cache.put(url, response);
                    hit = await cache.match(url);
                } else if (first) {
                    first.body?.cancel();
                }
                return hit.blob();
            })();
            pending.catch(() => fullFiles.delete(url));
            fullFiles.set(url, pending);
        } else if (first) {
            first.body?.cancel();
        }
        return pending;
    }
    async function rangeResponse(request) {
        const url = request.url, header = request.headers.get('Range');
        let first = null;
        if (serverHasRanges !== false) {
            first = await fetch(request);
            if (first.status === 206 || first.status === 416) {
                serverHasRanges = true;
                return new Response(first.body, { status: first.status, statusText: first.statusText, headers: isolated(new Headers(first.headers)) });
            }
            if (first.status !== 200) return first;
            serverHasRanges = false;
        }
        const blob = await wholeFile(url, first);
        const size = blob.size, m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
        let start = -1, end = -1;
        if (m && m[1]) { start = +m[1]; end = m[2] ? Math.min(+m[2], size - 1) : size - 1; }
        else if (m && m[2]) { start = Math.max(0, size - m[2]); end = size - 1; }
        if (start < 0 || start > end || start >= size) {
            return new Response(null, { status: 416, headers: isolated(new Headers({ 'Content-Range': 'bytes */' + size })) });
        }
        return new Response(blob.slice(start, end + 1), {
            status: 206, statusText: 'Partial Content',
            headers: isolated(new Headers({
                'Content-Type': blob.type || 'application/octet-stream',
                'Content-Length': String(end - start + 1),
                'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
                'Accept-Ranges': 'bytes',
            })),
        });
    }

    self.addEventListener("fetch", function (event) {
        const r = event.request;
        if (r.cache === "only-if-cached" && r.mode !== "same-origin") {
            return;
        }
        if (r.method === 'GET' && r.headers.has('Range') && new URL(r.url).origin === self.location.origin) {
            event.respondWith(rangeResponse(r).catch((e) => { console.error(e); return Response.error(); }));
            return;
        }

        const request = (coepCredentialless && r.mode === "no-cors")
            ? new Request(r, {
                credentials: "omit",
            })
            : r;
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response.status === 0) {
                        return response;
                    }

                    const newHeaders = new Headers(response.headers);
                    newHeaders.set("Document-Isolation-Policy", "isolate-and-require-corp");
                    newHeaders.set("Cross-Origin-Embedder-Policy",
                        coepCredentialless ? "credentialless" : "require-corp"
                    );
                    if (!coepCredentialless) {
                        newHeaders.set("Cross-Origin-Resource-Policy", "cross-origin");
                    }
                    newHeaders.set("Cross-Origin-Opener-Policy", "same-origin");

                    return new Response(response.body, {
                        status: response.status,
                        statusText: response.statusText,
                        headers: newHeaders,
                    });
                })
                .catch((e) => {
                    console.error(e);
                    return Response.error();
                })
        );
    });

} else {
    // Minecraft owns its startup. Never navigate or reload the containing site.
    const workerURL = new URL(document.currentScript.src);
    workerURL.searchParams.set('frame-isolation', '1');
    const retryKey = 'minecraft-frame-isolation:' + location.href;

    window.minecraftIsolationReady = (async () => {
        if (!window.isSecureContext || !navigator.serviceWorker) {
            throw new Error('This game needs HTTPS or localhost.');
        }

        // Remove only the experimental homepage worker from the earlier attempt.
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) {
            const worker = registration.active || registration.waiting || registration.installing;
            if (worker && new URL(worker.scriptURL).pathname.endsWith('/nexus-game-serviceworker.js')) {
                await registration.unregister();
            }
        }

        if (window.crossOriginIsolated) {
            sessionStorage.removeItem(retryKey);
            return true;
        }
        if (sessionStorage.getItem(retryKey)) {
            throw new Error('Minecraft could not enable its threads. Use an updated Chrome or Edge browser.');
        }

        const registration = await navigator.serviceWorker.register(workerURL.href, { updateViaCache: 'none' });
        await registration.update();
        const worker = registration.installing || registration.waiting || registration.active;
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => finish(new Error('Minecraft startup timed out.')), 15000);
            function finish(error) {
                clearTimeout(timeout);
                worker?.removeEventListener('statechange', check);
                navigator.serviceWorker.removeEventListener('controllerchange', check);
                error ? reject(error) : resolve();
            }
            function check() {
                if (!worker || worker.state === 'redundant') {
                    finish(new Error('Minecraft startup worker failed.'));
                } else if (worker.state === 'activated'
                        && navigator.serviceWorker.controller?.scriptURL === worker.scriptURL) {
                    finish();
                }
            }
            worker?.addEventListener('statechange', check);
            navigator.serviceWorker.addEventListener('controllerchange', check);
            check();
        });
        sessionStorage.setItem(retryKey, '1');
        window.location.reload();
        return false;
    })();
}
