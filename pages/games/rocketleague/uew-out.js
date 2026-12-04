class P extends AudioWorkletProcessor {
        constructor() { super(); this.q = []; this.off = 0; this.port.onmessage = (e) => this.q.push(e.data); }
        process(inp, out) {
            const L = out[0][0], R = out[0][1] || out[0][0];
            for (let i = 0; i < L.length; i++) {
                while (this.q.length && this.off >= this.q[0].length) { this.q.shift(); this.off = 0; }
                if (!this.q.length) { L[i] = 0; R[i] = 0; continue; }
                const b = this.q[0]; L[i] = b[this.off]; R[i] = b[this.off + 1]; this.off += 2;
            }
            return true;
        } }
        registerProcessor("uew-out", P);
