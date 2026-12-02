// nexus: "credits / privacy / links & socials" in the home page's bottom-left corner
// each opens a text-only panel; the page fades and blurs behind it, and fades/unblurs back
// out when closed (click outside, the x, or Escape). the panel only fades - no movement.
// credits come from /storage/json/contributors.json ("alt" = "name - role") plus the proxy
// projects nexus uses, so adding someone to that file adds them here too.
(function () {
   const EXTRA_CREDITS = [
      "phosphur - etcherfx (proxy browser)",
      "scramjet & wisp - mercury workshop"
   ];

   // privacy text - keep it true to what nexus actually loads
   const PRIVACY = [
      "nexus does not require an account. themes, settings and play history stay in this browser.",
      "<b>site traffic:</b> the home page shows google ads, which may use cookies. one of the splash messages looks up your ip address with ipify just to show it back to you. if seasonal themes are on, your rough location (time zone and hemisphere) is looked up from your ip with ipapi once a day to pick the season. picking a language uses google translate. games and websites you open may have their own cookies and privacy rules.",
      "<b>proxy:</b> sites you open through the proxy pass through a wisp server (the one picked in settings). nexus does not keep a browsing history, though whoever runs that server may keep routine request and security logs. the donation goal in links &amp; socials is read from ko-fi through the same server every few minutes."
   ];

   // links panel - donations and nexus's other pages
   const SOL_ADDRESS = "8L38F7DLBDn2ybFvMXkAVx9aScpSwpTRHqtaww3BAmF3";
   const BTC_ADDRESS = "bc1q20gh8x0tr4rk43esc8fk9rwjhmll0w7990gh7c";
   const LTC_ADDRESS = "LhqtziXg3u92KYtHT5uyY6woNtA9iE9JmM";

   // QR codes are drawn by qrcodejs, loaded only when someone taps the qr button
   const QR_LIB = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";

   const COIN_ICONS = "https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/svg/color/";

   // 8L38F7DLBD...ww3BAmF3 -> "8L38F7…BAmF3" (the full address is what gets copied)
   function shortAddress(address) {
      return address.slice(0, 6) + "…" + address.slice(-6);
   }

   // solana: the black badge with the blue-to-purple bars (drawn here, no image to load)
   const SOLANA_ICON =
      '<svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">' +
         '<defs><linearGradient id="nx-sol-grad" x1="6" y1="26" x2="26" y2="6" gradientUnits="userSpaceOnUse">' +
            '<stop offset="0" stop-color="#00c2ff"/><stop offset="1" stop-color="#9945ff"/>' +
         '</linearGradient></defs>' +
         '<circle cx="16" cy="16" r="15.25" fill="#000" stroke="#2e2e2e" stroke-width="1.5"/>' +
         '<g fill="url(#nx-sol-grad)">' +
            '<path d="M10.6 20.4a.7.7 0 0 1 .5-.2h12.3c.3 0 .5.4.3.6l-2.3 2.3a.7.7 0 0 1-.5.2H8.6c-.3 0-.5-.4-.3-.6z"/>' +
            '<path d="M10.6 8.7a.7.7 0 0 1 .5-.2h12.3c.3 0 .5.4.3.6l-2.3 2.3a.7.7 0 0 1-.5.2H8.6c-.3 0-.5-.4-.3-.6z"/>' +
            '<path d="M21.4 14.5a.7.7 0 0 0-.5-.2H8.6c-.3 0-.5.4-.3.6l2.3 2.3c.1.1.3.2.5.2h12.3c.3 0 .5-.4.3-.6z"/>' +
         '</g>' +
      '</svg>';

   // litecoin: the blue badge with the white L
   const LITECOIN_ICON =
      '<svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">' +
         '<circle cx="16" cy="16" r="16" fill="#345d9d"/>' +
         '<path fill="#fff" d="M13.6 7h3.7l-2.1 7.9 2.5-1-.6 2.4-2.5 1-1.3 4.9h8.1l-.8 2.8H8.3l1.8-6.6-2 .8.6-2.4 2-.8z"/>' +
      '</svg>';

   function coinRow(name, icon, address) {
      const logo = icon === "sol"
         ? SOLANA_ICON
         : icon === "ltc"
            ? LITECOIN_ICON
            : '<img src="' + COIN_ICONS + icon + '.svg" alt="" width="22" height="22">';

      // tapping anywhere on the row copies; the qr button opens a code to scan with a phone wallet
      return '<div class="nx-coin" title="tap to copy ' + address + '" data-copy="' + address + '">' +
         logo +
         '<span class="nx-coin-name">' + name + '</span>' +
         '<code class="nx-address">' + shortAddress(address) + '</code>' +
         '<button type="button" class="nx-qr-button" aria-label="show ' + name + ' qr code"><i class="fa-solid fa-qrcode" aria-hidden="true"></i></button>' +
         '<button type="button" class="nx-copy" data-copy="' + address + '">copy</button>' +
      '</div>' +
      '<div class="nx-qr" hidden></div>';
   }

   // socials: one row per link, matching the coin rows - brand badge, name, handle, arrow
   const LINKTREE_ICON =
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="m13.74 5.85 4-4.12 2.33 2.38-4.2 4h5.9v3.31h-5.93l4.23 4.1-2.33 2.34L12 12.1l-5.74 5.77-2.32-2.33 4.22-4.1H2.23V8.12h5.91l-4.2-4 2.32-2.39 4 4.12V0h3.48zm-3.48 10.3h3.48V24h-3.48z"/></svg>';

   function socialRow(kind, icon, name, handle, url) {
      return '<a class="nx-social nx-social-' + kind + '" href="' + url + '" target="_blank" rel="noopener noreferrer">' +
         '<span class="nx-social-icon">' + icon + '</span>' +
         '<span class="nx-coin-name">' + name + '</span>' +
         '<span class="nx-social-handle">' + handle + '</span>' +
         '<i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>' +
      '</a>';
   }

   const LINKS_HTML =
      '<div class="nx-links-grid">' +
      '<div class="nx-links-col">' +
      '<h3>donations</h3>' +
      '<p>nexus is free with no accounts. donations help pay for hosting and the proxy servers.</p>' +
      '<a class="nx-kofi" href="https://ko-fi.com/nexus2" target="_blank" rel="noopener noreferrer">' +
         '<img src="https://storage.ko-fi.com/cdn/cup-border.png" alt="" onerror="this.remove()"> donate on ko-fi' +
      '</a>' +
      '<p class="nx-or">or send crypto</p>' +
      coinRow("solana", "sol", SOL_ADDRESS) +
      coinRow("bitcoin", "btc", BTC_ADDRESS) +
      coinRow("litecoin", "ltc", LTC_ADDRESS) +
      '<p class="nx-network">only send each coin on its own network (SOL on Solana, BTC on Bitcoin, LTC on Litecoin) - anything else is lost.</p>' +

      '</div>' +
      '<div class="nx-links-col">' +
      '<h3>socials</h3>' +
      socialRow("discord", '<i class="fa-brands fa-discord"></i>', "discord", "x5rdRMm48k", "https://discord.com/invite/x5rdRMm48k") +
      socialRow("tiktok", '<i class="fa-brands fa-tiktok"></i>', "tiktok", "@nexus.website", "https://www.tiktok.com/@nexus.website") +
      socialRow("linktree", LINKTREE_ICON, "linktree", "linktr.ee/nexus.2", "https://linktr.ee/nexus.2") +
      // filled in by kofi-goal.js with the live numbers from ko-fi
      '<div id="kofi-goal-slot" hidden>' +
         '<h3>goal</h3>' +
         '<a class="nx-goal" href="https://ko-fi.com/nexus2/goal?g=5" target="_blank" rel="noopener noreferrer">' +
            '<span class="kg-title"></span>' +
            '<span class="kg-bar"><span class="kg-fill"></span></span>' +
            '<span class="kg-text"><b class="kg-percent"></b> <span class="kg-goal"></span></span>' +
         '</a>' +
         '<p class="nx-goal-note">*crypto doesn\'t count towards the goal as it\'s not linked to ko-fi.</p>' +
      '</div>' +
      '</div>' +
      '</div>';

   const STYLE = `
      #corner-links {
         position: fixed;
         left: 18px;
         bottom: 18px;
         z-index: 60;
         display: flex;
         align-items: center;
         gap: 0;
         color: #4a4a4a;
         font-family: "Quicksand", Arial, sans-serif;
         font-size: 0.85rem;
      }

      #corner-links button {
         padding: 6px 2px;
         border: 0;
         background: none;
         color: #757575;
         font: inherit;
         font-weight: 700;
         cursor: pointer;
         transition: color 0.15s ease;
      }

      #corner-links button:hover,
      #corner-links button:focus-visible {
         color: #fff;
      }

      #corner-links button:focus {
         outline: none;
      }

      body.frame-open #corner-links {
         display: none;
      }

      .nx-modal {
         position: fixed;
         inset: 0;
         z-index: 10000;
         display: grid;
         place-items: center;
         padding: 16px;
         background: rgba(0, 0, 0, 0);
         -webkit-backdrop-filter: blur(0px);
         backdrop-filter: blur(0px);
         opacity: 0;
         visibility: hidden;
         transition:
            opacity 0.28s ease,
            background 0.28s ease,
            backdrop-filter 0.28s ease,
            -webkit-backdrop-filter 0.28s ease,
            visibility 0s linear 0.28s;
      }

      .nx-modal.is-open {
         background: rgba(0, 0, 0, 0.45);
         -webkit-backdrop-filter: blur(10px);
         backdrop-filter: blur(10px);
         opacity: 1;
         visibility: visible;
         transition:
            opacity 0.28s ease,
            background 0.28s ease,
            backdrop-filter 0.28s ease,
            -webkit-backdrop-filter 0.28s ease,
            visibility 0s;
      }

      .nx-modal-panel {
         position: relative;
         width: min(460px, 100%);
         max-height: min(86vh, 760px);
         overflow-y: auto;
         scrollbar-width: none;
         padding: 20px 22px;
         border: 1px solid #1e1e1e;
         border-radius: 12px;
         background: #0d0d0d;
         box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
         box-sizing: border-box;
         font-family: "Quicksand", Arial, sans-serif;
         text-align: left;
      }

      .nx-modal-panel::-webkit-scrollbar {
         display: none;
      }

      .nx-modal-panel h2 {
         margin: 0 0 14px;
         color: #fff;
         font-size: 1.05rem;
         font-weight: 700;
      }

      .nx-modal-panel ul {
         margin: 0;
         padding: 0;
         list-style: none;
      }

      .nx-modal-panel li,
      .nx-modal-panel p {
         margin: 0 0 12px;
         color: #a8a8a8;
         font-size: 0.95rem;
         font-weight: 600;
         line-height: 1.45;
      }

      .nx-modal-panel li {
         text-transform: lowercase;
      }

      .nx-modal-panel li:last-child,
      .nx-modal-panel p:last-child {
         margin-bottom: 0;
      }

      .nx-modal-panel b {
         color: #fff;
         font-weight: 700;
      }

      .nx-modal-panel h3 {
         margin: 18px 0 10px;
         color: #fff;
         font-size: 0.9rem;
         font-weight: 700;
      }

      .nx-modal-panel h2 + h3 {
         margin-top: 0;
      }

      .nx-modal-panel a {
         color: #d0d0d0;
         text-decoration: underline;
         text-decoration-color: #4a4a4a;
         text-underline-offset: 3px;
      }

      .nx-modal-panel a:hover {
         color: #fff;
         text-decoration-color: #fff;
      }

      /* ko-fi: the main way to donate */
      .nx-modal-panel a.nx-kofi {
         display: flex;
         align-items: center;
         justify-content: center;
         gap: 8px;
         padding: 10px 14px;
         border-radius: 10px;
         background: #29abe0;
         color: #fff;
         font-size: 0.95rem;
         font-weight: 700;
         text-decoration: none;
      }

      .nx-modal-panel a.nx-kofi img {
         width: 26px;
         height: auto;
      }

      .nx-modal-panel a.nx-kofi:hover {
         background: #2399c9;
         color: #fff;
      }

      /* links & socials: a wide panel, donations on the left and socials on the right */
      #links-modal .nx-modal-panel {
         width: min(820px, 100%);
      }

      .nx-links-grid {
         display: grid;
         grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
         gap: 26px;
         align-items: start;
      }

      .nx-modal-panel .nx-links-col > h3:first-child {
         margin-top: 0;
      }

      /* phones: back to one column */
      @media (max-width: 720px) {
         .nx-links-grid {
            grid-template-columns: minmax(0, 1fr);
            gap: 8px;
         }
      }

      #kofi-goal-slot[hidden] {
         display: none;
      }

      .nx-modal-panel a.nx-goal {
         display: block;
         padding: 12px 14px;
         border: 1px solid #1e1e1e;
         border-radius: 10px;
         background: #080808;
         color: #fff;
         text-decoration: none;
         transition: border-color 0.15s ease;
      }

      .nx-modal-panel a.nx-goal:hover {
         border-color: #3a3a3a;
         color: #fff;
      }

      .nx-goal .kg-title {
         display: block;
         text-transform: lowercase;
         font-size: 0.9rem;
         font-weight: 700;
      }

      .nx-goal .kg-bar {
         display: block;
         height: 6px;
         margin: 10px 0 8px;
         overflow: hidden;
         border-radius: 999px;
         background: #1c1c1c;
      }

      .nx-goal .kg-fill {
         display: block;
         height: 100%;
         min-width: 6px;
         border-radius: inherit;
         background: #29abe0;
         transition: width 0.6s ease;
      }

      .nx-goal .kg-text {
         display: block;
         color: #8a8a8a;
         font-size: 0.82rem;
         font-weight: 700;
      }

      .nx-goal .kg-text b {
         color: #fff;
      }

      .nx-modal-panel p.nx-goal-note {
         margin: 8px 0 0;
         color: #6a6a6a;
         font-size: 0.78rem;
         line-height: 1.4;
      }

      .nx-modal-panel a.nx-social {
         display: flex;
         align-items: center;
         gap: 10px;
         margin-bottom: 8px;
         padding: 8px 12px 8px 8px;
         border: 1px solid #1e1e1e;
         border-radius: 10px;
         background: #080808;
         color: #fff;
         text-decoration: none;
         transition: border-color 0.15s ease;
      }

      .nx-modal-panel a.nx-social:last-child {
         margin-bottom: 0;
      }

      .nx-modal-panel a.nx-social:hover {
         border-color: #3a3a3a;
         color: #fff;
      }

      .nx-social-icon {
         flex: 0 0 auto;
         width: 26px;
         height: 26px;
         display: grid;
         place-items: center;
         border-radius: 50%;
         color: #fff;
         font-size: 0.85rem;
      }

      .nx-social-discord .nx-social-icon {
         background: #5865f2;
      }

      .nx-social-tiktok .nx-social-icon {
         background: #000;
         border: 1px solid #2e2e2e;
         text-shadow: -1px -1px 0 #25f4ee, 1px 1px 0 #fe2c55;
      }

      .nx-social-linktree .nx-social-icon {
         background: #43e55e;
         color: #000;
      }

      .nx-social-handle {
         flex: 1;
         min-width: 0;
         overflow: hidden;
         color: #8a8a8a;
         font-size: 0.82rem;
         font-weight: 600;
         text-align: right;
         text-overflow: ellipsis;
         white-space: nowrap;
      }

      .nx-social .fa-arrow-up-right-from-square {
         color: #5a5a5a;
         font-size: 0.75rem;
      }

      .nx-social:hover .fa-arrow-up-right-from-square {
         color: #fff;
      }

      .nx-modal-panel p.nx-network {
         margin: 4px 0 0;
         color: #6a6a6a;
         font-size: 0.78rem;
         line-height: 1.4;
      }

      .nx-qr-button {
         flex: 0 0 auto;
         width: 34px;
         height: 34px;
         padding: 0;
         border: 1px solid #2a2a2a;
         border-radius: 8px;
         background: #141414;
         color: #fff;
         font-size: 0.95rem;
         cursor: pointer;
      }

      .nx-qr-button:hover,
      .nx-qr-button.is-open {
         border-color: #4a4a4a;
      }

      .nx-qr-button:focus {
         outline: none;
      }

      /* the qr code under its row, on white so phones can scan it */
      .nx-qr {
         display: flex;
         flex-direction: column;
         align-items: center;
         gap: 8px;
         margin: -2px 0 10px;
         padding: 14px;
         border: 1px solid #1e1e1e;
         border-radius: 10px;
         background: #080808;
         color: #757575;
         font-size: 0.8rem;
         font-weight: 600;
      }

      .nx-qr[hidden] {
         display: none;
      }

      .nx-qr-code {
         padding: 10px;
         border-radius: 8px;
         background: #fff;
         line-height: 0;
      }

      .nx-qr-code img,
      .nx-qr-code canvas {
         width: 150px;
         height: 150px;
      }

      .nx-modal-panel p.nx-or {
         margin: 16px 0 8px;
         color: #757575;
         font-size: 0.82rem;
      }

      /* one row per coin: logo, name, short address, copy */
      .nx-coin {
         cursor: pointer;
         display: flex;
         align-items: center;
         gap: 10px;
         margin-bottom: 8px;
         padding: 8px 8px 8px 10px;
         border: 1px solid #1e1e1e;
         border-radius: 10px;
         background: #080808;
      }

      .nx-coin img,
      .nx-coin svg {
         flex: 0 0 auto;
         border-radius: 50%;
      }

      .nx-coin-name {
         color: #fff;
         font-size: 0.9rem;
         font-weight: 700;
      }

      .nx-address {
         flex: 1;
         min-width: 0;
         overflow: hidden;
         color: #8a8a8a;
         font-family: ui-monospace, Consolas, monospace;
         font-size: 0.78rem;
         text-align: right;
         text-overflow: ellipsis;
         white-space: nowrap;
      }

      .nx-copy {
         flex: 0 0 auto;
         padding: 8px 12px;
         border: 1px solid #2a2a2a;
         border-radius: 8px;
         background: #141414;
         color: #fff;
         font-family: "Quicksand", Arial, sans-serif;
         font-size: 0.8rem;
         font-weight: 700;
         cursor: pointer;
      }

      .nx-copy:hover {
         border-color: #4a4a4a;
      }

      .nx-copy:focus {
         outline: none;
      }

      .nx-modal-close {
         position: absolute;
         top: 12px;
         right: 12px;
         width: 28px;
         height: 28px;
         padding: 0;
         border: 0;
         background: none;
         color: #757575;
         font-size: 18px;
         line-height: 1;
         cursor: pointer;
      }

      .nx-modal-close:hover,
      .nx-modal-close:focus-visible {
         color: #fff;
      }

      .nx-modal-close:focus {
         outline: none;
      }

      .nx-modal-panel::-webkit-scrollbar {
         width: 6px;
      }

      .nx-modal-panel::-webkit-scrollbar-thumb {
         background: #2a2a2a;
         border-radius: 999px;
      }
   `;

   let openModal = null;
   let opener = null;

   let qrLibPromise = null;

   function loadQrLib() {
      if (window.QRCode) {
         return Promise.resolve();
      }

      if (!qrLibPromise) {
         qrLibPromise = new Promise(function (resolve, reject) {
            const script = document.createElement("script");
            script.src = QR_LIB;
            script.onload = resolve;
            script.onerror = function () {
               qrLibPromise = null;
               reject(new Error("qr library blocked"));
            };
            document.head.appendChild(script);
         });
      }

      return qrLibPromise;
   }

   // show / hide the qr code under a coin row
   function toggleQr(button) {
      const row = button.closest(".nx-coin");
      const box = row && row.nextElementSibling;

      if (!box || !box.classList.contains("nx-qr")) {
         return;
      }

      const opening = box.hidden;
      box.hidden = !opening;
      button.classList.toggle("is-open", opening);

      if (!opening || box.dataset.ready) {
         return;
      }

      box.textContent = "loading...";

      loadQrLib().then(function () {
         box.textContent = "";

         const code = document.createElement("div");
         code.className = "nx-qr-code";
         box.appendChild(code);

         new window.QRCode(code, {
            text: row.dataset.copy,
            width: 300,
            height: 300,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: window.QRCode.CorrectLevel.M
         });

         const label = document.createElement("span");
         label.textContent = "scan with your wallet app";
         box.appendChild(label);
         box.dataset.ready = "1";
      }).catch(function () {
         box.textContent = "couldn't load the qr code - use copy instead";
      });
   }

   function makeModal(id, title, bodyHtml) {
      const modal = document.createElement("div");
      modal.className = "nx-modal";
      modal.id = id;
      modal.setAttribute("aria-hidden", "true");
      modal.innerHTML =
         '<div class="nx-modal-panel" role="dialog" aria-modal="true" aria-labelledby="' + id + '-title">' +
            '<button class="nx-modal-close" type="button" aria-label="close">×</button>' +
            '<h2 id="' + id + '-title">' + title + '</h2>' +
            bodyHtml +
         '</div>';

      // click outside the panel or the x to close
      modal.addEventListener("click", function (event) {
         if (event.target === modal || event.target.classList.contains("nx-modal-close")) {
            close();
         }
      });

      document.body.appendChild(modal);
      return modal;
   }

   function open(modal, button) {

      close();
      openModal = modal;
      opener = button;
      modal.classList.add("is-open");
      modal.setAttribute("aria-hidden", "false");
   }

   function close() {
      if (!openModal) {
         return;
      }

      openModal.classList.remove("is-open");
      openModal.setAttribute("aria-hidden", "true");
      openModal = null;

      if (opener) {
         opener.focus();
         opener = null;
      }
   }

   let creditsLoaded = false;

   async function loadCredits(list) {
      if (creditsLoaded) {
         return;
      }
      creditsLoaded = true;

      function addLine(text) {
         const li = document.createElement("li");
         li.textContent = text;
         list.appendChild(li);
      }

      try {
         const res = await fetch("/storage/json/contributors.json", { cache: "no-store" });
         const people = await res.json();

         people.forEach(function (person) {
            const line = String(person.alt || person.title || "").trim();
            if (line) {
               addLine(line);
            }
         });
      } catch (error) {
         // couldn't load the list - the proxy credits still show
      }

      EXTRA_CREDITS.forEach(addLine);
   }

   function build() {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);

      const credits = makeModal("credits-modal", "credits", "<ul></ul>");
      const privacy = makeModal("privacy-modal", "privacy", PRIVACY.map(function (line) {
         return "<p>" + line + "</p>";
      }).join(""));

      const linksModal = makeModal("links-modal", "links &amp; socials", LINKS_HTML);

      // copy a crypto address
      linksModal.addEventListener("click", function (event) {
         const qrButton = event.target.closest(".nx-qr-button");
         if (qrButton) {
            toggleQr(qrButton);
            return;
         }

         // the copy button, or anywhere else on a coin row
         const row = event.target.closest(".nx-coin");
         const copy = event.target.closest(".nx-copy") || (row && row.querySelector(".nx-copy"));
         if (!copy) {
            return;
         }

         const done = function () {
            copy.textContent = "copied!";
            setTimeout(function () {
               copy.textContent = "copy";
            }, 1500);
         };

         // the address on screen is shortened, so copy the full one from data-copy.
         // older browsers / blocked clipboard: copy through a hidden text box instead
         function fallback() {
            const box = document.createElement("textarea");
            box.value = copy.dataset.copy;
            box.setAttribute("readonly", "");
            box.style.position = "fixed";
            box.style.opacity = "0";
            document.body.appendChild(box);
            box.select();

            let ok = false;
            try {
               ok = document.execCommand("copy");
            } catch (error) {
               ok = false;
            }

            box.remove();
            if (ok) {
               done();
            } else {
               copy.textContent = "couldn't copy";
               setTimeout(function () {
                  copy.textContent = "copy";
               }, 1500);
            }
         }

         if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(copy.dataset.copy).then(done).catch(fallback);
         } else {
            fallback();
         }
      });

      const links = document.createElement("div");
      links.id = "corner-links";
      links.innerHTML =
         '<button type="button" data-open="credits">credits</button>' +
         '<span aria-hidden="true">/</span>' +
         '<button type="button" data-open="privacy">privacy</button>' +
         '<span aria-hidden="true">/</span>' +
         '<button type="button" data-open="links">links &amp; socials</button>';

      links.addEventListener("click", function (event) {
         const button = event.target.closest("button");
         if (!button) {
            return;
         }

         if (button.dataset.open === "credits") {
            loadCredits(credits.querySelector("ul"));
            open(credits, button);
         } else if (button.dataset.open === "links") {
            open(linksModal, button);
         } else {
            open(privacy, button);
         }
      });

      document.addEventListener("keydown", function (event) {
         if (event.key === "Escape") {
            close();
         }
      });

      document.body.appendChild(links);
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", build);
   } else {
      build();
   }
}());
