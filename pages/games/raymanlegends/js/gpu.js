// WebGPU path: upload the game's BCn blocks directly (no CPU decode) and draw them.
// This is how a real port's texture cache would work: GX2 surface -> deswizzle -> GPU compressed texture.

let devicePromise = null;
export function gpuDevice() {
  devicePromise ??= (async () => {
    if (!navigator.gpu) throw new Error('WebGPU not available');
    const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!ad) throw new Error('no WebGPU adapter');
    const wanted = ['texture-compression-bc', 'float32-filterable', 'rg11b10ufloat-renderable'];
    const feats = wanted.filter(f => ad.features.has(f));
    return { device: await ad.requestDevice({ requiredFeatures: feats }), bc: feats.includes('texture-compression-bc'), features: new Set(feats) };
  })();
  return devicePromise;
}

const SHADER = `
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VOut {
  var p = array<vec2f, 6>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1), vec2f(-1,1), vec2f(1,-1), vec2f(1,1));
  var o: VOut; o.pos = vec4f(p[i], 0, 1); o.uv = vec2f(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o;
}
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fs(v: VOut) -> @location(0) vec4f {
  let c = textureSample(t, s, v.uv);
  let checker = select(0.75, 0.55, (u32(v.pos.x / 8.0) + u32(v.pos.y / 8.0)) % 2u == 0u);
  return vec4f(mix(vec3f(checker), c.rgb, c.a), 1.0);
}`;

export async function drawCompressed(canvas, surf, lin) {
  const { device, bc } = await gpuDevice();
  const fmtMap = { BC1: 'bc1-rgba-unorm', BC2: 'bc2-rgba-unorm', BC3: 'bc3-rgba-unorm', RGBA8: 'rgba8unorm' };
  const base = surf.formatName.replace('_SRGB', '');
  let format = fmtMap[base];
  if (!format) throw new Error('no WebGPU format for ' + surf.formatName);
  if (format.startsWith('bc') && !bc) throw new Error('GPU lacks texture-compression-bc (common on mobile); CPU decode path still works');
  if (surf.formatName.endsWith('_SRGB')) format += '-srgb';
  const t0 = performance.now();
  // WebGPU needs block-aligned dims and 256-byte row pitch for buffer copies; writeTexture has no pitch rule.
  const w = format.startsWith('bc') ? lin.blocksW * 4 : surf.width, h = format.startsWith('bc') ? lin.blocksH * 4 : surf.height;
  const tex = device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: tex }, lin.data, { bytesPerRow: lin.blocksW * lin.bytesPerElement, rowsPerImage: lin.blocksH }, [w, h]);
  const ctx = canvas.getContext('webgpu');
  const cf = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format: cf, alphaMode: 'opaque' });
  const mod = device.createShaderModule({ code: SHADER });
  const pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: cf }] }, primitive: { topology: 'triangle-list' } });
  const bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
    { binding: 0, resource: tex.createView() }, { binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }] });
  const enc = device.createCommandEncoder();
  const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
  pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.draw(6); pass.end();
  device.queue.submit([enc.finish()]);
  await device.queue.onSubmittedWorkDone();
  tex.destroy();
  return { format, ms: performance.now() - t0, gpuBytes: lin.data.length };
}
