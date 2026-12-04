// nexus: first-visit fix for phosphur
// on a first visit (fresh browser, cleared data) phosphur registers its service worker while the
// page is already loading. when the worker takes control mid-load, requests already in flight are
// dropped and fall through to the real server (404s, "Failed to fetch"). so: if this page isn't
// controlled yet, wait until the worker takes control, then reload once from the original address.
// the original address is saved now because phosphur strips ?embed=1 and the #url once it starts.
(function () {
   if (!("serviceWorker" in navigator)) {
      return;
   }

   const RELOAD_KEY = "nexusPhosphurFirstVisitReload";
   const originalHref = location.href;

   let reloaded = false;
   try {
      reloaded = sessionStorage.getItem(RELOAD_KEY) === "1";
   } catch (error) {
      // storage blocked - still safe, we just won't remember the reload
   }

   if (navigator.serviceWorker.controller) {
      // already controlled - clear the flag so a future first visit can reload again
      try {
         sessionStorage.removeItem(RELOAD_KEY);
      } catch (error) {
         // ignore
      }
      return;
   }

   if (reloaded) {
      // already reloaded once this session, don't loop
      return;
   }

   let done = false;

   function reloadOnce() {
      if (done) {
         return;
      }

      done = true;

      try {
         sessionStorage.setItem(RELOAD_KEY, "1");
      } catch (error) {
         // ignore
      }

      location.replace(originalHref);
   }

   // phosphur's worker doesn't claim pages that are already open, so "controllerchange" may never
   // fire. "ready" resolves as soon as an active worker exists - reload then so this page loads
   // under it. controllerchange is kept as a backup in case a worker does claim the page.
   navigator.serviceWorker.ready.then(function () {
      if (!navigator.serviceWorker.controller) {
         reloadOnce();
      }
   });

   navigator.serviceWorker.addEventListener("controllerchange", reloadOnce, { once: true });
}());
