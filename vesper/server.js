// 暮湾服务器：只在本机发网页，游戏全部在浏览器里运行，没有网络延迟。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), PUBLIC = path.join(ROOT, 'public'), THREE_DIR = path.join(ROOT, 'node_modules', 'three', 'build');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.webp': 'image/webp' };
export const server = http.createServer((req, res) => {
  const end = (code, body = '') => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); res.end(body); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return end(400); }
  if (p === '/') p = '/index.html';
  const base = p.startsWith('/three/') ? THREE_DIR : PUBLIC, file = path.join(base, p.startsWith('/three/') ? p.slice(6) : p);
  if (!file.startsWith(base + path.sep) || !TYPES[path.extname(file)]) return end(404, '没有这个页面');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return end(404, '没有这个页面');
    const tag = `"${st.size}-${Math.floor(st.mtimeMs)}"`; if (req.headers['if-none-match'] === tag) { res.writeHead(304); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'content-length': st.size, etag: tag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    if (req.method === 'HEAD') return res.end(); fs.createReadStream(file).pipe(res);
  });
});
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let port = Number(process.env.PORT) || 4800, tries = 0;
  server.on('error', (e) => { if (e.code === 'EADDRINUSE' && !process.env.PORT && tries++ < 20) server.listen(++port, '127.0.0.1'); else { console.error(e.message); process.exit(1); } });
  server.on('listening', () => { const url = `http://localhost:${port}`; console.log(`暮湾已启动：${url}`); if (process.argv.includes('--open')) execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {}); });
  server.listen(port, '127.0.0.1');
}
