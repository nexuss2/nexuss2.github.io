// nexus: adds a "pick a server" dropdown above phosphur's wisp server box (settings > connection)
// edit WISP_SERVERS to add real servers - an entry with an empty url shows as a disabled placeholder
(function () {
   // the list lives in /storage/js/wisp-servers.js (shared with the automatic fallback)
   const WISP_SERVERS = (window.nexusWisp && window.nexusWisp.servers) || [
      { name: "server 1 (default)", url: "wss://truffled.lol/wisp/" },
      { name: "server 2", url: "wss://crypto-college.cc/wisp/" },
      { name: "server 3", url: "wss://anura.pro/wisp/" },
      { name: "server 4", url: "wss://gointospace.app/wisp/" },
      { name: "server 5", url: "wss://wisp.metallic.eu.org/" }
   ];

   const SELECT_ID = "nexus-wisp-preset";

   const STYLE = `
      #${SELECT_ID} {
         width: 100%;
         height: var(--control-height, 36px);
         margin: 0 0 var(--space-2, 8px);
         padding: 0 var(--space-3, 12px);
         border: 1px solid var(--border-strong, #ffffff61);
         border-radius: var(--radius-md, 10px);
         background: var(--field, #ffffff0d);
         color: var(--text, #ededed);
         font: inherit;
         font-size: var(--text-sm, .8125rem);
         box-sizing: border-box;
         cursor: pointer;
      }

      #${SELECT_ID} option {
         background: #141414;
         color: #ededed;
      }

      #${SELECT_ID} option:disabled {
         color: #777;
      }
   `;

   function addStyle() {
      if (document.getElementById(SELECT_ID + "-style")) {
         return;
      }

      const style = document.createElement("style");
      style.id = SELECT_ID + "-style";
      style.textContent = STYLE;
      document.head.appendChild(style);
   }

   function currentUrl(input) {
      // an empty box means phosphur uses the default server
      return input.value.trim() || WISP_SERVERS[0].url;
   }

   function syncSelect(select, input) {
      const url = currentUrl(input);
      const match = WISP_SERVERS.findIndex(function (server) {
         return server.url && server.url === url;
      });

      // a backup server from nexus's hidden list: never show its address
      const backup = match < 0 && window.nexusWisp && window.nexusWisp.isBackup && window.nexusWisp.isBackup(url);
      select.value = match >= 0 ? String(match) : backup ? "backup" : "custom";
      const row = input.closest(".inline");
      if (row) row.style.display = backup ? "none" : "";
   }

   function build(input) {
      const row = input.closest(".inline");

      if (!row || document.getElementById(SELECT_ID)) {
         return;
      }

      addStyle();

      const select = document.createElement("select");
      select.id = SELECT_ID;
      select.setAttribute("aria-label", "Choose a wisp server");

      WISP_SERVERS.forEach(function (server, index) {
         const option = document.createElement("option");
         option.value = String(index);
         option.textContent = server.name;
         option.disabled = !server.url;
         select.appendChild(option);
      });

      const custom = document.createElement("option");
      custom.value = "custom";
      custom.textContent = "custom (type below)";
      select.appendChild(custom);

      const backup = document.createElement("option");
      backup.value = "backup";
      backup.textContent = (window.nexusWisp && window.nexusWisp.backupName) || "server ???";
      backup.hidden = true;
      select.appendChild(backup);

      row.parentNode.insertBefore(select, row);
      syncSelect(select, input);

      select.addEventListener("change", function () {
         if (select.value === "custom") {
            row.style.display = "";
            input.value = "";
            input.focus();
            return;
         }

         const server = WISP_SERVERS[Number(select.value)];

         if (!server || !server.url) {
            return;
         }

         // fill phosphur's own box, then press its save button so its checks run
         input.value = server.url;
         input.dispatchEvent(new Event("input", { bubbles: true }));

         const save = row.querySelector("button.primary");
         if (save) {
            save.click();
         }
      });

      input.addEventListener("input", function () {
         syncSelect(select, input);
      });
   }

   // the settings page is drawn by phosphur, so wait for the box to appear
   const observer = new MutationObserver(function () {
      const input = document.getElementById("wisp");

      if (input) {
         build(input);
      }
   });

   function start() {
      observer.observe(document.body, { childList: true, subtree: true });

      const input = document.getElementById("wisp");
      if (input) {
         build(input);
      }
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
