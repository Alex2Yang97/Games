// 红线狂飙的本地服务器：发网页、转发手机输入。比赛本身在电脑浏览器里计算，这里不参与，所以延迟最低。
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const THREE = path.join(ROOT, 'node_modules', 'three');
const CERT = path.join(ROOT, '.cert');
const MAX = 8, CARS = 9;
let port = Number(process.env.PORT) || 4900;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.bin': 'application/octet-stream' };

function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.map((x) => ({ n, ...x }))).filter((a) => a.family === 'IPv4' && !a.internal);
  const good = all.find((a) => /^(en|eth|wl|Wi-?Fi)/i.test(a.n) && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address));
  return (good || all[0])?.address || '127.0.0.1';
}

// 手机浏览器只在 HTTPS 页面上开放倾斜传感器，所以为当前局域网地址生成自签名证书。
function certificate(ip) {
  const key = path.join(CERT, 'key.pem'), crt = path.join(CERT, `cert-${ip}.pem`);
  try {
    const c = new crypto.X509Certificate(fs.readFileSync(crt));
    if (new Date(c.validTo) - Date.now() > 864e5) return { key: fs.readFileSync(key), cert: fs.readFileSync(crt) };
  } catch { /* 没有就新建 */ }
  fs.mkdirSync(CERT, { recursive: true, mode: 0o700 });
  const conf = path.join(CERT, 'openssl.cnf');
  fs.writeFileSync(conf, `[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=Redline (local)\n[ext]\nsubjectAltName=IP:${ip},IP:127.0.0.1,DNS:localhost\nbasicConstraints=critical,CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`);
  if (!fs.existsSync(key)) { execFileSync('openssl', ['genrsa', '-out', key, '2048'], { stdio: 'ignore' }); fs.chmodSync(key, 0o600); }
  execFileSync('openssl', ['req', '-x509', '-new', '-key', key, '-sha256', '-days', '365', '-config', conf, '-out', crt], { stdio: 'ignore' });
  return { key: fs.readFileSync(key), cert: fs.readFileSync(crt) };
}
const lan = lanAddress();
let tls = null;
try { tls = certificate(lan); } catch (e) { console.error('无法生成 HTTPS 证书（需要 openssl），手机将只能用触摸转向：', e.message); }

// ---- 玩家名册 ----
const pads = new Map(); // token -> player
let host = null, nextId = 1, phase = 'lobby', lastPadState = new Map();
const clean = (s, d) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 8) || d;
const active = (p) => p.online || Date.now() - p.seen < (phase === 'lobby' ? 15e3 : 6e5);
const roster = () => [...pads.values()].filter(active);
const pub = (p) => ({ id: p.id, name: p.name, color: p.color, kind: p.kind, online: p.online, car: p.car || 0 });
const toHost = (m) => { if (host?.readyState === 1) host.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const freeColor = () => { const used = new Set(roster().map((p) => p.color)); for (let i = 0; i < MAX; i++) if (!used.has(i)) return i; return -1; };
function announce() {
  const list = roster(), captain = list.find((p) => p.kind === 'pad' && p.online)?.id;
  toHost({ t: 'roster', list: list.map(pub) });
  for (const p of list) p.send?.({ t: 'you', id: p.id, name: p.name, color: p.color, car: p.car || 0, captain: p.id === captain, taken: list.map((q) => q.color), host: !!host });
}

function attachPad(token, send, close) {
  let p = pads.get(token);
  if (!p) p = { token, id: 0, kind: 'pad', name: '', color: -1, online: false, seen: 0 };
  if (p.close && p.send !== send) p.close();
  p.send = send; p.close = close;
  return p;
}
function onPad(p, m) {
  if (Array.isArray(m)) { // [方向, 油门, 刹车, 氮气, 手刹, 回看, 转向辅助]：每秒几十条，走最短路径
    if (p.online && Number.isFinite(m[0])) toHost(`["${p.id}",${Math.max(-1, Math.min(1, m[0])).toFixed(3)},${m[1] ? 1 : 0},${m[2] ? 1 : 0},${m[3] ? 1 : 0},${m[4] ? 1 : 0},${m[5] ? 1 : 0},${m[6] ? 1 : 0}]`);
    return;
  }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'join') {
    const known = pads.get(p.token) === p && active(p);
    if (!known) {
      const c = freeColor();
      if (c < 0) return p.send({ t: 'full' });
      p.color = c; p.id ||= 'p' + crypto.createHash('sha256').update(p.token).digest('hex').slice(0, 8); p.no ||= nextId++; // 编号由手机固定，服务器重启也认得回来
      pads.set(p.token, p);
    }
    p.name = clean(m.name, p.name || '车手' + p.no);
    p.online = true; p.seen = Date.now();
    announce();
    if (lastPadState.has(p.id)) p.send(lastPadState.get(p.id));
  } else if (!p.online) { /* 还没加入 */ }
  else if (m.t === 'color') {
    const c = m.c | 0;
    if (phase === 'lobby' && c >= 0 && c < MAX && !roster().some((q) => q !== p && q.color === c)) { p.color = c; announce(); }
  } else if (m.t === 'car') { if (phase !== 'race' && m.c >= 0 && m.c < CARS) { p.car = m.c | 0; announce(); } }
  else if (m.t === 'cam') toHost({ t: 'cam', id: p.id }); // 切换自己那一格的视角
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
  if (m.t === 'phase') { phase = m.phase; if (phase === 'lobby') lastPadState.clear(); }
  else if (m.t === 'pad') { // 发给某部手机
    if (m.m?.t === 'state') lastPadState.set(m.id, m.m);
    for (const p of pads.values()) if (p.id === m.id) p.send?.(m.m);
  } else if (m.t === 'addKey') {
    const c = freeColor(), n = m.n === 2 ? 2 : 1;
    if (c >= 0 && !pads.has('key' + n)) { pads.set('key' + n, { token: 'key' + n, id: 'k' + n, kind: 'key', name: '键盘' + n, color: c, online: true, seen: 0 }); announce(); }
  } else if (m.t === 'car') { // 键盘玩家在电脑上选车
    for (const p of pads.values()) if (p.id === m.id && m.c >= 0 && m.c < CARS) { p.car = m.c | 0; announce(); }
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
  if (name === '/api/info') return json(res, 200, { join: `${tls ? 'https' : 'http'}://${lan}:${port}/`, secure: !!tls });
  // 某些 iPhone 不允许自签名证书上的 WebSocket，这时手机改用 SSE + POST
  if (name === '/api/stream' && goodToken(url.searchParams.get('k'))) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    res.write('retry: 800\n\n');
    const send = (m) => res.write(`data: ${JSON.stringify(m)}\n\n`);
    const p = attachPad(url.searchParams.get('k'), send, () => res.end());
    pending.set(p.token, p);
    const beat = setInterval(() => res.write(': \n\n'), 5000);
    res.on('close', () => { clearInterval(beat); if (pending.get(p.token) === p && p.send === send) pending.delete(p.token); detachPad(p, send); });
    return;
  }
  if (name === '/api/send' && req.method === 'POST' && sameOrigin(req)) {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 2000) req.destroy(); });
    req.on('end', () => {
      try { const { k, m } = JSON.parse(body); const p = pending.get(k); if (!p) return json(res, 409, {}); onPad(p, m); res.writeHead(204); res.end(); } catch { json(res, 400, {}); }
    });
    return;
  }
  if (name === '/' && !isLocal(req)) name = '/pad.html';
  if (name === '/pad') name = '/pad.html';
  if (name === '/') name = '/host.html';
  if (name === '/pad.html' && tls && !isLocal(req) && !req.socket.encrypted) { res.writeHead(302, { location: `https://${lan}:${port}/`, 'cache-control': 'no-store' }); return res.end(); }
  const vendor = name.startsWith('/three/');
  const base = vendor ? THREE : PUBLIC, file = path.join(base, path.normalize(vendor ? name.slice(6) : name));
  if (!file.startsWith(base + path.sep)) return json(res, 404, { error: 'not found' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'not found' });
    const asset = name.startsWith('/assets/'), etag = asset ? `"${crypto.createHash('sha1').update(data).digest('base64url')}"` : undefined; // 模型更新后浏览器要能立刻拿到新的
    if (asset && req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, 'cache-control': 'no-cache' }); return res.end(); }
    res.writeHead(200, { ...(etag && { etag }), 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': vendor ? 'max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(data);
  });
}
const pending = new Map();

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

// 同一个端口同时接 HTTP（电脑）和 HTTPS（手机）：看第一个字节就能区分
const plain = http.createServer(handler).on('upgrade', upgrade);
const secure = tls && https.createServer(tls, handler).on('upgrade', upgrade);
for (const s of [plain, secure]) if (s) { s.keepAliveTimeout = 60e3; s.on('tlsClientError', () => {}); }
const front = net.createServer((sock) => {
  sock.on('error', () => {});
  sock.setNoDelay(true);
  sock.once('data', (b) => { sock.pause(); sock.unshift(b); (b[0] === 22 && secure ? secure : plain).emit('connection', sock); process.nextTick(() => sock.resume()); });
});
front.on('error', (e) => { if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 4920) front.listen(++port); else { console.error(e.message); process.exit(1); } });
front.on('listening', () => {
  console.log(`\n  红线狂飙已就绪\n\n  电脑打开：http://localhost:${port}\n  手机打开（同一 Wi-Fi）：${tls ? 'https' : 'http'}://${lan}:${port}\n\n  比赛时请保持这个窗口打开，按 Ctrl+C 结束。\n`);
  if (process.argv.includes('--open') && process.platform === 'darwin') execFileSync('open', [`http://localhost:${port}`]);
});
front.listen(port);
