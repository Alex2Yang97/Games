const test = require('node:test'), A = require('node:assert'), { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { TEXT } = require('./public/i18n.js');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8'), blanks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tycoon-')), port = 21000 + (process.pid % 20000), base = `http://127.0.0.1:${port}`;
let proc;
const boot = () => new Promise((ok, no) => {
  proc = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { ...process.env, PORT: port, PACE: 0.01, AWAY_MS: 150, DATA_FILE: path.join(dir, 'g.json') } });
  proc.stdout.once('data', ok); proc.stderr.on('data', (d) => console.error(String(d))); proc.once('exit', () => no(new Error('server exited')));
});
const kill = () => new Promise((r) => { proc.once('exit', r); proc.kill('SIGTERM'); });
const post = async (b) => { const r = await fetch(base + '/api/act', { method: 'POST', body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
async function phone(who) {
  const ac = new AbortController(), p = { state: null, raw: '', close: () => ac.abort() }, wait = [];
  const res = await fetch(`${base}/api/stream?${new URLSearchParams(who)}`, { signal: ac.signal });
  (async () => { let buf = ''; try { for await (const c of res.body) { buf += Buffer.from(c); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 2); if (m.startsWith('data: ')) { p.raw = m; p.state = JSON.parse(m.slice(6)); wait.splice(0).forEach((f) => f()); } } } } catch {} })();
  p.until = async (f) => { while (!p.state || !f(p.state)) await new Promise((r) => wait.push(r)); return p.state; };
  return p;
}
test.after(async () => { await kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('every phrase exists in both languages with the same blanks', () => {
  for (const [k, v] of Object.entries(TEXT)) { A.equal(v.length, 2, k); A.equal(blanks(v[0]), blanks(v[1]), k); A.match(v[1], /[\u4e00-\u9fff]|^\{(p|event)\}：/, k); }
  const app = read('public/app.js'), code = read('engine.js') + read('server.js'), used = new Set();
  for (const m of app.matchAll(/\bt\(('[^)]*?'(?: : '\w+')*)/g)) for (const q of m[1].matchAll(/'([\w.]+)'/g)) used.add(q[1]);
  for (const m of code.matchAll(/'(e\.\w+)'/g)) used.add(m[1]);
  for (const m of code.matchAll(/emit\(g, '(\w+)'/g)) used.add('l.' + m[1]);
  for (const k of ['pass', 'got', 'jackpot', 'rent', 'tax', 'paid', 'gave', 'bail', 'hotel', 'house', 'withdraw', 'refuse', 'auto', 'back']) used.add('l.' + k);
  for (const s of require('./public/board.js').SPACES) if (!s.price) used.add('d_' + s.type);
  A.ok(used.size > 120); for (const m of app.matchAll(/'(h\.\w+)'/g)) used.add(m[1]);
  const D = require('./public/board.js'); for (const x of [...Object.values(D.ITEMS), ...Object.values(D.EVENTS)]) for (const f of [x.name, x.about]) { A.equal(f.length, 2); A.equal(blanks(f[0]), blanks(f[1])); A.match(f[1], /[\u4e00-\u9fff]/); }
  A.deepEqual([...used].filter((k) => !TEXT[k] && !/[._]$|^(s|how|h|l|e)$/.test(k)), []);
});
test('friends share one game; cheating is refused; a restart keeps it; robots finish it', { timeout: 60000 }, async () => {
  await boot();
  const a = await post({ type: 'create', name: '小明', avatar: 1 }), t = a.code, b = await post({ type: 'join', t, name: 'Ann', avatar: 1 });
  const as = (p, x) => post({ t, id: p.id, key: p.key, ...x });
  A.equal((await post({ type: 'join', t, name: 'ann' })).error, 'e.taken');
  A.equal((await as(b, { type: 'start' })).error, 'e.host');
  A.ok((await as(a, { type: 'bot' })).ok);
  let pa = await phone({ t, id: a.id, key: a.key }), pb = await phone({ t, id: b.id, key: b.key });
  await as(a, { type: 'settings', settings: { rounds: 15 } });
  A.ok((await as(a, { type: 'start' })).ok);
  A.equal((await post({ type: 'join', t, name: 'Late' })).error, 'e.started');
  const s = await pb.until((x) => x.phase === 'play' && x.online.length === 2 && x.stage === 'roll' && [a.id, b.id].includes(x.turn));
  A.ok(!pb.raw.includes(a.key) && !pb.raw.includes(b.key));
  const up = s.turn === a.id ? a : b, off = up === a ? b : a;
  A.equal((await as(off, { type: 'roll', step: s.step })).error, 'e.turn');
  A.equal((await post({ t, type: 'roll', id: up.id, key: 'x'.repeat(32), step: s.step })).error, 'e.noseat');
  const two = await Promise.all([as(up, { type: 'roll', step: s.step }), as(up, { type: 'roll', step: s.step })]);
  A.equal(two.filter((r) => r.ok).length, 1, 'a double tap rolls once');
  A.equal((await post({ type: 'claim', t, pid: off.id })).error, 'e.connected');
  await pa.until((x) => x.step > s.step); A.equal(pa.state.players.length, 3);
  await kill(); await boot();
  const tv = await phone({ t }); // only a TV is connected, so both people get an autopilot
  const end = await tv.until((x) => x.phase === 'over' || (x.round > 5 && x.players.filter((p) => p.auto).length === 2));
  A.ok(end.players.some((p) => p.auto));
  pa = await phone({ t, id: a.id, key: a.key });
  await pa.until((x) => x.phase === 'over' || !x.players.find((p) => p.id === a.id).auto);
  if (pa.state.phase === 'play') { // the host stops the game for everyone; nobody else can
    A.equal((await as(b, { type: 'finish' })).error, 'e.host');
    A.ok((await as(a, { type: 'finish' })).ok); const z = await tv.until((x) => x.phase === 'over'); A.ok(z.winner);
  }
  tv.close(); pa.close();
  for (const f of ['/', '/app.js', '/map.js', '/art.js', '/qr.js', '/sound.js']) A.equal((await fetch(base + f)).status, 200);
  for (const f of ['/../server.js', '/..%2fserver.js', '/cards.js']) A.equal((await fetch(base + f)).status, 404);
});
