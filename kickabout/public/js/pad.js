// 手机手柄：360° 摇杆，射门键可以滑动加弧线，按键文字随球权变化
import { COLORS, COLOR_NAMES, MODES, TEAMS, SHOOT, PASS, SPRINT } from './shared.js';
import { L, lang, onLang } from './i18n.js';

const $ = (id) => document.getElementById(id), app = $('app'), root = document.documentElement;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 无痕模式 */ } } };
let token = store.get('token');
if (!token) { token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('token', token); }
let ctx = 0, joined = false, me = null, st = { phase: 'lobby' }, taken = [];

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
  else if (m.t === 'c') { ctx = m.c; app.classList.toggle('ball', m.c === 1); app.classList.toggle('tired', m.s < 0); $('dash').style.setProperty('--full', Math.abs(m.s) / 0.12 + '%'); $('shoot').classList.toggle('no', m.c === 3 && !!m.card); names(); }
  else if (m.t === 'hit') { buzz([60, 40, 90]); app.classList.remove('hit'); void app.offsetWidth; app.classList.add('hit'); }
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
  if (st.phase === 'result') return [st.wait ? L('比赛结束') : st.won === null ? L('平局') : st.won ? L('胜利！') : st.mode === 'ffa' ? L('第 {n} 名', { n: st.rank }) : L('输了'), st.wait ? '' : L('进球 {a}  助攻 {b}  抢断 {c}', { a: st.goals, b: st.assists, c: st.steals })];
  if (st.wait) return [L('比赛进行中'), L('没有空位，下一场自动加入')];
  return null;
}
const ACTIONS = { 0: ['射门', '传球'], 1: ['射门', '传球'], 2: ['射门', '要球'], 3: ['铲球', '抢断'], 4: ['滑跪', '后空翻'], 5: ['跳过', '跳过'] };
function names() { const [a, b] = ACTIONS[ctx] || ACTIONS[0]; $('shoot').firstElementChild.textContent = L(a); $('pass').firstElementChild.textContent = L(b); $('dash').firstElementChild.textContent = ctx === 4 ? L('飞机') : L('加速'); $('tip').hidden = ctx === 3 || ctx > 3; }
function render() {
  if (!joined || !me) return;
  const lobby = st.phase === 'lobby', c = cover(), side = st.side ?? me.team, mode = lobby ? me.mode : st.mode;
  root.style.setProperty('--c', COLORS[me.color]); root.style.setProperty('--t', mode === 'ffa' ? '#2b3a33' : mode === 'cup' ? '#9c2026' : side ? '#1c469f' : '#9c2026');
  $('join').hidden = true; $('play').hidden = false; $('cover').hidden = !c; if (c) { [$('c1').textContent, $('c2').textContent] = c; release(); }
  $('again').hidden = $('lobby').hidden = !(me.captain && me.host && st.phase === 'result'); $('again').textContent = st.next ? L('下一场') : L('再来一局');
  $('start').hidden = !(lobby && me.captain && me.host);
  const team = me.mode === 'team', s = st.score || [];
  $('stat').textContent = [st.num && `${st.num} ${L('号')}`, lobby ? (team ? L(TEAMS[me.team].name) : '') : s.length > 1 ? `${L(TEAMS[side].name)} ${s[side]} : ${s[1 - side]}` : L('得分 {n}', { n: s[0] ?? 0 }), lobby && (me.captain ? L('热身中') : L('等房主开始'))].filter(Boolean).join('  ');
  $('colorbox').hidden = !lobby; $('modebox').hidden = !lobby || !me.captain || !me.host; $('team').hidden = !(lobby && team); $('endall').hidden = lobby || !me.captain; names();
  $('colors').replaceChildren(...COLORS.map((h, i) => { const b = document.createElement('button'); b.type = 'button'; b.style.setProperty('--k', h); b.setAttribute('aria-label', L(COLOR_NAMES[i])); b.setAttribute('aria-pressed', i === me.color); b.disabled = i !== me.color && taken.includes(i); b.onclick = () => send({ t: 'color', c: i }); return b; }));
  $('modes').replaceChildren(...MODES.map((s) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = L(s.name); b.setAttribute('aria-pressed', s.id === me.mode); b.onclick = () => send({ t: 'set', k: 'mode', v: s.id }); return b; }));
}

// ---- 布局：始终横向 ----
let turned = false;
function layout() {
  const w = innerWidth, h = innerHeight; turned = h > w && joined;
  root.style.setProperty('--w', w + 'px'); root.style.setProperty('--h', h + 'px'); root.style.setProperty('--u', Math.min(w, h, Math.max(w, h) * 0.55) / 100 + 'px'); app.classList.toggle('turn', turned);
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250)); layout();
const local = (e) => (turned ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY]);

// ---- 摇杆：手指按在左半边哪里，摇杆就从哪里开始，任意角度都行 ----
let sx = 0, sy = 0, stick = null, ox = 0, oy = 0, held = 0, cx = 0, cy = 0;
const zone = $('zone'), pad = $('stick'), knob = pad.lastElementChild, unit = () => parseFloat(root.style.getPropertyValue('--u'));
function steer(dx, dy) { const r = unit() * 17, l = Math.hypot(dx, dy), k = l > r ? r / l : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; sx = Math.round((dx * k * 100) / r); sy = Math.round((dy * k * 100) / r); }
zone.addEventListener('pointerdown', (e) => {
  if (stick !== null) return; e.preventDefault(); stick = e.pointerId; try { zone.setPointerCapture(stick); } catch { /* 合成事件 */ }
  const [x, y] = local(e), z = zone.getBoundingClientRect(), left = turned ? z.top : z.left, top = turned ? innerWidth - z.right : z.top;
  const cx = left + zone.offsetWidth / 2, cy = top + zone.offsetHeight * 0.57;
  if (Math.hypot(x - cx, y - cy) < unit() * 28) { ox = cx; oy = cy; steer(x - ox, y - oy); } // 按在摇杆上：直接朝那个方向开
  else { ox = x; oy = y; pad.style.left = x - left + 'px'; pad.style.top = y - top + 'px'; }
});
zone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick) return; const [x, y] = local(e), far = unit() * 28, l = Math.hypot(x - ox, y - oy);
  if (l > far) { ox = x - ((x - ox) * far) / l; oy = y - ((y - oy) * far) / l; } // 手指走远时摇杆跟上，反向不用拖很久
  steer(x - ox, y - oy);
});
for (const ev of ['pointerup', 'pointercancel']) zone.addEventListener(ev, (e) => { if (e.pointerId !== stick) return; stick = null; pad.style.left = pad.style.top = ''; steer(0, 0); push(); });
const dot = $('shoot').lastElementChild; let aimId = null, ax = 0, ay = 0;
function bend(dx, dy) { const r = unit() * 19, l = Math.hypot(dx, dy), k = l > r ? r / l : 1; cx = Math.round((dx * k * 100) / r); cy = Math.round((dy * k * 100) / r); dot.style.transform = `translate(${dx * k}px,${dy * k}px)`; }
for (const [id, bit] of [['shoot', SHOOT], ['pass', PASS], ['dash', SPRINT]]) {
  const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } if (ctx === 5) return send({ t: 'skip' }); if (bit === SHOOT) { aimId = e.pointerId; [ax, ay] = local(e); bend(0, 0); } held |= bit; b.classList.add('on'); buzz(8); push(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { if (held & bit) { held &= ~bit; b.classList.remove('on'); push(); if (bit === SHOOT) { aimId = null; bend(0, 0); } } }); // 先把弧线随松手一起发出去，再归零
}
$('shoot').addEventListener('pointermove', (e) => { if (e.pointerId === aimId) { const [x, y] = local(e); bend(x - ax, y - ay); } });
function release() { held = 0; stick = aimId = null; pad.style.left = pad.style.top = ''; for (const b of ['shoot', 'pass', 'dash']) $(b).classList.remove('on'); steer(0, 0); bend(0, 0); push(); }
for (const ev of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'touchmove']) document.addEventListener(ev, (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false });
let lastSent = '', sentAt = 0;
function push(beat = false) { // 变化时立刻发；没变化时每 250 毫秒报一次平安
  if (!joined || !up) return; const m = [sx, sy, held, cx, cy], s = m.join(), t = performance.now(); if (s === lastSent && !(beat && t - sentAt > 250)) return; lastSent = s; sentAt = t; send(m);
}
(function loop() { requestAnimationFrame(loop); push(true); })();

// ---- 加入、菜单 ----
$('name').value = store.get('name') || '';
const awake = async () => { try { await navigator.wakeLock?.request('screen'); } catch { /* 普通 HTTP 下不可用 */ } };
$('join').onsubmit = (e) => {
  e.preventDefault(); $('name').blur(); store.set('name', $('name').value.trim()); joined = true; layout(); awake(); names();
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
twice($('endall'), '结束这一场', () => { $('menu').hidden = true; send({ t: 'end' }); });
$('open').onclick = () => { release(); $('menu').hidden = false; };
$('back').onclick = () => { $('menu').hidden = true; };
$('team').onclick = () => send({ t: 'team', v: 1 - me.team });
$('start').onclick = $('again').onclick = () => send({ t: 'go' });
$('lobby').onclick = () => send({ t: 'end' });
onLang(() => { calms.forEach((f) => f()); $('joinmsg').textContent = ''; render(); });
connect();
