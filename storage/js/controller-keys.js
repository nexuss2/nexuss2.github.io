// game player (iframe.html / pframe.html): makes a controller work in every game by
// pressing the game's keyboard keys for you. most web games only listen for keys, so this
// is what makes a controller "just work".
//   d-pad / left stick -> arrow keys     A -> space      X -> s        B -> backspace
//   Y, shoulders, triggers -> shift      start -> enter  select -> esc
// it can be switched off in the controller panel (for games that already read controllers).
// it also works on its own: put it in any game's page (even one on another site, like the
// R2 games) and it presses that page's keys itself.
(function () {
   if (!navigator.getGamepads || window.nexusControllerKeys) return;
   const frame = document.getElementById("game-frame");
   // on its own inside a game that the nexus player can already reach - the player does it
   if (!frame && window !== window.top) {
      try { if (window.parent.nexusControllerKeys) return; } catch (error) {}
   }

   const KEY = "nexusControllerKeys"; // "false" = off

   const K = {
      up: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
      down: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
      left: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
      right: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
      space: { key: " ", code: "Space", keyCode: 32 },
      s: { key: "s", code: "KeyS", keyCode: 83 },
      back: { key: "Backspace", code: "Backspace", keyCode: 8 },
      shift: { key: "Shift", code: "ShiftLeft", keyCode: 16 },
      enter: { key: "Enter", code: "Enter", keyCode: 13 },
      esc: { key: "Escape", code: "Escape", keyCode: 27 },
      r: { key: "r", code: "KeyR", keyCode: 82 },
      c: { key: "c", code: "KeyC", keyCode: 67 },
   };

   // standard controller layout button numbers -> key
   const BUTTONS = { 0: "space", 1: "back", 2: "s", 3: "shift", 4: "shift", 5: "shift", 6: "shift", 7: "shift",
      8: "esc", 9: "enter", 12: "up", 13: "down", 14: "left", 15: "right" };
   // games that want their own buttons (picked by the game's address)
   const GAMES = [
      // polytrack: A / RT gas, B / LT brake, X restart, Y camera, start pause
      { match: /\/polytrack/i, buttons: { 0: "up", 7: "up", 1: "down", 6: "down", 2: "r", 3: "c",
         8: "esc", 9: "esc", 12: "up", 13: "down", 14: "left", 15: "right" } },
   ];
   // settings > controller: how far the stick moves before it counts, and swapping A / B and X / Y
   let DEAD = 0.5;
   let swapAB = false;
   function readSettings() {
      try {
         const dead = parseFloat(localStorage.getItem("nexusPadDeadzone"));
         DEAD = dead >= 0.1 && dead <= 0.9 ? dead : 0.5;
         swapAB = localStorage.getItem("nexusPadSwapAB") === "true";
      } catch (error) {}
   }
   readSettings();
   window.addEventListener("storage", readSettings);

   function buttons() {
      let where = location.pathname;
      try { if (frame) where = new URL(frame.src, location.href).pathname; } catch (error) {}
      const game = GAMES.find(function (g) { return g.match.test(where); });
      return game ? game.buttons : BUTTONS;
   }

   function enabled() {
      try { return localStorage.getItem(KEY) !== "false"; } catch (error) { return true; }
   }

   // the document the player is actually using: follow focused frames down while they're ours
   function target() {
      let doc = document;
      if (frame) {
         try { doc = frame.contentDocument; } catch (error) { return null; }
      }
      for (let i = 0; doc && i < 6; i++) {
         const active = doc.activeElement;
         if (active && active.tagName === "IFRAME") {
            let inner = null;
            try { inner = active.contentDocument; } catch (error) {}
            if (!inner) break; // another site - can't reach inside
            doc = inner;
         } else {
            break;
         }
      }
      return doc;
   }

   function send(type, name) {
      const doc = target();
      if (!doc) return; // a game on another site - its own page has to handle controllers
      const info = K[name];
      const view = doc.defaultView;
      const event = new view.KeyboardEvent(type, {
         key: info.key, code: info.code, bubbles: true, cancelable: true, composed: true,
         shiftKey: name === "shift" ? type === "keydown" : held.has("shift"),
      });
      // older games (and emscripten ones like rayman) read keyCode / which
      Object.defineProperty(event, "keyCode", { get: function () { return info.keyCode; } });
      Object.defineProperty(event, "which", { get: function () { return info.keyCode; } });
      const el = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : (doc.querySelector("canvas") || doc.body || doc);
      (el || doc).dispatchEvent(event);
   }

   const held = new Set();

   function wanted(pad) {
      const want = new Set();
      const map = buttons();
      Object.keys(map).forEach(function (i) {
         // nintendo layout: A <-> B and X <-> Y
         const SWAP = { "0": 1, "1": 0, "2": 3, "3": 2 };
         const b = pad.buttons[swapAB && SWAP[i] !== undefined ? SWAP[i] : i];
         if (b && (b.pressed || b.value > 0.3)) want.add(map[i]);
      });
      const x = pad.axes[0] || 0;
      const y = pad.axes[1] || 0;
      if (x < -DEAD) want.add("left");
      if (x > DEAD) want.add("right");
      if (y < -DEAD) want.add("up");
      if (y > DEAD) want.add("down");
      return want;
   }

   // keys the nexus player passed in (chrome only gives controller input to the focused frame,
   // so when the player has focus it reads the controller and hands the presses down)
   const remote = new Set();
   let local = new Set();
   let lastSent = "";

   function sync() {
      const want = new Set(enabled() ? local : []);
      remote.forEach(function (name) { want.add(name); });
      held.forEach(function (name) {
         if (!want.has(name)) { held.delete(name); send("keyup", name); }
      });
      want.forEach(function (name) {
         if (!held.has(name)) { held.add(name); send("keydown", name); }
      });
   }

   function releaseAll() {
      local = new Set();
      remote.clear();
      if (frame && lastSent) {
         lastSent = "";
         try { frame.contentWindow.postMessage({ nexusPadKeys: [] }, "*"); } catch (error) {}
      }
      held.forEach(function (name) { send("keyup", name); });
      held.clear();
   }

   function tick() {
      const pad = Array.from(navigator.getGamepads()).find(function (p) { return p && p.connected; });
      const want = pad && enabled() ? wanted(pad) : new Set();
      if (frame && !target()) {
         // a game we can't reach into (another site, or an isolated one like rayman origins):
         // hand the presses down for its own copy of this script to press
         const list = Array.from(want).sort().join(",");
         if (list !== lastSent) {
            lastSent = list;
            try { frame.contentWindow.postMessage({ nexusPadKeys: Array.from(want) }, "*"); } catch (error) {}
         }
      } else {
         local = want;
         sync();
      }
      requestAnimationFrame(tick);
   }

   window.addEventListener("message", function (event) {
      if (event.source !== window.parent || window.parent === window) return;
      const keys = event.data && event.data.nexusPadKeys;
      if (!Array.isArray(keys)) return;
      remote.clear();
      keys.forEach(function (name) { if (Object.prototype.hasOwnProperty.call(K, name)) remote.add(name); });
      sync();
   });

   // only start once a controller shows up, so nothing runs for keyboard players
   let started = false;
   function start() {
      if (started) return;
      started = true;
      requestAnimationFrame(tick);
   }
   window.addEventListener("gamepadconnected", start);
   if (Array.from(navigator.getGamepads()).some(Boolean)) start();
   window.addEventListener("blur", releaseAll);

   window.nexusControllerKeys = {
      enabled: enabled,
      set: function (on) {
         try { localStorage.setItem(KEY, on ? "true" : "false"); } catch (error) {}
         if (!on) releaseAll();
      },
   };
})();
