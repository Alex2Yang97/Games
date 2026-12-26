// 模拟手机：node test/fake-phones.mjs [数量] [其中走 SSE 备用通道的数量]。用来在没有真手机时检查分屏和联网。
import https from 'node:https';
import WebSocket from 'ws';
const n = Number(process.argv[2] || 4), viaSse = Number(process.argv[3] || 0), at = `127.0.0.1:${process.env.PORT || 4900}`, names = ['小雨', '大壮', '阿杰', 'Momo', '老王', '婷婷', 'Kiki', '石头'];
const agent = new https.Agent({ keepAlive: true, rejectUnauthorized: false });
for (let i = 0; i < n; i++) {
  const k = `fakephone-token-${i}`.padEnd(24, '0'); let st = {}, send, car = false;
  const got = (m) => { if (m.t === 'you' && !car) { car = true; send({ t: 'car', c: (6 + i * 5) % 8 }); } if (m.t === 'state') { if (m.phase !== st.phase) console.log(names[i], m.phase, JSON.stringify(m)); st = m; } };
  if (i < viaSse) {
    send = (m) => { const r = https.request(`https://${at}/api/send`, { method: 'POST', agent }); r.on('response', (x) => x.resume()); r.on('error', () => {}); r.end(JSON.stringify({ k, m })); };
    https.get(`https://${at}/api/stream?k=${k}`, { agent }, (r) => { let b = ''; send({ t: 'join', name: names[i] }); r.on('data', (d) => { b += d; let p; while ((p = b.indexOf('\n\n')) >= 0) { const x = b.slice(0, p); b = b.slice(p + 2); if (x.startsWith('data: ')) got(JSON.parse(x.slice(6))); } }); });
  } else { const ws = new WebSocket(`wss://${at}/ws?role=pad&k=${k}`, { rejectUnauthorized: false }); send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)); ws.on('open', () => send({ t: 'join', name: names[i] })); ws.on('message', (d) => got(JSON.parse(d))); ws.on('close', (c) => console.log(new Date().toLocaleTimeString(), names[i], '连接关闭', c)); ws.on('error', (e) => console.log(names[i], e.message)); }
  setInterval(() => { if (st.phase === 'race') send([Math.sin(Date.now() / 700 + i) * 0.25, 1, 0, Date.now() / 1000 % 9 < 1.5 ? 1 : 0, 0]); }, 17);
}
