// controller cursor: move a cursor around nexus with a controller.
//   left stick -> move the cursor     A -> click     right stick -> scroll
// runs on the main page (index.html) and reaches into the page frame, so it works on every
// nexus page. it switches itself off while a game is open (the controller plays the game
// then) and while the "test controller" panel is open. the real mouse hides it again.
(function () {
   if (!navigator.getGamepads || window.__controllerCursor) return;
   window.__controllerCursor = true;

   const DEAD = 0.2;
   const SPEED = 900; // px per second at full tilt
   const SCROLL = 1400;

   function read(key) {
      try { return localStorage.getItem(key); } catch (e) { return null; }
   }

   // ---------- cursor pictures (same ones cursor.js uses) ----------
   function clean(v) {
      return String(v || "").replace(/\\/g, "/").replace(/^https?:\/\/[^/]+/i, "");
   }
   const ARROW = "data:image/svg+xml," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
      '<path d="M3 2l15 11-6.5 1 4 7.5-3 1.5-4-7.5L3 20z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/></svg>');

   function pictures() {
      if (read("nexusCustomCursor") === "false") return { normal: ARROW, pointer: ARROW };
      const normal = clean(read("nexusCursorDefault")) || "/storage/icons/cursor/cursor.png";
      let pointer = clean(read("nexusCursorPointer"));
      if (!pointer || (pointer === "/storage/icons/cursor/pointer.png" && normal !== "/storage/icons/cursor/cursor.png")) {
         const parts = normal.split("/");
         parts.pop();
         pointer = parts.length > 1 ? parts.join("/") + "/pointer.png" : "/storage/icons/cursor/pointer.png";
      }
      return { normal: normal, pointer: pointer };
   }

   // ---------- the cursor ----------
   const dot = document.createElement("img");
   dot.alt = "";
   dot.setAttribute("aria-hidden", "true");
   dot.style.cssText = "position:fixed;left:0;top:0;width:32px;height:32px;object-fit:contain;object-position:0 0;" +
      "z-index:2147483646;pointer-events:none;display:none;";
   let x = innerWidth / 2;
   let y = innerHeight / 2;
   let shown = false;
   let pics = pictures();
   let current = "";

   function place() {
      dot.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
   }

   function setPicture(src) {
      if (src !== current) {
         current = src;
         dot.src = src;
      }
   }

   function show() {
      if (shown) return;
      shown = true;
      pics = pictures();
      if (!dot.isConnected) document.body.appendChild(dot);
      dot.style.display = "block";
      place();
   }

   function hide() {
      if (!shown) return;
      shown = false;
      dot.style.display = "none";
   }

   // pages with their own d-pad controls (the movies page) can hide it, or check if it is out
   window.nexusHideControllerCursor = function () { hide(); };
   window.nexusControllerCursorShown = function () { return shown; };

   // the real mouse takes over again
   addEventListener("mousemove", function (e) {
      if (e.isTrusted) hide();
   }, true);

   // ---------- what's under the cursor (looks inside the page frame) ----------
   function frameDoc() {
      const frame = document.getElementById("page-frame");
      try { return frame && frame.contentDocument ? { frame: frame, doc: frame.contentDocument } : null; } catch (e) { return null; }
   }

   function target() {
      let el = document.elementFromPoint(x, y);
      let px = x, py = y, doc = document;
      // step into same-site frames, so the click lands on the real button
      while (el && el.tagName === "IFRAME") {
         let inner;
         try { inner = el.contentDocument; } catch (e) { inner = null; }
         if (!inner) break;
         const r = el.getBoundingClientRect();
         px -= r.left;
         py -= r.top;
         doc = inner;
         const next = inner.elementFromPoint(px, py);
         if (!next || next === el) break;
         el = next;
      }
      return { el: el, x: px, y: py, doc: doc };
   }

   const CLICKABLE = "a[href], button, input, select, textarea, label, summary, [role='button'], [onclick], [tabindex]:not([tabindex='-1']), .game-button, .nx-select-button, .nx-select-option";

   function clickable(el) {
      return el && el.closest ? el.closest(CLICKABLE) : null;
   }

   // ---------- is it allowed right now? ----------
   function paused() {
      const f = frameDoc();
      if (!f) return false;
      let path = "";
      try { path = f.frame.contentWindow.location.pathname; } catch (e) {}
      // a game is open - the controller is for the game
      if (/\/pages\/(iframe|pframe)\.html$/i.test(path)) return true;
      // the controller test panel is open
      if (f.doc.querySelector(".pad-panel.show")) return true;
      return false;
   }

   // ---------- click ----------
   function click() {
      const hit = target();
      const el = hit.el;
      if (!el) return;
      const win = hit.doc.defaultView || window;
      const opts = { bubbles: true, cancelable: true, view: win, clientX: hit.x, clientY: hit.y, button: 0 };
      try {
         el.dispatchEvent(new win.PointerEvent("pointerdown", opts));
         el.dispatchEvent(new win.MouseEvent("mousedown", opts));
         el.dispatchEvent(new win.PointerEvent("pointerup", opts));
         el.dispatchEvent(new win.MouseEvent("mouseup", opts));
      } catch (e) {}
      const real = clickable(el) || el;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(real.tagName) && typeof real.focus === "function") real.focus();
      if (typeof real.click === "function") real.click();
      else real.dispatchEvent(new win.MouseEvent("click", opts));
   }

   // ---------- scroll ----------
   function scroll(dx, dy) {
      const hit = target();
      let el = hit.el;
      // the nearest part of the page that can scroll
      while (el && el !== hit.doc.documentElement) {
         const s = (hit.doc.defaultView || window).getComputedStyle(el);
         if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight) break;
         el = el.parentElement;
      }
      const box = el && el !== hit.doc.documentElement ? el : (hit.doc.scrollingElement || hit.doc.documentElement);
      box.scrollBy(dx, dy);
   }

   // chrome only hands a controller to the page that saw a button pressed - and when you're
   // clicking around, that's usually the page inside the frame, not this one. so look in both.
   function padsOf(win) {
      try { return Array.prototype.slice.call(win.navigator.getGamepads() || []); } catch (e) { return []; }
   }

   function findPad() {
      let list = padsOf(window);
      const f = frameDoc();
      if (f) list = list.concat(padsOf(f.frame.contentWindow));
      let best = null;
      list.forEach(function (p) {
         if (!p || !p.connected) return;
         if (!best || p.timestamp > best.timestamp) best = p;
      });
      return best;
   }

   // ---------- loop ----------
   let last = performance.now();
   let aWasDown = false;

   function axis(v) {
      if (Math.abs(v) < DEAD) return 0;
      const s = (Math.abs(v) - DEAD) / (1 - DEAD);
      return Math.sign(v) * s * s; // slow near the middle, fast at the edge
   }

   function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const pad = findPad();

      if (!pad || paused()) {
         hide();
         aWasDown = pad ? !!(pad.buttons[0] && pad.buttons[0].pressed) : false;
         requestAnimationFrame(loop);
         return;
      }

      const mx = axis(pad.axes[0] || 0);
      const my = axis(pad.axes[1] || 0);
      const sx = axis(pad.axes[2] || 0);
      const sy = axis(pad.axes[3] || 0);
      const swap = read("nexusPadSwapAB") === "true";
      const aButton = pad.buttons[swap ? 1 : 0];
      const aDown = !!(aButton && aButton.pressed);

      if (mx || my) {
         show();
         x = Math.max(0, Math.min(innerWidth - 2, x + mx * SPEED * dt));
         y = Math.max(0, Math.min(innerHeight - 2, y + my * SPEED * dt));
         place();
      }

      if (shown) {
         if (sx || sy) scroll(sx * SCROLL * dt, sy * SCROLL * dt);
         if (aDown && !aWasDown) click();
         setPicture(clickable(target().el) ? pics.pointer : pics.normal);
      }

      aWasDown = aDown;
      requestAnimationFrame(loop);
   }

   requestAnimationFrame(loop);
})();
