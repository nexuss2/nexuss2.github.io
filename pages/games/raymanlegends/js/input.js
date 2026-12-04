// Controller layer: browser Gamepad API + keyboard  ->  Wii U VPAD (GamePad) status, the same shape
// the game reads through vpad.rpl's VPADRead(): hold / trigger / release bitmasks + two sticks + touch.

export const VPAD = {
  A: 0x8000, B: 0x4000, X: 0x2000, Y: 0x1000, LEFT: 0x0800, RIGHT: 0x0400, UP: 0x0200, DOWN: 0x0100,
  ZL: 0x0080, ZR: 0x0040, L: 0x0020, R: 0x0010, PLUS: 0x0008, MINUS: 0x0004, HOME: 0x0002, SYNC: 0x0001,
  STICK_R: 0x00020000, STICK_L: 0x00040000, TV: 0x00010000,
};
export const VPAD_NAMES = Object.keys(VPAD);

// Standard-mapping gamepad button index -> VPAD bit.
// 'position' keeps Nintendo's physical layout (A = right face button); 'label' maps Xbox A -> Wii U A.
const FACE = {
  position: { 0: VPAD.B, 1: VPAD.A, 2: VPAD.Y, 3: VPAD.X },
  label: { 0: VPAD.A, 1: VPAD.B, 2: VPAD.X, 3: VPAD.Y },
};
const COMMON = { 4: VPAD.L, 5: VPAD.R, 6: VPAD.ZL, 7: VPAD.ZR, 8: VPAD.MINUS, 9: VPAD.PLUS, 10: VPAD.STICK_L, 11: VPAD.STICK_R,
  12: VPAD.UP, 13: VPAD.DOWN, 14: VPAD.LEFT, 15: VPAD.RIGHT, 16: VPAD.HOME };
// Keyboard layout of the PC version's defaults: arrows move, Space jump, S hit, Left Shift run,
// Backspace back, Enter start, Q/E Murfy L/R. (L/K/I/J still work as A/B/X/Y.)
const KEYS = { Space: VPAD.A, KeyS: VPAD.X, ShiftLeft: VPAD.R, Backspace: VPAD.B, Enter: VPAD.PLUS,
  KeyQ: VPAD.L, KeyE: VPAD.R, ArrowUp: VPAD.UP, ArrowDown: VPAD.DOWN, ArrowLeft: VPAD.LEFT, ArrowRight: VPAD.RIGHT,
  KeyL: VPAD.A, KeyK: VPAD.B, KeyI: VPAD.X, KeyJ: VPAD.Y, KeyH: VPAD.HOME };
const STICK = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export class InputManager {
  constructor() {
    this.layout = 'position';
    this.deadzone = 0.15;
    this.padIndex = -1; // -1 = first connected
    this.keys = new Set();
    this.prevHold = 0;
    this.status = this.blank();
    this.touch = { touched: false, x: 0, y: 0 };
    this.stats = { polls: 0, lastChange: 0, pollHz: 0, _t0: performance.now(), _n: 0 };
    addEventListener('keydown', e => {
      if (e.target.closest?.('input,textarea,select')) return;
      this.keys.add(e.code);
      if (KEYS[e.code]) e.preventDefault();  // keep Space/arrows/Backspace from scrolling or navigating the page
    });
    // A tap shorter than a game frame would otherwise never be seen: keep released keys held for 80 ms.
    this.taps = new Map();
    addEventListener('keydown', e => this.taps.set(e.code, performance.now()));
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  blank() { return { hold: 0, trigger: 0, release: 0, lstick: { x: 0, y: 0 }, rstick: { x: 0, y: 0 }, tp: { touched: 0, x: 0, y: 0 }, source: 'none', id: '' }; }
  pads() { return [...(navigator.getGamepads?.() || [])].filter(Boolean); }
  activePad() {
    const pads = this.pads();
    return this.padIndex >= 0 ? pads.find(p => p.index === this.padIndex) : pads[0];
  }
  dz(v) { return Math.abs(v) < this.deadzone ? 0 : (v - Math.sign(v) * this.deadzone) / (1 - this.deadzone); }

  // Equivalent of VPADRead(chan, &status, 1, &err)
  read() {
    let hold = 0;
    const s = this.blank();
    const pad = this.activePad();
    if (pad) {
      s.source = 'gamepad'; s.id = pad.id; s.mapping = pad.mapping || '(non-standard)';
      const face = FACE[this.layout];
      pad.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) hold |= face[i] ?? COMMON[i] ?? 0; });
      const ax = pad.axes;
      s.lstick = { x: this.dz(ax[0] || 0), y: -this.dz(ax[1] || 0) }; // VPAD: +y is up
      s.rstick = { x: this.dz(ax[2] || 0), y: -this.dz(ax[3] || 0) };
    }
    const tapNow = performance.now(), held = new Set(this.keys);
    for (const [k, t] of this.taps) { if (tapNow - t < 80) held.add(k); else this.taps.delete(k); }
    for (const k of held) hold |= KEYS[k] || 0;
    if (held.size) {
      s.source = pad ? 'gamepad+keyboard' : 'keyboard';
      let kx = 0, ky = 0;
      for (const k of held) if (STICK[k]) { kx += STICK[k][0]; ky += STICK[k][1]; }
      if (kx || ky) s.lstick = { x: kx, y: ky };
    }
    s.hold = hold;
    s.trigger = hold & ~this.prevHold;
    s.release = this.prevHold & ~hold;
    s.tp = { touched: this.touch.touched ? 1 : 0, x: this.touch.x, y: this.touch.y };
    if (hold !== this.prevHold) this.stats.lastChange = performance.now();
    this.prevHold = hold;
    this.status = s;
    const st = this.stats; st.polls++; st._n++;
    const now = performance.now();
    if (now - st._t0 > 1000) { st.pollHz = st._n * 1000 / (now - st._t0); st._n = 0; st._t0 = now; }
    return s;
  }
  // VPADControlMotor equivalent
  async rumble(ms = 200, strong = 0.8, weak = 0.4) {
    const pad = this.activePad();
    const act = pad?.vibrationActuator;
    if (!act) return false;
    try { await act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); return true; } catch { return false; }
  }
  // Attach GamePad touchscreen emulation (854x480 DRC coordinates) to an element
  bindTouch(el) {
    const upd = e => {
      const r = el.getBoundingClientRect();
      this.touch.x = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 854);
      this.touch.y = Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 480);
    };
    el.addEventListener('pointerdown', e => { this.touch.touched = true; upd(e); el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => { if (this.touch.touched) upd(e); });
    el.addEventListener('pointerup', () => { this.touch.touched = false; });
  }
}

export function holdNames(mask) { return VPAD_NAMES.filter(n => mask & VPAD[n]); }
