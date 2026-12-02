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
   `;

   const audio = new Audio();
   audio.preload = "none";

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
         preview: song.preview
      };

      audio.src = currentSong.preview;
      audio.play().catch(function () {
         // autoplay blocked - the play button still works
      });

      addToHistory(currentSong);

      if ("mediaSession" in navigator && window.MediaMetadata) {
         navigator.mediaSession.metadata = new window.MediaMetadata({
            title: currentSong.title,
            artist: currentSong.artist,
            artwork: [{ src: currentSong.art, sizes: "400x400", type: "image/jpeg" }]
         });
      }

      notify();
   }

   function playFrom(list, index) {
      // copy plain song objects so the list survives the page it came from closing
      queue = Array.from(list || []).map(function (s) {
         return { id: s.id, title: s.title, artist: s.artist, art: s.art, preview: s.preview };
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

      if (audio.paused) {
         audio.play().catch(function () {});
      } else {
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
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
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
         '</div>' +
         '<div class="mp-progress-wrap">' +
            '<span class="mp-time mp-now">0:00</span>' +
            '<div class="mp-progress"><div class="mp-progress-fill"></div></div>' +
            '<span class="mp-time">0:30</span>' +
         '</div>' +
         '<button type="button" class="mp-btn mp-fav" aria-label="add to favourites"><i class="fa-regular fa-heart"></i></button>' +
         '<span class="mp-note">30s preview</span>' +
         '<button type="button" class="mp-btn mp-close" aria-label="stop and close"><i class="fa-solid fa-xmark"></i></button>';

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

      bar.querySelector(".mp-prev").addEventListener("click", prev);
      bar.querySelector(".mp-next").addEventListener("click", function () {
         step(1);
      });
      els.play.addEventListener("click", toggle);
      els.fav.addEventListener("click", function () {
         toggleFavourite(currentSong);
      });
      bar.querySelector(".mp-close").addEventListener("click", stop);

      els.progress.addEventListener("click", function (event) {
         if (!audio.duration) {
            return;
         }

         const rect = els.progress.getBoundingClientRect();
         const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
         audio.currentTime = ratio * audio.duration;
      });

      document.body.appendChild(bar);
      updateBar();
   }

   function updateBar() {
      if (!bar) {
         return;
      }

      bar.classList.toggle("is-mini", mode === "mini");
      bar.hidden = !currentSong;

      if (!currentSong) {
         return;
      }

      els.art.src = currentSong.art;
      els.title.textContent = currentSong.title;
      els.artist.textContent = currentSong.artist;

      const playing = !audio.paused;
      els.play.innerHTML = playing ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-play"></i>';
      els.play.setAttribute("aria-label", playing ? "pause" : "play");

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

   audio.addEventListener("play", notify);
   audio.addEventListener("pause", notify);
   audio.addEventListener("ended", function () {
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
         return !!currentSong && !audio.paused;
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
