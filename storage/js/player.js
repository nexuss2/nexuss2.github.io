// the game player (pages/iframe.html and pages/pframe.html) - both pages use this one script.
//   iframe.html: games on nexus or the r2 game server, loaded as they are
//   pframe.html (<html data-player="proxy">): anything else, opened through the proxy
// toolbar: reload, fullscreen, open in about:blank, download a page that opens it
(function () {
   const PROXY = document.documentElement.dataset.player === "proxy";

   // scramjet's own controller (running inside the embedded frame) can
   // throw "object stores was not found" from inside an IndexedDB
   // onsuccess callback, which bypasses normal try/await/catch and
   // surfaces as an unhandled rejection here at the top level instead -
   // catch that and self-heal by clearing the stale database and
   // reloading once, instead of leaving the page permanently broken.
   if (PROXY) window.addEventListener("unhandledrejection", async (event) => {
      const msg = event.reason?.message || "";
      if (!msg.includes("object stores") && !msg.includes("IDBDatabase")) return;
      if (sessionStorage.getItem("scramjetIdbRecovered")) return;

      console.warn("scramjet: stale IndexedDB detected, clearing and reloading...", event.reason);
      sessionStorage.setItem("scramjetIdbRecovered", "1");
      event.preventDefault();

      if ("serviceWorker" in navigator) {
         const regs = await navigator.serviceWorker.getRegistrations();
         await Promise.all(regs.map((r) => r.unregister()));
      }

      await new Promise((resolve) => {
         const req = indexedDB.deleteDatabase("$scramjet");
         req.onsuccess = resolve;
         req.onerror = resolve;
         setTimeout(resolve, 2000);
      });

      location.reload();
   });

   const gameFrame = document.getElementById("game-frame");
   const reloadButton = document.getElementById("reload-button");
   const fullscreenButton = document.getElementById("fullscreen-button");
   const blankButton = document.getElementById("blank-button");
   const downloadsButton = document.getElementById("downloads-button");

   function getUrlParameter(name) {
      const params = new URLSearchParams(window.location.search);
      return params.get(name);
   }

   function decodeParam(value) {
      let decoded = String(value || "").trim();

      for (let i = 0; i < 2; i++) {
         try {
            const next = decodeURIComponent(decoded);
            if (next === decoded) break;
            decoded = next;
         } catch (error) {
            break;
         }
      }

      return decoded;
   }

   function hasProtocol(value) {
      return /^https?:\/\//i.test(value);
   }

   function makeFullUrl(value) {
      const decoded = decodeParam(value);

      if (!decoded) {
         return "";
      }

      if (hasProtocol(decoded)) {
         return decoded;
      }

      if (decoded.startsWith("//")) {
         return "https:" + decoded;
      }

      if (decoded.includes(".") && !decoded.includes(" ")) {
         return "https://" + decoded;
      }

      return "https://duckduckgo.com/?q=" + encodeURIComponent(decoded) + "&kp=1&ia=web";
   }

   function setFrameUrl() {
      if (!PROXY) {
         // a game on nexus (or the r2 game server): load it as it is
         const frameUrl = getUrlParameter("url") || getUrlParameter("src") || getUrlParameter("game");
         if (!frameUrl) {
            console.error("No game URL was provided.");
            return;
         }
         gameFrame.src = frameUrl;
         return;
      }

      const proxyUrl = getUrlParameter("p") || getUrlParameter("url");

      if (!proxyUrl) {
         gameFrame.src = "/404";
         return;
      }

      const finalUrl = makeFullUrl(proxyUrl);

      if (!finalUrl) {
         gameFrame.src = "/404";
         return;
      }

      // thread games (ttyd, mario kart wii, minecraft story mode) need an isolated proxy page
      const threadGame = /^https:\/\/pub-e23e933511954d6b800894eb915b67c3\.r2\.dev\/(ttyd|mkwii|mcsm)\//i.test(finalUrl);
      // scramjet or ultraviolet, whichever is picked in settings (thread games always use scramjet)
      const src = window.nexusProxyUrl
         ? window.nexusProxyUrl(finalUrl, { embed: true, coi: threadGame, raw: true })
         : "/scramjet/index.html?embed=1" + (threadGame ? "&coi=1" : "") + "#" + finalUrl;

      if (!threadGame || !navigator.serviceWorker) {
         gameFrame.src = src;
         return;
      }

      // the proxy's worker is what isolates thread games, so make sure it's installed and
      // running first (otherwise the very first visit would need a refresh)
      navigator.serviceWorker.register("/scramjet/sw.js", { scope: "/scramjet/", updateViaCache: "none" })
         .then(function (registration) {
            if (registration.active) {
               return;
            }
            const worker = registration.installing || registration.waiting;
            return new Promise(function (resolve) {
               const timer = setTimeout(resolve, 10000);
               worker.addEventListener("statechange", function () {
                  if (worker.state === "activated" || worker.state === "redundant") {
                     clearTimeout(timer);
                     resolve();
                  }
               });
            });
         })
         .catch(function () {})
         .then(function () {
            gameFrame.src = src;
         });
   }

   function reloadFrame() {
      // reassigning to the same value is a no-op in most browsers - force
      // an actual reload by clearing it first.
      const current = gameFrame.src;
      gameFrame.src = "about:blank";
      gameFrame.src = current;
   }

   function fullscreenFrame() {
      if (!document.fullscreenElement) {
         gameFrame.requestFullscreen().catch(function () {});
      } else {
         document.exitFullscreen();
      }
   }

   function openInAboutBlank() {
      const siteTitle = localStorage.getItem("siteTitle") || "home";
      const siteLogo = localStorage.getItem("siteLogo") || "/storage/images/googleclassroom.png";
      const tab = window.open("about:blank", "_blank");

      if (!tab) {
         return;
      }

      tab.document.title = siteTitle;

      const icon = tab.document.createElement("link");
      icon.rel = "icon";
      icon.href = siteLogo;
      tab.document.head.appendChild(icon);

      const style = tab.document.createElement("style");
      style.textContent = `
         html,
         body {
            width: 100%;
            height: 100%;
            margin: 0;
            overflow: hidden;
            background: black;
         }

         iframe {
            width: 100vw;
            height: 100vh;
            border: 0;
            display: block;
         }
      `;

      tab.document.head.appendChild(style);

      const frame = tab.document.createElement("iframe");
      frame.src = gameFrame.src;
      tab.document.body.appendChild(frame);
   }

   function makeSafeFileName(url) {
      const parsed = new URL(url, window.location.href);
      const parts = parsed.pathname.split("/").filter(Boolean);
      const lastPart = parts[parts.length - 1] || "iframe";

      return lastPart
         .replace(".html", "")
         .replace("index", parts[parts.length - 2] || "iframe")
         .replace(/[^a-z0-9-_]/gi, "-")
         .toLowerCase();
   }

   function downloadIframePage(frameElement, fallbackName) {
      const rawUrl = frameElement.getAttribute("src") || frameElement.src;

      if (!rawUrl) {
         return;
      }

      const fullUrl = new URL(rawUrl, window.location.origin).href;
      const fileName = makeSafeFileName(fullUrl) || fallbackName || "iframe";

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${fileName}</title>
<style>
html,
body {
width: 100%;
height: 100%;
margin: 0;
padding: 0;
overflow: hidden;
background: #000;
}

iframe {
width: 100vw;
height: 100vh;
border: 0;
display: block;
overflow: hidden;
}
</style>
</head>
<body>
<iframe src="${fullUrl}" allowfullscreen></iframe>
</body>
</html>`;

      const blob = new Blob([html], {
         type: "text/html"
      });

      const link = document.createElement("a");

      link.href = URL.createObjectURL(blob);
      link.download = fileName + ".html";

      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(link.href);
   }

   function openDownloads() {
      downloadIframePage(gameFrame, PROXY ? "proxy" : "game");
   }

   gameFrame.addEventListener("load", function () {
      gameFrame.focus();
   });

   gameFrame.addEventListener("click", function () {
      gameFrame.focus();
   });

   // pressing Escape while fullscreen forces the browser to exit it (no
   // site can override that), which knocks focus off the iframe with
   // nothing to bring it back - without this, keyboard input silently
   // stops working the moment fullscreen is exited via Escape.
   document.addEventListener("fullscreenchange", function () {
      if (!document.fullscreenElement) {
         gameFrame.focus();
      }
   });

   reloadButton.addEventListener("click", reloadFrame);
   fullscreenButton.addEventListener("click", fullscreenFrame);
   blankButton.addEventListener("click", openInAboutBlank);
   downloadsButton.addEventListener("click", openDownloads);

   window.addEventListener("DOMContentLoaded", setFrameUrl);
})();
