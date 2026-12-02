// nexus: loading placeholders for tile grids (games, apps and tools pages)
// - fills an empty #gameGrid with dark placeholder tiles until the page draws its real tiles
// - shows as many placeholders as the page had tiles last time (saved per page), or enough
//   to fill the screen on a first visit
// - every real tile shows the black shine until its picture has loaded
// styles live in /storage/css/override.css (.game-skeleton, .game-button.is-loading)
// load right after <div id="gameGrid"> so the placeholders appear straight away
(function () {
   const grid = document.getElementById("gameGrid");
   const COUNT_KEY = "nexusTileCount:" + location.pathname;

   if (!grid) {
      return;
   }

   function savedCount() {
      try {
         const n = parseInt(localStorage.getItem(COUNT_KEY), 10);
         return n > 0 ? n : 0;
      } catch (error) {
         return 0;
      }
   }

   // enough placeholders to cover the screen, based on the grid's real tile size
   function screenfulCount() {
      const probe = document.createElement("div");
      probe.className = "game-skeleton";
      grid.appendChild(probe);

      const tile = probe.getBoundingClientRect().width || 150;
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 20;
      const width = grid.getBoundingClientRect().width || window.innerWidth;

      probe.remove();

      const columns = Math.max(1, Math.floor((width + gap) / (tile + gap)));
      const rows = Math.ceil(window.innerHeight / (tile + gap)) + 1;
      return columns * rows;
   }

   if (!grid.children.length) {
      const count = savedCount() || screenfulCount();

      for (let i = 0; i < count; i++) {
         const tile = document.createElement("div");
         tile.className = "game-skeleton";
         tile.setAttribute("aria-hidden", "true");
         grid.appendChild(tile);
      }
   }

   function watch(button) {
      const img = button.querySelector("img");

      if (!img || button.__nexusTileWatched) {
         return;
      }

      button.__nexusTileWatched = true;

      if (img.complete && img.naturalWidth > 0) {
         return;
      }

      button.classList.add("is-loading");

      const loaded = function () {
         button.classList.remove("is-loading");
      };

      img.addEventListener("load", loaded);
      img.addEventListener("error", function () {
         // the page swaps in the 404 picture; stop the shine once that loads (or after 3s)
         img.addEventListener("load", loaded, { once: true });
         setTimeout(loaded, 3000);
      }, { once: true });
   }

   let saveTimer = null;

   new MutationObserver(function (records) {
      records.forEach(function (record) {
         record.addedNodes.forEach(function (node) {
            if (node.nodeType === 1 && node.classList.contains("game-button")) {
               watch(node);
            }
         });
      });

      // remember how many real tiles there are for next time's placeholders
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
         const count = grid.querySelectorAll(".game-button").length;

         if (count > 0) {
            try {
               localStorage.setItem(COUNT_KEY, String(count));
            } catch (error) {
               // ignore
            }
         }
      }, 200);
   }).observe(grid, { childList: true });
}());
