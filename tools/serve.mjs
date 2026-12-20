// Tiny static server that mimics GitHub Pages for this project site:
// the site is mounted at /personal_website/ and 404.html is served for missing paths.
//   node tools/serve.mjs   ->  http://localhost:8080/personal_website/
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, normalize } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "/personal_website/";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8",
  ".json": "application/json", ".pdf": "application/pdf"
};

export function startServer(port = 8080) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let path = decodeURIComponent(url.pathname);
    if (path === "/") { res.writeHead(302, { Location: BASE }); return res.end(); }
    let file = null;
    if (path.startsWith(BASE)) {
      const rel = normalize(path.slice(BASE.length) || "index.html").replace(/^(\.\.[\\/])+/, "");
      if (!/^(tools|\.git|\.github|node_modules)([\\/]|$)/.test(rel)) {
        file = join(ROOT, rel);
        try { if ((await stat(file)).isDirectory()) file = join(file, "index.html"); await stat(file); } catch { file = null; }
      }
    }
    const status = file ? 200 : 404;
    file ??= join(ROOT, "404.html");
    res.writeHead(status, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(await readFile(file));
  });
  return new Promise(r => server.listen(port, () => r(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const port = Number(process.env.PORT) || 8080;
  await startServer(port);
  console.log(`Serving on http://localhost:${port}${BASE}`);
}
