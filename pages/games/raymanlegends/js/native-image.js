import { parseRpx } from './rpx.js';

const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export async function loadImage(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2,'0')).join('');
  if (hash !== 'eb8f6311a185c2b3d6054a351c03e163661900132a87946cd4eb89c55a04f59a')
    throw Error('Select the EU demo used to build this runtime.');
  const {sectionHeaders: sections, sectionData: data, fileinfo} = await parseRpx(bytes);
  const segments = new Map();
  for (const s of sections) if ((s.flags & 2) && s.addr && s.addr < 0xc0000000) {
    segments.set(s.i, s.type === 8 ? new Uint8Array(s.size) : (await data(s)).slice());
  }
  const symtab = sections.find(s => s.type === 2);
  const symbols = view(await data(symtab)), names = await data(sections[symtab.link]);
  const imports = new Map();
  let func = 0x01000000, variable = 0x01800000;
  for (let i = 0; i < symbols.byteLength; i += 16) {
    const s = sections[symbols.getUint16(i+14)], first = names[symbols.getUint32(i)];
    if (s?.type !== 0x80000002 || !first || first === 46) continue;
    if (s.name.startsWith('.fimport')) { imports.set(i/16,func); func += 8; }
    else { imports.set(i/16,variable); variable += 4096; }
  }
  const ranges = [...segments].map(([i,b]) => ({...sections[i], end:sections[i].addr+b.length}));
  for (const s of sections) {
    if (s.type !== 4 || !segments.has(s.info)) continue;
    const out = view(segments.get(s.info)), rel = view(await data(s));
    for (let i = 0; i < rel.byteLength; i += 12) {
      const at = rel.getUint32(i), info = rel.getUint32(i+4), sym = info >>> 8, type = info & 255;
      const p = at - sections[s.info].addr;
      const value = ((imports.get(sym) ?? symbols.getUint32(sym*16+4)) + rel.getInt32(i+8)) >>> 0;
      const delta = (value-at) >>> 0;
      switch (type) {
        case 1: out.setUint32(p,value); break;
        case 4: out.setUint16(p,value); break;
        case 5: out.setUint16(p,value >>> 16); break;
        case 6: out.setUint16(p,(value+32768) >>> 16); break;
        case 10: out.setUint32(p,(out.getUint32(p)&0xfc000003) | (imports.has(sym)?0:delta&0x03fffffc)); break;
        case 11: out.setUint32(p,(out.getUint32(p)&0xffff0003) | (delta&0xfffc)); break;
        case 26: out.setUint32(p,delta); break;
        case 109: case 116: {
          const name = ranges.find(r => value >= r.addr && value < r.end)?.name;
          let base = 0, reg = 0;
          if (['.sdata2','.sbss2'].includes(name)) { reg=2; base=fileinfo.sda2Base; }
          if (['.sdata','.sbss'].includes(name)) { reg=13; base=fileinfo.sdaBase; }
          const ins = out.getUint32(p);
          out.setUint32(p,(type===109 ? (ins&0xffe00000)|(reg<<16) : ins&0xffff0000) | ((value-base)&65535));
          break;
        }
        case 251: out.setUint16(p,(delta+32768) >>> 16); break;
        case 252: out.setUint16(p,delta >>> 16); break;
        case 253: out.setUint16(p,delta); break;
        case 68: case 78: break; // TLS handled like the native loader
        default: throw Error('Unknown RPX relocation '+type);
      }
    }
  }
  const parts = [];
  for (const [i,bytes] of segments) {
    const header = new DataView(new ArrayBuffer(8));
    header.setUint32(0,sections[i].addr); header.setUint32(4,bytes.length);
    parts.push(header.buffer,bytes);
  }
  return new Blob(parts);
}
