// 本地大乱斗服务器：发网页、转发手机输入。战斗在电脑浏览器里计算，这里不参与，所以延迟最低。
// 手柄只用触摸，不需要传感器，所以用普通 HTTP，手机扫码后不会出现证书警告。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { CHARS } from './public/js/sim/fighters.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const THREE = path.join(ROOT, 'node_modules', 'three');
const MAX = 8;
let port = Number(process.env.PORT) || 4500;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.map((x) => ({ n, ...x }))).filter((a) => a.family === 'IPv4' && !a.internal);
  const good = all.find((a) => /^(en|eth|wl|Wi-?Fi)/i.test(a.n) && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address));
  return (good || all[0])?.address || '127.0.0.1';
}

const lan = lanAddress();

// ---- 玩家名册 ----
const pads = new Map(); // token -> player
let host = null, nextId = 1, phase = 'lobby', lastPadState = new Map();
const clean = (s, d) => { // 最多 8 个汉字或 16 个字母
  let out = '', w = 0; for (const c of String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim()) { w += c.codePointAt(0) > 0x2e7f ? 2 : 1; if (w > 16) break; out += c; }
  return out.trim() || d;
};
const active = (p) => p.online || Date.now() - p.seen < (phase === 'lobby' ? 15e3 : 6e5);
const roster = () => [...pads.values()].filter(active);
const pub = (p) => ({ id: p.id, name: p.name, color: p.color, char: p.char, kind: p.kind, online: p.online, ready: p.ready });
const toHost = (m) => { if (host?.readyState === 1) host.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const freeColor = () => { const used = new Set(roster().map((p) => p.color)); for (let i = 0; i < MAX; i++) if (!used.has(i)) return i; return -1; };
const isChar = (c) => CHARS.some((q) => q.id === c), pickChar = () => { const used = new Set(roster().map((p) => p.char)), left = CHARS.filter((c) => !used.has(c.id)); return left[Math.floor(Math.random() * left.length)]?.id || CHARS[0].id; };
function announce() {
  const list = roster(), captain = list.find((p) => p.kind === 'pad' && p.online)?.id;
  toHost({ t: 'roster', list: list.map(pub) });
  for (const p of list) p.send?.({ t: 'you', id: p.id, name: p.name, color: p.color, char: p.char, ready: p.ready, captain: p.id === captain, host: !!host });
}

function attachPad(token, send, close) {
  let p = pads.get(token);
  if (!p) p = { token, id: 0, kind: 'pad', name: '', color: -1, char: null, ready: false, online: false, seen: 0 };
  if (p.close && p.send !== send) p.close();
  p.send = send; p.close = close;
  return p;
}
const unit = (v) => Math.max(-1, Math.min(1, v)).toFixed(2);
function onPad(p, m) {
  if (Array.isArray(m)) { // [横, 纵, 按键位]：每秒几十条，走最短路径
    if (p.online && Number.isFinite(m[0]) && Number.isFinite(m[1])) toHost(`["${p.id}",${unit(m[0])},${unit(m[1])},${m[2] & 63}]`);
    return;
  }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'join') {
    const known = pads.get(p.token) === p && active(p);
    if (!known) {
      const c = freeColor();
      if (c < 0) return p.send({ t: 'full' });
      p.color = c; p.id ||= 'p' + crypto.createHash('sha256').update(p.token).digest('hex').slice(0, 8); p.no ||= nextId++; // 编号由手机固定，服务器重启也认得回来
      pads.set(p.token, p); p.ready = false; p.char ||= pickChar();
    }
    p.name = clean(m.name, p.name || (m.lang === 'en' ? 'Fighter ' : '斗士') + p.no);
    p.online = true; p.seen = Date.now();
    announce();
    if (lastPadState.has(p.id)) p.send(lastPadState.get(p.id));
  } else if (!p.online) { /* 还没加入 */ }
  else if (m.t === 'char') { if (phase === 'lobby' && isChar(m.c)) { p.char = m.c; announce(); } }
  else if (m.t === 'ready') { if (phase === 'lobby') { p.ready = !!m.v; announce(); } }
  else if (m.t === 'go') { if (roster().find((q) => q.kind === 'pad' && q.online) === p) toHost({ t: 'go' }); }
  else if (m.t === 'end') { if (roster().find((q) => q.kind === 'pad' && q.online) === p) toHost({ t: 'end' }); } // 只有房主能结束整场
  else if (m.t === 'leave') { pads.delete(p.token); p.online = false; lastPadState.delete(p.id); toHost({ t: 'left', id: p.id }); announce(); }
}
function detachPad(p, send) {
  if (p.send !== send) return; // 已被同一手机的新连接顶替
  p.send = p.close = null;
  if (p.online) { p.online = false; p.seen = Date.now(); announce(); }
}
setInterval(() => {
  let gone = false;
  for (const [k, p] of pads) if (!active(p)) { pads.delete(k); toHost({ t: 'left', id: p.id }); gone = true; }
  if (gone) announce();
}, 3000).unref();

function onHost(m) {
  if (m.t === 'phase') { phase = m.phase; if (phase === 'lobby') lastPadState.clear(); else for (const p of pads.values()) if (p.kind === 'pad') p.ready = false; announce(); }
  else if (m.t === 'pad') { // 发给某部手机
    if (m.m?.t === 'state') lastPadState.set(m.id, m.m);
    for (const p of pads.values()) if (p.id === m.id) p.send?.(m.m);
  } else if (m.t === 'addKey') {
    const c = freeColor();
    if (c >= 0 && !pads.has('key')) { pads.set('key', { token: 'key', id: 'k1', kind: 'key', name: clean(m.name, '键盘'), color: c, char: pickChar(), online: true, ready: true, seen: 0 }); announce(); }
  } else if (m.t === 'char') { for (const p of pads.values()) if (p.id === m.id && isChar(m.c)) { p.char = m.c; announce(); }
  } else if (m.t === 'kick') {
    for (const [k, p] of pads) if (p.id === m.id) { pads.delete(k); p.online = false; lastPadState.delete(p.id); p.send?.({ t: 'kicked' }); }
    announce();
  }
}

// ---- HTTP ----
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const isLocal = (req) => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');
// 阻止其他网站的页面借用户的浏览器连进来
const sameOrigin = (req) => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };
const goodToken = (t) => typeof t === 'string' && /^[\w-]{16,64}$/.test(t);

function handler(req, res) {
  let url, name;
  try { url = new URL(req.url, 'http://x'); name = decodeURIComponent(url.pathname); } catch { return json(res, 400, { error: 'bad request' }); }
  if (name === '/api/info') return json(res, 200, { join: `http://${lan}:${port}/` });
  if (name === '/' && !isLocal(req)) name = '/pad.html';
  if (name === '/pad') name = '/pad.html';
  if (name === '/') name = '/host.html';
  const vendor = name.startsWith('/three/');
  const base = vendor ? THREE : PUBLIC, file = path.join(base, path.normalize(vendor ? name.slice(6) : name));
  if (!file.startsWith(base + path.sep)) return json(res, 404, { error: 'not found' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': vendor ? 'max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(data);
  });
}

const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 65536 });
function upgrade(req, socket, head) {
  let url; try { url = new URL(req.url, 'http://x'); } catch { return socket.destroy(); }
  const role = url.searchParams.get('role'), k = url.searchParams.get('k');
  if (url.pathname !== '/ws' || !sameOrigin(req) || (role === 'host' ? !isLocal(req) : !goodToken(k))) return socket.destroy();
  socket.setNoDelay(true);
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.missed = 0; ws.on('pong', () => { ws.missed = 0; }); ws.on('error', () => {});
    const parse = (fn) => (d) => { let m; try { m = JSON.parse(d); } catch { return; } fn(m); };
    if (role === 'host') {
      if (host) { host.send('{"t":"replaced"}'); host.close(); }
      host = ws; phase = 'lobby'; lastPadState.clear();
      ws.on('message', parse((m) => { if (host === ws && m) onHost(m); }));
      ws.on('close', () => { if (host === ws) { host = null; announce(); } });
      announce();
    } else {
      const send = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
      const p = attachPad(k, send, () => ws.close());
      ws.on('message', parse((m) => { if (p.send === send) onPad(p, m); }));
      ws.on('close', () => detachPad(p, send));
      send({ t: 'hi' });
    }
  });
}
setInterval(() => { for (const ws of wss.clients) { if (++ws.missed > 3) { ws.terminate(); continue; } ws.ping(); } }, 3000).unref();

const front = http.createServer(handler).on('upgrade', upgrade); front.keepAliveTimeout = 60e3;
front.on('error', (e) => { if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 4520) front.listen(++port); else { console.error(e.message); process.exit(1); } });
front.on('listening', () => {
  console.log(`\n  大乱斗已就绪 · Party Brawl is ready\n\n  电脑 Computer: http://localhost:${port}\n  手机 Phones (同一 Wi-Fi / same Wi-Fi): http://${lan}:${port}\n\n  游戏时请保持这个窗口打开，按 Ctrl+C 结束。\n  Keep this window open while you play. Press Ctrl+C to stop.\n`);
  if (process.argv.includes('--open') && process.platform === 'darwin') execFileSync('open', [`http://localhost:${port}`]);
});
front.listen(port);
