// nexus: a "your games" row on phosphur's new tab page - the games you played last
// (saved by storage/js/play-history.js). clicking one opens it in nexus like "continue playing" does.
(function () {
   const RECENT_KEY = "nexusRecentlyPlayed";
   const MAX_SHOWN = 6;
   // phosphur's own class, so the row looks exactly like its bookmarks row
   const CLS = "svelte-16ufyck";

   function recent() {
      try {
         const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
         return Array.isArray(list) ? list.filter(function (item) { return item && item.url && item.title; }).slice(0, MAX_SHOWN) : [];
      } catch (error) {
         return [];
      }
   }

   function gamesPage(entry) {
      return entry && entry.page && /^\/pages\/[a-z]+\.html$/i.test(entry.page) ? entry.page : "/pages/g.html";
   }

   // open in the nexus home page if phosphur is inside it, otherwise go to the games page
   function openGame(entry) {
      const page = gamesPage(entry);
      const url = entry.url ? page + "?play=" + encodeURIComponent(entry.url) : page;
      try {
         const top = window.top;
         const frame = top.document.getElementById("page-frame");
         if (frame) {
            frame.src = url;
            top.document.body.classList.add("frame-open");
            top.document.body.classList.remove("proxy-open");
            top.document.querySelectorAll(".nexus-nav .nav-item").forEach(function (item) {
               const target = item.getAttribute("data-frame") || "";
               item.classList.toggle("active", target.replace(/^\./, "") === page);
            });
            return;
         }
      } catch (error) {}
      try {
         window.top.location.href = url;
      } catch (error) {
         location.href = url;
      }
   }

   function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
   }

   function build() {
      const games = recent();
      const section = el("section", "nexus-newtab-games");
      section.setAttribute("aria-labelledby", "nt-games");
      if (!games.length) {
         section.hidden = true;
         return section;
      }

      const head = el("div", "section-head " + CLS);
      const title = el("h2", CLS, "Your games");
      title.id = "nt-games";
      const all = el("a", CLS, "All games");
      all.href = "#";
      all.addEventListener("click", function (event) {
         event.preventDefault();
         openGame({ url: "", page: "/pages/g.html" });
      });
      head.append(title, all);

      const list = el("ul", "tiles " + CLS);
      games.forEach(function (game) {
         const item = el("li");
         const link = el("a", "tile " + CLS);
         link.href = "#";
         link.title = game.title;

         const img = el("img");
         img.src = game.img || "/storage/images/404.png";
         img.alt = "";
         img.width = 40;
         img.height = 40;
         img.style.cssText = "width:40px;height:40px;border-radius:10px;object-fit:cover;";
         img.onerror = function () { this.onerror = null; this.src = "/storage/images/404.png"; };

         link.append(img, el("span", "tile-label " + CLS, game.title));
         link.addEventListener("click", function (event) {
            event.preventDefault();
            openGame(game);
         });
         item.appendChild(link);
         list.appendChild(item);
      });

      section.append(head, list);
      return section;
   }

   // put the row under the search box of every new tab page phosphur shows
   function addTo(newtab) {
      if (newtab.querySelector(".nexus-newtab-games")) return;
      const search = newtab.querySelector("form.search");
      if (!search) return;
      search.after(build());
   }

   function scan() {
      document.querySelectorAll(".newtab." + CLS).forEach(addTo);
   }

   new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
   scan();

   // new plays (in another frame) refresh the row
   window.addEventListener("storage", function (event) {
      if (event.key !== RECENT_KEY) return;
      document.querySelectorAll(".nexus-newtab-games").forEach(function (old) { old.remove(); });
      scan();
   });
})();
