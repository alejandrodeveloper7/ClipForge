// Runs the UI in a normal browser with a real ffmpeg: npm run dev, then http://localhost:5178
// Listens on this computer only. Optional: ?open=/path/to/video.webm opens a file at start.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHost } from './node-host.mjs';

const root = fileURLToPath(new URL('../src', import.meta.url));
const port = +(process.env.PORT || 5178);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webm': 'video/webm', '.mp4': 'video/mp4', '.gif': 'image/gif', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const host = await createHost();
// The same content policy as the app, so that anything it blocks also fails here.
const csp = JSON.parse(await readFile(new URL('../src-tauri/tauri.conf.json', import.meta.url))).app.security.csp;

async function sendFile(req, res, path) {
  const { size } = await stat(path);
  const type = TYPES[extname(path).toLowerCase()] || 'application/octet-stream';
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const a = m ? +m[1] : 0, b = m && m[2] ? +m[2] : size - 1;
  res.writeHead(m ? 206 : 200, {
    'content-type': type, 'content-security-policy': csp, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'content-length': b - a + 1,
    ...(m && { 'content-range': `bytes ${a}-${b}/${size}` }),
  });
  createReadStream(path, { start: a, end: b }).pipe(res);
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.headers.host !== `localhost:${port}`) { res.writeHead(403).end(); return; }
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      if (req.method !== 'POST' || !Object.hasOwn(host, name) || typeof host[name] !== 'function') { res.writeHead(404).end(); return; }
      let body = '';
      for await (const c of req) body += c;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(await host[name](JSON.parse(body))));
    } else if (url.pathname === '/media') await sendFile(req, res, url.searchParams.get('path'));
    else await sendFile(req, res, join(root, normalize(url.pathname === '/' ? '/index.html' : url.pathname)));
  } catch (e) { res.headersSent ? res.destroy() : res.writeHead(500).end(String(e.message || e)); }
}).listen(port, 'localhost', () => console.log(`http://localhost:${port}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await host.close(); process.exit(0); });
