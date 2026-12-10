// main nexus page (index.html): night mode. at night everything (the home page, every page in
// the frame, games too) gets dimmer and warmer, easier on the eyes in the dark.
// settings > night mode: off by default, on/off (nexusNightMode = "on"), when it starts and ends
// (nexusNightStart / nexusNightEnd, hours 0-23, 11pm to 5am by default) and how strong
// it is (nexusNightStrength, 10-70, 35 by default).
(function () {
   const layer = document.createElement("div");
   layer.id = "night-mode";
   layer.setAttribute("aria-hidden", "true");
   // a dark, slightly orange sheet over the whole screen - clicks go straight through it
   layer.style.cssText = "position:fixed;inset:0;z-index:2147483646;pointer-events:none;display:none;";

   function read(key) {
      try { return localStorage.getItem(key); } catch (error) { return null; }
   }

   function hour(key, fallback) {
      const value = parseInt(read(key), 10);
      return value >= 0 && value <= 23 ? value : fallback;
   }

   function settings() {
      const strength = parseInt(read("nexusNightStrength"), 10);
      return {
         on: read("nexusNightMode") === "on", // off until you turn it on in settings
         start: hour("nexusNightStart", 23),
         end: hour("nexusNightEnd", 5),
         strength: strength >= 10 && strength <= 70 ? strength : 35,
      };
   }

   // is it night right now? (works across midnight, like 11pm to 5am)
   function isNight(s) {
      const now = new Date().getHours();
      if (s.start === s.end) return true; // same hour both ends = all day
      return s.start < s.end ? now >= s.start && now < s.end : now >= s.start || now < s.end;
   }

   function update() {
      if (!layer.isConnected && document.body) document.body.appendChild(layer);
      const s = settings();
      layer.style.background = "rgba(35,15,0," + s.strength / 100 + ")";
      layer.style.display = s.on && isNight(s) ? "block" : "none";
   }

   window.nexusNightMode = { update: update, isNight: function () { return isNight(settings()); } };

   if (document.body) update();
   else document.addEventListener("DOMContentLoaded", update);
   setInterval(update, 60 * 1000);
   window.addEventListener("storage", function (event) {
      if (event.key && event.key.indexOf("nexusNight") === 0) update();
   });
})();
