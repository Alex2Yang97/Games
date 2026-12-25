// 模拟手机：node test/fake-phones.mjs [数量]。没有真手机时检查联网和多人
import WebSocket from 'ws';
const n = Number(process.argv[2] || 3), names = ['小雨', '大壮', 'Momo', '阿杰', '老王', 'Kiki', '婷婷', '石头'];
for (let i = 0; i < n; i++) {
  const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT || 4700}/ws?role=pad&k=${`fakephone-token-${i}`.padEnd(24, '0')}`), send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  ws.on('open', () => setTimeout(() => send({ t: 'join', name: names[i] }), i * 200)); ws.on('error', (e) => console.log(e.message));
  let a = Math.random() * 6; setInterval(() => { a += Math.random() * 1.6 - 0.8; send([Math.round(Math.cos(a) * 100), Math.round(Math.sin(a) * 100), 0]); }, 400);
  setInterval(() => { const m = [Math.round(Math.cos(a) * 100), Math.round(Math.sin(a) * 100)]; send([...m, Math.random() < 0.2 ? 2 : 1]); setTimeout(() => send([...m, 0]), 90); }, 900);
}
