// Starts the recompiled game when the player presses start, and keeps the loading box
// up to date until the first picture is drawn. The game's own messages say how far
// it has got; a line starting "stop:" means it can't go on, and stays on screen.
(function () {
  const play = document.getElementById("play");
  const intro = document.getElementById("intro");
  const loader = document.getElementById("loader");
  const phase = document.getElementById("phase");
  const amount = document.getElementById("amount");
  const progress = loader.querySelector("progress");
  const canvas = document.getElementById("canvas");

  let stopped = false;
  let ready = false;
  const params = new URLSearchParams(location.search);
  const debug = params.get("debug") === "1" || [...params.keys()].some(name => /^(WII_RECOMP_|TRACE_)/.test(name));

  function show(text, done, total) {
    if (stopped) return;
    phase.textContent = text;
    if (total) {
      progress.value = Math.min(100, (done / total) * 100);
      amount.textContent = `${(done / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB`;
    } else {
      progress.removeAttribute("value");
      amount.textContent = "";
    }
  }

  function fail(text) {
    show(text);
    stopped = true;
    progress.value = 0;
    phase.style.color = "#ff8a8a";
  }

  // What the console prints on its way to the first picture.
  const steps = [
    [/^disc: /, "reading the disc"],
    [/^title /, "loading the game's code"],
    [/^running from /, "starting the game"],
    [/^webgl: /, null],  // The first draw: the game is on screen.
  ];

  function heard(line) {
    if (debug) console.log(line);
    if (line.startsWith("stop: ")) {
      if (!debug) console.error(line);
      loader.hidden = false;
      fail(line.slice(6));
      return;
    }
    if (ready) return;
    for (const [pattern, text] of steps) {
      if (!pattern.test(line)) continue;
      if (text) show(text);
      else {
        ready = true;
        loader.hidden = true;
      }
      return;
    }
  }

  async function download(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
    const total = Number(response.headers.get("Content-Length")) || 0;
    const reader = response.body.getReader();
    const direct = !response.headers.has("Content-Encoding") && Number.isSafeInteger(total)
      && total > 0 && total <= 128 * 1024 * 1024 ? new Uint8Array(total) : null;
    const parts = [];
    let done = 0;
    let lastUpdate = -Infinity;
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      if (direct) {
        if (done + value.length > total) throw new Error("The game download was larger than expected.");
        direct.set(value, done);
      } else {
        parts.push(value);
      }
      done += value.length;
      const now = performance.now();
      if (now - lastUpdate >= 100 || done === total) {
        show("downloading the game", done, total);
        lastUpdate = now;
      }
    }
    if (direct) {
      if (done !== total) throw new Error("The game download ended early.");
      return direct.buffer;
    }
    const whole = new Uint8Array(done);
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      at += part.length;
    }
    return whole.buffer;
  }

  async function start() {
    intro.hidden = true;
    if (!globalThis.crossOriginIsolated) {
      fail("this page needs cross-origin isolation: open or reload it on localhost or HTTPS");
      return;
    }
    show("downloading the game");
    let wasmBinary;
    try {
      wasmBinary = await download("./wii-recomp.wasm");
    } catch (error) {
      fail(`can't download the game: ${error.message}`);
      return;
    }
    show("opening the console");
    globalThis.Module = {
      canvas,
      wasmBinary,
      print: heard,
      printErr: heard,
      onRuntimeInitialized() {
        canvas.focus();
        // Console settings come from the address: ?WII_RECOMP_ACTIVITY=1&TRACE_THREADS=1
        const settings = [...params].filter(([name]) => name !== "debug").map(([name, value]) => `${name}=${value || "1"}`);
        Module.callMain(["/disc", ...settings]);
      },
      onAbort(reason) {
        fail(`the game stopped: ${reason}`);
      },
    };
    const script = document.createElement("script");
    script.src = "./wii-recomp.js";
    script.onerror = () => fail("can't load wii-recomp.js");
    document.body.appendChild(script);
  }

  play.addEventListener("click", start, { once: true });
  canvas.addEventListener("pointerdown", () => canvas.focus());
})();
