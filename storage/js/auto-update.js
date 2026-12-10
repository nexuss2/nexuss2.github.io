// nexus auto-update: when the site has changed since this browser last visited, throw away
// everything old (cookies, caches, service workers, proxy data, cached lists) and reload
// once, so nobody ends up with an old look or a broken proxy. settings are kept.
(function () {
   if (window.top !== window.self) return;

   const KEY = "nexusSiteVersion";

   function stored() {
      try { return localStorage.getItem(KEY); } catch (error) { return null; }
   }

   async function clearAll() {
      // service workers (the proxy, cross-origin isolation helpers)
      if (navigator.serviceWorker) {
         const registrations = await navigator.serviceWorker.getRegistrations().catch(() => []);
         await Promise.all(registrations.map((r) => r.unregister().catch(() => {})));
      }

      // cache storage
      if (window.caches) {
         const names = await caches.keys().catch(() => []);
         await Promise.all(names.map((name) => caches.delete(name).catch(() => {})));
      }

      // indexeddb - only the proxy's own (phosphur, scramjet, ultraviolet, libcurl). everything
      // else is game saves (unity, emscripten and most web games keep them here), so it stays
      if (indexedDB.databases) {
         const PROXY_DB = /phosphur|scramjet|^__op$|ultraviolet|^uv|libcurl|epoxy|bare-?mux/i;
         const databases = (await indexedDB.databases().catch(() => [])).filter((db) => db.name && PROXY_DB.test(db.name));
         await Promise.all(databases.map((db) => new Promise((resolve) => {
            const request = indexedDB.deleteDatabase(db.name);
            request.onsuccess = request.onerror = request.onblocked = resolve;
            setTimeout(resolve, 2000);
         })));
      }

      // cookies for this site
      document.cookie.split(";").forEach((cookie) => {
         const name = cookie.split("=")[0].trim();
         if (!name) return;
         document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
         document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=" + location.hostname;
      });

      try { sessionStorage.clear(); } catch (error) {}

      // cached copies of how the site looks (games list etc.) - not settings
      try {
         Object.keys(localStorage).forEach((key) => {
            if (/cache/i.test(key)) localStorage.removeItem(key);
         });
      } catch (error) {}

      // make the browser fetch fresh copies of this page's files before reloading
      // plus the proxy's own files, which this page doesn't load itself
      const urls = [location.href, "/scramjet/index.html", "/scramjet/uv-engine.js", "/scramjet/embed-loader.js",
         "/storage/js/proxy-url.js", "/storage/js/wisp-servers.js", "/ultraviolet/uv/uv.config.js"];
      document.querySelectorAll("link[rel=stylesheet][href], script[src]").forEach((el) => {
         const url = new URL(el.getAttribute("href") || el.getAttribute("src"), location.href);
         if (url.origin === location.origin) urls.push(url.href);
      });
      await Promise.all(urls.map((url) => fetch(url, { cache: "reload" }).catch(() => {})));
   }

   // every push redeploys the site, which changes index.html's Last-Modified date - that's the version
   fetch("/index.html", { method: "HEAD", cache: "no-store" })
      .then((response) => (response.ok ? response.headers.get("Last-Modified") || response.headers.get("ETag") : null))
      .then(async (text) => {
         const latest = text && text.trim();
         if (!latest || latest === stored()) return true;

         await clearAll();
         // only reload if the new version could be saved, otherwise it would loop forever
         try { localStorage.setItem(KEY, latest); } catch (error) { return true; }
         if (stored() === latest) location.reload();
         return false;
      })
      .catch(() => true)
      .then((upToDate) => {
         // the offline page helper (/offline-sw.js) - installed once the site is up to date
         if (upToDate && navigator.serviceWorker) {
            navigator.serviceWorker.register("/offline-sw.js", { scope: "/" }).catch(() => {});
         }
      });
}());
