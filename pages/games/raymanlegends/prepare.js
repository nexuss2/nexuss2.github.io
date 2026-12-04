import {loadImage} from './js/native-image.js';
import {decodeTga} from './js/media.js';

// This worker only prepares files. The guest still reads and decodes every access unit.
self.onmessage = async ({data:files}) => {
  try {
    const rpx = files.find(([path]) => path === 'game:/code/cafe_ITF_AppFramework_f.rpx');
    if (!rpx) throw Error('Choose the EU demo folder directly above code and content.');
    const preload = files.filter(([name]) => [
      'game:/content/video/ubilogo_lums_framework_720p.mp4','game:/content/secure_fat.gf',
      'game:/content/bundle_boot_wiiu.ipk'].includes(name.toLowerCase()));
    const splash = files.find(([path])=>path.toLowerCase()==='game:/meta/boottvtex.tga');
    const total = [rpx,...preload,...(splash?[splash]:[])].reduce((sum,entry)=>sum+entry[1].size,0);
    let loaded=0, reported=-1;
    function advance(bytes) {
      loaded+=bytes;
      const percent=Math.floor(100*loaded/total);
      if (percent!==reported) {
        reported=percent;
        self.postMessage({progress:{loaded,total}});
      }
    }
    advance(0);
    async function blob(source) {
      if (source instanceof Blob) { advance(source.size); return source; }
      const response = await fetch(source.url);
      if (!response.ok) throw Error('Could not read '+source.url);
      const reader=response.body.getReader(), chunks=[];
      let size=0;
      for (;;) {
        const {done,value}=await reader.read();
        if (done) break;
        chunks.push(value);
        size+=value.byteLength;
        advance(value.byteLength);
      }
      if (size!==source.size) throw Error('Game file size mismatch: '+source.url);
      return new Blob(chunks);
    }
    const image = blob(rpx[1]).then(loadImage);
    if (splash) {
      const art=decodeTga(new Uint8Array(await (await blob(splash[1])).arrayBuffer()));
      self.postMessage({splash:art},[art.rgba.buffer]);
    }
    await Promise.all(preload.map(async entry => {
      const bytes = await (await blob(entry[1])).arrayBuffer();
      const shared = new SharedArrayBuffer(bytes.byteLength);
      new Uint8Array(shared).set(new Uint8Array(bytes));
      entry[1] = {size:bytes.byteLength,shared};
    }));
    files.push(['build:/image.bin',await image]);
    self.postMessage({files});
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
