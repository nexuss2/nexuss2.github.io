// nexus: recently played for the games page
// - remembers the last games you opened (shown as "continue playing" on the home page)
// - opening /pages/g.html?play=<game url> clicks that game for you (used by the home page,
//   so proxify still applies)
// load after resort.js
(function () {
   const RECENT_KEY = "nexusRecentlyPlayed";
   const MAX_RECENT = 12;

   function readList(key) {
      try {
         const value = JSON.parse(localStorage.getItem(key) || "[]");
         return Array.isArray(value) ? value : [];
      } catch (error) {
         return [];
      }
   }

   function writeList(key, list) {
      try {
         localStorage.setItem(key, JSON.stringify(list));
      } catch (error) {
         // storage full or blocked - skip
      }
   }

   // ---------- recently played ----------

   function remember(button) {
      const link = button.querySelector("a[href]");
      const img = button.querySelector("img");

      if (!link) {
         return;
      }

      const url = link.getAttribute("href");
      const entry = {
         url: url,
         title: (img && img.alt) || "",
         img: (img && img.getAttribute("src")) || "",
         page: location.pathname,
         time: Date.now()
      };

      const list = readList(RECENT_KEY).filter(function (item) {
         return item.url !== url;
      });

      list.unshift(entry);
      writeList(RECENT_KEY, list.slice(0, MAX_RECENT));
   }

   // capture on window so this runs before the proxify click handler (which stops the event)
   window.addEventListener("click", function (event) {
      const target = event.target;

      if (!target || !target.closest) {
         return;
      }

      const button = target.closest("#gameGrid .game-button");

      if (button) {
         remember(button);
      }
   }, true);

   // ---------- ?play=<url> (from the home page "continue playing" row) ----------

   const play = new URLSearchParams(location.search).get("play");

   if (play) {
      const started = Date.now();
      const timer = setInterval(function () {
         const link = Array.from(document.querySelectorAll("#gameGrid .game-button a[href]")).find(function (a) {
            return a.getAttribute("href") === play;
         });

         if (link) {
            clearInterval(timer);
            history.replaceState(null, "", location.pathname);
            link.click();
         } else if (Date.now() - started > 8000) {
            clearInterval(timer);
         }
      }, 100);
   }
}());
