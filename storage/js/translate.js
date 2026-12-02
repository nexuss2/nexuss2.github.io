// nexus: translates the site using Google Translate's free website widget - no reload needed
// - reads the language chosen in settings (localStorage "nexusLanguage")
// - english: loads nothing (unless switching back from another language)
// - anything else: loads the widget and picks the language in its own (hidden) dropdown,
//   which translates the page in place; google's toolbar and pop-ups are hidden
// - when the setting changes in settings, every open nexus page hears it through the
//   "storage" event and translates itself - no reload
// loaded on the main nexus pages (home, games, apps, tools, contributors, settings).
// games, phosphur and proxied sites aren't translated.
(function () {
   const KEY = "nexusLanguage";

   // our setting values -> google translate codes
   const GOOGLE_CODES = {
      en: "en", es: "es", ar: "ar", fr: "fr", ru: "ru", zh: "zh-CN", ga: "ga", sv: "sv",
      de: "de", pt: "pt", it: "it", ja: "ja", ko: "ko", pl: "pl", tr: "tr", nl: "nl"
   };

   const HIDE_GOOGLE_UI = `
      .goog-te-banner-frame,
      .skiptranslate > iframe,
      iframe.skiptranslate,
      #goog-gt-tt,
      .goog-te-balloon-frame,
      .goog-tooltip,
      .goog-te-spinner-pos,
      #google_translate_element,
      .VIpgJd-ZVi9od-ORHb-OEVmcd,
      .VIpgJd-ZVi9od-aZ2wEe-wOHMyf,
      .VIpgJd-yAWNEb-L7lbkb {
         display: none !important;
         visibility: hidden !important;
      }

      html,
      body {
         top: 0 !important;
      }

      font {
         background: none !important;
         box-shadow: none !important;
      }

      .goog-text-highlight {
         background: none !important;
         box-shadow: none !important;
      }
   `;

   let widgetReady = null;

   function readLanguage() {
      try {
         return localStorage.getItem(KEY) || "en";
      } catch (error) {
         return "en";
      }
   }

   function codeFor(lang) {
      return GOOGLE_CODES[lang] || "en";
   }

   // google also remembers the language in a cookie; keep it in step so it never fights us
   function setCookie(code) {
      const host = location.hostname;
      const clear = code === "en";
      const value = clear ? "" : "/en/" + code;
      const expires = clear ? "; expires=Thu, 01 Jan 1970 00:00:00 GMT" : "";

      document.cookie = "googtrans=" + value + "; path=/" + expires;
      if (host.includes(".")) {
         document.cookie = "googtrans=" + value + "; path=/; domain=." + host + expires;
      }
   }

   function hideGoogleUi() {
      if (document.getElementById("nexus-translate-style")) {
         return;
      }

      const style = document.createElement("style");
      style.id = "nexus-translate-style";
      style.textContent = HIDE_GOOGLE_UI;
      (document.head || document.documentElement).appendChild(style);
   }

   // load google's widget once; resolves with its hidden language dropdown
   function ensureWidget() {
      if (widgetReady) {
         return widgetReady;
      }

      hideGoogleUi();

      widgetReady = new Promise(function (resolve, reject) {
         window.nexusTranslateInit = function () {
            const holder = document.createElement("div");
            holder.id = "google_translate_element";
            document.body.appendChild(holder);

            new window.google.translate.TranslateElement({
               pageLanguage: "en",
               autoDisplay: false
            }, "google_translate_element");

            // the dropdown appears a moment after the widget starts
            const started = Date.now();
            const timer = setInterval(function () {
               const combo = document.querySelector("select.goog-te-combo");

               if (combo && combo.options.length > 1) {
                  clearInterval(timer);
                  resolve(combo);
               } else if (Date.now() - started > 15000) {
                  clearInterval(timer);
                  reject(new Error("translate widget didn't start"));
               }
            }, 100);
         };

         const script = document.createElement("script");
         script.src = "https://translate.google.com/translate_a/element.js?cb=nexusTranslateInit";
         script.async = true;
         script.onerror = function () {
            reject(new Error("couldn't load google translate"));
         };
         document.head.appendChild(script);
      });

      return widgetReady;
   }

   function pick(combo, code) {
      combo.value = code;
      combo.dispatchEvent(new Event("change"));
   }

   function apply(lang) {
      const code = codeFor(lang);
      setCookie(code);

      if (code === "en") {
         // nothing to undo if the widget never loaded on this page
         if (!widgetReady) {
            return;
         }

         widgetReady.then(function (combo) {
            // choosing the page's own language makes google put the original text back
            pick(combo, "en");
         }).catch(function () {});
         return;
      }

      ensureWidget().then(function (combo) {
         pick(combo, code);
      }).catch(function (error) {
         console.warn("[translate]", error.message);
      });
   }

   function start() {
      apply(readLanguage());

      // the language was changed on another nexus page (e.g. settings inside the frame)
      window.addEventListener("storage", function (event) {
         if (event.key === KEY) {
            apply(event.newValue || "en");
         }
      });
   }

   // used by the language setting on this page: save it and translate this page now.
   // other open nexus pages pick it up through the storage event.
   window.nexusSetLanguage = function (lang) {
      try {
         localStorage.setItem(KEY, lang);
      } catch (error) {
         // ignore
      }

      apply(lang);
   };

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
