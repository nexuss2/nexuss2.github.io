// nexus: "update nexus" button (settings > updates)
// makes the browser pick up new versions of the site without clearing site data:
//  1. re-downloads nexus's code files with cache: "reload", which replaces the saved copies
//  2. clears any Cache Storage the site uses
//  3. removes the background helpers (phosphur, games) so fresh copies install on next load
//  4. clears the cached games / apps lists so newly added games show up
//  5. reloads nexus
// settings, themes, history and other saved data are left alone.
(function () {
   const button = document.getElementById("updateNexus");
   const status = document.getElementById("updateStatus");

   if (!button || !status) {
      return;
   }

   // core files that might not be loaded on the page you're on right now
   const CORE_FILES = [
      "/",
      "/index.html",
      "/pages/g.html",
      "/pages/a.html",
      "/pages/music.html",
      "/pages/settings.html",
      "/pages/contributors.html",
      "/pages/m/index.html",
      "/pages/pframe.html",
      "/pages/iframe.html",
      "/storage/json/games.json",
      "/storage/json/apps.json",
      "/storage/css/override.css",
      "/storage/css/fonts.css",
      "/storage/css/navigation.css",
      "/storage/css/static.css",
      "/storage/css/settings.css",
      "/storage/css/background.css",
      "/storage/css/style.css",
      "/storage/css/anotherstyle.css",
      "/storage/themes/particles/theme.js",
      "/storage/js/cursor.js",
      "/storage/js/performance.js",
      "/storage/js/low-wifi.js",
      "/storage/themes/minecraft/theme.js",
      "/storage/js/play-history.js",
      "/storage/js/continue-playing.js",
      "/storage/js/translate.js",
      "/storage/js/nexus-select.js",
      "/storage/js/nav-autohide.js",
      "/storage/js/kofi-goal.js",
      "/storage/js/wisp-servers.js",
      "/storage/js/frame-mute.js",
      "/storage/js/tile-size.js",
      "/storage/js/search-engine.js",
      "/storage/js/mobile-fullscreen.js",
      "/storage/js/announcement.js",
      "/scramjet/nexus-wisp.js",
      "/storage/js/tile-loading.js",
      "/storage/js/music.js",
      "/storage/js/music-player.js",
      "/storage/js/music-proxy.js",
      "/storage/css/music.css",
      "/storage/js/search-terms.js",
      "/storage/js/resort.js",
      "/storage/js/settings.js",
      "/scramjet/index.html",
      "/scramjet/embed.html",
      "/scramjet/sw.js",
      "/scramjet/manifest.webmanifest",
      "/scramjet/_astro/App.DMjxRgLA.js",
      "/scramjet/_astro/App.YK6T1l-n.css",
      "/scramjet/_astro/Base.DQLyQgUp.css",
      "/scramjet/_astro/client.DW-7eAZb.js",
      "/scramjet/_astro/client.svelte.BNnC221Q.js",
      "/scramjet/vendor/controller/controller.api.js",
      "/scramjet/vendor/controller/controller.sw.js",
      "/scramjet/vendor/controller/controller.inject.js",
      "/scramjet/vendor/scramjet/scramjet.js",
      "/scramjet/vendor/transports/libcurl.js"
   ];

   // only code and pages - not every game thumbnail
   const CODE_FILE = /(\/|\.html?|\.js|\.mjs|\.css|\.json|\.webmanifest)$/i;

   const LIST_CACHES = ["games-cache", "games-cache-time", "apps-cache", "apps-cache-time", "extra-cache", "extra-cache-time"];

   function collectUrls() {
      const urls = new Set();

      function add(value) {
         try {
            const url = new URL(value, location.href);
            url.hash = "";

            // proxied pages aren't site files
            if (url.origin !== location.origin || url.pathname.includes("/~/")) {
               return;
            }

            if (CODE_FILE.test(url.pathname)) {
               urls.add(url.href);
            }
         } catch (error) {
            // not a url
         }
      }

      CORE_FILES.forEach(add);

      // everything the open nexus pages have loaded (this page, the main page, its frame)
      const windows = [window];
      try {
         if (window.top && window.top !== window) {
            windows.push(window.top);
         }
      } catch (error) {
         // top isn't nexus
      }

      windows.forEach(function (win) {
         try {
            win.performance.getEntriesByType("navigation").forEach(function (entry) {
               add(entry.name);
            });
            win.performance.getEntriesByType("resource").forEach(function (entry) {
               add(entry.name);
            });
         } catch (error) {
            // can't read that window
         }
      });

      return Array.from(urls);
   }

   // downloads the latest copy of every file and counts how many are different from the
   // copy the browser already had
   async function refetchAll(urls, onProgress) {
      let done = 0;
      let index = 0;
      let changed = 0;

      async function read(url, cacheMode) {
         try {
            const res = await fetch(url, { cache: cacheMode, credentials: "same-origin" });
            return res.ok ? await res.text() : null;
         } catch (error) {
            return null; // missing or offline
         }
      }

      async function worker() {
         while (index < urls.length) {
            const url = urls[index++];

            const before = await read(url, "force-cache"); // what the browser has now
            const latest = await read(url, "reload");      // the newest version

            if (before !== null && latest !== null && before !== latest) {
               changed++;
            }

            done++;
            onProgress(done, urls.length);
         }
      }

      // a few at a time so it's quick without flooding the server
      await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
      return changed;
   }

   // message at the top of the main nexus page
   function toast(text) {
      try {
         const top = window.top || window;
         if (top.nexusToast) {
            top.nexusToast(text);
         }
      } catch (error) {
         // not inside nexus
      }
   }

   async function clearCacheStorage() {
      if (!("caches" in window)) {
         return;
      }

      try {
         const keys = await caches.keys();
         await Promise.all(keys.map(function (key) {
            return caches.delete(key);
         }));
      } catch (error) {
         // not available
      }
   }

   async function resetServiceWorkers() {
      if (!("serviceWorker" in navigator)) {
         return;
      }

      try {
         const registrations = await navigator.serviceWorker.getRegistrations();
         await Promise.all(registrations.map(function (registration) {
            return registration.unregister();
         }));
      } catch (error) {
         // not available
      }
   }

   function clearListCaches() {
      LIST_CACHES.forEach(function (key) {
         try {
            localStorage.removeItem(key);
         } catch (error) {
            // ignore
         }
      });

      // let phosphur's first-visit reload run again with the fresh worker
      try {
         sessionStorage.removeItem("nexusPhosphurFirstVisitReload");
      } catch (error) {
         // ignore
      }
   }

   button.addEventListener("click", async function () {
      button.disabled = true;
      status.textContent = "checking files...";

      try {
         const urls = collectUrls();

         const changed = await refetchAll(urls, function (done, total) {
            status.textContent = "checking for updates... " + done + "/" + total;
         });

         // nothing new - no need to reload
         if (changed === 0) {
            button.disabled = false;
            status.textContent = "nexus is already up to date";
            toast("nexus is already up to date");
            return;
         }

         status.textContent = "clearing old copies...";
         await clearCacheStorage();
         await resetServiceWorkers();
         clearListCaches();

         status.textContent = "updated - reloading nexus...";

         // the main page says "nexus updated" once it's back
         try {
            sessionStorage.setItem("nexusJustUpdated", String(changed));
         } catch (error) {
            // ignore
         }

         setTimeout(function () {
            try {
               (window.top || window).location.reload();
            } catch (error) {
               location.reload();
            }
         }, 600);
      } catch (error) {
         button.disabled = false;
         status.textContent = "update failed - try again";
      }
   });
}());
