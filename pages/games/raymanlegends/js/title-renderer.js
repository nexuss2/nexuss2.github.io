import {translatePixel,translateVertex} from './latte-pixel.js';
import {gpuDevice} from './gpu.js';
import {deswizzle,decodeToRGBA} from './gtx.js';

// Expand the game's fetch descriptors into the registers read by its vertex program.
function vertexData(draw,slots) {
  const streams=slots.map(slot=>{
    const semantic=draw.inputSem[slot-1];
    const row=draw.streams.find(r=>r[0]===semantic);
    if (!row) throw Error('Missing fetch semantic '+semantic);
    const [location,buffer,offset,format,type,divisor,mask,endian]=row;
    const {data,stride}=draw.raw[buffer];
    const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
    return {view,stride,offset,format,mask,endian};
  });
  const result=new Float32Array(draw.count*slots.length*4);
  const ints=new Int32Array(result.buffer);
  const idx=draw.indices && new DataView(draw.indices.buffer,draw.indices.byteOffset);
  let out=0;
  for(let i=0;i<draw.count;i++) {
    let v=i;
    if(idx) v=[0,4].includes(draw.indexType)?idx.getUint16(i*2,draw.indexType===0):idx.getUint32(i*4,draw.indexType===1);
    v+=draw.first;
    for(const {view,stride,offset,format,mask,endian} of streams) {
      const addr=v*stride+offset, kind=format&63;
      const values=[0,0,0,1];
      const n=({6:1,13:2,17:3,19:4})[kind];
      if(n) for(let k=0;k<n;k++) values[k]=view.getFloat32(addr+4*k,endian===0);
      else if(kind===10) for(let k=0;k<4;k++) values[k]=view.getUint8(addr+k)/((format&0x100)?1:255);
      else throw Error('Unsupported vertex format '+format);
      for(let k=0;k<4;k++) {
        const selector=(mask>>>(24-8*k))&7;
        const value=selector<4?values[selector]:selector===5?1:0;
        if(format&0x100) ints[out++]=value; else result[out++]=value;
      }
    }
  }
  return result;
}

export class TitleRenderer {
  constructor(canvas) {
    this.canvas=canvas;
    this.textures=new Map(); this.pending=new Map(); this.pipelines=new Map(); this.warnings=new Set();
    this.ready=null;
  }
  warn(error) {
    if(!this.warnings.has(error.message)) { this.warnings.add(error.message); console.warn('[title] '+error.message); }
  }
  async initialize() {
    const {device}=await gpuDevice();
    this.device=device;
    this.surface=new OffscreenCanvas(this.canvas.width,this.canvas.height);
    this.context=this.surface.getContext('webgpu');
    this.format=navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({device,format:this.format,alphaMode:'opaque'});
    this.sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
  }
  upload(d) {
    if (this.textures.has(d.key)) return;
    const src=d.texture?d:this.pending.get(d.key);
    if (!src) return;
    this.pending.delete(d.key);
    const f=src.surf.format&63;
    // compSel: GX2 component map, one selector byte per output channel R,G,B,A (0-3 = channel, 4 = 0, 5 = 1).
    const surf={...src.surf,compSel:src.surf.compSel??0x00010203,bpp:f===49?64:128,compressed:true,formatName:['BC1','BC2','BC3'][f-49]};
    const rgba=decodeToRGBA(surf,deswizzle(surf,src.texture));
    const texture=this.device.createTexture({size:[surf.width,surf.height],format:'rgba8unorm',usage:6});
    this.device.queue.writeTexture({texture},rgba,{bytesPerRow:surf.width*4},[surf.width,surf.height]);
    this.textures.set(d.key,texture.createView());
  }
  pipeline(d) {
    const key=[d.primitive,d.vs.join(','),d.ps.join(','),d.outSem.join(','),d.pixelSem.join(',')].join('/');
    if(this.pipelines.has(key)) return this.pipelines.get(key);
    const ps=translatePixel(d.ps), vs=translateVertex(d.vs,{slots:ps.inputSlots,outSem:d.outSem,pixelSem:d.pixelSem});
    if(ps.bindings.some(b=>b.kind==='texture' && b.slot!==0)) throw Error('Multiple pixel textures');
    const topology=({4:'triangle-list',6:'triangle-strip'})[d.primitive];
    if(!topology) throw Error('Unsupported primitive '+d.primitive);
    const slots=vs.inputSlots, stride=16*slots.length, device=this.device;
    const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}};
    const pipeline=device.createRenderPipeline({layout:'auto',vertex:{module:device.createShaderModule({code:vs.code}),entryPoint:'vs',buffers:[{arrayStride:stride,attributes:slots.map((n,i)=>({shaderLocation:n,offset:i*16,format:'float32x4'}))}]},fragment:{module:device.createShaderModule({code:ps.code}),entryPoint:'fs',targets:[{format:this.format,blend}]},primitive:{topology}});
    const compiled={pipeline,vs,ps}; this.pipelines.set(key,compiled); return compiled;
  }
  // The runtime sends each texture's bytes only once, so keep them from frames we do not draw.
  // Only the raw bytes are kept here: decoding waits until a draw needs the texture, so it
  // never competes with movie playback on the main thread.
  absorb(batch) {
    for(const d of batch) if(d.texture && !this.textures.has(d.key)) this.pending.set(d.key,d);
  }
  async present(batch,target) {
    await (this.ready??=this.initialize());
    const device=this.device, buffers=[];
    const buffer=(data,usage)=>{
      const b=device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
      buffers.push(b); device.queue.writeBuffer(b,0,data); return b;
    };
    const cmd=device.createCommandEncoder(),pass=cmd.beginRenderPass({colorAttachments:[{view:this.context.getCurrentTexture().createView(),clearValue:[0,0,0,1],loadOp:'clear',storeOp:'store'}]});
    let draws=0;
    for(const d of batch) try {
      this.upload(d);
      if(d.target!==target) continue;
      const {pipeline,vs,ps}=this.pipeline(d), data=vertexData(d,vs.inputSlots);
      const entries=ps.bindings.map(({kind},binding)=>({binding,resource:kind==='texture'?this.textures.get(d.key):kind==='sampler'?this.sampler:{buffer:buffer(d.pu,GPUBufferUsage.UNIFORM)}}));
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries}));
      if(vs.uniforms) pass.setBindGroup(1,device.createBindGroup({layout:pipeline.getBindGroupLayout(1),entries:[{binding:0,resource:{buffer:buffer(d.vu,GPUBufferUsage.UNIFORM)}}]}));
      pass.setVertexBuffer(0,buffer(data,GPUBufferUsage.VERTEX));pass.draw(d.count);draws++;
    } catch(e) { this.warn(e); }
    pass.end();device.queue.submit([cmd.finish()]);
    for(const b of buffers) b.destroy();
    if(draws) {
      this.canvas.getContext('2d').drawImage(this.surface,0,0);
      if(!this.presented) console.info('[title] submitted '+draws+' textured draws');
      this.presented=true;
    }
  }
}
