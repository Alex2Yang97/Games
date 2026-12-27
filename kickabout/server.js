// 踢野球服务器：发网页、转发手机输入。游戏在电脑浏览器里计算，这里不参与，所以延迟最低。
// 手柄只用触摸，不需要传感器，所以用普通 HTTP，手机扫码后不会出现证书警告。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), PUBLIC = path.join(ROOT, 'public'), THREE = path.join(ROOT, 'node_modules', 'three');
const MAX = 8;
let port = Number(process.env.PORT) || 5050;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.map((x) => ({ n, ...x }))).filter((a) => a.family === 'IPv4' && !a.internal);
  const good = all.find((a) => /^(en|eth|wl|Wi-?Fi)/i.test(a.n) && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address));
  return (good || all[0])?.address || '127.0.0.1';
}
const lan = lanAddress();

// ---- 玩家名册 ----
const players = new Map(); // token -> player
const lastState = new Map(); // 每部手机最近的状态，重连后补发
let host = null, nextNo = 1, phase = 'lobby', room = { mode: 'team' };

const clean = (s, fallback) => { // 最多 8 个汉字或 16 个字母
  let out = '', w = 0;
  for (const c of String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim()) { w += c.codePointAt(0) > 0x2e7f ? 2 : 1; if (w > 16) break; out += c; }
  return out.trim() || fallback;
};
const active = (p) => p.online || Date.now() - p.seen < (phase === 'lobby' ? 15e3 : 6e5);
const roster = () => [...players.values()].filter(active);
const captain = () => roster().find((p) => p.kind === 'pad' && p.online);
const toHost = (m) => { if (host?.readyState === 1) host.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const freeColor = () => { const used = new Set(roster().map((p) => p.color)); for (let i = 0; i < MAX; i++) if (!used.has(i)) return i; return -1; };
const freeTeam = () => { const l = roster(), red = l.filter((p) => p.team === 0).length; return red > l.length - red ? 1 : 0; };

function announce() {
  const list = roster(), boss = captain()?.id;
  toHost({ t: 'roster', list: list.map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team, kind: p.kind, online: p.online, captain: p.id === boss })) });
  for (const p of list) p.send?.({ t: 'you', id: p.id, name: p.name, color: p.color, team: p.team, captain: p.id === boss, host: !!host, ...room });
}
function drop(k, p) { players.delete(k); p.online = false; lastState.delete(p.id); toHost({ t: 'left', id: p.id }); }

function attachPad(token, send, close) {
  const p = players.get(token) || { token, id: 0, kind: 'pad', name: '', color: -1, team: 0, online: false, seen: 0 };
  if (p.close && p.send !== send) p.close();
  p.send = send; p.close = close;
  return p;
}
function onPad(p, m) {
  if (Array.isArray(m)) { // [横, 纵, 按键位, 射门滑动横, 射门滑动纵]，方向都是 -100–100：最频繁，走最短路径
    const ok = (n) => Number.isInteger(n) && n >= -100 && n <= 100;
    if (p.online && ok(m[0]) && ok(m[1]) && ok(m[3]) && ok(m[4])) toHost(`["${p.id}",${m[0]},${m[1]},${m[2] & 7},${m[3]},${m[4]}]`);
    return;
  }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'join') {
    if (!(players.get(p.token) === p && active(p))) {
      const c = freeColor(); if (c < 0) return p.send({ t: 'full' });
      p.color = c; p.team = freeTeam(); p.no ||= nextNo++;
      p.id ||= 'p' + crypto.createHash('sha256').update(p.token).digest('hex').slice(0, 8); // 编号由手机固定，服务器重启也认得回来
      players.set(p.token, p);
    }
    p.name = clean(m.name, p.name || (m.lang === 'en' ? 'Player ' : '球员') + p.no);
    p.online = true; p.seen = Date.now(); announce();
    if (lastState.has(p.id)) p.send(lastState.get(p.id));
  } else if (!p.online) { /* 还没加入 */ }
  else if (m.t === 'color') { // 换颜色只能挑没人用的
    if (phase === 'lobby' && Number.isInteger(m.c) && m.c >= 0 && m.c < MAX && !roster().some((q) => q !== p && q.color === m.c)) { p.color = m.c; announce(); }
  } else if (m.t === 'team') { if (phase === 'lobby') { p.team = m.v ? 1 : 0; announce(); } }
  else if (m.t === 'leave') { drop(p.token, p); announce(); }
  else if (m.t === 'skip') toHost({ t: 'skip', id: p.id }); // 跳过回放
  else if (captain() === p) { // 以下只有房主可以
    if (m.t === 'go' || m.t === 'end') toHost({ t: m.t });
    else if (m.t === 'set' && ['mode', 'field'].includes(m.k)) toHost({ t: 'set', k: m.k, v: String(m.v).slice(0, 16) });
  }
}
function detachPad(p, send) {
  if (p.send !== send) return; // 已被同一手机的新连接顶替
  p.send = p.close = null;
  if (p.online) { p.online = false; p.seen = Date.now(); announce(); }
}
setInterval(() => {
  let gone = false;
  for (const [k, p] of players) if (!active(p)) { drop(k, p); gone = true; }
  if (gone) announce();
}, 3000).unref();

function onHost(m) {
  if (m.t === 'room') { // 电脑端的阶段和模式
    phase = m.phase; room = { mode: String(m.mode) };
    if (phase === 'lobby') lastState.clear(); announce();
  } else if (m.t === 'pad') { // 发给某部手机
    if (m.m?.t === 'state') lastState.set(m.id, m.m);
    for (const p of players.values()) if (p.id === m.id) p.send?.(m.m);
  } else if (m.t === 'key') { // 键盘玩家，n 为 1 或 2
    const k = 'key' + (m.n === 2 ? 2 : 1), c = freeColor();
    if (c >= 0 && !players.has(k)) { players.set(k, { token: k, id: k, kind: 'key', name: clean(m.name, k), color: c, team: freeTeam(), online: true, seen: 0 }); announce(); }
  } else if (m.t === 'team') { for (const p of players.values()) if (p.id === m.id) { p.team ^= 1; announce(); }
  } else if (m.t === 'kick') {
    for (const [k, p] of players) if (p.id === m.id) { drop(k, p); p.send?.({ t: 'kicked' }); }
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
  let name; try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return json(res, 400, { error: 'bad request' }); }
  if (name === '/api/info') return json(res, 200, { join: `http://${lan}:${port}/` });
  if (name === '/pad' || (name === '/' && !isLocal(req))) name = '/pad.html';
  if (name === '/') name = '/host.html';
  const vendor = name.startsWith('/three/'), base = vendor ? THREE : PUBLIC, file = path.join(base, path.normalize(vendor ? name.slice(6) : name));
  if (!file.startsWith(base + path.sep)) return json(res, 404, { error: 'not found' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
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
      host = ws; phase = 'lobby'; lastState.clear();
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
front.on('error', (e) => { if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 5070) front.listen(++port); else { console.error(e.message); process.exit(1); } });
front.on('listening', () => {
  console.log(`\n  踢野球已就绪 · Kickabout is ready\n\n  电脑 Computer: http://localhost:${port}\n  手机 Phones (同一 Wi-Fi / same Wi-Fi): http://${lan}:${port}\n\n  游戏时请保持这个窗口打开，按 Ctrl+C 结束。\n  Keep this window open while you play. Press Ctrl+C to stop.\n`);
  if (process.argv.includes('--open') && process.platform === 'darwin') execFileSync('open', [`http://localhost:${port}`]);
});
front.listen(port);
