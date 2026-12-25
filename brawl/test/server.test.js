import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const PORT = 4600 + (process.pid % 300), at = `127.0.0.1:${PORT}`; let proc;
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, what) => { for (let i = 0; i < 150; i++) { const v = f(); if (v) return v; await wait(20); } throw new Error('等不到：' + what); };
const open = async (q, opt) => { const ws = new WebSocket(`ws://${at}/ws?${q}`, opt), got = []; ws.on('message', (d) => got.push(JSON.parse(d))); await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); }); return { ws, got, send: (m) => ws.send(JSON.stringify(m)), last: (t) => got.findLast((m) => m.t === t) }; }, phone = (n) => open('role=pad&k=unit-test-token-' + n);
before(async () => { proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { await fetch(`http://${at}/api/info`); return; } catch { await wait(50); } } }); after(() => proc.kill());

test('加入、选人、就位、输入转发、断线重连、踢出', async () => {
  const host = await open('role=host'), a = await phone('aaaa'), b = await phone('bbbb'); a.send({ t: 'join', name: '<b>甲' }); await until(() => a.last('you')?.captain, '房主'); b.send({ t: 'join', name: '乙' });
  const [pa, pb] = await until(() => host.last('roster')?.list.length === 2 && host.last('roster').list, '两人加入'); assert.equal(pa.name, 'b甲'); assert.notEqual(pa.color, pb.color); assert.notEqual(pa.char, pb.char);
  a.send({ t: 'char', c: 'panda' }); await until(() => host.last('roster').list[0].char === 'panda', '选人'); a.send({ t: 'char', c: 'nope' }); a.send({ t: 'ready', v: true }); await until(() => host.last('roster').list[0].ready, '就位'); assert.equal(host.last('roster').list[0].char, 'panda');
  a.ws.send('[0.5,-1,5]'); assert.deepEqual(await until(() => host.got.find(Array.isArray), '输入'), [pa.id, 0.5, -1, 5]); a.ws.send('[99,-99,999]'); assert.deepEqual((await until(() => host.got.filter(Array.isArray)[1], '限幅')).slice(1), [1, -1, 999 & 63]);
  b.send({ t: 'go' }); a.send({ t: 'go' }); await until(() => host.last('go'), '房主开始'); assert.equal(host.got.filter((m) => m.t === 'go').length, 1);
  host.send({ t: 'phase', phase: 'match' }); host.send({ t: 'pad', id: pb.id, m: { t: 'state', phase: 'fight' } }); await until(() => b.last('state'), '状态'); b.send({ t: 'char', c: 'golem' }); await wait(60); assert.notEqual(host.last('roster').list[1].char, 'golem', '对战中不能换人');
  b.ws.terminate(); await until(() => host.last('roster').list[1].online === false, '掉线'); const b2 = await phone('bbbb'); b2.send({ t: 'join', name: '乙' }); await until(() => host.last('roster').list[1].online, '重连'); assert.equal(host.last('roster').list[1].id, pb.id); await until(() => b2.last('state')?.phase === 'fight', '补发状态');
  host.send({ t: 'kick', id: pb.id }); await until(() => b2.last('kicked'), '踢出'); a.send({ t: 'leave' }); await until(() => host.last('roster').list.length === 0, '离开'); host.send({ t: 'phase', phase: 'lobby' }); for (const x of [host, a, b2]) x.ws.close();
});
test('名字最多 8 个汉字或 16 个字母；默认名跟随手机语言', async () => {
  const host = await open('role=host'), ps = await Promise.all([1, 2, 3].map((i) => phone('name' + i))); ps[0].send({ t: 'join', name: '一二三四五六七八九十' }); ps[1].send({ t: 'join', name: 'Maximilian the Great' }); ps[2].send({ t: 'join', name: '', lang: 'en' });
  const l = await until(() => host.last('roster')?.list.length === 3 && host.last('roster').list.map((p) => p.name).sort(), '三人加入'); assert.match(l[0], /^Fighter \d+$/); assert.deepEqual(l.slice(1), ['Maximilian the G', '一二三四五六七八']); for (const p of ps) p.send({ t: 'leave' }); await until(() => !host.last('roster').list.length, '离开'); for (const x of [host, ...ps]) x.ws.close();
});
test('满 8 人后拒绝第 9 人；拒绝跨站连接、坏请求和越权路径', async () => {
  const host = await open('role=host'), ps = await Promise.all(Array.from({ length: 9 }, (_, i) => phone('full' + i))); ps.forEach((p, i) => p.send({ t: 'join', name: 'P' + i })); await until(() => ps.some((p) => p.last('full')), '满员'); assert.equal(host.last('roster').list.length, 8);
  await assert.rejects(open('role=host', { origin: 'http://evil.example' })); await assert.rejects(open('role=pad&k=x')); for (const s of ['not json', 'null', '["x"]', '[1]', '{"t":"char"}']) ps[0].ws.send(s); await wait(80); assert.equal(ps[0].ws.readyState, 1); assert.equal((await fetch(`http://${at}/..%2fserver.js`)).status, 404); for (const x of [host, ...ps]) x.ws.close();
});
test('页面引用的文件都能访问', async () => { for (const f of ['/', '/pad', '/js/pad.js', '/js/host/main.js', '/js/i18n.js', '/three/build/three.module.js', '/img/blaze.webp', '/img/raven.webp']) assert.equal((await fetch(`http://${at}${f}`)).status, 200, f); });
