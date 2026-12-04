class AXOutput extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const buffer = options.processorOptions.buffer;
    this.state = new Int32Array(buffer,0,2);
    this.samples = new Int16Array(buffer,8);
    this.phase = 0;
    this.active = false;
    this.primed = false;
    this.missing = 0;
    this.peak = 0;
    this.port.onmessage = () => this.port.postMessage({missingMs:1000*this.missing/sampleRate,peak:this.peak});
  }
  process(inputs, outputs) {
    const [left,right] = outputs[0];
    const step = 48000/sampleRate;
    let read = Atomics.load(this.state,1) >>> 0;
    const write = Atomics.load(this.state,0) >>> 0;
    // AX writes 3 ms blocks, often in bursts after Windows timer wakeups.
    if (!this.primed) {
      if (((write-read) >>> 0) < 2304) return true;
      this.primed = true;
    }
    let i=0;
    for (; i<left.length && read!==write; i++) {
      const slot = 2*(read % (this.samples.length/2));
      left[i] = this.samples[slot]/32768; right[i] = this.samples[slot+1]/32768;
      this.peak = Math.max(this.peak,Math.abs(left[i]),Math.abs(right[i]));
      this.active ||= this.peak > 0;
      this.phase += step;
      const advance = Math.floor(this.phase);
      read = (read+Math.min(advance,(write-read) >>> 0)) >>> 0;
      this.phase -= advance;
    }
    Atomics.store(this.state,1,read);
    if (i < left.length) {
      if (this.active) this.missing += left.length-i;
      this.primed = false;
    }
    return true;
  }
}
registerProcessor('ax-output',AXOutput);
