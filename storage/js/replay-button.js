// game player (iframe.html / pframe.html): a replay button that saves the last 30+ seconds of
// the game as a video. it quietly records the game's canvas while you play (two recorders,
// half a minute apart, so one of them always holds at least the last 30 seconds).
// only canvas games on nexus can be recorded - page games and games on another site can't.
(function () {
   const frame = document.getElementById("game-frame");
   const controls = document.querySelector(".frame-controls");
   if (!frame || !controls || !window.MediaRecorder) return;

   const LENGTH = 60000; // each recorder restarts after a minute...
   const STAGGER = 30000; // ...half a minute after the other one
   const FPS = 30;

   const button = document.createElement("button");
   button.type = "button";
   button.id = "replay-button";
   button.setAttribute("aria-label", "save replay");
   button.title = "save replay (last 30 seconds)";
   button.innerHTML = '<i class="fa-solid fa-clapperboard"></i>';
   controls.appendChild(button);

   function toast(text) {
      if (window.nexusPlayer) window.nexusPlayer.toast(text);
   }

   const TYPE = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"]
      .find(function (t) { return MediaRecorder.isTypeSupported(t); });
   const EXT = TYPE && TYPE.indexOf("mp4") !== -1 ? "mp4" : "webm";

   function fileName() {
      const name = (window.nexusPlayer ? window.nexusPlayer.name() : "game") || "game";
      const now = new Date();
      const pad = function (n) { return String(n).padStart(2, "0"); };
      const stamp = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + " " +
         pad(now.getHours()) + "-" + pad(now.getMinutes()) + "-" + pad(now.getSeconds());
      return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + " replay " + stamp + "." + EXT;
   }

   // the biggest canvas on show in the game, looking inside frames that are ours too
   function biggestCanvas(doc, depth) {
      let best = null;
      let bestArea = 0;
      if (!doc || depth > 4) return null;
      doc.querySelectorAll("canvas").forEach(function (canvas) {
         const rect = canvas.getBoundingClientRect();
         const area = rect.width * rect.height;
         if (area > bestArea && canvas.width > 0 && canvas.height > 0) {
            best = canvas;
            bestArea = area;
         }
      });
      doc.querySelectorAll("iframe").forEach(function (inner) {
         let innerDoc = null;
         try { innerDoc = inner.contentDocument; } catch (error) {}
         const found = biggestCanvas(innerDoc, depth + 1);
         if (found) {
            const rect = found.getBoundingClientRect();
            if (rect.width * rect.height > bestArea) {
               best = found;
               bestArea = rect.width * rect.height;
            }
         }
      });
      return bestArea > 40000 ? best : null; // a tiny canvas isn't the game
   }

   function findCanvas() {
      let doc = null;
      try { doc = frame.contentDocument; } catch (error) {}
      return biggestCanvas(doc, 0);
   }

   // ---------- recording ----------

   let canvas = null;
   let stream = null;
   const recorders = [];
   let staggerTimer = 0;

   function makeRecorder() {
      const rec = { media: null, chunks: [], started: 0, timer: 0, onDone: null };
      rec.begin = function () {
         if (!stream) return;
         rec.chunks = [];
         try {
            rec.media = new MediaRecorder(stream, { mimeType: TYPE, videoBitsPerSecond: 4000000 });
         } catch (error) {
            rec.media = null;
            return;
         }
         rec.media.ondataavailable = function (event) { if (event.data && event.data.size) rec.chunks.push(event.data); };
         rec.media.onstop = function () {
            const done = rec.onDone;
            const chunks = rec.chunks;
            rec.onDone = null;
            if (done) done(new Blob(chunks, { type: TYPE }));
            rec.begin(); // straight back to recording
         };
         rec.media.start(1000);
         rec.started = Date.now();
         clearTimeout(rec.timer);
         rec.timer = setTimeout(function () { rec.cycle(); }, LENGTH);
      };
      rec.cycle = function () {
         if (rec.media && rec.media.state !== "inactive") rec.media.stop();
      };
      rec.end = function () {
         clearTimeout(rec.timer);
         rec.onDone = null;
         if (rec.media && rec.media.state !== "inactive") {
            rec.media.onstop = null;
            rec.media.stop();
         }
         rec.media = null;
         rec.chunks = [];
      };
      return rec;
   }

   function stopAll() {
      clearTimeout(staggerTimer);
      recorders.forEach(function (rec) { rec.end(); });
      recorders.length = 0;
      if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      stream = null;
      canvas = null;
   }

   function startOn(found) {
      stopAll();
      try {
         stream = found.captureStream(FPS);
      } catch (error) {
         return; // pictures from another site inside it - can't be recorded
      }
      canvas = found;
      const first = makeRecorder();
      const second = makeRecorder();
      recorders.push(first, second);
      first.begin();
      staggerTimer = setTimeout(function () { second.begin(); }, STAGGER);
   }

   // keep up with the game: start once its canvas shows up, follow it if it's swapped
   function watch() {
      if (!TYPE) return;
      const found = findCanvas();
      if (found !== canvas || (canvas && !canvas.isConnected)) {
         if (found) startOn(found);
         else stopAll();
      }
   }
   setInterval(watch, 2000);
   frame.addEventListener("load", function () { stopAll(); setTimeout(watch, 500); });

   // ---------- saving ----------

   function download(blob) {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = fileName();
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 20000);
   }

   button.addEventListener("click", function () {
      if (button.disabled) return;
      watch();
      // the recorder that's been going longest holds the most
      const live = recorders.filter(function (rec) { return rec.media && rec.media.state === "recording"; });
      live.sort(function (a, b) { return a.started - b.started; });
      const rec = live[0];
      if (!rec) {
         let reachable = false;
         try { reachable = !!frame.contentDocument; } catch (error) {}
         toast(!TYPE ? "your browser can't record videos" :
            reachable ? "this game can't be recorded (only canvas games can)" :
            "this game is on another site, so it can't be recorded");
         return;
      }
      if (Date.now() - rec.started < 1500) {
         toast("nothing recorded yet - play for a bit first");
         return;
      }
      button.disabled = true;
      rec.onDone = function (blob) {
         button.disabled = false;
         if (blob.size) {
            download(blob);
            toast("replay saved to your downloads");
         } else {
            toast("couldn't save the replay");
         }
      };
      clearTimeout(rec.timer);
      rec.media.stop();
   });

   window.addEventListener("pagehide", stopAll);
})();
