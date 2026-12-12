(function () {
   "use strict";
   const prefix = "nexus:movie-unavailable:";
   const ttl = 12 * 60 * 60 * 1000;
   function eligible(movie, now = new Date()) {
      const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      if (!Number.isSafeInteger(movie?.id) || movie.id <= 0 || movie.adult ||
          !/^\d{4}-\d{2}-\d{2}$/.test(movie.release_date || "") || movie.release_date > today) return false;
      try { return !(Number(localStorage.getItem(prefix + movie.id)) > now.getTime()); }
      catch { return true; }
   }
   function rememberMissing(id) {
      if (!/^[1-9]\d{0,15}$/.test(String(id))) return;
      try { localStorage.setItem(prefix + id, String(Date.now() + ttl)); }
      catch { /* Storage may be disabled. */ }
   }
   function visibleMissing(frame) {
      // Only inspect documents the browser exposes to the same-origin player.
      try {
         const doc = frame.contentDocument;
         if (!doc?.body) return false;
         const parts = (doc.body.innerText || "").split(/\r?\n/);
         if (parts.some(line => /^\s*we couldn['\u2019]t find this content\s*\.?\s*$/i.test(line))) return true;
         for (const child of doc.querySelectorAll("iframe")) {
            const inner = child.contentDocument;
            if (inner?.body && (inner.body.innerText || "").split(/\r?\n/).some(line =>
                /^\s*we couldn['\u2019]t find this content\s*\.?\s*$/i.test(line))) return true;
         }
      } catch { /* Cross-origin player: no reliable availability signal. */ }
      return false;
   }
   window.nexusMovieAvailability = { eligible, rememberMissing, visibleMissing };
})();
