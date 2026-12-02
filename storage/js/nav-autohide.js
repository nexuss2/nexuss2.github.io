// nexus: settings > nav bar > "hide during games"
// while a game is open in the page frame the bottom nav slides away. moving the mouse to the
// bottom edge of the screen brings it back; it hides again once the mouse leaves it.
(function () {
   const KEY = "nexusNavStyle";
   const GAME_PAGES = /^\/pages\/(pframe\.html|iframe\.html|games\/)/i;

   const nav = document.querySelector(".nexus-nav");
   const frame = document.getElementById("page-frame");

   if (!nav || !frame) {
      return;
   }

   const style = document.createElement("style");
   style.textContent = `
      .nexus-nav {
         transition: transform 0.28s ease, opacity 0.28s ease;
      }

      body.nav-autohide.nav-tucked .nexus-nav {
         transform: translate(-50%, calc(100% + 40px));
         opacity: 0;
         pointer-events: none;
      }

      /* an invisible strip along the bottom edge - the game frame swallows mouse moves,
         so this sits above it to notice the mouse arriving */
      .nav-reveal-edge {
         display: none;
         position: fixed;
         left: 0;
         right: 0;
         bottom: 0;
         height: 14px;
         z-index: 49;
      }

      body.nav-autohide .nav-reveal-edge {
         display: block;
      }
   `;
   document.head.appendChild(style);

   const edge = document.createElement("div");
   edge.className = "nav-reveal-edge";
   edge.setAttribute("aria-hidden", "true");
   document.body.appendChild(edge);

   function enabled() {
      try {
         return localStorage.getItem(KEY) === "games";
      } catch (error) {
         return false;
      }
   }

   function gameOpen() {
      if (!document.body.classList.contains("frame-open")) {
         return false;
      }

      try {
         return GAME_PAGES.test(frame.contentWindow.location.pathname);
      } catch (error) {
         return false;
      }
   }

   function update() {
      const on = enabled() && gameOpen();
      document.body.classList.toggle("nav-autohide", on);
      document.body.classList.toggle("nav-tucked", on);
   }

   edge.addEventListener("mouseenter", function () {
      document.body.classList.remove("nav-tucked");
   });

   nav.addEventListener("mouseleave", function () {
      if (document.body.classList.contains("nav-autohide")) {
         document.body.classList.add("nav-tucked");
      }
   });

   // no trackpad / mouse: pressing Tab shows the nav for 2 seconds, then it slides back down
   let peekTimer = null;

   function peek() {
      if (!document.body.classList.contains("nav-autohide")) {
         return;
      }

      document.body.classList.remove("nav-tucked");
      clearTimeout(peekTimer);

      peekTimer = setTimeout(function () {
         // stay up while the mouse is on it
         if (document.body.classList.contains("nav-autohide") && !nav.matches(":hover")) {
            document.body.classList.add("nav-tucked");
         }
      }, 2000);
   }

   function onKey(event) {
      if (event.key === "Tab") {
         peek();
      }
   }

   // the key press usually happens inside the game, so listen in the frame (and any
   // same-origin frames inside it, like the game itself in pframe.html) as well
   function listenIn(win) {
      try {
         if (!win || win.__nexusNavPeek) {
            return;
         }

         win.__nexusNavPeek = true;
         win.addEventListener("keydown", onKey, true);

         Array.from(win.document.querySelectorAll("iframe")).forEach(function (child) {
            child.addEventListener("load", function () {
               listenIn(child.contentWindow);
            });
            listenIn(child.contentWindow);
         });
      } catch (error) {
         // cross-origin (proxied) frame - can't listen there
      }
   }

   window.addEventListener("keydown", onKey, true);

   frame.addEventListener("load", function () {
      update();
      listenIn(frame.contentWindow);

      // games that add their iframe after loading
      setTimeout(function () {
         listenIn(frame.contentWindow);
         try {
            Array.from(frame.contentWindow.document.querySelectorAll("iframe")).forEach(function (child) {
               listenIn(child.contentWindow);
            });
         } catch (error) {
            // ignore
         }
      }, 1500);
   });

   // home / nav clicks change body classes without a frame load
   // (only when frame-open changes, so revealing the nav doesn't re-hide it straight away)
   let wasOpen = document.body.classList.contains("frame-open");
   new MutationObserver(function () {
      const open = document.body.classList.contains("frame-open");
      if (open !== wasOpen) {
         wasOpen = open;
         update();
      }
   }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

   window.addEventListener("storage", function (event) {
      if (event.key === KEY) {
         update();
      }
   });

   update();
}());
