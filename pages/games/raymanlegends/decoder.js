// Receives only access units submitted by the running guest. Complete each
// synchronous HLE request after publishing its result to the waiting pthread.
// Results: 1 no picture, 2 picture in control[1..4], 3 access unit dropped (waiting for a keyframe), -1/-2 failure.
let control, pixels, decoder, config, wake, flushed = false;
let broken = null, needKey = false, submitted = 0, produced = 0, request = 0;
let sps = null, pps = null;
const pictures = [];
const remember = [];
let historyBytes = 0, replayThrough = -1;
// control[0] = request id << 4 | (status + 8), so the waiting pthread can tell which request this answers.
function finish(status) {
  Atomics.store(control,0,((request&0x7ffffff)<<4)|(status+8));
  Atomics.notify(control,0);
}
function signal() { if (wake) wake(); }
function wait(ms) {
  return new Promise(resolve => {
    const timer = setTimeout(done,ms);
    function done() { clearTimeout(timer); wake = null; resolve(); }
    wake = done;
  });
}
// Start offsets (after the start code) and end offsets of each NAL unit in an Annex B access unit.
function nalUnits(bytes) {
  const units = [];
  for (let i=0;i+3<bytes.length;i++) {
    if (bytes[i]===0 && bytes[i+1]===0 && bytes[i+2]===1) {
      if (units.length) units[units.length-1].end = i>0 && bytes[i-1]===0 ? i-1 : i;
      units.push({start:i+3,end:bytes.length}); i+=2;
    }
  }
  return units;
}
const START = new Uint8Array([0,0,0,1]);
function join(parts) {
  const out = new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
  let o = 0; for (const p of parts) { out.set(p,o); o+=p.length; }
  return out;
}
// Each decoded picture is copied out of the (often GPU-backed) VideoFrame as soon as it is produced, so a
// request only copies ready bytes into guest memory instead of waiting for a GPU readback.
let generation = 0;
const pool = [];
function queueFrame(frame) {
  if (frame.timestamp <= replayThrough && replayThrough >= 0) { frame.close(); return; }
  const gen = generation;
  const w = frame.visibleRect.width, h = frame.visibleRect.height, nv12 = frame.format === 'NV12';
  const picture = {ready:false,w,h,nv12,timestamp:frame.timestamp,data:null,error:null};
  pictures.push(picture);
  const size = w*h*3/2;
  let data = pool.pop();
  if (!data || data.length !== size) data = new Uint8Array(size);
  const layout = nv12 ? [{offset:0,stride:w},{offset:w*h,stride:w}] :
    [{offset:0,stride:w},{offset:w*h,stride:w/2},{offset:w*h*1.25,stride:w/2}];
  const copy = (!nv12 && frame.format !== 'I420') || (w|h)&1 ?
    Promise.reject(Error('Unsupported native decoder surface '+frame.format+' '+w+'x'+h)) : frame.copyTo(data,{layout});
  copy.then(()=>{ picture.data = data; }, e=>{ picture.error = e; pool.push(data); })
    .finally(()=>{ frame.close(); if (gen !== generation) return; picture.ready = true; produced++; signal(); });
}
function create() {
  decoder = new VideoDecoder({output:queueFrame,error:e=>{ broken=e; signal(); }});
  decoder.configure(config);
}
// A decoder error (the browser's decoder rejected an access unit) is not fatal: start a new decoder and
// skip ahead to the next keyframe, as a hardware decoder resynchronizes on the next IDR picture.
function recover() {
  console.warn('Native H.264 decoder: '+broken.message+' - restarting at the next keyframe');
  broken = null;
  try { if (decoder.state!=='closed') decoder.close(); } catch {}
  generation++; pictures.length = 0; remember.length = 0; historyBytes = 0; replayThrough = -1;
  submitted = produced = 0; flushed = false; needKey = true;
  create();
}
function deliver() {
  if (broken) recover();
  if (!pictures.length || !pictures[0].ready) { finish(1); return; }
  const picture = pictures.shift();
  if (picture.error) throw picture.error;
  const {w,h,nv12,data} = picture;
  if (data.length>pixels.length) throw Error('Native decoder picture '+w+'x'+h+' does not fit');
  pixels.set(data);
  pool.push(data);
  control[1]=w; control[2]=h; control[3]=picture.timestamp; control[4]=nv12?1:0;
  finish(2);
}
async function decode(m) {
  if (broken) recover();
  let bytes = new Uint8Array(m.bytes);
  const units = nalUnits(bytes), types = units.map(u=>bytes[u.start]&31);
  units.forEach((u,i)=>{
    if (types[i]===7) sps = bytes.slice(u.start,u.end);
    if (types[i]===8) pps = bytes.slice(u.start,u.end);
  });
  const key = types.includes(5);
  // The game's demuxer sends the SPS only with the first access unit. Decoders that restart at a later
  // IDR picture (after flush or a restart) need it in front of that picture.
  if (key && !types.includes(7) && sps)
    bytes = join(types.includes(8) || !pps ? [START,sps,bytes] : [START,sps,START,pps,bytes]);
  if (needKey && !key) { finish(3); return; }
  if (flushed && !key) {
    // End/Begin can occur between predictive frames. WebCodecs requires a
    // keyframe after flush, so restore references from the preceding GOP.
    if (!remember.length || remember[0].type!=='key') { needKey = true; flushed = false; finish(3); return; }
    replayThrough=m.seq-1;
    for (const old of remember) decoder.decode(old);
  }
  flushed=false; needKey=false;
  const chunk = new EncodedVideoChunk({type:key?'key':'delta',timestamp:m.seq,data:bytes});
  if (key) { remember.length=0; historyBytes=0; }
  if (historyBytes+chunk.byteLength<32*1024*1024 && remember.length<512) {
    remember.push(chunk); historyBytes+=chunk.byteLength;
  } else { remember.length=0; historyBytes=Infinity; }
  decoder.decode(chunk); submitted++;
  // Only stall when the browser decoder holds many access units: then wait (briefly) for the next picture.
  const until = performance.now()+25;
  while (!(pictures.length && pictures[0].ready) && submitted-produced>=5 && !broken && performance.now()<until) await wait(until-performance.now());
  deliver();
}
// Soft end of a decode cycle: deliver a picture that is ready, without flushing or waiting. The game steps the
// decoder Begin/Execute/End one access unit at a time while it catches up after falling behind; a real flush
// there would force a keyframe (and a replay of the whole GOP) for every picture, and waiting there slows the
// movie thread, which also feeds the movie's audio. Pictures not ready yet come out with the next requests.
function soft() { deliver(); }
async function handle(m) {
  try {
    if (m.close) {
      if (decoder && decoder.state!=='closed') decoder.close();
      generation++; pictures.length = 0;
      self.close(); return;
    }
    if (m.control) {
      control = new Int32Array(m.control);
      pixels = new Uint8Array(m.memory,m.offset,m.length);
      request = m.id;
      if (typeof VideoDecoder === 'undefined') { finish(-1); return; }
      config = {codec:m.codec,optimizeForLatency:true};
      if (!(await VideoDecoder.isConfigSupported(config)).supported) { console.info('Browser declined '+m.codec); finish(-1); return; }
      create(); finish(1); return;
    }
    request = m.id;
    if (m.soft) { soft(); return; }
    if (m.flush) {
      if (broken) recover();
      if (!flushed && !needKey) {
        try { await decoder.flush(); } catch (e) { if (!broken) broken = e; }
        flushed=true;
      }
      // flush() resolves after every output callback; wait for their copies.
      while (pictures.length && !pictures[0].ready && !broken) await wait(50);
      deliver(); return;
    }
    await decode(m);
  } catch (error) {
    console.error('Native H.264 decoder:',error.message);
    if (control) finish(-2);
  }
}
// One request at a time, in order: the guest waits for each result, but a request that timed out
// must not overlap the next one.
let queue = Promise.resolve();
self.onmessage = ({data:m}) => {
  if (m.port) { m.port.onmessage=self.onmessage; return; }
  queue = queue.then(()=>handle(m));
};
