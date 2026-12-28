// 手机方向盘
import { COLORS, CARS } from './shared.js';
const $ = (id) => document.getElementById(id), app = $('app'), el = (t, s) => Object.assign(document.createElement(t), { textContent: s });
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 无痕模式 */ } } };
let token = store.get('token'); if (!token) { token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('token', token); }
let joined = false, me = null, st = { phase: 'lobby' };

// ---- 连接：优先 WebSocket；连不上（部分 iPhone 拒绝自签名证书）时改用 SSE + POST ----
let ws = null, sse = null, up = false, wsFails = 0, wsWorked = false;
const online = (v) => { up = v; $('net').hidden = v || !joined; if (v && joined) send({ t: 'join', name: $('name').value }); };
function connect() {
  if (wsFails >= 2 && !wsWorked) return connectSse();
  let opened = false; ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=pad&k=${token}`); const mine = ws, t = setTimeout(() => { if (!opened) mine.close(); }, 2500);
  ws.onopen = () => { opened = wsWorked = true; clearTimeout(t); online(true); }; ws.onmessage = (e) => receive(JSON.parse(e.data)); ws.onclose = () => { clearTimeout(t); if (ws !== mine) return; if (!opened) wsFails++; online(false); setTimeout(connect, opened ? 300 : 500); };
}
function connectSse() { ws = null; sse = new EventSource(`/api/stream?k=${token}`); sse.onopen = () => online(true); sse.onmessage = (e) => receive(JSON.parse(e.data)); sse.onerror = () => { if (up) online(false); }; }
let busy = false, queued = null; const urgent = [];
function pump() { if (busy) return; const m = urgent.shift() ?? queued; if (m == null) return; if (m === queued) queued = null; busy = true; fetch('/api/send', { method: 'POST', body: JSON.stringify({ k: token, m }), headers: { 'content-type': 'application/json' } }).catch(() => {}).finally(() => { busy = false; pump(); }); }
function send(m) { if (ws) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); } else if (sse) { if (Array.isArray(m)) queued = m; else urgent.push(m); pump(); } }

// 手机收到新的震动会立刻打断旧的，所以强震动没放完之前，不理会更弱的
let buzzEnd = 0, buzzLen = 0; function buzz(p) { const len = [p].flat().reduce((a, b) => a + b, 0), t = performance.now(); if (t < buzzEnd && len < buzzLen) return; buzzEnd = t + len; buzzLen = len; navigator.vibrate?.(p); }
function receive(m) {
  if (m.t === 'you') { me = m; const c = COLORS[m.color]; document.documentElement.style.setProperty('--c', c.hex); document.documentElement.style.setProperty('--ink', c.ink); $('joinmsg').textContent = ''; render(); }
  else if (m.t === 'state') { st = m; render(); }
  else if (m.t === 'full') { joined = false; show('join'); $('joinmsg').textContent = '已经坐满 8 人了'; }
  else if (m.t === 'kicked') { joined = false; me = null; $('menu').hidden = true; show('join'); $('joinmsg').textContent = '你已离开比赛，可以重新上车'; }
  else if (m.t === 'fx' && m.k === 'rough') buzz(35); else if (m.t === 'fx') { const hard = (m.k === 'crash' || m.k === 'wall') && m.p > 5, cls = m.k === 'busted' || m.k === 'flat' || m.k === 'spill' || m.k === 'wreck' || hard ? 'hit' : ['takedown', 'finish', 'near'].includes(m.k) ? 'nice' : ''; if (cls) { app.classList.remove('hit', 'nice'); void app.offsetWidth; app.classList.add(cls); } buzz(m.k === 'busted' ? [120, 60, 120] : m.k === 'takedown' || m.k === 'finish' ? [60, 50, 140] : m.k === 'near' ? 12 : Math.min(120, 15 + m.p * 6)); }
}
const show = (id) => { for (const k of ['join', 'wait', 'drive']) $(k).hidden = k !== id; };
function render() {
  if (!joined || !me) return; const drive = (st.phase === 'race' || st.phase === 'intro') && !st.wait; show(drive ? 'drive' : 'wait'); if (!drive) { release(); $('menu').hidden = true; } $('endall').hidden = !me.captain; $('stop').hidden = !(me.host && me.captain && !['lobby', 'final'].includes(st.phase));
  app.classList.toggle('cop', drive && !!st.cop);
  if (drive) { $('rank').textContent = st.phase === 'race' ? st.rank : me.name; $('rank').style.fontSize = st.phase === 'race' ? '' : '26px'; $('lap').textContent = st.phase === 'intro' ? '准备' : st.done ? '已完赛' : st.held ? '被捕，稍等' : `第 ${st.lap}/${st.laps} 圈`; $('nos').style.transform = `scaleY(${(st.nos || 0) / 100})`; return; }
  const inMatch = st.phase !== 'lobby', T = $('w1'), S = $('w2');
  if (!me.host) { T.textContent = '等待电脑'; S.textContent = '请在电脑上打开比赛页面'; } else if (st.phase === 'paused') { T.textContent = '已暂停'; S.textContent = '在电脑上继续比赛'; } else if (st.wait) { T.textContent = st.phase === 'final' ? '本场已结束' : '比赛进行中'; S.textContent = st.phase === 'final' ? '下一场自动加入' : '下一轮开始时自动加入'; }
  else if (st.phase === 'result') { T.textContent = `第 ${st.rank} 名`; S.textContent = `本轮 +${st.gain} 分，总分 ${st.points}，总排名第 ${st.place}`; } else if (st.phase === 'final') { T.textContent = st.place === 1 ? '总冠军！' : `总排名第 ${st.place}`; S.textContent = `总分 ${st.points}`; } else { T.textContent = me.name; S.textContent = me.captain ? '人齐后由你开始比赛' : '等待比赛开始'; }
  $('start').hidden = !(me.host && me.captain && ['lobby', 'result', 'final'].includes(st.phase)); $('start').textContent = st.phase === 'result' ? (st.round < st.rounds ? '下一轮' : '看总排名') : st.phase === 'final' ? '回到大厅' : '开始比赛';
  $('colors').hidden = inMatch; $('colors').replaceChildren(...COLORS.map((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--k', c.hex); b.ariaLabel = c.name; b.setAttribute('aria-pressed', i === me.color); b.disabled = i !== me.color && me.taken.includes(i); b.onclick = () => send({ t: 'color', c: i }); return b; }));
  $('cars').hidden = inMatch && st.phase !== 'result' && !st.wait; $('about').hidden = $('cars').hidden; $('about').replaceChildren(el('span', CARS[me.car].tip), ...['起步', '极速', '过弯', '抗撞'].map((t, k) => { const d = el('i', t), n = el('b', ''); n.style.setProperty('--v', CARS[me.car].bars[k]); d.append(n); d.ariaLabel = `${t} ${CARS[me.car].bars[k]}/5`; return d; }));
  $('cars').replaceChildren(...CARS.map((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', i === me.car); b.append(Object.assign(new Image(), { src: `assets/thumb_${c.id}.webp`, alt: '' }), el('strong', c.name)); b.onclick = () => send({ t: 'car', c: i }); return b; }));
}

// ---- 倾斜：取重力在“屏幕右方”上的分量，竖着拿、平放、斜着拿都适用 ----
const RAD = Math.PI / 180; let raw = 0, seen = false, denied = false, zero = 0, turned = false, touchMode = store.get('mode') === 'touch', sens = Number(store.get('sens') ?? 1);
let aid = store.get('aid') !== '0'; const FULL = [42, 32, 23], SENS = ['迟缓', '标准', '灵敏'];
function layoutScreen() { const w = innerWidth, hh = innerHeight; turned = hh > w && joined; document.documentElement.style.setProperty('--w', w + 'px'); document.documentElement.style.setProperty('--h', hh + 'px'); app.classList.toggle('turn', turned); }
addEventListener('resize', layoutScreen); addEventListener('orientationchange', () => setTimeout(layoutScreen, 250)); layoutScreen();
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return; if (!seen) { seen = true; setMode(touchMode); } const b = e.beta * RAD, g = e.gamma * RAD, dx = Math.cos(b) * Math.sin(g), dy = -Math.sin(b);
  const a = ((screen.orientation?.angle ?? window.orientation ?? 0) + (turned ? 90 : 0)) * RAD, side = dx * Math.cos(a) - dy * Math.sin(a); raw = Math.asin(Math.max(-1, Math.min(1, side))) / RAD; push(false);
}
let slideV = 0;
function steer() { if (touchMode || !seen) return slideV; let d = raw - zero; const dead = 1.5; d = Math.abs(d) < dead ? 0 : d - Math.sign(d) * dead; const v = Math.max(-1, Math.min(1, d / FULL[sens])); return v * (0.72 + 0.28 * Math.abs(v)); } // 中间柔和，打满时到底
async function motion() { try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { if (await DeviceOrientationEvent.requestPermission() !== 'granted') { denied = true; return; } } addEventListener('deviceorientation', onTilt); } catch { /* 无传感器 */ } }

$('name').value = store.get('name') || '';
$('join').onsubmit = async (e) => {
  e.preventDefault(); $('name').blur(); const ask = motion(); // iPhone 要求在点击里立刻申请权限
  await ask; store.set('name', $('name').value.trim()); joined = true; layoutScreen(); keepAwake(); if (!up) $('joinmsg').textContent = '正在连接…'; else send({ t: 'join', name: $('name').value });
  document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); setTimeout(() => { setMode(touchMode); }, 900);
};
let lock; async function keepAwake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* 不支持就算了 */ } }
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); else if (joined) keepAwake(); });

function setMode(v) { touchMode = v; const t = v || !seen; $('drive').classList.toggle('touch', t); $('slide').hidden = !t; $('mode').textContent = v ? '改用倾斜转向' : '改用触摸转向'; $('mode').hidden = !seen; $('center').hidden = t; $('sens').hidden = t; $('sens').textContent = '灵敏度：' + SENS[sens]; $('aid').textContent = '转向辅助：' + (aid ? '开' : '关'); $('tip').textContent = denied ? '倾斜权限没有开启。重新打开此页面并点“允许”，或先用触摸转向' : !seen ? '没有读到倾斜传感器，已改用触摸转向' : v ? '左侧滑动转向，右侧油门和刹车' : '横握手机左右转动。油门上推放氮气，刹车上推拉手刹漂移。踩着油门点刹车会甩尾'; }
$('mode').onclick = () => { store.set('mode', touchMode ? 'tilt' : 'touch'); slideV = 0; setMode(!touchMode); }; $('center').onclick = () => { zero = Math.max(-35, Math.min(35, raw)); }; $('sens').onclick = () => { sens = (sens + 1) % 3; store.set('sens', sens); setMode(touchMode); }; $('aid').onclick = () => { aid = !aid; store.set('aid', aid ? '1' : '0'); setMode(touchMode); };
// 退出与结束：比赛中要点两次才生效，免得误触
function twice(el, text, warn, act) { let t; const calm = () => { clearTimeout(t); t = 0; el.classList.remove('sure'); el.textContent = text; }; el.onclick = () => { if (st.phase !== 'lobby' && !t) { el.classList.add('sure'); el.textContent = warn; t = setTimeout(calm, 3500); return; } calm(); act(); }; }
const menu = (v) => { $('menu').hidden = !v; $('endall').hidden = !me?.captain; if (v) { release(); push(true); } };
const leave = () => { menu(false); const mid = st.phase !== 'lobby'; send({ t: 'leave' }); joined = false; me = null; st = { phase: 'lobby' }; show('join'); $('joinmsg').textContent = mid ? '你已退出比赛。想回来就再点“上车”，下一轮开始参赛' : ''; layoutScreen(); }, endAll = () => { menu(false); send({ t: 'end' }); };
twice($('leave'), '退出', '再点一次退出', leave); twice($('quit'), '退出比赛', '再点一次，确认退出', leave); twice($('endall'), '结束整场比赛', '所有人都会结束，再点一次确认', endAll); twice($('stop'), '结束整场比赛', '再点一次，确认结束', endAll);
$('open').onclick = () => menu(true); $('cam').onclick = () => { buzz(10); send({ t: 'cam' }); }; $('back').onclick = () => menu(false); $('start').onclick = () => send({ t: 'go' });

// ---- 踏板：多点触控，手指滑出按钮也不会松开；按在上半段或往上推，就是氮气 / 手刹 ----
const held = { gas: new Map(), brake: new Map() }; let lastSent = '', sentAt = 0; const any = (k, up) => { for (const v of held[k].values()) if (!up || v) return 1; return 0; };
for (const k of ['gas', 'brake']) {
  const el = $(k), high = (e) => { const r = el.getBoundingClientRect(), f = turned ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height, was = held[k].get(e.pointerId); return f < (was ? 0.46 : 0.38); }, paint = () => { el.classList.toggle('on', !!any(k)); el.classList.toggle('up', !!any(k, true)); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } held[k].set(e.pointerId, high(e)); paint(); push(true); });
  el.addEventListener('pointermove', (e) => { if (!held[k].has(e.pointerId)) return; const v = high(e); if (v !== held[k].get(e.pointerId)) { held[k].set(e.pointerId, v); paint(); if (v) buzz(10); push(true); } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, (e) => { held[k].delete(e.pointerId); paint(); push(true); });
}
let looking = false; { const el = $('look'), set = (v) => { looking = v; el.classList.toggle('on', v); push(true); }; el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } set(true); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => looking && set(false)); }
function release() { looking = false; $('look').classList.remove('on'); for (const k in held) { held[k].clear(); $(k).classList.remove('on', 'up'); } }
{ const el = $('slide'); let id = null, ox = 0; const pos = (e) => (turned ? e.clientY : e.clientX); el.addEventListener('pointerdown', (e) => { id = e.pointerId; ox = pos(e); el.setPointerCapture(id); }); el.addEventListener('pointermove', (e) => { if (e.pointerId === id) slideV = Math.max(-1, Math.min(1, (pos(e) - ox) / 85)); }); for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, (e) => { if (e.pointerId === id) { id = null; slideV = 0; } }); }
for (const ev of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart']) document.addEventListener(ev, (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });

function push(now) { // 变化才发，最多 60 次/秒；没变化时每 200ms 报一次平安
  if (!joined || !up || $('drive').hidden) return; const t = performance.now(), m = [Math.round(steer() * 200) / 200, any('gas'), any('brake') && !any('brake', true) ? 1 : 0, any('gas', true), any('brake', true), looking ? 1 : 0, aid ? 1 : 0], s = m.join(); if (!now && ((s === lastSent && t - sentAt < 200) || t - sentAt < 14)) return; lastSent = s; sentAt = t; send(m);
}
const bar = $('bar').firstChild, knob = $('slide').firstElementChild, wheel = $('wheel').firstElementChild;
(function loop() { requestAnimationFrame(loop); if (!joined) return; const v = steer(); push(false); if (!$('drive').hidden) { bar.style.transform = `translateX(${v * 228}%)`; if (!$('slide').hidden) knob.style.transform = `translateX(${v * 228}%)`; } else wheel.style.transform = `rotate(${v * 90}deg)`; })();
setMode(touchMode); connect();
