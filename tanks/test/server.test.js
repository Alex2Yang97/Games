import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 4700 + (process.pid % 300), at = `127.0.0.1:${PORT}`; let proc;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 150; i++) { const v = f(); if (v) return v; await wait(20); } throw new Error('等不到：' + what); };
const open = async (q, opt) => { const ws = new WebSocket(`ws://${at}/ws?${q}`, opt), got = []; ws.on('message', (d) => got.push(JSON.parse(d))); await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); }); return { ws, got, send: (m) => ws.send(JSON.stringify(m)), last: (t) => got.findLast((m) => m.t === t) }; };
const phone = (n) => open('role=pad&k=unit-test-token-' + n);
before(async () => { proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { await fetch(`http://${at}/api/info`); return; } catch { await wait(50); } } });
after(() => proc.kill());

test('加入、分队、换色、输入转发、房主权限、断线重连、踢出', async () => {
  const host = await open('role=host'), a = await phone('aaaa'), b = await phone('bbbb'), list = () => host.last('roster')?.list || [];
  a.send({ t: 'join', name: '<b>甲' }); await until(() => a.last('you')?.captain, '房主'); b.send({ t: 'join', name: '乙' }); await until(() => list().length === 2, '两人加入');
  const [pa, pb] = list(); assert.equal(pa.name, 'b甲'); assert.notEqual(pa.color, pb.color); assert.notEqual(pa.team, pb.team);
  b.send({ t: 'color', c: pa.color }); b.send({ t: 'color', c: 6 }); await until(() => list()[1].color === 6, '换色'); assert.equal(list()[0].color, pa.color); b.send({ t: 'team', v: pa.team }); await until(() => list()[1].team === pa.team, '换队');
  a.ws.send('[2,1]'); assert.deepEqual(await until(() => host.got.find(Array.isArray), '输入'), [pa.id, 2, 1]); a.ws.send('[9,1]'); a.ws.send('[-1,255]'); assert.deepEqual(await until(() => host.got.filter(Array.isArray)[1], '限幅'), [pa.id, -1, 3]);
  b.send({ t: 'go' }); b.send({ t: 'set', k: 'style', v: 'neon' }); a.send({ t: 'set', k: 'style', v: 'paper' }); a.send({ t: 'go' }); await until(() => host.last('go'), '房主开始'); assert.equal(host.got.filter((m) => m.t === 'go').length, 1); assert.deepEqual(host.got.filter((m) => m.t === 'set').map((m) => m.v), ['paper']);
  host.send({ t: 'room', phase: 'match', style: 'paper', mode: 'ffa' }); await until(() => b.last('you').style === 'paper', '画风同步'); host.send({ t: 'pad', id: pb.id, m: { t: 'state', phase: 'match' } }); await until(() => b.last('state'), '状态');
  b.send({ t: 'color', c: 7 }); await wait(60); assert.equal(list()[1].color, 6, '对战中不能换色');
  b.ws.terminate(); await until(() => list()[1].online === false, '掉线'); const b2 = await phone('bbbb'); b2.send({ t: 'join', name: '乙' }); await until(() => list()[1].online, '重连'); assert.equal(list()[1].id, pb.id); await until(() => b2.last('state')?.phase === 'match', '补发状态');
  host.send({ t: 'kick', id: pb.id }); await until(() => b2.last('kicked'), '踢出'); a.send({ t: 'leave' }); await until(() => !list().length, '离开');
  host.send({ t: 'key', n: 1, name: '键盘 1' }); host.send({ t: 'key', n: 2, name: '键盘 2' }); await until(() => list().length === 2, '键盘玩家'); for (const id of ['key1', 'key2']) host.send({ t: 'kick', id }); await until(() => !list().length, '移除键盘'); host.send({ t: 'room', phase: 'lobby', style: 'retro', mode: 'coop' }); for (const x of [host, a, b2]) x.ws.close();
});
test('满 8 人后拒绝第 9 人；拒绝跨站连接、坏请求和越权路径', async () => {
  const host = await open('role=host'), ps = await Promise.all(Array.from({ length: 9 }, (_, i) => phone('full' + i))); ps.forEach((p, i) => p.send({ t: 'join', name: 'P' + i })); await until(() => ps.some((p) => p.last('full')), '满员'); assert.equal(host.last('roster').list.length, 8);
  await assert.rejects(open('role=host', { origin: 'http://evil.example' })); await assert.rejects(open('role=pad&k=x')); for (const s of ['not json', 'null', '["x"]', '[1]', '{"t":"color"}']) ps[0].ws.send(s); await wait(80); assert.equal(ps[0].ws.readyState, 1); assert.equal((await fetch(`http://${at}/..%2fserver.js`)).status, 404); for (const p of ps) p.send({ t: 'leave' }); await wait(60); for (const x of [host, ...ps]) x.ws.close();
});
test('名字最多 8 个汉字或 16 个字母；默认名跟随手机语言', async () => {
  const host = await open('role=host'), ps = await Promise.all([1, 2, 3].map((i) => phone('name' + i))); ps[0].send({ t: 'join', name: '一二三四五六七八九十' }); ps[1].send({ t: 'join', name: 'Maximilian the Great' }); ps[2].send({ t: 'join', name: '', lang: 'en' });
  const l = await until(() => host.last('roster')?.list.length === 3 && host.last('roster').list.map((p) => p.name).sort(), '三人加入'); assert.equal(l[0], 'Maximilian the G'); assert.match(l[1], /^Tank \d+$/); assert.equal(l[2], '一二三四五六七八'); for (const x of [host, ...ps]) x.ws.close();
});
test('页面引用的文件都能访问', async () => { for (const f of ['/', '/pad', '/themes.css', '/host.css', '/pad.css', '/qr.js', '/icon.svg', '/js/pad.js', '/js/i18n.js', '/js/shared.js', '/js/host/main.js', '/js/host/view.js', '/js/host/draw.js', '/js/host/audio.js', ...['retro', 'modern', 'neon', 'paper'].map((s) => `/js/host/style-${s}.js`), '/js/sim/bot.js']) assert.equal((await fetch(`http://${at}${f}`)).status, 200, f); });
