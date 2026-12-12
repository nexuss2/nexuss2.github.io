(function () {
   if (window.nexusWallpaper) {
      return;
   }

   const FLAG = "nexusWallpaper";
   const DB = "nexus-wallpaper";
   const STORE = "images";
   const KEY = "wallpaper";
   const MAX = 1920;

   const style = document.createElement("style");
   style.textContent = `
      html.nx-wallpaper.nx-wallpaper.nx-wallpaper {
         background:
            linear-gradient(rgba(0, 0, 0, 0.45), rgba(0, 0, 0, 0.45)),
            var(--nx-wallpaper) center / cover no-repeat fixed !important;
         background-color: #000 !important;
      }

      html.nx-wallpaper body {
         background: transparent !important;
         background-image: none !important;
      }
   `;
   document.head.appendChild(style);

   function flagged() {
      try {
         return !!localStorage.getItem(FLAG);
      } catch (error) {
         return false;
      }
   }

   function setFlag(on) {
      try {
         if (on) {
            localStorage.setItem(FLAG, String(Date.now()));
         } else {
            localStorage.removeItem(FLAG);
         }
      } catch (error) {
         // storage blocked
      }
   }

   function open() {
      return new Promise(function (resolve, reject) {
         const request = indexedDB.open(DB, 1);
         request.onupgradeneeded = function () {
            request.result.createObjectStore(STORE);
         };
         request.onsuccess = function () {
            resolve(request.result);
         };
         request.onerror = function () {
            reject(request.error);
         };
      });
   }

   function run(mode, action) {
      return open().then(function (db) {
         return new Promise(function (resolve, reject) {
            const store = db.transaction(STORE, mode).objectStore(STORE);
            const request = action(store);
            request.onsuccess = function () {
               resolve(request.result);
            };
            request.onerror = function () {
               reject(request.error);
            };
         });
      });
   }

   let currentUrl = null;

   function refreshParticles() {
      if (window.nexusParticlesRefresh) {
         try {
            window.nexusParticlesRefresh();
         } catch (error) {
            // theme not ready yet
         }
      }
   }

   function show(blob) {
      const root = document.documentElement;
      setTimeout(refreshParticles, 0);

      if (currentUrl) {
         URL.revokeObjectURL(currentUrl);
         currentUrl = null;
      }

      if (!blob) {
         root.classList.remove("nx-wallpaper");
         root.style.removeProperty("--nx-wallpaper");
         return;
      }

      currentUrl = URL.createObjectURL(blob);
      root.style.setProperty("--nx-wallpaper", 'url("' + currentUrl + '")');
      root.classList.add("nx-wallpaper");
   }

   function load() {
      if (!flagged() || document.documentElement.hasAttribute("data-nexus-no-theme")) {
         show(null);
         return Promise.resolve(null);
      }

      return run("readonly", function (store) {
         return store.get(KEY);
      }).then(function (blob) {
         show(blob || null);
         return blob || null;
      }).catch(function () {
         show(null);
         return null;
      });
   }

   // shrink big pictures so they load fast and fit in storage
   function shrink(file) {
      return new Promise(function (resolve, reject) {
         const img = new Image();
         const url = URL.createObjectURL(file);

         img.onload = function () {
            URL.revokeObjectURL(url);
            const scale = Math.min(1, MAX / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(function (blob) {
               if (blob) {
                  resolve(blob);
               } else {
                  reject(new Error("couldn't read that picture"));
               }
            }, "image/jpeg", 0.85);
         };

         img.onerror = function () {
            URL.revokeObjectURL(url);
            reject(new Error("that file isn't a picture"));
         };

         img.src = url;
      });
   }

   function save(file) {
      return shrink(file).then(function (blob) {
         return run("readwrite", function (store) {
            return store.put(blob, KEY);
         }).then(function () {
            setFlag(true);
            show(blob);
            return blob;
         });
      });
   }

   function remove() {
      setFlag(false);
      show(null);
      return run("readwrite", function (store) {
         return store.delete(KEY);
      }).catch(function () {
         // nothing to delete
      });
   }

   window.nexusWallpaper = {
      save: save,
      remove: remove,
      has: flagged,
      reload: load
   };

   load();

   // changed on another nexus page (like settings inside the frame)
   window.addEventListener("storage", function (event) {
      if (event.key === FLAG) {
         load();
      }
   });
}());
