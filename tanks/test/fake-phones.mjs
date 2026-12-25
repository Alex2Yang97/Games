// 模拟手机：node test/fake-phones.mjs [数量]。没有真手机时检查联网和多人
import WebSocket from 'ws';
const n = Number(process.argv[2] || 3), names = ['小雨', '大壮', 'Momo', '阿杰', '老王', 'Kiki', '婷婷', '石头'];
for (let i = 0; i < n; i++) {
  const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT || 4600}/ws?role=pad&k=${`fakephone-token-${i}`.padEnd(24, '0')}`), send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  ws.on('open', () => setTimeout(() => send({ t: 'join', name: names[i] }), i * 200)); ws.on('error', (e) => console.log(e.message));
  let dir = -1, fire = 0; setInterval(() => { dir = Math.floor(Math.random() * 4.4) - 1; send([dir, fire]); }, 700); setInterval(() => { fire = Math.random() < 0.1 ? 3 : 1; send([dir, fire]); setTimeout(() => send([dir, (fire = 0)]), 90); }, 450);
}
