// home page: a small notice when no proxy server is working.
// wisp-servers.js already switches to another server when one fails, so this
// only shows up when every server in the list is down.
(function () {
   if (window.top !== window) return;

   const STYLE = `
      #proxy-warning {
         position: fixed;
         left: 50%;
         z-index: 59;
         display: flex;
         align-items: center;
         gap: 12px;
         max-width: calc(100vw - 32px);
         padding: 10px 10px 10px 16px;
         border: 2px solid #141414;
         border-radius: 14px;
         background: #080808;
         box-sizing: border-box;
         color: #d0d0d0;
         font-family: "Quicksand", Arial, sans-serif;
         font-size: 0.9rem;
         font-weight: 700;
         transform: translateX(-50%);
         animation: proxy-warning-in 0.3s ease;
      }

      #proxy-warning .dot {
         width: 8px;
         height: 8px;
         border-radius: 50%;
         background: #f87171;
         flex-shrink: 0;
      }

      #proxy-warning button {
         padding: 5px 12px;
         border: 1px solid rgba(255, 255, 255, 0.14);
         border-radius: 9px;
         background: rgba(255, 255, 255, 0.05);
         color: #fff;
         font: inherit;
         font-size: 0.82rem;
         cursor: pointer;
      }

      #proxy-warning button[data-close] {
         width: 28px;
         padding: 5px 0;
         border-color: transparent;
         background: none;
         color: rgba(255, 255, 255, 0.5);
      }

      body.frame-open #proxy-warning {
         display: none;
      }

      @keyframes proxy-warning-in {
         from { opacity: 0; }
         to { opacity: 1; }
      }
   `;

   function show() {
      if (document.getElementById("proxy-warning")) return;

      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);

      const bar = document.createElement("div");
      bar.id = "proxy-warning";
      // sit under the announcement if there is one
      bar.style.top = document.getElementById("nexus-announcement") ? "72px" : "16px";
      bar.innerHTML =
         '<span class="dot"></span>' +
         '<span>the proxy is down right now - games still work</span>' +
         '<button type="button" data-close aria-label="close">&#x2715;</button>';

      bar.querySelector("[data-close]").addEventListener("click", function () {
         bar.remove();
      });

      document.body.appendChild(bar);
   }

   function run() {
      if (!window.nexusWisp) return;
      // ensure() tries the current server, then every other one - null means none work
      window.nexusWisp.ensure().then(function (working) {
         if (!working) show();
      }).catch(function () {});
   }

   // after the page has settled, so it never slows the first load
   if (document.readyState === "complete") {
      setTimeout(run, 3000);
   } else {
      window.addEventListener("load", function () { setTimeout(run, 3000); });
   }

   window.nexusShowProxyWarning = show;
})();
