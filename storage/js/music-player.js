// nexus music player - keeps playing while you move around nexus
// lives in the main nexus page (index.html), which stays open while pages swap inside its frame,
// so music carries on through games, apps, settings and so on. the music page talks to it through
// window.top.nexusMusic. if a page is opened on its own (not inside nexus), it gets its own player.
//
// window.nexusMusic:
//   playFrom(list, index)  play a song from a list (next/previous move through that list)
//   toggle() / next() / prev() / stop()
//   current()              the song playing now (or null)
//   isPlaying()
//   isFavourite(song) / toggleFavourite(song)
//   subscribe(fn)          fn() runs whenever something changes; returns an unsubscribe function
//   setMode("full"|"mini") wide bar or small corner card
// the bar's loop button cycles off / all / one (saved as nexusMusicLoop)
(function () {
   // inside nexus: use the main page's player instead of making another one
   try {
      if (window.top !== window && window.top.nexusMusic) {
         window.nexusMusic = window.top.nexusMusic;
         return;
      }
   } catch (error) {
      // top isn't nexus - make a player here
   }

   if (window.nexusMusic) {
      return;
   }

   const FAV_KEY = "nexusMusicFavourites";
   const HISTORY_KEY = "nexusMusicHistory";
   const MAX_HISTORY = 60;

   const STYLE = `
      .nx-player {
         position: fixed;
         left: 50%;
         bottom: 104px;
         z-index: 9998;
         display: flex;
         align-items: center;
         gap: 14px;
         width: min(760px, calc(100vw - 24px));
         padding: 10px 14px;
         border: 2px solid #141414;
         border-radius: 16px;
         background: #080808;
         box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
         box-sizing: border-box;
         transform: translateX(-50%);
         font-family: "Quicksand", Arial, sans-serif;
         color: #fff;
         text-align: left;
      }

      .nx-player[hidden] {
         display: none;
      }

      .nx-player .mp-art {
         flex: 0 0 auto;
         width: 46px;
         height: 46px;
         border-radius: 8px;
         object-fit: cover;
         background: #161616;
      }

      .nx-player .mp-info {
         flex: 0 1 170px;
         min-width: 0;
      }

      .nx-player .mp-title,
      .nx-player .mp-artist {
         overflow: hidden;
         text-overflow: ellipsis;
         white-space: nowrap;
      }

      .nx-player .mp-title {
         font-size: 0.9rem;
         font-weight: 700;
      }

      .nx-player .mp-artist {
         color: #8a8a8a;
         font-size: 0.8rem;
         font-weight: 600;
      }

      .nx-player .mp-controls {
         display: flex;
         align-items: center;
         gap: 4px;
      }

      .nx-player .mp-btn {
         display: grid;
         place-items: center;
         width: 34px;
         height: 34px;
         padding: 0;
         border: 0;
         border-radius: 50%;
         background: none;
         color: #bdbdbd;
         font-size: 0.95rem;
         cursor: pointer;
      }

      .nx-player .mp-btn:hover {
         color: #fff;
      }

      .nx-player .mp-btn:focus {
         outline: none;
      }

      .nx-player .mp-play {
         width: 38px;
         height: 38px;
         background: #fff;
         color: #000;
      }

      .nx-player .mp-play:hover {
         color: #000;
         background: #dcdcdc;
      }

      .nx-player .mp-fav.is-on {
         color: #ff4d6d;
      }

      /* live radio: no progress bar, no "30s preview" or loop - a "live" label instead */
      .nx-player .mp-live {
         display: none;
         flex: 1;
         align-items: center;
         gap: 6px;
         color: #fff;
         font-size: 0.78rem;
         font-weight: 700;
         text-transform: uppercase;
         letter-spacing: 0.06em;
      }

      .nx-player .mp-live-dot {
         width: 7px;
         height: 7px;
         border-radius: 50%;
         background: #ff3b3b;
      }

      .nx-player.is-live .mp-live {
         display: inline-flex;
      }

      .nx-player.is-live .mp-progress-wrap,
      .nx-player.is-live .mp-note,
      .nx-player.is-live .mp-loop {
         display: none;
      }

      .nx-player.is-mini .mp-live {
         order: 7;
      }

      /* loop: grey when off, white when on, with a small "1" for repeat-one */
      .nx-player .mp-loop {
         position: relative;
         color: #5a5a5a;
      }

      .nx-player .mp-loop.is-on {
         color: #fff;
      }

      .nx-player .mp-loop-one {
         position: absolute;
         top: 3px;
         right: 3px;
         display: none;
         min-width: 12px;
         height: 12px;
         border-radius: 999px;
         background: #fff;
         color: #000;
         font-size: 8px;
         font-weight: 800;
         line-height: 12px;
         text-align: center;
      }

      .nx-player .mp-loop.is-one .mp-loop-one {
         display: block;
      }

      .nx-player .mp-progress-wrap {
         flex: 1;
         display: flex;
         align-items: center;
         gap: 8px;
         min-width: 0;
      }

      .nx-player .mp-time {
         flex: 0 0 auto;
         color: #757575;
         font-size: 0.75rem;
         font-weight: 700;
         font-variant-numeric: tabular-nums;
      }

      .nx-player .mp-progress {
         flex: 1;
         height: 5px;
         border-radius: 999px;
         background: #1e1e1e;
         cursor: pointer;
      }

      .nx-player .mp-progress-fill {
         width: 0;
         height: 100%;
         border-radius: inherit;
         background: #fff;
      }

      .nx-player .mp-note {
         flex: 0 0 auto;
         color: #5a5a5a;
         font-size: 0.72rem;
         font-weight: 700;
      }

      .nx-player .mp-close {
         width: 28px;
         height: 28px;
         font-size: 1rem;
         color: #757575;
      }

      @media (max-width: 700px) {
         .nx-player {
            gap: 10px;
            bottom: 88px;
         }

         .nx-player .mp-info {
            flex-basis: 110px;
         }

         .nx-player .mp-note,
         .nx-player .mp-progress-wrap .mp-time {
            display: none;
         }
      }

      /* ---------- mini: a small two-row card in the bottom-right corner, level with the nav ----------
         row 1: cover, song + artist, heart, x   |   row 2: prev / play / next, progress, time */
      .nx-player.is-mini {
         left: auto;
         right: 24px;
         bottom: 24px;
         flex-wrap: wrap;
         gap: 8px 10px;
         width: 300px;
         padding: 10px 12px;
         transform: none;
      }

      /* forces the line break between the two rows */
      .nx-player.is-mini::after {
         content: "";
         order: 5;
         flex-basis: 100%;
         height: 0;
      }

      .nx-player.is-mini .mp-art { order: 1; width: 40px; height: 40px; }
      .nx-player.is-mini .mp-info { order: 2; flex: 1 1 0; }
      .nx-player.is-mini .mp-fav { order: 3; }
      .nx-player.is-mini .mp-close { order: 4; }
      .nx-player.is-mini .mp-controls { order: 6; gap: 2px; }
      .nx-player.is-mini .mp-progress-wrap { order: 7; gap: 6px; }
      .nx-player.is-mini .mp-note { display: none; }

      .nx-player.is-mini .mp-btn {
         width: 28px;
         height: 28px;
         font-size: 0.85rem;
      }

      .nx-player.is-mini .mp-play {
         width: 32px;
         height: 32px;
      }

      .nx-player.is-mini .mp-title { font-size: 0.85rem; }
      .nx-player.is-mini .mp-artist { font-size: 0.75rem; }
      .nx-player.is-mini .mp-time { font-size: 0.7rem; }

      /* not enough room beside the nav - sit just above it instead */
      @media (max-width: 1000px) {
         .nx-player.is-mini {
            right: 12px;
            bottom: 100px;
         }
      }

      @media (max-width: 700px) {
         .nx-player.is-mini .mp-progress-wrap .mp-time {
            display: inline;
         }
      }

      /* the player everywhere: one slim row beside the nav bar (same height, lined up
         with it and with the game panel's edge). the progress bar and loop hide to save room */
      @media (min-width: 1001px) {
         .nx-player.is-mini.on-game {
            right: max(24px, calc((100vw - 1440px) / 2)); /* lines up with the game panel's edge */
            bottom: 24px;
            flex-wrap: nowrap;
            align-items: center;
            gap: 8px;
            width: min(420px, calc(50vw - 210px));
            height: 68px;
            border-radius: 10px;
            box-shadow: none; /* same as the nav next to it */
            padding: 0 12px 0 10px;
            box-sizing: border-box;
         }

         .nx-player.is-mini.on-game::after {
            display: none;
         }

         .nx-player.is-mini.on-game .mp-art {
            order: 1;
            width: 40px;
            height: 40px;
         }

         .nx-player.is-mini.on-game .mp-info {
            order: 2;
            flex: 1 1 0;
            min-width: 0;
         }

         .nx-player.is-mini.on-game .mp-controls {
            order: 3;
         }

         .nx-player.is-mini.on-game .mp-fav {
            order: 4;
         }

         .nx-player.is-mini.on-game .mp-close {
            order: 5;
         }

         .nx-player.is-mini.on-game .mp-progress-wrap,
         .nx-player.is-mini.on-game .mp-loop,
         .nx-player.is-mini.on-game .mp-live {
            display: none;
         }

         /* ---------- control menu: click the row to open it (delete this block to undo) ---------- */
         .nx-player.is-mini.on-game {
            cursor: pointer;
         }

         .nx-player.is-mini.on-game button {
            cursor: pointer;
         }

         /* the progress bar opens as a panel just above the row */
         .nx-player.is-mini.on-game.is-open .mp-progress-wrap {
            display: flex;
            position: absolute;
            left: -2px;
            right: -2px;
            bottom: calc(100% + 8px);
            gap: 10px;
            padding: 14px 16px;
            border: 2px solid #141414;
            border-radius: 16px;
            background: #080808;
            box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
            cursor: default;
            animation: nx-menu-in 0.15s ease;
         }

         .nx-player.is-mini.on-game.is-open .mp-progress-wrap .mp-time {
            display: inline;
            font-size: 0.78rem;
         }

         .nx-player.is-mini.on-game.is-open .mp-progress {
            cursor: pointer;
         }

         /* loop joins the buttons while the menu is open */
         .nx-player.is-mini.on-game.is-open .mp-loop {
            display: inline-flex;
         }

         .nx-player.is-mini.on-game.is-live.is-open .mp-progress-wrap,
         .nx-player.is-mini.on-game.is-live.is-open .mp-loop {
            display: none;
         }

         /* speed: 0.5x to 2x, a small text button at the end of the progress panel */
         .nx-player .mp-speed {
            flex: 0 0 auto;
            min-width: 44px;
            width: auto;
            height: 28px;
            padding: 0 8px;
            border: 1px solid #2a2a2a;
            border-radius: 8px;
            color: #d0d0d0;
            font-family: inherit;
            font-size: 0.78rem;
            font-weight: 700;
         }

         .nx-player .mp-speed:hover {
            border-color: #4a4a4a;
            color: #fff;
         }

         /* up next: the next few songs, above the progress panel (part of the control menu) */
         .nx-player .mp-queue {
            display: none;
         }

         .nx-player.is-mini.on-game.is-open.has-queue .mp-queue {
            display: block;
            position: absolute;
            left: -2px;
            right: -2px;
            bottom: calc(100% + 71px);
            padding: 12px 10px 8px;
            border: 2px solid #141414;
            border-radius: 10px;
            background: #080808;
            box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
            cursor: default;
            animation: nx-menu-in 0.15s ease;
         }

         /* radio has no progress panel, so the queue sits right above the row */
         .nx-player.is-mini.on-game.is-live.is-open.has-queue .mp-queue {
            bottom: calc(100% + 8px);
         }

         .nx-player .mp-queue-title {
            margin: 0 6px 6px;
            color: #757575;
            font-size: 0.75rem;
            font-weight: 700;
         }

         .nx-player .mp-queue-list {
            max-height: 240px;
            overflow-y: auto;
            scrollbar-width: none;
         }

         .nx-player .mp-queue-item {
            display: flex;
            align-items: center;
            gap: 10px;
            width: 100%;
            padding: 6px;
            border: 0;
            border-radius: 8px;
            background: none;
            color: #d0d0d0;
            font: inherit;
            text-align: left;
         }

         .nx-player .mp-queue-item:hover {
            background: #141414;
            color: #fff;
         }

         .nx-player .mp-queue-item img {
            flex: 0 0 auto;
            width: 34px;
            height: 34px;
            border-radius: 6px;
            object-fit: cover;
            background: #141414;
         }

         .nx-player .mp-queue-item span {
            display: block;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
         }

         .nx-player .mp-queue-name {
            font-size: 0.82rem;
            font-weight: 700;
         }

         .nx-player .mp-queue-artist {
            color: #757575;
            font-size: 0.72rem;
            font-weight: 600;
         }

         @keyframes nx-menu-in {
            from {
               opacity: 0;
            }
         }
      }
   `;

   const audio = new Audio();
   audio.preload = "none";

   // audio and covers go through music-proxy.js (wisp) when it's switched on
   function proxy() {
      return window.nexusMusicProxy || null;
   }

   function resolveMedia(url) {
      const p = proxy();
      return p ? p.mediaUrl(url) : Promise.resolve(url);
   }

   let playToken = 0;
   let audioRetried = false;

   // playback speed (settings live in the player's control menu)
   const SPEED_KEY = "nexusMusicSpeed";
   const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
   let speed = 1;
   try {
      const savedSpeed = parseFloat(localStorage.getItem(SPEED_KEY));
      if (SPEEDS.indexOf(savedSpeed) !== -1) {
         speed = savedSpeed;
      }
   } catch (error) {
      // ignore
   }

   function setSpeed(value) {
      speed = value;
      // defaultPlaybackRate keeps the speed when the next song loads
      audio.defaultPlaybackRate = value;
      audio.playbackRate = value;

      try {
         localStorage.setItem(SPEED_KEY, String(value));
      } catch (error) {
         // ignore
      }

      if (els && els.speed) {
         els.speed.textContent = value + "x";
      }
   }

   // a picked song can take a moment to download through the proxy. while it does, the old
   // song is already unloaded (so play can't bring it back), and play / pause just decide
   // whether the new one starts when it's ready
   let loading = false;
   let wantPlay = false;

   function unloadAudio() {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
   }

   // loop: "off" (stop after the last song), "all" (back to the first), "one" (repeat this song)
   const LOOP_KEY = "nexusMusicLoop";
   const LOOP_ORDER = ["off", "all", "one"];
   let loopMode = "all";
   try {
      const savedLoop = localStorage.getItem(LOOP_KEY);
      if (LOOP_ORDER.includes(savedLoop)) {
         loopMode = savedLoop;
      }
   } catch (error) {
      // ignore
   }

   function cycleLoop() {
      loopMode = LOOP_ORDER[(LOOP_ORDER.indexOf(loopMode) + 1) % LOOP_ORDER.length];
      try {
         localStorage.setItem(LOOP_KEY, loopMode);
      } catch (error) {
         // ignore
      }
      notify();
   }

   // "mini" = small corner card (default inside nexus); "full" = wide bar (the music page asks for it)
   let mode = window.top === window ? "full" : "mini";
   try {
      if (window.top === window && document.getElementById("page-frame")) {
         mode = "mini";
      }
   } catch (error) {
      // ignore
   }

   let queue = [];
   let queueIndex = -1;
   let currentSong = null;
   const listeners = new Set();

   // ---------- saved lists ----------

   function readList(key) {
      try {
         const list = JSON.parse(localStorage.getItem(key) || "[]");
         return Array.isArray(list) ? list : [];
      } catch (error) {
         return [];
      }
   }

   function writeList(key, list) {
      try {
         localStorage.setItem(key, JSON.stringify(list));
      } catch (error) {
         // storage full or blocked
      }
   }

   function isFavourite(song) {
      return !!song && readList(FAV_KEY).some(function (s) {
         return s.id === song.id;
      });
   }

   function toggleFavourite(song) {
      if (!song) {
         return false;
      }

      let favs = readList(FAV_KEY);
      const on = !favs.some(function (s) {
         return s.id === song.id;
      });

      favs = favs.filter(function (s) {
         return s.id !== song.id;
      });

      if (on) {
         favs.unshift(song);
      }

      writeList(FAV_KEY, favs);
      notify();
      return on;
   }

   function addToHistory(song) {
      const history = readList(HISTORY_KEY).filter(function (s) {
         return s.id !== song.id;
      });

      history.unshift(song);
      writeList(HISTORY_KEY, history.slice(0, MAX_HISTORY));
   }

   // ---------- listeners (the music page uses these to update its cards) ----------

   function notify() {
      listeners.forEach(function (fn) {
         try {
            fn();
         } catch (error) {
            // that page has gone away - forget it
            listeners.delete(fn);
         }
      });
      updateBar();
   }

   function subscribe(fn) {
      listeners.add(fn);
      return function () {
         listeners.delete(fn);
      };
   }

   // ---------- playback ----------

   function playSong(song) {
      if (!song) {
         return;
      }

      currentSong = {
         id: song.id,
         title: song.title,
         artist: song.artist,
         art: song.art,
         preview: song.preview,
         live: !!song.live
      };

      const token = ++playToken;
      audioRetried = false;
      stopLive();
      unloadAudio();
      wantPlay = true;

      if (currentSong.live) {
         loading = false;
         startLive(currentSong, token);
         setMediaSession();
         notify();
         return;
      }

      loading = true;
      const picked = currentSong;

      // wait a moment before downloading: when skipping quickly, only the song you stop on
      // gets downloaded (the proxy is much slower downloading several at once)
      new Promise(function (resolve) {
         setTimeout(resolve, 250);
      }).then(function () {
         if (token !== playToken) {
            return Promise.reject(new Error("skipped"));
         }

         return resolveMedia(picked.preview);
      }).then(function (url) {
         // another song was picked while this one was loading
         if (token !== playToken) {
            return;
         }

         loading = false;
         audio.src = url;

         // paused while it was loading - keep it ready but don't start it
         if (wantPlay) {
            audio.play().catch(function () {
               // autoplay blocked - the play button still works
            });
         }

         notify();
      }).catch(function () {
         // couldn't get the song through the proxy - play will try again
         if (token === playToken) {
            loading = false;
            notify();
         }
      });

      addToHistory(currentSong);
      setMediaSession();
      notify();
   }

   function setMediaSession() {
      if ("mediaSession" in navigator && window.MediaMetadata && currentSong) {
         navigator.mediaSession.metadata = new window.MediaMetadata({
            title: currentSong.title,
            artist: currentSong.artist,
            artwork: currentSong.art ? [{ src: currentSong.art, sizes: "400x400", type: "image/jpeg" }] : []
         });
      }
   }

   // ---------- live radio ----------
   // a station never "finishes", so it can't be downloaded first like a song preview.
   // through the proxy it's streamed into a MediaSource bit by bit; already-played audio is
   // trimmed so memory doesn't grow. pausing stops the stream; play rejoins it live.

   let liveReader = null;

   function stopLive() {
      if (liveReader) {
         try {
            liveReader.cancel();
         } catch (error) {
            // already closed
         }
         liveReader = null;
      }
   }

   function waitIdle(buffer) {
      return buffer.updating
         ? new Promise(function (resolve) {
            buffer.addEventListener("updateend", resolve, { once: true });
         })
         : Promise.resolve();
   }

   async function liveViaProxy(song, token) {
      const p = proxy();

      if (!p || !p.stream) {
         throw new Error("no proxy");
      }

      const res = await p.stream(song.preview);

      if (token !== playToken) {
         try {
            res.body.cancel();
         } catch (error) {
            // ignore
         }
         return;
      }

      const type = String(res.headers.get("content-type") || "").toLowerCase();
      const mime = type.indexOf("aac") !== -1 ? "audio/aac" : "audio/mpeg";

      if (!window.MediaSource || !window.MediaSource.isTypeSupported(mime)) {
         throw new Error("this browser cannot play that station");
      }

      const source = new window.MediaSource();
      audio.src = URL.createObjectURL(source);

      await new Promise(function (resolve) {
         source.addEventListener("sourceopen", resolve, { once: true });
      });

      const buffer = source.addSourceBuffer(mime);
      buffer.mode = "sequence";

      const reader = res.body.getReader();
      liveReader = reader;

      let pending = [];
      let size = 0;
      let started = false;

      async function flush() {
         if (!size || token !== playToken) {
            return;
         }

         const chunk = new Uint8Array(size);
         let offset = 0;
         pending.forEach(function (part) {
            chunk.set(part, offset);
            offset += part.length;
         });
         pending = [];
         size = 0;

         await waitIdle(buffer);

         // drop audio that has already played so the buffer does not keep growing
         if (buffer.buffered.length && audio.currentTime - buffer.buffered.start(0) > 45) {
            buffer.remove(buffer.buffered.start(0), audio.currentTime - 20);
            await waitIdle(buffer);
         }

         buffer.appendBuffer(chunk);
         await waitIdle(buffer);

         if (!started && token === playToken) {
            started = true;
            audio.play().catch(function () {});
         }
      }

      while (token === playToken) {
         const part = await reader.read();

         if (part.done) {
            break;
         }

         pending.push(part.value);
         size += part.value.length;

         // feed it in roughly every 32 KB (about 2 seconds of 128 kbps radio)
         if (size >= 32768) {
            await flush();
         }
      }

      await flush();
   }

   function startLive(song, token) {
      const p = proxy();
      const mode = p ? p.mode : "off";
      // "always" goes through the proxy; otherwise try the station directly first
      // (plain http:// stations cannot play directly on an https site)
      const direct = mode !== "always" && /^https:/i.test(song.preview);

      if (direct) {
         audio.src = song.preview;
         audio.play().catch(function () {});
         return;
      }

      liveViaProxy(song, token).catch(function (error) {
         console.warn("[radio]", error.message);
      });
   }

   function playFrom(list, index) {
      // copy plain song objects so the list survives the page it came from closing
      queue = Array.from(list || []).map(function (s) {
         return { id: s.id, title: s.title, artist: s.artist, art: s.art, preview: s.preview, live: !!s.live };
      });
      queueIndex = index;
      playSong(queue[queueIndex]);
   }

   function step(direction) {
      if (!queue.length) {
         return;
      }

      queueIndex = (queueIndex + direction + queue.length) % queue.length;
      playSong(queue[queueIndex]);
   }

   function toggle() {
      if (!currentSong) {
         return;
      }

      if (currentSong.live) {
         if (audio.paused) {
            startLive(currentSong, ++playToken);
         } else {
            playToken++;
            stopLive();
            audio.pause();
         }
         return;
      }

      // still downloading: just remember whether it should start when it's ready
      if (loading) {
         wantPlay = !wantPlay;
         notify();
         return;
      }

      // nothing loaded (the download failed) - try this song again
      if (!audio.getAttribute("src")) {
         playSong(currentSong);
         return;
      }

      if (audio.paused) {
         wantPlay = true;
         audio.play().catch(function () {});
      } else {
         wantPlay = false;
         audio.pause();
      }
   }

   function prev() {
      // restart the song if it's a few seconds in, otherwise go back one
      if (audio.currentTime > 3) {
         audio.currentTime = 0;
      } else {
         step(-1);
      }
   }

   function stop() {
      playToken++;
      loading = false;
      wantPlay = false;
      stopLive();
      unloadAudio();
      currentSong = null;
      queue = [];
      queueIndex = -1;
      notify();
   }

   // ---------- the bar ----------

   let bar = null;
   let els = {};

   function formatTime(seconds) {
      seconds = Math.max(0, Math.floor(seconds || 0));
      return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
   }

   function buildBar() {
      const style = document.createElement("style");
      style.textContent = STYLE;
      document.head.appendChild(style);

      bar = document.createElement("div");
      bar.className = "nx-player";
      bar.hidden = true;
      bar.innerHTML =
         '<img class="mp-art" alt="">' +
         '<div class="mp-info"><div class="mp-title"></div><div class="mp-artist"></div></div>' +
         '<div class="mp-controls">' +
            '<button type="button" class="mp-btn mp-prev" aria-label="previous"><i class="fa-solid fa-backward-step"></i></button>' +
            '<button type="button" class="mp-btn mp-play" aria-label="play"><i class="fa-solid fa-play"></i></button>' +
            '<button type="button" class="mp-btn mp-next" aria-label="next"><i class="fa-solid fa-forward-step"></i></button>' +
            '<button type="button" class="mp-btn mp-loop" aria-label="loop"><i class="fa-solid fa-repeat"></i><span class="mp-loop-one">1</span></button>' +
         '</div>' +
         '<div class="mp-progress-wrap">' +
            '<span class="mp-time mp-now">0:00</span>' +
            '<div class="mp-progress"><div class="mp-progress-fill"></div></div>' +
            '<span class="mp-time">0:30</span>' +
            '<button type="button" class="mp-btn mp-speed" aria-label="playback speed" title="playback speed">1x</button>' +
         '</div>' +
         '<span class="mp-live"><span class="mp-live-dot"></span>live</span>' +
         '<button type="button" class="mp-btn mp-fav" aria-label="add to favourites"><i class="fa-regular fa-heart"></i></button>' +
         '<span class="mp-note">30s preview</span>' +
         '<button type="button" class="mp-btn mp-close" aria-label="stop and close"><i class="fa-solid fa-xmark"></i></button>' +
         '<div class="mp-queue"><p class="mp-queue-title">up next</p><div class="mp-queue-list"></div></div>';

      els = {
         art: bar.querySelector(".mp-art"),
         title: bar.querySelector(".mp-title"),
         artist: bar.querySelector(".mp-artist"),
         play: bar.querySelector(".mp-play"),
         fav: bar.querySelector(".mp-fav"),
         now: bar.querySelector(".mp-now"),
         progress: bar.querySelector(".mp-progress"),
         fill: bar.querySelector(".mp-progress-fill")
      };

      // cover that won't load: show the 404 image instead
      els.art.addEventListener("error", function () {
         if (!/\/storage\/images\/404\.png$/.test(els.art.src)) {
            els.art.src = "/storage/images/404.png";
         }
      });

      bar.querySelector(".mp-prev").addEventListener("click", prev);
      bar.querySelector(".mp-next").addEventListener("click", function () {
         step(1);
      });
      els.loop = bar.querySelector(".mp-loop");
      els.loop.addEventListener("click", cycleLoop);
      els.play.addEventListener("click", toggle);
      els.fav.addEventListener("click", function () {
         toggleFavourite(currentSong);
      });
      bar.querySelector(".mp-close").addEventListener("click", stop);

      // speed: each press goes to the next one (0.5x ... 2x, then back to 0.5x)
      els.speed = bar.querySelector(".mp-speed");
      els.speed.addEventListener("click", function () {
         const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
         setSpeed(next);
      });
      setSpeed(speed);

      els.progress.addEventListener("click", function (event) {
         if (!audio.duration) {
            return;
         }

         const rect = els.progress.getBoundingClientRect();
         const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
         audio.currentTime = ratio * audio.duration;
      });

      // control menu: clicking the row itself (not a button) opens the progress bar and
      // loop above it; clicking the row again or anywhere else closes it (delete to undo)
      bar.addEventListener("click", function (event) {
         if (event.target.closest("button") || event.target.closest(".mp-progress-wrap") || event.target.closest(".mp-queue")) {
            return;
         }

         bar.classList.toggle("is-open");
      });

      document.addEventListener("click", function (event) {
         // composedPath: still counts as inside if the clicked item was redrawn (e.g. the queue)
         if (event.composedPath().indexOf(bar) === -1) {
            bar.classList.remove("is-open");
         }
      });

      document.body.appendChild(bar);
      updateBar();
   }

   // up next: the next 5 songs in the list that's playing (wrapping round when loop is on)
   let queueKey = "";

   function renderQueue() {
      const list = bar.querySelector(".mp-queue-list");
      const upcoming = [];

      if (queue.length > 1 && queueIndex >= 0) {
         for (let step = 1; step < queue.length && upcoming.length < 5; step++) {
            let index = queueIndex + step;

            if (index >= queue.length) {
               if (loopMode !== "all") {
                  break;
               }
               index -= queue.length;
            }

            upcoming.push(index);
         }
      }

      bar.classList.toggle("has-queue", upcoming.length > 0);

      // only redraw when it actually changed (keeps pictures from flickering)
      const key = upcoming.join(",") + "|" + queue.length;
      if (key === queueKey) {
         return;
      }
      queueKey = key;
      list.innerHTML = "";

      upcoming.forEach(function (index) {
         const song = queue[index];
         const item = document.createElement("button");
         item.type = "button";
         item.className = "mp-queue-item";
         item.title = "play " + song.title;

         const img = document.createElement("img");
         img.alt = "";
         resolveMedia(song.art).then(function (url) {
            img.src = url || "/storage/images/404.png";
         }).catch(function () {
            img.src = "/storage/images/404.png";
         });

         const text = document.createElement("span");
         const name = document.createElement("span");
         name.className = "mp-queue-name";
         name.textContent = song.title;
         const artist = document.createElement("span");
         artist.className = "mp-queue-artist";
         artist.textContent = song.artist;
         text.append(name, artist);

         item.append(img, text);
         item.addEventListener("click", function () {
            queueIndex = index;
            playSong(queue[index]);
         });

         list.appendChild(item);
      });
   }

   function updateBar() {
      if (!bar) {
         return;
      }

      // always the slim row (the music page used to switch to a full-width bar)
      bar.classList.add("is-mini", "on-game");
      renderQueue();
      bar.classList.toggle("is-live", !!currentSong && !!currentSong.live);
      bar.hidden = !currentSong;

      if (!currentSong) {
         return;
      }

      const artFor = currentSong;
      resolveMedia(currentSong.art).then(function (url) {
         if (currentSong === artFor) {
            els.art.src = url || "/storage/images/404.png";
         }
      }).catch(function () {
         if (currentSong === artFor) {
            els.art.src = "/storage/images/404.png";
         }
      });
      els.title.textContent = currentSong.title;
      els.artist.textContent = currentSong.artist;

      const playing = loading ? wantPlay : !audio.paused;
      els.play.innerHTML = playing ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-play"></i>';
      els.play.setAttribute("aria-label", playing ? "pause" : "play");

      if (els.loop) {
         els.loop.classList.toggle("is-on", loopMode !== "off");
         els.loop.classList.toggle("is-one", loopMode === "one");
         els.loop.setAttribute("aria-label", loopMode === "one" ? "loop: this song" : loopMode === "all" ? "loop: all songs" : "loop: off");
         els.loop.title = els.loop.getAttribute("aria-label");
      }

      const fav = isFavourite(currentSong);
      els.fav.classList.toggle("is-on", fav);
      els.fav.innerHTML = fav ? '<i class="fa-solid fa-heart"></i>' : '<i class="fa-regular fa-heart"></i>';
      els.fav.setAttribute("aria-label", fav ? "remove from favourites" : "add to favourites");
   }

   audio.addEventListener("timeupdate", function () {
      if (!bar) {
         return;
      }

      const ratio = audio.duration ? audio.currentTime / audio.duration : 0;
      els.fill.style.width = (ratio * 100) + "%";
      els.now.textContent = formatTime(audio.currentTime);
   });

   // couldn't play the song directly - try through the proxy once ("fallback" mode)
   audio.addEventListener("error", function () {
      const p = proxy();

      if (!currentSong || audioRetried || !p || !audio.getAttribute("src")) {
         return;
      }

      audioRetried = true;
      const token = playToken;

      // a station that will not play directly: stream it through the proxy instead
      if (currentSong.live) {
         liveViaProxy(currentSong, token).catch(function () {});
         return;
      }

      p.fallback(currentSong.preview).then(function (url) {
         if (token === playToken) {
            audio.src = url;
            audio.play().catch(function () {});
         }
      }).catch(function () {});
   });

   audio.addEventListener("play", notify);
   audio.addEventListener("pause", notify);
   audio.addEventListener("ended", function () {
      if (currentSong && currentSong.live) {
         return;
      }

      if (loopMode === "one") {
         audio.currentTime = 0;
         audio.play().catch(function () {});
         return;
      }

      // loop off: stop after the last song in the list
      if (loopMode === "off" && queueIndex >= queue.length - 1) {
         notify();
         return;
      }

      step(1);
   });

   if ("mediaSession" in navigator) {
      navigator.mediaSession.setActionHandler("previoustrack", prev);
      navigator.mediaSession.setActionHandler("nexttrack", function () {
         step(1);
      });
   }

   window.nexusMusic = {
      playFrom: playFrom,
      toggle: toggle,
      next: function () {
         step(1);
      },
      prev: prev,
      stop: stop,
      current: function () {
         return currentSong;
      },
      isPlaying: function () {
         return !!currentSong && (loading ? wantPlay : !audio.paused);
      },
      isFavourite: isFavourite,
      toggleFavourite: toggleFavourite,
      subscribe: subscribe,
      // the music page switches to the wide bar while it's open, and back to mini when it closes
      setMode: function (next) {
         mode = next === "full" ? "full" : "mini";
         updateBar();
      }
   };

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", buildBar);
   } else {
      buildBar();
   }
}());
