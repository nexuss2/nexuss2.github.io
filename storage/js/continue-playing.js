// nexus: "continue playing" row on the home page (under the search bar) - only when turned on in settings
// shows the games you opened most recently (saved by play-history.js on the games page).
// clicking one opens the games page with ?play=<url>, which clicks that game for you,
// so proxify and everything else work exactly like opening it from the games page.
(function () {
   const RECENT_KEY = "nexusRecentlyPlayed";
   const MAX_SHOWN = 4;
   // settings > continue playing switch; off unless turned on
   const ENABLED_KEY = "nexusContinuePlaying";

   function enabled() {
      try {
         return localStorage.getItem(ENABLED_KEY) === "true";
      } catch (error) {
         return false;
      }
   }

   // matches the home search bar (dark box, soft border) and the line under it (Quicksand)
   const STYLE = `
      /* the card hangs below the search bar without being part of the centred block,
         so NEXUS and the search bar stay in the same place whether it shows or not */
      #home-screen {
         position: relative;
      }

      #continue-playing {
         position: absolute;
         top: 100%;
         left: 50%;
         transform: translateX(-50%);
         width: max-content;
         min-width: 240px;
         max-width: min(700px, calc(100vw - 32px));
         margin: 32px 0 0;
         padding: 14px 16px 16px;
         box-sizing: border-box;
         border: 2px solid rgba(255, 255, 255, 0.08);
         border-radius: 18px;
         background: rgba(10, 10, 10, 0.82);
         font-family: "Quicksand", Arial, sans-serif;
      }

      #continue-playing[hidden] {
         display: none;
      }

      #continue-playing .cp-head {
         display: flex;
         align-items: center;
         justify-content: space-between;
         gap: 16px;
         margin: 0 0 12px;
      }

      #continue-playing .cp-title {
         margin: 0;
         color: rgba(255, 255, 255, 0.56);
         font-size: 0.85rem;
         font-weight: 700;
      }

      #continue-playing .cp-clear {
         padding: 3px 10px;
         border: 1px solid rgba(255, 255, 255, 0.12);
         border-radius: 999px;
         background: transparent;
         color: rgba(255, 255, 255, 0.45);
         font: inherit;
         font-size: 0.72rem;
         font-weight: 700;
         cursor: pointer;
         transition: color 0.18s ease, border-color 0.18s ease;
      }

      #continue-playing .cp-clear:hover,
      #continue-playing .cp-clear:focus-visible {
         outline: none;
         color: rgba(255, 255, 255, 0.9);
         border-color: rgba(255, 255, 255, 0.35);
      }

      /* no overflow clipping, so the hover ring isn't cut off; extra tiles wrap onto a new line */
      #continue-playing .cp-row {
         display: flex;
         flex-wrap: wrap;
         justify-content: center;
         gap: 14px;
      }

      #continue-playing .cp-game {
         display: flex;
         flex-direction: column;
         align-items: center;
         gap: 7px;
         width: 72px;
         padding: 0;
         border: 0;
         background: transparent;
         color: rgba(255, 255, 255, 0.7);
         font: inherit;
         cursor: pointer;
      }

      #continue-playing .cp-game:focus-visible {
         outline: none;
      }

      /* same hover as the games page: grow a little + white ring */
      #continue-playing .cp-thumb {
         width: 72px;
         height: 72px;
         border-radius: 12px;
         overflow: hidden;
         background: #141414;
         transition: transform 0.18s ease, box-shadow 0.18s ease;
      }

      #continue-playing .cp-game:hover .cp-thumb,
      #continue-playing .cp-game:focus-visible .cp-thumb {
         transform: scale(1.06);
         box-shadow:
            0 0 0 3px #ffffff,
            0 10px 24px rgba(0, 0, 0, 0.34);
      }

      #continue-playing .cp-thumb img {
         width: 100%;
         height: 100%;
         object-fit: cover;
         display: block;
      }

      /* just the pictures - the name shows when you hover (the tile's title) */
      #continue-playing .cp-name {
         display: none;
         width: 100%;
         font-size: 0.72rem;
         font-weight: 700;
         line-height: 1.2;
         text-align: center;
         white-space: nowrap;
         overflow: hidden;
         text-overflow: ellipsis;
      }

      #continue-playing .cp-game:hover .cp-name {
         color: #ffffff;
      }

      @media (max-width: 600px) {
         #continue-playing {
            margin-top: 34px;
            padding: 12px 12px 14px;
         }

         #continue-playing .cp-game,
         #continue-playing .cp-thumb {
            width: 60px;
         }

         #continue-playing .cp-thumb {
            height: 60px;
            border-radius: 10px;
         }

         #continue-playing .cp-row {
            gap: 11px;
         }
      }
   `;

   function readRecent() {
      try {
         const value = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
         return Array.isArray(value) ? value : [];
      } catch (error) {
         return [];
      }
   }

   function openGame(entry) {
      const frame = document.getElementById("page-frame");
      const page = entry.page && /^\/pages\/[a-z]+\.html$/i.test(entry.page) ? entry.page : "/pages/g.html";

      if (!frame) {
         return;
      }

      frame.src = page + "?play=" + encodeURIComponent(entry.url);
      document.body.classList.add("frame-open");
      document.body.classList.remove("proxy-open");

      // highlight the matching nav icon (games or apps)
      document.querySelectorAll(".nexus-nav .nav-item").forEach(function (item) {
         const target = item.getAttribute("data-frame") || "";
         item.classList.toggle("active", target.replace(/^\./, "") === page);
      });
   }

   let section = null;
   let row = null;

   function build() {
      const anchor = document.getElementById("search-container");

      if (!anchor || document.getElementById("continue-playing")) {
         return false;
      }

      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);

      section = document.createElement("section");
      section.id = "continue-playing";
      section.hidden = true;
      section.innerHTML =
         '<div class="cp-head">' +
            '<p class="cp-title">continue playing</p>' +
            '<button type="button" class="cp-clear">clear</button>' +
         '</div>' +
         '<div class="cp-row"></div>';

      row = section.querySelector(".cp-row");

      section.querySelector(".cp-clear").addEventListener("click", function () {
         try {
            localStorage.removeItem(RECENT_KEY);
         } catch (error) {
            // ignore
         }
         render();
      });

      anchor.insertAdjacentElement("afterend", section);
      return true;
   }

   function render() {
      if (!section) {
         return;
      }

      // games only - anything saved from the apps page is skipped
      const recent = readRecent().filter(function (entry) {
         return entry && entry.url && entry.img && (!entry.page || entry.page === "/pages/g.html");
      }).slice(0, MAX_SHOWN);

      row.innerHTML = "";
      section.hidden = !enabled() || recent.length === 0;

      recent.forEach(function (entry) {
         const button = document.createElement("button");
         button.type = "button";
         button.className = "cp-game";
         button.title = entry.title || "";
         button.setAttribute("aria-label", "play " + (entry.title || "game"));

         const img = document.createElement("img");
         img.src = entry.img;
         img.alt = entry.title || "";
         img.loading = "lazy";
         img.addEventListener("error", function () {
            img.src = "/storage/images/404.png";
         }, { once: true });

         const thumb = document.createElement("span");
         thumb.className = "cp-thumb";
         thumb.appendChild(img);

         const name = document.createElement("span");
         name.className = "cp-name";
         name.textContent = entry.title || "game";

         button.appendChild(thumb);
         button.appendChild(name);
         button.addEventListener("click", function () {
            openGame(entry);
         });

         row.appendChild(button);
      });
   }

   function start() {
      if (build()) {
         render();
      }

      // the games page runs in the frame, so new plays arrive as storage events
      window.addEventListener("storage", function (event) {
         // new plays, or the switch flipped in settings (runs in the frame) - no reload needed
         if (event.key === RECENT_KEY || event.key === ENABLED_KEY || event.key === null) {
            render();
         }
      });
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
