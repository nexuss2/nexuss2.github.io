// Wii U RPX/RPL (Cafe OS ELF32, big-endian PowerPC) parser + code profiler.
import { inflateZlib } from './vfs.js';

const SHT = { 0: 'NULL', 1: 'PROGBITS', 2: 'SYMTAB', 3: 'STRTAB', 4: 'RELA', 8: 'NOBITS',
  0x80000001: 'RPL_EXPORTS', 0x80000002: 'RPL_IMPORTS', 0x80000003: 'RPL_CRCS', 0x80000004: 'RPL_FILEINFO' };
const SHF_DEFLATE = 0x08000000;

function cstr(u8, o) { let e = o; while (e < u8.length && u8[e]) e++; return new TextDecoder('latin1').decode(u8.subarray(o, e)); }

export async function parseRpx(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0) !== 0x7f454c46) throw new Error('not an ELF file');
  const hdr = {
    cls: u8[4] === 1 ? 'ELF32' : 'ELF64', endian: u8[5] === 2 ? 'big' : 'little', osabi: u8[7], abiver: u8[8],
    type: dv.getUint16(16), machine: dv.getUint16(18), entry: dv.getUint32(24),
    shoff: dv.getUint32(32), shentsize: dv.getUint16(46), shnum: dv.getUint16(48), shstrndx: dv.getUint16(50),
  };
  const secs = [];
  for (let i = 0; i < hdr.shnum; i++) {
    const o = hdr.shoff + i * hdr.shentsize;
    secs.push({ i, nameOff: dv.getUint32(o), type: dv.getUint32(o + 4), flags: dv.getUint32(o + 8), addr: dv.getUint32(o + 12),
      off: dv.getUint32(o + 16), size: dv.getUint32(o + 20), link: dv.getUint32(o + 24), info: dv.getUint32(o + 28) });
  }
  const cache = new Map();
  async function data(s) {
    if (cache.has(s.i)) return cache.get(s.i);
    let d = (s.type === 8 || !s.size) ? new Uint8Array(0) : u8.subarray(s.off, s.off + s.size);
    if (s.flags & SHF_DEFLATE && d.length) d = await inflateZlib(d.subarray(4));
    cache.set(s.i, d);
    return d;
  }
  const shstr = await data(secs[hdr.shstrndx]);
  for (const s of secs) { s.name = cstr(shstr, s.nameOff); s.typeName = SHT[s.type] || '0x' + s.type.toString(16); }

  // imports
  const imports = {};
  const impSec = new Map();
  for (const s of secs) if (s.type === 0x80000002) {
    const d = await data(s);
    const lib = d.length > 8 ? cstr(d, 8) : s.name.replace(/^\.[fd]import_/, '');
    impSec.set(s.i, { lib, kind: s.name.startsWith('.fimport') ? 'func' : 'data' });
    imports[lib] ??= { func: [], data: [] };
  }
  const symtab = secs.find(s => s.type === 2);
  const sd = await data(symtab), st = await data(secs[symtab.link]);
  const sdv = new DataView(sd.buffer, sd.byteOffset, sd.byteLength);
  for (let o = 0; o + 16 <= sd.length; o += 16) {
    const shndx = sdv.getUint16(o + 14);
    const imp = impSec.get(shndx);
    if (imp) { const n = cstr(st, sdv.getUint32(o)); if (n) imports[imp.lib][imp.kind].push(n); }
  }
  for (const v of Object.values(imports)) { v.func.sort(); v.data.sort(); }

  // file info
  let fileinfo = null;
  const fi = secs.find(s => s.type === 0x80000004);
  if (fi) {
    const d = await data(fi); const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
    fileinfo = { textSize: v.getUint32(4), dataSize: v.getUint32(12), loadSize: v.getUint32(20), tempSize: v.getUint32(28),
      sdaBase: v.getUint32(36), sda2Base: v.getUint32(40), stackSize: v.getUint32(44), flags: v.getUint32(52), heapSize: v.getUint32(56) };
  }
  const sections = [];
  for (const s of secs) if (s.type) sections.push({ name: s.name, type: s.typeName, addr: s.addr, fileSize: s.size,
    memSize: s.flags & SHF_DEFLATE ? -1 : s.size, compressed: !!(s.flags & SHF_DEFLATE) });
  return { hdr, sections, imports, fileinfo, sectionHeaders: secs, sectionData: data, getSection: async name => { const s = secs.find(x => x.name === name); return s ? data(s) : null; } };
}

// PowerPC (Espresso / Gekko-family) primary opcode classes
const OPCLASS = {};
const put = (cls, ...ops) => ops.forEach(o => OPCLASS[o] = cls);
put('integer ALU', 7, 8, 10, 11, 12, 13, 14, 15, 20, 21, 23, 24, 25, 26, 27, 28, 29);
put('load/store', 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47);
put('float load/store', 48, 49, 50, 51, 52, 53, 54, 55);
put('paired-single (SIMD)', 4, 56, 57, 60, 61);
put('float arithmetic', 59, 63);
put('branch', 16, 18);
put('branch/CR (op 19)', 19);
put('system', 3, 17);

export function profileCode(text) {
  // text: decompressed .text bytes. Returns instruction mix + rough function count.
  const t0 = performance.now();
  const dv = new DataView(text.buffer, text.byteOffset, text.byteLength);
  const n = text.length >>> 2;
  const classes = {}, primary = new Uint32Array(64);
  let calls = 0, prologues = 0, x31 = 0, zero = 0, psX = 0;
  for (let i = 0; i < n; i++) {
    const ins = dv.getUint32(i << 2);
    if (ins === 0) { zero++; continue; }
    const op = ins >>> 26;
    primary[op]++;
    if (op === 18 && (ins & 1)) calls++;
    if ((ins >>> 16) === 0x9421 && (ins & 0x8000)) prologues++; // stwu r1,-N(r1)
    if (op === 31) {
      const xo = (ins >>> 1) & 0x3ff;
      // indexed loads/stores vs ALU
      if ([23, 55, 87, 119, 151, 183, 215, 247, 279, 311, 343, 375, 407, 439, 534, 662, 790, 918, 535, 567, 599, 631, 663, 695, 727, 759, 983].includes(xo)) x31++;
    }
    if (op === 4) psX++;
  }
  for (let op = 0; op < 64; op++) if (primary[op]) {
    let cls = OPCLASS[op] || 'other';
    if (op === 31) cls = 'integer ALU (op 31)';
    classes[cls] = (classes[cls] || 0) + primary[op];
  }
  if (x31) { classes['load/store'] = (classes['load/store'] || 0) + x31; classes['integer ALU (op 31)'] -= x31; }
  const ms = performance.now() - t0;
  return { instructions: n - zero, padding: zero, calls, prologues, classes, ms, rate: (n / ms) * 1000 };
}

// What each Cafe OS library does and how a browser build would provide it.
export const LIB_MAP = {
  'coreinit': { role: 'OS kernel: threads, fibers, mutex/semaphores, memory heaps, filesystem (FS*), time, cache ops', web: 'WASM + Web Workers + SharedArrayBuffer/Atomics; FS → this lab\'s VFS', status: 'hard', note: 'Large HLE surface; 3 Espresso cores need real threads (cross-origin isolation required).' },
  'gx2': { role: 'GPU7 (AMD R700 "Latte") graphics: command buffers, Latte shader binaries, tiled surfaces', web: 'WebGPU (WebGL2 lacks needed features); shaders must be translated Latte ISA → WGSL', status: 'blocker', note: 'The single biggest job: Cemu\'s Latte renderer is ~100k lines. Textures can already be decoded (see Assets).' },
  'snd_core.rpl': { role: 'AX audio mixer (voices, DSP-ADPCM, effects)', web: 'Web Audio (AudioWorklet); DSP-ADPCM decoder implemented here', status: 'feasible' },
  'snd_user.rpl': { role: 'Higher-level AX helpers (mixing, aux effects)', web: 'Web Audio', status: 'feasible' },
  'vpad.rpl': { role: 'Wii U GamePad (buttons, sticks, touch, gyro)', web: 'Gamepad API + pointer events for touch; implemented here', status: 'done' },
  'padscore': { role: 'Wii Remote / Pro Controller / Classic (KPAD/WPAD)', web: 'Gamepad API; implemented here', status: 'done' },
  'nn_save': { role: 'Save data (SAVEInit, SAVEOpenFile, per-account dirs)', web: 'Origin Private File System; implemented here', status: 'done' },
  'h264.rpl': { role: 'Hardware H.264 decoder for FMV', web: 'WebCodecs VideoDecoder / <video>; demo videos play natively', status: 'done' },
  'dmae.rpl': { role: 'DMA engine copies', web: 'TypedArray.copyWithin / memcpy in WASM', status: 'trivial' },
  'proc_ui': { role: 'Process lifecycle (HOME menu, foreground/background)', web: 'Page Visibility API', status: 'trivial' },
  'sysapp': { role: 'Launch system apps (eShop, settings)', web: 'stub', status: 'stub' },
  'nn_ac': { role: 'Network connection manager', web: 'stub (offline)', status: 'stub' },
  'nn_act': { role: 'Nintendo Network accounts / persistent ID', web: 'stub returning a fixed local account', status: 'stub' },
  'nn_acp': { role: 'Title metadata / save quota', web: 'stub from meta.xml', status: 'stub' },
  'nn_aoc': { role: 'Add-on content (DLC)', web: 'stub (no DLC)', status: 'stub' },
  'nsysnet.rpl': { role: 'BSD sockets', web: 'stub (offline) — browsers cannot open raw sockets', status: 'stub' },
  'nlibcurl.rpl': { role: 'HTTP client (online features)', web: 'stub (offline) or fetch()', status: 'stub' },
};
