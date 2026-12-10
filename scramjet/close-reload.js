// nexus: closing the last tab in phosphur hard-reloads the whole window (like ctrl+shift+r) -
// the whole site, not just phosphur. closing any other tab works like normal.
(function () {
   // ctrl+shift+r can't be pressed from code, so: re-download the page and every file it
   // uses straight from the server (skipping the cache), then reload with those fresh copies
   async function hardReload() {
      let top = window;
      try {
         if (window.top.location.origin === location.origin) top = window.top;
      } catch (error) {}

      const urls = [top.location.href];
      [top.document, document].forEach(function (doc) {
         doc.querySelectorAll("link[rel=stylesheet][href], script[src]").forEach(function (el) {
            try {
               const url = new URL(el.getAttribute("href") || el.getAttribute("src"), doc.baseURI);
               if (url.origin === location.origin) urls.push(url.href);
            } catch (error) {}
         });
      });

      await Promise.race([
         Promise.all(urls.map(function (url) { return fetch(url, { cache: "reload" }).catch(function () {}); })),
         new Promise(function (resolve) { setTimeout(resolve, 2500); }),
      ]);
      top.location.reload();
   }

   document.addEventListener("click", function (event) {
      const button = event.target.closest && event.target.closest('button[aria-label^="Close "]');
      if (!button) return;
      // only when closing the last tab - with others open it just closes like normal
      if (document.querySelectorAll('button[aria-label^="Close "]').length > 1) return;
      // let phosphur close the tab first
      setTimeout(hardReload, 150);
   }, true); // capture - phosphur's button stops the click from going further
})();
