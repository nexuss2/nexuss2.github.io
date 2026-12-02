// nexus music page (beta)
// songs come from iTunes (free, no key): the UK top songs chart and iTunes search.
// the radio tab lists live stations from radio browser (free, no key).
// playlists are made here and saved in this browser.
// iTunes only gives 30-second previews, which is what plays.
// playing is done by the shared player (music-player.js), which lives in the main nexus page,
// so music keeps going when you switch to games or other pages.
(function () {
   // top songs come from this country's chart (picked next to the tabs, uk by default)
   const COUNTRY_KEY = "nexusMusicCountry";
   let COUNTRY = "gb";
   try {
      COUNTRY = localStorage.getItem(COUNTRY_KEY) || "gb";
   } catch (error) {
      // ignore
   }

   function chartUrl() {
      return "https://itunes.apple.com/" + COUNTRY + "/rss/topsongs/limit=50/json";
   }
   const SEARCH_URL = "https://itunes.apple.com/search";
   const FAV_KEY = "nexusMusicFavourites";

   // radio stations come from radio browser (free directory, no key). MP3 streams only, since
   // those stream reliably through the proxy. a couple of servers in case one is down.
   const RADIO_SERVERS = ["https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info"];
   const RADIO_HEADERS = { "User-Agent": "nexus-music/1.0" };

   // shown for any cover or station logo that won't load (or doesn't exist)
   const BROKEN_IMAGE = "/storage/images/404.png";
   const HISTORY_KEY = "nexusMusicHistory";
   const PLAYLIST_KEY = "nexusMusicPlaylists";

   const player = window.nexusMusic;

   // charts, search and covers go through music-proxy.js (wisp) when it's switched on
   const proxy = window.nexusMusicProxy || {
      getJson: async function (url) {
         return (await fetch(url)).json();
      },
      mediaUrl: function (url) {
         return Promise.resolve(url);
      },
      fallback: function () {
         return Promise.reject(new Error("no proxy"));
      }
   };
   const grid = document.getElementById("musicGrid");
   const status = document.getElementById("musicStatus");
   const search = document.getElementById("musicSearch");
   const tabs = Array.from(document.querySelectorAll(".music-tab"));
   const head = document.getElementById("playlistHead");

   // one saved chart per country, so switching back is instant
   const chartCache = {};
   let radioCache = null;
   let activeTab = "charts";
   let searchTimer = null;
   let searchToken = 0;
   let openPlaylistId = null;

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
   // (low wifi mode keeps them small to use less data)
   function bigArt(url) {
      let size = "400x400";

      try {
         if (localStorage.getItem("nexusLowWifiMode") === "true") {
            size = "100x100";
         }
      } catch (error) {
         // storage blocked, keep the big size
      }

      return String(url || "").replace(/\/\d+x\d+(bb)?\.(jpg|png)$/i, "/" + size + "bb.jpg");
   }

   async function loadChart() {
      if (chartCache[COUNTRY]) {
         return chartCache[COUNTRY];
      }

      const country = COUNTRY;

      const json = await proxy.getJson(chartUrl());
      const entries = (json.feed && json.feed.entry) || [];

      chartCache[country] = entries.map(function (entry) {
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

      return chartCache[country];
   }

   async function searchSongs(term) {
      const params = new URLSearchParams({
         term: term,
         entity: "song",
         limit: "48",
         country: COUNTRY
      });

      const json = await proxy.getJson(SEARCH_URL + "?" + params.toString());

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

   // ---------- radio ----------

   async function radioRequest(path) {
      let lastError = null;

      for (const server of RADIO_SERVERS) {
         try {
            return await proxy.getJson(server + path, RADIO_HEADERS);
         } catch (error) {
            lastError = error;
         }
      }

      throw lastError || new Error("radio directory unavailable");
   }

   function toStations(list) {
      const seen = new Set();

      return (list || []).filter(function (st) {
         // skip duplicates of the same stream and stations without a working stream address
         const key = st.url_resolved;
         if (!key || seen.has(key)) {
            return false;
         }
         seen.add(key);
         return true;
      }).map(function (st) {
         const tags = String(st.tags || "").split(",").filter(Boolean).slice(0, 2).join(", ");

         return {
            id: "radio:" + st.stationuuid,
            title: String(st.name || "radio").trim(),
            artist: tags || st.country || "radio",
            art: st.favicon || BROKEN_IMAGE,
            preview: st.url_resolved,
            live: true
         };
      });
   }

   async function loadRadio() {
      if (radioCache) {
         return radioCache;
      }

      const params = new URLSearchParams({
         countrycode: "GB",
         codec: "MP3",
         order: "clickcount",
         reverse: "true",
         hidebroken: "true",
         limit: "48"
      });

      radioCache = toStations(await radioRequest("/json/stations/search?" + params.toString()));
      return radioCache;
   }

   async function searchRadio(term) {
      const params = new URLSearchParams({
         name: term,
         codec: "MP3",
         order: "clickcount",
         reverse: "true",
         hidebroken: "true",
         limit: "48"
      });

      return toStations(await radioRequest("/json/stations/search?" + params.toString()));
   }

   // ---------- playlists ----------
   // saved in this browser as [{ id, name, songs: [song] }]. songs are added with the + on any
   // song card; inside a playlist that button becomes an x to take the song out.

   function readPlaylists() {
      return readList(PLAYLIST_KEY).filter(function (p) {
         return p && p.id && Array.isArray(p.songs);
      });
   }

   function savePlaylists(list) {
      try {
         localStorage.setItem(PLAYLIST_KEY, JSON.stringify(list));
      } catch (error) {
         // storage full or blocked
      }
   }

   function plainSong(song) {
      return {
         id: song.id,
         title: song.title,
         artist: song.artist,
         art: song.art,
         preview: song.preview,
         live: !!song.live
      };
   }

   function createPlaylist(name, firstSong) {
      const list = readPlaylists();
      const playlist = {
         id: "pl" + Date.now().toString(36),
         name: name,
         songs: firstSong ? [plainSong(firstSong)] : []
      };
      list.push(playlist);
      savePlaylists(list);
      return playlist;
   }

   function updatePlaylist(id, change) {
      const list = readPlaylists();
      const playlist = list.find(function (p) {
         return p.id === id;
      });

      if (playlist) {
         change(playlist);
         savePlaylists(list);
      }

      return playlist;
   }

   function songCount(playlist) {
      const n = playlist.songs.length;
      return n + (n === 1 ? " song" : " songs");
   }

   // small pop-up for naming / deleting a playlist
   function dialog(options) {
      return new Promise(function (resolve) {
         const back = document.createElement("div");
         back.className = "music-dialog-back";

         const box = document.createElement("div");
         box.className = "music-dialog";

         const title = document.createElement("h3");
         title.textContent = options.title;
         box.appendChild(title);

         let input = null;
         if (options.input) {
            input = document.createElement("input");
            input.type = "text";
            input.maxLength = 40;
            input.placeholder = "playlist name";
            input.value = options.value || "";
            box.appendChild(input);
         }

         const row = document.createElement("div");
         row.className = "music-dialog-buttons";

         const cancel = document.createElement("button");
         cancel.type = "button";
         cancel.textContent = "cancel";

         const ok = document.createElement("button");
         ok.type = "button";
         ok.className = "is-main";
         ok.textContent = options.ok || "save";

         row.append(cancel, ok);
         box.appendChild(row);
         back.appendChild(box);
         document.body.appendChild(back);

         function close(result) {
            document.removeEventListener("keydown", onKey, true);
            back.remove();
            resolve(result);
         }

         function submit() {
            if (!input) {
               close(true);
               return;
            }

            const value = input.value.trim();
            if (value) {
               close(value);
            } else {
               input.focus();
            }
         }

         function onKey(event) {
            if (event.key === "Escape") {
               close(null);
            } else if (event.key === "Enter") {
               event.preventDefault();
               submit();
            }
         }

         cancel.addEventListener("click", function () {
            close(null);
         });
         ok.addEventListener("click", submit);
         back.addEventListener("mousedown", function (event) {
            if (event.target === back) {
               close(null);
            }
         });
         document.addEventListener("keydown", onKey, true);

         (input || ok).focus();
         if (input) {
            input.select();
         }
      });
   }

   // the menu that opens from a song's + button
   let menu = null;

   function closeMenu() {
      if (menu) {
         menu.remove();
         menu = null;
         document.removeEventListener("mousedown", outsideMenu, true);
      }
   }

   function outsideMenu(event) {
      if (menu && !menu.contains(event.target) && !event.target.closest(".song-add")) {
         closeMenu();
      }
   }

   function openAddMenu(song, anchor) {
      closeMenu();

      menu = document.createElement("div");
      menu.className = "playlist-menu";

      const heading = document.createElement("p");
      heading.textContent = "add to playlist";
      menu.appendChild(heading);

      readPlaylists().forEach(function (playlist) {
         const item = document.createElement("button");
         item.type = "button";

         const name = document.createElement("span");
         name.textContent = playlist.name;

         const check = document.createElement("i");
         check.className = "fa-solid fa-check";

         function mark() {
            const p = readPlaylists().find(function (x) {
               return x.id === playlist.id;
            });
            const inIt = !!p && p.songs.some(function (x) {
               return x.id === song.id;
            });
            item.classList.toggle("is-in", inIt);
         }

         item.append(name, check);
         mark();

         // click again to take it back out
         item.addEventListener("click", function () {
            updatePlaylist(playlist.id, function (p) {
               const at = p.songs.findIndex(function (x) {
                  return x.id === song.id;
               });

               if (at === -1) {
                  p.songs.push(plainSong(song));
               } else {
                  p.songs.splice(at, 1);
               }
            });
            mark();
         });

         menu.appendChild(item);
      });

      const create = document.createElement("button");
      create.type = "button";
      create.className = "is-new";
      create.innerHTML = '<span><i class="fa-solid fa-plus"></i> new playlist</span>';
      create.addEventListener("click", function () {
         closeMenu();
         dialog({ title: "new playlist", input: true, ok: "create" }).then(function (name) {
            if (name) {
               createPlaylist(name, song);
               status.textContent = "added to " + name;
            }
         });
      });
      menu.appendChild(create);

      document.body.appendChild(menu);

      // under the button, kept on screen
      const rect = anchor.getBoundingClientRect();
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      let top = rect.bottom + 6;

      if (top + height > window.innerHeight - 8) {
         top = Math.max(8, rect.top - height - 6);
      }

      menu.style.left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + "px";
      menu.style.top = top + "px";

      document.addEventListener("mousedown", outsideMenu, true);
   }

   // the playlists tab: a "new playlist" tile, then one tile per playlist
   function showPlaylists() {
      openPlaylistId = null;
      head.hidden = true;
      grid.innerHTML = "";

      const list = readPlaylists();
      status.textContent = list.length ? "" : "make a playlist, then add songs with the + on any song";

      const add = document.createElement("button");
      add.type = "button";
      add.className = "song-card playlist-new";
      add.innerHTML = '<div class="song-art"><i class="fa-solid fa-plus"></i></div><span class="song-name">new playlist</span>';
      add.addEventListener("click", function () {
         dialog({ title: "new playlist", input: true, ok: "create" }).then(function (name) {
            if (name) {
               createPlaylist(name);
               showPlaylists();
            }
         });
      });
      grid.appendChild(add);

      list.forEach(function (playlist) {
         const card = document.createElement("button");
         card.type = "button";
         card.className = "song-card playlist-card";
         card.title = playlist.name;

         const art = document.createElement("div");
         art.className = "song-art";

         // cover: one song shows its art; 2+ songs fill a 2x2 grid (2/4, 3/4, then 4/4)
         const covers = [];
         playlist.songs.forEach(function (song) {
            if (song.art && covers.indexOf(song.art) === -1 && covers.length < 4) {
               covers.push(song.art);
            }
         });

         if (covers.length === 1) {
            const img = document.createElement("img");
            img.alt = "";
            setArt(img, covers[0]);
            art.appendChild(img);
         } else if (covers.length > 1) {
            art.classList.add("playlist-mosaic");

            for (let i = 0; i < 4; i++) {
               const cell = document.createElement("span");

               if (covers[i]) {
                  const img = document.createElement("img");
                  img.alt = "";
                  setArt(img, covers[i]);
                  cell.appendChild(img);
               }

               art.appendChild(cell);
            }
         } else {
            art.innerHTML = '<i class="fa-solid fa-music"></i>';
         }

         const name = document.createElement("span");
         name.className = "song-name";
         name.textContent = playlist.name;

         const count = document.createElement("span");
         count.className = "song-artist";
         count.textContent = songCount(playlist);

         card.append(art, name, count);
         card.addEventListener("click", function () {
            showPlaylist(playlist.id);
         });
         grid.appendChild(card);
      });

      refresh();
   }

   function headButton(icon, label, onClick) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "playlist-button";
      button.innerHTML = '<i class="fa-solid ' + icon + '"></i>';
      button.append(label ? " " + label : "");
      button.title = label || "";
      button.addEventListener("click", onClick);
      return button;
   }

   // one playlist: its songs, plus play / shuffle / rename / delete
   function showPlaylist(id) {
      const playlist = readPlaylists().find(function (p) {
         return p.id === id;
      });

      if (!playlist) {
         showPlaylists();
         return;
      }

      openPlaylistId = id;
      head.hidden = false;
      head.innerHTML = "";

      const back = headButton("fa-arrow-left", "", showPlaylists);
      back.title = "back to playlists";

      const info = document.createElement("div");
      info.className = "playlist-info";

      const name = document.createElement("h2");
      name.textContent = playlist.name;

      const count = document.createElement("span");
      count.textContent = songCount(playlist);

      info.append(name, count);

      const play = headButton("fa-play", "play", function () {
         if (playlist.songs.length) {
            player.playFrom(playlist.songs, 0);
         }
      });

      const shuffle = headButton("fa-shuffle", "shuffle", function () {
         const songs = playlist.songs.slice();
         for (let i = songs.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const t = songs[i];
            songs[i] = songs[j];
            songs[j] = t;
         }
         if (songs.length) {
            player.playFrom(songs, 0);
         }
      });

      const rename = headButton("fa-pen", "", function () {
         dialog({ title: "rename playlist", input: true, value: playlist.name }).then(function (value) {
            if (value) {
               updatePlaylist(id, function (p) {
                  p.name = value;
               });
               showPlaylist(id);
            }
         });
      });
      rename.title = "rename";

      const remove = headButton("fa-trash", "", function () {
         dialog({ title: "delete “" + playlist.name + "”?", ok: "delete" }).then(function (yes) {
            if (yes) {
               savePlaylists(readPlaylists().filter(function (p) {
                  return p.id !== id;
               }));
               showPlaylists();
            }
         });
      });
      remove.title = "delete";

      head.append(back, info, play, shuffle, rename, remove);

      render(playlist.songs, "no songs yet - add some with the + on any song", { playlist: id });
   }

   // ---------- drawing the grid ----------

   // enough placeholders to fill whole rows down the screen, like the games page
   // (it used to always be 18, which left a couple hanging on a short last row)
   function loadingCount() {
      const probe = document.createElement("div");
      probe.className = "game-skeleton";
      grid.appendChild(probe);

      const tile = probe.getBoundingClientRect().width || 150;
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 20;
      const width = grid.getBoundingClientRect().width || window.innerWidth;

      probe.remove();

      const columns = Math.max(1, Math.floor((width + gap) / (tile + gap)));
      const rows = Math.max(2, Math.ceil(window.innerHeight / (tile + gap)));
      return columns * rows;
   }

   function showLoading() {
      grid.innerHTML = "";

      const count = loadingCount();

      for (let i = 0; i < count; i++) {
         const tile = document.createElement("div");
         tile.className = "game-skeleton";
         tile.setAttribute("aria-hidden", "true");
         grid.appendChild(tile);
      }
   }

   function setArt(img, src) {
      proxy.mediaUrl(src).then(function (url) {
         img.src = url || BROKEN_IMAGE;
      }).catch(function () {
         // the proxy couldn't fetch it at all
         img.src = BROKEN_IMAGE;
      });

      // couldn't load the cover - try through the proxy once, then show the 404 image
      img.addEventListener("error", function () {
         proxy.fallback(src).then(function (url) {
            img.src = url;
         }).catch(function () {
            img.src = BROKEN_IMAGE;
         });

         img.addEventListener("error", function () {
            img.src = BROKEN_IMAGE;
         }, { once: true });
      }, { once: true });
   }

   // options.playlist: these are that playlist's songs, so the button removes instead of adds
   function render(list, emptyText, options) {
      const inPlaylist = options && options.playlist;

      closeMenu();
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
         img.alt = "";
         img.loading = "lazy";

         setArt(img, song.art);

         const playing = document.createElement("span");
         playing.className = "song-playing";
         playing.innerHTML = '<i class="fa-solid fa-volume-high"></i>';

         // + adds to a playlist; inside a playlist it's an x that takes the song out.
         // (a span, since the card itself is a button)
         const action = document.createElement("span");
         action.className = "song-add";
         action.setAttribute("role", "button");
         action.title = inPlaylist ? "remove from playlist" : "add to playlist";
         action.innerHTML = inPlaylist ? '<i class="fa-solid fa-xmark"></i>' : '<i class="fa-solid fa-plus"></i>';
         action.addEventListener("click", function (event) {
            event.stopPropagation();

            if (inPlaylist) {
               updatePlaylist(inPlaylist, function (p) {
                  p.songs = p.songs.filter(function (x) {
                     return x.id !== song.id;
                  });
               });
               showPlaylist(inPlaylist);
            } else if (menu && menu.dataset.song === song.id) {
               closeMenu();
            } else {
               openAddMenu(song, action);
               menu.dataset.song = song.id;
            }
         });

         art.append(img, playing, action);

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

   // shuffle (favourites and history) and clear all (history), in a row above the songs
   function shuffled(list) {
      const songs = list.slice();
      for (let i = songs.length - 1; i > 0; i--) {
         const j = Math.floor(Math.random() * (i + 1));
         const t = songs[i];
         songs[i] = songs[j];
         songs[j] = t;
      }
      return songs;
   }

   function showListButtons(list, isHistory) {
      head.innerHTML = "";
      head.hidden = list.length === 0;

      if (!list.length) {
         return;
      }

      const spacer = document.createElement("div");
      spacer.className = "playlist-info";

      const shuffle = headButton("fa-shuffle", "shuffle", function () {
         const songs = shuffled(readList(isHistory ? HISTORY_KEY : FAV_KEY));
         if (songs.length) {
            player.playFrom(songs, 0);
         }
      });

      head.append(spacer, shuffle);

      if (isHistory) {
         const clear = headButton("fa-trash", "clear all", function () {
            dialog({ title: "clear all history?", ok: "clear" }).then(function (yes) {
               if (yes) {
                  try {
                     localStorage.removeItem(HISTORY_KEY);
                  } catch (error) {
                     // ignore
                  }
                  showTab("history");
               }
            });
         });
         head.append(clear);
      }
   }

   async function showTab(tab) {
      activeTab = tab;
      document.body.classList.toggle("on-charts", tab === "charts");
      search.placeholder = tab === "radio" ? "search radio stations..." : "search songs or artists...";

      tabs.forEach(function (button) {
         const on = button.dataset.tab === tab;
         button.classList.toggle("is-active", on);
         button.setAttribute("aria-selected", on ? "true" : "false");
      });

      head.hidden = true;

      if (tab === "playlists") {
         if (openPlaylistId) {
            showPlaylist(openPlaylistId);
         } else {
            showPlaylists();
         }
         return;
      }

      if (tab === "favourites") {
         const favs = readList(FAV_KEY);
         render(favs, "no favourites yet - tap the heart on the player to save a song");
         showListButtons(favs, false);
         return;
      }

      if (tab === "history") {
         const history = readList(HISTORY_KEY);
         render(history, "nothing played yet");
         showListButtons(history, true);
         return;
      }

      if (tab === "radio") {
         showLoading();
         status.textContent = "";

         try {
            const stations = await loadRadio();

            // you switched tab or started searching while this was loading
            if (activeTab !== "radio" || search.value.trim()) {
               return;
            }

            render(stations, "couldn't load radio stations right now");
         } catch (error) {
            grid.innerHTML = "";
            status.textContent = "couldn't load radio stations - check your connection";
         }
         return;
      }

      showLoading();
      status.textContent = "";

      try {
         const songs = await loadChart();

         // you switched tab or started searching while this was loading
         if (activeTab !== "charts" || search.value.trim()) {
            return;
         }

         render(songs, "couldn't load the chart right now");
      } catch (error) {
         grid.innerHTML = "";
         status.textContent = "couldn't load the chart - check your connection";
      }
   }

   async function runSearch(term) {
      const token = ++searchToken;

      tabs.forEach(function (button) {
         button.classList.toggle("is-active", activeTab === "radio" && button.dataset.tab === "radio");
      });

      head.hidden = true;
      showLoading();
      status.textContent = "";

      const radio = activeTab === "radio";

      try {
         const results = radio ? await searchRadio(term) : await searchSongs(term);

         // a newer search started while this one was loading
         if (token !== searchToken) {
            return;
         }

         render(results, (radio ? "no stations found for “" : "no songs found for “") + term + "”");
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

   const countrySelect = document.getElementById("musicCountry");

   if (countrySelect) {
      countrySelect.value = COUNTRY;
      if (countrySelect.value !== COUNTRY) {
         COUNTRY = "gb";
         countrySelect.value = "gb";
      }

      countrySelect.addEventListener("change", function () {
         COUNTRY = countrySelect.value;
         try {
            localStorage.setItem(COUNTRY_KEY, COUNTRY);
         } catch (error) {
            // ignore
         }
         search.value = "";
         searchToken++;
         showTab("charts");
      });
   }

   tabs.forEach(function (button) {
      button.addEventListener("click", function () {
         search.value = "";
         searchToken++;
         openPlaylistId = null;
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
      closeMenu();

      if (player.setMode) {
         player.setMode("mini");
      }
   });

   showTab("charts");
}());
