/*! coi-serviceworker v0.1.7 - Guido Zuidhof and contributors, licensed under MIT */
// nexus copy (based on the mario kart wii one): makes this game's page cross-origin isolated so
// multithreaded games (SharedArrayBuffer) work, even inside nexus's frames. it uses
// Document-Isolation-Policy, which can isolate a framed page (Chrome/Edge 137+).
// "credentialless" mode so the game can still load files from other sites (e.g. its r2 bucket).
let coepCredentialless = true;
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

    self.addEventListener("fetch", function (event) {
        const r = event.request;
        if (r.cache === "only-if-cached" && r.mode !== "same-origin") {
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
                    newHeaders.set("Document-Isolation-Policy",
                        coepCredentialless ? "isolate-and-credentialless" : "isolate-and-require-corp"
                    );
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
    // COOP/COEP cannot isolate a page inside the site's iframe, so this page sets itself up:
    // register the worker, wait until it controls the page, then reload once so the page
    // comes back with the isolation header.
    const workerURL = new URL(document.currentScript.src);
    workerURL.searchParams.set('frame-isolation', '1');
    const retryKey = 'nexus-frame-isolation:' + location.href;

    window.nexusIsolationReady = (async () => {
        if (window.crossOriginIsolated) {
            sessionStorage.removeItem(retryKey);
            return true;
        }
        if (!window.isSecureContext || !navigator.serviceWorker) {
            throw new Error('This game needs HTTPS or localhost.');
        }
        if (sessionStorage.getItem(retryKey)) {
            sessionStorage.removeItem(retryKey);
            throw new Error('This game could not enable its threads. Use an updated Chrome or Edge browser.');
        }

        const registration = await navigator.serviceWorker.register(workerURL.href, { updateViaCache: 'none' });
        await registration.update();
        const worker = registration.installing || registration.waiting || registration.active;
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => finish(new Error('Game startup timed out.')), 15000);
            function finish(error) {
                clearTimeout(timeout);
                worker?.removeEventListener('statechange', check);
                navigator.serviceWorker.removeEventListener('controllerchange', check);
                error ? reject(error) : resolve();
            }
            function check() {
                if (!worker || worker.state === 'redundant') {
                    finish(new Error('Game startup worker failed.'));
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

    window.nexusIsolationReady.catch((error) => console.warn('[isolation]', error.message));
}
