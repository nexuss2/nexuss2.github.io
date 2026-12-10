// settings page: hold a card for a moment, then drag it anywhere (any column) to move it.
// where everything goes is saved (nexusSettingsLayout), and "reset layout" puts it back.
(function () {
   const KEY = "nexusSettingsLayout";
   const HOLD = 300; // ms to hold before the card lifts
   const SLOP = 8; // px you can wobble while holding
   const grid = document.querySelector(".settings-grid");
   if (!grid) return;

   const stacks = Array.from(grid.querySelectorAll(":scope > .settings-stack"));
   const cards = function () { return Array.from(grid.querySelectorAll(".settings-stack > .settings-card")); };
   const nameOf = function (card) {
      const heading = card.querySelector("h2");
      return heading ? heading.textContent.trim().toLowerCase() : "";
   };

   // the starting layout, for "reset layout"
   const original = cards().map(function (card) { return { card: card, stack: card.parentElement }; });

   const style = document.createElement("style");
   style.textContent = `
      .settings-card.card-lifted {
         position: fixed !important;
         z-index: 1000;
         margin: 0 !important;
         pointer-events: none;
         opacity: 0.92;
         box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
      }
      .card-spot {
         border: 2px dashed #2a2a2a;
         border-radius: 12px;
         box-sizing: border-box;
      }
      body.cards-dragging, body.cards-dragging * { cursor: grabbing !important; user-select: none !important; }
      .layout-note { margin-top: 6px; font-size: 0.8rem; color: #6a6a6a; }
      .layout-note button {
         border: 0; background: none; padding: 0; color: #6a6a6a; font: inherit;
         text-decoration: underline; cursor: pointer;
      }
      .layout-note button:hover { color: #fff; }
   `;
   document.head.appendChild(style);

   // ---------- saving and loading ----------

   function save() {
      const layout = stacks.map(function (stack) {
         return Array.from(stack.querySelectorAll(":scope > .settings-card")).map(nameOf);
      });
      try { localStorage.setItem(KEY, JSON.stringify(layout)); } catch (error) {}
   }

   function load() {
      let layout = null;
      try { layout = JSON.parse(localStorage.getItem(KEY)); } catch (error) {}
      if (!Array.isArray(layout)) return;
      const byName = {};
      cards().forEach(function (card) { byName[nameOf(card)] = card; });
      layout.forEach(function (names, i) {
         const stack = stacks[i];
         if (!stack || !Array.isArray(names)) return;
         names.forEach(function (name) {
            const card = byName[name];
            if (card) {
               stack.appendChild(card);
               delete byName[name];
            }
         });
      });
      // cards added since the layout was saved stay in their usual column, at the bottom
      Object.keys(byName).forEach(function (name) {
         const home = original.find(function (o) { return o.card === byName[name]; });
         if (home) home.stack.appendChild(byName[name]);
      });
   }

   function reset() {
      original.forEach(function (o) { o.stack.appendChild(o.card); });
      try { localStorage.removeItem(KEY); } catch (error) {}
   }

   load();

   // a little note under the page title
   const header = document.querySelector(".settings-page header, main header, [role='banner']");
   const note = document.createElement("p");
   note.className = "layout-note";
   note.innerHTML = 'hold a card to move it &middot; <button type="button">reset layout</button>';
   note.querySelector("button").addEventListener("click", reset);
   if (header) header.appendChild(note);
   else grid.before(note);

   // ---------- dragging ----------

   let holdTimer = 0;
   let start = null; // where the press began
   let drag = null; // { card, spot, dx, dy, x, y }
   let scrollLoop = 0;

   function interactive(target) {
      return !!target.closest("input, button, select, textarea, a, label, [contenteditable], .nx-select, .nx-select-button, .nx-select-list");
   }

   function lift(card, x, y) {
      const rect = card.getBoundingClientRect();
      const spot = document.createElement("div");
      spot.className = "card-spot";
      spot.style.height = rect.height + "px";
      card.before(spot);
      card.classList.add("card-lifted");
      card.style.width = rect.width + "px";
      card.style.left = rect.left + "px";
      card.style.top = rect.top + "px";
      document.body.classList.add("cards-dragging");
      drag = { card: card, spot: spot, dx: x - rect.left, dy: y - rect.top, x: x, y: y };
      scrollLoop = requestAnimationFrame(autoScroll);
   }

   // move the empty spot to where the card would land
   function place(x, y) {
      drag.card.style.left = x - drag.dx + "px";
      drag.card.style.top = y - drag.dy + "px";
      const under = document.elementFromPoint(x, y);
      if (!under) return;
      const card = under.closest(".settings-stack > .settings-card");
      if (card && card !== drag.card) {
         const rect = card.getBoundingClientRect();
         if (y < rect.top + rect.height / 2) card.before(drag.spot);
         else card.after(drag.spot);
         return;
      }
      // empty space in a column (under its last card): drop at the bottom of it
      const stack = under.closest(".settings-stack") || stacks.find(function (s) {
         const rect = s.getBoundingClientRect();
         return x >= rect.left && x <= rect.right;
      });
      if (stack && !under.closest(".card-spot")) {
         const last = Array.from(stack.querySelectorAll(":scope > .settings-card:not(.card-lifted)")).pop();
         if (!last || y > last.getBoundingClientRect().bottom) stack.appendChild(drag.spot);
      }
   }

   // drag near the top / bottom edge to scroll the page
   function autoScroll() {
      if (!drag) return;
      const edge = 70;
      let speed = 0;
      if (drag.y < edge) speed = -Math.ceil((edge - drag.y) / 5);
      else if (drag.y > window.innerHeight - edge) speed = Math.ceil((drag.y - (window.innerHeight - edge)) / 5);
      if (speed) {
         window.scrollBy(0, speed);
         place(drag.x, drag.y);
      }
      scrollLoop = requestAnimationFrame(autoScroll);
   }

   function drop(keep) {
      cancelAnimationFrame(scrollLoop);
      const d = drag;
      drag = null;
      document.body.classList.remove("cards-dragging");
      d.card.classList.remove("card-lifted");
      d.card.style.width = d.card.style.left = d.card.style.top = "";
      if (keep) d.spot.replaceWith(d.card);
      else d.spot.remove();
      if (keep) save();
   }

   function clearHold() {
      clearTimeout(holdTimer);
      start = null;
   }

   grid.addEventListener("pointerdown", function (event) {
      if (drag || event.button !== 0) return;
      const card = event.target.closest(".settings-stack > .settings-card");
      if (!card || interactive(event.target)) return;
      start = { x: event.clientX, y: event.clientY, card: card };
      holdTimer = setTimeout(function () {
         if (start) lift(start.card, start.x, start.y);
         start = null;
      }, HOLD);
   });

   window.addEventListener("pointermove", function (event) {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLOP) clearHold();
      if (start) { start.x = event.clientX; start.y = event.clientY; }
      if (!drag) return;
      drag.x = event.clientX;
      drag.y = event.clientY;
      place(event.clientX, event.clientY);
   });

   window.addEventListener("pointerup", function () {
      clearHold();
      if (drag) drop(true);
   });
   window.addEventListener("pointercancel", function () {
      clearHold();
      if (drag) drop(true);
   });
   window.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && drag) drop(false); // put it back where it was
   });

   // phones: once a card is lifted, moving your finger drags it instead of scrolling
   window.addEventListener("touchmove", function (event) {
      if (drag) event.preventDefault();
   }, { passive: false });
})();
