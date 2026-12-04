// nexus: the ko-fi donation goal, shown in the links & socials panel under socials
// the goal is read from the ko-fi page itself through the wisp proxy (music-proxy.js), so it
// stays up to date and a school filter never sees ko-fi.com. the last result is saved so the
// box shows straight away, then updates when links & socials is opened.
(function () {
   const GOAL_URL = "https://ko-fi.com/nexus2/goal?g=5";
   const CACHE_KEY = "nexusKofiGoalV2";
   const HEADERS = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Accept": "text/html"
   };

   // the slot lives in the links & socials panel (credits.js builds it)
   function slot() {
      return document.getElementById("kofi-goal-slot");
   }

   function show(goal) {
      const box = slot();

      if (!box || !goal) {
         return;
      }

      box.querySelector(".kg-title").textContent = goal.title;
      box.querySelector(".kg-fill").style.width = Math.max(0, Math.min(100, goal.percent)) + "%";
      box.querySelector(".kg-percent").textContent = goal.percent + "%";
      box.querySelector(".kg-goal").textContent = goal.total;
      box.hidden = false;
   }

   // pull the title, percent and "of £300 goal" out of the ko-fi page
function parse(html) {
   const doc = new DOMParser().parseFromString(html, "text/html");
   const title = doc.getElementById("profileGoalTitle");
   const total = doc.getElementById("profileGoalTotal");

   const EXTRA_DONATIONS = 123;

   if (!title || !total) {
      return null;
   }

   let percent = NaN;
   const before = total.previousElementSibling;

   if (before) {
      percent = parseFloat(before.textContent);
   }

   if (isNaN(percent)) {
      const match = html.match(/\.progress-bar'\)\.css\('width',\s*([\d.]+)/);
      percent = match ? parseFloat(match[1]) : NaN;
   }

   if (isNaN(percent)) {
      return null;
   }

   // Add external contributions to the live Ko-fi progress
   const goalMatch = total.textContent.match(/£([\d,.]+)/);
   const goalAmount = goalMatch
      ? parseFloat(goalMatch[1].replace(/,/g, ""))
      : 0;

   if (goalAmount > 0) {
      percent += (EXTRA_DONATIONS / goalAmount) * 100;
   }

   return {
      title: title.textContent.trim(),
      percent: Math.round(percent),
      total: total.textContent.trim(),
      time: Date.now()
   };
}
   

   function readCache() {
      try {
         return JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      } catch (error) {
         return null;
      }
   }

   let lastTry = 0;

   async function refresh() {
      const proxy = window.nexusMusicProxy;
      lastTry = Date.now();

      if (!proxy || !proxy.getText) {
         return;
      }

      try {
         const goal = parse(await proxy.getText(GOAL_URL, HEADERS));

         if (goal) {
            show(goal);
            try {
               localStorage.setItem(CACHE_KEY, JSON.stringify(goal));
            } catch (error) {
               // storage blocked
            }
         }
      } catch (error) {
         // proxy or ko-fi unreachable - keep showing the last saved goal
      }
   }

   function start() {
      show(readCache());

      // the goal is only fetched when someone opens links & socials (at most once a minute),
      // so opening nexus or switching pages never starts the proxy just for this.
      // the last saved goal shows straight away and updates a moment later.
      document.addEventListener("click", function (event) {
         const button = event.target.closest && event.target.closest("button");
         if (button && /links/i.test(button.textContent) && Date.now() - lastTry > 60000) {
            refresh();
         }
      }, true);
   }

   if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
   } else {
      start();
   }
}());
