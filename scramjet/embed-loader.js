// nexus: loading screen for embed mode (proxify games, movies)
// shows while the proxied page loads, then fades away; shows the error if the site can't be reached
(function () {
   if (!/[?&]embed=1/.test(location.search)) {
      return;
   }

   const SLOW_AFTER = 15000;
   const PROXY_FRAME = /\/~\/sje?\/|\/ultraviolet\/service\//;

   // the page being opened is in the hash: index.html?embed=1#https://...
   let target = location.hash.slice(1);
   if (!/^https?:\/\//i.test(target)) {
      try {
         target = decodeURIComponent(target);
      } catch (error) {
         // leave as is
      }
   }

   let host = "";
   try {
      host = new URL(target).hostname.replace(/^www\./, "");
   } catch (error) {
      host = "";
   }

   const STYLE = `
      #nexus-loader {
         position: fixed;
         inset: 0;
         z-index: 2147483000;
         display: flex;
         align-items: center;
         justify-content: center;
         background: #000;
         color: #fff;
         font-family: Arial, sans-serif;
         transition: opacity .35s ease, visibility .35s ease;
      }

      #nexus-loader.is-done {
         opacity: 0;
         visibility: hidden;
         pointer-events: none;
      }

      #nexus-loader .nl-box {
         display: flex;
         flex-direction: column;
         align-items: center;
         gap: 14px;
         max-width: 360px;
         padding: 24px;
         text-align: center;
      }

      #nexus-loader .nl-spinner {
         width: 42px;
         height: 42px;
         border-radius: 50%;
         border: 3px solid rgba(255, 255, 255, .12);
         border-top-color: #fff;
         animation: nl-spin .8s linear infinite;
      }

      #nexus-loader.is-error .nl-spinner {
         display: none;
      }

      #nexus-loader .nl-title {
         margin: 0;
         font-size: 1.15rem;
         font-weight: 700;
      }

      #nexus-loader .nl-host {
         margin: -6px 0 0;
         color: rgba(255, 255, 255, .55);
         font-size: .9rem;
         word-break: break-all;
      }

      #nexus-loader .nl-note {
         margin: 0;
         min-height: 1.3em;
         color: rgba(255, 255, 255, .5);
         font-size: .85rem;
         line-height: 1.45;
      }

      #nexus-loader .nl-actions {
         display: none;
         gap: 10px;
      }

      #nexus-loader.is-slow .nl-actions,
      #nexus-loader.is-error .nl-actions {
         display: flex;
      }

      #nexus-loader button {
         min-height: 38px;
         padding: 0 18px;
         border-radius: 10px;
         border: 1px solid rgba(255, 255, 255, .16);
         background: #111;
         color: #fff;
         font: 600 .85rem Arial, sans-serif;
         cursor: pointer;
      }

      #nexus-loader button:hover {
         border-color: rgba(255, 255, 255, .6);
      }

      @keyframes nl-spin {
         to {
            transform: rotate(360deg);
         }
      }

      html.nexus-perf #nexus-loader .nl-spinner {
         animation-duration: 1.6s;
      }
   `;

   let loader = null;
   let note = null;
   let title = null;
   let finished = false;
   let slowTimer = null;

   function build() {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);

      loader = document.createElement("div");
      loader.id = "nexus-loader";
      loader.setAttribute("role", "status");
      loader.innerHTML =
         '<div class="nl-box">' +
            '<div class="nl-spinner" aria-hidden="true"></div>' +
            '<p class="nl-title">loading</p>' +
            '<p class="nl-host"></p>' +
            '<p class="nl-note">connecting through the proxy...</p>' +
            '<div class="nl-actions">' +
               '<button type="button" data-act="retry">try again</button>' +
               '<button type="button" data-act="hide">show anyway</button>' +
            '</div>' +
         '</div>';

      loader.querySelector(".nl-host").textContent = host;
      note = loader.querySelector(".nl-note");
      title = loader.querySelector(".nl-title");

      loader.addEventListener("click", function (event) {
         const act = event.target && event.target.getAttribute("data-act");

         if (act === "retry") {
            location.reload();
         } else if (act === "hide") {
            done();
         }
      });

      document.body.appendChild(loader);

      slowTimer = setTimeout(function () {
         if (!finished) {
            loader.classList.add("is-slow");
            note.textContent = "this is taking a while. some sites don't work through the proxy.";
         }
      }, SLOW_AFTER);
   }

   function done() {
      if (finished) {
         return;
      }

      finished = true;
      clearTimeout(slowTimer);
      loader.classList.add("is-done");
   }

   function fail(message) {
      if (finished) {
         return;
      }

      clearTimeout(slowTimer);
      loader.classList.remove("is-slow");
      loader.classList.add("is-error");
      title.textContent = "couldn't load this site";
      note.textContent = message;
   }

   // a proxied page came back - check it isn't the proxy's error page
   function checkFrame(frame) {
      let text = "";

      try {
         const doc = frame.contentDocument;
         text = doc && doc.body ? doc.body.innerText.slice(0, 400) : "";
      } catch (error) {
         // can't read it, assume it loaded
      }

      if (/Internal Service Worker Error/i.test(text)) {
         if (/error code 35|SSL connect/i.test(text)) {
            fail("the site's secure connection failed - it may be down or blocking the proxy.");
         } else if (/error code 6\b|resolve/i.test(text)) {
            fail("that site's address couldn't be found - it may be offline.");
         } else {
            fail("the proxy couldn't reach this site. try again or pick another wisp server in settings.");
         }
         return;
      }

      done();
   }

   function watchFrame(frame) {
      if (frame.__nexusLoaderWatched) {
         return;
      }

      frame.__nexusLoaderWatched = true;
      frame.addEventListener("load", function () {
         if (PROXY_FRAME.test(frame.src || "")) {
            checkFrame(frame);
         }
      });

      // don't wait for every image to finish - hide as soon as the page has something on screen
      const poll = setInterval(function () {
         if (finished) {
            clearInterval(poll);
            return;
         }

         if (!PROXY_FRAME.test(frame.src || "")) {
            return;
         }

         try {
            const doc = frame.contentDocument;
            const ready = doc && doc.readyState !== "loading" && doc.body && doc.body.childElementCount > 0;

            if (ready && doc.location.href !== "about:blank") {
               clearInterval(poll);
               checkFrame(frame);
            }
         } catch (error) {
            // not readable yet
         }
      }, 150);
   }

   function scan() {
      document.querySelectorAll("iframe").forEach(watchFrame);

      // phosphur's own error box (no service worker, no connection, ...) - let it show
      if (!finished && document.querySelector('[role="alertdialog"]')) {
         done();
      }
   }

   function start() {
      build();
      scan();
      new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
