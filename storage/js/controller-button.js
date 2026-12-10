// game player (iframe.html / pframe.html): a controller button in the toolbar.
// click it to see if a controller is connected, which kind it is, and a live view of
// its buttons and sticks - handy for checking it works before playing.
// uses the browser's own gamepad support; games get the controller through allow="gamepad".
// the settings page uses it too: its "test controller" button (#padTestButton) opens the same panel.
(function () {
   const controls = document.querySelector(".frame-controls");
   const testButton = document.getElementById("padTestButton");
   if ((!controls && !testButton) || !navigator.getGamepads) return;

   const style = document.createElement("style");
   style.textContent = `
      #controller-button { position: relative; }
      #controller-button .pad-dot {
         position: absolute; top: 7px; right: 7px; width: 7px; height: 7px;
         border-radius: 50%; background: #4ade80; display: none;
      }
      #controller-button.connected .pad-dot { display: block; }

      .pad-panel {
         position: fixed; z-index: 2147483000; width: min(400px, calc(100vw - 32px)); box-sizing: border-box;
         padding: 22px 40px 20px 16px; border: 0; border-radius: 8px;
         background: #141414; color: #fff; font-family: "Quicksand", "Poppins", Arial, sans-serif;
         box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
         opacity: 0; pointer-events: none;
      }
      /* no animation: just shows and hides */
      .pad-panel.show { opacity: 1; transform: none; pointer-events: auto; }
      .pad-panel .pad-close {
         position: absolute; top: 10px; right: 12px; padding: 2px 4px; border: 0;
         background: none; color: rgba(255, 255, 255, .85); font-size: 13px; cursor: pointer;
      }
      .pad-panel .pad-close:hover { color: #fff; }
      .pad-title { margin: 0 0 4px; font-size: 13.5px; font-weight: 700; }
      .pad-sub { margin: 0; color: rgba(255, 255, 255, .8); font-size: 12px; font-weight: 600; }

      .pad-keys {
         display: flex; align-items: center; gap: 8px; margin-top: 12px;
         color: rgba(255, 255, 255, .8); font-size: 12px; font-weight: 600; cursor: pointer;
      }
      .pad-keys input { margin: 0; accent-color: #fff; cursor: pointer; }
      .pad-view { display: none; margin-top: 12px; }
      .pad-panel.has-pad .pad-view { display: block; }
      .pad-top { display: block; width: 100%; height: auto; margin-bottom: 6px; }
      .pad-top .k { fill: #2a2a2a; }
      .pad-top .tfill { fill: #fff; }
      .pad-top .on .k { fill: #fff; }
      .pad-top .lbl { font: 700 10px Arial, sans-serif; text-anchor: middle; dominant-baseline: central; fill: #9a9a9a; }
      .pad-top .on .lbl { fill: #111; }
      .pad-art svg { display: block; width: 100%; height: auto; max-height: 230px; }
      .pad-art [data-b].on { filter: brightness(2.6); }
      .pad-art .dp { fill: #fff; opacity: 0; }
      .pad-art .dp.on { opacity: .85; filter: none; }
   `;
   document.head.appendChild(style);

   // ---------- the toolbar button ----------
   let button = testButton;
   if (controls) {
      button = document.createElement("button");
      button.type = "button";
      button.id = "controller-button";
      button.setAttribute("aria-label", "controller");
      button.title = "controller";
      button.innerHTML = '<i class="fa-solid fa-gamepad"></i><span class="pad-dot"></span>';
      controls.appendChild(button);
   }

   // ---------- the panel ----------
   const panel = document.createElement("div");
   panel.className = "pad-panel";
   panel.innerHTML =
      '<button class="pad-close" type="button" aria-label="close">&#x2715;</button>' +
      '<p class="pad-title"></p><p class="pad-sub"></p>' +
      '<label class="pad-keys"><input type="checkbox"> works in every game (presses its keys for you)</label>' +
      '<div class="pad-view"></div>';
   document.body.appendChild(panel);

   const title = panel.querySelector(".pad-title");
   const keysToggle = panel.querySelector(".pad-keys input");
   // settings has its own switch for this
   if (!controls) panel.querySelector(".pad-keys").remove();
   keysToggle.checked = !window.nexusControllerKeys || window.nexusControllerKeys.enabled();
   keysToggle.addEventListener("change", function () {
      if (window.nexusControllerKeys) window.nexusControllerKeys.set(keysToggle.checked);
   });
   const sub = panel.querySelector(".pad-sub");

   // which kind of controller, from the name the browser gives it
   function kind(pad) {
      const id = pad.id.toLowerCase();
      // xbox first: its name also says "wireless controller". sony's say vendor 054c
      if (/xbox|xinput|045e/.test(id)) return "xbox controller";
      if (/054c|playstation|dualsense|dualshock/.test(id)) return "playstation controller";
      if (/057e|nintendo|pro controller|joy-con/.test(id)) return "switch controller";
      return "controller";
   }

   // ---------- drawings of each controller ----------
   // from the Gamepad Asset Pack by AL2009man (MIT, see storage/images/controllers/LICENSE.txt),
   // cut down to a flat front view with no logos. in each one, parts with data-b light up when
   // that button is pressed and data-s sticks move; bumpers and triggers sit in a strip above
   const ART = new URL("../images/controllers/", document.currentScript.src).href;
   const NAMES = {
      xbox: ["LB", "RB", "LT", "RT"], ps4: ["L1", "R1", "L2", "R2"], ps5: ["L1", "R1", "L2", "R2"],
      pro: ["L", "R", "ZL", "ZR"], joy: ["L", "R", "ZL", "ZR"],
   };
   const art = {};

   // trigger: a key that fills from the bottom as it's squeezed
   function trigger(index, x, y, w, h, text) {
      return '<rect class="k" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6"/>' +
         '<rect class="tfill" data-t="' + index + '" data-bottom="' + (y + h) + '" data-max="' + h + '" x="' + x + '" y="' + (y + h) + '" width="' + w + '" height="0" rx="6"/>' +
         '<text class="lbl" x="' + (x + w / 2) + '" y="' + (y + h / 2 + 0.5) + '" style="mix-blend-mode: difference; fill: #9a9a9a">' + text + "</text>";
   }

   function bumper(index, x, y, w, h, text) {
      return '<g data-b="' + index + '"><rect class="k" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + h / 2 + '"/>' +
         '<text class="lbl" x="' + (x + w / 2) + '" y="' + (y + h / 2 + 0.5) + '">' + text + "</text></g>";
   }

   function shoulders(type) {
      const n = NAMES[type];
      return '<svg class="pad-top" viewBox="0 0 360 22" aria-hidden="true">' +
         trigger(6, 20, 1, 70, 20, n[2]) + bumper(4, 98, 1, 70, 20, n[0]) +
         bumper(5, 192, 1, 70, 20, n[1]) + trigger(7, 270, 1, 70, 20, n[3]) + "</svg>";
   }

   // which drawing to show
   function model(pad) {
      const id = pad.id.toLowerCase();
      if (/xbox|xinput|045e/.test(id)) return "xbox";
      if (/dualshock|05c4|09cc|0ba0/.test(id)) return "ps4";
      if (/054c|playstation|dualsense/.test(id)) return "ps5";
      if (/joy-con|2006|2007|200e/.test(id)) return "joy";
      if (/057e|nintendo|pro controller/.test(id)) return "pro";
      return "xbox";
   }

   const view = panel.querySelector(".pad-view");
   let drawn = "";
   function showDrawing(pad) {
      const type = model(pad);
      if (type === drawn) return;
      drawn = type;
      view.innerHTML = shoulders(type) + '<div class="pad-art"></div>';
      const put = function () {
         if (drawn !== type) return;
         view.querySelector(".pad-art").innerHTML = art[type];
         if (panel.classList.contains("show")) place();
      };
      if (art[type]) return put();
      fetch(ART + type + ".svg?v=2").then(function (r) { return r.text(); }).then(function (text) {
         art[type] = text;
         put();
      }).catch(function () { drawn = ""; });
   }

   function firstPad() {
      return Array.from(navigator.getGamepads()).find(function (pad) { return pad && pad.connected; }) || null;
   }

   function updateText(pad) {
      button.classList.toggle("connected", !!pad);
      const had = panel.classList.contains("has-pad");
      panel.classList.toggle("has-pad", !!pad);
      if (had !== !!pad && panel.classList.contains("show")) place();
      if (pad) {
         title.textContent = kind(pad) + " connected";
         const n = NAMES[model(pad)];
         sub.textContent = "press buttons to test it, " + n[2] + " + " + n[3] + " to close";
      } else {
         title.textContent = "connect a controller";
         sub.textContent = "plug it in or pair it, then press any button";
      }
   }

   // live view while the panel is open
   let loop = null;
   function draw() {
      const pad = firstPad();
      updateText(pad);
      if (pad) {
         // LT + RT together closes the panel
         const held = function (i) { const b = pad.buttons[i]; return !!(b && (b.pressed || b.value > 0.5)); };
         if (held(6) && held(7)) return close();
         showDrawing(pad);
         view.querySelectorAll("[data-b]").forEach(function (el) {
            const b = pad.buttons[+el.dataset.b];
            el.classList.toggle("on", !!(b && (b.pressed || b.value > 0.5)));
         });
         view.querySelectorAll("[data-t]").forEach(function (el) {
            const b = pad.buttons[+el.dataset.t];
            const h = Math.round((b ? b.value : 0) * +el.dataset.max);
            el.setAttribute("y", +el.dataset.bottom - h);
            el.setAttribute("height", h);
         });
         view.querySelectorAll("[data-s]").forEach(function (el) {
            const s = +el.dataset.s;
            const x = pad.axes[s * 2] || 0;
            const y = pad.axes[s * 2 + 1] || 0;
            // data-r is in the drawing's own units; the stick may sit inside a scaled group
            if (!el.dataset.k) {
               const m = el.ownerSVGElement.getScreenCTM().inverse().multiply(el.getScreenCTM());
               el.dataset.k = Math.hypot(m.a, m.b) || 1;
            }
            const r = +el.dataset.r / +el.dataset.k;
            el.querySelector(".thumb-move").setAttribute("transform", "translate(" + (x * r).toFixed(1) + " " + (y * r).toFixed(1) + ")");
         });
      }
      loop = requestAnimationFrame(draw);
   }

   // in the middle of the game, like a notice over it
   // in the middle of the page
   function place() {
      panel.style.left = Math.max(8, (window.innerWidth - panel.offsetWidth) / 2) + "px";
      panel.style.top = Math.max(8, (window.innerHeight - panel.offsetHeight) / 2) + "px";
      panel.style.bottom = "auto";
   }

   function open() {
      place();
      panel.classList.add("show");
      if (!loop) draw();
   }

   function close() {
      panel.classList.remove("show");
      cancelAnimationFrame(loop);
      loop = null;
   }

   button.addEventListener("click", function (event) {
      event.stopPropagation();
      panel.classList.contains("show") ? close() : open();
   });
   panel.querySelector(".pad-close").addEventListener("click", close);
   panel.addEventListener("click", function (event) { event.stopPropagation(); });
   document.addEventListener("click", close);
   window.addEventListener("resize", function () { if (panel.classList.contains("show")) place(); });

   // the green dot on the button follows plugging in / unplugging
   window.addEventListener("gamepadconnected", function () { updateText(firstPad()); });
   window.addEventListener("gamepaddisconnected", function () { updateText(firstPad()); });
   updateText(firstPad());
})();
