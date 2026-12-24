// Serves the game and keeps every phone in step. No dependencies: run `node server.js`.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const E = require('./engine'), Bot = require('./bot');

const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_FILE || path.join(__dirname, 'data', 'games.json');
let port = Number(process.env.PORT) || 4260;
const PACE = Number(process.env.PACE ?? 1), AWAY_MS = Number(process.env.AWAY_MS) || 45000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const BOTS = ['Momo', 'Lucky', 'Coco', 'Dodo', 'Kiki', 'Bobo', 'Nana'];

// ---- games, saved to disk so a restart loses nothing ----
const games = new Map(), streams = new Map(); // code -> game, code -> Set of {res, id}
try {
  for (const g of JSON.parse(fs.readFileSync(DATA, 'utf8'))) if (Date.now() - (g.touched || 0) < 30 * 864e5) games.set(g.code, E.upgrade(g));
} catch (e) {
  if (e.code !== 'ENOENT') { console.error(`Could not read ${DATA}: ${e.message}\nMove that file aside to start fresh.`); process.exit(1); }
}
let saving = null;
function writeNow() {
  clearTimeout(saving); saving = null;
  fs.mkdirSync(path.dirname(DATA), { recursive: true });
  fs.writeFileSync(DATA + '.tmp', JSON.stringify([...games.values()]));
  fs.renameSync(DATA + '.tmp', DATA);
}
const save = () => { saving ??= setTimeout(writeNow, 300); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (saving) writeNow(); process.exit(0); });

const lanAddress = () => {
  const all = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.map((x) => ({ n, ...x }))).filter((a) => a.family === 'IPv4' && !a.internal);
  const good = all.find((a) => /^(en|eth|wl|Wi-?Fi)/i.test(a.n) && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address));
  return (good || all[0])?.address || 'localhost';
};
const newCode = () => { let c; do c = Array.from({ length: 4 }, () => 'ACDEFHJKMNPRTUVWXY'[crypto.randomInt(18)]).join(''); while (games.has(c)); return c; };
const newKey = () => crypto.randomBytes(16).toString('hex'), newId = () => crypto.randomBytes(5).toString('hex');
const sameKey = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const online = (g) => [...new Set([...(streams.get(g.code) || [])].map((s) => s.id).filter(Boolean))];

function broadcast(g) {
  const set = streams.get(g.code);
  if (!set?.size) return;
  const msg = `data: ${JSON.stringify({ ...E.view(g), online: online(g) })}\n\n`;
  for (const s of set) s.res.write(msg);
}
const changed = (g) => { g.touched = Date.now(); save(); broadcast(g); schedule(g); };

// ---- robots, auction clocks and people who drop out ----
const timers = new Map(); // code -> { bot, clock, away, awayFor, seen }
function animation(g, since) { // how long phones need to show what just happened
  return g.log.filter((e) => e.n > since).reduce((ms, e) => ms + (e.k === 'roll' || e.k === 'slowroll' ? 900 : e.k === 'event' ? 2600 : e.k === 'move' ? Math.min(12, Math.abs(e.steps)) * 170 + 250 : e.k === 'card' ? 2000 : 0), 0);
}
function schedule(g) {
  let t = timers.get(g.code);
  if (!t) timers.set(g.code, t = { seen: g.seq });
  const watched = streams.get(g.code)?.size > 0;
  if (!t.bot && watched && Bot.waiting(g)) { // robots rest while nobody is looking
    const wait = (animation(g, t.seen) + (g.auction ? 900 + crypto.randomInt(1200) : 1000)) * PACE;
    t.seen = g.seq;
    t.bot = setTimeout(() => { t.bot = null; if (Bot.act(g)) changed(g); }, wait);
  }
  clearTimeout(t.clock); t.clock = null;
  if (g.auction) t.clock = setTimeout(() => {
    if (!g.auction || g.auction.ends > Date.now()) return schedule(g);
    E.closeAuction(g); changed(g);
  }, Math.max(20, g.auction.ends - Date.now() + 20));
  const who = E.actor(g), p = who && E.P(g, who), away = watched && p && !Bot.robot(p) && !online(g).includes(who) ? who : null;
  if (away !== t.awayFor) {
    clearTimeout(t.away); t.awayFor = away;
    if (away) t.away = setTimeout(() => {
      t.awayFor = null;
      if (E.actor(g) !== away || online(g).includes(away)) return schedule(g);
      E.P(g, away).auto = true; E.emit(g, 'auto', { p: away }); changed(g);
    }, AWAY_MS);
  }
}

// ---- what people may do ----
function handle(b) {
  if (b.type === 'create') {
    E.need(games.size < 500, 'e.server');
    const g = E.createGame(newCode()), id = newId(), key = newKey();
    E.addPlayer(g, id, b.name, b.avatar).key = key;
    games.set(g.code, g); changed(g);
    return { ok: true, code: g.code, id, key };
  }
  const g = games.get(String(b.t || '').toUpperCase());
  E.need(g, 'e.nogame');
  if (b.type === 'join') {
    const id = newId(), key = newKey();
    E.addPlayer(g, id, b.name, b.avatar).key = key;
    changed(g);
    return { ok: true, code: g.code, id, key };
  }
  if (b.type === 'claim') { // same person, new phone
    const p = E.P(g, b.pid);
    E.need(p && !p.bot, 'e.nogame');
    E.need(!online(g).includes(p.id), 'e.connected');
    p.key = newKey(); p.auto = false;
    changed(g);
    return { ok: true, code: g.code, id: p.id, key: p.key };
  }

  const me = E.P(g, b.id);
  E.need(me && !me.bot && sameKey(me.key, b.key), 'e.noseat');
  const host = g.hostId === me.id, hostOnly = () => E.need(host, 'e.host');
  const fresh = () => E.need(b.step === g.step, 'e.stale'); // stops a double tap from counting twice
  const pos = Number(b.pos);
  switch (b.type) {
    case 'settings': hostOnly(); E.setSettings(g, Object(b.settings)); break;
    case 'bot': { hostOnly(); const name = BOTS.find((n) => !g.players.some((p) => p.name === n)); E.addPlayer(g, newId(), name, crypto.randomInt(10), true); break; }
    case 'kick': E.need(host || b.pid === me.id, 'e.host'); E.removePlayer(g, b.pid); break;
    case 'start': hostOnly(); E.start(g); break;
    case 'again': hostOnly(); E.rematch(g); break;
    case 'roll': fresh(); E.roll(g, me.id); break;
    case 'jail': fresh(); E.leaveJail(g, me.id, b.how); break;
    case 'buy': fresh(); E.buy(g, me.id); break;
    case 'decline': fresh(); E.decline(g, me.id); break;
    case 'end': fresh(); E.endTurn(g, me.id); break;
    case 'item': fresh(); E.useItem(g, me.id, String(b.item), b.target); break;
    case 'fly': fresh(); E.fly(g, me.id, pos); break;
    case 'finish': hostOnly(); E.endNow(g); break;
    case 'bid': E.bid(g, me.id, b.amount); break;
    case 'pass': E.pass(g, me.id); break;
    case 'build': E.build(g, me.id, pos); break;
    case 'sell': E.sell(g, me.id, pos); break;
    case 'mortgage': E.mortgage(g, me.id, pos); break;
    case 'unmortgage': E.unmortgage(g, me.id, pos); break;
    case 'offer': E.propose(g, me.id, b.to, b.give, b.get); break;
    case 'answer': E.answer(g, me.id, b.trade, b.yes === true); break;
    case 'bankrupt': E.bankrupt(g, me.id); break;
    case 'resign': E.need(host || b.pid === me.id, 'e.host'); E.need(E.P(g, b.pid), 'e.nogame'); E.resign(g, b.pid);
      if (g.phase === 'play' && !E.alive(g).some((p) => !p.bot)) E.finish(g); // no point in robots playing on alone
      if (g.hostId === b.pid) g.hostId = (E.alive(g).find((p) => !p.bot && online(g).includes(p.id)) || E.alive(g).find((p) => !p.bot))?.id ?? g.hostId;
      break;
    case 'auto': { const p = E.P(g, b.pid); E.need(p && !p.bot && g.phase === 'play', 'e.now'); E.need(host || p === me, 'e.host'); p.auto = !!b.on; E.emit(g, p.auto ? 'auto' : 'back', { p: p.id }); break; }
    case 'host': E.need(host ? E.P(g, b.pid) && !E.P(g, b.pid).bot : b.pid === me.id && !online(g).includes(g.hostId), 'e.host'); g.hostId = b.pid; E.emit(g, 'host', { p: b.pid }); break;
    case 'say': E.emit(g, 'say', { p: me.id, i: (Number(b.i) | 0) & 7 }); break;
    default: E.need(false, 'e.bad');
  }
  changed(g);
  return { ok: true };
}

// ---- http ----
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

function stream(res, q) {
  const g = games.get((q.get('t') || '').toUpperCase());
  if (!g) return json(res, 404, { error: 'e.nogame' });
  const p = E.P(g, q.get('id')), me = { res, id: p && sameKey(p.key, q.get('key')) ? p.id : null };
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write('retry: 1000\n\n');
  if (!streams.has(g.code)) streams.set(g.code, new Set());
  streams.get(g.code).add(me);
  if (me.id && p.auto) { p.auto = false; E.emit(g, 'back', { p: p.id }); }
  broadcast(g); schedule(g);
  const beat = setInterval(() => res.write('event: beat\ndata: 1\n\n'), 10000);
  res.on('close', () => { clearInterval(beat); streams.get(g.code)?.delete(me); broadcast(g); schedule(g); });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/stream') return stream(res, url.searchParams);
  if (url.pathname === '/api/info') return json(res, 200, { lan: `http://${lanAddress()}:${port}` });
  if (url.pathname === '/api/act' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 10000) req.destroy(); });
    req.on('end', () => {
      try { json(res, 200, handle(Object(JSON.parse(body)))); }
      catch (e) {
        if (e instanceof E.Refusal) return json(res, 400, { error: e.message, v: e.v });
        if (e instanceof SyntaxError) return json(res, 400, { error: 'e.bad' });
        console.error(e); json(res, 500, { error: 'e.server' });
      }
    });
    return;
  }
  let name;
  try { name = path.normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '') || 'index.html'; } catch { return json(res, 400, { error: 'e.bad' }); }
  const file = path.join(PUBLIC, name);
  if (!file.startsWith(PUBLIC + path.sep)) return json(res, 404, { error: 'Not found' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(data);
  });
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 4270) { port++; server.listen(port); } else { console.error(e.message); process.exit(1); }
});
server.on('listening', () => {
  console.log(`\n  World Tycoon is open / 环球大富翁已启动\n\n  On this computer / 本机:  http://localhost:${port}\n  On phones, same Wi-Fi / 同一 Wi-Fi 的手机:  http://${lanAddress()}:${port}\n\n  Leave this window open while you play. / 游戏期间请保持此窗口打开。\n`);
  if (process.argv.includes('--open')) require('child_process').spawn('open', [`http://localhost:${port}`]);
});
server.listen(port);
