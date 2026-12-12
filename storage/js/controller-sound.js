// when a controller is plugged in or unplugged: a short chime (rising / falling) and a
// small popup in the same style as the controller test panel. shows instantly, fades out after 3s.
(function () {
   if (window.__controllerSound) return;
   window.__controllerSound = true;

   // ---------- sound ----------
   var ctx = null;

   function note(freq, start, length) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + length + 0.05);
   }

   function chime(first, second) {
      try {
         ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
         if (ctx.state === "suspended") ctx.resume();
         var t = ctx.currentTime + 0.02;
         note(first, t, 0.18);
         note(second, t + 0.12, 0.28);
      } catch (e) {}
   }

   // ---------- popup ----------
   var toast = null, title = null, sub = null, timer = null;

   function build() {
      if (toast) return;
      var style = document.createElement("style");
      style.textContent =
         ".pad-toast{position:fixed;top:16px;right:16px;z-index:2147483001;width:min(300px,calc(100vw - 32px));box-sizing:border-box;" +
         "padding:14px 40px 14px 16px;border-radius:8px;background:#141414;color:#fff;" +
         "font-family:\"Quicksand\",\"Poppins\",Arial,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.35);display:none}" +
         ".pad-toast.show{display:block;transition:opacity .4s ease}" +
         ".pad-toast.fading{opacity:0}" +
         ".pad-toast .pad-toast-close{position:absolute;top:10px;right:12px;padding:2px 4px;border:0;background:none;" +
         "color:rgba(255,255,255,.85);font-size:13px;cursor:pointer}" +
         ".pad-toast .pad-toast-close:hover{color:#fff}" +
         ".pad-toast-title{margin:0 0 4px;font-size:13.5px;font-weight:700}" +
         ".pad-toast-sub{margin:0;color:rgba(255,255,255,.8);font-size:12px;font-weight:600}";
      document.head.appendChild(style);

      toast = document.createElement("div");
      toast.className = "pad-toast";
      toast.setAttribute("role", "status");
      toast.innerHTML =
         '<button class="pad-toast-close" type="button" aria-label="close">&#x2715;</button>' +
         '<p class="pad-toast-title"></p><p class="pad-toast-sub"></p>';
      document.body.appendChild(toast);
      title = toast.querySelector(".pad-toast-title");
      sub = toast.querySelector(".pad-toast-sub");
      toast.querySelector(".pad-toast-close").addEventListener("click", hide);
   }

   // the ✕ hides it straight away; the timer fades it out
   function hide() {
      clearTimeout(timer);
      if (toast) toast.classList.remove("show", "fading");
   }

   function fadeOut() {
      toast.classList.add("fading");
      timer = setTimeout(hide, 400);
   }

   function kind(pad) {
      var id = ((pad && pad.id) || "").toLowerCase();
      if (/xbox|xinput|045e/.test(id)) return "xbox controller";
      if (/054c|playstation|dualsense|dualshock/.test(id)) return "playstation controller";
      if (/057e|nintendo|pro controller|joy-con/.test(id)) return "switch controller";
      return "controller";
   }

   function show(heading, text) {
      if (!document.body) return;
      build();
      title.textContent = heading;
      sub.textContent = text;
      clearTimeout(timer);
      toast.classList.remove("fading");
      toast.classList.add("show");
      timer = setTimeout(fadeOut, 3000);
   }

   window.addEventListener("gamepadconnected", function (event) {
      chime(660, 990);
      show(kind(event.gamepad) + " connected", "ready to play");
   });

   window.addEventListener("gamepaddisconnected", function (event) {
      chime(990, 660);
      show(kind(event.gamepad) + " disconnected", "plug it back in or pair it again");
   });
})();
