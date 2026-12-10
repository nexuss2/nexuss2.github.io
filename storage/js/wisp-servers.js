// nexus: wisp servers with automatic fallback
// the proxy (phosphur search/browsing, music, the ko-fi goal) all go through one wisp server.
// if that server is down, this moves to the next one in the list that works, and so on.
//
// - checking a server is just opening a websocket to it (tiny, no libcurl needed)
// - on the main page the check runs in the background once the site has loaded, at most
//   every 5 minutes, so it never slows anything down
// - phosphur and the music proxy also switch straight away if their server fails mid-use
// the chosen server is saved as phosphur's own setting, so everything uses the same one.
// if all five servers are down, it tries the backup list in /storage/wisp-backup.txt (one
// wss:// address per line). a backup server is never named anywhere - it shows as "server ???" -
// and nexus moves back to one of the five as soon as one works again.
(function () {
   if (window.nexusWisp) {
      return;
   }

   const SERVERS = [
      { name: "server 1 (default)", url: "wss://truffled.lol/wisp/" },
      { name: "server 2", url: "wss://crypto-college.cc/wisp/" },
      { name: "server 3", url: "wss://anura.pro/wisp/" },
      { name: "server 4", url: "wss://gointospace.app/wisp/" },
      { name: "server 5", url: "wss://wisp.metallic.eu.org/" }
   ];

   const BACKUP_FILE = "/storage/wisp-backup.txt";
   const BACKUP_KEY = "nexusWispBackup"; // the backup server in use, if one is
   const BACKUP_NAME = "server ???";
   const SETTINGS_KEY = "phosphur:settings";
   const CHECKED_KEY = "nexusWispChecked";
   const CHECK_EVERY = 5 * 60 * 1000;
   const TIMEOUT = 9000;

   // the websocket as the page first had it (phosphur's page wraps it to spot failures)
   const NativeWebSocket = window.WebSocket;

   function readSettings() {
      try {
         const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
         return settings && typeof settings === "object" ? settings : {};
      } catch (error) {
         return {};
      }
   }

   // the server in use: phosphur's setting, or server 1 when it's empty
   function current() {
      const url = readSettings().wispUrl;
      return typeof url === "string" && url ? url : SERVERS[0].url;
   }

   // ---------- the backup list ----------
   let backups = null;
   function loadBackups() {
      if (!backups) {
         backups = fetch(BACKUP_FILE, { cache: "no-cache" }).then(function (r) {
            return r.ok ? r.text() : "";
         }).then(function (text) {
            return text.split(/\r?\n/).map(function (line) {
               return line.replace(/#.*$/, "").trim();
            }).filter(function (line) {
               return /^wss?:\/\/\S+$/i.test(line);
            }).filter(function (line) {
               return !SERVERS.some(function (server) { return server.url === line; });
            });
         }).catch(function () {
            backups = null;
            return [];
         });
      }
      return backups;
   }

   function isBackup(url) {
      try {
         return !!url && localStorage.getItem(BACKUP_KEY) === url;
      } catch (error) {
         return false;
      }
   }

   function markBackup(url) {
      try {
         if (url) localStorage.setItem(BACKUP_KEY, url);
         else localStorage.removeItem(BACKUP_KEY);
      } catch (error) {
         // storage blocked
      }
   }

   // switch everything to another server
   function use(url) {
      // picking one of the five (or a custom one) leaves the backup list behind
      if (!isBackup(url)) {
         markBackup(null);
      }

      // inside phosphur: its own settings store switches the connection live
      if (window.__phSettings && typeof window.__phSettings.update === "function") {
         window.__phSettings.update({ wispUrl: url });
         return;
      }

      const settings = readSettings();
      settings.wispUrl = url;

      try {
         localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      } catch (error) {
         // storage blocked
      }
   }

   // does this server answer? resolves true / false, never throws
   // how many ms the server takes to answer, or null if it doesn't
   function ping(url) {
      return new Promise(function (resolve) {
         let socket;
         let done = false;
         const started = performance.now();

         function finish(ok) {
            if (done) {
               return;
            }

            done = true;
            clearTimeout(timer);

            try {
               socket.close();
            } catch (error) {
               // already closed
            }

            resolve(ok ? Math.max(1, Math.round(performance.now() - started)) : null);
         }

         const timer = setTimeout(function () {
            finish(false);
         }, TIMEOUT);

         try {
            socket = new NativeWebSocket(url);
         } catch (error) {
            clearTimeout(timer);
            resolve(null);
            return;
         }

         socket.onopen = function () {
            finish(true);
         };
         socket.onerror = function () {
            finish(false);
         };
         socket.onclose = function () {
            finish(false);
         };
      });
   }

   // does this server answer? resolves true / false, never throws
   function check(url) {
      return ping(url).then(function (ms) {
         return ms !== null;
      });
   }

   // the servers to try after this one, in list order (custom servers go first, then the list)
   function after(url) {
      const index = SERVERS.findIndex(function (server) {
         return server.url === url;
      });

      const ordered = index === -1
         ? SERVERS.slice()
         : SERVERS.slice(index + 1).concat(SERVERS.slice(0, index));

      return ordered.map(function (server) {
         return server.url;
      }).filter(function (other) {
         return other !== url;
      });
   }

   let switching = null;

   // `url` failed: find the next server that works and use it. resolves the new url, or null
   function failover(url) {
      if (switching) {
         return switching;
      }

      switching = (async function () {
         const failed = url || current();

         // a slow moment, not a dead server - stay on it
         if (await check(failed)) {
            return failed;
         }

         for (const next of after(failed)) {
            if (await check(next)) {
               use(next);
               console.log("[nexus wisp] " + failed + " isn't working - switched to " + next);
               return next;
            }
         }

         // all five are down: try the backup list, in order
         for (const next of await loadBackups()) {
            if (next !== failed && await check(next)) {
               markBackup(next);
               use(next);
               console.log("[nexus wisp] the usual servers aren't working - switched to " + BACKUP_NAME);
               return next;
            }
         }

         // nothing answered - most likely the internet is down or very slow, so keep the
         // current server rather than jumping around
         console.warn("[nexus wisp] no wisp server answered - keeping " + failed);
         return null;
      }());

      switching.finally(function () {
         switching = null;
      });

      return switching;
   }

   // check the current server; if it's down, move on. remembered for 5 minutes
   async function ensure() {
      const url = current();

      try {
         const last = JSON.parse(localStorage.getItem(CHECKED_KEY) || "null");
         if (last && last.url === url && Date.now() - last.time < CHECK_EVERY) {
            return url;
         }
      } catch (error) {
         // ignore
      }

      let working = url;

      // on a backup server: go back to one of the five as soon as one works
      if (isBackup(url)) {
         for (const server of SERVERS) {
            if (await check(server.url)) {
               use(server.url);
               working = server.url;
               break;
            }
         }
      }

      if (working === url && !(await check(url))) {
         working = await failover(url);
      }

      if (working) {
         try {
            localStorage.setItem(CHECKED_KEY, JSON.stringify({ url: working, time: Date.now() }));
         } catch (error) {
            // storage blocked
         }
      }

      return working;
   }

   window.nexusWisp = {
      servers: SERVERS,
      current: current,
      use: use,
      check: check,
      ping: ping,
      failover: failover,
      ensure: ensure,
      isBackup: isBackup,
      backups: loadBackups,
      backupName: BACKUP_NAME
   };

   // ---------- phosphur's page: switch as soon as its connection to the server fails ----------
   // (libcurl talks to the wisp server over a websocket; if one to the current server can't
   // open, that server is down)
   if (/^\/scramjet\//.test(location.pathname) && NativeWebSocket) {
      const Wrapped = function (url, protocols) {
         const socket = protocols === undefined ? new NativeWebSocket(url) : new NativeWebSocket(url, protocols);
         const target = String(url);

         if (target === current()) {
            let opened = false;
            let closedByPage = false;

            const realClose = socket.close;
            socket.close = function () {
               closedByPage = true;
               return realClose.apply(this, arguments);
            };

            socket.addEventListener("open", function () {
               opened = true;
            });

            const failed = function () {
               if (!opened && !closedByPage && target === current()) {
                  failover(target);
               }
            };

            socket.addEventListener("error", failed);
            socket.addEventListener("close", failed);
         }

         return socket;
      };

      Wrapped.prototype = NativeWebSocket.prototype;
      ["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach(function (key) {
         Wrapped[key] = NativeWebSocket[key];
      });

      window.WebSocket = Wrapped;
   }

   // ---------- the main nexus page: a quiet check once everything has loaded ----------
   if (!/^\/scramjet\//.test(location.pathname)) {
      const later = function () {
         // only the main nexus page (the one with the page frame) does this
         if (!document.getElementById("page-frame")) {
            return;
         }

         const idle = window.requestIdleCallback || function (fn) {
            return setTimeout(fn, 1);
         };

         setTimeout(function () {
            idle(function () {
               ensure();
            }, { timeout: 10000 });
         }, 3000);
      };

      if (document.readyState === "complete") {
         later();
      } else {
         window.addEventListener("load", later, { once: true });
      }
   }
}());
