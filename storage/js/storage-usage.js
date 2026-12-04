// "storage" card on the settings page: how much space the site uses in this
// browser, what is taking it up, and a button to clear each thing.
(function () {
   const list = document.getElementById("storageList");
   const totalText = document.getElementById("storageTotal");
   const bar = document.getElementById("storageBar");
   const refreshButton = document.getElementById("storageRefresh");
   if (!list || !totalText) return;

   // friendly names for the caches / databases we know about
   const LABELS = [
      [/scramjet/i, "proxy data"],
      [/uew|rocket/i, "Rocket League"],
      [/rayman/i, "Rayman Legends"],
      [/_C2SaveStates/i, "Construct game saves"],
      [/UnityCache|unity/i, "Unity game cache"],
      [/EM_FS_|\/idbfs|emscripten/i, "game save files"],
      [/localforage/i, "game saves"],
      [/offline/i, "offline copy of the site"],
      [/cricket/i, "Cricket"],
      [/ttyd/i, "Paper Mario: TTYD"],
      [/sunshine|sms/i, "Super Mario Sunshine"],
      [/mkwii/i, "Mario Kart Wii"],
      [/dino/i, "Chrome Dino"],
   ];

   const style = document.createElement("style");
   style.textContent = `
      .storage-bar { height: 8px; margin: 4px 0 18px; border-radius: 999px; background: rgba(255,255,255,0.07); overflow: hidden; }
      .storage-bar span { display: block; height: 100%; width: 0; background: rgba(255,255,255,0.7); border-radius: inherit; transition: width 300ms ease; }
      .storage-list { display: flex; flex-direction: column; gap: 6px; max-height: 320px; overflow-y: auto; overflow-x: hidden; }
      .storage-row { display: flex; align-items: center; gap: 10px; padding: 9px 10px 9px 12px; border-radius: 10px; background: rgba(255,255,255,0.03); }
      .storage-row .name { flex: 1; min-width: 0; }
      .storage-row .name b, .storage-row .name small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .storage-row .name b { font-weight: 600; color: #fff; font-size: 0.92rem; line-height: 1.3; }
      .storage-row .name small { color: rgba(255,255,255,0.45); font-size: 0.78rem; line-height: 1.3; }
      .storage-row .size { color: rgba(255,255,255,0.75); }
      .storage-row button { flex-shrink: 0; min-height: 30px; padding: 0 12px; font-size: 0.8rem; }
      .storage-empty { color: rgba(255,255,255,0.5); font-size: 0.9rem; }
   `;
   document.head.appendChild(style);

   function label(name) {
      for (const [pattern, text] of LABELS) {
         if (pattern.test(name)) return text;
      }
      // caches named after a game page, e.g. ".../pages/games/chrome-dino/-v2"
      const game = name.match(/\/games\/([^/]+)/i);
      const base = game ? game[1] : name.replace(/^https?:\/\/[^/]+/i, "").replace(/[-_]v?\d+$/i, "");
      const words = base.replace(/\.[a-z0-9]+$/i, "").replace(/[-_.]+/g, " ").trim();
      return words ? words.replace(/\w/g, function (c) { return c.toUpperCase(); }) : name;
   }

   function formatSize(bytes) {
      if (bytes == null) return "measuring...";
      if (bytes < 1024) return bytes + " B";
      const units = ["KB", "MB", "GB"];
      let value = bytes / 1024;
      let unit = 0;
      while (value >= 1024 && unit < units.length - 1) {
         value /= 1024;
         unit++;
      }
      return value.toFixed(value < 10 ? 1 : 0) + " " + units[unit];
   }

   // rough size of something stored in indexeddb
   function sizeOf(value, depth) {
      if (value == null) return 0;
      if (typeof value === "string") return value.length * 2;
      if (typeof value === "number" || typeof value === "boolean") return 8;
      if (value instanceof Blob) return value.size;
      if (value instanceof ArrayBuffer) return value.byteLength;
      if (ArrayBuffer.isView(value)) return value.byteLength;
      if ((depth || 0) > 4 || typeof value !== "object") return 0;
      let total = 0;
      for (const key in value) {
         total += key.length * 2 + sizeOf(value[key], (depth || 0) + 1);
      }
      return total;
   }

   function measureDatabase(name) {
      return new Promise(function (resolve) {
         let request;
         try {
            request = indexedDB.open(name);
         } catch (error) {
            resolve(null);
            return;
         }
         request.onupgradeneeded = function () {
            // it didn't exist after all - don't leave an empty one behind
            request.transaction.abort();
         };
         request.onerror = function () { resolve(null); };
         request.onsuccess = function () {
            const db = request.result;
            const stores = Array.from(db.objectStoreNames);
            if (!stores.length) {
               db.close();
               resolve(0);
               return;
            }
            let total = 0;
            const tx = db.transaction(stores, "readonly");
            stores.forEach(function (storeName) {
               tx.objectStore(storeName).openCursor().onsuccess = function (event) {
                  const cursor = event.target.result;
                  if (!cursor) return;
                  total += sizeOf(cursor.value);
                  cursor.continue();
               };
            });
            tx.oncomplete = function () { db.close(); resolve(total); };
            tx.onerror = tx.onabort = function () { db.close(); resolve(total || null); };
         };
      });
   }

   async function measureCache(name) {
      const cache = await caches.open(name);
      const requests = await cache.keys();
      let total = 0;
      for (const request of requests) {
         const response = await cache.match(request);
         if (!response) continue;
         const length = Number(response.headers.get("content-length"));
         total += length > 0 ? length : (await response.blob()).size;
      }
      return { size: total, count: requests.length };
   }

   async function measureFolder(handle) {
      let total = 0;
      for await (const entry of handle.values()) {
         if (entry.kind === "file") {
            total += (await entry.getFile()).size;
         } else {
            total += await measureFolder(entry);
         }
      }
      return total;
   }

   function localStorageSize() {
      let total = 0;
      for (let i = 0; i < localStorage.length; i++) {
         const key = localStorage.key(i);
         total += (key.length + (localStorage.getItem(key) || "").length) * 2;
      }
      return total;
   }

   function addRow(item) {
      const row = document.createElement("div");
      row.className = "storage-row";

      const name = document.createElement("div");
      name.className = "name";
      const title = document.createElement("b");
      title.textContent = item.title;
      const detail = document.createElement("small");
      const size = document.createElement("span");
      size.className = "size";
      size.textContent = formatSize(item.size);
      detail.append(size, " · " + item.detail);
      name.append(title, detail);
      name.title = item.raw || item.title;

      row.append(name);

      if (item.clear) {
         const button = document.createElement("button");
         button.type = "button";
         button.textContent = "clear";
         button.addEventListener("click", async function () {
            const warning = item.warning ? "\n\n" + item.warning : "";
            if (!confirm("clear " + item.title + "?" + warning)) return;
            button.disabled = true;
            button.textContent = "clearing...";
            try {
               await item.clear();
            } catch (error) {
               console.warn("couldn't clear", item.title, error);
            }
            refresh();
         });
         row.appendChild(button);
      }

      list.appendChild(row);
      return size;
   }

   let running = 0;

   async function refresh() {
      const run = ++running;
      list.innerHTML = "";
      totalText.textContent = "working it out...";

      if (navigator.storage && navigator.storage.estimate) {
         const estimate = await navigator.storage.estimate();
         if (run !== running) return;
         const percent = estimate.quota ? (estimate.usage / estimate.quota) * 100 : 0;
         totalText.textContent = formatSize(estimate.usage) + " used of " + formatSize(estimate.quota) + " this browser allows";
         if (bar) bar.style.width = Math.max(percent, estimate.usage ? 1 : 0) + "%";
      } else {
         totalText.textContent = "this browser can't show storage use";
      }

      const jobs = [];

      // cache storage
      if (window.caches) {
         const names = await caches.keys();
         names.forEach(function (cacheName) {
            const item = {
               title: label(cacheName),
               detail: "cache",
               raw: cacheName,
               size: null,
               clear: function () { return caches.delete(cacheName); },
            };
            const sizeEl = addRow(item);
            jobs.push(measureCache(cacheName).then(function (result) {
               sizeEl.textContent = formatSize(result.size);
               sizeEl.dataset.bytes = result.size;
            }).catch(function () { sizeEl.textContent = "?"; }));
         });
      }

      // indexeddb
      if (indexedDB.databases) {
         const dbs = await indexedDB.databases();
         dbs.forEach(function (db) {
            if (!db.name) return;
            const isProxy = /scramjet/i.test(db.name);
            const item = {
               title: label(db.name),
               detail: "saved data",
               raw: db.name,
               size: null,
               warning: isProxy ? "the proxy will set itself up again next time you use it" : "any saves in it will be gone",
               clear: function () {
                  return new Promise(function (resolve) {
                     const request = indexedDB.deleteDatabase(db.name);
                     request.onsuccess = request.onerror = request.onblocked = function () { resolve(); };
                  });
               },
            };
            const sizeEl = addRow(item);
            jobs.push(measureDatabase(db.name).then(function (bytes) {
               sizeEl.textContent = bytes == null ? "?" : formatSize(bytes);
               sizeEl.dataset.bytes = bytes || 0;
            }));
         });
      }

      // private game files (opfs)
      if (navigator.storage && navigator.storage.getDirectory) {
         try {
            const root = await navigator.storage.getDirectory();
            for await (const entry of root.values()) {
               const item = {
                  title: label(entry.name),
                  detail: "game files",
                  raw: entry.name,
                  size: null,
                  warning: "any saves in it will be gone",
                  clear: function () { return root.removeEntry(entry.name, { recursive: true }); },
               };
               const sizeEl = addRow(item);
               const measuring = entry.kind === "file"
                  ? entry.getFile().then(function (file) { return file.size; })
                  : measureFolder(entry);
               jobs.push(measuring.then(function (bytes) {
                  sizeEl.textContent = formatSize(bytes);
                  sizeEl.dataset.bytes = bytes;
               }).catch(function () { sizeEl.textContent = "?"; }));
            }
         } catch (error) {
            // no opfs here
         }
      }

      // settings (cleared with "clear all data" above, so no button here)
      addRow({
         title: "settings and small saves",
         detail: localStorage.length + " settings",
         size: localStorageSize(),
      }).dataset.bytes = localStorageSize();

      await Promise.all(jobs);
      if (run !== running) return;

      // biggest first
      Array.from(list.children)
         .sort(function (a, b) {
            return Number(b.querySelector(".size").dataset.bytes || 0) - Number(a.querySelector(".size").dataset.bytes || 0);
         })
         .forEach(function (row) { list.appendChild(row); });
   }

   if (refreshButton) refreshButton.addEventListener("click", refresh);
   refresh();
})();
