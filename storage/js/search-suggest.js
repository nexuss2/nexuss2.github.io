// suggestions list under the search box on the games and apps pages.
// rows come from the tiles already in the grid, and picking one clicks that
// tile, so proxify, play history and the rest work the same as a normal click.
(function () {
   const input = document.getElementById("gameSearch");
   const grid = document.getElementById("gameGrid");
   const box = input && input.closest(".search-bar-container");
   if (!input || !grid || !box) return;

   const MAX_ROWS = 8;
   const RANDOM_ROWS = 2; // shown before anything is typed

   const style = document.createElement("style");
   style.textContent = `
      .suggest-wrap { position: relative; width: min(700px, 90vw); margin: 0 auto; }
      .suggest-wrap .search-bar-container { width: 100%; }
      .suggest-list {
         position: absolute; top: 64px; left: 0; right: 0; z-index: 50;
         max-height: 360px; overflow-y: auto; padding: 6px;
         background: #111; border: 2px solid rgba(255, 255, 255, 0.16);
         border-radius: 14px; box-shadow: 0 14px 30px rgba(0, 0, 0, 0.5);
         display: none;
      }
      .suggest-list.open { display: block; animation: suggest-in 160ms ease-out; }
      @keyframes suggest-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
      .suggest-row {
         display: flex; align-items: center; gap: 12px; padding: 7px 10px;
         border-radius: 9px; color: #eee; cursor: pointer;
         font-family: "Poppins", Arial, sans-serif; font-size: 15px;
      }
      .suggest-row img {
         width: 32px; height: 32px; border-radius: 7px; object-fit: cover;
         flex-shrink: 0; background: #222;
      }
      .suggest-row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .suggest-row.active, .suggest-row:hover { background: rgba(255, 255, 255, 0.09); }
      .suggest-empty { padding: 10px; color: rgba(255, 255, 255, 0.5); font-size: 14px; text-align: center; }
   `;
   document.head.appendChild(style);

   const wrap = document.createElement("div");
   wrap.className = "suggest-wrap";
   wrap.style.marginBottom = getComputedStyle(box).marginBottom;
   box.style.marginBottom = "0";
   box.parentNode.insertBefore(wrap, box);
   wrap.appendChild(box);

   const list = document.createElement("div");
   list.className = "suggest-list";
   wrap.appendChild(list);

   // same colours as the search box itself
   const boxStyle = getComputedStyle(box);
   list.style.background = boxStyle.backgroundColor;
   list.style.borderColor = boxStyle.borderTopColor;

   let rows = [];
   let active = -1;

   function tiles() {
      return Array.from(grid.querySelectorAll(".game-button:not(.random-game) a")).map(function (link) {
         const img = link.querySelector("img");
         return { link: link, title: img ? img.alt : "", img: img ? img.currentSrc || img.src : "" };
      }).filter(function (tile) { return tile.title; });
   }

   function render() {
      const query = input.value.trim().toLowerCase();
      let matches = tiles();

      if (query) {
         matches = matches.filter(function (tile) { return tile.title.toLowerCase().includes(query); });
         // titles that start with what was typed go first
         matches.sort(function (a, b) {
            return (a.title.toLowerCase().startsWith(query) ? 0 : 1) - (b.title.toLowerCase().startsWith(query) ? 0 : 1);
         });
      } else {
         // nothing typed yet: a random handful
         matches = matches.sort(function () { return Math.random() - 0.5; });
      }

      rows = matches.slice(0, query ? MAX_ROWS : RANDOM_ROWS);
      active = -1;
      list.innerHTML = "";

      if (!rows.length) {
         const empty = document.createElement("div");
         empty.className = "suggest-empty";
         empty.textContent = "nothing found";
         list.appendChild(empty);
      }

      rows.forEach(function (tile, index) {
         const row = document.createElement("div");
         row.className = "suggest-row";
         const img = document.createElement("img");
         img.src = tile.img;
         img.alt = "";
         img.onerror = function () { this.onerror = null; this.src = "/storage/images/404.png"; };
         const name = document.createElement("span");
         name.textContent = tile.title;
         row.append(img, name);
         // mousedown so it fires before the input loses focus
         row.addEventListener("mousedown", function (event) {
            event.preventDefault();
            pick(index);
         });
         list.appendChild(row);
      });

      list.classList.add("open");
   }

   function highlight(index) {
      const items = list.querySelectorAll(".suggest-row");
      if (!items.length) return;
      active = (index + items.length) % items.length;
      items.forEach(function (item, i) { item.classList.toggle("active", i === active); });
      items[active].scrollIntoView({ block: "nearest" });
   }

   function pick(index) {
      const tile = rows[index];
      if (!tile) return;
      close();
      tile.link.click();
   }

   function close() {
      list.classList.remove("open");
      active = -1;
   }

   input.addEventListener("focus", render);
   input.addEventListener("input", render);
   input.addEventListener("blur", close);
   input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown") { event.preventDefault(); if (!list.classList.contains("open")) render(); highlight(active + 1); }
      else if (event.key === "ArrowUp") { event.preventDefault(); highlight(active - 1); }
      else if (event.key === "Enter") { if (active >= 0) pick(active); else if (input.value.trim()) pick(0); }
      else if (event.key === "Escape") { close(); input.blur(); }
   });
})();
