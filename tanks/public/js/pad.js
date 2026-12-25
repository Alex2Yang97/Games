// 手机手柄：四向摇杆、开炮、冲刺
import { COLORS, COLOR_NAMES, STYLES, TEAMS } from './shared.js';
import { L, lang, nth, onLang } from './i18n.js';

const $ = (id) => document.getElementById(id), app = $('app'), root = document.documentElement;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 无痕模式 */ } } };
let token = store.get('token');
if (!token) { token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('token', token); }
let joined = false, me = null, st = { phase: 'lobby' }, taken = [];

// ---- 连接 ----
let ws = null, up = false;
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const join = () => send({ t: 'join', name: $('name').value, lang });
function online(v) { up = v; $('net').hidden = v || !joined; if (v && joined) join(); }
function connect() {
  const mine = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=pad&k=${token}`);
  const slow = setTimeout(() => { if (mine.readyState !== 1) mine.close(); }, 3000);
  ws.onopen = () => { clearTimeout(slow); online(true); };
  ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => { clearTimeout(slow); online(false); setTimeout(connect, 400); };
}
const buzz = (p) => { if (navigator.userActivation?.hasBeenActive === false) return; try { navigator.vibrate?.(p); } catch { /* 不支持 */ } };
function receive(m) {
  if (m.t === 'you') { me = m; $('joinmsg').textContent = ''; render(); }
  else if (m.t === 'state') { if (st.phase !== m.phase) $('menu').hidden = true; st = m; taken = m.taken || taken; render(); } // 开局时收起菜单
  else if (m.t === 'cool') { dashEnd = performance.now() + m.ms; }
  else if (m.t === 'hit') { buzz(m.dead ? [60, 40, 120] : 40); app.classList.remove('hit'); void app.offsetWidth; app.classList.add('hit'); }
  else if (m.t === 'buzz') buzz(m.p);
  else if (m.t === 'full') reset(L('已经坐满 8 人了'));
  else if (m.t === 'kicked') reset(L('你已离开游戏，可以重新加入'));
}
function reset(text = '') { joined = false; me = null; st = { phase: 'lobby' }; release(); $('menu').hidden = true; $('play').hidden = true; $('join').hidden = false; $('joinmsg').textContent = text; layout(); }

// ---- 显示 ----
function cover() { // 盖在手柄上的文字；返回空表示可以操作
  if (!me.host) return [L('等待电脑'), L('请在电脑上打开游戏页面')];
  if (st.phase === 'lobby') return null;
  if (st.phase === 'paused') return [L('已暂停'), L('在电脑上继续')];
  if (st.wait) return [L('对战进行中'), L('下一局自动加入')];
  if (st.phase === 'result') return [st.mode === 'ffa' ? L('第 {n} 名', { n: st.rank, nth: nth(st.rank) }) : st.won === null ? L('平局') : st.won ? L('胜利！') : L('失败'), L('击毁 {k}，被毁 {d}', { k: st.kills, d: st.deaths })];
  if (st.out) return [L('你已出局'), L('看队友能不能守住')];
  return null;
}
function render() {
  if (!joined || !me) return;
  const lobby = st.phase === 'lobby', hex = COLORS[lobby ? me.color : st.color ?? me.color], c = cover();
  root.dataset.style = me.style; root.style.setProperty('--c', hex); root.style.setProperty('--ink', '#14120c');
  $('join').hidden = true; $('play').hidden = false; $('cover').hidden = !c; if (c) { [$('c1').textContent, $('c2').textContent] = c; release(); }
  $('again').hidden = $('lobby').hidden = !(me.captain && me.host && st.phase === 'result');
  $('start').hidden = !(lobby && me.captain && me.host);
  const team = me.mode === 'team';
  $('stat').textContent = lobby ? (team ? L(TEAMS[me.team].name) : me.captain ? L('试玩中') : L('等房主开始')) : [st.lives ? '♥'.repeat(Math.min(9, st.lives)) : '', L('击毁 {k}', { k: st.kills || 0 }), '★'.repeat(st.star || 0)].filter(Boolean).join('  ');
  $('colorbox').hidden = !lobby; $('stylebox').hidden = !me.captain || !me.host; $('team').hidden = !(lobby && team); $('endall').hidden = lobby || !me.captain;
  $('colors').replaceChildren(...COLORS.map((h, i) => { const b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--k', h); b.setAttribute('aria-label', L(COLOR_NAMES[i])); b.setAttribute('aria-pressed', i === me.color); b.disabled = i !== me.color && taken.includes(i); b.onclick = () => send({ t: 'color', c: i }); return b; }));
  $('styles').replaceChildren(...STYLES.map((s) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = L(s.name); b.setAttribute('aria-pressed', s.id === me.style); b.onclick = () => send({ t: 'set', k: 'style', v: s.id }); return b; }));
}

// ---- 布局：始终横向 ----
let turned = false;
function layout() {
  const w = innerWidth, h = innerHeight; turned = h > w && joined;
  root.style.setProperty('--w', w + 'px'); root.style.setProperty('--h', h + 'px'); root.style.setProperty('--u', Math.min(w, h, Math.max(w, h) * 0.55) / 100 + 'px'); app.classList.toggle('turn', turned);
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250)); layout();
const local = (e) => (turned ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY]);

// ---- 摇杆：手指按在左半边哪里，摇杆就从哪里开始；只认四个方向 ----
let dir = -1, stick = null, ox = 0, oy = 0, held = 0, dashEnd = 0;
const zone = $('zone'), pad = $('stick'), knob = pad.lastElementChild, arrows = [...pad.querySelectorAll('b')], unit = () => parseFloat(root.style.getPropertyValue('--u'));
function steer(dx, dy) {
  const r = unit() * 17, l = Math.hypot(dx, dy), was = dir;
  if (l < r * 0.28) dir = -1;
  else { // 换轴要多推一点，避免在斜角上来回跳
    const bias = dir < 0 ? 1 : dir % 2 ? 1.25 : 0.8, wide = Math.abs(dx) * bias > Math.abs(dy); dir = wide ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  }
  const k = l > r ? r / l : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  if (dir !== was) { arrows.forEach((b, i) => b.classList.toggle('on', i === dir)); if (dir >= 0) buzz(6); push(); }
}
zone.addEventListener('pointerdown', (e) => {
  if (stick !== null) return; e.preventDefault(); stick = e.pointerId; try { zone.setPointerCapture(stick); } catch { /* 合成事件 */ }
  const [x, y] = local(e), z = zone.getBoundingClientRect(), left = turned ? z.top : z.left, top = turned ? innerWidth - z.right : z.top;
  const cx = left + zone.offsetWidth / 2, cy = top + zone.offsetHeight * 0.57;
  if (Math.hypot(x - cx, y - cy) < unit() * 28) { ox = cx; oy = cy; steer(x - ox, y - oy); } // 按在摇杆上：直接朝那个方向走
  else { ox = x; oy = y; pad.style.left = x - left + 'px'; pad.style.top = y - top + 'px'; }
});
zone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick) return; const [x, y] = local(e), far = unit() * 28, l = Math.hypot(x - ox, y - oy);
  if (l > far) { ox = x - ((x - ox) * far) / l; oy = y - ((y - oy) * far) / l; } // 手指走远时摇杆跟上，反向不用拖很久
  steer(x - ox, y - oy);
});
for (const ev of ['pointerup', 'pointercancel']) zone.addEventListener(ev, (e) => { if (e.pointerId !== stick) return; stick = null; pad.style.left = pad.style.top = ''; steer(0, 0); });
for (const [id, bit] of [['fire', 1], ['dash', 2]]) {
  const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } held |= bit; b.classList.add('on'); buzz(8); push(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { if (held & bit) { held &= ~bit; b.classList.remove('on'); push(); } });
}
function release() { held = 0; stick = null; pad.style.left = pad.style.top = ''; $('fire').classList.remove('on'); $('dash').classList.remove('on'); steer(0, 0); push(); }
for (const ev of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'touchmove']) document.addEventListener(ev, (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false });
let lastSent = '', sentAt = 0;
function push(beat = false) { // 变化时立刻发；没变化时每 250 毫秒报一次平安
  if (!joined || !up) return; const m = [dir, held], s = m.join(), t = performance.now(); if (s === lastSent && !(beat && t - sentAt > 250)) return; lastSent = s; sentAt = t; send(m);
}
(function loop() { requestAnimationFrame(loop); push(true); $('dash').style.setProperty('--full', 100 - Math.max(0, (dashEnd - performance.now()) / 35) + '%'); })();

// ---- 加入、菜单 ----
$('name').value = store.get('name') || '';
const awake = async () => { try { await navigator.wakeLock?.request('screen'); } catch { /* 普通 HTTP 下不可用 */ } };
$('join').onsubmit = (e) => {
  e.preventDefault(); $('name').blur(); store.set('name', $('name').value.trim()); joined = true; layout(); awake();
  if (up) join(); else $('joinmsg').textContent = L('正在连接…');
  root.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
};
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); else if (joined) awake(); });
const calms = [];
function twice(el, text, act) { // 点两次才执行
  let t = 0; const calm = () => { clearTimeout(t); t = 0; el.classList.remove('sure'); el.textContent = L(text); }; calms.push(calm);
  el.onclick = () => { if (!t) { el.classList.add('sure'); el.textContent = L('再点一次确认'); t = setTimeout(calm, 3000); } else { calm(); act(); } };
}
twice($('quit'), '退出游戏', () => { send({ t: 'leave' }); reset(); });
twice($('endall'), '结束这一局', () => { $('menu').hidden = true; send({ t: 'end' }); });
$('open').onclick = () => { release(); $('menu').hidden = false; };
$('back').onclick = () => { $('menu').hidden = true; };
$('team').onclick = () => send({ t: 'team', v: 1 - me.team });
$('start').onclick = $('again').onclick = () => send({ t: 'go' });
$('lobby').onclick = () => send({ t: 'end' });
onLang(() => { calms.forEach((f) => f()); $('joinmsg').textContent = ''; render(); });
connect();
