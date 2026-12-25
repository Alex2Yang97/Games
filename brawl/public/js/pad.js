// 手机手柄：选人、摇杆、按键
import { COLORS, ICONS } from './shared.js';
import { CHARS, charOf } from './sim/fighters.js';
import { L, lang, nth, onLang } from './i18n.js';
const $ = (id) => document.getElementById(id), app = $('app');
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 无痕模式 */ } } };
let token = store.get('token'); if (!token) { token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set('token', token); }
let joined = false, me = null, st = { phase: 'lobby' };

// ---- 连接 ----
let ws = null, up = false;
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
function online(v) { up = v; $('net').hidden = v || !joined; if (v && joined) send({ t: 'join', name: $('name').value, lang }); }
function connect() {
  const mine = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=pad&k=${token}`), t = setTimeout(() => { if (mine.readyState !== 1) mine.close(); }, 3000);
  ws.onopen = () => { clearTimeout(t); online(true); }; ws.onmessage = (e) => receive(JSON.parse(e.data)); ws.onclose = () => { clearTimeout(t); online(false); setTimeout(connect, 400); };
}
const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* 不支持 */ } };
function flash(c) { app.classList.remove('hit', 'ko', 'nice'); void app.offsetWidth; app.classList.add(c); }
function receive(m) {
  if (m.t === 'you') { const old = me; me = m; const c = COLORS[m.color], s = document.documentElement.style; s.setProperty('--c', c.hex); s.setProperty('--ink', c.ink); $('joinmsg').textContent = ''; if (!old && store.get('char') && store.get('char') !== m.char) send({ t: 'char', c: store.get('char') }); if (old?.char !== m.char) buildButtons(); render(); }
  else if (m.t === 'state') { st = m; if (m.cd) m.cd.forEach((ms, k) => cool(k, ms)); render(); }
  else if (m.t === 'cd') cool(m.k, m.ms);
  else if (m.t === 'full') { joined = false; show('join'); $('joinmsg').textContent = L('已经坐满 8 人了'); }
  else if (m.t === 'kicked') { reset(L('你已离开游戏，可以重新加入')); }
  else if (m.t === 'fx') { if (m.k === 'hit') { flash('hit'); buzz(Math.min(120, 20 + m.v * 5)); } else if (m.k === 'ko') { flash('ko'); buzz([120, 60, 220]); } else if (m.k === 'kill') { flash('nice'); buzz([40, 40, 80]); } else if (m.k === 'nice') buzz(25); }
}
function reset(text = '') { joined = false; me = null; st = { phase: 'lobby' }; $('menu').hidden = true; release(); show('join'); $('joinmsg').textContent = text; layout(); }

// ---- 页面切换 ----
let page = 'join'; const show = (id) => { if (page === id) return; page = id; for (const k of ['join', 'pick', 'wait', 'play']) $(k).hidden = k !== id; if (id !== 'play') release(); };
function render() {
  if (!joined || !me) return; const lobby = st.phase === 'lobby', live = ['count', 'fight'].includes(st.phase) && !st.wait && !st.out, T = $('w1'), S = $('w2');
  if (!me.host) { show('wait'); T.textContent = L('等待电脑'); S.textContent = L('请在电脑上打开游戏页面'); } else if (lobby) show(me.ready ? 'play' : 'pick'); else if (live) show('play'); else {
    show('wait'); if (st.phase === 'paused') { T.textContent = L('已暂停'); S.textContent = L('在电脑上继续'); } else if (st.phase === 'result') { T.textContent = st.wait ? L('本局结束') : st.rank === 1 ? L('胜利！') : L('第 {n} 名', { n: st.rank, nth: nth(st.rank) }); S.textContent = st.wait ? L('下一局自动加入') : L('击飞 {k} 次，造成 {d} 伤害', { k: st.kos, d: st.dealt }); } else if (st.wait) { T.textContent = L('对战进行中'); S.textContent = L('下一局自动加入'); } else { T.textContent = L('已出局'); S.textContent = L('看看谁能笑到最后'); }
  }
  $('next').hidden = !(me.captain && st.phase === 'result'); $('repick').hidden = $('next').hidden; $('stop').hidden = !(me.captain && me.host && !lobby && st.phase !== 'result'); $('endall').hidden = !me.captain || lobby; $('change').hidden = !lobby; if (!lobby && !live) $('menu').hidden = true;
  if (page === 'pick') drawPick();
  if (page === 'play') { $('start').hidden = !(lobby && me.captain); $('pct').textContent = lobby ? L('试玩') : `${st.pct | 0}%`; $('pct').style.color = lobby ? '' : heat(st.pct); $('lives').textContent = lobby ? (me.captain ? '' : L('等房主开始')) : '●'.repeat(Math.max(0, st.stocks || 0)); const u = $('btns').querySelector('.ult'); if (u) { u.style.setProperty('--p', st.ult || 0); const full = st.ult >= 100; if (full && !u.classList.contains('full')) buzz(35); u.classList.toggle('full', full); } }
}
const heat = (p) => `hsl(${Math.max(0, 48 - (p || 0) * 0.3)} 100% ${Math.max(58, 92 - (p || 0) * 0.25)}%)`;
function drawPick() {
  const c = charOf(me.char); $('pick').style.setProperty('--t', c.tone);
  if (!$('chars').children.length) $('chars').replaceChildren(...CHARS.map((q) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.c = q.id; b.style.setProperty('--t', q.tone); b.innerHTML = `<img src="img/${q.id}.webp" alt="" draggable="false"><span>${L(q.name)}</span>`; b.setAttribute('aria-label', L(q.name) + ', ' + L(q.title)); b.onclick = () => { me.char = q.id; store.set('char', q.id); send({ t: 'char', c: q.id }); buildButtons(); drawPick(); buzz(12); }; return b; }));
  for (const b of $('chars').children) b.setAttribute('aria-pressed', b.dataset.c === me.char);
  $('cname').textContent = L(c.name); $('ctitle').textContent = `${L(c.title)} · ${L(c.style)}`; const v = (x, a, b) => Math.round(18 + 82 * Math.max(0, Math.min(1, (x - a) / (b - a)))) + '%';
  $('bars').innerHTML = [[L('速度'), v(c.speed, 7.5, 13)], [L('体重'), v(c.weight, 0.9, 1.35)], [L('攻击'), v(c.kit.heavy.hits[0].d, 11, 17.6)]].map(([n, w]) => `<div>${n}<i style="--v:${w}"></i></div>`).join('');
  $('skills').innerHTML = [...c.skills, c.ult].map((s, i) => `<li>${ICONS[c.id][i]}<div><b>${L(s.name)}</b><p>${L(s.desc)}</p></div></li>`).join('');
}

// ---- 布局：始终横向 ----
let turned = false;
function layout() { const w = innerWidth, h = innerHeight, s = document.documentElement.style; turned = h > w && joined; s.setProperty('--w', w + 'px'); s.setProperty('--h', h + 'px'); s.setProperty('--u', Math.min(w, h, Math.max(w, h) * 0.52) / 100 + 'px'); app.classList.toggle('turn', turned); }
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250)); layout();
const local = (e) => (turned ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY]);

// ---- 按键 ----
const DEFS = [['atk', 1, 21, 23, 31, '攻击'], ['jump', 2, 51, 15, 23, '跳'], ['s1', 4, 49, 43, 23], ['s2', 8, 24, 57, 23], ['ult', 16, 53, 72, 23], ['def', 32, 78, 15, 20, '防御']];
const held = new Map(), coolEnd = [0, 0], coolLen = [1, 1]; let axis = [0, 0];
function buildButtons() {
  const c = charOf(me.char); $('btns').style.setProperty('--t', c.tone);
  $('btns').replaceChildren(...DEFS.map(([k, bit, x, y, d, label]) => {
    const b = document.createElement('button'), n = { s1: 0, s2: 1, ult: 2 }[k], s = n === undefined ? null : n < 2 ? c.skills[n] : c.ult; b.type = 'button'; b.className = k + (n < 2 ? ' sk' : ''); b.style.cssText = `--x:${x};--y:${y};--d:${d}`; b.innerHTML = (s ? ICONS[c.id][n] : ICONS[k]) + `<span>${L(s ? s.name : label)}</span>` + (n < 2 ? '<em></em>' : '');
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } held.set(e.pointerId, bit); b.classList.add('on'); push(true); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, (e) => { if (held.delete(e.pointerId)) { b.classList.remove('on'); push(true); } }); return b;
  }));
}
function cool(k, ms) { coolEnd[k] = performance.now() + ms; if (ms > 0) coolLen[k] = Math.max(ms, charOf(me?.char).skills[k].cd * 1000); }
function release() { held.clear(); axis = [0, 0]; stickId = null; for (const b of $('btns').children) b.classList.remove('on'); knob(); $('stick').classList.remove('on'); push(true); }

// ---- 摇杆：手指按在左半边哪里，摇杆就从哪里开始 ----
let stickId = null, ox = 0, oy = 0; const zone = $('zone'), R = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) * 15;
const knob = () => { const r = R(); $('stick').firstElementChild.style.transform = `translate(${axis[0] * r}px,${-axis[1] * r}px)`; };
zone.addEventListener('pointerdown', (e) => { if (stickId !== null) return; e.preventDefault(); stickId = e.pointerId; try { zone.setPointerCapture(stickId); } catch { /* 合成事件 */ } [ox, oy] = local(e); const s = $('stick'), z = zone.getBoundingClientRect(), left = turned ? z.top : z.left, top = turned ? innerWidth - z.right : z.top; s.style.left = ox - left + 'px'; s.style.top = oy - top + 'px'; s.classList.add('on'); });
zone.addEventListener('pointermove', (e) => { if (e.pointerId !== stickId) return; const [x, y] = local(e), r = R(); let dx = (x - ox) / r, dy = -(y - oy) / r; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; if (l > 1.5) { ox = x - dx * r * 1.5; oy = y + dy * r * 1.5; } } axis = l < 0.16 ? [0, 0] : [dx, dy]; knob(); push(false); });
for (const ev of ['pointerup', 'pointercancel']) zone.addEventListener(ev, (e) => { if (e.pointerId !== stickId) return; stickId = null; axis = [0, 0]; const s = $('stick'); s.style.left = s.style.top = ''; s.classList.remove('on'); knob(); push(true); });
for (const ev of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'touchmove']) document.addEventListener(ev, (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }, { passive: false });

let lastSent = '', sentAt = 0;
function push(now) { // 按键变化立刻发；摇杆最多约 90 次/秒；没变化时每 250ms 报一次平安
  if (!joined || !up) return; let b = 0; for (const v of held.values()) b |= v; const t = performance.now(), m = [Math.round(axis[0] * 50) / 50, Math.round(axis[1] * 50) / 50, b], s = m.join(); if (s === lastSent ? t - sentAt < 250 : !now && t - sentAt < 11) return; lastSent = s; sentAt = t; send(m);
}
(function loop() {
  requestAnimationFrame(loop); if (page !== 'play') return; push(false); const t = performance.now();
  for (const k of [0, 1]) { const b = $('btns').children[2 + k]; if (!b) continue; const left = Math.max(0, coolEnd[k] - t), s = left ? (left / 1000 > 1 ? String(Math.ceil(left / 1000)) : (left / 1000).toFixed(1)) : ''; b.style.setProperty('--cool', (left / coolLen[k]).toFixed(3)); if (b.lastChild.textContent !== s) { b.lastChild.textContent = s; b.classList.toggle('cooling', !!left); } }
})();

// ---- 加入、菜单 ----
$('name').value = store.get('name') || '';
let lock; const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* 普通 HTTP 下不可用 */ } };
$('join').onsubmit = (e) => { e.preventDefault(); $('name').blur(); store.set('name', $('name').value.trim()); joined = true; layout(); awake(); if (!up) $('joinmsg').textContent = L('正在连接…'); else send({ t: 'join', name: $('name').value, lang }); document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); else if (joined) awake(); });
const calms = []; function twice(el, text, warn, act) { let t = 0; const calm = () => { clearTimeout(t); t = 0; el.classList.remove('sure'); el.textContent = L(text); }; calms.push(calm); el.onclick = () => { if (!t) { el.classList.add('sure'); el.textContent = L(warn); t = setTimeout(calm, 3000); return; } calm(); act(); }; }
const leave = () => { send({ t: 'leave' }); reset(); }, end = () => { $('menu').hidden = true; send({ t: 'end' }); };
twice($('leave'), '退出', '确认退出？', leave); twice($('leave2'), '退出', '确认退出？', leave); twice($('quit'), '退出游戏', '再点一次，确认退出', leave); twice($('stop'), '结束对战', '所有人都会结束，再点一次', end); twice($('endall'), '结束对战', '所有人都会结束，再点一次', end);
$('ready').onclick = () => { me.ready = true; send({ t: 'ready', v: true }); buzz(20); render(); }; $('change').onclick = () => { $('menu').hidden = true; me.ready = false; send({ t: 'ready', v: false }); render(); };
$('open').onclick = () => { release(); $('menu').hidden = false; }; $('back').onclick = () => { $('menu').hidden = true; }; $('repick').onclick = () => send({ t: 'end' }); $('start').onclick = $('next').onclick = () => send({ t: 'go' });
onLang(() => { calms.forEach((f) => f()); $('joinmsg').textContent = ''; if (!me) return; $('chars').replaceChildren(); release(); buildButtons(); render(); });
connect();
