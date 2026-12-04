// nexus: panic key (settings > panic key)
// pressing it, anywhere on nexus (including inside proxied sites and nexus-hosted games):
//  1. instantly hides the page and silences everything playing
//  2. closes the tab when the browser allows it (it does for nexus opened in an about:blank tab)
//  3. otherwise swaps the tab to your panic url, without leaving nexus in the back button history
(function () {
   if (window.__nexusPanic) {
      return;
   }
   window.__nexusPanic = true;

   function setting(key) {
      try {
         return localStorage.getItem(key);
      } catch (error) {
         return null;
      }
   }

   function panicUrl() {
      let url = (setting("panicUrl") || "https://classroom.google.com").trim();
      if (!/^https?:\/\//i.test(url)) {
         url = "https://" + url;
      }
      return url;
   }

   // every window of nexus we can reach: the top one and all frames on nexus inside it
   function windows() {
      const found = [];
      function walk(win, depth) {
         if (!win || depth > 6) {
            return;
         }
         try {
            void win.document;
         } catch (error) {
            return;
         }
         found.push(win);
         for (let i = 0; i < win.frames.length; i++) {
            walk(win.frames[i], depth + 1);
         }
      }
      let top = window;
      try {
         top = window.top;
         void top.document;
      } catch (error) {
         top = window;
      }
      walk(top, 0);
      return found;
   }

   function silence(win) {
      try {
         win.document.querySelectorAll("audio, video").forEach(function (media) {
            media.muted = true;
            media.pause();
         });
         if (win.__nexusMute && win.__nexusMute.contexts) {
            win.__nexusMute.contexts.forEach(function (ctx) {
               win.__nexusMute.suspend(ctx);
            });
         }
         win.document.documentElement.style.visibility = "hidden";
      } catch (error) {}
   }

   let fired = false;

   function panic() {
      if (fired) {
         return;
      }
      fired = true;

      const url = panicUrl();
      windows().forEach(silence);

      let top = window;
      try {
         top = window.top;
         void top.document;
      } catch (error) {
         top = window;
      }

      // tabs opened by a script (the about:blank cloak) can be closed - normal tabs can't
      try {
         top.close();
      } catch (error) {}

      setTimeout(function () {
         let closed = false;
         try {
            closed = top.closed;
         } catch (error) {}
         if (closed) {
            return;
         }
         try {
            top.location.replace(url);
         } catch (error) {
            window.location.replace(url);
         }
      }, 30);
   }

   function typing(event) {
      const el = event.target;
      if (!el || event.key.length !== 1) {
         return false;
      }
      return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
   }

   function onKey(event) {
      const key = setting("panicKey");
      if (!key || window.nexusPanicPaused || event.repeat) {
         return;
      }
      if (event.key !== key && event.key.toLowerCase() !== key.toLowerCase()) {
         return;
      }
      if (typing(event)) {
         return;
      }
      event.preventDefault();
      panic();
   }

   window.nexusPanic = panic;

   // listen here, and in every nexus frame inside (games, phosphur's pages), since key
   // presses inside a frame never reach this page
   function listen(win) {
      try {
         if (win.__nexusPanicListening) {
            return;
         }
         win.__nexusPanicListening = true;
         win.addEventListener("keydown", onKey, true);
      } catch (error) {}
   }

   listen(window);
   setInterval(function () {
      windows().forEach(listen);
   }, 1000);
}());
