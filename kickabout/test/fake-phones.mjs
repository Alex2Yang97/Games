// 模拟手机：node test/fake-phones.mjs [数量]。没有真手机时检查联网和多人
import WebSocket from 'ws';
const n = Number(process.argv[2] || 3), names = ['小雨', '大壮', 'Momo', '阿杰', '老王', 'Kiki', '婷婷', '石头'];
for (let i = 0; i < n; i++) {
  const ws = new WebSocket(`ws://127.0.0.1:${process.env.PORT || 5050}/ws?role=pad&k=${`fakephone-token-${i}`.padEnd(24, '0')}`), send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  ws.on('open', () => setTimeout(() => send({ t: 'join', name: names[i] }), i * 200)); ws.on('error', (e) => console.log(e.message));
  // 乱跑，时不时射门、传球、冲刺、滑动射门键
  let a = Math.random() * 6, held = 0, cx = 0, cy = 0; const out = () => send([Math.round(Math.cos(a) * 100), Math.round(Math.sin(a) * 100), held, cx, cy]);
  setInterval(() => { a += Math.random() * 1.8 - 0.9; out(); }, 300);
  setInterval(() => { const b = Math.random() < 0.5 ? 1 : 2; held |= b; cx = Math.round(Math.random() * 160 - 80); cy = Math.round(Math.random() * 160 - 80); out(); setTimeout(() => { held &= ~b; out(); }, b === 1 ? 420 : 90); }, 1300);
  setInterval(() => { held |= 4; out(); setTimeout(() => { held &= ~4; out(); }, 700); }, 3000);
}
