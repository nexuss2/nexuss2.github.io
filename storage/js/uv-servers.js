// nexus: how ultraviolet reaches the internet.
// it goes through the same wisp server scramjet uses (wisp-servers.js) with the epoxy
// transport - no server of our own needed, so the site stays fully static.
//
// bare servers are ultraviolet's older way of connecting. the one below only speaks bare
// v1/v2, and ultraviolet 3 needs v3, so it isn't used - it's kept here in case a v3 one turns up.
(function () {
   if (window.nexusUv) return;

   const SERVERS = [
      { name: "server 1 - mysticmath (bare)", url: "https://bare2.mysticmath.workers.dev/" },
   ];

   const KEY = "nexusUvServer";

   function current() {
      return "wisp";
   }

   function use(value) {
      try { localStorage.setItem(KEY, value); } catch (error) {}
   }

   // what bare-mux needs for the current choice: [transport file, its options]
   function transport() {
      const choice = current();
      if (choice === "wisp") {
         const wisp = window.nexusWisp ? window.nexusWisp.current() : "wss://truffled.lol/wisp/";
         // settings > proxy > transport (epoxy unless libcurl is picked)
         let file = "/ultraviolet/epoxy/index.mjs";
         try {
            if (localStorage.getItem("nexusTransport") === "libcurl") file = "/ultraviolet/libcurl/index.mjs?v=2";
         } catch (error) {}
         return [file, [{ wisp: wisp }]];
      }
      return ["/ultraviolet/baremod/index.mjs", [choice]];
   }

   window.nexusUv = { servers: SERVERS, current: current, use: use, transport: transport };
})();
