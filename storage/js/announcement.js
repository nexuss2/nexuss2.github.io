// nexus: the announcement banner at the top of the home page
// edit /storage/json/announcement.json to change it:
//   "text"      - the message. leave it empty ("") to show no banner at all
//   "id"        - change this whenever you post a new message, so people who closed the
//                 old one see the new one (a date works well, e.g. "2026-12-01")
//   "link"      - optional: a page to open (e.g. "/storage/text/changelog.txt")
//   "linkText"  - optional: the words for that link (e.g. "see what's new")
// closing it hides that message for good in that browser.
(function () {
   const FILE = "/storage/json/announcement.json";
   const SEEN_KEY = "nexusAnnouncementSeen";

   const STYLE = `
      /* the toast sits in the same place, on every page (shown over settings too) */
      .nexus-toast {
         position: fixed;
         top: 16px;
         left: 50%;
         z-index: 61;
         padding: 10px 18px;
         border: 2px solid #141414;
         border-radius: 14px;
         background: #080808;
         color: #d0d0d0;
         font-family: "Quicksand", Arial, sans-serif;
         font-size: 0.9rem;
         font-weight: 700;
         transform: translateX(-50%);
         transition: opacity 0.3s ease;
         animation: nexus-announcement-in 0.3s ease;
      }

      .nexus-toast.is-leaving {
         opacity: 0;
      }

      #nexus-announcement {
         position: fixed;
         top: 16px;
         left: 50%;
         z-index: 60;
         display: flex;
         align-items: center;
         gap: 12px;
         max-width: calc(100vw - 32px);
         padding: 10px 10px 10px 18px;
         border: 2px solid #141414;
         border-radius: 14px;
         background: #080808;
         box-sizing: border-box;
         color: #d0d0d0;
         font-family: "Quicksand", Arial, sans-serif;
         font-size: 0.9rem;
         font-weight: 700;
         transform: translateX(-50%);
         animation: nexus-announcement-in 0.3s ease;
      }

      @keyframes nexus-announcement-in {
         from {
            opacity: 0;
         }
      }

      /* only on the home screen */
      body.frame-open #nexus-announcement {
         display: none;
      }

      #nexus-announcement a {
         color: #fff;
         text-decoration: underline;
         text-decoration-color: #4a4a4a;
         text-underline-offset: 3px;
         white-space: nowrap;
      }

      #nexus-announcement a:hover {
         text-decoration-color: #fff;
      }

      #nexus-announcement button {
         flex: 0 0 auto;
         width: 26px;
         height: 26px;
         padding: 0;
         border: 0;
         border-radius: 8px;
         background: none;
         color: #757575;
         font-size: 1.1rem;
         line-height: 1;
         cursor: pointer;
      }

      #nexus-announcement button:hover {
         background: #141414;
         color: #fff;
      }
   `;

   function seen(id) {
      try {
         return localStorage.getItem(SEEN_KEY) === id;
      } catch (error) {
         return false;
      }
   }

   function show(note) {
      if (!document.getElementById("nexus-announcement-style")) {
         const style = document.createElement("style");
         style.id = "nexus-announcement-style";
         style.textContent = STYLE;
         document.head.appendChild(style);
      }

      const bar = document.createElement("div");
      bar.id = "nexus-announcement";
      bar.setAttribute("role", "status");

      const text = document.createElement("span");
      text.textContent = note.text;
      bar.appendChild(text);

      if (note.link) {
         const link = document.createElement("a");
         link.href = note.link;
         link.target = "_blank";
         link.rel = "noopener noreferrer";
         link.textContent = note.linkText || "more";
         bar.appendChild(link);
      }

      const close = document.createElement("button");
      close.type = "button";
      close.setAttribute("aria-label", "close");
      close.textContent = "×";
      close.addEventListener("click", function () {
         try {
            localStorage.setItem(SEEN_KEY, note.id);
         } catch (error) {
            // ignore
         }
         bar.remove();
      });
      bar.appendChild(close);

      document.body.appendChild(bar);
   }

   // a short message in the same spot, that goes away by itself (used by "update nexus")
   function toast(message) {
      if (!document.getElementById("nexus-announcement-style")) {
         const style = document.createElement("style");
         style.id = "nexus-announcement-style";
         style.textContent = STYLE;
         document.head.appendChild(style);
      }

      const old = document.getElementById("nexus-toast");
      if (old) {
         old.remove();
      }

      const bar = document.createElement("div");
      bar.id = "nexus-toast";
      bar.className = "nexus-toast";
      bar.setAttribute("role", "status");
      bar.textContent = message;
      document.body.appendChild(bar);

      setTimeout(function () {
         bar.classList.add("is-leaving");
         setTimeout(function () {
            bar.remove();
         }, 300);
      }, 3500);
   }

   window.nexusToast = toast;

   function start() {
      // just updated with "update nexus" - say so
      try {
         const updated = sessionStorage.getItem("nexusJustUpdated");
         if (updated !== null) {
            sessionStorage.removeItem("nexusJustUpdated");
            toast("nexus updated");
         }
      } catch (error) {
         // ignore
      }

      // no-cache: always ask for the latest message (it's tiny)
      fetch(FILE, { cache: "no-cache" }).then(function (res) {
         return res.ok ? res.json() : null;
      }).then(function (note) {
         if (!note || typeof note.text !== "string" || !note.text.trim()) {
            return;
         }

         note.id = String(note.id || note.text);

         if (!seen(note.id)) {
            show(note);
         }
      }).catch(function () {
         // no file or offline - no banner
      });
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
