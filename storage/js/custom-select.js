// nexus: custom dropdowns for the settings page (and any <select data-nx-select>)
// replaces how every <select> in .settings-card looks (rounded black panel, highlighted
// selected item, hover, chevron) while the real <select> stays in the page, hidden, so all
// existing settings code keeps working. picking an item sets the real select and fires
// "change"; code that sets select.value directly (e.g. "reset cloak") updates the label too.
(function () {
   const STYLE = `
      .nx-select {
         position: relative;
         width: 100%;
         font-family: Arial, sans-serif;
      }

      .nx-select select {
         display: none !important;
      }

      .nx-select-button {
         display: flex;
         align-items: center;
         justify-content: space-between;
         gap: 10px;
         width: 100%;
         height: 42px;
         padding: 0 14px;
         border: 1px solid #2a2a2a;
         border-radius: 10px;
         background: #141414;
         color: #f2f2f2;
         font: inherit;
         font-size: 0.92rem;
         text-align: left;
         cursor: pointer;
         box-sizing: border-box;
         transition: border-color 0.15s ease, background 0.15s ease;
      }

      .nx-select-button:hover,
      .nx-select.is-open .nx-select-button {
         border-color: #3a3a3a;
         background: #181818;
      }

      .nx-select-button:focus-visible {
         outline: 2px solid rgba(255, 255, 255, 0.5);
         outline-offset: 2px;
      }

      .nx-select-value {
         display: flex;
         align-items: center;
         gap: 10px;
         min-width: 0;
      }

      .nx-select-icon {
         flex: 0 0 auto;
         width: 20px;
         height: 20px;
         border-radius: 50%;
         object-fit: cover;
         box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08);
      }

      /* logos (e.g. tab cloak) stay square instead of being cropped into a circle */
      .nx-select.square-icons .nx-select-icon {
         border-radius: 4px;
         object-fit: contain;
         box-shadow: none;
      }

      .nx-select-label {
         overflow: hidden;
         text-overflow: ellipsis;
         white-space: nowrap;
      }

      .nx-select-chevron {
         flex: 0 0 auto;
         width: 10px;
         height: 10px;
         border-right: 2px solid #8a8a8a;
         border-bottom: 2px solid #8a8a8a;
         transform: translateY(-3px) rotate(45deg);
         transition: transform 0.15s ease;
      }

      .nx-select.is-open .nx-select-chevron {
         transform: translateY(2px) rotate(-135deg);
      }

      .nx-select-panel {
         position: absolute;
         left: 0;
         right: 0;
         top: calc(100% + 8px);
         z-index: 50;
         display: none;
         max-height: 260px;
         overflow-y: auto;
         padding: 6px;
         border: 1px solid #2a2a2a;
         border-radius: 12px;
         background: #121212;
         box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
         box-sizing: border-box;
      }

      .nx-select.opens-up .nx-select-panel {
         top: auto;
         bottom: calc(100% + 8px);
      }

      .nx-select.is-open .nx-select-panel {
         display: block;
      }

      .nx-select-option {
         display: flex;
         align-items: center;
         gap: 10px;
         width: 100%;
         padding: 10px 12px;
         border: 0;
         border-radius: 8px;
         background: transparent;
         color: #d6d6d6;
         font: inherit;
         font-size: 0.92rem;
         text-align: left;
         cursor: pointer;
      }

      .nx-select-option:hover,
      .nx-select-option.is-active {
         background: #1e1e1e;
         color: #fff;
      }

      .nx-select-option.is-selected {
         background: #232323;
         color: #fff;
         font-weight: 700;
      }

      /* settings.css shrinks every button on click - not these */
      .nx-select-button:active,
      .nx-select-option:active {
         transform: none;
      }

      .nx-select-panel::-webkit-scrollbar {
         width: 6px;
      }

      .nx-select-panel::-webkit-scrollbar-thumb {
         background: #333;
         border-radius: 999px;
      }
   `;

   const valueDescriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
   const indexDescriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");
   let openSelect = null;

   function addStyle() {
      if (document.getElementById("nx-select-style")) {
         return;
      }

      const style = document.createElement("style");
      style.id = "nx-select-style";
      style.textContent = STYLE;
      document.head.appendChild(style);
   }

   function closeOpen() {
      if (openSelect) {
         openSelect.close();
         openSelect = null;
      }
   }

   function enhance(select) {
      if (select.closest(".nx-select")) {
         return;
      }

      const wrap = document.createElement("div");
      wrap.className = "nx-select";

      // <select data-icon-shape="square"> shows its icons square (logos) rather than round (flags)
      if (select.dataset.iconShape === "square") {
         wrap.classList.add("square-icons");
      }

      const button = document.createElement("button");
      button.type = "button";
      button.className = "nx-select-button";
      button.setAttribute("aria-haspopup", "listbox");
      button.setAttribute("aria-expanded", "false");
      if (select.id) {
         button.id = select.id + "-button";
      }

      // options can show a round icon: <option data-icon="url">
      const value = document.createElement("span");
      value.className = "nx-select-value";

      const icon = document.createElement("img");
      icon.className = "nx-select-icon";
      icon.alt = "";
      icon.hidden = true;

      const label = document.createElement("span");
      label.className = "nx-select-label";
      value.append(icon, label);

      const chevron = document.createElement("span");
      chevron.className = "nx-select-chevron";
      chevron.setAttribute("aria-hidden", "true");

      button.append(value, chevron);

      const panel = document.createElement("div");
      panel.className = "nx-select-panel";
      panel.setAttribute("role", "listbox");

      select.parentNode.insertBefore(wrap, select);
      wrap.append(select, button, panel);

      let activeIndex = -1;

      function options() {
         return Array.from(panel.children);
      }

      function buildOptions() {
         panel.innerHTML = "";

         Array.from(select.options).forEach(function (opt, index) {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "nx-select-option";
            item.setAttribute("role", "option");

            if (opt.dataset.icon) {
               const optIcon = document.createElement("img");
               optIcon.className = "nx-select-icon";
               optIcon.src = opt.dataset.icon;
               optIcon.alt = "";
               optIcon.loading = "lazy";
               item.appendChild(optIcon);
            }

            const text = document.createElement("span");
            text.textContent = opt.textContent;
            item.appendChild(text);
            item.addEventListener("click", function () {
               pick(index);
            });
            panel.appendChild(item);
         });
      }

      function sync() {
         const index = indexDescriptor.get.call(select);
         const opt = select.options[index];
         label.textContent = opt ? opt.textContent : "";

         if (opt && opt.dataset.icon) {
            icon.src = opt.dataset.icon;
            icon.hidden = false;
         } else {
            icon.hidden = true;
         }

         options().forEach(function (item, i) {
            const on = i === index;
            item.classList.toggle("is-selected", on);
            item.setAttribute("aria-selected", on ? "true" : "false");
         });
      }

      function setActive(index) {
         const items = options();
         activeIndex = Math.max(0, Math.min(items.length - 1, index));
         items.forEach(function (item, i) {
            item.classList.toggle("is-active", i === activeIndex);
         });
         if (items[activeIndex]) {
            items[activeIndex].scrollIntoView({ block: "nearest" });
         }
      }

      function pick(index) {
         const changed = indexDescriptor.get.call(select) !== index;
         indexDescriptor.set.call(select, index);
         sync();
         close();
         button.focus();

         if (changed) {
            select.dispatchEvent(new Event("input", { bubbles: true }));
            select.dispatchEvent(new Event("change", { bubbles: true }));
         }
      }

      function open() {
         closeOpen();

         // open upwards if there isn't room below
         const rect = button.getBoundingClientRect();
         const spaceBelow = window.innerHeight - rect.bottom;
         wrap.classList.toggle("opens-up", spaceBelow < 280 && rect.top > spaceBelow);

         wrap.classList.add("is-open");
         button.setAttribute("aria-expanded", "true");
         setActive(indexDescriptor.get.call(select));
         openSelect = { close: close };
      }

      function close() {
         wrap.classList.remove("is-open");
         button.setAttribute("aria-expanded", "false");
         options().forEach(function (item) {
            item.classList.remove("is-active");
         });
         if (openSelect && openSelect.close === close) {
            openSelect = null;
         }
      }

      button.addEventListener("click", function (event) {
         event.stopPropagation();
         if (wrap.classList.contains("is-open")) {
            close();
         } else {
            open();
         }
      });

      wrap.addEventListener("keydown", function (event) {
         const isOpen = wrap.classList.contains("is-open");

         if (event.key === "Escape" && isOpen) {
            event.preventDefault();
            close();
            button.focus();
         } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!isOpen) {
               open();
            } else {
               setActive(activeIndex + (event.key === "ArrowDown" ? 1 : -1));
            }
         } else if ((event.key === "Enter" || event.key === " ") && isOpen && activeIndex >= 0) {
            event.preventDefault();
            pick(activeIndex);
         }
      });

      // code that sets select.value / selectedIndex directly updates the label too
      Object.defineProperty(select, "value", {
         configurable: true,
         get: function () {
            return valueDescriptor.get.call(select);
         },
         set: function (value) {
            valueDescriptor.set.call(select, value);
            sync();
         }
      });

      Object.defineProperty(select, "selectedIndex", {
         configurable: true,
         get: function () {
            return indexDescriptor.get.call(select);
         },
         set: function (index) {
            indexDescriptor.set.call(select, index);
            sync();
         }
      });

      select.addEventListener("change", sync);

      buildOptions();
      sync();
   }

   function start() {
      addStyle();
      document.querySelectorAll(".settings-card select, select[data-nx-select]").forEach(enhance);

      document.addEventListener("click", function (event) {
         if (!event.target.closest || !event.target.closest(".nx-select")) {
            closeOpen();
         }
      });
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
