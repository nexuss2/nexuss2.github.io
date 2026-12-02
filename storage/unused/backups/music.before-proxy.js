// nexus music page (beta)
// songs come from iTunes (free, no key): the UK top songs chart and iTunes search.
// iTunes only gives 30-second previews, which is what plays.
// playing is done by the shared player (music-player.js), which lives in the main nexus page,
// so music keeps going when you switch to games or other pages.
(function () {
   const COUNTRY = "gb";
   const CHART_URL = "https://itunes.apple.com/" + COUNTRY + "/rss/topsongs/limit=50/json";
   const SEARCH_URL = "https://itunes.apple.com/search";
   const FAV_KEY = "nexusMusicFavourites";
   const HISTORY_KEY = "nexusMusicHistory";

   const player = window.nexusMusic;
   const grid = document.getElementById("musicGrid");
   const status = document.getElementById("musicStatus");
   const search = document.getElementById("musicSearch");
   const tabs = Array.from(document.querySelectorAll(".music-tab"));

   let chartCache = null;
   let activeTab = "charts";
   let searchTimer = null;
   let searchToken = 0;

   function readList(key) {
      try {
         const list = JSON.parse(localStorage.getItem(key) || "[]");
         return Array.isArray(list) ? list : [];
      } catch (error) {
         return [];
      }
   }

   // ---------- itunes ----------

   // bigger cover art than the 100px/170px itunes gives by default
   function bigArt(url) {
      return String(url || "").replace(/\/\d+x\d+(bb)?\.(jpg|png)$/i, "/400x400bb.jpg");
   }

   async function loadChart() {
      if (chartCache) {
         return chartCache;
      }

      const res = await fetch(CHART_URL);
      const json = await res.json();
      const entries = (json.feed && json.feed.entry) || [];

      chartCache = entries.map(function (entry) {
         const links = [].concat(entry.link || []);
         const preview = links.find(function (link) {
            return link.attributes && link.attributes["im:assetType"] === "preview";
         });
         const images = entry["im:image"] || [];

         return {
            id: String(entry.id.attributes["im:id"]),
            title: entry["im:name"].label,
            artist: entry["im:artist"].label,
            art: bigArt(images.length ? images[images.length - 1].label : ""),
            preview: preview ? preview.attributes.href : ""
         };
      }).filter(function (song) {
         return song.preview;
      });

      return chartCache;
   }

   async function searchSongs(term) {
      const params = new URLSearchParams({
         term: term,
         entity: "song",
         limit: "48",
         country: COUNTRY
      });

      const res = await fetch(SEARCH_URL + "?" + params.toString());
      const json = await res.json();

      return (json.results || []).filter(function (r) {
         return r.previewUrl;
      }).map(function (r) {
         return {
            id: String(r.trackId),
            title: r.trackName,
            artist: r.artistName,
            art: bigArt(r.artworkUrl100),
            preview: r.previewUrl
         };
      });
   }

   // ---------- drawing the grid ----------

   function showLoading() {
      grid.innerHTML = "";

      for (let i = 0; i < 18; i++) {
         const tile = document.createElement("div");
         tile.className = "game-skeleton";
         tile.setAttribute("aria-hidden", "true");
         grid.appendChild(tile);
      }
   }

   function render(list, emptyText) {
      grid.innerHTML = "";
      status.textContent = list.length ? "" : emptyText;

      list.forEach(function (song, index) {
         const card = document.createElement("button");
         card.type = "button";
         card.className = "song-card";
         card.dataset.id = song.id;
         card.title = song.title + " - " + song.artist;

         const art = document.createElement("div");
         art.className = "song-art";

         const img = document.createElement("img");
         img.src = song.art;
         img.alt = "";
         img.loading = "lazy";

         const playing = document.createElement("span");
         playing.className = "song-playing";
         playing.innerHTML = '<i class="fa-solid fa-volume-high"></i>';

         art.append(img, playing);

         const name = document.createElement("span");
         name.className = "song-name";
         name.textContent = song.title;

         const artist = document.createElement("span");
         artist.className = "song-artist";
         artist.textContent = song.artist;

         card.append(art, name, artist);
         card.addEventListener("click", function () {
            player.playFrom(list, index);
         });

         grid.appendChild(card);
      });

      refresh();
   }

   // mark the playing song, leave room for the player bar, and keep favourites up to date
   function refresh() {
      const current = player.current();
      const playing = player.isPlaying();

      grid.querySelectorAll(".song-card").forEach(function (card) {
         card.classList.toggle("is-playing", !!current && playing && card.dataset.id === current.id);
      });

      document.body.classList.toggle("has-player", !!current);
   }

   // ---------- tabs and search ----------

   async function showTab(tab) {
      activeTab = tab;

      tabs.forEach(function (button) {
         const on = button.dataset.tab === tab;
         button.classList.toggle("is-active", on);
         button.setAttribute("aria-selected", on ? "true" : "false");
      });

      if (tab === "favourites") {
         render(readList(FAV_KEY), "no favourites yet - tap the heart on the player to save a song");
         return;
      }

      if (tab === "history") {
         render(readList(HISTORY_KEY), "nothing played yet");
         return;
      }

      showLoading();
      status.textContent = "";

      try {
         render(await loadChart(), "couldn't load the chart right now");
      } catch (error) {
         grid.innerHTML = "";
         status.textContent = "couldn't load the chart - check your connection";
      }
   }

   async function runSearch(term) {
      const token = ++searchToken;

      tabs.forEach(function (button) {
         button.classList.remove("is-active");
      });

      showLoading();
      status.textContent = "";

      try {
         const results = await searchSongs(term);

         // a newer search started while this one was loading
         if (token !== searchToken) {
            return;
         }

         render(results, "no songs found for “" + term + "”");
      } catch (error) {
         if (token === searchToken) {
            grid.innerHTML = "";
            status.textContent = "search failed - check your connection";
         }
      }
   }

   search.addEventListener("input", function () {
      const term = search.value.trim();
      clearTimeout(searchTimer);

      if (!term) {
         searchToken++;
         showTab(activeTab);
         return;
      }

      searchTimer = setTimeout(function () {
         runSearch(term);
      }, 400);
   });

   tabs.forEach(function (button) {
      button.addEventListener("click", function () {
         search.value = "";
         searchToken++;
         showTab(button.dataset.tab);
      });
   });

   // the player tells us when a song starts, pauses or is favourited
   const unsubscribe = player.subscribe(function () {
      refresh();

      // re-draw favourites if one was added or removed from the player bar
      if (activeTab === "favourites" && !search.value.trim()) {
         const shown = grid.querySelectorAll(".song-card").length;
         if (shown !== readList(FAV_KEY).length) {
            render(readList(FAV_KEY), "no favourites yet - tap the heart on the player to save a song");
         }
      }
   });

   // the wide player bar while this page is open; the small corner card everywhere else
   if (player.setMode) {
      player.setMode("full");
   }

   // stop listening when this page closes (the player keeps playing, back in its corner)
   window.addEventListener("pagehide", function () {
      unsubscribe();

      if (player.setMode) {
         player.setMode("mini");
      }
   });

   showTab("charts");
}());
