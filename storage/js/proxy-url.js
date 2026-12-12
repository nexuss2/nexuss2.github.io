// nexus: the address to open a site through the proxy picked in settings
// (scramjet/phosphur or ultraviolet). read fresh every time, so changing it in
// settings applies everywhere straight away - no refresh needed.
(function () {
   function proxyName() {
      return localStorage.getItem("nexusProxy") === "ultraviolet" ? "ultraviolet" : "scramjet";
   }

   // ultraviolet's service worker asks the open tabs for a line to its background worker
   // (bare-mux). the loader page that set it up is gone once the site opens, so without
   // this nobody answers and the console fills with "failed to get a MessagePort" forever.
   // this page answers instead, and sets the wisp connection again if the worker restarted.
   let uvLink = null;
   function keepUltravioletConnected() {
      if (uvLink || !window.SharedWorker || !("serviceWorker" in navigator)) return;
      uvLink = new Promise(function (resolve, reject) {
         if (window.BareMux) return resolve();
         const script = document.createElement("script");
         script.src = "/ultraviolet/baremux/index.js";
         script.onload = resolve;
         script.onerror = reject;
         document.head.appendChild(script);
      }).then(function () {
         const connection = new BareMux.BareMuxConnection("/ultraviolet/baremux/worker.js?v=2");
         return connection.getTransport().catch(function () { return null; }).then(function (name) {
            if (name) return;
            const wisp = window.nexusWisp ? window.nexusWisp.current() : "wss://truffled.lol/wisp/";
            return connection.setTransport(localStorage.getItem("nexusTransport") === "libcurl" ? "/ultraviolet/libcurl/index.mjs?v=2" : "/ultraviolet/epoxy/index.mjs", [{ wisp: wisp }]);
         });
      }).catch(function () {
         uvLink = null;
      });
   }

   // options: embed (no browser bar), coi (thread games - scramjet only, ultraviolet can't isolate them)
   window.nexusProxyUrl = function (url, options) {
      options = options || {};
      // ultraviolet runs inside phosphur too (scramjet/uv-engine.js picks it up from settings)
      const query = [];
      if (options.embed) query.push("embed=1");
      if (options.coi) query.push("coi=1");
      // always a fresh copy of the proxy page, so nobody gets stuck on an old version
      query.push("_=" + Date.now());
      return "/scramjet/index.html" + (query.length ? "?" + query.join("&") : "") + "#" + (options.raw ? url : encodeURIComponent(url));
   };

   window.nexusProxyName = proxyName;
   window.nexusKeepUltravioletConnected = keepUltravioletConnected;

   if (window.top === window && proxyName() === "ultraviolet") keepUltravioletConnected();
})();
