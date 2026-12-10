// Serves the browser build on this computer only.
//
//   node recomp/web/serve.mjs --disc <extracted disc folder> [--port 8650]
//
// The page comes from recomp/web, the program from recomp/build-web, and the disc from
// the folder you extracted it to, which never leaves your machine. The disc is read in
// pieces as the game asks (HTTP ranges), and files.txt lists its files for the console.
// Every answer carries the two headers that make the page cross-origin isolated, which
// the game's threads need.
import { createReadStream, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const build = here;

function option(name, fallback) {
  const at = process.argv.indexOf(name);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

const disc = option("--disc");
const port = Number(option("--port", "8650"));
if (!disc || !statSync(disc, { throwIfNoEntry: false })?.isDirectory() ||
    !statSync(join(disc, "sys", "main.dol"), { throwIfNoEntry: false })) {
  console.error("usage: node recomp/web/serve.mjs --disc <extracted disc folder, holding sys/ and files/> [--port 8650]");
  process.exit(1);
}

function listFiles(folder) {
  const found = [];
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) found.push(relative(folder, path).split(sep).join("/"));
    }
  };
  walk(folder);
  return found.join("\n") + "\n";
}
const packaged = resolve(disc) === resolve(here, "disc") &&
  statSync(join(here, "rayman-parts.json"), {throwIfNoEntry: false})?.isFile();
const fileList = packaged ? readFileSync(join(disc, "files.txt"), "utf8") : listFiles(disc);

const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm", ".mp4": "video/mp4", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};

// A path under `root`, or null when the request reaches outside it.
function inside(root, path) {
  const full = normalize(join(root, decodeURIComponent(path)));
  return full === root || full.startsWith(root + sep) ? full : null;
}

function where(pathname) {
  if (pathname === "/") return join(here, "index.html");
  if (pathname.startsWith("/disc/")) return inside(resolve(disc), pathname.slice("/disc/".length));
  const name = pathname.slice(1);
  if (name === "coi-serviceworker.js" || (packaged && (name === "rayman-parts.json" ||
      /^rayman-parts\/[a-f0-9]{64}\.\d+\.bin$/.test(name)))) return join(here, name);
  if (["wii-recomp.js", "wii-recomp.wasm"].includes(name)) return join(build, name);
  if (name === "loading.mp4") {
    const built = join(build, name);
    return statSync(built, { throwIfNoEntry: false }) ? built : join(here, name);
  }
  if (name === "index.html") return join(here, name);
  if (name === "default-sysconf.bin") return join(here, name);
  if (name === "game.js") return join(here, name);
  return null;
}

createServer((request, response) => {
  response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader("Cache-Control", "no-cache");
  // Emscripten's fetch backend asks for /disc//sys/boot.bin, with the slash doubled.
  const pathname = new URL(request.url, "http://localhost").pathname.replace(/\/{2,}/g, "/");
  if (pathname === "/disc/files.txt") {
    response.writeHead(200, { "Content-Type": types[".txt"], "Content-Length": Buffer.byteLength(fileList) });
    response.end(request.method === "HEAD" ? undefined : fileList);
    return;
  }
  const path = where(pathname);
  const info = path && statSync(path, { throwIfNoEntry: false });
  if (!info?.isFile()) {
    response.writeHead(404).end();
    return;
  }
  const type = types[extname(path)] ?? "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  let start = 0, end = info.size - 1, status = 200;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
    end = range[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
    if (start > end || start >= info.size) {
      response.writeHead(416, { "Content-Range": `bytes */${info.size}` }).end();
      return;
    }
    status = 206;
    response.setHeader("Content-Range", `bytes ${start}-${end}/${info.size}`);
  }
  response.writeHead(status, { "Content-Type": type, "Content-Length": end - start + 1, "Accept-Ranges": "bytes" });
  if (request.method === "HEAD") response.end();
  else createReadStream(path, { start, end }).pipe(response);
}).listen(port, "127.0.0.1", () => {
  console.log(`Rayman Origins: http://localhost:${port}/  (disc: ${resolve(disc)}, ${fileList.split("\n").length - 1} files)`);
});
