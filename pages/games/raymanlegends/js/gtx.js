// Wii U GX2 texture decoding: UbiArt "TEX" header -> GFD (Gfx2) -> GX2Surface,
// deswizzle with the R600/Latte address library rules, then BCn/RGBA8 -> RGBA8.
// Address math follows AMD's public addrlib (R600 path) as used by Wii U tooling.

const BANKS = 4, BANKS_BITS = 2, PIPES = 2, PIPES_BITS = 1, PIPE_INTERLEAVE_BITS = 8;

const FMT = { 0x1a: ['RGBA8', 32, false], 0x31: ['BC1', 64, true], 0x32: ['BC2', 128, true], 0x33: ['BC3', 128, true],
  0x34: ['BC4', 64, true], 0x35: ['BC5', 128, true], 0x19: ['RGB10A2', 32, false], 0x08: ['RGB565', 16, false], 0x01: ['R8', 8, false], 0x07: ['RG8', 16, false] };

export function parseTexture(u8) {
  // TEX header (0x2C bytes in this game) then a GFD file
  let g = -1;
  for (let i = 0; i < Math.min(u8.length - 4, 0x200); i++) if (u8[i] === 0x47 && u8[i + 1] === 0x66 && u8[i + 2] === 0x78 && u8[i + 3] === 0x32) { g = i; break; }
  if (g < 0) throw new Error('no Gfx2 header');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let o = g + dv.getUint32(g + 4);
  let surf = null, image = null;
  while (o + 0x20 <= u8.length && dv.getUint32(o) === 0x424c4b7b /* BLK{ */) {
    const hs = dv.getUint32(o + 4), type = dv.getUint32(o + 16), size = dv.getUint32(o + 20);
    const b = o + hs;
    if (type === 0x0b) {
      const r = i => dv.getUint32(b + i * 4);
      surf = { dim: r(0), width: r(1), height: r(2), depth: r(3), mips: r(4), format: r(5), aa: r(6), use: r(7),
        imageSize: r(8), tileMode: r(12), swizzle: r(13), alignment: r(14), pitch: r(15), compSel: r(33) };
    } else if (type === 0x0c && !image) {
      image = u8.subarray(b, b + size);
    }
    o = b + size;
  }
  if (!surf || !image) throw new Error('GFD without surface/image');
  const f = FMT[surf.format & 0x3f];
  surf.formatName = f ? f[0] + (surf.format & 0x400 ? '_SRGB' : '') : 'fmt 0x' + surf.format.toString(16);
  surf.bpp = f?.[1]; surf.compressed = f?.[2];
  return { surf, image };
}

function thickness(tm) { return [3, 7, 11, 13, 15].includes(tm) ? 4 : (tm === 16 || tm === 17 ? 8 : 1); }

function pixelIndexInMicroTile(x, y, bpp) {
  let b0, b1, b2, b3, b4, b5;
  if (bpp === 8) { b0 = x & 1; b1 = (x >> 1) & 1; b2 = (x >> 2) & 1; b3 = (y >> 1) & 1; b4 = y & 1; b5 = (y >> 2) & 1; }
  else if (bpp === 16) { b0 = x & 1; b1 = (x >> 1) & 1; b2 = (x >> 2) & 1; b3 = y & 1; b4 = (y >> 1) & 1; b5 = (y >> 2) & 1; }
  else if (bpp === 64) { b0 = x & 1; b1 = y & 1; b2 = (x >> 1) & 1; b3 = (x >> 2) & 1; b4 = (y >> 1) & 1; b5 = (y >> 2) & 1; }
  else if (bpp === 128) { b0 = y & 1; b1 = x & 1; b2 = (x >> 1) & 1; b3 = (x >> 2) & 1; b4 = (y >> 1) & 1; b5 = (y >> 2) & 1; }
  else { b0 = x & 1; b1 = (x >> 1) & 1; b2 = y & 1; b3 = (x >> 2) & 1; b4 = (y >> 1) & 1; b5 = (y >> 2) & 1; } // 32, 96
  return (b5 << 5) | (b4 << 4) | (b3 << 3) | (b2 << 2) | (b1 << 1) | b0;
}

function addrMicroTiled(x, y, bpp, pitch, tm) {
  const th = thickness(tm);
  const microTileBytes = (64 * th * bpp + 7) >> 3;
  const microTileOffset = microTileBytes * ((x >> 3) + (y >> 3) * (pitch >> 3));
  return ((bpp * pixelIndexInMicroTile(x, y, bpp)) >> 3) + microTileOffset;
}

function addrMacroTiled(x, y, bpp, pitch, tm, pipeSwizzle, bankSwizzle) {
  const th = thickness(tm);
  const elemOffset = (bpp * pixelIndexInMicroTile(x, y, bpp) + 7) >> 3; // bytes (numSamples = 1)
  let pipe = ((y >> 3) ^ (x >> 3)) & 1;
  let bank = (((y / (16 * PIPES) | 0) ^ (x >> 3)) & 1) | (2 * (((y / (8 * PIPES) | 0) ^ (x >> 4)) & 1));
  let bankPipe = pipe + PIPES * bank;
  const rotation = [4, 5, 6, 7, 8, 9, 10, 11].includes(tm) ? PIPES * ((BANKS >> 1) - 1) : ([12, 13, 14, 15].includes(tm) ? 1 : 0);
  const swizzle = pipeSwizzle + PIPES * bankSwizzle;
  bankPipe ^= swizzle + 0 * rotation; // slice 0
  bankPipe %= PIPES * BANKS;
  pipe = bankPipe % PIPES;
  bank = (bankPipe / PIPES) | 0;
  let mtPitch = 8 * BANKS, mtHeight = 8 * PIPES;
  if (tm === 5 || tm === 9) { mtPitch >>= 1; mtHeight *= 2; } else if (tm === 6 || tm === 10) { mtPitch >>= 2; mtHeight *= 4; }
  const mtPerRow = (pitch / mtPitch) | 0;
  const mtBytes = (th * bpp * mtHeight * mtPitch + 7) >> 3;
  const macroTileOffset = (((x / mtPitch) | 0) + mtPerRow * ((y / mtHeight) | 0)) * mtBytes;
  const groupMask = (1 << PIPE_INTERLEAVE_BITS) - 1;
  const total = elemOffset + (macroTileOffset >> (BANKS_BITS + PIPES_BITS));
  const high = (total & ~groupMask) << (BANKS_BITS + PIPES_BITS);
  const low = total & groupMask;
  return (bank << (PIPES_BITS + PIPE_INTERLEAVE_BITS)) | (pipe << PIPE_INTERLEAVE_BITS) | low | high;
}

// Returns linear (untiled) element data: blocks for BCn, pixels otherwise.
export function deswizzle(surf, image) {
  const { tileMode: tm, pitch, swizzle } = surf;
  const bpp = surf.bpp;
  const w = surf.compressed ? (surf.width + 3) >> 2 : surf.width;
  const h = surf.compressed ? (surf.height + 3) >> 2 : surf.height;
  const bpe = bpp >> 3;
  const out = new Uint8Array(w * h * bpe);
  const pipeSwizzle = (swizzle >> 8) & 1, bankSwizzle = (swizzle >> 9) & 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a;
    if (tm === 0 || tm === 1) a = (y * pitch + x) * bpe;           // linear
    else if (tm === 2 || tm === 3) a = addrMicroTiled(x, y, bpp, pitch, tm);
    else a = addrMacroTiled(x, y, bpp, pitch, tm, pipeSwizzle, bankSwizzle);
    const d = (y * w + x) * bpe;
    if (a + bpe <= image.length) for (let k = 0; k < bpe; k++) out[d + k] = image[a + k];
  }
  return { data: out, blocksW: w, blocksH: h, bytesPerElement: bpe };
}

function rgb565(c, out) { out[0] = ((c >> 11) & 31) * 255 / 31 | 0; out[1] = ((c >> 5) & 63) * 255 / 63 | 0; out[2] = (c & 31) * 255 / 31 | 0; }

function decodeColorBlock(src, o, dst, dw, bx, by, w, h, bc1Alpha, alphaFn) {
  const c0 = src[o] | (src[o + 1] << 8), c1 = src[o + 2] | (src[o + 3] << 8); // little-endian like PC DXT
  const p = [[0, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255], [0, 0, 0, 255]];
  rgb565(c0, p[0]); rgb565(c1, p[1]);
  if (c0 > c1 || !bc1Alpha) {
    for (let k = 0; k < 3; k++) { p[2][k] = (2 * p[0][k] + p[1][k]) / 3 | 0; p[3][k] = (p[0][k] + 2 * p[1][k]) / 3 | 0; }
  } else {
    for (let k = 0; k < 3; k++) p[2][k] = (p[0][k] + p[1][k]) >> 1;
    p[3] = [0, 0, 0, 0];
  }
  const bits = src[o + 4] | (src[o + 5] << 8) | (src[o + 6] << 16) | (src[o + 7] << 24);
  for (let i = 0; i < 16; i++) {
    const px = bx * 4 + (i & 3), py = by * 4 + (i >> 2);
    if (px >= w || py >= h) continue;
    const c = p[(bits >>> (2 * i)) & 3];
    const d = (py * dw + px) * 4;
    dst[d] = c[0]; dst[d + 1] = c[1]; dst[d + 2] = c[2];
    dst[d + 3] = alphaFn ? alphaFn(i) : c[3];
  }
}

function bc3Alpha(src, o) {
  const a0 = src[o], a1 = src[o + 1];
  const a = [a0, a1];
  if (a0 > a1) for (let i = 1; i < 7; i++) a.push(((7 - i) * a0 + i * a1) / 7 | 0);
  else { for (let i = 1; i < 5; i++) a.push(((5 - i) * a0 + i * a1) / 5 | 0); a.push(0, 255); }
  let lo = src[o + 2] | (src[o + 3] << 8) | (src[o + 4] << 16), hi = src[o + 5] | (src[o + 6] << 8) | (src[o + 7] << 16);
  return i => a[i < 8 ? (lo >> (3 * i)) & 7 : (hi >> (3 * (i - 8))) & 7];
}

export function decodeToRGBA(surf, lin) {
  const w = surf.width, h = surf.height;
  const out = new Uint8ClampedArray(w * h * 4);
  const s = lin.data, f = surf.formatName.replace('_SRGB', '');
  if (f === 'RGBA8') out.set(s.subarray(0, out.length));
  else if (f === 'BC1' || f === 'BC2' || f === 'BC3') {
    const bs = f === 'BC1' ? 8 : 16;
    for (let by = 0; by < lin.blocksH; by++) for (let bx = 0; bx < lin.blocksW; bx++) {
      const o = (by * lin.blocksW + bx) * bs;
      if (f === 'BC1') decodeColorBlock(s, o, out, w, bx, by, w, h, true, null);
      else if (f === 'BC2') decodeColorBlock(s, o + 8, out, w, bx, by, w, h, false, i => ((s[o + (i >> 1)] >> (4 * (i & 1))) & 15) * 17);
      else decodeColorBlock(s, o + 8, out, w, bx, by, w, h, false, bc3Alpha(s, o));
    }
  } else throw new Error('decode not implemented for ' + surf.formatName);
  // Apply GX2 component selectors (0..3 = R,G,B,A, 4 = 0, 5 = 1)
  const sel = [(surf.compSel >>> 24) & 0xff, (surf.compSel >>> 16) & 0xff, (surf.compSel >>> 8) & 0xff, surf.compSel & 0xff];
  if (!(sel[0] === 0 && sel[1] === 1 && sel[2] === 2 && sel[3] === 3) && sel.every(v => v <= 5)) {
    const t = [0, 0, 0, 0];
    for (let i = 0; i < out.length; i += 4) {
      for (let k = 0; k < 4; k++) { const v = sel[k]; t[k] = v < 4 ? out[i + v] : (v === 4 ? 0 : 255); }
      out[i] = t[0]; out[i + 1] = t[1]; out[i + 2] = t[2]; out[i + 3] = t[3];
    }
  }
  return out;
}

export function decodeTexture(u8) {
  const { surf, image } = parseTexture(u8);
  const lin = deswizzle(surf, image);
  const rgba = decodeToRGBA(surf, lin);
  return { surf, lin, rgba };
}
