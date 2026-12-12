// controller mode: a big-picture, couch-style nexus (settings > controller > controller mode).
// off unless the user turns it on. runs on index.html and reaches into the page frame.
// the d-pad moves between things, A picks, B goes back, LB / RB switch page.
(function () {
   "use strict";
   if (localStorage.getItem("nexusControllerMode") !== "true") return;
   if (window.top !== window) return;

   const NAMES = { "": "home", "g.html": "games", "a.html": "apps", "movies.html": "movies", "music.html": "music", "settings.html": "settings" };
   const BAR = 86;
   const HINTS = 0;
   const GREEN = "#76b900";

   // ---------- looks (main page): the nexus nav box moves to the top, with names ----------
   const css = `
      html.pad-ui.pad-ui .nexus-nav {
         top: 14px !important; bottom: auto !important; left: 50% !important; right: auto !important;
         transform: translateX(-50%) !important; flex-direction: row !important;
      }
      html.pad-ui .nexus-nav .nav-item { width: auto !important; padding: 0 14px; gap: 8px; font: 600 14px "Poppins", Arial, sans-serif; }
      html.pad-ui .nav-reveal-edge { display: none !important; }
      html.pad-ui.pad-ui #page-frame { top: ${BAR}px !important; left: 0 !important; width: 100vw !important; height: calc(100vh - ${BAR}px) !important; }
      html.pad-ui #nexus-announcement { top: ${BAR + 10}px !important; }
      .pad-hints {
         position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; display: flex; gap: 16px; padding: 10px 14px;
         border-radius: 10px; background: #080808; border: 2px solid #141414;
         color: #8a8a8a; font: 500 13px "Poppins", Arial, sans-serif; pointer-events: none;
      }
      .pad-hints span { white-space: nowrap; }
      .pad-hints b { color: #fff; font-weight: 700; margin-right: 5px; }
      @media (max-width: 820px) { html.pad-ui .nexus-nav .pad-label { display: none; } .pad-hints { display: none; } }
   ` + PICK_CSS();

   // ---------- looks (pages inside the frame) ----------
   function PICK_CSS() {
      return `
         .pad-pick { outline: none !important; box-shadow: 0 0 0 4px #fff !important; position: relative; z-index: 5; }
         .game-button.pad-pick { transform: scale(1.06); }
         input.pad-pick, textarea.pad-pick { box-shadow: none !important; outline: 3px solid #fff !important; outline-offset: 0; }
         html.pad-driving, html.pad-driving * { cursor: none !important; }
      `;
   }
   const frameCss = PICK_CSS() + `
      body { padding-bottom: 40px !important; }
      #gameGrid .game-button { width: 180px !important; height: 180px !important; flex: 0 0 180px !important; margin-bottom: 30px; }
      #gameGrid .pad-name {
         position: absolute; left: 0; right: 0; top: calc(100% + 8px); text-align: center;
         font: 500 13px "Poppins", Arial, sans-serif; color: #8a8a8a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none;
      }
      label.switch-row.pad-pick { border-radius: 10px; }

      /* ---------- games home (same style as the movies page) ---------- */
      body.pad-launcher { padding: 0 !important; margin: 0 !important; }
      body.pad-launcher > :not(.pad-launch):not(script):not(style):not(link):not(canvas):not([id*=particle]):not([class*=particle]) { display: none !important; }
      .pad-launch { position: relative; z-index: 1; padding: 10px 0 60px; color: #fff; }
      .pad-hero {
         position: relative; display: flex; align-items: flex-end; min-height: min(52vh, 460px); margin: 0 4vw 34px;
         border-radius: 14px; overflow: hidden; background: #0b0b0b;
      }
      .pad-hero-art {
         position: absolute; top: 0; right: 0; height: 100%; aspect-ratio: 1; object-fit: cover;
         -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 55%); mask-image: linear-gradient(90deg, transparent 0%, #000 55%);
      }
      .pad-hero.wide .pad-hero-art { left: 0; width: 100%; height: 100%; aspect-ratio: auto; -webkit-mask-image: none; mask-image: none; }
      .pad-hero.wide::after {
         content: ""; position: absolute; inset: 0; z-index: 1;
         background: linear-gradient(90deg, rgba(0, 0, 0, .88) 0%, rgba(0, 0, 0, .55) 40%, rgba(0, 0, 0, 0) 75%);
      }
      .pad-hero::before { content: ""; position: absolute; inset: 0; z-index: 1; background: linear-gradient(0deg, rgba(0, 0, 0, .55) 0%, rgba(0, 0, 0, 0) 40%); }
      .pad-hero-body { position: relative; z-index: 2; max-width: 560px; padding: 0 0 44px 44px; }
      .pad-hero-tag { margin: 0 0 10px; font: 700 .78rem "Poppins", Arial, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: rgba(255, 255, 255, .75); }
      .pad-hero h2 { margin: 0 0 12px; font: 800 clamp(1.9rem, 4vw, 3.2rem)/1.05 "Poppins", Arial, sans-serif; }
      .pad-hero-meta { margin: 0 0 20px; font: 600 .9rem "Poppins", Arial, sans-serif; color: rgba(255, 255, 255, .8); }
      .pad-buttons { display: flex; gap: 10px; flex-wrap: wrap; }
      .pad-btn {
         display: inline-flex; align-items: center; gap: 9px; height: 44px; padding: 0 22px;
         border: 0; border-radius: 8px; font: 700 .95rem "Poppins", Arial, sans-serif; cursor: pointer;
      }
      .pad-btn.play { background: #fff; color: #000; }
      .pad-btn.info { background: rgba(110, 110, 110, .55); color: #fff; }
      .pad-btn.pad-pick { box-shadow: 0 0 0 3px #fff, 0 0 0 6px #000 !important; }
      .pad-row { margin: 0 0 30px; }
      .pad-row h3 { margin: 0 4vw 0; font: 700 1.15rem "Poppins", Arial, sans-serif; color: #fff; text-align: left; }
      .pad-row h3 small { margin-left: 8px; color: rgba(255, 255, 255, .5); font-size: .8rem; font-weight: 600; }
      .pad-track { display: flex; gap: 8px; overflow-x: auto; overflow-y: hidden; padding: 12px 4vw; scroll-padding: 0 4vw; scrollbar-width: none; }
      .pad-track::-webkit-scrollbar { display: none; }
      .pad-card {
         position: relative; flex: 0 0 auto; width: 180px; height: 180px; padding: 0; border: 0; border-radius: 6px; overflow: hidden;
         background: #111; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease;
      }
      .pad-card img { display: block; width: 100%; height: 100%; object-fit: cover; }
      .pad-card span {
         position: absolute; left: 0; right: 0; bottom: 0; padding: 26px 10px 8px; text-align: left;
         background: linear-gradient(0deg, rgba(0, 0, 0, .85), rgba(0, 0, 0, 0));
         color: #fff; font: 700 .85rem "Poppins", Arial, sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .pad-card.pad-pick, .pad-card:hover { transform: scale(1.06); z-index: 2; box-shadow: 0 0 0 4px #fff, 0 14px 32px rgba(0, 0, 0, .4) !important; }
      @media (max-width: 760px) {
         .pad-hero { min-height: 300px; }
         .pad-hero-body { padding: 0 0 24px 22px; }
         .pad-card { width: 130px; height: 130px; }
      }
   `;

   const root = document.documentElement;
   root.classList.add("pad-ui");
   const style = document.createElement("style");
   style.textContent = css;
   document.head.appendChild(style);

   function frameName(path) {
      const file = (path || "").split("?")[0].split("/").pop();
      return NAMES[file] !== undefined ? NAMES[file] : null;
   }

   function build() {
      document.querySelectorAll(".nexus-nav .nav-item").forEach(function (item) {
         if (item.querySelector(".pad-label")) return;
         const name = item.classList.contains("frame-link") ? frameName(item.getAttribute("data-frame")) : "home";
         if (!name) return;
         const label = document.createElement("span");
         label.className = "pad-label";
         label.textContent = name;
         item.appendChild(label);
      });
      const hints = document.createElement("div");
      hints.className = "pad-hints";
      hints.innerHTML = "<span><b>A</b>select</span><span><b>B</b>back</span><span><b>LB RB</b>pages</span>";
      document.body.appendChild(hints);
   }
   if (document.body) build();
   else document.addEventListener("DOMContentLoaded", build);

   // ---------- the page frame ----------
   function frame() { return document.getElementById("page-frame"); }
   function frameDoc() {
      const f = frame();
      if (!f || !document.body.classList.contains("frame-open")) return null;
      try { return f.contentDocument; } catch (error) { return null; }
   }
   function framePath() {
      const doc = frameDoc();
      try { return doc ? doc.location.pathname : ""; } catch (error) { return ""; }
   }
   function inGame() { return /\/(iframe|pframe)\.html$/.test(framePath()); }
   function ownControls() { return /\/pages\/m\/movies\.html$/.test(framePath()); }

   function dress(doc) {
      if (!doc || !doc.head || doc.getElementById("pad-ui-style")) return;
      const s = doc.createElement("style");
      s.id = "pad-ui-style";
      s.textContent = frameCss;
      doc.head.appendChild(s);
      doc.documentElement.classList.add("pad-ui");
      names(doc);
      launcher(doc);
      new MutationObserver(function () { names(doc); launcher(doc); }).observe(doc.body, { childList: true, subtree: true });
   }
   function names(doc) {
      doc.querySelectorAll("#gameGrid .game-button:not(.random-game)").forEach(function (tile) {
         if (tile.querySelector(".pad-name")) return;
         const img = tile.querySelector("img");
         if (!img || !img.alt) return;
         const name = doc.createElement("span");
         name.className = "pad-name";
         name.textContent = img.alt;
         tile.appendChild(name);
      });
   }
   // ---------- games home (games page): a featured game, then rows - like the movies page ----------
   const TYPES = [["game", "web games"], ["webport", "webports"], ["emulated", "emulated"], ["proxied", "proxied"]];
   const TYPE_LABEL = { game: "web game", webport: "webport", emulated: "emulated", proxied: "proxied" };

   function launcher(doc) {
      if (!/\/pages\/g\.html$/.test(doc.location.pathname) || doc.querySelector(".pad-launch")) return;
      const tiles = Array.prototype.slice.call(doc.querySelectorAll("#gameGrid .game-button:not(.random-game)"));
      if (tiles.length < 5) return;
      const games = tiles.map(function (tile) {
         const img = tile.querySelector("img");
         return { tile: tile, name: img ? img.alt : "", img: img ? img.getAttribute("src") : "", type: tile.dataset.type || "game", url: tile.dataset.url || "", banner: tile.dataset.banner || "" };
      }).filter(function (g) { return g.name; });

      function el(tag, cls, text) {
         const node = doc.createElement(tag);
         if (cls) node.className = cls;
         if (text) node.textContent = text;
         return node;
      }
      function play(game) {
         const link = game.tile.querySelector("a");
         if (link) link.click();
      }
      function randomGame() { return games[Math.floor(Math.random() * games.length)]; }
      const bannered = games.filter(function (g) { return g.banner; });
      function randomFeatured() {
         const pool = bannered.length ? bannered : games;
         return pool[Math.floor(Math.random() * pool.length)];
      }
      function card(game, onPick) {
         const button = el("button", "pad-card");
         button.type = "button";
         const img = el("img");
         img.src = game.img;
         img.alt = "";
         img.loading = "lazy";
         button.append(img, el("span", "", game.name));
         button.addEventListener("click", function () { (onPick || play)(game); });
         return button;
      }
      function row(title, list, extra) {
         const section = el("section", "pad-row");
         const heading = el("h3", "", title);
         heading.appendChild(el("small", "", String(list.length)));
         const track = el("div", "pad-track");
         if (extra) track.appendChild(extra);
         list.forEach(function (g) { track.appendChild(card(g)); });
         section.append(heading, track);
         return section;
      }

      const wrap = el("div", "pad-launch");
      // featured game
      const hero = el("section", "pad-hero");
      const heroArt = el("img", "pad-hero-art");
      heroArt.alt = "";
      const body = el("div", "pad-hero-body");
      const tag = el("p", "pad-hero-tag");
      const name = el("h2");
      const meta = el("p", "pad-hero-meta");
      const buttons = el("div", "pad-buttons");
      const playButton = el("button", "pad-btn play");
      playButton.innerHTML = '<i class="fa-solid fa-play"></i> play';
      const otherButton = el("button", "pad-btn info");
      otherButton.innerHTML = '<i class="fa-solid fa-shuffle"></i> another game';
      playButton.type = otherButton.type = "button";
      buttons.append(playButton, otherButton);
      body.append(tag, name, meta, buttons);
      hero.append(heroArt, body);
      let featured = null;
      function feature(game) {
         featured = game;
         heroArt.src = game.banner || game.img;
         hero.classList.toggle("wide", !!game.banner);
         tag.textContent = "featured " + (TYPE_LABEL[game.type] || "game");
         name.textContent = game.name;
         const sameType = games.filter(function (g) { return g.type === game.type; }).length;
         meta.textContent = "one of " + sameType + " " + (TYPES.find(function (t) { return t[0] === game.type; }) || ["", "games"])[1] + " on nexus";
      }
      feature(randomFeatured());
      playButton.addEventListener("click", function () { play(featured); });
      otherButton.addEventListener("click", function () {
         let next = randomFeatured();
         if (bannered.length > 1) while (next === featured) next = randomFeatured();
         feature(next);
      });
      wrap.appendChild(hero);

      // rows
      const rows = el("div");
      let recent = [];
      try { recent = JSON.parse(localStorage.getItem("nexusRecentlyPlayed") || "[]"); } catch (error) {}
      if (Array.isArray(recent) && recent.length) {
         const played = [];
         recent.forEach(function (entry) {
            const url = entry && (entry.url || entry.href);
            const game = games.find(function (g) { return g.url === url; });
            if (game && played.indexOf(game) === -1) played.push(game);
         });
         if (played.length) rows.appendChild(row("continue playing", played.slice(0, 12)));
      }
      const random = card({ name: "Random game", img: "/storage/images/random.svg" }, function () { play(randomGame()); });
      TYPES.forEach(function (type, i) {
         const list = games.filter(function (g) { return g.type === type[0]; });
         if (list.length) rows.appendChild(row(type[1], list, i === 0 ? random : null));
      });
      wrap.appendChild(rows);

      doc.body.appendChild(wrap);
      doc.body.classList.add("pad-launcher");
   }

   function watchFrame() {
      const f = frame();
      if (!f) return;
      f.addEventListener("load", function () { picked = null; try { dress(f.contentDocument); } catch (error) {} });
      try { if (f.contentDocument && f.contentDocument.readyState !== "loading") dress(f.contentDocument); } catch (error) {}
   }
   if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchFrame);
   else watchFrame();

   // controller mode starts on the games
   function openGames() {
      setTimeout(function () {
         if (document.body.classList.contains("frame-open")) return;
         const games = document.querySelector('.nexus-nav .nav-item[data-frame*="g.html"]');
         if (games) games.click();
      }, 150);
   }
   if (document.readyState === "complete") openGames();
   else window.addEventListener("load", openGames);

   // ---------- d-pad ----------
   const FRAME_PICKABLE = "a[href], button, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, [tabindex]:not([tabindex='-1']), label.switch-row, label.mvs-item, .game-button";
   let picked = null;

   function shown(node) {
      if (node.closest("[hidden], [aria-hidden='true']")) return false;
      const r = node.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return false;
      const view = node.ownerDocument.defaultView;
      const cs = view.getComputedStyle(node);
      return cs.visibility !== "hidden" && cs.opacity !== "0";
   }

   // every pickable thing, with its box in main-page coordinates
   function candidates() {
      const out = [];
      document.querySelectorAll(".nexus-nav .nav-item").forEach(function (n) { if (shown(n)) out.push({ node: n, box: n.getBoundingClientRect() }); });
      const doc = frameDoc();
      if (!doc) {
         document.querySelectorAll("#home-screen input:not([type=hidden]), #home-screen button, #home-screen a[href]").forEach(function (n) {
            if (shown(n)) out.push({ node: n, box: n.getBoundingClientRect() });
         });
         return out;
      }
      const off = frame().getBoundingClientRect();
      const height = doc.defaultView.innerHeight;
      doc.querySelectorAll(FRAME_PICKABLE).forEach(function (n) {
         if (n.closest(".game-button") && !n.classList.contains("game-button")) return; // the tile, not its link
         if (n.matches("label.switch-row *, label.mvs-item *")) return;
         if (n.closest("body.pad-launcher") && !n.closest(".pad-launch")) return; // the hidden normal page
         if (!shown(n)) return;
         const r = n.getBoundingClientRect();
         // things far off screen inside the frame still count, so long lists keep scrolling
         if (r.bottom < -height * 3 || r.top > height * 4) return;
         out.push({ node: n, box: { left: r.left + off.left, top: r.top + off.top, right: r.right + off.left, bottom: r.bottom + off.top, width: r.width, height: r.height } });
      });
      return out;
   }

   function driving(on) {
      root.classList.toggle("pad-driving", on);
      const doc = frameDoc();
      if (doc) doc.documentElement.classList.toggle("pad-driving", on);
   }

   function pick(node) {
      if (picked && picked.isConnected) picked.classList.remove("pad-pick");
      picked = node;
      if (!node) { driving(false); return; }
      driving(true);
      node.classList.add("pad-pick");
      // don't type into a search bar just by landing on it (that opens its suggestions). A does that
      const doc = node.ownerDocument;
      const active = doc.activeElement;
      if (active && active !== node && active.matches && active.matches("input, textarea")) active.blur();
      if (!node.matches("input, textarea")) { try { node.focus({ preventScroll: true }); } catch (error) {} }
      if (node.ownerDocument !== document) node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
      try { if (window.nexusHideControllerCursor) window.nexusHideControllerCursor(); } catch (error) {}
   }

   function move(dir) {
      const list = candidates();
      if (!list.length) return;
      const current = list.find(function (c) { return c.node === picked; });
      if (!current) {
         // start on the first thing in the page (not the nav)
         const inPage = list.filter(function (c) { return !c.node.closest(".nexus-nav"); });
         const onScreen = inPage.find(function (c) { return c.box.top >= BAR && c.box.top < window.innerHeight - HINTS; });
         pick((onScreen || inPage[0] || list[0]).node);
         return;
      }
      const from = current.box;
      const fx = from.left + from.width / 2;
      const fy = from.top + from.height / 2;
      let best = null;
      let bestScore = Infinity;
      list.forEach(function (c) {
         if (c === current) return;
         const r = c.box;
         const dx = r.left + r.width / 2 - fx;
         const dy = r.top + r.height / 2 - fy;
         let main, side;
         if (dir === "left") { main = -dx; side = dy; }
         else if (dir === "right") { main = dx; side = dy; }
         else if (dir === "up") { main = -dy; side = dx; }
         else { main = dy; side = dx; }
         if (main <= 4) return;
         const sideways = dir === "left" || dir === "right";
         if (sideways && (r.bottom < from.top - 20 || r.top > from.bottom + 20)) return;
         const score = main + Math.abs(side) * (sideways ? 6 : 0.7);
         if (score < bestScore) { bestScore = score; best = c; }
      });
      if (best) pick(best.node);
   }

   function press() {
      if (!picked || !picked.isConnected) return;
      if (picked.matches("input, textarea")) { picked.focus(); return; }
      const target = picked.classList.contains("game-button") ? picked.querySelector("a") || picked : picked;
      target.click();
   }

   function back() {
      const doc = frameDoc() || document;
      const active = doc.activeElement;
      if (active && active.matches && active.matches("input, textarea")) { active.blur(); return; }
      const esc = { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true };
      doc.dispatchEvent(new KeyboardEvent("keydown", esc));
      if (doc.body) doc.body.dispatchEvent(new KeyboardEvent("keydown", esc));
   }

   function switchPage(step) {
      const items = Array.prototype.slice.call(document.querySelectorAll(".nexus-nav .nav-item"));
      if (!items.length) return;
      let at = items.findIndex(function (i) { return i.classList.contains("active"); });
      if (at < 0) at = 0;
      const next = items[(at + step + items.length) % items.length];
      next.click();
      pick(null);
   }

   // the mouse takes over: drop the ring
   function mouse(event) {
      if (picked && Math.abs(event.movementX) + Math.abs(event.movementY) > 2) pick(null);
   }
   document.addEventListener("mousemove", mouse);
   function hookFrameMouse() {
      const f = frame();
      if (!f) return;
      f.addEventListener("load", function () {
         try { f.contentWindow.addEventListener("mousemove", mouse); } catch (error) {}
      });
   }
   if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hookFrameMouse);
   else hookFrameMouse();

   const held = {};
   function pads() {
      let list = [];
      try { list = list.concat(Array.prototype.slice.call(navigator.getGamepads() || [])); } catch (error) {}
      const f = frame();
      try { if (f && f.contentWindow) list = list.concat(Array.prototype.slice.call(f.contentWindow.navigator.getGamepads() || [])); } catch (error) {}
      return list.filter(function (p) { return p && p.connected; }).sort(function (a, b) { return b.timestamp - a.timestamp; });
   }

   function loop(now) {
      const pad = pads()[0];
      if (pad && !document.hidden) {
         const swap = localStorage.getItem("nexusPadSwapAB") === "true";
         const button = function (index, action, repeat) {
            const down = !!(pad.buttons[index] && pad.buttons[index].pressed);
            const state = held[index];
            if (down && !state) { held[index] = { next: now + 380 }; action(); }
            else if (down && repeat && now >= state.next) { state.next = now + 110; action(); }
            else if (!down) delete held[index];
         };
         if (inGame()) {
            // in a game the buttons belong to the game. view + menu together leaves it
            const view = pad.buttons[8] && pad.buttons[8].pressed;
            const menu = pad.buttons[9] && pad.buttons[9].pressed;
            button(99, function () {}, false);
            if (view && menu && !held.quit) {
               held.quit = true;
               const games = document.querySelector('.nexus-nav .nav-item[data-frame*="g.html"]');
               if (games) games.click();
            } else if (!view || !menu) delete held.quit;
         } else {
            button(4, function () { switchPage(-1); }, false);
            button(5, function () { switchPage(1); }, false);
            if (!ownControls()) {
               button(12, function () { move("up"); }, true);
               button(13, function () { move("down"); }, true);
               button(14, function () { move("left"); }, true);
               button(15, function () { move("right"); }, true);
               button(swap ? 1 : 0, press, false);
               button(swap ? 0 : 1, back, false);
            }
         }
      }
      requestAnimationFrame(loop);
   }
   requestAnimationFrame(loop);

   // keyboard does the same in controller mode: arrows move, enter picks, escape goes back
   const ARROWS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
   function keys(event) {
      if (inGame() || ownControls() || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      const typing = target && target.matches && target.matches("input, textarea, select, [contenteditable='true']");
      const dir = ARROWS[event.key];
      if (dir) {
         if (typing) return;
         event.preventDefault();
         move(dir);
      } else if (event.key === "Enter" && picked && !typing) {
         event.preventDefault();
         press();
      } else if (event.key === "Escape" && typing) {
         target.blur();
      }
   }
   document.addEventListener("keydown", keys, true);
   function hookFrameKeys() {
      const f = frame();
      if (!f) return;
      f.addEventListener("load", function () {
         try { f.contentWindow.addEventListener("keydown", keys, true); } catch (error) {}
      });
   }
   if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hookFrameKeys);
   else hookFrameKeys();

   // let pages (or a test) drive it with keys too: window.nexusPadMove("down")
   window.nexusPadMove = move;
   window.nexusPadPress = press;
   window.nexusPadBack = back;
   window.nexusPadSwitch = switchPage;
})();
