import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import https from 'node:https';
import WebSocket from 'ws';

// 避开 5060、5061：fetch 会拒绝访问这两个端口
const PORT = 5200 + (process.pid % 200), at = `127.0.0.1:${PORT}`; let proc;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 150; i++) { const v = f(); if (v) return v; await wait(20); } throw new Error('等不到：' + what); };
const open = async (url, opt) => { const ws = new WebSocket(url, { rejectUnauthorized: false, ...opt }), got = []; ws.on('message', (d) => got.push(JSON.parse(d))); await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); }); return { ws, got, send: (m) => ws.send(JSON.stringify(m)), last: (t) => got.findLast((m) => m.t === t) }; };
const phone = (n, secure = true) => open(`${secure ? 'wss' : 'ws'}://${at}/ws?role=pad&k=unit-test-token-${n}`);
const post = (k, m) => new Promise((ok) => { const r = https.request(`https://${at}/api/send`, { method: 'POST', rejectUnauthorized: false }, (x) => { x.resume(); ok(x.statusCode); }); r.end(JSON.stringify({ k, m })); });
before(async () => { proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { await fetch(`http://${at}/api/info`); return; } catch { await wait(50); } } });
after(() => proc.kill());

test('加入、转发输入、选车、换色、断线重连、踢出', async () => {
  const host = await open(`ws://${at}/ws?role=host`), a = await phone('aaaa'), b = await phone('bbbb');
  a.send({ t: 'join', name: '<b>甲' }); b.send({ t: 'join', name: '乙' });
  const list = await until(() => host.last('roster')?.list.length === 2 && host.last('roster').list, '两人加入'), [pa, pb] = list;
  assert.equal(pa.name, 'b甲'); assert.notEqual(pa.color, pb.color); assert.equal(a.last('you').captain, true);
  a.ws.send('[0.5,1,0,1,0,1,1]'); assert.deepEqual(await until(() => host.got.find(Array.isArray), '输入'), [pa.id, 0.5, 1, 0, 1, 0, 1, 1]);
  a.ws.send('[99,1,1]'); assert.equal((await until(() => host.got.filter(Array.isArray)[1], '限幅'))[1], 1);
  a.send({ t: 'car', c: 9 }); a.send({ t: 'car', c: 2 }); await until(() => host.last('roster').list[0].car === 2, '选车'); assert.equal(a.last('you').car, 2);
  b.send({ t: 'go' }); a.send({ t: 'go' }); await until(() => host.last('go'), '房主开始'); assert.equal(host.got.filter((m) => m.t === 'go').length, 1);
  b.send({ t: 'color', c: pa.color }); b.send({ t: 'color', c: 7 }); await until(() => host.last('roster').list[1].color === 7, '换色');
  host.send({ t: 'phase', phase: 'match' }); host.send({ t: 'pad', id: pb.id, m: { t: 'state', phase: 'race' } }); await until(() => b.last('state'), '状态');
  b.ws.terminate(); await until(() => host.last('roster').list[1].online === false, '掉线');
  const b2 = await phone('bbbb'); b2.send({ t: 'join', name: '乙' }); await until(() => host.last('roster').list[1].online, '重连'); assert.equal(host.last('roster').list[1].id, pb.id); await until(() => b2.last('state')?.phase === 'race', '重连后补发状态');
  host.send({ t: 'kick', id: pb.id }); await until(() => b2.last('kicked'), '踢出'); assert.equal(host.last('roster').list.length, 1);
  a.send({ t: 'leave' }); await until(() => host.last('roster').list.length === 0, '离开'); for (const x of [host, a, b2]) x.ws.close();
});
test('备用通道（SSE + POST）同样可用', async () => {
  const host = await open(`ws://${at}/ws?role=host`), k = 'unit-test-token-sse'; let text = '';
  const req = https.get(`https://${at}/api/stream?k=${k}`, { rejectUnauthorized: false }, (r) => r.on('data', (d) => { text += d; })); await until(() => text, '流');
  assert.equal(await post(k, { t: 'join', name: '丙' }), 204); await until(() => host.last('roster')?.list[0]?.name === '丙', '加入'); await post(k, [-0.25, 0, 1, 0, 1]);
  assert.equal((await until(() => host.got.find(Array.isArray), '输入'))[1], -0.25); await until(() => text.includes('"t":"you"'), '下行');
  assert.equal(await post('unit-test-token-none', [0, 0, 0]), 409); req.destroy(); await until(() => host.last('roster').list[0]?.online === false, '断流即离线'); host.ws.close();
});
test('退出与提前结束：通知电脑、只有房主能结束、可用原身份回来', async () => {
  const host = await open(`ws://${at}/ws?role=host`), a = await phone('quit-a'), b = await phone('quit-b'); a.send({ t: 'join', name: '甲' }); await until(() => a.last('you')?.captain, '房主'); b.send({ t: 'join', name: '乙' }); await until(() => b.last('you'), '乙加入');
  const id = b.last('you').id; host.send({ t: 'phase', phase: 'match' }); host.send({ t: 'pad', id, m: { t: 'state', phase: 'race' } }); await until(() => b.last('state'), '状态');
  b.send({ t: 'end' }); a.send({ t: 'end' }); await until(() => host.last('end'), '房主结束'); assert.equal(host.got.filter((m) => m.t === 'end').length, 1);
  b.send({ t: 'leave' }); await until(() => host.last('left')?.id === id, '通知退出'); assert.ok(!host.last('roster').list.some((p) => p.id === id) || await until(() => !host.last('roster').list.some((p) => p.id === id), '名册移除'));
  const n = b.got.length; b.send({ t: 'join', name: '乙' }); await until(() => host.last('roster').list.some((p) => p.id === id), '回来'); assert.ok(!b.got.slice(n).some((m) => m.t === 'state'), '不补发退出前的旧状态');
  // 断线不算退出
  const k = host.got.filter((m) => m.t === 'left').length; b.ws.terminate(); await until(() => host.last('roster').list.find((p) => p.id === id)?.online === false, '断线'); assert.equal(host.got.filter((m) => m.t === 'left').length, k);
  a.send({ t: 'leave' }); host.send({ t: 'kick', id }); await wait(80); host.ws.close(); a.ws.close();
});
test('满 8 人后拒绝第 9 人；拒绝跨站连接和坏请求', async () => {
  const host = await open(`ws://${at}/ws?role=host`), ps = await Promise.all(Array.from({ length: 9 }, (_, i) => phone('full' + i))); host.send({ t: 'phase', phase: 'lobby' });
  // 上个测试的离线玩家仍占位 15 秒，所以按“能坐下的都坐下”来判断
  ps.forEach((p, i) => p.send({ t: 'join', name: 'P' + i })); await until(() => ps.some((p) => p.last('full')), '满员提示'); assert.equal(host.last('roster').list.length, 8);
  await assert.rejects(open(`ws://${at}/ws?role=host`, { origin: 'http://evil.example' })); await assert.rejects(open(`ws://${at}/ws?role=pad&k=x`));
  ps[0].ws.send('not json'); ps[0].ws.send('null'); ps[0].ws.send('["x"]'); await wait(80); assert.equal(ps[0].ws.readyState, 1);
  assert.equal((await fetch(`http://${at}/..%2fserver.js`)).status, 404); assert.equal((await fetch(`http://${at}/.cert/key.pem`)).status, 404); for (const x of [host, ...ps]) x.ws.close();
});
