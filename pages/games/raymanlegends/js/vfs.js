// Virtual filesystem over the user's own extracted title folder.
// Two backends, same interface:  vfs.list() -> [{path,size}],  vfs.read(path, offset, length) -> Uint8Array
//  - HttpVfs: files exposed read-only by serve.py --game (HTTP Range, lazy)
//  - LocalVfs: a folder chosen with the directory picker / <input webkitdirectory> (File.slice, lazy)
// Nothing is copied or uploaded; reads happen on demand.

export class HttpVfs {
  static async open() {
    const r = await fetch('/game/__index.json');
    if (!r.ok) return null;
    const j = await r.json();
    if (!j.files.length) return null;
    return new HttpVfs(j.name, j.files);
  }
  constructor(name, files) {
    this.name = name;
    this.files = files;
    this.map = new Map(files.map(f => [f.path.toLowerCase(), f]));
    this.kind = 'local server';
  }
  list() { return this.files; }
  has(p) { return this.map.has(p.toLowerCase()); }
  size(p) { return this.map.get(p.toLowerCase())?.size ?? -1; }
  url(p) { return '/game/' + p.split('/').map(encodeURIComponent).join('/'); }
  async read(p, offset = 0, length) {
    const f = this.map.get(p.toLowerCase());
    if (!f) throw new Error('not found: ' + p);
    if (length === undefined) length = f.size - offset;
    if (length <= 0) return new Uint8Array(0);
    const r = await fetch(this.url(f.path), { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (!r.ok) throw new Error(`read ${p}: HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  async blobUrl(p) { return this.url(this.map.get(p.toLowerCase()).path); }
}

export class LocalVfs {
  // entries: [{path, file: File}] with paths relative to the title root (code/..., content/..., meta/...)
  constructor(name, entries) {
    this.name = name;
    this.entries = entries;
    this.files = entries.map(e => ({ path: e.path, size: e.file.size }));
    this.map = new Map(entries.map(e => [e.path.toLowerCase(), e]));
    this.kind = 'folder picker';
  }
  static fromFileList(fileList) {
    const all = [...fileList].map(f => ({ path: f.webkitRelativePath || f.name, file: f }));
    return LocalVfs.fromEntries(all);
  }
  static fromEntries(all) {
    // Find the title root: the directory that contains code/
    const rpx = all.find(e => /(^|\/)code\/[^/]+\.rpx$/i.test(e.path));
    if (!rpx) throw new Error('No code/*.rpx found. Pick the extracted title folder (the one containing code, content, meta).');
    const prefix = rpx.path.slice(0, rpx.path.toLowerCase().lastIndexOf('code/'));
    const name = prefix.replace(/\/$/, '').split('/').pop() || 'title';
    const entries = all.filter(e => e.path.startsWith(prefix)).map(e => ({ path: e.path.slice(prefix.length), file: e.file }));
    return new LocalVfs(name, entries);
  }
  static async fromDirectoryHandle(handle) {
    const out = [];
    async function walk(h, base) {
      for await (const [name, child] of h.entries()) {
        const p = base ? base + '/' + name : name;
        if (child.kind === 'directory') await walk(child, p);
        else out.push({ path: handle.name + '/' + p, file: await child.getFile() });
      }
    }
    await walk(handle, '');
    return LocalVfs.fromEntries(out);
  }
  list() { return this.files; }
  has(p) { return this.map.has(p.toLowerCase()); }
  size(p) { return this.map.get(p.toLowerCase())?.file.size ?? -1; }
  async read(p, offset = 0, length) {
    const e = this.map.get(p.toLowerCase());
    if (!e) throw new Error('not found: ' + p);
    if (length === undefined) length = e.file.size - offset;
    return new Uint8Array(await e.file.slice(offset, offset + length).arrayBuffer());
  }
  async blobUrl(p) { return URL.createObjectURL(this.map.get(p.toLowerCase()).file); }
}

// zlib (RFC1950) inflate using the browser's native DecompressionStream
export async function inflateZlib(u8) {
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([u8]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
