// nexus music: fetch iTunes (charts, search, covers, audio) and live radio through the Wisp proxy
// uses the libcurl transport phosphur already ships (/scramjet/vendor/transports/libcurl.js),
// so a school filter only sees the wisp server - never itunes.apple.com / mzstatic.com.
//
// MODE (the switch for this test):
//   "always"   - everything goes through the proxy
//   "fallback" - try itunes directly first, use the proxy only if that fails
//   "off"      - never use the proxy (same as before this test)
//
// lives in the main nexus page and is shared with the music page (like music-player.js),
// so the wasm only loads once and audio keeps playing when the music page closes.
(function () {
   const MODE = "always";

   const LIBCURL_SRC = "/scramjet/vendor/transports/libcurl.js";
   const DEFAULT_WISP = "wss://truffled.lol/wisp/";

   // inside nexus: use the main page's copy
   try {
      if (window.top !== window && window.top.nexusMusicProxy) {
         window.nexusMusicProxy = window.top.nexusMusicProxy;
         return;
      }
   } catch (error) {
      // top isn't nexus
   }

   if (window.nexusMusicProxy) {
      return;
   }

   let clientPromise = null;
   const mediaCache = new Map();

   // the same wisp server picked in phosphur's settings (wisp-servers.js keeps it working)
   function wispUrl() {
      if (window.nexusWisp) {
         return window.nexusWisp.current();
      }

      try {
         const settings = JSON.parse(localStorage.getItem("phosphur:settings") || "null");
         if (settings && typeof settings.wispUrl === "string" && settings.wispUrl) {
            return settings.wispUrl;
         }
      } catch (error) {
         // ignore
      }

      return DEFAULT_WISP;
   }

   function loadLibcurl() {
      return new Promise(function (resolve, reject) {
         if (window.LibcurlTransport) {
            resolve();
            return;
         }

         const script = document.createElement("script");
         script.src = LIBCURL_SRC;
         script.onload = function () {
            resolve();
         };
         script.onerror = function () {
            reject(new Error("couldn't load the proxy"));
         };
         document.head.appendChild(script);
      });
   }

   let clientUrl = null;

   function client() {
      // the server was switched (here or in phosphur) - start a fresh connection
      if (clientPromise && clientUrl !== wispUrl()) {
         clientPromise = null;
      }

      if (!clientPromise) {
         clientUrl = wispUrl();
         clientPromise = (async function () {
            await loadLibcurl();

            const LibcurlClient = window.LibcurlTransport.LibcurlClient;
            const c = new LibcurlClient({ wisp: clientUrl });
            await c.init();
            return c;
         }());

         // let a later call try again if this one failed
         clientPromise.catch(function () {
            clientPromise = null;
         });
      }

      return clientPromise;
   }

   async function attempt(url, headers) {
      const c = await client();
      return c.session.fetch(url, { headers: headers || {} });
   }

   async function viaProxy(url, headers) {
      let res;

      try {
         res = await attempt(url, headers);
      } catch (error) {
         // couldn't reach the wisp server at all - move to the next working one and retry once
         if (!window.nexusWisp) {
            throw error;
         }

         const failed = clientUrl;
         clientPromise = null;

         if (!(await window.nexusWisp.failover(failed))) {
            throw error;
         }

         res = await attempt(url, headers);
      }

      if (!res.ok) {
         throw new Error("proxy request failed (" + res.status + ")");
      }

      return res;
   }

   async function direct(url) {
      const res = await fetch(url);

      if (!res.ok) {
         throw new Error("request failed (" + res.status + ")");
      }

      return res;
   }

   // json (charts, search, radio stations). headers are only sent through the proxy -
   // browsers don't allow some (like User-Agent) on normal requests
   async function getJson(url, headers) {
      if (MODE === "off") {
         return (await direct(url)).json();
      }

      if (MODE === "always") {
         return (await viaProxy(url, headers)).json();
      }

      try {
         return (await direct(url)).json();
      } catch (error) {
         return (await viaProxy(url, headers)).json();
      }
   }

   // plain text / html through the proxy (used by the ko-fi goal on the home page)
   async function getText(url, headers) {
      return (await viaProxy(url, headers)).text();
   }

   // live radio: a stream never finishes, so it can't be downloaded first like a song preview.
   // this hands back the proxied response so the player can feed it in as it arrives.
   function stream(url) {
      return viaProxy(url, { "Icy-MetaData": "0" });
   }

   // covers and audio: in "always" mode they're downloaded through the proxy and handed back
   // as a local blob: url. otherwise the normal url is used (fallback() handles failures).
   // nexus's own files (like /storage/images/404.png) and data:/blob: images never need the proxy
   function isOwnFile(url) {
      return !/^https?:/i.test(url) || url.indexOf(location.origin + "/") === 0;
   }

   function mediaUrl(url) {
      if (!url || MODE !== "always" || isOwnFile(url)) {
         return Promise.resolve(url);
      }

      return proxiedMedia(url);
   }

   function proxiedMedia(url) {
      if (mediaCache.has(url)) {
         return mediaCache.get(url);
      }

      const promise = viaProxy(url).then(function (res) {
         return res.blob();
      }).then(function (blob) {
         return URL.createObjectURL(blob);
      });

      promise.catch(function () {
         mediaCache.delete(url);
      });

      mediaCache.set(url, promise);
      return promise;
   }

   // "fallback" mode: when a cover or song fails to load directly, get it through the proxy
   function fallback(url) {
      if (MODE === "off" || !url || isOwnFile(url)) {
         return Promise.reject(new Error("proxy is off"));
      }

      return proxiedMedia(url);
   }

   window.nexusMusicProxy = {
      mode: MODE,
      getJson: getJson,
      getText: getText,
      mediaUrl: mediaUrl,
      fallback: fallback,
      stream: stream
   };
}());
