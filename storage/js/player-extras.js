// extras for the game player (iframe.html / pframe.html):
// a "doesn't work?" button that copies a ready-made report to paste in the discord
(function () {
   const frame = document.getElementById("game-frame");
   const shell = frame && frame.closest(".game-shell");
   const controls = document.querySelector(".frame-controls");

   if (!frame || !shell || !controls) {
      return;
   }

   const DISCORD = "https://discord.com/invite/x5rdRMm48k";
   const proxied = /pframe\.html$/i.test(location.pathname);
   const params = new URLSearchParams(location.search);
   const target = params.get("url") || params.get("p") || "";

   // ---------- which game is this ----------

   function guessName() {
      // a site through the proxy: its address without the www
      if (proxied) {
         try {
            return new URL(/^https?:\/\//i.test(target) ? target : "https://" + target).hostname.replace(/^www\./, "");
         } catch (error) {}
      }
      const path = target.split(/[?#]/)[0].replace(/\/index\.html$/i, "").replace(/\/+$/, "");
      const last = decodeURIComponent(path.split("/").pop() || "game");
      return last.replace(/\.html?$/i, "").replace(/[-_]+/g, " ");
   }

   let gameName = guessName();

   // the name and icon in the bar above the game
   const nameText = document.querySelector(".player-name");
   const iconImage = document.querySelector(".player-icon");

   function showTitle(icon) {
      if (nameText) nameText.textContent = gameName;
      if (iconImage && icon) {
         iconImage.src = icon;
         iconImage.hidden = false;
         iconImage.onerror = function () { iconImage.hidden = true; };
      }
   }
   showTitle();

   function findName(list) {
      if (!Array.isArray(list)) {
         return;
      }
      const match = list.find(function (item) {
         return item && item.url && target && item.url.indexOf(target) !== -1;
      });
      if (match) {
         gameName = match.title || match.alt || gameName;
         showTitle(match.img);
      }
   }

   const style = document.createElement("style");
   style.textContent = `
      .nx-toast {
         position: fixed; left: 50%; top: 20px; z-index: 2147483000;
         transform: translate(-50%, -12px); opacity: 0; pointer-events: none;
         padding: 12px 16px; border-radius: 10px; max-width: calc(100vw - 32px);
         background: #141414; border: 1px solid #2a2a2a; color: #fff;
         font-family: "Poppins", Arial, sans-serif; font-size: 14px;
         box-shadow: 0 18px 38px rgba(0, 0, 0, 0.35);
         transition: opacity 0.2s ease, transform 0.2s ease;
      }
      .nx-toast.show { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
      .nx-toast a { color: #fff; font-weight: 600; }
   `;
   document.head.appendChild(style);

   try {
      findName(JSON.parse(localStorage.getItem("games-cache") || "null"));
   } catch (error) {}
   fetch("/storage/json/" + (proxied ? "apps" : "games") + ".json")
      .then(function (r) { return r.json(); })
      .then(findName)
      .catch(function () {});
   if (proxied) {
      fetch("/storage/json/games.json").then(function (r) { return r.json(); }).then(findName).catch(function () {});
   }

   const started = Date.now();
   let loaded = false;
   frame.addEventListener("load", function () {
      loaded = true;
   });

   // ---------- doesn't work? ----------

   const toast = document.createElement("div");
   toast.className = "nx-toast";
   toast.setAttribute("role", "status");
   document.body.appendChild(toast);
   let toastTimer;

   function showToast(html) {
      toast.innerHTML = html;
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toast.classList.remove("show"); }, 6000);
   }

   // other player buttons (like the screenshot one) use the same toast and game name
   window.nexusPlayer = {
      toast: showToast,
      name: function () { return gameName; },
   };

   function browserName() {
      const ua = navigator.userAgent;
      const match = ua.match(/(Edg|OPR|Firefox|Chrome|Safari)\/(\d+)/);
      const names = { Edg: "Edge", OPR: "Opera" };
      const os = /CrOS/.test(ua) ? "ChromeOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" :
         /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "unknown";
      return (match ? (names[match[1]] || match[1]) + " " + match[2] : "unknown browser") + " on " + os;
   }

   function report() {
      let proxy = "scramjet";
      try {
         proxy = localStorage.getItem("nexusProxy") || proxy;
      } catch (error) {}

      return [
         "**nexus game report**",
         "game: " + gameName,
         "link: " + target,
         "opened: " + (proxied ? "through the proxy (" + proxy + ")" : "normal player"),
         "loaded: " + (loaded ? "yes" : "no, still loading after " + Math.round((Date.now() - started) / 1000) + "s"),
         "browser: " + browserName(),
         "site: " + location.hostname,
         "time: " + new Date().toISOString(),
         "what happened: "
      ].join("\n");
   }

   function copy(textValue) {
      if (navigator.clipboard && window.isSecureContext) {
         return navigator.clipboard.writeText(textValue);
      }
      return new Promise(function (resolve, reject) {
         const area = document.createElement("textarea");
         area.value = textValue;
         area.style.position = "fixed";
         area.style.opacity = "0";
         document.body.appendChild(area);
         area.select();
         const ok = document.execCommand("copy");
         area.remove();
         ok ? resolve() : reject();
      });
   }

   const button = document.createElement("button");
   button.id = "report-button";
   button.type = "button";
   button.setAttribute("aria-label", "doesn't work? report it");
   button.title = "doesn't work? report it";
   button.innerHTML = '<i class="fa-solid fa-flag"></i>';
   controls.appendChild(button);

   button.addEventListener("click", function () {
      copy(report())
         .then(function () {
            showToast('report copied - paste it in our <a href="' + DISCORD + '" target="_blank" rel="noopener">discord</a> and say what went wrong');
         })
         .catch(function () {
            showToast('couldn\'t copy - tell us in our <a href="' + DISCORD + '" target="_blank" rel="noopener">discord</a> which game broke');
         });
   });
}());
