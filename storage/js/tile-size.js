// nexus: settings > tile size - small, medium (default) or large game / app / music tiles
// load in <head> so the tiles are the right size from the start
(function () {
   const KEY = "nexusTileSize";
   const SIZES = ["small", "medium", "large"];

   function apply() {
      let size = "medium";

      try {
         size = localStorage.getItem(KEY) || "medium";
      } catch (error) {
         // ignore
      }

      SIZES.forEach(function (name) {
         document.documentElement.classList.toggle("tiles-" + name, name === size);
      });
   }

   apply();

   // changed in settings while this page is open
   window.addEventListener("storage", function (event) {
      if (event.key === KEY) {
         apply();
      }
   });
}());
