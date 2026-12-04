// performance mode + auto cloak
// performance mode: adds html.nexus-perf, which turns off animations, transitions, blur and shadows
// auto cloak: shows "Nexus" while the tab is open and switches to the saved cloak when you leave the tab
(function () {
   const PERF_KEY = "nexusPerformanceMode";
   const AUTO_KEY = "nexusAutoCloak";
   const STYLE_ID = "nexus-perf-style";

   const NEXUS_TITLE = "Nexus";
   const NEXUS_ICON = "/storage/images/logo.png";

   const PERF_CSS = `
      html.nexus-perf *,
      html.nexus-perf *::before,
      html.nexus-perf *::after {
         animation: none !important;
         transition: none !important;
         backdrop-filter: none !important;
         -webkit-backdrop-filter: none !important;
         box-shadow: none !important;
         scroll-behavior: auto !important;
      }

      html.nexus-perf body {
         background-attachment: scroll !important;
      }

      html.nexus-perf #minecraft-theme-layer,
      html.nexus-perf #particles-js,
      html.nexus-perf .particles-js-canvas-el {
         display: none !important;
      }
   `;

   function read(key) {
      try {
         return localStorage.getItem(key);
      } catch (error) {
         return null;
      }
   }

   function isPerfOn() {
      return read(PERF_KEY) === "true";
   }

   function isAutoCloakOn() {
      return read(AUTO_KEY) === "true";
   }

   function applyPerf(doc) {
      if (!doc || !doc.documentElement) {
         return;
      }

      if (!doc.getElementById(STYLE_ID)) {
         const style = doc.createElement("style");
         style.id = STYLE_ID;
         style.textContent = PERF_CSS;
         (doc.head || doc.documentElement).appendChild(style);
      }

      doc.documentElement.classList.toggle("nexus-perf", isPerfOn());
   }

   // pages opened inside index.html's frame get the same class (same-origin only)
   function applyPerfToFrame() {
      const frame = document.getElementById("page-frame");

      if (!frame) {
         return;
      }

      try {
         applyPerf(frame.contentDocument);
      } catch (error) {
         // cross-origin page, nothing to do
      }
   }

   function setIcon(src) {
      let icon = document.querySelector("link[rel='icon']");

      if (!icon) {
         icon = document.createElement("link");
         icon.rel = "icon";
         document.head.appendChild(icon);
      }

      icon.href = src;
   }

   function updateCloak() {
      // only the top tab title matters
      if (window.top !== window || !isAutoCloakOn()) {
         return;
      }

      if (document.hidden) {
         document.title = read("siteTitle") || "Home - Classroom";
         setIcon(read("siteLogo") || "/storage/favicon/googleclassroom.png");
      } else {
         document.title = NEXUS_TITLE;
         setIcon(NEXUS_ICON);
      }
   }

   function restoreCloak() {
      if (window.top !== window) {
         return;
      }

      document.title = read("siteTitle") || document.title;
      setIcon(read("siteLogo") || "/storage/favicon/googleclassroom.png");
   }

   applyPerf(document);

   const frame = document.getElementById("page-frame");
   if (frame) {
      frame.addEventListener("load", applyPerfToFrame);
      applyPerfToFrame();
   }

   document.addEventListener("visibilitychange", updateCloak);

   // run after the page's own cloak scripts have set the title
   window.addEventListener("load", updateCloak);
   updateCloak();

   // a cloak change from settings should not override "Nexus" while the tab is open
   window.addEventListener("message", function (event) {
      if (event.data && event.data.type === "nexus-cloak-change") {
         setTimeout(updateCloak, 0);
      }
   });

   // settings runs in the frame, so changes reach this page as storage events
   window.addEventListener("storage", function (event) {
      if (event.key === PERF_KEY) {
         applyPerf(document);
         applyPerfToFrame();
      }

      if (event.key === AUTO_KEY) {
         if (isAutoCloakOn()) {
            updateCloak();
         } else {
            restoreCloak();
         }
      }
   });

   // games that need every bit of memory: performance mode goes on by itself while one is open
   // in the frame, and back off when you leave it (only if it was off before)
   const HEAVY_GAMES = /(\/games\/(raymanlegends|rocketleague)\/|r2\.dev\/sunshine\/)/i;
   const GAME_PERF_KEY = "nexusPerfForGame";

   function setPerf(on) {
      try {
         localStorage.setItem(PERF_KEY, on ? "true" : "false");
      } catch (error) {
         return;
      }

      applyPerf(document);
      applyPerfToFrame();

      if (window.nexusParticlesRefresh) {
         window.nexusParticlesRefresh();
      }
   }

   function checkHeavyGame() {
      const frame = document.getElementById("page-frame");
      let url = "";

      if (frame && document.body && document.body.classList.contains("frame-open")) {
         try {
            url = decodeURIComponent(frame.contentWindow.location.href);
         } catch (error) {
            url = frame.src || "";
         }
      }

      const heavy = HEAVY_GAMES.test(url);

      if (heavy && !isPerfOn()) {
         try {
            localStorage.setItem(GAME_PERF_KEY, "true");
         } catch (error) {}
         setPerf(true);
      } else if (!heavy && read(GAME_PERF_KEY) === "true") {
         try {
            localStorage.removeItem(GAME_PERF_KEY);
         } catch (error) {}
         setPerf(false);
      }
   }

   if (window.top === window && frame) {
      frame.addEventListener("load", checkHeavyGame);
      // going home doesn't load the frame, so check every second too
      setInterval(checkHeavyGame, 1000);
      checkHeavyGame();
   }

   window.nexusUpdateCloak = updateCloak;
   window.nexusRestoreCloak = restoreCloak;

   window.nexusApplyPerformance = function () {
      applyPerf(document);
      applyPerfToFrame();
   };
}());
