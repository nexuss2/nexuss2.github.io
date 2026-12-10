// Translate Latte (R700) shader programs into WGSL.
// Pixel shader: input location N is interpolator register N (matched to vertex exports through the SPI
// semantics). Vertex shader: input location N is GPR N as filled by the fetch shader.
// Control flow (PUSH/ELSE/POP, predicated ALU, KILL) is translated per pixel with an execution mask:
// every register write is guarded by `exec_on`, so the result matches the GPU's per-pixel stack.
const TRANS_ONLY=new Set([97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,115,116,117,118,119,120,121]);
const ONE_SOURCE=new Set([16,17,18,19,20,21,22,24,25,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,119,120,121]);
const CMP=['==','>','>=','!='];
const LIT='fn lit(bits: u32) -> f32 { return bitcast<f32>(bits); }';
export function translatePixel(bytes,options={}) {
  return translate(bytes,null,options);
}
export function translateVertex(bytes,link) {
  return translate(bytes,link,{});
}
function translate(bytes,link,options) {
  const vertex=link!==null, exports=[];
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const word=offset=>data.getUint32(offset,true);
  const channels='xyzw', body=[], inputs=new Set(), regs=new Set();
  const textures=new Set(), samplers=new Set(), written=new Set(), colors=new Map();
  const stack=[];
  let uniforms=false, serial=0, output=false, masked=false, usesAr=false, usesPred=false;
  function unsupported(feature) { throw new Error('Unsupported Latte '+(vertex?'VS ':'PS ')+feature); }
  function reg(n,k) {
    regs.add(n);
    if (!written.has(n*4+k)) inputs.add(n);
    return 'r'+n+'.'+channels[k];
  }
  function component(n,k) {
    if (k<4) return reg(n,k);
    if (k===4 || k===5) return k===4?'0.0':'1.0';
    if (k===7) return '0.0';  // masked component
    unsupported('selector '+k);
  }
  function source(n,k,rel,index) {
    if (rel) {
      if (n<256) unsupported('relative register source');
      if (index>3) unsupported('loop-relative constant');
      uniforms=true; usesAr=true;
      return 'constants[clamp(ar.'+channels[index]+' + '+(n-256)+', 0, 255)].'+channels[k];
    }
    if (n<128) return reg(n,k);
    if (n===248 || n===249) return n===248?'0.0':'1.0';
    if (n===250 || n===251) return n===250?'lit(1u)':'lit(0xffffffffu)'; // ALU_SRC_1_INT / M_1_INT
    if (n>=256) { uniforms=true; return 'constants['+(n-256)+'].'+channels[k]; }
    unsupported('ALU source '+n);
  }
  function store(n,k,expr,condition) {
    regs.add(n); written.add(n*4+k);
    const guard=[masked?'exec_on':'',condition||''].filter(Boolean).join(' && ');
    const line='r'+n+'.'+channels[k]+' = '+expr+';';
    body.push(guard?'if ('+guard+') { '+line+' }':line);
  }
  // Execution-mask stack, as the GPU keeps it per pixel.
  function push() { const id='saved'+serial++; body.push('let '+id+' = exec_on;'); stack.push(id); masked=true; }
  function pop(n) { for (let i=0;i<n;i++) { const id=stack.pop(); body.push('exec_on = '+(id||'true')+';'); } }
  function otherwise() { body.push('exec_on = '+(stack[stack.length-1]||'true')+' && !exec_on;'); masked=true; }
  function swizzled(slot,raw) {
    const sel=options.swizzle?.[slot];
    if (sel===undefined || sel===0x00010203) return raw;
    const pick=s=>s<4?raw+'.'+channels[s]:s===4?'0.0':'1.0';
    return 'vec4f('+[24,16,8,0].map(shift=>pick((sel>>>shift)&255)).join(', ')+')';
  }
  function sample(p) {
    const a=word(p),b=word(p+4),c=word(p+8);
    const inst=a&31;
    if (inst===2 || inst===0) unsupported('vertex fetch in texture clause');
    if (![15,16,17,18,19,24,25,27].includes(inst)) unsupported('texture instruction '+inst);
    if ((a&0x01800060) || (b&0x00000080) || (c&0x7fff)) unsupported('texture addressing mode');
    const tex=(a>>>8)&255, samp=(c>>>15)&31, src=(a>>>16)&127, dst=b&127;
    if (inst>=24) unsupported('depth-compare sampling');
    textures.add(tex); samplers.add(samp);
    let uv='vec2f('+component(src,(c>>>20)&7)+', '+component(src,(c>>>23)&7)+')';
    if (((b>>>28)&3)!==3) uv='('+uv+' / vec2f(textureDimensions(tex'+tex+')))';  // unnormalized texel coordinates
    let call;
    if (inst===15) {
      // FETCH4: the four texels' first selected component, like D3D10 gather
      const sel=options.swizzle?.[tex], first=sel===undefined?0:(sel>>>24)&255;
      call='textureGather('+(first<4?first:0)+', tex'+tex+', samp'+samp+', '+uv+')';
    } else if (inst===17) call='textureSampleLevel(tex'+tex+', samp'+samp+', '+uv+', '+component(src,(c>>>29)&7)+')';
    else if (inst===19 || vertex) call='textureSampleLevel(tex'+tex+', samp'+samp+', '+uv+', 0.0)';
    else if (inst===18) call='textureSampleBias(tex'+tex+', samp'+samp+', '+uv+', '+component(src,(c>>>29)&7)+')';
    else call='textureSample(tex'+tex+', samp'+samp+', '+uv+')';
    const id='t'+serial++;
    body.push('let '+id+' = '+(inst===15?call:swizzled(tex,call))+';');
    for (let k=0;k<4;k++) {
      const sel=(b>>>(9+k*3))&7;
      if (sel===7) continue;
      if (sel===6) unsupported('texture result selector');
      store(dst,k,sel<4?id+'.'+channels[sel]:sel===4?'0.0':'1.0');
    }
  }
  function alu(p,count) {
    let previous=[];
    const end=p+count*8;
    if (end>data.byteLength) unsupported('truncated ALU clause');
    while (p<end) {
      const instructions=[];
      let literalCount=0;
      do {
        if (p===end || instructions.length===5) unsupported('unterminated ALU group');
        const a=word(p), b=word(p+4);
        p+=8;
        const three=((b>>>15)&7)!==0;
        const op=three?(b>>>13)&31:(b>>>7)&2047;
        if (b&0x10000000) unsupported('relative destination');
        const predSel=(a>>>29)&3, index=(a>>>26)&7;
        if (predSel===1) unsupported('predicate select 1');
        if (!three && op===26) { if (!(a>>>31) || instructions.length) unsupported('grouped NOP'); break; }
        const operands=[[a&511,(a>>>10)&3,!three&&(b&1),a&4096,a&512]];
        if (three || !ONE_SOURCE.has(op))
          operands.push([(a>>>13)&511,(a>>>23)&3,!three&&(b&2),a&0x02000000,a&0x00400000]);
        if (three) operands.push([b&511,(b>>>10)&3,false,b&4096,b&512]);
        for (const [selector,channel] of operands)
          if (selector===253) literalCount=Math.max(literalCount,channel+1);
        instructions.push({a,b,three,op,operands,predSel,index});
        if (a>>>31) break;
      } while (true);
      const literals=p;
      p+=Math.ceil(literalCount/2)*8;
      if (p>end) unsupported('truncated ALU literal');
      const next=[], writes=[], products=[], after=[], dotMods=[];
      for (const {b,three,op,operands,predSel,index} of instructions) {
        const values=operands.map(([n,k,abs,neg,rel])=>{
          let value;
          if (n===252) value='0.5';
          else if (n===253) value='lit('+word(literals+4*k)+'u)';
          else if (n===254 || n===255) {
            value=previous[n===255?4:k];
            if (!value) unsupported('undefined previous ALU result');
          } else value=source(n,k,rel,index);
          if (abs) value='abs('+value+')';
          return neg?'(-'+value+')':value;
        });
        const [x,y,z]=values;
        const product='select('+x+' * '+y+', 0.0, '+x+' == 0.0 || '+y+' == 0.0)';
        const int=v=>'bitcast<i32>('+v+')', uint=v=>'bitcast<u32>('+v+')';
        const mask=c=>'bitcast<f32>(select(0u, 0xffffffffu, '+c+'))';
        let expr, condition=null, kill=false;
        if (three) {
          switch (op) {
            case 16: case 17: case 18: case 19: expr='('+product+' + '+z+')'+['',' * 2.0',' * 4.0',' * 0.5'][op-16]; break; // MULADD(_M2/_M4/_D2)
            case 20: case 21: case 22: case 23: expr='('+x+' * '+y+' + '+z+')'+['',' * 2.0',' * 4.0',' * 0.5'][op-20]; break; // MULADD_IEEE
            case 24: expr='select('+z+', '+y+', '+x+' == 0.0)'; break;   // CNDE
            case 25: expr='select('+z+', '+y+', '+x+' > 0.0)'; break;    // CNDGT
            case 26: expr='select('+z+', '+y+', '+x+' >= 0.0)'; break;   // CNDGE
            case 28: expr='select('+z+', '+y+', '+uint(x)+' == 0u)'; break; // CNDE_INT
            case 29: expr='select('+z+', '+y+', '+int(x)+' > 0)'; break;   // CNDGT_INT
            case 30: expr='select('+z+', '+y+', '+int(x)+' >= 0)'; break;  // CNDGE_INT
            default: unsupported('three-source operation '+op);
          }
        } else {
          switch (op) {
            case 0: expr=x+' + '+y; break;
            case 1: case 80: expr=product; break;
            case 2: case 81: expr=x+' * '+y; break;
            case 3: case 5: expr='max('+x+', '+y+')'; break;            // MAX, MAX_DX10
            case 4: case 6: expr='min('+x+', '+y+')'; break;            // MIN, MIN_DX10
            case 8: case 9: case 10: case 11: expr='select(0.0, 1.0, '+x+' '+CMP[op-8]+' '+y+')'; break; // SETE..SETNE
            case 12: case 13: case 14: case 15: expr=mask(x+' '+CMP[op-12]+' '+y); break;            // SETE_DX10..SETNE_DX10
            case 16: expr='fract('+x+')'; break;
            case 17: expr='trunc('+x+')'; break;
            case 18: expr='ceil('+x+')'; break;
            case 19: expr='round('+x+')'; break;
            case 20: expr='floor('+x+')'; break;
            case 21: expr='round('+x+')'; after.push(['ar',b,'i32(round('+x+'))']); break;        // MOVA
            case 22: expr='floor('+x+')'; after.push(['ar',b,'i32(floor('+x+'))']); break;        // MOVA_FLOOR
            case 24: expr=x; after.push(['ar',b,int(x)]); break;                                    // MOVA_INT
            case 25: expr=x; break;
            case 32: case 33: case 34: case 35:                                                      // PRED_SETE..PRED_SETNE
              condition='('+x+' '+CMP[op-32]+' '+y+')'; expr='select(1.0, 0.0, '+condition+')'; break;
            case 44: case 45: case 46: case 47:                                                      // KILLE..KILLNE
              condition='('+x+' '+CMP[op-44]+' '+y+')'; expr='select(0.0, 1.0, '+condition+')'; kill=true; break;
            case 48: expr='bitcast<f32>('+uint(x)+' & '+uint(y)+')'; break;
            case 49: expr='bitcast<f32>('+uint(x)+' | '+uint(y)+')'; break;
            case 50: expr='bitcast<f32>('+uint(x)+' ^ '+uint(y)+')'; break;
            case 51: expr='bitcast<f32>(~'+uint(x)+')'; break;
            case 52: expr='bitcast<f32>('+int(x)+' + '+int(y)+')'; break;
            case 53: expr='bitcast<f32>('+int(x)+' - '+int(y)+')'; break;
            case 54: expr='bitcast<f32>(max('+int(x)+', '+int(y)+'))'; break;
            case 55: expr='bitcast<f32>(min('+int(x)+', '+int(y)+'))'; break;
            case 56: expr='bitcast<f32>(max('+uint(x)+', '+uint(y)+'))'; break;
            case 57: expr='bitcast<f32>(min('+uint(x)+', '+uint(y)+'))'; break;
            case 58: case 59: case 60: case 61: expr=mask(int(x)+' '+CMP[op-58]+' '+int(y)); break;   // SETE_INT..SETNE_INT
            case 62: case 63: expr=mask(uint(x)+' '+CMP[op-61]+' '+uint(y)); break;                  // SETGT_UINT, SETGE_UINT
            case 66: case 67: case 68: case 69:                                                      // PRED_SETE_INT..PRED_SETNE_INT
              condition='('+int(x)+' '+CMP[op-66]+' '+int(y)+')'; expr='select(1.0, 0.0, '+condition+')'; break;
            case 70: case 71: case 72: case 73:                                                      // KILLE_INT..KILLNE_INT
              condition='('+int(x)+' '+CMP[op-70]+' '+int(y)+')'; expr='select(0.0, 1.0, '+condition+')'; kill=true; break;
            case 97: expr='exp2('+x+')'; break;
            case 98: case 99: expr='max(log2('+x+'), -3.4e38)'; break;
            case 100: case 101: case 102: expr='(1.0 / '+x+')'; break;
            case 103: case 104: case 105: expr='inverseSqrt('+x+')'; break;
            case 106: expr='sqrt('+x+')'; break;
            case 107: expr='bitcast<f32>(i32('+x+'))'; break;
            case 108: expr='f32('+int(x)+')'; break;
            case 109: expr='f32('+uint(x)+')'; break;
            case 110: expr='sin('+x+' * 6.2831853)'; break;
            case 111: expr='cos('+x+' * 6.2831853)'; break;
            case 112: expr='bitcast<f32>('+int(x)+' >> ('+uint(y)+' & 31u))'; break;
            case 113: expr='bitcast<f32>('+uint(x)+' >> ('+uint(y)+' & 31u))'; break;
            case 114: expr='bitcast<f32>('+uint(x)+' << ('+uint(y)+' & 31u))'; break;
            case 115: expr='bitcast<f32>('+int(x)+' * '+int(y)+')'; break;
            case 117: expr='bitcast<f32>('+uint(x)+' * '+uint(y)+')'; break;
            case 121: expr='bitcast<f32>(u32(max('+x+', 0.0)))'; break;
            default: unsupported('ALU opcode '+op);
          }
        }
        const k=(b>>>29)&3;
        const lane=(!three && TRANS_ONLY.has(op)) || next[k]!==undefined?4:k;
        if (next[lane]!==undefined) unsupported('ALU execution lane collision');
        const scale=three?1:[1,2,4,0.5][(b>>>5)&3];
        const isDot=!three && (op===80||op===81);
        // DOT4's output modifier and clamp apply to the summed result, not to each lane's product.
        if (isDot) dotMods[k]=[scale,!!(b>>>31)];
        else {
          if (scale!==1) expr='('+expr+') * '+scale.toFixed(1);
          if (b>>>31) expr='clamp('+expr+', 0.0, 1.0)';
        }
        const id='v'+serial++;
        body.push('let '+id+' = '+expr+';');
        next[lane]=id;
        if (!three && (op===80||op===81)) products[k]=id;
        if (kill) body.push('if ('+(masked?'exec_on && ':'')+condition+') { discard; }');
        if (condition && !kill) {
          const cid='c'+serial++;
          body.push('let '+cid+' = '+condition+';');
          if (b&4) after.push(['exec',cid]);
          if (b&8) after.push(['pred_on',cid]);
        }
        const predicate=predSel?(usesPred=true,(predSel===3?'pred_on':'!pred_on')):null;
        if (three || (b&16)) writes.push([(b>>>21)&127,k,lane,predicate]);
      }
      if (products.some(x=>x!==undefined)) {
        if (![0,1,2,3].every(k=>products[k])) unsupported('incomplete dot product');
        const sum='dotResult'+serial++;
        body.push('let '+sum+' = '+products.join(' + ')+';');
        for (let k=0;k<4;k++) {
          const [scale,clamp]=dotMods[k]||[1,false];
          if (scale===1 && !clamp) { next[k]=sum; continue; }
          let e=scale!==1?'('+sum+' * '+scale.toFixed(1)+')':sum;
          if (clamp) e='clamp('+e+', 0.0, 1.0)';
          const id='v'+serial++;
          body.push('let '+id+' = '+e+';');
          next[k]=id;
        }
      }
      for (const [dst,k,lane,predicate] of writes) store(dst,k,next[lane],predicate);
      for (const [kind,...rest] of after) {
        if (kind==='ar') { usesAr=true; body.push('ar.'+channels[(rest[0]>>>29)&3]+' = clamp('+rest[1]+', -256, 255);'); }
        else if (kind==='exec') { body.push('exec_on = exec_on && '+rest[0]+';'); masked=true; }
        else { usesPred=true; body.push('pred_on = '+rest[0]+';'); }
      }
      previous=next;
    }
  }
  function exportValue(src,b) {
    return 'vec4f('+Array.from({length:4},(_,k)=>component(src,(b>>>(k*3))&7)).join(', ')+')';
  }
  for (let pc=0;pc+8<=data.byteLength;pc+=8) {
    const a=word(pc), b=word(pc+4), type=(b>>>28)&3, op=(b>>>23)&127;
    if (type>=2) {
      const inst=(b>>>26)&15;
      if (b&0x02000000) unsupported('ALT_CONST ALU clause');
      if (inst===9) push();
      else if (inst!==8 && inst!==10 && inst!==11 && inst!==15) unsupported('ALU clause type '+inst);
      alu((a&0x3fffff)*8,((b>>>18)&127)+1);
      if (inst===10) pop(1);
      else if (inst===11) pop(2);
      else if (inst===15) otherwise();
      continue;
    }
    if (vertex && op===19 && a===0) {
      // CALL_FS: inputs supplied by fetch streams
    } else if (op===0) {
      // NOP (may carry END_OF_PROGRAM)
    } else if (op===10) {
      // JUMP: only skips work when no pixel is exec_on; the masked fall-through gives the same result
    } else if (op===11) push();
    else if (op===12) { push(); otherwise(); }
    // ELSE's POP_COUNT (like JUMP's) only applies when the jump is taken because no pixel is left active;
    // the masked fall-through stays inside the same if.
    else if (op===13) otherwise();
    else if (op===14 || op===15) pop(b&7);
    else if (op===16) { pop(b&7); push(); }
    else if (op===17) { pop(b&7); push(); otherwise(); }
    else if (op===1) {
      if (b&0x00000300) unsupported('conditional texture clause');
      const count=(((b>>>10)&7)|((b>>>16)&8))+1;
      for (let i=0;i<count;i++) sample(a*8+i*16);
    } else if (op===39 || op===40) {
      const slot=a&8191, kind=(a>>>13)&3, src=(a>>>15)&127, burst=((b>>>17)&15)+1;
      if ((a>>>22)&1) unsupported('indexed export');
      for (let i=0;i<burst;i++) {
        const value=exportValue(src+i,b);
        if (vertex) {
          if (kind===1 && slot+i===60) { body.push('result.pos = '+value+';'); output=true; }
          else if (kind===2) {
            for (const input of link.slots) if (link.pixelSem[input]===link.outSem[slot+i]) {
              exports.push(input); body.push('result.a'+input+' = '+value+';');
            }
          } else if (kind!==1) unsupported('vertex export '+(slot+i));
        } else {
          if (kind!==0) unsupported('pixel export type '+kind);
          if (slot+i<8) { const id='o'+serial++; body.push('let '+id+' = '+value+';'); colors.set(slot+i,id); output=true; }
          else if (slot+i!==61) unsupported('pixel export '+(slot+i));
        }
      }
    } else unsupported('control flow '+op);
    if (b&0x00200000) {
      if (!output && !vertex) colors.set(0,'vec4f(0.0)');
      const bindings=[], lines=[];
      function bind(name,type,kind,slot,uniform=false) {
        lines.push('@group(0) @binding('+bindings.length+') var'+(uniform?'<uniform>':'')+' '+name+': '+type+';');
        bindings.push({kind,slot});
      }
      for (const n of textures) bind('tex'+n,'texture_2d<f32>','texture',n);
      for (const n of samplers) bind('samp'+n,'sampler','sampler',n);
      if (uniforms && !vertex) bind('constants','array<vec4f, 256>','pixel-registers',0,true);
      const inputSlots=[...inputs].sort((x,y)=>x-y);
      const prologue=['var exec_on = true;'];
      if (usesPred) prologue.push('var pred_on = false;');
      if (usesAr) prologue.push('var ar = vec4<i32>(0);');
      if (vertex) {
        if (!output) unsupported('missing position export');
        // Inputs the vertex shader does not export read as zero, as on the GPU.
        const unlinked=link.slots.filter(n=>!exports.includes(n));
        exports.push(...unlinked);
        body.unshift(...unlinked.map(n=>'result.a'+n+' = vec4f(0.0);'));
        if (uniforms) lines.push('@group(1) @binding(0) var<uniform> constants: array<vec4f,256>;');
        lines.push('struct VertexOut { @builtin(position) pos:vec4f,'+[...new Set(exports)].map(n=>'@location('+n+') a'+n+':vec4f,').join('')+'};');
        lines.push('@vertex fn vs('+inputSlots.map(n=>'@location('+n+') in'+n+':vec4f').join(',')+') -> VertexOut {var result:VertexOut;');
        for (const n of regs) lines.push('var r'+n+':vec4f'+(inputs.has(n)?' = in'+n:'')+';');
        return {code:[LIT,...lines,...prologue,...body,'return result;','}'].join('\n'),inputSlots,uniforms};
      }
      // SPI_PS_IN_CONTROL_0/1 can route the fragment position and the front-face flag into GPRs instead of
      // varyings (UbiArt's lit sprites read the screen position this way to sample the light buffers).
      const [control0=0,control1=0]=options.psIn||[];
      const special=new Map();
      if (control0&0x100) special.set((control0>>>10)&31,'fragPos');
      let face=null;
      if (control1&0x100) face={reg:(control1>>>12)&31,chan:(control1>>>9)&3,all:!!(control1&0x800)};
      const varyings=inputSlots.filter(n=>!special.has(n));
      const params=varyings.map(n=>'@location('+n+') in'+n+': vec4f');
      if (special.size) params.push('@builtin(position) fragPos: vec4f');
      if (face) params.push('@builtin(front_facing) frontFacing: bool');
      lines.push('@fragment fn fs('+params.join(', ')+') -> @location(0) vec4f {');
      for (const n of regs) {
        const init=special.has(n)?special.get(n):inputs.has(n)&&varyings.includes(n)?'in'+n:'';
        lines.push('var r'+n+': vec4f'+(init?' = '+init:'')+';');
      }
      if (face) {
        if (!regs.has(face.reg)) lines.push('var r'+face.reg+': vec4f;');
        lines.push('r'+face.reg+'.'+channels[face.chan]+' = '+(face.all?'bitcast<f32>(select(0u, 0xffffffffu, frontFacing))':'select(-1.0, 1.0, frontFacing)')+';');
      }
      const color=colors.get(0)||'vec4f(0.0)', tail=[];
      if (options.alpha) {
        const ref=Number(options.alpha.ref).toPrecision(9);
        const keep=['false',color+'.a < '+ref,color+'.a == '+ref,color+'.a <= '+ref,color+'.a > '+ref,color+'.a != '+ref,color+'.a >= '+ref,'true'][options.alpha.func&7];
        if (keep!=='true') tail.push('if (!('+keep+')) { discard; }');
      }
      tail.push('return '+color+';');
      return {code:[LIT,...lines,...prologue,...body,...tail,'}'].join('\n'),inputSlots:varyings,bindings};
    }
  }
  unsupported('missing END_OF_PROGRAM');
}
