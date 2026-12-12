(function () {
   const KEY = "nexusNavPosition";
   const SIDE = 92;

   const style = document.createElement("style");
   style.textContent = `
      @media (min-width: 601px) {
         html.nav-pos-left .nexus-nav,
         html.nav-pos-right .nexus-nav {
            top: 50% !important;
            bottom: auto !important;
            flex-direction: column;
         }

         html.nav-pos-left .nexus-nav {
            left: 20px !important;
            right: auto !important;
            transform: translateY(-50%) !important;
         }

         html.nav-pos-right .nexus-nav {
            left: auto !important;
            right: 20px !important;
            transform: translateY(-50%) !important;
         }

         html.nav-pos-left #page-frame {
            left: ${SIDE}px;
            width: calc(100vw - ${SIDE}px);
         }

         html.nav-pos-right #page-frame {
            left: 0;
            right: auto;
            width: calc(100vw - ${SIDE}px);
         }

         html.nav-pos-left body.nav-autohide #page-frame,
         html.nav-pos-right body.nav-autohide #page-frame {
            left: 0;
            width: 100vw;
         }

         html.nav-pos-left body.nav-autohide.nav-tucked .nexus-nav {
            transform: translate(calc(-100% - 40px), -50%) !important;
         }

         html.nav-pos-right body.nav-autohide.nav-tucked .nexus-nav {
            transform: translate(calc(100% + 40px), -50%) !important;
         }

         html.nav-pos-left .nav-reveal-edge,
         html.nav-pos-right .nav-reveal-edge {
            top: 0;
            bottom: 0;
            width: 14px;
            height: auto;
         }

         html.nav-pos-left .nav-reveal-edge {
            left: 0;
            right: auto;
         }

         html.nav-pos-right .nav-reveal-edge {
            left: auto;
            right: 0;
         }
      }
   `;
   document.head.appendChild(style);

   function position() {
      try {
         const value = localStorage.getItem(KEY);
         return value === "left" || value === "right" ? value : "bottom";
      } catch (error) {
         return "bottom";
      }
   }

   function apply() {
      const value = position();
      const root = document.documentElement;
      root.classList.toggle("nav-pos-left", value === "left");
      root.classList.toggle("nav-pos-right", value === "right");
   }

   apply();

   window.addEventListener("storage", function (event) {
      if (event.key === KEY) {
         apply();
      }
   });
}());
