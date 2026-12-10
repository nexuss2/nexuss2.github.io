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

  function reportTransfer(received, total) {
    if (parent !== window) {
      parent.postMessage({ type: "origins-transfer", received, total }, location.origin);
    }
  }

  function show(text, done, total) {
    if (stopped) return;
    phase.textContent = text;
    if (total) {
      progress.value = Math.min(100, (done / total) * 100);
    } else {
      progress.removeAttribute("value");
    }
    if (done !== undefined) {
      reportTransfer(done, total);
      const received = (done / 1e6).toFixed(1) + " MB";
      const expected = total ? " / " + (total / 1e6).toFixed(1) + " MB" : "";
      amount.textContent = received + expected + " transferred";
    }
  }

  function fail(text) {
    show(text);
    stopped = true;
    reportTransfer(null);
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
    const total = response.headers.has("Content-Encoding") ? 0 : Number(response.headers.get("Content-Length")) || 0;
    show("downloading the game", 0, total);
    const reader = response.body.getReader();
    const direct = Number.isSafeInteger(total)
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
    show("downloading the game", done, total || done);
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

  // On first boot the Wii writes empty pairing settings after its controller
  // check. Supply that same fresh SYSCONF before the check so the runtime can
  // register the simulated remote immediately, as it does on later boots.
  async function prepareControllerSettings() {
    let dir = await navigator.storage.getDirectory();
    for (const name of ["saves", "shared2", "sys"]) {
      dir = await dir.getDirectoryHandle(name, { create: true });
    }
    const handle = await dir.getFileHandle("SYSCONF", { create: true });
    if ((await handle.getFile()).size) return;
    const response = await fetch("./default-sysconf.bin");
    if (!response.ok) throw new Error("Could not load the default Wii controller settings.");
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== 16384) throw new Error("Incomplete Wii controller settings.");
    const writer = await handle.createWritable();
    await writer.write(bytes);
    await writer.close();
  }

  async function start() {
    intro.hidden = true;
    if (!globalThis.crossOriginIsolated) {
      fail("this page needs cross-origin isolation: open or reload it on localhost or HTTPS");
      return;
    }
    show("downloading the game", 0);
    let wasmBinary;
    try {
      wasmBinary = await download("./wii-recomp.wasm");
    } catch (error) {
      fail(`can't download the game: ${error.message}`);
      return;
    }
    try {
      await navigator.locks.request("origins-controller-settings", prepareControllerSettings);
    } catch (error) {
      // The runtime can still boot with temporary storage where OPFS is unavailable.
      console.warn("Could not initialize saved Wii controller settings:", error);
    }
    show("opening the console");
    let received = wasmBinary.byteLength;
    let reportTimer;
    // Disc ranges are requested on demand, including after the Wii screen appears.
    reportTransfer(received);
    globalThis.Module = {
      onDiscBytes(bytes) {
        received += bytes;
        if (!reportTimer) reportTimer = setTimeout(() => {
          reportTimer = null;
          if (!stopped) reportTransfer(received);
        }, 150);
      },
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
    script.src = "./wii-recomp.js?v=2";
    script.onerror = () => fail("can't load wii-recomp.js");
    document.body.appendChild(script);
  }

  play.addEventListener("click", start, { once: true });
  canvas.addEventListener("pointerdown", () => canvas.focus());
})();
