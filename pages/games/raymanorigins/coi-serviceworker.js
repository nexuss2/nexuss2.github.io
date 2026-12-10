/*! Isolation bootstrap based on coi-serviceworker v0.1.7, Guido Zuidhof and contributors (MIT). */
"use strict";

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

const game = new URL(self.registration.scope);
const discPrefix = game.pathname + "disc/";
const rangeCache = "rayman-origins-range-v1";
const pendingFiles = new Map();

function isolated(headers = new Headers()) {
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Document-Isolation-Policy", "isolate-and-require-corp");
  return headers;
}

// The runtime's virtual disc path can be origin-relative, even in a subfolder.
function asset(url) {
  let path;
  if (url.pathname.startsWith(discPrefix)) path = url.pathname.slice(discPrefix.length);
  else if (url.pathname.startsWith("/disc/")) path = url.pathname.slice("/disc/".length);
  else return null;
  const mapped = new URL(url);
  mapped.pathname = discPrefix + path.replace(/\/{2,}/g, "/").replace(/^\/+/, "");
  return mapped;
}

async function wholeFile(url, first) {
  const key = url.href;
  if (pendingFiles.has(key)) {
    first.body?.cancel().catch(() => {});
    return pendingFiles.get(key);
  }
  const pending = (async () => {
    try {
      const cache = await caches.open(rangeCache);
      const cached = await cache.match(key);
      if (cached) {
        first.body?.cancel().catch(() => {});
        return await cached.blob();
      }
      const blob = await first.blob();
      try {
        await cache.put(key, new Response(blob, { headers: {"Content-Type": blob.type} }));
      } catch (error) {
        console.warn("Could not cache the disc file:", error);
      }
      return blob;
    } catch (error) {
      if (!first.bodyUsed) return first.blob();
      throw error;
    }
  })();
  pendingFiles.set(key, pending);
  try {
    return await pending;
  } finally {
    pendingFiles.delete(key);
  }
}

// Static servers may return a whole file for a small range request. Stream just
// the beginning for boot probes and cancel the transfer instead of buffering
// and writing a full level archive that the game might never open.
function streamEarlyRange(upstream, range) {
  const rawSize = upstream.headers.get("Content-Length");
  const size = Number(rawSize);
  if (!upstream.body || rawSize === null || upstream.headers.has("Content-Encoding") ||
      !Number.isSafeInteger(size) || !range[1] || !range[2]) return null;
  const start = Number(range[1]);
  const end = Math.min(size - 1, Number(range[2]));
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start > end || end >= 8 * 1024 * 1024 || end >= size - 1) return null;
  const reader = upstream.body.getReader();
  let offset = 0;
  const body = new ReadableStream({
    async pull(controller) {
      try {
        for (;;) {
          const {value, done} = await reader.read();
          if (done) throw new Error("Disc file ended before the requested bytes arrived.");
          const at = offset;
          offset += value.byteLength;
          if (offset <= start) continue;
          controller.enqueue(value.subarray(Math.max(0, start - at), Math.min(value.byteLength, end + 1 - at)));
          if (offset > end) {
            controller.close();
            reader.cancel().catch(() => {});
          }
          return;
        }
      } catch (error) {
        controller.error(error);
        reader.cancel(error).catch(() => {});
      }
    },
    cancel(reason) { return reader.cancel(reason); }
  });
  return new Response(body, {
    status: 206,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") || "application/octet-stream",
      "Content-Length": String(end - start + 1),
      "Content-Range": "bytes " + start + "-" + end + "/" + size,
      "Accept-Ranges": "bytes"
    }
  });
}

async function sliceFile(request, url) {
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  const cached = await caches.open(rangeCache).then(cache => cache.match(url.href)).catch(() => undefined);
  let blob;
  if (cached) {
    blob = await cached.blob();
  } else {
    const upstream = await fetch(request);
    if (!range || upstream.status !== 200 || (!range[1] && !range[2])) return upstream;
    const early = streamEarlyRange(upstream, range);
    if (early) return early;
    blob = await wholeFile(url, upstream);
  }
  if (!range || (!range[1] && !range[2])) return new Response(blob);
  const size = blob.size;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  if (!Number.isSafeInteger(start) || start > end || start >= size) {
    return new Response(null, {status: 416, headers: {"Content-Range": "bytes */" + size}});
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": blob.type || "application/octet-stream",
      "Content-Length": String(end - start + 1),
      "Content-Range": "bytes " + start + "-" + end + "/" + size,
      "Accept-Ranges": "bytes"
    }
  });
}


const PART_BYTES = 4 * 1024 * 1024;
const partCache = new Map();
let partIndex;

function loadPartIndex() {
  if (!partIndex) {
    partIndex = fetch(new URL("rayman-parts.json", game), {cache: "no-cache"})
      .then(response => {
        if (response.status === 404) return {files: {}};
        if (!response.ok) throw new Error("Cannot read Rayman parts index: HTTP " + response.status);
        return response.json();
      })
      .then(index => {
        if (!index.files || Object.values(index.files).some(file =>
          !Number.isSafeInteger(file.size) || file.size <= 0 || !/^[a-f0-9]{64}$/.test(file.sha256))) {
          throw new Error("Invalid Rayman parts index");
        }
        return index.files;
      })
      .catch(error => { partIndex = null; throw error; });
  }
  return partIndex;
}

function readPart(file, number) {
  const key = file.sha256 + "." + number + ".bin";
  let job = partCache.get(key);
  if (job) {
    partCache.delete(key);
  } else {
    job = fetch(new URL("rayman-parts/" + key, game)).then(async response => {
      if (response.status !== 200) throw new Error("Missing Rayman part " + key + " (HTTP " + response.status + ")");
      const bytes = new Uint8Array(await response.arrayBuffer());
      const expected = Math.min(PART_BYTES, file.size - number * PART_BYTES);
      if (bytes.byteLength !== expected) throw new Error("Rayman part has the wrong size: " + key);
      return bytes;
    });
    job.catch(() => { if (partCache.get(key) === job) partCache.delete(key); });
  }
  partCache.set(key, job);
  if (partCache.size > 12) partCache.delete(partCache.keys().next().value);
  return job;
}

function fromParts(request, path, file) {
  const size = file.size;
  const requested = request.headers.get("Range");
  const range = requested && /^bytes=(\d*)-(\d*)$/.exec(requested);
  let start = 0, end = size - 1;
  const headers = new Headers({
    "Content-Type": path.endsWith(".wasm") ? "application/wasm" : "application/octet-stream",
    "Accept-Ranges": "bytes"
  });
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
  }
  if ((requested && (!range || !(range[1] || range[2]))) ||
      !Number.isSafeInteger(start) || start > end || start >= size) {
    headers.set("Content-Range", "bytes */" + size);
    return new Response(null, {status: 416, headers});
  }
  headers.set("Content-Length", String(end - start + 1));
  if (range) headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  let at = start;
  const body = request.method === "HEAD" ? null : new ReadableStream({
    async pull(controller) {
      try {
        const number = Math.floor(at / PART_BYTES);
        const base = number * PART_BYTES;
        const bytes = await readPart(file, number);
        const stop = Math.min(end + 1, base + bytes.length);
        controller.enqueue(bytes.subarray(at - base, stop - base));
        at = stop;
        if (at > end) controller.close();
      } catch (error) {
        controller.error(error);
      }
    }
  });
  return new Response(body, {status: range ? 206 : 200, headers});
}

self.addEventListener("fetch", event => {
  const original = event.request;
  if (!["GET", "HEAD"].includes(original.method)) return;
  if (original.cache === "only-if-cached" && original.mode !== "same-origin") return;
  const url = new URL(original.url);
  if (url.origin !== game.origin) return;
  const mapped = asset(url);
  const navigation = original.mode === "navigate";
  if (!mapped && !url.pathname.startsWith(game.pathname)) return;
  const request = mapped && mapped.href !== url.href
    ? new Request(mapped, { method: original.method, headers: original.headers, credentials: "same-origin" })
    : original;
  event.respondWith((async () => {
    let response;
    const local = (mapped || url).pathname.slice(game.pathname.length);
    const files = mapped || local === "wii-recomp.wasm" ? await loadPartIndex() : null;
    const split = files && Object.hasOwn(files, local) ? files[local] : null;
    if (split) {
      response = fromParts(request, local, split);
    } else if (mapped && request.method === "GET" && request.headers.has("Range")) {
      response = await sliceFile(request, mapped);
    } else {
      // the page itself is always fetched fresh, so changes to it show up straight away
      response = await fetch(navigation ? new Request(url.href, { cache: "no-cache", credentials: "same-origin" }) : request);
    }
    if (response.type === "opaque" || response.type === "opaqueredirect") return response;
    const headers = isolated(new Headers(response.headers));
    // Emscripten probes sizes with HEAD bytes=0-. A plain file server may
    // ignore Range, but its Content-Length is enough to answer without a GET.
    if (!split && mapped && request.method === "HEAD" && response.status === 200) {
      const rawSize = headers.get("Content-Length");
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
      const size = Number(rawSize);
      if (rawSize !== null && Number.isSafeInteger(size) && range && (range[1] || range[2]) && !headers.has("Content-Encoding")) {
        const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
        headers.set("Accept-Ranges", "bytes");
        if (!Number.isSafeInteger(start) || start > end || start >= size) {
          headers.set("Content-Range", "bytes */" + size);
          headers.delete("Content-Length");
          return new Response(null, {status: 416, headers});
        }
        headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
        headers.set("Content-Length", String(end - start + 1));
        return new Response(null, {status: 206, headers});
      }
    }
    return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
  })().catch(error => {
    if (!navigation) return Response.error();
    return new Response("Rayman Origins could not reach the static server. Make sure it is still running, then reload.", {
      status: 503, headers: isolated(new Headers({"Content-Type": "text/plain; charset=utf-8"}))
    });
  }));
});