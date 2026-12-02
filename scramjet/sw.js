// Phosphur service worker: routes proxied requests to the Scramjet controller.
importScripts("/scramjet/vendor/controller/controller.sw.js");

// Stopgap for scramjet-controller 0.0.14, until MercuryWorkshop/scramjet#211 is released.
// Browsers stop an idle worker, and the fresh one doesn't know the shell's controller until
// the shell registers again, ~100 ms after the worker starts. The request that woke the
// worker would reach the server and 404, so hold proxied requests until it registers.
// Delete this once the controller handles it itself; the e2e test "survives the service
// worker restarting" must still pass without it.

/** Frame prefixes: the normal browser uses /sj/, embed mode (proxify games, movies) uses /sje/. */
const PREFIX = "/scramjet/~/sj/";
const EMBED_PREFIX = "/scramjet/~/sje/";
const REGISTER_TIMEOUT = 5000;
const POLL_INTERVAL = 25;

addEventListener("fetch", (event) => {
  // nexus: the proxy page for a thread game (pframe adds coi=1) is isolated too, so the game
  // inside it and phosphur's code can still reach each other
  const url = new URL(event.request.url);
  if (event.request.mode === "navigate" && url.pathname === "/scramjet/index.html" && url.searchParams.get("coi") === "1") {
    event.respondWith(isolateThreadGame(event.request, fetch(event.request), true));
    return;
  }
  if (isProxied(event.request)) {
    const splitName = mcsmSplitAsset(event.request);
    if (splitName) {
      event.respondWith(mcsmAsset(event.request, splitName));
      return;
    }
  }
  if ($scramjetController.shouldRoute(event)) {
    event.respondWith(isolateThreadGame(event.request, $scramjetController.route(event)));
  } else if (isProxied(event.request)) {
    event.respondWith(isolateThreadGame(event.request, routeOnceRegistered(event)));
  }
});

// nexus: the thread games (TTYD, Mario Kart Wii, Minecraft Story Mode) need cross-origin
// isolation for SharedArrayBuffer. Their own coi worker can't run inside the proxy, so this
// worker gives their pages the isolation header instead (Document-Isolation-Policy isolates
// just that page, even inside nexus's frames; Chrome/Edge 137+).
const THREAD_GAMES = /pub-e23e933511954d6b800894eb915b67c3\.r2\.dev\/(ttyd|mkwii|mcsm)\//i;

async function isolateThreadGame(request, responsePromise, always) {
  const response = await responsePromise;
  if (!always && (request.mode !== "navigate" || !THREAD_GAMES.test(decodeURIComponent(request.url)))) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("Document-Isolation-Policy", "isolate-and-credentialless");
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// request.url is always absolute and normalized, so a prefix check is enough.
function isProxied(request) {
  return request.url.startsWith(location.origin + PREFIX) || request.url.startsWith(location.origin + EMBED_PREFIX);
}

// nexus: if the worker restarts within phosphur's first 5 seconds, phosphur ignores the normal
// "revive" broadcast (that guard stops a double registration on first install), so the worker
// never learns about the page again and every request falls through to the real server.
// When we're holding a request for a page we don't know, we really have forgotten it, so ask
// that page to re-register with a forced revive, which the patched controller obeys even during
// the guard. The revive names the page's prefix, so only that page re-registers - other open
// pages ignore it and keep their in-flight requests. Throttled per page.
const FORCED_REVIVE_AFTER = 300;
const FORCED_REVIVE_GAP = 1000;
const lastForcedRevive = new Map();

// /scramjet/~/sje/<controller id>/<frame id>/<url>  ->  /scramjet/~/sje/<controller id>/
function controllerPrefixOf(request) {
  const match = new URL(request.url).pathname.match(/^\/scramjet\/~\/sje?\/[^/]+\//);
  return match ? match[0] : null;
}

async function forceRevive(request) {
  const prefix = controllerPrefixOf(request);
  if (!prefix) return;

  const now = Date.now();
  if (now - (lastForcedRevive.get(prefix) || 0) < FORCED_REVIVE_GAP) return;
  lastForcedRevive.set(prefix, now);

  for (const client of await clients.matchAll({ type: "window", includeUncontrolled: true })) {
    client.postMessage({ $controller$swrevive: { force: prefix } });
  }
}

// Polls rather than asking the shell to register: the controller re-registers on every revive
// message, and a second registration drops a request already sent over the first.
async function routeOnceRegistered(event) {
  const start = Date.now();
  const deadline = start + REGISTER_TIMEOUT;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL));
    if ($scramjetController.shouldRoute(event)) return $scramjetController.route(event);
    // normally the page re-registers on its own within ~100 ms; only force it if it hasn't
    if (Date.now() - start > FORCED_REVIVE_AFTER) forceRevive(event.request);
  }
  // Nothing claimed it, so let it through as if it had never been held.
  return fetch(event.request);
}

// nexus: Minecraft Story Mode's big files (game.data is 6.8 GB) are stored in parts, and the
// game's own worker joins them back together - but that worker can't run inside the proxy, so
// this one does the same job for it, reading the parts from r2.
const MCSM_SPLIT = "https://pub-e23e933511954d6b800894eb915b67c3.r2.dev/mcsm/mcsm-split/";
const MCSM_ASSET = /pub-e23e933511954d6b800894eb915b67c3\.r2\.dev\/mcsm\/(game\.data|mcsm_r4\.wasm|mcsm_mt\.wasm)(?:[?#]|$)/;
let mcsmManifest;

function mcsmSplitAsset(request) {
  if (!["GET", "HEAD"].includes(request.method)) return null;
  let url = request.url;
  try { url = decodeURIComponent(url); } catch (error) {}
  const match = url.match(MCSM_ASSET);
  return match ? match[1] : null;
}

function mcsmIndex() {
  return mcsmManifest ??= fetch(MCSM_SPLIT + "manifest.json", { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Could not read mcsm-split/manifest.json.");
      return response.json();
    })
    .catch((error) => { mcsmManifest = undefined; throw error; });
}

async function mcsmAsset(request, name) {
  const entry = (await mcsmIndex()).find((item) => item.original === name);
  if (!entry) return new Response("Missing asset in split manifest.", { status: 404 });
  const size = entry.bytes;
  const range = request.headers.get("Range");
  const match = range && /^bytes=(\d+)-(\d*)$/.exec(range);
  const start = match ? Number(match[1]) : 0;
  const end = match && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if ((range && !match) || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const headers = {
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Content-Type": name.endsWith(".wasm") ? "application/wasm" : "application/octet-stream",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  if (request.method === "HEAD") return new Response(null, { status: range ? 206 : 200, headers });

  async function* chunks() {
    let offset = 0;
    for (const part of entry.parts) {
      const next = offset + part.bytes;
      if (offset > end) break;
      if (next > start) {
        const first = Math.max(start - offset, 0);
        const last = Math.min(end - offset, part.bytes - 1);
        const response = await fetch(MCSM_SPLIT + encodeURIComponent(part.file), {
          headers: { Range: `bytes=${first}-${last}` },
        });
        if (!response.ok) throw new Error(`Could not load ${part.file}: ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const chunk = response.status === 206 ? bytes : bytes.subarray(first, last + 1);
        if (chunk.byteLength !== last - first + 1) throw new Error(`Incomplete part: ${part.file}`);
        yield chunk;
      }
      offset = next;
    }
  }
  const parts = chunks();
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel() { return parts.return(); },
  });
  return new Response(body, { status: range ? 206 : 200, headers });
}
