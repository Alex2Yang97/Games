const test = require('node:test'), A = require('node:assert'), { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chips-')), port = 20000 + (process.pid % 20000), base = `http://127.0.0.1:${port}`;
let proc;
const boot = () => new Promise((ok, no) => {
  proc = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: { ...process.env, PORT: port, RUNOUT_MS: 50, DATA_FILE: path.join(dir, 't.json') } });
  proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server exited')));
});
const kill = () => new Promise((r) => { proc.once('exit', r); proc.kill('SIGTERM'); });
const post = async (b) => { const r = await fetch(base + '/api/act', { method: 'POST', body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
async function phone(who = {}) {
  const ac = new AbortController(), p = { state: null, raw: '', close: () => ac.abort() }, wait = [];
  const res = await fetch(`${base}/api/stream?${new URLSearchParams(who)}`, { signal: ac.signal });
  (async () => { let buf = ''; try { for await (const c of res.body) { buf += Buffer.from(c); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 2); if (m.startsWith('data: ')) { p.raw = m; p.state = JSON.parse(m.slice(6)); p.at = performance.now(); wait.splice(0).forEach((f) => f()); } } } } catch {} })();
  p.until = async (f) => { while (!p.state || !f(p.state)) await new Promise((r) => wait.push(r)); return p.state; };
  return p;
}
test.after(async () => { await kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('ten phones stay in step, cheating is refused, a restart keeps the game', { timeout: 40000 }, async () => {
  await boot();
  const settings = { start: 1000, sb: 5, bb: 10, ante: 0, rebuys: true };
  const host = await post({ type: 'create', name: 'Host', avatar: 0, table: 'T', settings }), t = host.code;
  const all = [host];
  for (let i = 1; i < 10; i++) all.push(await post({ type: 'join', t, name: 'P' + i, avatar: i }));
  A.equal((await post({ type: 'join', t, name: 'Late', avatar: 1 })).status, 400);
  const phones = await Promise.all(all.map(({ id, key }) => phone({ t, id, key })));
  await phones[0].until((s) => s.online.length === 10);
  const as = (p, b) => post({ t, id: p.id, key: p.key, step: phones[0].state.step, ...b });

  const step0 = phones[0].state.step;
  const deals = await Promise.all(all.slice(0, 4).map((p) => as(p, { type: 'deal' }))); // four people tap Deal at once
  A.equal(deals.filter((d) => d.ok).length, 1);
  await Promise.all(phones.map((p) => p.until((s) => s.step > step0)));
  A.equal(new Set(phones.map((p) => p.raw)).size, 1, 'every phone has the identical state');
  A.ok(all.every((p) => !phones[0].raw.includes(p.key)), 'private keys never leave the server');

  const up = all.find((p) => p.id === phones[0].state.hand.turn), other = all.find((p) => p !== up && p !== host);
  A.match((await as(other, { type: 'act', pid: up.id, kind: 'fold' })).error, /host/);
  A.equal((await post({ type: 'act', t, id: up.id, key: 'x'.repeat(32), step: 1, kind: 'fold' })).status, 400);
  A.match((await as(other, { type: 'undo' })).error, /host/);
  A.match((await as(other, { type: 'chips', pid: other.id, amount: 5000 })).error, /host/);
  A.match((await as(up, { type: 'act', kind: 'raise', to: 1e9 })).error, /Choose/);
  A.match((await as(other, { type: 'claim', pid: up.id })).error, /connected/);

  const t0 = performance.now(), s1 = phones[0].state.step;
  A.ok((await as(up, { type: 'act', kind: 'call' })).ok);
  await Promise.all(phones.map((p) => p.until((s) => s.step > s1)));
  console.log(`# slowest of 10 phones saw the call after ${Math.round(Math.max(...phones.map((p) => p.at)) - t0)} ms`);

  const before = phones[0].state;
  phones.forEach((p) => p.close());
  await kill(); await boot();
  const back = await phone({ t, id: up.id, key: up.key });
  const s = await back.until((x) => x.online.length === 1);
  A.deepEqual(s.players, before.players); A.deepEqual(s.hand, before.hand);
  back.close();
});
test('online table: each phone sees only its own cards, and showdowns run by themselves', { timeout: 20000 }, async () => {
  const settings = { start: 200, sb: 5, bb: 10, ante: 0, rebuys: true, online: true, rateChips: 200, rateMoney: 20 };
  const a = await post({ type: 'create', name: 'A', avatar: 0, settings }), t = a.code, b = await post({ type: 'join', t, name: 'B', avatar: 1 });
  const [pa, pb, tv] = await Promise.all([phone({ t, id: a.id, key: a.key }), phone({ t, id: b.id, key: b.key }), phone({ t })]);
  const fake = await phone({ t, id: b.id, key: 'x'.repeat(32) });
  const as = (p, x) => post({ t, id: p.id, key: p.key, step: pa.state.step, ...x });
  A.ok((await as(a, { type: 'deal' })).ok);
  await Promise.all([pa, pb, tv, fake].map((p) => p.until((s) => s.hand)));
  A.deepEqual([pa, pb, tv, fake].map((p) => Object.keys(p.state.hand.hole)), [[a.id], [b.id], [], []]);
  A.match((await as(b, { type: 'addseat', name: 'X' })).error, /host/); A.match((await as(a, { type: 'addseat', name: 'X' })).error, /own phone/);
  pb.close(); await pa.until((s) => s.online.length === 1);
  A.match((await post({ type: 'claim', t, pid: b.id })).error, /holds cards/);
  while (pa.state.hand.phase === 'bet') {
    const l = pa.state.hand.legal, p = l.pid === a.id ? a : b, st = pa.state.step;
    A.ok((await as(p, { type: 'act', ...(l.canRaise ? { kind: 'raise', to: l.maxTo } : { kind: 'call' }) })).ok);
    await pa.until((s) => s.step > st);
  }
  A.equal(Object.keys((await tv.until((x) => x.hand.phase !== 'bet')).hand.hole).length, 2);
  const s = await tv.until((x) => x.hand.phase === 'done');
  A.equal(s.hand.cards.length, 5); A.equal(s.players.reduce((n, p) => n + p.stack, 0), 400);
  [pa, tv, fake].forEach((p) => p.close());
});
test('files outside public are not served', async () => {
  for (const u of ['/..%2fserver.js', '/%2e%2e/data/tables.json', '/%']) A.notEqual((await fetch(base + u)).status, 200);
});
