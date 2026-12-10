// settings > data saving: back up everything nexus keeps in this browser to one file, and load it
// back (on another computer, or after clearing data). that's your settings (localStorage) and
// game saves (indexedDB - where unity, emscripten and most other web games keep them).
// big download caches (unity's cache, preload caches) are left out - games just redownload them.
// games on another site (the R2 games) keep their saves there, so those can't be included.
(function () {
   const VERSION = 2;
   const SKIP_DB = /cache|preload/i;

   // ---------- turning saved values into plain JSON and back ----------

   function toBase64(bytes) {
      let text = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
         text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return btoa(text);
   }

   function fromBase64(text) {
      const raw = atob(text);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return bytes;
   }

   async function pack(value) {
      if (value === null || typeof value !== "object") return value;
      if (value instanceof Date) return { $nx: "date", d: value.getTime() };
      if (value instanceof ArrayBuffer) return { $nx: "buffer", d: toBase64(new Uint8Array(value)) };
      if (ArrayBuffer.isView(value)) {
         return { $nx: "view", c: value.constructor.name, d: toBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
      }
      if (value instanceof Blob) {
         return { $nx: "blob", t: value.type, d: toBase64(new Uint8Array(await value.arrayBuffer())) };
      }
      if (Array.isArray(value)) return Promise.all(value.map(pack));
      if (value instanceof Map) return { $nx: "map", d: await pack(Array.from(value.entries())) };
      if (value instanceof Set) return { $nx: "set", d: await pack(Array.from(value)) };
      const out = {};
      for (const key of Object.keys(value)) out[key] = await pack(value[key]);
      return out;
   }

   function unpack(value) {
      if (value === null || typeof value !== "object") return value;
      if (Array.isArray(value)) return value.map(unpack);
      switch (value.$nx) {
         case "date": return new Date(value.d);
         case "buffer": return fromBase64(value.d).buffer;
         case "view": {
            const bytes = fromBase64(value.d);
            const View = window[value.c];
            if (value.c === "DataView") return new DataView(bytes.buffer);
            return typeof View === "function" ? new View(bytes.buffer, 0, bytes.byteLength / (View.BYTES_PER_ELEMENT || 1)) : bytes;
         }
         case "blob": return new Blob([fromBase64(value.d)], { type: value.t });
         case "map": return new Map(unpack(value.d));
         case "set": return new Set(unpack(value.d));
      }
      const out = {};
      Object.keys(value).forEach(function (key) { out[key] = unpack(value[key]); });
      return out;
   }

   // ---------- indexedDB ----------

   function request(req) {
      return new Promise(function (resolve, reject) {
         req.onsuccess = function () { resolve(req.result); };
         req.onerror = function () { reject(req.error); };
      });
   }

   function openDb(name, version, upgrade) {
      return new Promise(function (resolve, reject) {
         const req = version ? indexedDB.open(name, version) : indexedDB.open(name);
         if (upgrade) req.onupgradeneeded = function () { upgrade(req.result); };
         req.onsuccess = function () { resolve(req.result); };
         req.onerror = function () { reject(req.error); };
         req.onblocked = function () {}; // waits until other tabs let go
      });
   }

   async function dumpDb(info) {
      const db = await openDb(info.name);
      const stores = [];
      try {
         for (const storeName of Array.from(db.objectStoreNames)) {
            const store = db.transaction(storeName, "readonly").objectStore(storeName);
            const schema = {
               name: storeName,
               keyPath: store.keyPath,
               autoIncrement: store.autoIncrement,
               indexes: Array.from(store.indexNames).map(function (indexName) {
                  const index = store.index(indexName);
                  return { name: indexName, keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry };
               }),
            };
            const keys = await request(store.getAllKeys());
            const values = await request(db.transaction(storeName, "readonly").objectStore(storeName).getAll());
            const records = [];
            for (let i = 0; i < keys.length; i++) {
               records.push({ k: await pack(keys[i]), v: await pack(values[i]) });
            }
            schema.records = records;
            stores.push(schema);
         }
      } finally {
         db.close();
      }
      return { name: info.name, version: db.version, stores: stores };
   }

   async function restoreDb(saved) {
      await new Promise(function (resolve) {
         const req = indexedDB.deleteDatabase(saved.name);
         req.onsuccess = req.onerror = function () { resolve(); };
         req.onblocked = function () {};
      });
      const db = await openDb(saved.name, saved.version || 1, function (db) {
         saved.stores.forEach(function (schema) {
            const options = { autoIncrement: !!schema.autoIncrement };
            if (schema.keyPath !== null && schema.keyPath !== undefined) options.keyPath = schema.keyPath;
            const store = db.createObjectStore(schema.name, options);
            (schema.indexes || []).forEach(function (index) {
               store.createIndex(index.name, index.keyPath, { unique: !!index.unique, multiEntry: !!index.multiEntry });
            });
         });
      });
      try {
         for (const schema of saved.stores) {
            if (!schema.records.length) continue;
            const tx = db.transaction(schema.name, "readwrite");
            const store = tx.objectStore(schema.name);
            const inline = schema.keyPath !== null && schema.keyPath !== undefined;
            schema.records.forEach(function (record) {
               if (inline) store.put(unpack(record.v));
               else store.put(unpack(record.v), unpack(record.k));
            });
            await new Promise(function (resolve, reject) {
               tx.oncomplete = resolve;
               tx.onerror = function () { reject(tx.error); };
            });
         }
      } finally {
         db.close();
      }
   }

   // ---------- the whole backup ----------

   async function create() {
      const storage = {};
      for (let i = 0; i < localStorage.length; i++) {
         const key = localStorage.key(i);
         storage[key] = localStorage.getItem(key);
      }
      const databases = [];
      const skipped = [];
      if (indexedDB.databases) {
         for (const info of await indexedDB.databases()) {
            if (!info.name) continue;
            if (SKIP_DB.test(info.name)) { skipped.push(info.name); continue; }
            try { databases.push(await dumpDb(info)); } catch (error) { skipped.push(info.name); }
         }
      }
      return { nexusBackup: VERSION, made: new Date().toISOString(), localStorage: storage, indexedDB: databases, skipped: skipped };
   }

   async function restore(data) {
      // older backups were just the localStorage keys
      const storage = data && data.nexusBackup ? data.localStorage || {} : data;
      if (!storage || typeof storage !== "object") throw new Error("not a backup");
      Object.keys(storage).forEach(function (key) {
         if (typeof storage[key] === "string") localStorage.setItem(key, storage[key]);
      });
      const databases = (data && data.nexusBackup && data.indexedDB) || [];
      for (const saved of databases) await restoreDb(saved);
      return { settings: Object.keys(storage).length, saves: databases.length };
   }

   function fileName() {
      const now = new Date();
      const pad = function (n) { return String(n).padStart(2, "0"); };
      return "backup " + now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + ".json";
   }

   window.nexusBackup = { create: create, restore: restore, fileName: fileName };
})();
