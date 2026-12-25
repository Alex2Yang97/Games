// 大厅（可直接试玩）→ 对战 → 结算 的完整流程
import { createView, tone } from './view.js';
import { Brawl, TICK, BTN } from '../sim/brawl.js';
import { think } from '../sim/bot.js';
import { STAGES } from '../sim/stages.js';
import { CHARS, charOf } from '../sim/fighters.js';
import { COLORS } from '../shared.js';
import { L, onLang } from '../i18n.js';
import * as snd from './audio.js';

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'html') e.innerHTML = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat().filter((x) => x != null)); return e; };
const paint = (c, char) => `--c:${tone(c)};--ink:${COLORS[c]?.ink || '#fff'}` + (char ? `;--t:${charOf(char).tone}` : ''), face = (id) => h('img', { src: `img/${id}.webp`, alt: '', draggable: 'false' });
const BOT_NAMES = ['铁憨憨', '小旋风', '不服来战', '老六', '一拳', '躲猫猫', '大力', '咸鱼'];
const cfg = Object.assign({ stocks: 3, time: 180, fill: 4, level: 1, items: true, stage: 'random' }, (() => { try { return JSON.parse(localStorage.getItem('brawl')); } catch { return null; } })()), keep = () => localStorage.setItem('brawl', JSON.stringify(cfg));
let info = { join: location.origin }, roster = [], phase = 'lobby', w = null, stage = null, paused = false, slow = 1, slowT = 0, lastStage = '';
const inputs = new Map(), view = createView($('gl'));

// ---- 与服务器通信 ----
let ws; const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const input = (id) => { let i = inputs.get(id); if (!i) inputs.set(id, (i = { x: 0, y: 0, held: 0, edge: 0, at: 0 })); return i; };
function connect() {
  let dead = false; ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=host`);
  ws.onopen = () => { notice(''); send({ t: 'phase', phase: phase === 'lobby' ? 'lobby' : 'match' }); padCache.clear(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data); if (Array.isArray(m)) { const i = input(m[0]); i.x = m[1]; i.y = m[2]; i.edge |= m[3] & ~i.held; i.held = m[3]; i.at = performance.now(); return; }
    if (m.t === 'roster') { const grew = m.list.length > roster.length; roster = m.list; padCache.clear(); if (phase === 'lobby') { if (grew) snd.play('join'); syncLobby(); drawLobby(); } }
    else if (m.t === 'go') { if (phase !== 'fight') startMatch(); } else if (m.t === 'end') { if (phase !== 'lobby') toLobby(); } else if (m.t === 'left') playerLeft(m.id); else if (m.t === 'replaced') { dead = true; paused = true; notice(L('游戏已在另一个窗口打开，这个窗口可以关闭。')); }
  };
  ws.onclose = () => { if (!dead) { notice(L('与本地服务器断开，正在重连…')); setTimeout(connect, 800); } };
}
function notice(s) { $('notice').className = ''; $('notice').hidden = !s; $('notice').textContent = s; } let toastT; const toast = (s) => { notice(s); $('notice').className = 'calm'; clearTimeout(toastT); toastT = setTimeout(() => { if ($('notice').textContent === s) notice(''); }, 4000); };
const match = () => phase === 'fight';

// ---- 键盘玩家 ----
const KEY = { KeyJ: BTN.ATK, Space: BTN.JUMP, KeyK: BTN.S1, KeyL: BTN.S2, KeyI: BTN.ULT, KeyU: BTN.DEF, ShiftLeft: BTN.DEF }, keys = new Set();
addEventListener('keydown', (e) => { snd.unlock(); if (e.target.tagName === 'BUTTON' && ['Space', 'Enter'].includes(e.code) && !match()) return; if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return; keys.add(e.code); if (KEY[e.code]) input('k1').edge |= KEY[e.code]; if (e.code === 'Escape' && match()) setPaused(!paused); if (e.code === 'KeyF' && e.altKey) $('fps').hidden = !$('fps').hidden; });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); addEventListener('pointerdown', () => snd.unlock());
function readInputs() {
  const now = performance.now(), k = input('k1'), on = (...c) => c.some((q) => keys.has(q)); k.x = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'); k.y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'); k.held = 0; for (const c in KEY) if (keys.has(c)) k.held |= KEY[c]; k.at = now;
  for (const f of w.fighters) { if (f.bot || f.out) continue; const i = inputs.get(f.id), p = roster.find((r) => r.id === f.id); if (!p?.online && phase === 'fight') { f.away = true; think(w, f); continue; } f.away = false; if (!i || now - i.at > 1500) { f.in.x = f.in.y = f.in.held = 0; continue; } f.in.x = i.x; f.in.y = i.y; f.in.held = i.held; f.in.edge |= i.edge; i.edge = 0; }
}

// ---- 大厅：准备好的人可以在场上自由试招 ----
function setPhase(p) { phase = p; document.body.dataset.phase = p; $('menu').hidden = p !== 'fight'; send({ t: 'phase', phase: p === 'lobby' ? 'lobby' : 'match' }); padCache.clear(); }
const pickStage = () => { let l = STAGES.filter((s) => s.id === cfg.stage); if (!l.length) l = STAGES.filter((s) => s.id !== lastStage); return l[Math.floor(Math.random() * l.length)]; };
const pub = (p) => ({ id: p.id, name: p.name, color: p.color, char: p.char });
function toLobby() { setPaused(false); setPhase('lobby'); clearHud(); if (!stage || (cfg.stage !== 'random' && cfg.stage !== stage.id)) stage = pickStage(); buildLobby(); drawLobby(); snd.music(stage.id, 0.35); }
function buildLobby() { view.load(stage); const ready = roster.filter((p) => p.ready); w = new Brawl(stage, ready.map(pub), { practice: true, seed: Date.now() & 0xffff }); w.demo = !ready.length; if (w.demo) { const l = [...CHARS].sort(() => Math.random() - 0.5).slice(0, 4); l.forEach((c, i) => w.add({ id: 'demo' + i, name: L(c.name), zh: c.name, color: i, char: c.id, bot: true, level: 1 })); } else w.add({ id: 'dummy', name: L('木桩'), zh: '木桩', color: 99, char: 'golem', bot: true, idle: true }); }
function syncLobby() {
  const ready = roster.filter((p) => p.ready); if (!!w.demo === !!ready.length || w.fighters.length > 40) return buildLobby();
  for (const f of w.fighters) if (!f.bot && !f.quit && !ready.some((p) => p.id === f.id && p.char === f.char && p.color === f.color)) w.leave(f); for (const p of ready) { const f = w.fighters.find((q) => q.id === p.id && !q.quit); if (f) f.name = p.name; else w.add(pub(p)); }
}
function startMatch() {
  if (phase === 'fight') return; const people = roster.filter((p) => p.online).map(pub); if (!people.length) return; const used = new Set(people.map((p) => p.color)), chars = new Set(people.map((p) => p.char));
  for (let i = 0; (people.length < cfg.fill || people.length < 2) && i < 8; i++) { const color = COLORS.findIndex((_, k) => !used.has(k)); used.add(color); const l = CHARS.filter((c) => !chars.has(c.id)), c = l[Math.floor(Math.random() * l.length)] || CHARS[Math.floor(Math.random() * 8)]; chars.add(c.id); people.push({ id: 'bot' + i, name: L(BOT_NAMES[i]), zh: BOT_NAMES[i], color, char: c.id, bot: true, level: cfg.level }); }
  people.sort(() => Math.random() - 0.5); if (cfg.stage !== 'random' || phase === 'result' || lastStage) stage = pickStage(); lastStage = stage.id; view.load(stage); w = new Brawl(stage, people, { stocks: cfg.stocks, time: cfg.time, items: cfg.items, seed: (Math.random() * 1e9) | 0 }); inputs.forEach((i) => { i.edge = 0; }); setPaused(false); $('screen').replaceChildren(); $('feed').replaceChildren(); setPhase('fight'); buildHud(); big(L(stage.name), 'sm hot'); snd.music(stage.id, 1);
}
function playerLeft(id) { if (phase !== 'fight') return; const f = w.fighters.find((q) => q.id === id && !q.bot); if (!f || f.out) return; w.leave(f); toast(L('{name} 退出了对战', { name: f.name })); if (!w.fighters.some((q) => !q.bot && !q.quit)) { toLobby(); toast(L('所有玩家都退出了')); } else if (paused) setPaused(true); }
function finish() { const r = w.ranking, f = r[0]; Object.assign(f, { out: false, respawn: 0, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, move: null, stun: 0, frozen: 0, burn: 0, slow: 0, inv: 0, shield: false, dodge: 0, ledge: 0, ground: w.plats[0], flash: 0, stop: 0 }); w.shots = []; w.zones = []; w.pickups = []; slow = 1; setPhase('result'); clearHud(); drawResult(r); snd.play('win'); snd.music(stage.id, 0.35); sendPads(true); }
function setPaused(v) {
  paused = v; $('pause')?.remove(); if (!v) return; const live = w.fighters.filter((f) => !f.bot && !f.quit);
  document.body.append(h('div', { id: 'pause' }, h('section', {}, h('h2', {}, L('已暂停')), h('button', { class: 'go', onclick: () => setPaused(false) }, L('继续对战')), h('button', { onclick: () => { phase = 'result'; startMatch(); } }, L('重新开始')), h('button', { onclick: toLobby }, L('回到大厅')), h('h3', {}, L('让某位玩家退出')), live.map((f) => h('button', { onclick: () => { playerLeft(f.id); send({ t: 'kick', id: f.id }); } }, f.name))))); $('pause').querySelector('.go').focus();
}

// ---- 界面 ----
const choice = (label, key, opts, then) => h('fieldset', {}, h('legend', {}, label), h('div', { class: 'seg' }, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cfg[key] === v), onclick: () => { cfg[key] = v; keep(); then?.(); drawLobby(); } }, t))));
function drawLobby() {
  if (phase !== 'lobby') return; const n = roster.filter((p) => p.online).length, cyc = (p, d) => send({ t: 'char', id: p.id, c: CHARS[(CHARS.findIndex((c) => c.id === p.char) + d + 8) % 8].id });
  $('screen').replaceChildren(h('section', { class: 'lobby' },
    h('aside', {}, h('h1', {}, L('大乱斗')), h('div', { class: 'qr', html: qrSvg(info.join, L('扫码加入')) }), h('p', { class: 'url' }, info.join.replace(/\/$/, '')), h('ol', {}, h('li', {}, L('手机连同一 Wi-Fi，用相机扫码')), h('li', {}, L('选好角色，就能在场上试招')), h('li', {}, L('把对手打出场外就赢'))),
      h('div', { class: 'opts' }, choice(L('场地'), 'stage', [['random', L('随机')], ...STAGES.map((s) => [s.id, L(s.name)])], () => { if (cfg.stage !== 'random' && cfg.stage !== stage.id) { stage = pickStage(); buildLobby(); snd.music(stage.id, 0.35); } }), choice(L('每人几条命'), 'stocks', [[1, '1'], [2, '2'], [3, '3'], [5, '5']]), choice(L('时间'), 'time', [[120, L('{n} 分钟', { n: 2 })], [180, L('{n} 分钟', { n: 3 })], [300, L('{n} 分钟', { n: 5 })]]), choice(L('电脑补位'), 'fill', [[0, L('不要')], [4, L('到 {n} 人', { n: 4 })], [6, L('到 {n} 人', { n: 6 })], [8, L('到 {n} 人', { n: 8 })]]), choice(L('电脑水平'), 'level', [[0, L('轻松')], [1, L('普通')], [2, L('高手')]]), choice(L('掉落道具'), 'items', [[true, L('开')], [false, L('关')]]))),
    h('div', { class: 'aside2' }, h('div', { class: 'team' }, Array.from({ length: 8 }, (_, i) => roster[i]).map((p) => (p ? h('div', { class: 'slot on' + (p.online ? '' : ' off'), style: paint(p.color) }, face(p.char), h('span', { class: 'nm' }, p.name), h('small', {}, !p.online ? L('已断线') : `${L(charOf(p.char).name)} · ${p.ready ? L('已就位') : L('选人中')}`), h('button', { class: 'x', 'aria-label': L('移除{name}', { name: p.name }), onclick: () => send({ t: 'kick', id: p.id }) }, '×'), p.kind === 'key' ? [h('button', { class: 'sw l', 'aria-label': L('上一个角色'), onclick: () => cyc(p, -1) }, '‹'), h('button', { class: 'sw r', 'aria-label': L('下一个角色'), onclick: () => cyc(p, 1) }, '›')] : null) : h('div', { class: 'slot' }, L('等待加入'))))),
      h('div', { class: 'bar' }, roster.some((p) => p.id === 'k1') ? h('p', {}, L('键盘：WASD 移动，空格跳，J 攻击，K / L 技能，I 大招，U 防御')) : h('button', { class: 'key', type: 'button', disabled: roster.length >= 8, onclick: () => send({ t: 'addKey', name: L('键盘') }) }, L('没带手机？用键盘加入')), h('button', { class: 'go', disabled: !n, onclick: startMatch }, n ? L('{n} 人，开始对战', { n }) : L('等待玩家加入'))))));
}
function drawResult(r) {
  const f = r[0], many = r.length > 6; $('screen').replaceChildren(h('section', { class: 'result', style: paint(f.color) }, h('h2', {}, L('{name} 获胜', { name: f.name })), h('table', { class: many ? 'many' : '' }, h('thead', {}, h('tr', {}, ['名次', '', '击飞', '坠落', '伤害'].map((t) => h('th', {}, L(t))))), h('tbody', {}, r.map((q, i) => h('tr', { style: paint(q.color) + `;--i:${i}` }, h('td', {}, String(q.rank)), h('td', { class: 'who' }, face(q.char), h('div', { class: 'nm' }, q.name)), h('td', {}, String(q.kos)), h('td', {}, String(q.falls)), h('td', {}, String(Math.round(q.dealt))))))), h('div', { class: 'row' }, h('button', { onclick: toLobby }, L('回到选人')), h('button', { class: 'go', onclick: startMatch }, L('再来一局')))));
}

// ---- 战斗中的 HUD ----
let cards = [], tags = []; const pos = {};
function clearHud() { $('hud').replaceChildren(); $('tags').replaceChildren(); $('big').replaceChildren(); $('cutin').replaceChildren(); $('feed').replaceChildren(); $('clock').hidden = true; cards = []; tags = []; }
function buildHud() { clearHud(); $('clock').hidden = false; $('hud').classList.toggle('many', w.fighters.length > 5); cards = [...w.fighters].sort((a, b) => a.color - b.color).map((f) => { const c = { f, v: {}, pct: h('div', { class: 'pct' }), st: h('div', { class: 'st' }), ul: h('i') }; c.el = h('div', { class: 'fc', style: paint(f.color, f.char) }, face(f.char), h('div', { class: 'nm' }, f.name), c.pct, c.st, h('div', { class: 'ul' }, c.ul)); $('hud').append(c.el); return c; }); }
const heat = (p) => `hsl(${Math.max(0, 48 - p * 0.3)} 100% ${Math.max(58, 100 - p * 0.33)}%)`, once = (c, k, v, f) => { if (c.v[k] !== v) { c.v[k] = v; f(v); } };
function hud() {
  for (const c of cards) { const f = c.f; once(c, 'out', f.out, (v) => { c.el.classList.toggle('out', v); }); once(c, 'pct', f.out ? 'x' : Math.floor(f.pct), (v) => { if (v === 'x') { c.pct.textContent = f.quit ? L('已退出') : L('出局'); return; } c.pct.replaceChildren(String(v), h('small', {}, '%')); c.pct.style.setProperty('--h', heat(v)); if (v > (c.was || 0) + 2) { c.pct.classList.remove('pop'); void c.pct.offsetWidth; c.pct.classList.add('pop'); } c.was = v; }); once(c, 'st', f.stocks, (v) => c.st.replaceChildren(...Array.from({ length: Math.max(0, v) }, () => h('i')))); once(c, 'ult', Math.floor(f.ult), (v) => { c.ul.style.transform = `scaleX(${v / 100})`; c.el.classList.toggle('max', v >= 100); }); }
  const s = Math.max(0, Math.ceil(w.time / 60)); if ($('clock').v !== s) { $('clock').v = s; $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; $('clock').classList.toggle('hurry', s <= 10); }
}
function names(alpha) { // 头顶名牌；飞出画面时变成屏幕边缘的提示
  for (const f of w.fighters) { let t = tags[f.i]; const show = !f.out && f.respawn <= 0 && phase !== 'result' && !w.demo; if (!t) { if (!show) continue; t = tags[f.i] = { el: h('div', { style: paint(f.color) }, h('span', {}, f.name)), on: true }; $('tags').append(t.el); } if (t.on !== show) { t.on = show; t.el.hidden = !show; } if (!show) continue; view.screen(f, alpha, pos); const W = innerWidth, H = innerHeight, m = 46, far = pos.x < -10 || pos.x > W + 10 || pos.y < -10 || pos.y > H + 40; if (t.far !== far) { t.far = far; t.el.className = far ? 'far' : ''; } const x = far ? Math.max(m, Math.min(W - m, pos.x)) : pos.x, y = far ? Math.max(30, Math.min(H - 130, pos.y)) : pos.y; t.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
}
const big = (s, cls = '') => $('big').replaceChildren(h('b', { class: cls }, s));
function onEvent(e) {
  view.event(e, w); const f = w.fighters[e.i], fight = phase === 'fight', loud = !w.demo; if (!loud) return; const P = snd.play, person = f && !f.bot;
  switch (e.type) {
    case 'hit': if (e.light) P('tick'); else P('hit', Math.min(1, e.kb / 24)); if (e.k === 'shock' && e.strong) P('thunder'); if (person) pad(f.id, { t: 'fx', k: 'hit', v: Math.round(e.kb) }); break; case 'swing': P(e.key === 'heavy' ? 'heavy' : 'swing'); break; case 'release': P('heavy'); break; case 'jump': P(e.dbl ? 'dbl' : 'jump'); break; case 'land': if (e.v > 13) P('land'); break; case 'dash': P('dash'); break; case 'block': P('block'); break; case 'parry': P('parry'); if (person) pad(f.id, { t: 'fx', k: 'nice' }); break; case 'break': P('break'); break;
    case 'shoot': P({ wave: 'fire', dragon: 'fire', shard: 'ice', bolt: 'ice', laser: 'laser', star: 'throw', rock: 'throw', arrow: 'arrow', missile: 'missile', tornado: 'wind', hook: 'hook' }[e.kind]); break; case 'pop': if (e.big) P('boom'); break; case 'blast': P({ nova: 'freeze', collapse: 'boom', thunder: 'thunder', fire: 'boom' }[e.kind]); break; case 'zone': P({ hole: 'dark', blizzard: 'freeze', beam: 'ult' }[e.kind]); break; case 'thunder': P('thunder'); break; case 'quake': P('quake'); break; case 'spike': P('quake'); break; case 'slam': P('quake'); break; case 'freeze': case 'shatter': P('freeze'); break; case 'fx': if (e.k === 'blink') P('blink'); break;
    case 'pickup': P('pickup'); if (person) pad(f.id, { t: 'fx', k: 'nice' }); break; case 'skill': if (person) pad(f.id, { t: 'cd', k: e.k, ms: Math.round(f.cd[e.k] / 60 * 1000) }); break;
    case 'ult': P('ult'); $('cutin').replaceChildren(h('div', { style: paint(f.color, f.char) }, face(f.char), h('span', {}, L(e.name)))); break;
    case 'ko': { P('ko'); if (person) pad(f.id, { t: 'fx', k: 'ko' }); const by = w.fighters[e.by]; if (by && !by.bot) pad(by.id, { t: 'fx', k: 'kill' }); if (fight) { $('feed').append(h('p', {}, by ? [h('b', { style: paint(by.color) }, by.name), L(' 击飞 '), h('b', { style: paint(f.color) }, f.name)] : [h('b', { style: paint(f.color) }, f.name), L(' 掉下去了')])); while ($('feed').children.length > 5) $('feed').firstChild.remove(); if (e.last && w.fighters.filter((q) => !q.out).length > 1) big(L('{name} 出局', { name: f.name }), 'sm'); } break; }
    case 'beep': P('beep'); big(String(e.n)); break; case 'go': P('go'); big(L('开战！'), 'hot'); break; case 'last': if (e.n <= 5 || e.n === 10) { P('beep'); big(String(e.n)); } break; case 'end': big(e.time ? L('时间到！') : L('胜负已分！'), 'sm hot'); slow = 0.35; slowT = 900; break; default: break;
  }
}

// ---- 同步到手机 ----
const padCache = new Map(); let padAt = 0; const pad = (id, m) => { if (id[0] === 'p') send({ t: 'pad', id, m }); };
function sendPads(force) {
  const now = performance.now(); if (!force && now - padAt < 80) return; padAt = now;
  for (const p of roster) { if (p.kind !== 'pad' || !p.online) continue; const f = w.fighters.find((q) => q.id === p.id && !q.quit), m = { t: 'state', phase: paused ? 'paused' : phase === 'fight' ? (w.phase === 'count' ? 'count' : 'fight') : phase }; if (f) { m.ult = Math.floor(f.ult / 4) * 4; if (f.ult >= 100) m.ult = 100; if (phase !== 'lobby') Object.assign(m, { pct: Math.floor(f.pct), stocks: f.stocks, out: f.out && phase === 'fight' }); if (phase === 'result') Object.assign(m, { rank: f.rank, kos: f.kos, dealt: Math.round(f.dealt) }); } else if (phase !== 'lobby') m.wait = true; const j = JSON.stringify(m); if (padCache.get(p.id) !== j) { const first = !padCache.has(p.id); padCache.set(p.id, j); if (first && f) m.cd = f.cd.map((c) => Math.round(c / 60 * 1000)); pad(p.id, m); } }
}

// ---- 主循环：战斗固定 60 步/秒，画面按显示器刷新率插值 ----
let last = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last; last = now; if (!w || raw <= 0) return; if (raw < 200) view.pace(raw, now); const dt = paused ? 0 : Math.min(0.1, raw / 1000); if (slowT > 0) { slowT -= raw; if (slowT <= 0) slow = 1; }
  const running = !paused && phase !== 'result', idle = phase === 'fight' && w.phase === 'fight' && !w.fighters.some((f) => !f.bot && !f.out), sim = running ? dt * slow * (idle ? 2 : 1) : 0; // 只剩电脑时加速看完
  if (running) { acc += sim; while (acc >= TICK) { acc -= TICK; readInputs(); for (const f of w.fighters) if (f.bot) think(w, f); w.step(); view.ticked(); const ev = w.events; w.events = []; for (const e of ev) onEvent(e); if (w.phase === 'done') break; } if (w.phase === 'done' && phase === 'fight') { acc = 0; finish(); } }
  const alpha = phase === 'result' ? 1 : acc / TICK, side = Math.min(312, Math.max(260, innerWidth * 0.2)) / innerWidth / 2; view.draw({ w, alpha, dt: dt * (phase === 'result' ? 1 : slow), sim, mode: phase === 'result' ? 'win' : '', offset: phase === 'lobby' ? side : phase === 'result' ? -0.24 : 0 });
  if (phase === 'fight') hud(); names(alpha); sendPads(); if (!$('fps').hidden && (now | 0) % 15 === 0) $('fps').textContent = L('{f} 帧  清晰度 {s}%  绘制 {c}', { f: view.stats.fps.toFixed(0), s: (view.stats.scale * 100).toFixed(0), c: view.stats.calls });
}
const drawMute = () => { $('mute').textContent = snd.isMuted() ? L('声音：关') : L('声音：开'); }; $('mute').onclick = () => { snd.setMuted(!snd.isMuted()); drawMute(); }; drawMute(); $('menu').onclick = () => setPaused(!paused);
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.hidden && match() && !paused) setPaused(true); });
onLang(() => { // 换语言：重画当前界面，电脑角色也换名字
  drawMute(); if (!w) return; for (const f of w.fighters) if (f.zh) f.name = L(f.zh); $('tags').replaceChildren(); tags = []; if (phase === 'lobby') drawLobby(); else if (phase === 'result') drawResult(w.ranking); else buildHud(); if (paused && $('pause')) setPaused(true);
});
info = await fetch('/api/info').then((r) => r.json()).catch(() => info); toLobby(); connect(); requestAnimationFrame((t) => { last = t; frame(t); });
window.game = { view, cfg, get w() { return w; }, get phase() { return phase; }, startMatch, toLobby, setPaused, show: (id) => { cfg.stage = id; toLobby(); } }; // 调试用
