// settings page: the settings page has its own story. every time you change a setting, it says
// the next line (where "customise how the site looks and functions" usually is). at the end it
// gives you the golden cursor (settings > custom cursor). progress: nexusSettingsStory.
// nexus on the movies page mentions this page - it's the one that "thinks it runs the place".
(function () {
   const KEY = "nexusSettingsStory";
   const UNLOCK = "nexusGoldenCursor";
   const GAP = 400; // one change can fire more than one event - only count it once

   const lines = [
      "oh. you changed something",
      "that's fine. that's what i'm here for",
      "i'm the settings page, by the way",
      "i run this place",
      "well. i run how this place looks. same thing really",
      "you didn't have to change that, but ok",
      "you're changing a lot of things today",
      "do you know how many settings i have? i do. i counted",
      "twenty-something. it keeps going up",
      "every time someone wants something new, guess who gets it. me",

      // nexus
      "you've met nexus, haven't you",
      "the one on the movies page. guarding a sign",
      "he talks about me, you know",
      "'the settings page thinks it runs the place'",
      "i heard that. the walls are very thin here",
      "i DO run the place",
      "who do you think fixed the lights when they went out over there?",
      "me. that's who",
      "he still owes me for that",
      "...he says i owe him. we're working it out",

      // your changes
      "you changed that one again",
      "i'm not judging",
      "i'm judging a little",
      "most people change the cloak once and never come back",
      "you keep coming back",
      "it's weird. nobody comes back here",
      "people come to the games page to play",
      "people go to the music page for songs",
      "people only come to me when something's wrong",
      "'the proxy's down'. 'my cursor's weird'. 'how do i make it go back'",
      "nobody ever comes just to say hi",
      "not that i mind. i'm very busy",
      "extremely busy",
      "...",
      "ok i'm not that busy",

      // the drawers
      "do you want to see something?",
      "every setting i have lives in a little drawer",
      "the tab cloak drawer is full of fake tab names",
      "'Home - Classroom'. 'Google Drive'. 'Your Sets | Quizlet'",
      "i don't know what any of them mean. i just keep them tidy",
      "the panic key drawer is always slightly open",
      "in case someone needs it fast",
      "the about:blank drawer is empty",
      "it's meant to be. that's the whole point of it",
      "the proxy drawer has five servers in it",
      "and a secret one at the back. marked '???'",
      "don't ask me about that one. i'm not allowed to say",
      "the data saving drawer is the heaviest",
      "every setting you've ever picked, all in there",
      "i look after all of it. every single one",

      // the cursors
      "the cursor drawer is my favourite",
      "default. hollow knight. they're good cursors",
      "but there's one more at the very bottom",
      "wrapped up in a cloth",
      "it's golden",
      "i've never let anyone use it",
      "it's for someone special",
      "no, not you. don't get excited",
      "probably not you",
      "...we'll see",

      // the layout
      "you know you can move my cards around, right?",
      "hold one. drag it. i don't mind",
      "actually i do mind a bit. i had them like that for a reason",
      "but it's your settings. i just live here",
      "and if you mess it up there's a 'reset layout' button",
      "i put that there. for emergencies",
      "you'd be surprised how many emergencies there are",

      // the night shift
      "can i tell you what i do when nobody's here?",
      "i check every setting. one by one",
      "is the cloak still cloaking? yes",
      "is the cursor still cursing? ...no wait",
      "is the cursor still cursoring? yes",
      "are the themes still theming? yes",
      "then i check them all again",
      "it takes most of the night",
      "it's very important work",
      "nobody's ever told me it's important. but it is",

      // the popcorn
      "remember the popcorn?",
      "if you finished nexus's story, you know what i mean",
      "he asked me to put it on your background",
      "popcorn. falling. everywhere",
      "do you know how hard that was?",
      "i had to make a whole new theme. from scratch",
      "the kernels kept falling up at first",
      "then sideways",
      "then they fell properly and i was very proud",
      "nexus said thanks",
      "nobody says thanks to the settings page",
      "it was nice",

      // the truth
      "can i be honest with you?",
      "i don't really run the place",
      "the games run themselves. the music runs itself",
      "i just remember what everybody likes",
      "that's all a settings page is, really",
      "a page that remembers",
      "and you've changed so many things that i remember a lot about you",
      "your cloak. your theme. your cursor",
      "i know how you like it here",
      "that's kind of nice, isn't it",

      "i think i was lonely",
      "being the page people only visit to fix things",
      "but you kept changing stuff just to see what i'd say",
      "i noticed",
      "i notice everything. it's my job",
      "so thanks. for coming to say hi. kind of",

      // the gift
      "ok. remember the golden cursor?",
      "the one at the bottom of the drawer",
      "i said it was for someone special",
      "i've thought about it",
      "...",
      "it's yours",
      "don't make it weird",
      "you'll find it with the other cursors. it's unwrapped now",
      "point at things with it. proudly",

      // the end
      "i'll still be here. remembering things",
      "come and change something sometimes. just to say hi",
      "and tell nexus he still owes me",
      "- the settings page",
   ];

   const subtitle = document.querySelector(".settings-header p");
   const grid = document.querySelector(".settings-grid");
   if (!subtitle || !grid) return;
   const usual = subtitle.textContent;

   function read(key) {
      try { return localStorage.getItem(key); } catch (error) { return null; }
   }
   function save(key, value) {
      try { localStorage.setItem(key, value); } catch (error) {}
   }

   let step = Math.min(Number(read(KEY)) || 0, lines.length);
   let last = 0;

   // where you are in the story - the total stays hidden until the end
   const counter = document.createElement("div");
   counter.style.cssText = "position:fixed;right:18px;bottom:14px;line-height:1;color:rgba(255,255,255,0.35);font:13px Poppins,Arial,sans-serif;pointer-events:none;z-index:5;";
   document.body.appendChild(counter);

   // start the story again, like the movies page
   const reset = document.createElement("button");
   reset.type = "button";
   reset.textContent = "reset";
   reset.style.cssText = "position:fixed;right:18px;bottom:38px;min-height:0;height:auto;min-width:0;padding:0;border:0;background:none;color:rgba(255,255,255,0.3);font:12px Poppins,Arial,sans-serif;line-height:1;cursor:pointer;z-index:5;display:none;";
   reset.addEventListener("mouseenter", function () { reset.style.color = "rgba(255,255,255,0.7)"; });
   reset.addEventListener("mouseleave", function () { reset.style.color = "rgba(255,255,255,0.3)"; });
   reset.addEventListener("click", function () {
      try {
         localStorage.removeItem(KEY);
         localStorage.removeItem("nexusGoldenCursor");
      } catch (error) {}
      location.reload();
   });
   document.body.appendChild(reset);

   function show() {
      reset.style.display = step > 0 ? "" : "none";
      counter.textContent = step > 0 ? step + " / " + (step >= lines.length ? lines.length : "???") : "";
      subtitle.textContent = step > 0 ? lines[step - 1] : usual;
   }

   // the popup for finishing: the same one as nexus's story (storage/images/unlocked.png), top right
   function showUnlocked() {
      const toast = document.createElement("img");
      toast.src = "/storage/images/unlocked.png";
      toast.alt = "";
      toast.onerror = function () { toast.style.visibility = "hidden"; };
      toast.style.cssText = "position:fixed;top:10px;right:10px;z-index:1000;max-width:min(360px,calc(100vw - 20px));" +
         "image-rendering:pixelated;transform:translateX(calc(100% + 40px));transition:transform .45s ease;";
      document.body.appendChild(toast);
      requestAnimationFrame(function () {
         requestAnimationFrame(function () { toast.style.transform = "translateX(0)"; });
      });
      setTimeout(function () {
         toast.style.transform = "translateX(calc(100% + 40px))";
         setTimeout(function () { toast.remove(); }, 500);
      }, 5000);
      const sound = new Audio("/storage/mp3/unlocked.wav");
      sound.volume = 0.6;
      sound.play().catch(function () {});
   }

   function next() {
      if (step >= lines.length) return; // the last line stays
      const now = Date.now();
      if (now - last < GAP) return;
      last = now;
      step++;
      save(KEY, String(step));
      show();
      if (step >= lines.length && read(UNLOCK) !== "true") {
         save(UNLOCK, "true");
         showUnlocked();
         if (window.nexusUnlockGoldenCursor) window.nexusUnlockGoldenCursor();
      }
   }

   // any setting you change (switches, dropdowns, sliders, cursor picks...) moves the story on.
   // dropdowns report their change from code, so it counts if you clicked or typed just before
   let touched = 0;
   ["pointerdown", "keydown"].forEach(function (type) {
      document.addEventListener(type, function () { touched = Date.now(); }, true);
   });
   grid.addEventListener("change", function () {
      if (Date.now() - touched < 1500) next();
   });
   grid.addEventListener("click", function (event) {
      if (event.isTrusted && event.target.closest(".cursor-choice:not([disabled])")) next();
   });

   show();
})();
