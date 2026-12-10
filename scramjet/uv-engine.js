// nexus: lets the phosphur browser run on ultraviolet instead of scramjet.
// phosphur only needs a few things from its proxy: open a tab in an iframe, go to an
// address, reload, and turn a proxied address back into the real one. this gives it
// those using ultraviolet (same wisp server, epoxy transport - still fully static).
// used when "ultraviolet" is picked in settings; thread games (coi=1) always stay on scramjet.
(function () {
   const BASE = "/ultraviolet/";

   function wanted() {
      try {
         return localStorage.getItem("nexusProxy") === "ultraviolet" && !/[?&]coi=1/.test(location.search);
      } catch (error) {
         return false;
      }
   }

   function loadScript(src) {
      return new Promise(function (resolve, reject) {
         const script = document.createElement("script");
         script.src = src;
         script.onload = resolve;
         script.onerror = function () { reject(new Error("couldn't load " + src)); };
         document.head.appendChild(script);
      });
   }

   function timeout(promise, ms, message) {
      return Promise.race([
         promise,
         new Promise(function (resolve, reject) { setTimeout(function () { reject(new Error(message)); }, ms); }),
      ]);
   }

   async function start(wispUrl) {
      if (!window.SharedWorker || !("serviceWorker" in navigator)) throw new Error("this browser can't run ultraviolet");

      if (!window.BareMux) await loadScript(BASE + "baremux/index.js");
      if (!window.Ultraviolet) await loadScript(BASE + "uv/uv.bundle.js");
      if (!self.__uv$config) await loadScript(BASE + "uv/uv.config.js");
      const config = self.__uv$config;

      // set up first so this page can answer the worker's port requests from the start
      const connection = new BareMux.BareMuxConnection(BASE + "baremux/worker.js?v=2");

      await navigator.serviceWorker.register(BASE + "sw.js?v=2", { scope: BASE, updateViaCache: "none" });
      // wait for the ultraviolet worker specifically (the page itself is under scramjet's)
      await timeout(new Promise(function (resolve) {
         (function check() {
            navigator.serviceWorker.getRegistration(BASE).then(function (reg) {
               if (reg && reg.active) resolve();
               else setTimeout(check, 100);
            });
         })();
      }), 10000, "ultraviolet's service worker didn't start");

      async function useWisp(url) {
         await timeout(connection.setTransport(BASE + (localStorage.getItem("nexusTransport") === "libcurl" ? "libcurl" : "epoxy") + "/index.mjs" + (localStorage.getItem("nexusTransport") === "libcurl" ? "?v=2" : ""), [{ wisp: url }]), 8000, "ultraviolet took too long to connect");
      }
      await useWisp(wispUrl);

      const prefix = config.prefix;

      function proxied(url) {
         return prefix + config.encodeUrl(url);
      }

      function real(href) {
         try {
            const url = new URL(href, location.href);
            if (url.origin !== location.origin || !url.pathname.startsWith(prefix)) return null;
            return config.decodeUrl(url.pathname.slice(prefix.length)) + url.search.replace(/^\?$/, "") + url.hash;
         } catch (error) {
            return null;
         }
      }

      console.log("phosphur: running on ultraviolet");

      return {
         engine: "ultraviolet",
         wispUrl: wispUrl,
         createTab: function (iframe) {
            return {
               iframe: iframe,
               frame: iframe,
               prefix: prefix,
               go: function (url) { iframe.src = proxied(url); },
               reload: function () {
                  try { iframe.contentWindow.location.reload(); } catch (error) { iframe.src = iframe.src; }
               },
               back: function () { try { iframe.contentWindow.history.back(); } catch (error) {} },
               forward: function () { try { iframe.contentWindow.history.forward(); } catch (error) {} },
            };
         },
         releaseTab: function () {},
         setWispUrl: async function (url) {
            await useWisp(url);
            this.wispUrl = url;
         },
         realUrl: function (frame, href) { return real(href); },
         proxiedUrl: function (frame, url) { return proxied(url); },
      };
   }

   window.nexusUvEngine = { wanted: wanted, start: start };
})();
