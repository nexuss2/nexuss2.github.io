





// particle themes - pure black background with rain, snow (christmas), confetti or fireworks
// loaded in the <head> of each main page (next to cursor.js); index.html also injects it into
// any other same-origin page opened in its frame as a fallback
// pages with their own background picture opt out with <html data-nexus-no-theme>
(function () {
   // theme used when nobody has picked one yet - change this after christmas (e.g. to "default")
   const DEFAULT_THEME = "christmas";
   window.NEXUS_DEFAULT_THEME = DEFAULT_THEME;

   if (window.__nexusParticleTheme || document.documentElement.hasAttribute("data-nexus-no-theme")) {
      return;
   }
   window.__nexusParticleTheme = true;

   const STYLE_ID = "particle-theme-style";
   const CANVAS_ID = "particle-theme-canvas";
   const SCRIPT_ID = "particle-theme-script";
   const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || "/storage/themes/particles/theme.js";

   // each theme: how many pixels of screen per particle, how to make one, how to move and draw it
   const THEMES = {
      rain: {
         area: 9000,
         make: function (randomY) {
            const depth = Math.random();

            return {
               x: Math.random() * window.innerWidth,
               y: randomY ? Math.random() * window.innerHeight : -Math.random() * window.innerHeight * 0.3,
               length: 10 + depth * 22,
               speed: 260 + depth * 520,
               alpha: 0.12 + depth * 0.33,
               width: depth > 0.75 ? 1.5 : 1
            };
         },
         step: function (p, dt) {
            p.y += p.speed * dt;
            return p.y - p.length <= window.innerHeight;
         },
         draw: function (ctx, p) {
            ctx.strokeStyle = "rgba(200, 200, 210, " + p.alpha + ")";
            ctx.lineWidth = p.width;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - p.length);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
         }
      },

      // christmas = snow (+ the santa hat on the home page title)
      christmas: {
         // heavier snowfall: roughly twice as many flakes
         area: 3400,
         make: function (randomY) {
            // depth^2 means most flakes are small and far away, with a few big close ones
            const depth = Math.pow(Math.random(), 2);

            return {
               x: Math.random() * window.innerWidth,
               y: randomY ? Math.random() * window.innerHeight : -10 - Math.random() * 60,
               radius: 0.6 + depth * 3.4,
               speed: 20 + depth * 85,
               // a gentle wind pushes everything slightly to the right; close flakes drift more
               drift: 6 + depth * 22,
               sway: 8 + Math.random() * 28,
               swaySpeed: 0.3 + Math.random() * 0.9,
               phase: Math.random() * Math.PI * 2,
               alpha: 0.28 + depth * 0.7,
               angle: Math.random() * Math.PI * 2,
               spin: (Math.random() - 0.5) * 1.2
            };
         },
         step: function (p, dt) {
            p.y += p.speed * dt;
            p.x += p.drift * dt;
            p.phase += p.swaySpeed * dt;
            p.angle += p.spin * dt;
            p.drawX = p.x + Math.sin(p.phase) * p.sway;

            // wrap sideways so flakes never pile up off-screen
            if (p.drawX < -10) {
               p.x += window.innerWidth + 20;
            } else if (p.drawX > window.innerWidth + 10) {
               p.x -= window.innerWidth + 20;
            }

            return p.y - p.radius <= window.innerHeight;
         },
         // a six-armed snowflake (each arm with two pairs of side branches), drawn once onto a
         // small canvas and stamped for every flake - far cheaper than drawing lines every frame
         sprite: null,
         makeSprite: function () {
            const size = 64;
            const c = size / 2;
            const arm = size * 0.44;
            const sprite = document.createElement("canvas");
            sprite.width = size;
            sprite.height = size;

            const g = sprite.getContext("2d");
            g.strokeStyle = "#ffffff";
            g.lineCap = "round";
            g.lineWidth = size * 0.06;
            g.translate(c, c);

            for (let i = 0; i < 6; i++) {
               g.save();
               g.rotate((Math.PI / 3) * i);

               g.beginPath();
               g.moveTo(0, 0);
               g.lineTo(0, -arm);

               // side branches part-way along the arm
               [0.45, 0.72].forEach(function (at) {
                  const len = arm * (at < 0.6 ? 0.32 : 0.22);
                  g.moveTo(0, -arm * at);
                  g.lineTo(-len * 0.7, -arm * at - len * 0.7);
                  g.moveTo(0, -arm * at);
                  g.lineTo(len * 0.7, -arm * at - len * 0.7);
               });

               g.stroke();
               g.restore();
            }

            return sprite;
         },
         draw: function (ctx, p) {
            // tiny distant flakes stay as dots - a snowflake that small just looks like a dot
            if (p.radius < 1.6) {
               ctx.fillStyle = "rgba(255, 255, 255, " + p.alpha + ")";
               ctx.beginPath();
               ctx.arc(p.drawX, p.y, p.radius, 0, Math.PI * 2);
               ctx.fill();
               return;
            }

            const theme = THEMES.christmas;
            if (!theme.sprite) {
               theme.sprite = theme.makeSprite();
            }

            const size = p.radius * 4.2;

            ctx.save();
            ctx.translate(p.drawX, p.y);
            ctx.rotate(p.angle);
            ctx.globalAlpha = p.alpha;
            ctx.drawImage(theme.sprite, -size / 2, -size / 2, size, size);
            ctx.restore();
         }
      },

      // confetti = bright paper pieces that tumble, flip and drift as they fall
      confetti: {
         area: 9000,
         colors: ["#ff595e", "#ffca3a", "#8ac926", "#1982c4", "#6a4c93", "#ff924c", "#52d1dc", "#ff6fb5"],
         make: function (randomY) {
            const depth = Math.random();
            const colors = THEMES.confetti.colors;

            return {
               x: Math.random() * window.innerWidth,
               y: randomY ? Math.random() * window.innerHeight : -20 - Math.random() * 60,
               w: 5 + depth * 6,
               h: 8 + depth * 8,
               color: colors[Math.floor(Math.random() * colors.length)],
               speed: 45 + depth * 90,
               drift: (Math.random() - 0.5) * 40,
               sway: 8 + Math.random() * 18,
               swaySpeed: 0.8 + Math.random() * 1.4,
               phase: Math.random() * Math.PI * 2,
               angle: Math.random() * Math.PI * 2,
               spin: (Math.random() - 0.5) * 6,
               flip: Math.random() * Math.PI * 2,
               flipSpeed: 3 + Math.random() * 5,
               alpha: 0.7 + depth * 0.3
            };
         },
         step: function (p, dt) {
            p.y += p.speed * dt;
            p.x += p.drift * dt;
            p.phase += p.swaySpeed * dt;
            p.angle += p.spin * dt;
            p.flip += p.flipSpeed * dt;
            p.drawX = p.x + Math.sin(p.phase) * p.sway;

            // wrap sideways so pieces never pile up off-screen
            if (p.drawX < -20) {
               p.x += window.innerWidth + 40;
            } else if (p.drawX > window.innerWidth + 20) {
               p.x -= window.innerWidth + 40;
            }

            return p.y - p.h <= window.innerHeight;
         },
         draw: function (ctx, p) {
            // squash one side with cos() so the piece looks like it's flipping over
            const flip = Math.cos(p.flip);

            ctx.save();
            ctx.translate(p.drawX, p.y);
            ctx.rotate(p.angle);
            ctx.scale(1, flip);
            ctx.globalAlpha = p.alpha * (0.6 + 0.4 * Math.abs(flip));
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
         }
      },

      // popcorn = puffy kernels tumbling down. unlocked by finishing nexus's story on the movies page
      popcorn: {
         area: 16000,
         make: function (randomY) {
            const depth = Math.random();

            return {
               x: Math.random() * window.innerWidth,
               y: randomY ? Math.random() * window.innerHeight : -20 - Math.random() * 60,
               size: 9 + depth * 13,
               speed: 50 + depth * 110,
               sway: 6 + Math.random() * 14,
               swaySpeed: 0.6 + Math.random() * 1.2,
               phase: Math.random() * Math.PI * 2,
               angle: Math.random() * Math.PI * 2,
               spin: (Math.random() - 0.5) * 2.5,
               kind: Math.floor(Math.random() * 3),
               alpha: 0.75 + depth * 0.25
            };
         },
         step: function (p, dt) {
            p.y += p.speed * dt;
            p.phase += p.swaySpeed * dt;
            p.angle += p.spin * dt;
            p.drawX = p.x + Math.sin(p.phase) * p.sway;
            return p.y - p.size <= window.innerHeight;
         },
         // three kernel shapes, each drawn once onto a small canvas and stamped
         sprites: null,
         makeSprites: function () {
            // [x, y, radius] puffs for each shape, on a 64px square
            const shapes = [
               [[32, 24, 14], [20, 36, 12], [43, 37, 13], [31, 44, 10]],
               [[26, 27, 13], [40, 25, 12], [34, 40, 14], [21, 41, 9]],
               [[32, 30, 15], [19, 25, 9], [45, 28, 10], [27, 44, 11], [41, 43, 9]]
            ];

            return shapes.map(function (puffs) {
               const sprite = document.createElement("canvas");
               sprite.width = 64;
               sprite.height = 64;
               const g = sprite.getContext("2d");

               // soft shadow edge, then the fluffy white, then a lighter top on each puff
               puffs.forEach(function (puff) {
                  g.fillStyle = "#e8d4a8";
                  g.beginPath();
                  g.arc(puff[0], puff[1] + 1.5, puff[2], 0, Math.PI * 2);
                  g.fill();
               });
               puffs.forEach(function (puff) {
                  g.fillStyle = "#fff6e0";
                  g.beginPath();
                  g.arc(puff[0], puff[1], puff[2] - 1.5, 0, Math.PI * 2);
                  g.fill();
               });
               puffs.forEach(function (puff) {
                  g.fillStyle = "rgba(255, 255, 255, 0.9)";
                  g.beginPath();
                  g.arc(puff[0] - puff[2] * 0.3, puff[1] - puff[2] * 0.3, puff[2] * 0.4, 0, Math.PI * 2);
                  g.fill();
               });

               // the golden bit of husk in the middle
               g.fillStyle = "#e0a63a";
               g.beginPath();
               g.ellipse(puffs[0][0] + 2, puffs[0][1] + puffs[0][2] * 0.55, 4.5, 3, 0.4, 0, Math.PI * 2);
               g.fill();

               return sprite;
            });
         },
         draw: function (ctx, p) {
            const theme = THEMES.popcorn;
            if (!theme.sprites) {
               theme.sprites = theme.makeSprites();
            }

            const size = p.size * 1.6;

            ctx.save();
            ctx.translate(p.drawX, p.y);
            ctx.rotate(p.angle);
            ctx.globalAlpha = p.alpha;
            ctx.drawImage(theme.sprites[p.kind], -size / 2, -size / 2, size, size);
            ctx.restore();
         }
      },

      // fireworks = each "particle" is one firework: a rocket that rises, bursts into sparks,
      // and is replaced by a new one once every spark has faded
      // ocean = bubbles rising up through a deep blue-to-teal gradient (the gradient is in THEME_CSS)
      ocean: {
         area: 14000,
         make: function (randomY) {
            const depth = Math.random();
            return {
               x: Math.random() * window.innerWidth,
               y: randomY ? Math.random() * window.innerHeight : window.innerHeight + 10 + Math.random() * 60,
               radius: 2 + depth * 7,
               speed: 25 + depth * 60,
               sway: 4 + Math.random() * 10,
               swaySpeed: 0.8 + Math.random() * 1.4,
               phase: Math.random() * Math.PI * 2,
               alpha: 0.25 + depth * 0.45
            };
         },
         step: function (p, dt) {
            p.y -= p.speed * dt;
            p.phase += p.swaySpeed * dt;
            p.drawX = p.x + Math.sin(p.phase) * p.sway;
            return p.y + p.radius >= -10;
         },
         draw: function (ctx, p) {
            ctx.globalAlpha = p.alpha;
            ctx.strokeStyle = "#bfefff";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(p.drawX, p.y, p.radius, 0, Math.PI * 2);
            ctx.stroke();
            // the little shine on each bubble
            ctx.fillStyle = "#e8fbff";
            ctx.beginPath();
            ctx.arc(p.drawX - p.radius * 0.35, p.y - p.radius * 0.35, Math.max(0.8, p.radius * 0.22), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
         }
      },

      fireworks: {
         area: 220000,
         min: 3,
         colors: ["#ff595e", "#ffca3a", "#8ac926", "#52d1dc", "#1982c4", "#c77dff", "#ff6fb5", "#ffffff"],
         make: function (randomY) {
            const colors = THEMES.fireworks.colors;
            const w = window.innerWidth;
            const h = window.innerHeight;

            return {
               // wait before launching so fireworks go off one after another, not all at once
               wait: randomY ? Math.random() * 3 : 0.3 + Math.random() * 1.8,
               x: w * (0.1 + Math.random() * 0.8),
               y: h + 10,
               vy: -(h * (0.75 + Math.random() * 0.4)),
               burstY: h * (0.15 + Math.random() * 0.35),
               color: colors[Math.floor(Math.random() * colors.length)],
               color2: Math.random() < 0.35 ? colors[Math.floor(Math.random() * colors.length)] : null,
               trail: [],
               sparks: null
            };
         },
         burst: function (p) {
            const count = 70 + Math.floor(Math.random() * 40);
            const power = 150 + Math.random() * 130;

            p.sparks = [];

            for (let i = 0; i < count; i++) {
               const angle = (i / count) * Math.PI * 2 + Math.random() * 0.2;
               const speed = power * (0.2 + Math.random() * 0.8);

               p.sparks.push({
                  x: p.x,
                  y: p.y,
                  vx: Math.cos(angle) * speed,
                  vy: Math.sin(angle) * speed,
                  life: 1,
                  fade: 0.45 + Math.random() * 0.35,
                  color: p.color2 && i % 2 ? p.color2 : p.color
               });
            }
         },
         step: function (p, dt) {
            if (p.wait > 0) {
               p.wait -= dt;
               return true;
            }

            // rising rocket
            if (!p.sparks) {
               p.trail.push({ x: p.x, y: p.y });
               if (p.trail.length > 8) {
                  p.trail.shift();
               }

               p.y += p.vy * dt;
               p.vy *= 1 - 0.9 * dt;

               if (p.y <= p.burstY || p.vy > -60) {
                  THEMES.fireworks.burst(p);
               }

               return true;
            }

            // sparks spread out, slow down, fall and fade
            let alive = false;

            for (let i = 0; i < p.sparks.length; i++) {
               const s = p.sparks[i];

               if (s.life <= 0) {
                  continue;
               }

               s.vx *= 1 - 1.6 * dt;
               s.vy = s.vy * (1 - 1.6 * dt) + 70 * dt;
               s.x += s.vx * dt;
               s.y += s.vy * dt;
               s.life -= s.fade * dt;

               if (s.life > 0) {
                  alive = true;
               }
            }

            return alive;
         },
         draw: function (ctx, p) {
            if (p.wait > 0) {
               return;
            }

            ctx.save();
            ctx.globalCompositeOperation = "lighter";

            if (!p.sparks) {
               for (let i = 0; i < p.trail.length; i++) {
                  ctx.globalAlpha = (i + 1) / p.trail.length * 0.5;
                  ctx.fillStyle = "#ffd9a0";
                  ctx.fillRect(p.trail[i].x - 1, p.trail[i].y - 1, 2, 2);
               }

               ctx.globalAlpha = 1;
               ctx.fillStyle = "#fff4dc";
               ctx.beginPath();
               ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
               ctx.fill();
            } else {
               for (let i = 0; i < p.sparks.length; i++) {
                  const s = p.sparks[i];

                  if (s.life <= 0) {
                     continue;
                  }

                  ctx.globalAlpha = Math.min(1, s.life * 1.2);
                  ctx.fillStyle = s.color;
                  ctx.beginPath();
                  ctx.arc(s.x, s.y, 1.4 + s.life * 1.6, 0, Math.PI * 2);
                  ctx.fill();
               }
            }

            ctx.restore();
         }
      }
   };

   const THEME_CSS = `
      /* very dark grey at the top fading to near-black at the bottom, fixed to the screen */
      html.particle-theme {
         background: #070707 linear-gradient(to bottom, #0e0e0e 0%, #070707 100%) fixed !important;
      }

      html.particle-theme.theme-ocean {
         background: #03162b linear-gradient(to bottom, #04213d 0%, #052f4a 55%, #06464f 100%) fixed !important;
      }

      /* ocean: the black boxes go see-through so the water shows. the search bars' outer box
         changes and the box inside them goes clear, so there's only one layer */
      html.theme-ocean :is(#uv-form, .search-bar-container, #nexus-announcement, .nx-select-button,
         .settings-card input[type="text"], .settings-card > button, .settings-card .button-row button,
         .settings-card .cursor-choice, .frame-controls button, .player-bar) {
         background: rgba(255, 255, 255, 0.09) !important;
         border-color: rgba(255, 255, 255, 0.18) !important;
      }

      html.theme-ocean :is(#uv-form, .search-bar-container) :is(input, .search-bar, .search-bar-home),
      html.theme-ocean .search-bar-container::before,
      html.theme-ocean .search-bar-container::after {
         background: transparent !important;
         box-shadow: none !important;
      }

      /* the nav bar and open dropdown lists stay solid (deep blue) so they're easy to read */
      html.theme-ocean :is(.nexus-nav, .nx-select-panel, .suggest-list) {
         background: #062a44 !important;
         border-color: rgba(255, 255, 255, 0.16) !important;
         backdrop-filter: none !important;
      }

      html.particle-theme body {
         background: transparent !important;
         background-image: none !important;
      }

      #${CANVAS_ID} {
         position: fixed;
         inset: 0;
         width: 100vw;
         height: 100vh;
         z-index: -1;
         pointer-events: none;
         display: block;
         opacity: 0;
         transition: opacity 350ms ease;
      }

      html.nexus-perf #${CANVAS_ID} {
         display: none !important;
      }
   `;

   let current = null;
   let canvas = null;
   let ctx = null;
   let particles = [];
   let frameId = null;
   let lastTime = 0;
   const FRAME_PAGES = /\/(?:iframe|pframe)\.html$/i;
   const FRAME_FADE_MS = 350;
   let fadeTimer = null;

   function framePage(url) {
      try {
         return FRAME_PAGES.test(new URL(url, location.href).pathname);
      } catch (error) {
         return false;
      }
   }

   function suppressParticles() {
      if (framePage(location.href)) return true;
      const frame = document.getElementById("page-frame");
      if (!frame || !document.body || !document.body.classList.contains("frame-open")) return false;
      if (framePage(frame.src)) return true;
      try {
         return framePage(frame.contentWindow.location.href);
      } catch (error) {
         return false;
      }
   }

   function syncParticleVisibility() {
      clearTimeout(fadeTimer);
      fadeTimer = null;
      if (!canvas) return;
      if (isPerf()) {
         canvas.style.opacity = "0";
         pause();
      } else if (suppressParticles()) {
         canvas.style.opacity = "0";
         fadeTimer = setTimeout(function () {
            fadeTimer = null;
            if (suppressParticles() || isPerf()) pause();
         }, FRAME_FADE_MS + 30);
      } else {
         play();
         canvas.style.opacity = "1";
      }
   }

   function read(key) {
      try {
         return localStorage.getItem(key);
      } catch (error) {
         return null;
      }
   }

   // settings > themes > seasonal themes: the theme follows the time of year where you are.
   //   new year (31 dec - 1 jan): fireworks     december: christmas
   //   winter: snow (christmas without the hat)     spring and autumn: rain     summer: confetti
   // the date and hemisphere come from your rough location (looked up from your ip once a day),
   // so the date is right even if this computer's clock or time zone is off, and seasons flip
   // south of the equator. never overrides minecraft.
   const LOCATION_KEY = "nexusSeasonLocation";
   const LOCATION_URL = "https://ipapi.co/json/";
   const DAY = 24 * 60 * 60 * 1000;
   let locating = false;

   function savedLocation() {
      try {
         const place = JSON.parse(read(LOCATION_KEY) || "null");
         return place && typeof place.tz === "string" ? place : null;
      } catch (error) {
         return null;
      }
   }

   // look the location up in the background (once a day), then redraw with the right season
   function locate() {
      const place = savedLocation();

      if (locating || (place && Date.now() - place.time < DAY)) {
         return;
      }

      locating = true;

      fetch(LOCATION_URL).then(function (res) {
         return res.json();
      }).then(function (data) {
         if (!data || !data.timezone) {
            throw new Error("no location");
         }

         try {
            localStorage.setItem(LOCATION_KEY, JSON.stringify({
               tz: data.timezone,
               south: Number(data.latitude) < 0,
               time: Date.now()
            }));
         } catch (error) {
            // storage blocked
         }

         apply();
         window.dispatchEvent(new Event("nexus-season-change"));
      }).catch(function () {
         // couldn't look it up - the computer's own date is used
      }).finally(function () {
         locating = false;
      });
   }

   // today's month (0-11) and day where you are
   function today() {
      const place = savedLocation();
      const now = new Date();

      if (place) {
         try {
            const parts = new Intl.DateTimeFormat("en-GB", {
               timeZone: place.tz,
               month: "numeric",
               day: "numeric"
            }).formatToParts(now);

            const get = function (type) {
               return Number(parts.find(function (part) {
                  return part.type === type;
               }).value);
            };

            return { month: get("month") - 1, day: get("day"), south: place.south };
         } catch (error) {
            // unknown time zone - fall through
         }
      }

      return { month: now.getMonth(), day: now.getDate(), south: false };
   }

   function currentSeason() {
      const date = today();
      const month = date.month;
      const day = date.day;

      if ((month === 11 && day === 31) || (month === 0 && day === 1)) {
         return { name: "new year", theme: "fireworks" };
      }

      if (month === 11) {
         return { name: "christmas", theme: "christmas" };
      }

      // dec-feb winter, mar-may spring, jun-aug summer, sep-nov autumn (the other way round down south)
      const north = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"];
      const flip = { winter: "summer", summer: "winter", spring: "autumn", autumn: "spring" };
      const name = date.south ? flip[north[month]] : north[month];
      const themes = { winter: "christmas", spring: "rain", summer: "confetti", autumn: "rain" };

      return { name: name, theme: themes[name] };
   }

   function seasonalOn() {
      return read("nexusSeasonalTheme") === "true";
   }

   function seasonalTheme() {
      if (!seasonalOn()) {
         return null;
      }

      locate();
      return currentSeason().theme;
   }

   // the settings page shows which season is in use
   window.nexusSeason = currentSeason;
   window.nexusLocateSeason = locate;

   function selectedTheme() {
      let name = read("nexusTheme") || DEFAULT_THEME;

      // "snow" was renamed to "christmas"
      if (name === "snow") {
         name = "christmas";
      }

      // popcorn only works once it's been unlocked
      if (name === "popcorn" && read("moviesEndUnlocked") !== "true") {
         name = DEFAULT_THEME;
      }

      const season = seasonalTheme();
      if (season && name !== "minecraft") {
         name = season;
      }

      return THEMES[name] ? name : null;
   }

   // settings > themes > particle amount: 0.25 (25%) to 2 (200%), default 1
   function amount() {
      const value = parseFloat(read("nexusParticleAmount"));
      // the slider shows 100% but the real default is 60% of the old amount
      return (value >= 0.25 && value <= 2 ? value : 1) * 0.6;
   }

   function isPerf() {
      return read("nexusPerformanceMode") === "true" || !!read("nexusWallpaper");
   }

   function addStyle() {
      if (document.getElementById(STYLE_ID)) {
         return;
      }

      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = THEME_CSS;
      (document.head || document.documentElement).appendChild(style);
   }

   function resize() {
      if (!canvas || !current) {
         return;
      }

      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * ratio);
      canvas.height = Math.floor(window.innerHeight * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      adjustCount();
   }

   // add or fade out particles to match the screen size and the particle amount setting
   function adjustCount() {
      if (!canvas || !current) {
         return;
      }

      // keep density roughly the same on any screen size
      const theme = THEMES[current];
      const target = Math.max(theme.min || 0, Math.round((window.innerWidth * window.innerHeight) / theme.area * amount()));

      // particles aren't added or dropped all at once - new ones fade in and extra ones fade out
      // (so moving the particle amount slider looks smooth)
      let active = 0;
      particles.forEach(function (particle) {
         if (!particle.leaving) {
            active++;
         }
      });

      // more wanted: first bring back ones that were fading out, then add new ones
      for (let i = particles.length - 1; i >= 0 && active < target; i--) {
         if (particles[i].leaving) {
            particles[i].leaving = false;
            active++;
         }
      }

      while (active < target) {
         const particle = theme.make(true);
         particle.fade = 0;
         particles.push(particle);
         active++;
      }

      // fewer wanted: fade the extra ones out
      for (let i = particles.length - 1; i >= 0 && active > target; i--) {
         if (!particles[i].leaving) {
            particles[i].leaving = true;
            if (particles[i].fade === undefined) {
               particles[i].fade = 1;
            }
            active--;
         }
      }
   }

   // how long a particle takes to fade in or out (seconds)
   const FADE_TIME = 0.7;

   // every particle is drawn through this, so a fading one is drawn see-through
   // (the themes set their own globalAlpha - this multiplies it by the fade)
   let fadeLevel = 1;

   function fadeContext(context) {
      const desc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "globalAlpha");

      if (!desc || !desc.set) {
         return;
      }

      Object.defineProperty(context, "globalAlpha", {
         configurable: true,
         get: function () {
            return desc.get.call(this) / (fadeLevel || 1);
         },
         set: function (value) {
            desc.set.call(this, value * fadeLevel);
         }
      });
   }

   function draw(time) {
      frameId = requestAnimationFrame(draw);

      const theme = THEMES[current];
      const dt = Math.min((time - lastTime) / 1000 || 0, 0.05);
      lastTime = time;

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.lineCap = "round";

      for (let i = 0; i < particles.length; i++) {
         const particle = particles[i];

         // fading in or out
         if (particle.fade !== undefined) {
            if (particle.leaving) {
               particle.fade -= dt / FADE_TIME;

               if (particle.fade <= 0) {
                  particles.splice(i, 1);
                  i--;
                  continue;
               }
            } else if (particle.fade < 1) {
               particle.fade = Math.min(1, particle.fade + dt / FADE_TIME);
            }
         }

         if (!theme.step(particle, dt)) {
            // a particle on its way out isn't replaced
            if (particle.leaving) {
               particles.splice(i, 1);
               i--;
            } else {
               particles[i] = theme.make(false);
            }
            continue;
         }

         fadeLevel = particle.fade === undefined ? 1 : particle.fade;
         ctx.globalAlpha = 1;
         theme.draw(ctx, particle);
      }

      fadeLevel = 1;
      ctx.globalAlpha = 1;
   }

   function play() {
      if (canvas && !frameId && !isPerf()) {
         lastTime = performance.now();
         frameId = requestAnimationFrame(draw);
      }
   }

   function pause() {
      if (frameId) {
         cancelAnimationFrame(frameId);
         frameId = null;
      }
   }

   function stop() {
      clearTimeout(fadeTimer);
      fadeTimer = null;
      pause();
      window.removeEventListener("resize", resize);

      if (canvas) {
         canvas.remove();
         canvas = null;
         ctx = null;
      }

      particles = [];
      current = null;
   }

   function start(name) {
      if (!document.body) {
         return;
      }

      if (current !== name) {
         stop();
      }

      current = name;

      if (!canvas) {
         canvas = document.createElement("canvas");
         canvas.id = CANVAS_ID;
         ctx = canvas.getContext("2d");
         fadeContext(ctx);
         document.body.prepend(canvas);
         window.addEventListener("resize", resize);
         resize();
         void canvas.offsetWidth;
      }

      if (suppressParticles() && !frameId) {
         canvas.style.opacity = "0";
      }
      syncParticleVisibility();
   }

   function apply() {
      const name = selectedTheme();

      if (name) {
         addStyle();
      }

      document.documentElement.classList.toggle("particle-theme", Boolean(name));

      // winter snow is the christmas theme without the santa hat
      document.documentElement.classList.toggle(
         "season-winter",
         name === "christmas" && seasonalOn() && read("nexusTheme") !== "minecraft" && currentSeason().name === "winter"
      );

      // theme-<name> class lets pages add their own extras, e.g. html.theme-christmas
      Object.keys(THEMES).forEach(function (key) {
         document.documentElement.classList.toggle("theme-" + key, key === name);
      });

      if (name) {
         start(name);
      } else {
         stop();
      }
   }

   // index.html: put the theme into any same-origin page opened in the frame that doesn't load it itself
   function injectIntoFrame() {
      const frame = document.getElementById("page-frame");

      if (!frame) {
         return;
      }

      try {
         const doc = frame.contentDocument;

         if (!doc || !doc.body || doc.getElementById(SCRIPT_ID)) {
            return;
         }

         const script = doc.createElement("script");
         script.id = SCRIPT_ID;
         script.src = SCRIPT_SRC;
         doc.body.appendChild(script);
      } catch (error) {
         // cross-origin page, skip
      }
   }

   function init() {
      apply();

      const frame = document.getElementById("page-frame");
      if (frame) {
         frame.addEventListener("load", function () {
            injectIntoFrame();
            syncParticleVisibility();
         });
         const observer = new MutationObserver(syncParticleVisibility);
         observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
         observer.observe(frame, { attributes: true, attributeFilter: ["src"] });
         injectIntoFrame();
         syncParticleVisibility();
      }
   }

   window.addEventListener("storage", function (event) {
      if (event.key === "nexusTheme" || event.key === "nexusPerformanceMode" || event.key === "nexusSeasonalTheme" || event.key === "nexusWallpaper") {
         apply();
      }

      // particle amount changed in settings - fade particles in or out
      if (event.key === "nexusParticleAmount") {
         adjustCount();
      }
   });

   // the settings page changes these on itself too (storage events only reach other pages)
   window.nexusParticlesRefresh = function () {
      apply();
      adjustCount();
   };

   window.addEventListener("message", function (event) {
      if (event.data && event.data.type === "nexus-theme-change") {
         apply();
      }
   });

   // set the black background straight away (script runs in <head>), canvas starts once <body> exists
   if (selectedTheme()) {
      addStyle();
      document.documentElement.classList.add("particle-theme", "theme-" + selectedTheme());
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
   } else {
      init();
   }
}());