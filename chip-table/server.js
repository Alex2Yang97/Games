// Serves the app and keeps every phone in step. No dependencies: run `node server.js`.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const E = require('./engine');

const PUBLIC = path.join(__dirname, 'public');
const DATA = process.env.DATA_FILE || path.join(__dirname, 'data', 'tables.json');
let port = Number(process.env.PORT) || 4242;
const RUNOUT_MS = Number(process.env.RUNOUT_MS) || 2000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// ---- tables, saved to disk so a restart loses nothing ----
const tables = new Map(), streams = new Map(); // code -> table, code -> Set of {res, id}
try {
  for (const t of JSON.parse(fs.readFileSync(DATA, 'utf8'))) {
    if (Date.now() - (t.touched || 0) < 90 * 864e5) tables.set(t.code, { ...t, undo: [] });
  }
} catch (e) {
  if (e.code !== 'ENOENT') { console.error(`Could not read ${DATA}: ${e.message}\nMove that file aside to start fresh.`); process.exit(1); }
}
let saving = null;
function writeNow() {
  clearTimeout(saving); saving = null;
  fs.mkdirSync(path.dirname(DATA), { recursive: true });
  fs.writeFileSync(DATA + '.tmp', JSON.stringify([...tables.values()].map((t) => ({ ...t, undo: undefined }))));
  fs.renameSync(DATA + '.tmp', DATA);
}
const save = () => { saving ??= setTimeout(writeNow, 300); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (saving) writeNow(); process.exit(0); });

const lanAddress = () => {
  const all = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.map((x) => ({ n, ...x }))).filter((a) => a.family === 'IPv4' && !a.internal);
  const good = all.find((a) => /^(en|eth|wl|Wi-?Fi)/i.test(a.n) && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address));
  return (good || all[0])?.address || 'localhost';
};
const newCode = () => {
  let c;
  do c = Array.from({ length: 4 }, () => 'ACDEFHJKMNPRTUVWXY'[crypto.randomInt(18)]).join(''); while (tables.has(c));
  return c;
};
const online = (t) => [...new Set([...(streams.get(t.code) || [])].map((s) => s.id).filter(Boolean))];

function broadcast(t) {
  const set = streams.get(t.code);
  if (!set?.size) return;
  const here = online(t), made = new Map(); // in an online hand each player gets their own view
  for (const s of set) {
    if (!made.has(s.id)) made.set(s.id, `data: ${JSON.stringify({ ...E.view(t, s.id), online: here })}\n\n`);
    s.res.write(made.get(s.id));
  }
}
const changed = (t) => { t.touched = Date.now(); save(); broadcast(t); pace(t); };
const pacing = new Set();
function pace(t) { // online showdowns: leave time to see each card land
  if (t.hand?.phase !== 'runout' || pacing.has(t.code)) return;
  pacing.add(t.code);
  setTimeout(() => { pacing.delete(t.code); E.runout(t); changed(t); }, RUNOUT_MS);
}
const pub = (t, id) => ({ ok: true, code: t.code, id, key: E.seat(t, id).key });
const sameKey = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const newKey = () => crypto.randomBytes(16).toString('hex');
const newId = () => crypto.randomBytes(5).toString('hex');

function handle(b) {
  if (b.type === 'create') {
    E.need(tables.size < 500, 'Too many tables on this server');
    const t = E.createTable(newCode(), b.table, b.settings || {}), id = newId();
    E.addPlayer(t, id, b.name, b.avatar).key = newKey();
    tables.set(t.code, t); changed(t);
    return pub(t, id);
  }
  const t = tables.get(String(b.t || '').toUpperCase());
  E.need(t, 'No table with that code');
  if (b.type === 'join') {
    const id = newId();
    E.addPlayer(t, id, b.name, b.avatar).key = newKey();
    changed(t);
    return pub(t, id);
  }
  if (b.type === 'claim') { // new phone, or a seat the host added for someone
    const p = E.seat(t, b.pid);
    E.need(p, 'No such seat');
    E.need(!online(t).includes(p.id), `${p.name} is connected on another phone`);
    E.need(!(E.dealt(t) && E.inPlay(t, p.id)), 'That seat holds cards. Wait until this hand is over');
    E.need(!p.gone || E.seated(t).length < 10, 'The table is full (10 seats)');
    p.key = newKey(); p.phoneless = false; p.gone = false;
    t.hostId ??= p.id;
    E.emit(t, 'claim', { pid: p.id });
    changed(t);
    return pub(t, p.id);
  }

  const me = E.seat(t, b.id);
  E.need(me && sameKey(me.key, b.key) && !me.gone, 'You are not seated at this table');
  const host = t.hostId === me.id;
  const hostOnly = () => E.need(host, 'Only the host can do that');
  const self = b.pid ?? me.id;
  const fresh = () => E.need(b.step === t.step, 'The table just moved on. Look again');
  switch (b.type) {
    case 'act': fresh(); E.need(self === me.id || host, 'Only the host can act for someone else'); E.act(t, self, b.kind, b.to); break;
    case 'deal': fresh(); E.startHand(t); break;
    case 'award': fresh(); E.award(t, b.winners, b.tag); break;
    case 'card': E.boardCard(t, b.no, b.card, Number(b.index)); break;
    case 'show': E.show(t, me.id); break;
    case 'undo': hostOnly(); fresh(); E.undo(t); break;
    case 'rebuy': E.need(t.settings.rebuys, 'Rebuys are off for this game'); E.giveChips(t, me.id, t.settings.start); break;
    case 'chips': hostOnly(); E.giveChips(t, b.pid, Number(b.amount)); break;
    case 'chipsall': hostOnly(); E.giveChips(t, E.seated(t).map((p) => p.id), t.settings.start); break;
    case 'settings': hostOnly(); { const was = t.settings.online; E.setSettings(t, b.settings || {}); E.emit(t, 'settings', was === t.settings.online ? {} : { online: t.settings.online }); break; }
    case 'move': hostOnly(); E.moveSeat(t, b.pid, b.dir); break;
    case 'button': hostOnly(); E.need(!E.running(t), 'Change the dealer between hands'); E.need(E.seated(t).some((p) => p.id === b.pid && !p.out && p.stack > 0), 'That player is not in the next hand'); t.nextButton = b.pid; break;
    case 'addseat': hostOnly(); E.addPlayer(t, newId(), b.name, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((a) => !E.seated(t).some((p) => p.avatar === a)) ?? 0, true).key = newKey(); break;
    case 'leave': E.need(self === me.id || host, 'Only the host can do that'); E.leave(t, self); break;
    case 'out': { E.need(self === me.id || host, 'Only the host can do that'); const p = E.seat(t, self); E.need(p, 'No such player'); p.out = !!b.out; break; }
    case 'host': {
      E.need(E.seat(t, b.pid) && !E.seat(t, b.pid).gone, 'No such player');
      E.need(host || (b.pid === me.id && !online(t).includes(t.hostId)), 'The host is still here');
      t.hostId = b.pid; E.emit(t, 'host', { pid: b.pid }); break;
    }
    case 'end': hostOnly(); E.need(!E.running(t), 'Finish this hand first'); t.ended = !!b.ended; E.emit(t, t.ended ? 'end' : 'resume'); break;
    case 'nudge': E.need(t.hand?.turn, 'Nobody is up'); E.emit(t, 'nudge', { pid: t.hand.turn, by: me.id }); break;
    case 'say': E.emit(t, 'say', { pid: me.id, n: (Number(b.n) | 0) % 8 }); break;
    default: E.need(false, 'Unknown action');
  }
  changed(t);
  return { ok: true };
}

// ---- http ----
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

function stream(req, res, q) {
  const t = tables.get((q.get('t') || '').toUpperCase());
  if (!t) return json(res, 404, { error: 'No table with that code' });
  const p = E.seat(t, q.get('id'));
  const me = { res, id: p && !p.gone && sameKey(p.key, q.get('key')) ? p.id : null };
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write('retry: 1000\n\n');
  if (!streams.has(t.code)) streams.set(t.code, new Set());
  streams.get(t.code).add(me);
  broadcast(t);
  const beat = setInterval(() => res.write('event: beat\ndata: 1\n\n'), 10000);
  res.on('close', () => { clearInterval(beat); streams.get(t.code)?.delete(me); broadcast(t); });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/stream') return stream(req, res, url.searchParams);
  if (url.pathname === '/api/info') return json(res, 200, { lan: `http://${lanAddress()}:${port}` });
  if (url.pathname === '/api/act' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 10000) req.destroy(); });
    req.on('end', () => {
      try { json(res, 200, handle(Object(JSON.parse(body)))); }
      catch (e) {
        if (e instanceof E.Refusal) return json(res, 400, { error: e.message });
        if (e instanceof SyntaxError) return json(res, 400, { error: 'Bad request' });
        console.error(e); json(res, 500, { error: 'Something went wrong on the table server' });
      }
    });
    return;
  }
  let file;
  try { file = path.join(PUBLIC, path.normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))); } catch { return json(res, 400, { error: 'Bad request' }); }
  if (!file.startsWith(PUBLIC + path.sep)) return json(res, 404, { error: 'Not found' });
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(data);
  });
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 4252) { port++; server.listen(port); } else { console.error(e.message); process.exit(1); }
});
for (const t of tables.values()) pace(t);
server.on('listening', () => console.log(`\n  Chip Table is open\n\n  On this computer:  http://localhost:${port}\n  On phones (same Wi-Fi):  http://${lanAddress()}:${port}\n\n  Leave this window open while you play. Ctrl+C closes the table; results are kept.\n`));
server.listen(port);
