// Replays the game's GX2 command lists (recorded in the guest worker by pre.js) on WebGPU.
// Guest colour/depth buffers become GPU textures keyed by their image address, so later passes that sample
// them (or GX2CopySurface them) read what the game rendered, as the console's GPU would.
import {translatePixel,translateVertex} from './latte-pixel.js';
import {gpuDevice} from './gpu.js';
import {deswizzle,decodeToRGBA} from './gtx.js';

// Content hash for per-frame vertex/index data (cheap next to expanding it again).
function hashBytes(data) {
  let u8=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  if(u8.byteOffset&3) u8=u8.slice();
  const n=u8.byteLength>>>2, words=new Uint32Array(u8.buffer,u8.byteOffset,n);
  let h=0x811c9dc5^u8.byteLength;
  for(let i=0;i<n;i++) h=Math.imul(h^words[i],16777619);
  for(let i=n*4;i<u8.byteLength;i++) h=Math.imul(h^u8[i],16777619);
  return (h>>>0).toString(36);
}

// R600 surface format (low 6 bits of a GX2SurfaceFormat) -> [bits per element, WebGPU texture format]
const SURFACE={1:[8,'r8unorm'],6:[16,'r16float'],7:[16,'rg8unorm'],8:[16,'565'],10:[16,'5551'],11:[16,'4444'],
  13:[32,'r32uint'],14:[32,'r32float'],16:[32,'rg16float'],22:[32,'rg11b10ufloat'],25:[32,'rgb10a2unorm'],26:[32,'rgba8unorm'],
  30:[64,'rg32float'],32:[64,'rgba16float'],35:[128,'rgba32float'],
  49:[64,'bc1-rgba-unorm'],50:[128,'bc2-rgba-unorm'],51:[128,'bc3-rgba-unorm'],52:[64,'bc4-r-unorm'],53:[128,'bc5-rg-unorm']};
const COMPARE=['never','less','equal','less-equal','greater','not-equal','greater-equal','always'];
const FACTOR=['zero','one','src','one-minus-src','src-alpha','one-minus-src-alpha','dst-alpha','one-minus-dst-alpha','dst',
  'one-minus-dst','src-alpha-saturated','src-alpha','one-minus-src-alpha','constant','one-minus-constant','src','one-minus-src',
  'src-alpha','one-minus-src-alpha','constant','one-minus-constant'];
const OPERATION=['add','subtract','min','max','reverse-subtract'];
const ADDRESS=['repeat','mirror-repeat','clamp-to-edge','mirror-repeat','clamp-to-edge','clamp-to-edge','clamp-to-edge','clamp-to-edge'];
const BLENDABLE=new Set(['r8unorm','rg8unorm','rgba8unorm','rgba8unorm-srgb','rgb10a2unorm','r16float','rg16float','rgba16float','rg11b10ufloat']);
// GX2AttribFormat low 6 bits -> [bits per component, components, kind]; kind f = float, p = packed
const ATTRIB={0:[8,1],2:[16,1],3:[16,1,'f'],4:[8,2],5:[32,1],6:[32,1,'f'],7:[16,2],8:[16,2,'f'],10:[8,4],11:[0,4,'p'],
  12:[32,2],13:[32,2,'f'],14:[16,4],15:[16,4,'f'],16:[32,3],17:[32,3,'f'],18:[32,4],19:[32,4,'f']};

function half(h) {
  const e=(h>>>10)&31, m=h&1023, s=h&0x8000?-1:1;
  return e===0?s*m*5.960464477539063e-8:e===31?(m?NaN:s*Infinity):s*Math.pow(2,e-15)*(1+m/1024);
}
// Vertex order for a GX2 primitive, expanded to a list topology. Rects get a synthetic 4th corner (-1 marker).
function primitiveOrder(prim,count) {
  const o=[];
  switch(prim) {
    case 1: case 2: case 4: for(let i=0;i<count;i++) o.push(i); return [o,prim===1?'point-list':prim===2?'line-list':'triangle-list'];
    case 3: for(let i=0;i+1<count;i++) o.push(i,i+1); return [o,'line-list'];
    case 5: for(let i=1;i+1<count;i++) o.push(0,i,i+1); return [o,'triangle-list'];
    case 6: for(let i=0;i+2<count;i++) i&1?o.push(i+1,i,i+2):o.push(i,i+1,i+2); return [o,'triangle-list'];
    case 0x11: for(let i=0;i+2<count;i+=3) o.push(i,i+1,i+2,i+2,i+1,-1-i); return [o,'triangle-list'];
    case 0x13: for(let i=0;i+3<count;i+=4) o.push(i,i+1,i+2,i,i+2,i+3); return [o,'triangle-list'];
    case 0x14: for(let i=0;i+3<count;i+=2) o.push(i,i+1,i+2,i+1,i+3,i+2); return [o,'triangle-list'];
  }
  throw Error('Unsupported primitive 0x'+prim.toString(16));
}

export class Gx2Renderer {
  constructor(canvas) {
    this.canvas=canvas; this.warnings=new Set(); this.ready=null; this.frames=0; this.stats={};
    this.shaders=new Map(); this.buffers=new Map(); this.pendingTextures=new Map(); this.textures=new Map();
    this.targets=new Map(); this.pipelines=new Map(); this.samplers=new Map(); this.blits=new Map(); this.translated=new Map(); this.trash=[]; this.latest=new Map();
    this.pipelineLayouts=new WeakMap();
  }
  warn(error) {
    const text=error?.message||String(error);
    if(!this.warnings.has(text)) { this.warnings.add(text); console.warn('[gx2] '+text); }
  }
  async initialize() {
    const {device,bc,features}=await gpuDevice();
    this.device=device; this.bc=bc; this.features=features||new Set();
    device.addEventListener?.('uncapturederror',e=>this.warn('WebGPU: '+e.error.message));
    this.context=this.canvas.getContext('webgpu');
    this.format=navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({device,format:this.format,alphaMode:'opaque'});
    const blank=device.createTexture({size:[1,1],format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    device.queue.writeTexture({texture:blank},new Uint8Array([0,0,0,0]),{bytesPerRow:4},[1,1]);
    this.blank=blank.createView();
    const presentationPipeline = await device.createRenderPipelineAsync(this.blitDescriptor(this.format));
    this.blits.set(this.format, presentationPipeline);
  }
  // Absorb the frame's new guest data even when its draws are skipped, since it is only sent once.
  absorb(f) {
    for(const [k,b] of Object.entries(f.shaders)) this.shaders.set(k,b);
    for(const [k,b] of Object.entries(f.buffers)) this.buffers.set(k,{data:b,used:f.index});
    for(const [k,b] of Object.entries(f.textures)) { this.pendingTextures.set(k,{data:b,used:f.index}); this.textures.get(k)?.texture.destroy(); this.textures.delete(k); }
    // The recorder keeps data alive while any frame references it, drawn or skipped; match that here,
    // or data used only in skipped frames is evicted while the recorder still counts it as sent.
    for(const c of f.cmds) {
      if(c.textures) for(const r of c.textures) if(r && r.key) {
        const e=this.textures.get(r.key)||this.pendingTextures.get(r.key); if(e) e.used=f.index;
      }
      if(c.raw) for(const src of Object.values(c.raw)) if(src && src.key) { const e=this.buffers.get(src.key); if(e) e.used=f.index; }
    }
    this.lastIndex=f.index;
  }
  evict(index) {
    if(index%60) return;
    for(const map of [this.buffers,this.pendingTextures]) for(const [k,v] of map) if(index-v.used>150) map.delete(k);
    for(const [k,v] of this.textures) if(index-v.used>150) { v.texture.destroy(); this.textures.delete(k); }
  }
  rtFormat(fmt) {
    const low=fmt&63;
    if(low===26) return fmt&0x400?'rgba8unorm-srgb':'rgba8unorm';
    if(low===22) return this.features.has('rg11b10ufloat-renderable')?'rg11b10ufloat':'rgba16float';
    return {1:'r8unorm',7:'rg8unorm',25:'rgb10a2unorm',6:'r16float',16:'rg16float',14:'r32float',32:'rgba16float',35:'rgba32float'}[low]||'rgba8unorm';
  }
  target(desc,depth) {
    const width=Math.max(1,desc.width>>desc.mip), height=Math.max(1,desc.height>>desc.mip);
    const format=depth?'depth24plus-stencil8':this.rtFormat(desc.format);
    // The game reuses one block of memory as render targets of different sizes, so each size is its own texture.
    const key=desc.key+'#'+width+'x'+height;
    let t=this.targets.get(key);
    if(t && t.format!==format) { this.trash.push(t.texture); t=null; }
    if(!t) {
      const srgb=format.endsWith('-srgb');
      const texture=this.device.createTexture({size:[width,height],format,viewFormats:srgb?[format.replace('-srgb','')]:[],
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
      t={texture,view:texture.createView(),raw:srgb?texture.createView({format:format.replace('-srgb','')}):null,width,height,format,depth,fresh:true};
      this.targets.set(key,t);
    }
    this.latest.set(desc.key,t);
    return t;
  }
  find(key,width,height) {
    return this.targets.get(key+'#'+width+'x'+height)||this.latest.get(key);
  }
  sampler(code) {
    let s=this.samplers.get(code);
    if(!s) {
      const filter=v=>(v&1)?'linear':'nearest';
      s=this.device.createSampler({addressModeU:ADDRESS[code&7],addressModeV:ADDRESS[(code>>3)&7],addressModeW:ADDRESS[(code>>6)&7],
        magFilter:filter((code>>9)&7),minFilter:filter((code>>12)&7)});
      this.samplers.set(code,s);
    }
    return s;
  }
  // A sampled guest texture: a render target the game drew earlier, or guest image data uploaded once.
  textureView(r,index) {
    if(!r) return {view:this.blank,format:'rgba8unorm'};
    if(r.rt) {
      const t=this.find(r.rt,r.width,r.height);
      return t && !t.depth?{view:t.view,format:t.format}:{view:this.blank,format:'rgba8unorm'};
    }
    let t=this.textures.get(r.key);
    if(!t) {
      const pending=this.pendingTextures.get(r.key);
      if(!pending) throw Error('Texture data missing '+r.key);
      t=this.upload(r,pending.data); this.pendingTextures.delete(r.key); this.textures.set(r.key,t);
    }
    t.used=index; return t;
  }
  upload(r,data) {
    const low=r.format&63, info=SURFACE[low];
    if(!info) throw Error('Unsupported texture format 0x'+r.format.toString(16));
    const [bpp,native]=info, compressed=low>=49;
    const surf={width:r.width,height:r.height,tileMode:r.tileMode,pitch:r.pitch,swizzle:r.swizzle,bpp,compressed,compSel:0x00010203,
      formatName:['BC1','BC2','BC3','BC4','BC5'][low-49]};
    const lin=deswizzle(surf,data);
    let format=native, bytes=lin.data, bytesPerRow=lin.blocksW*lin.bytesPerElement, width=r.width, height=r.height;
    if(compressed) {
      if(this.bc) { width=lin.blocksW*4; height=lin.blocksH*4; }
      else if(low<=51) { bytes=decodeToRGBA(surf,lin); format='rgba8unorm'; bytesPerRow=width*4; }
      else throw Error('BC4/BC5 need texture-compression-bc');
    } else if(native==='565'||native==='5551'||native==='4444') {
      const out=new Uint8Array(width*height*4), src=new DataView(lin.data.buffer);
      for(let i=0;i<width*height;i++) {
        const v=src.getUint16(i*2,true); let c;
        if(native==='565') c=[(v>>11)*255/31,((v>>5)&63)*255/63,(v&31)*255/31,255];
        else if(native==='5551') c=[(v&31)*255/31,((v>>5)&31)*255/31,((v>>10)&31)*255/31,(v>>15)*255];
        else c=[(v&15)*17,((v>>4)&15)*17,((v>>8)&15)*17,(v>>12)*17];
        out.set(c,i*4);
      }
      bytes=out; format='rgba8unorm'; bytesPerRow=width*4;
    }
    if(r.format&0x400 && (format==='rgba8unorm'||/^bc[123]-/.test(format))) format+='-srgb';
    const texture=this.device.createTexture({size:[width,height],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    this.device.queue.writeTexture({texture},bytes,{bytesPerRow,rowsPerImage:compressed?lin.blocksH:height},[width,height]);
    return {texture,view:texture.createView(),format,used:0};
  }
  // Expanding vertices on the CPU is the most expensive part of a frame, and most draws repeat the same
  // buffers every frame: keep the expanded GPU buffer, keyed by content, until it goes unused for 120 frames.
  cachedVertices(d,slots,frame,fetchKeys,vertexHashes) {
    const cache=this.vertexCache??=new Map();
    let fetchKey=fetchKeys.get(d.fetch);
    if(fetchKey===undefined) { fetchKey=JSON.stringify(d.fetch); fetchKeys.set(d.fetch,fetchKey); }
    let key=slots.join(',')+'|'+d.inputSem.join(',')+'|'+fetchKey+'|'+d.prim+','+d.count+','+d.first+','+d.instances+','+d.indexType;
    for(const [slot,src] of Object.entries(d.raw)) {
      let hash=src.key || src.contentHash;
      if(!hash) {
        hash=vertexHashes.get(src.data);
        if(hash===undefined) { hash=hashBytes(src.data); vertexHashes.set(src.data,hash); }
      }
      key+='|'+slot+':'+src.stride+':'+(src.firstVertex||0)+':'+hash;
    }
    if(d.indices) key+='|i'+hashBytes(d.indices);
    let e=cache.get(key);
    if(!e) {
      const v=this.vertexData(d,slots);
      e={...v,gpu:null};
      if(v.data.byteLength) {
        e.gpu=this.device.createBuffer({size:v.data.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
        this.device.queue.writeBuffer(e.gpu,0,v.data);
      }
      cache.set(key,e);
    }
    e.used=frame;
    if(frame!==this.vertexSweep && frame%60===0) {
      this.vertexSweep=frame;
      for(const [k,x] of cache) if(frame-x.used>120) { if(x.gpu) this.trash.push(x.gpu); cache.delete(k); }
    }
    return e;
  }
  // Expand the fetch streams into one float4 (or raw int4) per input register per vertex.
  vertexData(d,slots) {
    const streams=slots.map(slot=>{
      const semantic=d.inputSem[slot-1];
      const row=d.fetch.find(r=>r[0]===semantic);
      if(!row) throw Error('Missing fetch semantic '+semantic);
      const [,buffer,offset,format,type,divisor,mask,endian]=row, src=d.raw[buffer];
      const data=src.data||this.buffers.get(src.key)?.data;
      if(!data) throw Error('Vertex data missing');
      if(src.key) this.buffers.get(src.key).used=this.lastIndex;
      const layout=ATTRIB[format&63];
      if(!layout) throw Error('Unsupported vertex format 0x'+format.toString(16));
      return {view:new DataView(data.buffer,data.byteOffset,data.byteLength),stride:src.stride,firstVertex:src.firstVertex||0,offset,format,layout,
        instanced:type===1,divisor:Math.max(1,divisor),mask,little:endian===0,swap32:endian===2};
    });
    const [order,topology]=primitiveOrder(d.prim,d.count), instances=Math.max(1,d.instances|0);
    const out=new Float32Array(order.length*instances*slots.length*4), ints=new Int32Array(out.buffer);
    const idx=d.indices&&new DataView(d.indices.buffer,d.indices.byteOffset,d.indices.byteLength);
    const short=d.indexType===0||d.indexType===4, littleIndex=d.indexType===0||d.indexType===1;
    const vertexOf=p=>(idx?(short?idx.getUint16(p*2,littleIndex):idx.getUint32(p*4,littleIndex)):p)+d.first;
    const values=[0,0,0,1], read=(s,v)=>{
      const {view,stride,firstVertex,offset,format,layout:[bits,n,kind],little}=s, base=(v-firstVertex)*stride+offset;
      const integer=(format&0x100)!==0, signed=(format&0x200)!==0;
      values[0]=0; values[1]=0; values[2]=0; values[3]=1;
      if(base+Math.max(4,bits*n/8)>view.byteLength) return;
      if(kind==='p') {
        const w=view.getUint32(base,little);
        values[0]=(w&1023)/1023; values[1]=((w>>>10)&1023)/1023; values[2]=((w>>>20)&1023)/1023; values[3]=(w>>>30)/3;
        return;
      }
      for(let k=0;k<n;k++) {
        let x;
        if(bits===32) x=kind==='f'?view.getFloat32(base+4*k,little):signed?view.getInt32(base+4*k,little):view.getUint32(base+4*k,little);
        else if(bits===16) { const h=view.getUint16(base+2*k,little); x=kind==='f'?half(h):signed?(h<<16>>16):h; }
        else { const at=base+(s.swap32&&n===4?3-k:k); x=signed?view.getInt8(at):view.getUint8(at); }
        if(kind!=='f' && !integer && bits<32) { const max=signed?(1<<(bits-1))-1:(1<<bits)-1; x=Math.max(-1,x/max); }
        values[k]=x;
      }
    };
    let out4=0;
    for(let instance=0;instance<instances;instance++) for(const p of order) {
      let v, synthetic=false;
      if(p<0) { synthetic=true; v=-1-p; } else v=vertexOf(p);
      for(const s of streams) {
        let vals;
        if(synthetic) {
          // rect: 4th corner = v1 + v2 - v0
          const a=[],b=[],c=[];
          read(s,vertexOf(v)); a.push(...values); read(s,vertexOf(v+1)); b.push(...values); read(s,vertexOf(v+2)); c.push(...values);
          vals=[b[0]+c[0]-a[0],b[1]+c[1]-a[1],b[2]+c[2]-a[2],b[3]+c[3]-a[3]];
        } else { read(s,s.instanced?Math.floor(instance/s.divisor):v); vals=values; }
        const integer=(s.format&0x100)!==0;
        for(let k=0;k<4;k++) {
          const sel=(s.mask>>>(24-8*k))&7, value=sel<4?vals[sel]:sel===5?1:0;
          if(integer) ints[out4++]=value; else out[out4++]=value;
        }
      }
    }
    return {data:out,count:order.length*instances,topology};
  }
  translate(d) {
    const key=d.vs+'/'+d.ps+'/'+d.outSem.join(',')+'/'+d.pixelSem.join(',')+'/'+d.alpha.join(',')+'/'+d.swizzles+'/'+(d.psIn||[]).join(',');
    let t=this.translated.get(key);
    if(!t) {
      const vsBytes=this.shaders.get(d.vs), psBytes=this.shaders.get(d.ps);
      if(!vsBytes||!psBytes) throw Error('Shader program missing');
      try {
        const swizzle={}; d.textures.forEach((r,i)=>{ if(r) swizzle[i]=r.compSel; });
        const ps=translatePixel(psBytes,{alpha:d.alpha[0]?{func:d.alpha[1],ref:d.alpha[2]}:null,swizzle,psIn:d.psIn});
        const vs=translateVertex(vsBytes,{slots:ps.inputSlots,outSem:d.outSem,pixelSem:d.pixelSem});
        t={vs,ps};
      } catch(e) { t={error:e}; }
      this.translated.set(key,t);
    }
    if(t.error) throw t.error;
    return t;
  }
  pipeline(d,t,colorFormat,depthTarget,topology,textureFormats) {
    const device=this.device, {vs,ps}=t;
    const [colorSrc,colorDst,colorOp,separate,alphaSrc,alphaDst,alphaOp]=d.blend;
    const blending=(d.colorCtl[1]&1) && colorFormat && BLENDABLE.has(colorFormat);
    const writeMask=d.colorCtl[3]?d.mask&15:0;
    const depthOn=depthTarget && (d.depthCtl[0]||d.depthCtl[1]);
    const cull=d.poly[1]&&d.poly[2]?'both':d.poly[1]?'front':d.poly[2]?'back':'none';
    const key=[d.vs,d.ps,t.key,colorFormat,blending?d.blend.join(','):'-',writeMask,depthOn?d.depthCtl.join(','):'-',cull,d.poly[0],topology,
      vs.inputSlots.join(','),textureFormats.join(','),d.outSem.join(','),d.pixelSem.join(','),d.alpha.join(','),d.swizzles].join('/');
    const known=this.pipelines.get(key);
    if(known) return known.pipeline;
    if(cull==='both') return null;
    const blend=blending?{color:{srcFactor:FACTOR[colorSrc],dstFactor:FACTOR[colorDst],operation:OPERATION[colorOp]||'add'},
      alpha:separate?{srcFactor:FACTOR[alphaSrc],dstFactor:FACTOR[alphaDst],operation:OPERATION[alphaOp]||'add'}:
        {srcFactor:FACTOR[colorSrc],dstFactor:FACTOR[colorDst],operation:OPERATION[colorOp]||'add'}}:undefined;
    if(blend) for(const part of [blend.color,blend.alpha]) if(part.operation==='min'||part.operation==='max') { part.srcFactor='one'; part.dstFactor='one'; }
    const stride=16*vs.inputSlots.length;
    const desc={layout:'auto',
      vertex:{module:device.createShaderModule({code:vs.code}),entryPoint:'vs',
        buffers:stride?[{arrayStride:stride,attributes:vs.inputSlots.map((n,i)=>({shaderLocation:n,offset:i*16,format:'float32x4'}))}]:[]},
      fragment:{module:device.createShaderModule({code:ps.code}),entryPoint:'fs',targets:colorFormat?[{format:colorFormat,blend,writeMask}]:[]},
      primitive:{topology,cullMode:cull,frontFace:d.poly[0]?'cw':'ccw'}};
    if(depthTarget) desc.depthStencil={format:'depth24plus-stencil8',depthWriteEnabled:!!(depthOn&&d.depthCtl[1]),
      depthCompare:depthOn&&d.depthCtl[0]?COMPARE[d.depthCtl[2]&7]:'always'};
    // Built asynchronously: a shader the browser rejects then only loses its own draws, not the frame.
    const entry={pipeline:null}; this.pipelines.set(key,entry);
    device.createRenderPipelineAsync(desc).then(p=>{ entry.pipeline=p; }).catch(e=>this.warn(e));
    return null;
  }
  blitDescriptor(format) {
    const code=`struct V{@builtin(position) p:vec4f,@location(0) uv:vec2f};
@vertex fn vs(@builtin(vertex_index) i:u32)->V{var o:V;let x=f32((i<<1u)&2u);let y=f32(i&2u);o.p=vec4f(x*2.0-1.0,1.0-y*2.0,0.0,1.0);o.uv=vec2f(x,y);return o;}
@group(0) @binding(0) var t:texture_2d<f32>;@group(0) @binding(1) var s:sampler;
@fragment fn fs(v:V)->@location(0) vec4f{return textureSample(t,s,v.uv);}`;
    const module=this.device.createShaderModule({code});
    return {layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]},primitive:{topology:'triangle-list'}};
  }
  blit(format) {
    if (!this.blits.has(format)) {
      this.blits.set(format, this.device.createRenderPipeline(this.blitDescriptor(format)));
    }
    return this.blits.get(format);
  }
  drawBlit(encoder,source,view,format) {
    const pipeline=this.blit(format);
    const pass=encoder.beginRenderPass({colorAttachments:[{view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,1]}]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:source},{binding:1,resource:this.sampler(0x1292)}]}));
    pass.draw(3); pass.end();
  }
  async present(f,draw) {
    await (this.ready??=this.initialize());
    this.absorb(f);
    if(!draw) { this.evict(f.index); return; }
    const device=this.device, encoder=device.createCommandEncoder(), uniforms=new Map();
    const fetchKeys=new Map(), vertexHashes=new Map();
    const uniformPages=[];
    let page, words, nextOffset;
    const stats={draws:0,failed:0,clears:0,copies:0,passes:0};
    let pass=null, passKey=null, colorT=null, depthT=null, presented=false;
    const end=()=>{ if(pass) { pass.end(); pass=null; passKey=null; } };
    const uniform=id=>{
      let range=uniforms.get(id);
      if(!range) {
        const data=f.uniforms[id]; if(!data) throw Error('Uniforms missing');
        // Pack GX2 register snapshots into aligned slices of the same GPU upload.
        if(!page || nextOffset===page.size) {
          const remaining=Object.keys(f.uniforms).length-uniforms.size;
          page=device.createBuffer({size:4096*Math.min(64,remaining),usage:GPUBufferUsage.UNIFORM,mappedAtCreation:true});
          words=new Uint32Array(page.getMappedRange());
          uniformPages.push(page); nextOffset=0;
        }
        words.set(data,nextOffset/4);
        range={buffer:page,offset:nextOffset,size:4096};
        uniforms.set(id,range); nextOffset+=4096;
      }
      return range;
    };
    for(const [index,c] of f.cmds.entries()) try {
      if(this.skip?.has(index)) continue;  // debugging aid: wlTitle.skip=new Set([n])
      if(c.op==='clear') {
        end(); stats.clears++;
        const color=c.color&&this.target(c.color,false), depth=c.depth&&this.target(c.depth,true);
        if(c.depth&&(c.flags&1)) for(const [k,t] of this.targets) if(k.startsWith(c.depth.key+'@')) t.fresh=true;  // resized copies
        if(!color&&!depth) continue;
        if(color) encoder.beginRenderPass({colorAttachments:[{view:color.view,loadOp:'clear',storeOp:'store',clearValue:c.rgba}]}).end();
        const desc={colorAttachments:[]};
        if(depth) desc.depthStencilAttachment={view:depth.view,depthLoadOp:c.flags&1?'clear':'load',depthStoreOp:'store',depthClearValue:Math.min(1,Math.max(0,c.depthValue)),
          stencilLoadOp:c.flags&2?'clear':'load',stencilStoreOp:'store',stencilClearValue:c.stencil&255};
        if(depth) encoder.beginRenderPass(desc).end();
        if(color) color.fresh=false; if(depth) depth.fresh=false;
      } else if(c.op==='copy') {
        end(); stats.copies++;
        const src=this.find('rt:'+c.src.image+':'+c.src.mip+':'+c.src.slice,Math.max(1,c.src.width>>c.src.mip),Math.max(1,c.src.height>>c.src.mip));
        if(!src||src.depth) continue;
        const dst=this.target({...c.dst,key:'rt:'+c.dst.image+':'+c.dst.mip+':'+c.dst.slice},false);
        if(src.width===dst.width&&src.height===dst.height&&src.format===dst.format)
          encoder.copyTextureToTexture({texture:src.texture},{texture:dst.texture},[dst.width,dst.height]);
        else this.drawBlit(encoder,src.view,dst.view,dst.format);
        dst.fresh=false;
      } else if(c.op==='present') {
        end();
        const src=this.find(c.src.key,Math.max(1,c.src.width>>c.src.mip),Math.max(1,c.src.height>>c.src.mip));
        if(src&&!src.depth) { this.drawBlit(encoder,src.raw||src.view,this.context.getCurrentTexture().createView(),this.format); presented=true; }
      } else if(c.op==='draw') {
        stats.draws++;
        if(!c.color) { stats.failed++; continue; }
        const color=this.target(c.color,false);
        let depth=c.depth?this.target(c.depth,true):null, depthKey=c.depth?.key||'';
        if(depth && (depth.width!==color.width || depth.height!==color.height)) {
          // GX2 allows a depth buffer larger than the colour buffer; WebGPU needs equal sizes.
          depthKey+='@'+color.width+'x'+color.height;
          depth=this.target({...c.depth,key:depthKey,width:color.width,height:color.height,mip:0},true);
        }
        const key=c.color.key+'|'+depthKey;
        if(key!==passKey) {
          end(); stats.passes++;
          const desc={colorAttachments:[{view:color.view,loadOp:color.fresh?'clear':'load',storeOp:'store',clearValue:[0,0,0,0]}]};
          if(depth) desc.depthStencilAttachment={view:depth.view,depthLoadOp:depth.fresh?'clear':'load',depthStoreOp:'store',depthClearValue:1,
            stencilLoadOp:depth.fresh?'clear':'load',stencilStoreOp:'store',stencilClearValue:0};
          color.fresh=false; if(depth) depth.fresh=false;
          pass=encoder.beginRenderPass(desc); passKey=key; colorT=color; depthT=depth;
        }
        c.swizzles=c.textures.map(r=>r?r.compSel:'').join(',');
        const t=this.translate(c);
        t.key??=this.translated.size;
        const textures=t.ps.bindings.filter(b=>b.kind==='texture').map(b=>this.textureView(c.textures[b.slot],f.index));
        const {data,count,topology,gpu}=this.cachedVertices(c,t.vs.inputSlots,f.index,fetchKeys,vertexHashes);
        const pipeline=this.pipeline(c,t,colorT.format,depthT,topology,textures.map(x=>x.format));
        if(!pipeline||!count) continue;
        let ti=0;
        const entries=t.ps.bindings.map(({kind,slot},binding)=>({binding,resource:kind==='texture'?textures[ti++].view:
          kind==='sampler'?this.sampler(c.samplers[slot]??0x1292):uniform(c.pu)}));
        pass.setPipeline(pipeline);
        let layouts=this.pipelineLayouts.get(pipeline);
        if(!layouts) {
          layouts=[pipeline.getBindGroupLayout(0),t.vs.uniforms?pipeline.getBindGroupLayout(1):null];
          this.pipelineLayouts.set(pipeline,layouts);
        }
        pass.setBindGroup(0,device.createBindGroup({layout:layouts[0],entries}));
        if(layouts[1]) pass.setBindGroup(1,device.createBindGroup({layout:layouts[1],entries:[{binding:0,resource:uniform(c.vu)}]}));
        const [vx,vy,vw,vh,near,far]=c.viewport, W=colorT.width, H=colorT.height;
        const x0=Math.max(0,vx), y0=Math.max(0,vy), x1=Math.min(W,vx+vw), y1=Math.min(H,vy+vh);
        if(x1<=x0||y1<=y0) continue;
        pass.setViewport(x0,y0,x1-x0,y1-y0,Math.min(1,Math.max(0,Math.min(near,far))),Math.min(1,Math.max(0,Math.max(near,far))));
        const [sx,sy,sw,sh]=c.scissor, a=Math.min(W,sx), b=Math.min(H,sy);
        pass.setScissorRect(a,b,Math.max(0,Math.min(W-a,sw)),Math.max(0,Math.min(H-b,sh)));
        pass.setBlendConstant(c.blendConst);
        if(data.byteLength) pass.setVertexBuffer(0,gpu);
        pass.draw(count);
      }
    } catch(e) { stats.failed++; this.warn(e); }
    end();
    for(const buffer of uniformPages) buffer.unmap();
    device.queue.submit([encoder.finish()]);
    for(const buffer of uniformPages) buffer.destroy();
    for(const t of this.trash.splice(0)) t.destroy();
    if(presented) {
      if(!this.frames++) console.info('[gx2] first frame: '+JSON.stringify(stats));
    }
    this.stats=stats; this.evict(f.index);
  }
}
