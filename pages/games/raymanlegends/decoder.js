// Receives only access units submitted by the running guest. Complete each
// synchronous HLE request after publishing its result to the waiting pthread.
let control, pixels, decoder, failure, wake, flushed = false;
const pictures = [];
const remember = [];
let historyBytes = 0, replayThrough = -1;
function finish(status) {
  Atomics.store(control,0,status);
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
function nalUnits(bytes) {
  const units = [];
  for (let i=0;i+3<bytes.length;i++) {
    if (bytes[i]===0 && bytes[i+1]===0 && bytes[i+2]===1) {
      units.push(i+3); i+=2;
    }
  }
  return units;
}
function queueFrame(frame) {
  if (frame.timestamp <= replayThrough && replayThrough >= 0) frame.close();
  else pictures.push(frame);
  signal();
}
async function deliver() {
  if (failure) throw failure;
  const frame = pictures.shift();
  if (!frame) { finish(1); return; }
  try {
    const w = frame.visibleRect.width, h = frame.visibleRect.height;
    const nv12 = frame.format === 'NV12';
    if ((!nv12 && frame.format !== 'I420') || (w|h)&1 || w*h*1.5>pixels.length)
      throw Error('Unsupported native decoder surface '+frame.format+' '+w+'x'+h);
    const layout = nv12 ? [{offset:0,stride:w},{offset:w*h,stride:w}] :
      [{offset:0,stride:w},{offset:w*h,stride:w/2},{offset:w*h*1.25,stride:w/2}];
    await frame.copyTo(pixels,{layout});
    control[1]=w; control[2]=h; control[3]=frame.timestamp; control[4]=nv12?1:0;
    finish(2);
  } finally { frame.close(); }
}
self.onmessage = async ({data:m}) => {
  try {
    if (m.port) { m.port.onmessage=self.onmessage; return; }
    if (m.close) {
      if (decoder && decoder.state!=='closed') decoder.close();
      for (const frame of pictures) frame.close();
      self.close(); return;
    }
    if (m.control) {
      control = new Int32Array(m.control);
      pixels = new Uint8Array(m.memory,m.offset,m.length);
      if (typeof VideoDecoder === 'undefined') { finish(-1); return; }
      const config = {codec:m.codec,optimizeForLatency:true};
      if (!(await VideoDecoder.isConfigSupported(config)).supported) { console.info('Browser declined '+m.codec); finish(-1); return; }
      decoder = new VideoDecoder({output:queueFrame,error:e=>{failure=e;signal();}});
      decoder.configure(config); finish(1); return;
    }
    if (failure) throw failure;
    if (m.flush) {
      if (!flushed) { await decoder.flush(); flushed=true; }
      await deliver(); return;
    }
    const bytes = new Uint8Array(m.bytes);
    const key = nalUnits(bytes).some(i=>(bytes[i]&31)===5);
    if (flushed && !key) {
      // End/Begin can occur between predictive frames. WebCodecs requires a
      // keyframe after flush, so restore references from the preceding GOP.
      if (!remember.length || remember[0].type!=='key') throw Error('Missing H.264 reference pictures');
      replayThrough=m.seq-1;
      for (const old of remember) decoder.decode(old);
    }
    flushed=false;
    const chunk = new EncodedVideoChunk({type:key?'key':'delta',timestamp:m.seq,data:bytes});
    if (key) { remember.length=0; historyBytes=0; }
    if (historyBytes+chunk.byteLength<32*1024*1024 && remember.length<512) {
      remember.push(chunk); historyBytes+=chunk.byteLength;
    } else { remember.length=0; historyBytes=Infinity; }
    decoder.decode(chunk);
    if (!pictures.length && m.inFlight>=5) await wait(25);
    await deliver();
  } catch (error) {
    console.error('Native H.264 decoder:',error.message);
    if (control) finish(-2);
  }
};
