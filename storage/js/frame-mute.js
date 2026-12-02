// nexus: the mute button under games and proxied sites (iframe.html / pframe.html)
// mutes everything playing inside #game-frame - games and sites, through any frames inside it:
// - <audio> / <video> elements are muted (and new ones are muted as they start)
// - web audio (what Unity, Construct, Phaser, Howler etc. use) is paused at the source:
//   every audio context the page plays through is suspended, and can't be resumed while muted
// games start unmuted unless settings > "games start muted" is on; the button still toggles.
// only frames on nexus itself can be reached - that includes everything opened through
// phosphur, but not an outside site loaded straight into the frame.
(function () {
   const frame = document.getElementById("game-frame");
   const button = document.getElementById("mute-button");

   if (!frame || !button) {
      return;
   }

   // settings > games start muted (off by default: games start with sound on)
   let muted = false;
   try {
      muted = localStorage.getItem("nexusGamesStartMuted") === "true";
   } catch (error) {
      // ignore
   }

   // ---------- inside one window ----------

   // patch a window once so it reports its audio to us and respects the mute
   function install(win) {
      if (win.__nexusMute) {
         return win.__nexusMute;
      }

      const state = {
         muted: false,
         contexts: new Set(),
         mutedMedia: new Set()
      };

      win.__nexusMute = state;

      // resume() and suspend() both live on AudioContext (not BaseAudioContext)
      const Context = win.AudioContext || win.webkitAudioContext;
      const realResume = Context && Context.prototype.resume;
      const realSuspend = Context && Context.prototype.suspend;

      state.suspend = function (ctx) {
         if (realSuspend && ctx.state === "running" && typeof ctx.suspend === "function") {
            realSuspend.call(ctx).catch(function () {});
         }
      };

      state.resume = function (ctx) {
         if (realResume && ctx.state === "suspended" && typeof ctx.resume === "function") {
            realResume.call(ctx).catch(function () {});
         }
      };

      function track(ctx) {
         if (!ctx || state.contexts.has(ctx)) {
            return;
         }

         state.contexts.add(ctx);

         if (state.muted) {
            state.suspend(ctx);
         }
      }

      state.track = track;

      if (realResume) {
         // the game can't turn its sound back on while muted
         Context.prototype.resume = function () {
            track(this);
            if (state.muted) {
               return Promise.resolve();
            }
            return realResume.apply(this, arguments);
         };
      }

      // any sound being connected or started tells us which audio context it belongs to
      if (win.AudioNode) {
         const realConnect = win.AudioNode.prototype.connect;
         win.AudioNode.prototype.connect = function () {
            track(this.context);
            return realConnect.apply(this, arguments);
         };
      }

      if (win.AudioScheduledSourceNode) {
         const realStart = win.AudioScheduledSourceNode.prototype.start;
         win.AudioScheduledSourceNode.prototype.start = function () {
            track(this.context);
            return realStart.apply(this, arguments);
         };
      }

      // audio engines read things like currentTime all the time - so any audio context the
      // page is using gets found within moments, even one made before this was set up
      function watchGetter(proto, names, onRead) {
         names.forEach(function (name) {
            const desc = proto && Object.getOwnPropertyDescriptor(proto, name);

            if (!desc || !desc.get || !desc.configurable) {
               return;
            }

            Object.defineProperty(proto, name, {
               configurable: true,
               enumerable: desc.enumerable,
               set: desc.set,
               get: function () {
                  onRead(this);
                  return desc.get.call(this);
               }
            });
         });
      }

      const BaseContext = win.BaseAudioContext || Context;
      if (BaseContext) {
         watchGetter(BaseContext.prototype, ["currentTime", "state", "destination"], track);
      }

      // contexts made from now on (a Proxy keeps `instanceof` and subclasses working)
      ["AudioContext", "webkitAudioContext"].forEach(function (name) {
         const Real = win[name];

         if (!Real || Real.__nexusWatched || typeof win.Proxy !== "function") {
            return;
         }

         try {
            const Watched = new win.Proxy(Real, {
               construct: function (target, args, newTarget) {
                  const ctx = Reflect.construct(target, args, newTarget);
                  track(ctx);
                  return ctx;
               }
            });

            Object.defineProperty(Real, "__nexusWatched", { value: true });
            win[name] = Watched;
         } catch (error) {
            // can't replace it in this page - the other hooks still find it
         }
      });

      // <audio> / <video>, including ones that were never added to the page
      state.media = new Set();

      function trackMedia(media) {
         if (!media || state.media.has(media)) {
            return;
         }

         state.media.add(media);

         if (state.muted && !media.muted) {
            media.muted = true;
            state.mutedMedia.add(media);
         }
      }

      state.trackMedia = trackMedia;

      if (win.HTMLMediaElement) {
         const realPlay = win.HTMLMediaElement.prototype.play;
         win.HTMLMediaElement.prototype.play = function () {
            trackMedia(this);
            return realPlay.apply(this, arguments);
         };

         watchGetter(win.HTMLMediaElement.prototype, ["currentTime", "paused"], trackMedia);
      }

      return state;
   }

   // audio contexts some engines keep in a known place (caught even before they play anything)
   function knownContexts(win) {
      const found = [];

      try {
         if (win.WEBAudio && win.WEBAudio.audioContext) {
            found.push(win.WEBAudio.audioContext); // unity
         }
         if (win.Howler && win.Howler.ctx) {
            found.push(win.Howler.ctx); // howler.js
         }
         if (win.createjs && win.createjs.WebAudioPlugin && win.createjs.WebAudioPlugin.context) {
            found.push(win.createjs.WebAudioPlugin.context); // createjs
         }
      } catch (error) {
         // ignore
      }

      return found;
   }

   function applyTo(win, on, depth) {
      let doc;

      try {
         doc = win.document;
         if (!doc) {
            return;
         }
      } catch (error) {
         return; // a site from somewhere else - the browser doesn't let anything reach in
      }

      const state = install(win);
      const wasMuted = state.muted;
      state.muted = on;

      knownContexts(win).forEach(state.track);

      // muted: keep everything paused. unmuting: turn sound back on once (after that the game
      // is free to pause its own audio)
      state.contexts.forEach(function (ctx) {
         if (on) {
            state.suspend(ctx);
         } else if (wasMuted) {
            state.resume(ctx);
         }
      });

      // <audio> and <video> - in the page, plus any playing outside it. a page that turns its
      // own sound back on while muted gets muted again here
      doc.querySelectorAll("audio, video").forEach(state.trackMedia);

      if (on) {
         state.media.forEach(function (media) {
            if (!media.muted) {
               media.muted = true;
               state.mutedMedia.add(media);
            }
         });
      }

      if (!on) {
         state.mutedMedia.forEach(function (media) {
            media.muted = false;
         });
         state.mutedMedia.clear();
      }

      // frames inside frames (game wrappers, phosphur tabs)
      if (depth < 6) {
         doc.querySelectorAll("iframe, frame").forEach(function (child) {
            if (!child.__nexusMuteLoad) {
               child.__nexusMuteLoad = true;
               child.addEventListener("load", function () {
                  apply();
               });
            }

            try {
               if (child.contentWindow) {
                  applyTo(child.contentWindow, on, depth + 1);
               }
            } catch (error) {
               // ignore
            }
         });
      }
   }

   function apply() {
      try {
         if (frame.contentWindow) {
            applyTo(frame.contentWindow, muted, 0);
         }
      } catch (error) {
         // ignore
      }
   }

   // ---------- the button ----------

   function showButton() {
      button.innerHTML = muted
         ? '<i class="fa-solid fa-volume-xmark"></i>'
         : '<i class="fa-solid fa-volume-high"></i>';
      button.setAttribute("aria-label", muted ? "unmute" : "mute");
      button.title = muted ? "unmute" : "mute";
      button.classList.toggle("is-muted", muted);
   }

   button.addEventListener("click", function () {
      muted = !muted;
      showButton();
      apply();
   });

   // a game loading (or moving to another page) gets the current setting straight away
   frame.addEventListener("load", apply);

   // set up new pages and frames quickly so their audio is tracked from the start
   // (cheap: it only walks this game's frames)
   setInterval(apply, 250);

   showButton();
}());
