// low wifi mode (settings > low wifi mode)
// uses less data on slow or limited wifi by:
//  - loading game and app pictures only when you scroll to them (g.html, a.html)
//  - skipping the minecraft theme's 3d background (about 1.2 MB of three.js plus big panorama images)
//  - using small album covers on the music page (music.js)
//  - optional: turning itself on when the browser reports a slow connection or data saver,
//    and back off when the connection gets better (chrome, edge and android only)
// games themselves are never touched.
(function () {
   const LOW_KEY = "nexusLowWifiMode";
   const AUTO_KEY = "nexusLowWifiAuto";
   const BY_NETWORK_KEY = "nexusLowWifiByNetwork";

   function read(key) {
      try {
         return localStorage.getItem(key);
      } catch (error) {
         return null;
      }
   }

   function write(key, value) {
      try {
         if (value === null) {
            localStorage.removeItem(key);
         } else {
            localStorage.setItem(key, value);
         }
      } catch (error) {
         // storage blocked, nothing to save
      }
   }

   function isOn() {
      return read(LOW_KEY) === "true";
   }

   function connection() {
      return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
   }

   // true / false when the browser can tell, null when it can't
   function isSlow() {
      const conn = connection();

      if (!conn) {
         return null;
      }

      // anything under "4g" is slow (3g is roughly under 0.7 mbps)
      return Boolean(conn.saveData) || ["slow-2g", "2g", "3g"].indexOf(conn.effectiveType) !== -1;
   }

   function applyClass() {
      document.documentElement.classList.toggle("nexus-lowwifi", isOn());
   }

   function notify() {
      window.dispatchEvent(new CustomEvent("nexus-lowwifi-change"));
   }

   function setLowWifi(enabled, byNetwork) {
      if (enabled === isOn()) {
         return;
      }

      write(LOW_KEY, enabled ? "true" : "false");
      write(BY_NETWORK_KEY, enabled && byNetwork ? "true" : null);

      applyClass();

      // storage events only reach the other pages, so update this one by hand
      if (window.applyNexusTheme) {
         window.applyNexusTheme();
      }

      notify();
   }

   // connection watch - only in the top nexus tab, so frames don't all do it at once
   function checkConnection() {
      if (read(AUTO_KEY) !== "true") {
         return;
      }

      const slow = isSlow();

      if (slow === true && !isOn()) {
         setLowWifi(true, true);
      } else if (slow === false && isOn() && read(BY_NETWORK_KEY) === "true") {
         setLowWifi(false);
      }
   }

   applyClass();

   if (window.top === window) {
      const conn = connection();

      if (conn && conn.addEventListener) {
         conn.addEventListener("change", checkConnection);
      }

      checkConnection();
   }

   window.addEventListener("storage", function (event) {
      if (event.key === LOW_KEY) {
         applyClass();
         notify();
      }
   });

   window.nexusSetLowWifi = setLowWifi;
   window.nexusIsLowWifi = isOn;
   window.nexusCheckConnection = checkConnection;
   window.nexusConnection = connection;
}());
