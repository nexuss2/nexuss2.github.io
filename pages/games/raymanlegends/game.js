import { InputManager } from './js/input.js';
import { Gx2Renderer } from './js/gx2-renderer.js';

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d'), input = new InputManager();
input.bindTouch(canvas);
let videoFrames = 0;
let firstFrameAt = 0, lastFrameAt = 0, droppedFrames = 0, skippedFrames = 0, latestMs = 0, lateArrivals = 0, lastPaint = 0, paintGap = 0;
const loader=document.querySelector('#loader'), phase=document.querySelector('#phase');
const meter=loader.querySelector('progress'), amount=document.querySelector('#amount');
// The guest decodes the intro a little slower than real time, so the lead is sized from the
// measured decode rate: enough that the last frame arrives before it is due (at least 1 s).
const minimumLeadUs=1000000, pictureLimit=300;
function loading(label,percent) {
  phase.textContent=label;
  if (percent===undefined) meter.removeAttribute('value');
  else meter.value=Math.min(100,Math.floor(percent));
  amount.textContent=percent===undefined?'':meter.value+'%';
}
function fail(error) {
  if (!loader.hidden) { loading(error.message || String(error)); meter.hidden=true; }
  console.error(error.message || error);
}
if (!crossOriginIsolated) { fail('Open this page through the local server to enable WebAssembly threads.'); }
function prepare(files) {
  const worker = new Worker('./prepare.js',{type:'module'});
  const ready = new Promise((resolve,reject) => {
    worker.onmessage = ({data}) => {
      if (data.progress) {
        const {loaded,total}=data.progress;
        if (loaded===total) loading('preparing game files');
        else loading('Loading game files',100*loaded/total);
      } else if (data.splash) {
        const {width,height,rgba}=data.splash;
        if (!videoFrames) ctx.putImageData(new ImageData(rgba,width,height),0,0);
      } else if (data.error) reject(Error(data.error));
      else resolve(data.files);
    };
    worker.onerror = e => reject(Error(e.message));
    worker.postMessage(files);
  }).finally(() => worker.terminate());
  ready.catch(() => {}); // Surface preparation errors when the user chooses this mount.
  return ready;
}
// The runtime wasm is stored as rl.web.wasm.part0..N (each under 20 MB, see port/tools/deploy-web.py).
async function compileRuntime() {
  const info = await (await fetch('./rl.web.wasm.json')).json();
  const parts = await Promise.all(Array.from({length:info.parts}, async (_,i) => {
    const response = await fetch('./rl.web.wasm.part'+i);
    if (!response.ok) throw Error('Could not load rl.web.wasm.part'+i);
    return new Uint8Array(await response.arrayBuffer());
  }));
  const bytes = new Uint8Array(info.size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  if (offset !== info.size) throw Error('rl.web.wasm parts do not add up');
  return WebAssembly.compile(bytes);
}
const compiled = crossOriginIsolated ? compileRuntime() : null;
compiled?.catch(() => {});
async function start(ready) {
  const startAt = performance.now();
  let largestGap = 0;
  let timeline = null, pendingPaint = 0, decoderDone = false;
  const pictures = [];
  const audio = new SharedArrayBuffer(8+32768*4);
  const sound = new AudioContext();
  const resumeSound = () => sound.resume().catch(() => {});
  if (sound.state !== 'running') {
    const unlock = () => {
      resumeSound();
      if (sound.state === 'running') removeUnlock();
    };
    const removeUnlock = () => {
      removeEventListener('pointerdown',unlock);
      removeEventListener('keydown',unlock);
      sound.removeEventListener('statechange',changed);
    };
    const changed = () => { if (sound.state === 'running') removeUnlock(); };
    addEventListener('pointerdown',unlock);
    addEventListener('keydown',unlock);
    sound.addEventListener('statechange',changed);
    resumeSound();
  }
  await sound.audioWorklet.addModule('./ax.js');
  const output = new AudioWorkletNode(sound,'ax-output',{numberOfInputs:0,outputChannelCount:[2],processorOptions:{buffer:audio}});
  const mix=sound.createGain();
  output.connect(mix).connect(sound.destination);
  const files=await ready;
  let arrivalStart=0;
  const movie=files.find(([name])=>name.toLowerCase()==='game:/content/video/ubilogo_lums_framework_720p.mp4');
  let soundtrack=null, music=null, movieEnded=false;
  if (movie?.[1].shared) {
    try { soundtrack=await sound.decodeAudioData(new Uint8Array(movie[1].shared).slice().buffer); }
    catch (error) { console.warn('Using guest movie audio',error); }
  }
  if (soundtrack) mix.gain.value=0;
  function syncMusic() {
    if (!soundtrack || timeline===null) return;
    if (sound.state!=='running') {
      if (music) { music.onended=null; music.stop(); music.disconnect(); music=null; }
      if (movieEnded) mix.gain.value=1;
      return;
    }
    if (music || movieEnded) return;
    const elapsed=(performance.now()-timeline)/1000;
    if (elapsed>=soundtrack.duration) return;
    music=sound.createBufferSource();
    music.buffer=soundtrack;
    music.connect(sound.destination);
    music.onended=()=>{
      music.disconnect();
      music=null;
      if (movieEnded) mix.gain.value=1;
    };
    music.start(sound.currentTime+Math.max(0,-elapsed),Math.max(0,elapsed));
    console.info('Intro audio offset '+Math.max(0,elapsed).toFixed(3)+' s');
  }
  sound.addEventListener('statechange',syncMusic);
  output.port.onmessage = e => { window.wlAx=e.data; console.info('AX output '+JSON.stringify(e.data)); };
  window.wlAudioReport = () => output.port.postMessage('report');
  window.wlAudioSab = audio;
  function startPresentation() {
    timeline=performance.now()+35-pictures[0].timestamp/1000;
    syncMusic();
  }
  function finishMovie() {
    if (movieEnded) return;
    movieEnded=true;
    if (!music) mix.gain.value=1;
    output.port.postMessage('report');
    console.info('Longest movie frame interval '+largestGap.toFixed(1)+' ms');
    console.info(videoFrames+' movie frames displayed in '+((lastFrameAt-firstFrameAt)/1000).toFixed(2)+' s');
    window.wlMovieReport={frames:videoFrames,seconds:+((lastFrameAt-firstFrameAt)/1000).toFixed(2),longestGapMs:+largestGap.toFixed(1),dropped:droppedFrames,skipped:skippedFrames,latestMs:+latestMs.toFixed(1),lateArrivals,paintGapMs:+paintGap.toFixed(1)};
  }
  // Paint on the next animation frame, or after 40 ms if the page is throttled and frames stop coming.
  function schedulePaint() {
    if (pendingPaint) return;
    let id=0, timer=0;
    const run=()=>{ cancelAnimationFrame(id); clearTimeout(timer); paint(); };
    id=requestAnimationFrame(run); timer=setTimeout(run,40); pendingPaint=1;
  }
  function paint() {
    pendingPaint=0;
    if (!pictures.length) { if (decoderDone) finishMovie(); return; }
    const now=performance.now();
    if (lastPaint) paintGap=Math.max(paintGap,now-lastPaint); lastPaint=now;
    // After a stall (hidden tab, slow machine) jump to the newest due picture so it stays in sync with the sound.
    while (pictures.length>1 && now >= timeline+pictures[1].timestamp/1000) { pictures.shift().close(); skippedFrames++; }
    const frame=pictures[0];
    if (now >= timeline+frame.timestamp/1000) {
      pictures.shift();
      latestMs=Math.max(latestMs,now-(timeline+frame.timestamp/1000));
      try { ctx.drawImage(frame,0,0,canvas.width,canvas.height); } finally { frame.close(); }
      if (videoFrames) largestGap=Math.max(largestGap,now-lastFrameAt);
      else {
        firstFrameAt=now;
        console.info('First picture after '+((now-startAt)/1000).toFixed(2)+' s');
      }
      lastFrameAt=now;
      if (!videoFrames) loader.hidden=true;
      videoFrames++;
    }
    if (pictures.length || decoderDone) schedulePaint();
  }
  loading('compiling display shaders');
  const gameCanvas=canvas.cloneNode(false);
  input.bindTouch(gameCanvas);
  const title=new Gx2Renderer(gameCanvas);
  const fps=document.querySelector('#fps');
  let titleBusy=0, titleFrames=0, titleQueue=Promise.resolve();
  function startFpsCounter() {
    if (!fps) return;
    let previous=performance.now(), frames=title.frames;
    setInterval(()=>{
      const now=performance.now(), presented=title.frames;
      fps.textContent=Math.round((presented-frames)*1000/(now-previous))+' FPS';
      fps.hidden=false;
      previous=now;
      frames=presented;
    },1000);
  }
  window.wlTitleStats=()=>({titleFrames,frames:title.frames,last:title.stats,warnings:[...title.warnings]});
  window.wlTitle=title;
  // Prepare the same GPU pipeline the renderer will use to present the game.
  await (title.ready ??= title.initialize()).catch(error => title.warn(error));
  loading('preparing runtime');
  const wasm=await compiled;
  // Pace startup at 75% speed before starting the guest and its intro soundtrack.
  const preparationMs = performance.now() - startAt;
  await new Promise(resolve => setTimeout(resolve, preparationMs / 3));
  const BrowserWorker = window.Worker;
  window.Worker = class extends BrowserWorker {
    constructor(url,options) {
      super(url,options);
      if (options?.name !== 'em-pthread') return;
      this.addEventListener('error',fail);
      this.addEventListener('message',event => {
        const msg = event.data;
        if (msg.wlDecoderPort) {
          event.stopImmediatePropagation();
          const worker = new BrowserWorker('./decoder.js');
          worker.postMessage({port:msg.wlDecoderPort},[msg.wlDecoderPort]);
        } else if (msg.wlVideo) {
          event.stopImmediatePropagation();
          const frame=msg.frame;
          // Only the boot intro is shown full screen. Later movies (the title screen's attract clip)
          // are part of the game's own scene, so they must not cover the game picture.
          if (decoderDone || movieEnded) { frame.close(); return; }
          if (timeline!==null && performance.now()>timeline+frame.timestamp/1000) lateArrivals++;
          pictures.push(frame);
          if (pictures.length>pictureLimit) { pictures.shift().close(); droppedFrames++; }
          if (timeline===null) {
            const now=performance.now();
            if (!arrivalStart) arrivalStart=now;
            const buffered=frame.timestamp-pictures[0].timestamp;
            // media time produced per unit of wall time so far
            const rate=Math.min(1,buffered/Math.max(1,(now-arrivalStart)*1000));
            const duration=(soundtrack?.duration ?? 10)*1e6;
            const lead=buffered<500000?Infinity:Math.max(minimumLeadUs,duration*(1-rate)*1.15+250000);
            loading('loading runtime',100*buffered/(lead===Infinity?2*minimumLeadUs:lead));
            if (buffered>=lead || buffered>=duration-100000) {
              window.wlMovieLead={rate:+rate.toFixed(3),leadMs:Math.round(buffered/1000)};
              startPresentation();
            }
          }
          if (timeline!==null && !pendingPaint) schedulePaint();
        } else if (msg.wlMovieDone) {
          event.stopImmediatePropagation();
          decoderDone=true;
          if (pictures.length && timeline===null) startPresentation();
          if (pictures.length && !pendingPaint) schedulePaint();
          if (!pictures.length && !pendingPaint) finishMovie();
        } else if (msg.wlFrame) {
          event.stopImmediatePropagation();
          titleFrames++;
          window.wlLastFrame=msg.wlFrame;
          // Frames are queued in order so textures are uploaded before draws that use them.
          // Skip drawing (but still absorb textures) when the renderer is more than a frame behind.
          const draw=movieEnded && titleBusy<2;
          titleBusy++;
          titleQueue=titleQueue.then(async ()=>{
            await title.present(msg.wlFrame,draw);
            if (title.frames && canvas.isConnected) {
              canvas.replaceWith(gameCanvas);
              startFpsCounter();
            }
          })
            .catch(e=>title.warn(e)).finally(()=>{ titleBusy--; });
        } else if ('wlDraws' in msg) {
          event.stopImmediatePropagation();
        }
      });
      this.postMessage({wlMount:{files,audio}});
    }
  };
  // Keep recent runtime output so a crash report can be copied with copy(wlLog.join('\n')).
  const wlLog = window.wlLog = [];
  function runtimeLine(line) {
    wlLog.push(line); if (wlLog.length>400) wlLog.shift();
    if (/^FATAL|^\[dsi\]|^\[isi\]/.test(line)) {
      loader.hidden=false; meter.hidden=true;
      loading('Game crashed: '+line.replace(/^FATAL:\s*/,'')+' (details: copy(wlLog.join("\\n")) in the console)');
      console.error(line);
    } else console.log(line);
  }
  window.Module = { print:runtimeLine, printErr:runtimeLine, instantiateWasm(imports,done) {
    WebAssembly.instantiate(wasm,imports).then(instance => done(instance,wasm)).catch(fail);
    return {};
  }, onAbort:fail, onRuntimeInitialized() {
    function poll() {
      const s = input.read();
      // Left stick X is negated: A/D (and the pad stick) moved the wrong way in play testing.
      Module._wl_set_input(s.hold,s.lstick.x,s.lstick.y,s.rstick.x,s.rstick.y,s.tp.touched,s.tp.x,s.tp.y);
    }
    // Input is pushed on every key change and on a timer, not on animation frames: a throttled or
    // occluded page gets very few frames and short key presses were lost.
    setInterval(poll,8);
    for (const type of ['keydown','keyup','pointerdown','pointerup']) addEventListener(type,()=>queueMicrotask(poll));
  }};
  const runtime = document.createElement('script');
  runtime.src = './rl.web.js'; runtime.onerror = () => fail('Build the web runtime with port/tools/build.py --target web.');
  document.head.append(runtime);
}
if (crossOriginIsolated) {
  fetch('./game-index.json').then(response => {
    if (!response.ok) throw Error('Could not load the bundled game index.');
    return response.json();
  }).then(files => {
    // Game files are prepared in the background while the start card is up; the runtime (and the intro
    // movie) only starts once the player presses Start, which also lets the intro sound play right away.
    // Files over 20 MB are stored as <name>.part0, .part1, ... (see split-game.py); the runtime joins them.
    const url = path => './game/'+path.split('/').map(encodeURIComponent).join('/');
    const ready = prepare(files.map(f => ['game:/'+f.path, f.parts
      ? {size:f.size,partSize:f.partSize,parts:Array.from({length:f.parts},(_,i)=>url(f.path+'.part'+i))}
      : {size:f.size,url:url(f.path)}]));
    return startWhenChosen().then(() => start(ready));
  }).catch(fail);
}
function startWhenChosen() {
  const card=document.querySelector('#intro'), play=document.querySelector('#play');
  if (!card) return Promise.resolve();
  play.focus();
  return new Promise(resolve => play.addEventListener('click', () => { card.hidden=true; canvas.focus?.(); resolve(); }, {once:true}));
}
