// nexus: the search engine, shared with phosphur
// it's phosphur's own setting (phosphur:settings > searchEngine), so picking one in nexus
// settings, on the home search bar or in phosphur's settings all changes the same thing.
(function () {
   if (window.nexusSearch) {
      return;
   }

   const SETTINGS_KEY = "phosphur:settings";

   // the same list phosphur has
   const ENGINES = {
      duckduckgo: { name: "DuckDuckGo", template: "https://duckduckgo.com/?q=%s&kp=1&ia=web", icon: "/storage/icons/logos/duckduckgo.png" },
      google: { name: "Google", template: "https://www.google.com/search?q=%s" },
      bing: { name: "Bing", template: "https://www.bing.com/search?q=%s" },
      brave: { name: "Brave Search", template: "https://search.brave.com/search?q=%s" },
      startpage: { name: "Startpage", template: "https://www.startpage.com/sp/search?query=%s" }
   };

   const DEFAULT_ICON = "/storage/icons/logos/search.svg";

   function readSettings() {
      try {
         const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
         return settings && typeof settings === "object" ? settings : {};
      } catch (error) {
         return {};
      }
   }

   // "duckduckgo", "google", ... or "custom" (a search address typed into phosphur)
   function current() {
      const settings = readSettings();

      if (settings.searchEngine === "custom" && /%s/.test(settings.customSearchTemplate || "")) {
         return "custom";
      }

      return ENGINES[settings.searchEngine] ? settings.searchEngine : "duckduckgo";
   }

   function use(key) {
      if (!ENGINES[key] && key !== "custom") {
         return;
      }

      const settings = readSettings();
      settings.searchEngine = key;

      try {
         localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch (error) {
         // storage blocked
      }
   }

   function name(key) {
      key = key || current();
      return key === "custom" ? "custom" : ENGINES[key].name;
   }

   function icon(key) {
      key = key || current();
      return (ENGINES[key] && ENGINES[key].icon) || DEFAULT_ICON;
   }

   // the search address for some words
   function url(query) {
      const key = current();
      const template = key === "custom" ? readSettings().customSearchTemplate : ENGINES[key].template;
      return template.replace("%s", encodeURIComponent(query));
   }

   window.nexusSearch = {
      engines: ENGINES,
      current: current,
      use: use,
      name: name,
      icon: icon,
      url: url
   };
}());
