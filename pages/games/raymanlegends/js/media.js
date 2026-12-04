// meta/ helpers: TGA images, meta.xml, raw H.264 (bootMovie.h264) via WebCodecs.

export function decodeTga(u8) {
  const idLen = u8[0], type = u8[2];
  const w = u8[12] | (u8[13] << 8), h = u8[14] | (u8[15] << 8), bpp = u8[16], desc = u8[17];
  const topDown = !!(desc & 0x20), px = bpp >> 3;
  if (![2, 10].includes(type) || ![24, 32].includes(bpp)) throw new Error(`unsupported TGA type ${type} / ${bpp}bpp`);
  const out = new Uint8ClampedArray(w * h * 4);
  let o = 18 + idLen, i = 0;
  const put = (s) => {
    const x = i % w, y = (i / w) | 0, row = topDown ? y : h - 1 - y, d = (row * w + x) * 4;
    out[d] = u8[s + 2]; out[d + 1] = u8[s + 1]; out[d + 2] = u8[s]; out[d + 3] = px === 4 ? u8[s + 3] : 255; i++;
  };
  if (type === 2) while (i < w * h) { put(o); o += px; }
  else while (i < w * h) {
    const c = u8[o++], n = (c & 0x7f) + 1;
    if (c & 0x80) { for (let k = 0; k < n; k++) put(o); o += px; }
    else for (let k = 0; k < n; k++) { put(o); o += px; }
  }
  return { width: w, height: h, rgba: out };
}

export function parseMetaXml(text) {
  const doc = new DOMParser().parseFromString(text.replace(/^﻿/, ''), 'application/xml');
  const out = {};
  for (const el of doc.documentElement.children) out[el.tagName] = el.textContent.trim();
  return out;
}

export function rgbaToCanvas(img, maxW = 0) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.rgba, img.width, img.height), 0, 0);
  if (maxW) c.style.maxWidth = maxW + 'px';
  return c;
}

// ---- Annex-B H.264 elementary stream -> WebCodecs VideoDecoder -> canvas ----
function splitNals(u8) {
  const nals = [];
  let i = 0, start = -1;
  while (i + 3 <= u8.length) {
    const sc3 = u8[i] === 0 && u8[i + 1] === 0 && u8[i + 2] === 1;
    const sc4 = i + 4 <= u8.length && u8[i] === 0 && u8[i + 1] === 0 && u8[i + 2] === 0 && u8[i + 3] === 1;
    if (sc3 || sc4) {
      if (start >= 0) nals.push(u8.subarray(start, i));
      start = i; i += sc4 ? 4 : 3;
    } else i++;
  }
  if (start >= 0) nals.push(u8.subarray(start));
  return nals.map(n => { const off = n[2] === 1 ? 3 : 4; return { bytes: n, type: n[off] & 31, first: n[off + 1] }; });
}

export function h264AccessUnits(u8) {
  const nals = splitNals(u8);
  const aus = [];
  let cur = [], hasSlice = false, key = false;
  const flush = () => { if (cur.length && hasSlice) aus.push({ key, nals: cur }); cur = []; hasSlice = false; key = false; };
  for (const n of nals) {
    const isSlice = n.type === 1 || n.type === 5;
    const newPic = isSlice && (n.first & 0x80); // first_mb_in_slice == 0  (ue(v) '1')
    if ((n.type === 9 || n.type === 7 || n.type === 8 || n.type === 6 || newPic) && hasSlice) flush();
    cur.push(n.bytes);
    if (isSlice) hasSlice = true;
    if (n.type === 5) key = true;
  }
  flush();
  const sps = nals.find(n => n.type === 7);
  let codec = 'avc1.640028';
  if (sps) { const o = sps.bytes[2] === 1 ? 3 : 4; codec = 'avc1.' + [1, 2, 3].map(k => sps.bytes[o + k].toString(16).padStart(2, '0')).join(''); }
  return { aus, codec };
}

export async function playH264(u8, canvas, fps = 30, onStat = () => { }) {
  if (!('VideoDecoder' in window)) throw new Error('WebCodecs VideoDecoder not available in this browser');
  const { aus, codec } = h264AccessUnits(u8);
  const support = await VideoDecoder.isConfigSupported({ codec });
  if (!support.supported) throw new Error('codec not supported: ' + codec);
  const g = canvas.getContext('2d');
  const frames = [];
  let decoded = 0;
  const dec = new VideoDecoder({
    output: f => { frames.push(f); decoded++; },
    error: e => onStat({ error: e.message }),
  });
  dec.configure({ codec, optimizeForLatency: true });
  const t0 = performance.now();
  aus.forEach((au, i) => {
    const len = au.nals.reduce((a, b) => a + b.length, 0);
    const data = new Uint8Array(len); let o = 0;
    for (const n of au.nals) { data.set(n, o); o += n.length; }
    dec.decode(new EncodedVideoChunk({ type: i === 0 || au.key ? 'key' : 'delta', timestamp: Math.round(i * 1e6 / fps), data }));
  });
  await dec.flush();
  const decodeMs = performance.now() - t0;
  onStat({ codec, accessUnits: aus.length, decoded, decodeMs });
  for (const f of frames) {
    canvas.width = f.displayWidth; canvas.height = f.displayHeight;
    g.drawImage(f, 0, 0); f.close();
    await new Promise(r => setTimeout(r, 1000 / fps));
  }
  dec.close();
  return { codec, frames: decoded, decodeMs };
}
