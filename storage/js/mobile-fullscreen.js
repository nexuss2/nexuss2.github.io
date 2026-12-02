// nexus: on phones, games open fullscreen (iframe.html / pframe.html)
// - straight away the game fills the whole screen: the nav bar and the player buttons hide,
//   and a small button in the corner goes back to the normal view
// - the first tap in the game also switches the browser to real fullscreen (no address bar).
//   browsers only allow that after a tap, and iphones don't allow it for websites at all,
//   so there it stays as the full-screen stretch
// "phone" = a touch screen smaller than a tablet, or settings > mobile mode switched on
(function () {
   const frame = document.getElementById("game-frame");

   if (!frame) {
      return;
   }

   function isPhone() {
      try {
         if (localStorage.getItem("mobileMode") === "true") {
            return true;
         }
      } catch (error) {
         // ignore
      }

      const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
      return coarse && Math.min(screen.width, screen.height) < 820;
   }

   if (!isPhone()) {
      return;
   }

   // the main nexus page (with the nav bar), if the player is open inside it
   let topDoc = null;
   try {
      if (window.top !== window && window.top.document) {
         topDoc = window.top.document;
      }
   } catch (error) {
      // opened some other way
   }

   const style = document.createElement("style");
   style.textContent = `
      /* the player nudges its panel down on phones - that would drag the full-screen game with it */
      html.phone-fullscreen .game-panel,
      html.phone-fullscreen .frame-page {
         transform: none;
         padding: 0;
      }

      html.phone-fullscreen .game-shell {
         position: fixed;
         inset: 0;
         z-index: 9998;
         width: 100vw;
         height: 100vh;
         height: 100dvh;
         margin: 0;
         border-radius: 0;
      }

      html.phone-fullscreen .game-shell iframe {
         border-radius: 0;
      }

      html.phone-fullscreen .frame-controls {
         display: none;
      }

      #phone-exit-fullscreen {
         display: none;
         position: fixed;
         top: 10px;
         right: 10px;
         z-index: 9999;
         width: 36px;
         height: 36px;
         padding: 0;
         border: 1px solid rgba(255, 255, 255, 0.16);
         border-radius: 10px;
         background: rgba(8, 8, 8, 0.7);
         color: #fff;
         font-size: 0.9rem;
         cursor: pointer;
      }

      html.phone-fullscreen #phone-exit-fullscreen {
         display: grid;
         place-items: center;
      }
   `;
   document.head.appendChild(style);

   const exitButton = document.createElement("button");
   exitButton.id = "phone-exit-fullscreen";
   exitButton.type = "button";
   exitButton.setAttribute("aria-label", "exit fullscreen");
   exitButton.innerHTML = '<i class="fa-solid fa-compress"></i>';
   document.body.appendChild(exitButton);

   // the nav bar lives in the main page - hide it there while a game fills the screen
   function hideNav(hide) {
      if (!topDoc) {
         return;
      }

      if (!topDoc.getElementById("phone-fullscreen-style")) {
         const topStyle = topDoc.createElement("style");
         topStyle.id = "phone-fullscreen-style";
         topStyle.textContent = "body.phone-game-fullscreen .nexus-nav, body.phone-game-fullscreen .nx-player { display: none !important; }";
         topDoc.head.appendChild(topStyle);
      }

      topDoc.body.classList.toggle("phone-game-fullscreen", hide);
   }

   let filling = false;

   function fill(on) {
      filling = on;
      document.documentElement.classList.toggle("phone-fullscreen", on);
      hideNav(on);

      if (!on) {
         const fsDoc = topDoc || document;
         if (fsDoc.fullscreenElement && fsDoc.exitFullscreen) {
            fsDoc.exitFullscreen().catch(function () {});
         }
      }
   }

   // real fullscreen, from a tap (the whole nexus page, so the game stays where it is)
   function goRealFullscreen() {
      if (!filling) {
         return;
      }

      const root = (topDoc || document).documentElement;
      const fsDoc = topDoc || document;

      if (!fsDoc.fullscreenElement && root.requestFullscreen) {
         root.requestFullscreen().catch(function () {
            // not allowed here (e.g. iphone) - the stretch is still on
         });
      }
   }

   // taps on the player page itself
   document.addEventListener("pointerdown", function (event) {
      if (event.target !== exitButton && !exitButton.contains(event.target)) {
         goRealFullscreen();
      }
   }, true);

   // taps inside the game (only reachable for games on nexus itself, which is most of them)
   frame.addEventListener("load", function () {
      try {
         frame.contentWindow.addEventListener("pointerdown", goRealFullscreen, true);
      } catch (error) {
         // a game from another site - the stretch still works
      }
   });

   exitButton.addEventListener("click", function () {
      fill(false);
   });

   // leaving the game: put the nav bar back
   window.addEventListener("pagehide", function () {
      hideNav(false);
   });

   fill(true);
}());
