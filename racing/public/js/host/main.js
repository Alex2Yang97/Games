// 大厅 → 多轮比赛 → 积分榜 → 颁奖 的完整流程
import { createView, layout } from './view.js';
import { buildTrack, gap } from '../sim/track.js';
import { TRACKS, mirror } from '../sim/tracks.js';
import { Race, DT, DRIFT, ITEM_NAMES } from '../sim/race.js';
import { COLORS, ICONS } from '../shared.js';
import * as snd from './audio.js';

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'html') e.innerHTML = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat().filter((x) => x != null)); return e; };
const paint = (c) => `--c:${COLORS[c].hex};--ink:${COLORS[c].ink}`;
const clock = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`);
const BOT_NAMES = ['阿漂', '老油门', '小弯王', '铁头', '慢半拍', '风火轮', '直线侠', '刹不住'];

const saved = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const cfg = Object.assign({ rounds: 4, laps: 5, fill: 6, level: 1, double: true, off: [], look: 'smooth' }, saved('cfg2', {})); // off：不想跑的赛道
const keepCfg = () => localStorage.setItem('cfg2', JSON.stringify(cfg)), chosen = () => { const l = TRACKS.filter((d) => !cfg.off.includes(d.id)); return l.length ? l : TRACKS; };
const LEVEL = [[0.74, 0.79], [0.81, 0.87], [0.91, 1.0]];
let info = { join: location.origin, secure: true }, roster = [], phase = 'lobby', match = null, race = null, track = null, paused = false;
const inputs = new Map(); // id -> {steer, gas, brake, at}
const view = createView($('gl')); view.quality(cfg.look === 'fine');
const LOOKS = [['smooth', '流畅'], ['fine', '精致']], setLook = (v) => { cfg.look = v; keepCfg(); view.quality(v === 'fine'); };

// ---- 与服务器通信 ----
let ws;
const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
function connect() {
  let dead = false; ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=host`);
  ws.onopen = () => { notice(''); send({ t: 'phase', phase: phase === 'lobby' ? 'lobby' : 'match' }); padCache.clear(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (Array.isArray(m)) { let i = inputs.get(m[0]); if (!i) inputs.set(m[0], (i = {})); i.steer = m[1]; i.gas = !!m[2]; i.brake = !!m[3]; i.at = performance.now(); return; }
    if (m.t === 'roster') { const grew = m.list.length > roster.length; roster = m.list; if (phase === 'lobby') { drawLobby(); if (grew) snd.play('join'); } padCache.clear(); }
    else if (m.t === 'use') useItem(m.id);
    else if (m.t === 'go') advance();
    else if (m.t === 'left') playerLeft(m.id);
    else if (m.t === 'end') endMatch();
    else if (m.t === 'replaced') { dead = true; paused = true; notice('比赛已在另一个窗口打开，这个窗口可以关闭。'); }
  };
  ws.onclose = () => { if (!dead) { notice('与本地服务器断开，正在重连…'); setTimeout(connect, 800); } };
}
let toastT; const toast = (s) => { notice(s); $('notice').className = 'calm'; clearTimeout(toastT); toastT = setTimeout(() => { if ($('notice').textContent === s) notice(''); }, 5000); };
function notice(s) { $('notice').className = ''; $('notice').hidden = !s; $('notice').textContent = s; }
const useItem = (id) => { const c = race?.cars.find((x) => x.id === id); if (c && phase === 'race' && !paused) race.use(c); };

// ---- 键盘玩家 ----
const keys = new Set(), KEYMAP = { k1: { l: 'KeyA', r: 'KeyD', g: 'KeyW', b: 'KeyS', u: 'KeyE' }, k2: { l: 'ArrowLeft', r: 'ArrowRight', g: 'ArrowUp', b: 'ArrowDown', u: 'ShiftRight' } };
addEventListener('keydown', (e) => {
  snd.unlock(); if (e.code.startsWith('Arrow') || (e.code === 'Space' && e.target === document.body)) e.preventDefault(); if (e.repeat) return; keys.add(e.code);
  for (const id in KEYMAP) if (KEYMAP[id].u === e.code) useItem(id);
  if (e.code === 'Escape' && match && phase !== 'final') setPaused(!paused);
  if (e.code === 'KeyF' && e.altKey) $('fps').hidden = !$('fps').hidden;
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); addEventListener('pointerdown', () => snd.unlock());
function readInputs(dt) {
  const now = performance.now();
  for (const c of race.cars) {
    if (c.bot) continue;
    const km = KEYMAP[c.id], p = roster.find((r) => r.id === c.id);
    if (km) { const w = (keys.has(km.r) ? 1 : 0) - (keys.has(km.l) ? 1 : 0); c.key = (c.key || 0) + (w - (c.key || 0)) * Math.min(1, dt * (w ? 7 : 12)); c.in.steer = c.key; c.in.gas = keys.has(km.g); c.in.brake = keys.has(km.b); c.auto = !p; continue; }
    const i = inputs.get(c.id); c.auto = !p?.online; // 掉线时由电脑托管，重连立刻交还
    if (c.auto || c.done !== null) continue;
    const live = i && now - i.at < 1200; c.in.steer = live ? i.steer : 0; c.in.gas = live && i.gas; c.in.brake = live && i.brake;
  }
}

// ---- 比赛流程 ----
let timers = []; const later = (f, ms) => { const go = () => (paused ? timers.push(setTimeout(go, 200)) : f()); timers.push(setTimeout(go, ms)); }, // 暂停时倒计时也停住
  clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
function setPhase(p) { phase = p; $('menu').hidden = p === 'lobby' || p === 'final'; document.body.dataset.phase = p; send({ t: 'phase', phase: p === 'lobby' ? 'lobby' : 'match' }); padCache.clear(); }

function toLobby(_, id) { // 大厅背景是一场电脑车手的表演赛
  clearTimers(); match = null; setPaused(false); snd.stopEngines(); track = buildTrack(TRACKS.find((d) => d.id === id) || TRACKS[Math.floor(Math.random() * TRACKS.length)]);
  race = new Race(track, COLORS.slice(0, 6).map((_, i) => ({ id: 'demo' + i, name: '', color: i, bot: true, skill: 0.88 + i * 0.015 })), { laps: 99, seed: Date.now() & 0xffff }); race.count = 0.1; view.load(track, race);
  setPhase('lobby'); clearHud(); drawLobby();
}
// 从洗好的一叠赛道里依次抽，全部跑过一遍才会重复；同一场里再次遇到时左右镜像
function pickTracks(n) {
  const pool = chosen().map((d) => d.id); let bag = saved('bag', []).filter((id) => pool.includes(id)); const out = [];
  while (out.length < n) { if (!bag.length) { bag = [...pool]; for (let i = bag.length; --i > 0;) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (bag.length > 1 && bag[0] === out.at(-1)) bag.push(bag.shift()); } out.push(bag.shift()); }
  localStorage.setItem('bag', JSON.stringify(bag)); const seen = new Map();
  return out.map((id) => { const k = seen.get(id) || 0, d = TRACKS.find((t) => t.id === id); seen.set(id, k + 1); return k % 2 ? mirror(d) : d; });
}
function startMatch() {
  if (phase !== 'lobby' && phase !== 'final') return; if (!roster.some((p) => p.online)) return;
  match = { round: 0, played: 0, rounds: cfg.rounds, laps: cfg.laps, order: pickTracks(cfg.rounds), scores: new Map(), left: new Set() };
  nextRound();
}
function entrants() {
  const list = roster.filter((p) => p.online || match.scores.has(p.id)).map((p) => ({ id: p.id, name: p.name, color: p.color })), used = new Set(list.map((p) => p.color));
  const [lo, hi] = LEVEL[cfg.level];
  for (let i = 0; list.length < cfg.fill && i < 8; i++) { const old = match.scores.get('bot' + i), color = old && !used.has(old.color) ? old.color : COLORS.findIndex((_, k) => !used.has(k)); used.add(color); list.push({ id: 'bot' + i, name: BOT_NAMES[i], color, bot: true, skill: lo + (hi - lo) * ((i * 0.37 + 0.2) % 1) }); }
  for (const e of list) { match.left.delete(e.id); const s = match.scores.get(e.id); if (s) Object.assign(s, { name: e.name, color: e.color }); else match.scores.set(e.id, { id: e.id, name: e.name, color: e.color, bot: !!e.bot, points: 0, wins: 0, last: 0, rounds: Array(match.round).fill(null) }); }
  // 首轮随机发车，之后积分高的排在后面
  const key = new Map(list.map((e) => [e.id, match.round ? match.scores.get(e.id).points + Math.random() * 0.5 : Math.random()])); return list.sort((a, b) => key.get(a.id) - key.get(b.id));
}
const isDouble = () => cfg.double && match.rounds > 1 && match.round === match.rounds - 1;
const TIPS = ['跟在前车正后方吃尾流，弧线攒满会弹射超车', '漂移转过的角度越大，喷射越久：蓝、橙、粉三级', '漂移中往回打方向可以放宽弧线，继续打则收得更紧', '入弯前收油或点刹，车头更肯转', '画面底部的箭头是身后来车，提前守住内线', '出现“导弹来袭”时，丢油渍或开护盾都能挡下', '“1”出现后、“出发”前踩下油门，就是完美起步']; let tipAt = Math.floor(Math.random() * 7);
function nextRound() {
  clearTimers(); clearHud(); const def = match.order[match.round]; track = buildTrack(def); race = new Race(track, entrants(), { laps: match.laps, seed: (Math.random() * 1e9) | 0 }); view.load(track, race); flyT = 0; setPhase('intro');
  $('screen').replaceChildren(h('section', { class: 'intro' }, h('p', { class: 'round' }, `第 ${match.round + 1} / ${match.rounds} 轮`, isDouble() ? h('b', {}, '积分双倍') : null), h('h1', {}, def.name), h('p', { class: 'hint' }, def.hint), recordOf(def) ? h('p', { class: 'rec' }, `赛道纪录 ${clock(recordOf(def).t)}　${recordOf(def).name}`) : null, h('p', { class: 'tip' }, '技巧　' + TIPS[tipAt++ % TIPS.length])));
  later(startRace, 5200);
}
function startRace() { clearTimers(); $('screen').replaceChildren(); setPhase('race'); buildHud(); }
function finishRace() {
  snd.stopEngines(); const res = race.results(), mul = isDouble() ? 2 : 1;
  for (const r of res) { const s = match.scores.get(r.id); s.last = r.points * mul; s.points += s.last; s.rounds.push(s.last); if (r.rank === 1) s.wins++; }
  for (const s of match.scores.values()) if (s.rounds.length < match.round + 1) { s.rounds.push(null); s.last = 0; }
  match.played = match.round + 1;  match.last = res; setPhase('result'); clearHud(); drawResult(mul);
}
const standings = () => [...match.scores.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || (b.rounds.at(-1) || 0) - (a.rounds.at(-1) || 0));
function advance() { if (paused) return; if (phase === 'lobby') startMatch(); else if (phase === 'result') { clearTimers(); if (++match.round < match.rounds) nextRound(); else drawFinal(); } else if (phase === 'final') toLobby(); }
const racers = () => [...match.scores.values()].filter((s) => !s.bot && !match.left.has(s.id));
// 玩家主动退出：画面让给其他人，车由电脑开完这一轮。（断线不同：电脑只是代驾，重连就交还）
function playerLeft(id) {
  const s = match?.scores.get(id); if (!s || s.bot || match.left.has(id) || phase === 'final') return; match.left.add(id);
  const c = race.cars.find((x) => x.id === id && !x.bot); if (c && phase !== 'result') { if (c.done === null) race.retire(c); else c.bot = true; snd.stopEngines(); }
  if (!racers().length) { if (roster.some((p) => p.online && p.id !== id)) { setPaused(false); if (phase !== 'result') nextRound(); } else { toLobby(); toast('所有玩家都退出了，比赛已结束'); } return; }
  toast(`${s.name} 退出了比赛`); if (phase === 'race') buildHud(); if (paused) setPaused(true);
}
// 提前结束：只按已经跑完的轮次排名；一轮都没跑完就直接回大厅
function endMatch() {
  if (!match || phase === 'final' || phase === 'lobby') return; setPaused(false); snd.stopEngines(); clearTimers(); clearHud();
  if (!match.played) { toLobby(); toast('比赛已提前结束'); return; }
  match.early = match.played < match.rounds; match.order.length = match.rounds = match.played; for (const c of race.cars) c.auto = true; drawFinal();
}
function setPaused(v) {
  paused = v; $('pause')?.remove(); if (!v) return; snd.stopEngines(); const n = match.played;
  document.body.append(h('div', { id: 'pause' }, h('section', {}, h('h2', {}, '已暂停'), h('button', { class: 'go', onclick: () => setPaused(false) }, '继续比赛'),
    phase === 'result' ? null : h('button', { onclick: () => { setPaused(false); snd.stopEngines(); nextRound(); } }, '重跑这一轮'),
    n ? h('button', { onclick: endMatch }, `提前结束，按已完成的 ${n} 轮排名`) : null, h('button', { onclick: () => toLobby() }, n ? '放弃成绩，回到大厅' : '结束比赛，回到大厅'),
    h('div', { class: 'look' }, h('span', {}, '画质'), LOOKS.map(([v, t]) => h('button', { 'aria-pressed': String(cfg.look === v), onclick: () => { setLook(v); setPaused(true); } }, t))),
    h('h3', {}, '让某位玩家退出'), h('div', { class: 'who' }, racers().map((s) => h('button', { style: paint(s.color), onclick: () => { playerLeft(s.id); send({ t: 'kick', id: s.id }); } }, h('i', { class: 'swatch' }), h('span', { class: 'nm' }, s.name), '退出'))))));
}

// ---- 界面 ----
function plate(p) { return h('div', { class: 'plate', style: paint(p.color) }, h('i', { class: 'swatch' }), h('span', { class: 'nm' }, p.name), match?.left.has(p.id) ? h('small', {}, '已退出') : null); }
function choice(label, key, opts) { return h('fieldset', {}, h('legend', {}, label), h('div', { class: 'seg' }, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cfg[key] === v), onclick: () => { if (key === 'look') setLook(v); else { cfg[key] = v; keepCfg(); } drawLobby(); } }, t)))); }
// 赛道缩略图：俯视轮廓，桥面用亮色标出
const thumbs = new Map(); function thumb(d) {
  if (!thumbs.has(d.id)) { const T = buildTrack(d), x0 = Math.min(...T.x), x1 = Math.max(...T.x), z0 = Math.min(...T.z), z1 = Math.max(...T.z), k = Math.min(84 / (x1 - x0), 44 / (z1 - z0)), P = (i) => `${(50 + ((x0 + x1) / 2 - T.x[i % T.N]) * k).toFixed(1)} ${(28 + ((z0 + z1) / 2 - T.z[i % T.N]) * k).toFixed(1)}`; let all = '', deck = ''; for (let i = 0; i < T.N; i += 2) { all += (i ? 'L' : 'M') + P(i); if (T.over[i]) deck += `M${P(i)}L${P(i + 2)}`; }
    thumbs.set(d.id, `<svg viewBox="0 0 100 56" aria-hidden="true" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${all}Z" stroke="currentColor" stroke-width="5"/><path d="${deck}" stroke="#15171c" stroke-width="9" stroke-linecap="butt"/><path d="${deck}" stroke="#ffc61a" stroke-width="5"/></svg>`); }
  return thumbs.get(d.id);
}
function trackPicker() {
  const flip = (id) => { const off = new Set(cfg.off); off.has(id) ? off.delete(id) : off.add(id); if (off.size < TRACKS.length) { cfg.off = [...off]; keepCfg(); drawLobby(); } };
  return h('fieldset', { class: 'tracks' }, h('legend', {}, `赛道：已选 ${chosen().length} 条，随机抽取`), h('div', {}, TRACKS.map((d) => h('button', { type: 'button', 'data-track': d.id, 'aria-pressed': String(!cfg.off.includes(d.id)), title: d.hint, onclick: () => flip(d.id) }, h('span', { html: thumb(d) }), h('small', {}, d.name.split(' · ')[0])))));
}
function drawLobby() {
  if (phase !== 'lobby') return; const had = document.activeElement?.dataset?.track, ready = roster.filter((p) => p.online).length, slots = Array.from({ length: 8 }, (_, i) => roster[i]);
  $('screen').replaceChildren(h('section', { class: 'lobby' },
    h('aside', {}, h('h1', {}, '甩尾', h('br'), '大奖赛'), h('div', { class: 'qr', html: qrSvg(info.join, '扫码加入比赛') }), h('p', { class: 'url' }, info.join.replace(/\/$/, '')),
      h('ol', {}, h('li', {}, '手机连同一 Wi-Fi，用相机扫码'), h('li', {}, info.secure ? '提示“连接非私人”时：iPhone 点“显示详细信息 → 访问此网站”，安卓点“高级 → 继续前往”' : '当前没有 HTTPS，手机将使用触摸转向'), h('li', {}, '横握手机，像方向盘一样转动'))),
    h('div', { class: 'garage' },
      h('div', { class: 'grid' }, slots.map((p, i) => (p ? h('div', { class: 'slot on' + (p.online ? '' : ' off'), style: paint(p.color) }, h('b', {}, String(i + 1)), h('span', { class: 'nm' }, p.name), h('small', {}, p.kind === 'key' ? (p.id === 'k1' ? 'W A S D，E 用道具' : '方向键，右 Shift 用道具') : p.online ? '手机已连接' : '已断线'), h('button', { class: 'x', 'aria-label': `移除${p.name}`, onclick: () => send({ t: 'kick', id: p.id }) }, '×')) : h('div', { class: 'slot' }, h('b', {}, String(i + 1)), h('span', { class: 'nm' }, '空位'))))),
      h('div', { class: 'keys' }, '没带手机？', [1, 2].map((n) => h('button', { type: 'button', disabled: roster.some((p) => p.id === 'k' + n) || roster.length >= 8, onclick: () => send({ t: 'addKey', n }) }, `添加键盘玩家 ${n}`))),
      h('div', { class: 'opts' }, choice('轮数', 'rounds', [[2, '2'], [4, '4'], [6, '6'], [8, '8']]), choice('每轮圈数', 'laps', [[3, '3'], [5, '5'], [8, '8']]), choice('电脑车手', 'fill', [[0, '不要'], [4, '补到 4'], [6, '补到 6'], [8, '补到 8']]), choice('电脑水平', 'level', [[0, '轻松'], [1, '普通'], [2, '高手']]), choice('末轮积分双倍', 'double', [[true, '开'], [false, '关']]), choice('画质', 'look', LOOKS), trackPicker()),
      h('button', { class: 'go', disabled: !ready, onclick: startMatch }, ready ? `${ready} 人就位，开始比赛` : '等待车手加入'))));
  if (had) document.querySelector(`[data-track=${had}]`)?.focus();
}
function table(rows, cols) { return h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c[2] || '' }, c[0])))), h('tbody', {}, rows.map((r, i) => h('tr', { class: r.bot ? 'bot' : '', style: paint(r.color) + `;--i:${i}` }, cols.map((c) => h('td', { class: c[2] || '' }, c[1](r, i))))))); }
function drawResult(mul) {
  const res = match.last.map((r) => ({ ...match.scores.get(r.id), ...r, total: match.scores.get(r.id).points })), last = match.round === match.rounds - 1, tot = standings(); let left = 15; const btn = h('button', { class: 'go', onclick: advance });
  const tick = () => { btn.textContent = `${last ? '看总排名' : '下一轮'}（${left}）`; if (left-- <= 0) advance(); else later(tick, 1000); };
  $('screen').replaceChildren(h('section', { class: 'sheet' }, h('header', {}, h('h2', {}, `第 ${match.round + 1} 轮 · ${track.name}`), mul > 1 ? h('b', {}, '积分双倍') : null),
    table(res, [['名次', (r) => r.rank, 'num big'], ['车手', (r) => plate(r), 'who'], ['用时', (r) => (r.time ? clock(r.time) : r.retired ? '中途退出' : '未完赛'), 'num'], ['最快圈', (r) => h('span', { class: r.fastest ? 'fast' : '' }, clock(r.best)), 'num'], ['本轮', (r) => '+' + r.last, 'num'], ['总分', (r) => r.total, 'num big'], ['总排名', (r) => tot.findIndex((s) => s.id === r.id) + 1, 'num']]), h('footer', {}, h('p', {}, '最快圈额外加 1 分' + (recordOf(track.def) ? `　赛道纪录 ${clock(recordOf(track.def).t)}（${recordOf(track.def).name}）` : '')), btn))); tick(); sendPads(true);
}
function drawFinal() {
  clearTimers(); setPhase('final'); const tot = standings(), top = [tot[1], tot[0], tot[2]]; snd.play('finish');
  $('screen').replaceChildren(h('section', { class: 'final' }, h('div', { class: 'podium' }, top.map((p, i) => (p ? h('div', { class: 'step s' + [2, 1, 3][i], style: paint(p.color) }, h('span', { class: 'nm' }, p.name), h('div', {}, h('b', {}, String([2, 1, 3][i])), h('small', {}, `${p.points} 分`))) : null))),
    h('div', { class: 'sheet' }, h('header', {}, h('h2', {}, '总排名'), match.early ? h('b', {}, `提前结束，共 ${match.rounds} 轮`) : null), table(tot, [['名次', (_, i) => i + 1, 'num big'], ['车手', (r) => plate(r), 'who'], ...match.order.map((_, k) => [`第${k + 1}轮`, (r) => r.rounds[k] ?? '–', 'num dim']), ['总分', (r) => r.points, 'num big']]), h('footer', {}, h('button', { onclick: () => toLobby() }, '回到大厅'), h('button', { class: 'go', onclick: startMatch }, '再来一场'))))); sendPads(true);
}

// ---- 比赛中的 HUD ----
let cells = [], side = null, mapBg = null; const map = $('map');
function clearHud() { $('hud').replaceChildren(); cells = []; side = null; map.hidden = true; }
function buildHud() {
  clearHud();
  const mine = race.cars.filter((c) => !c.bot), n = mine.length, [cols, rows] = layout(n); $('hud').style.cssText = `grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr);--u:${Math.max(0.52, 1 / Math.max(cols, rows * 0.85)).toFixed(3)}`;
  $('hud').classList.toggle('tight', cols > 2);
  mine.sort((a, b) => roster.findIndex((p) => p.id === a.id) - roster.findIndex((p) => p.id === b.id));
  cells = mine.map((c, i) => { const q = {}, el = h('div', { class: 'cell' + (cols > 1 && i % cols >= Math.floor(cols / 2) ? ' right' : '') + (cols > 1 && i === cols - 1 ? ' edge' : ''), style: paint(c.color) }, h('div', { class: 'low' }, (q.rank = h('div', { class: 'rank' })), (q.speed = h('div', { class: 'speed' }))), h('div', { class: 'top' }, h('span', { class: 'nm' }, c.name), (q.lap = h('span', { class: 'lap' }))), (q.item = h('div', { class: 'item' })), (q.msg = h('div', { class: 'msg' })), (q.note = h('div', { class: 'note' })), (q.time = h('div', { class: 'time' }, h('b'), h('i'))), (q.gap = h('div', { class: 'gap' })), (q.arc = h('div', { class: 'arc', html: '<svg viewBox="0 0 100 30"><path d="M6 6Q50 38 94 6"/><path pathLength="100" d="M6 6Q50 38 94 6"/></svg>' })), (q.back = h('div', { class: 'back' }))); $('hud').append(el); return { c, el, q, cache: {}, msgUntil: 0, pan: cols > 1 ? ((i % cols) / (cols - 1) - 0.5) * 1.3 : 0, rank: c.rank }; });
  views = cells.map((x) => x.c.i);
  const spare = cols * rows - n; if (spare) { side = h('div', { class: 'cell side' }, h('div', { class: 'mapbox' }), h('ol')); $('hud').append(side); }
  // 小地图：只画一次底图，比赛中只更新圆点
  const T = track, minX = Math.min(...T.x) - 24, maxX = Math.max(...T.x) + 24, minZ = Math.min(...T.z) - 24, maxZ = Math.max(...T.z) + 24, w = side ? 520 : 300, k = w / (maxX - minX); map.width = w; map.height = Math.round((maxZ - minZ) * k); map.hidden = false;
  mapBg = document.createElement('canvas'); mapBg.width = w; mapBg.height = map.height; const g = mapBg.getContext('2d'); map.px = (x) => (maxX - x) * k; map.pz = (z) => (maxZ - z) * k; // 俯视图，前进方向与画面一致
  g.lineJoin = 'round'; for (const [c, lw] of [['rgba(15,17,22,.75)', 15], ['#f7f4ea', 9]]) { g.strokeStyle = c; g.lineWidth = lw * (side ? 1.5 : 1); g.beginPath(); for (let i = 0; i < T.N; i += 2) g.lineTo(map.px(T.x[i]), map.pz(T.z[i])); g.closePath(); g.stroke(); }
  const o = T.at(0); g.strokeStyle = '#e63329'; g.lineWidth = 5; g.beginPath(); g.moveTo(map.px(o.x + o.nx * 9), map.pz(o.z + o.nz * 9)); g.lineTo(map.px(o.x - o.nx * 9), map.pz(o.z - o.nz * 9)); g.stroke();
  map.className = side ? 'inside' : n === 1 ? 'solo' : rows === 1 ? 'low' : 'mid'; map.style.left = side || n === 1 ? '' : `${(Math.floor(cols / 2) / cols) * 100}%`; if (side) side.firstChild.append(map); else document.body.insertBefore(map, $('screen'));
}
let views = [];
const set = (x, k, v, f) => { if (x.cache[k] !== v) { x.cache[k] = v; f(x.q[k] || x.el, v); } };
const flash = (i, s, ms = 900, cls = '') => { const x = cells.find((q) => q.c.i === i); if (!x) return; x.q.msg.textContent = s; x.q.msg.className = 'msg show ' + cls; x.msgUntil = performance.now() + ms; };
// 圈速、车距、漂移蓄力、来袭提示。只在内容变化时才改页面
const lapClock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`, diff = (d) => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);
function extra(x, now) {
  const c = x.c, live = c.done === null && race.phase === 'race', order = race.ranking, front = order[c.rank - 2], sec = (a, b) => Math.max(0, (a.total - b.total) / Math.max(12, b.vf));
  if (c.lap !== x.lap) { x.lap = c.lap; x.hold = c.last && c.lap > 0 ? now + 2600 : 0; } const held = now < x.hold; // 过线后停留一会儿，看清上一圈
  set(x, 'time', live && c.total > 0 ? (held ? clock(c.last) : lapClock(race.t - c.lapStart)) + '|' + (c.delta === null || (!held && !c.marks.length) ? '' : diff(c.delta)) : '', (e, v) => { const [a, b = ''] = v.split('|'); e.firstChild.textContent = a; e.lastChild.textContent = b; e.className = 'time' + (b ? (b[0] === '−' ? ' up' : ' down') : ''); });
  if (!x.gapAt || now - x.gapAt > 240) { x.gapAt = now; const rear = order[c.rank]; set(x, 'gap', live && race.t > 3 ? (front && front.done === null ? `距前车 ${sec(front, c).toFixed(1)} 秒` : rear && c.rank === 1 ? `领先 ${sec(c, rear).toFixed(1)} 秒` : '') : '', (e, v) => { e.textContent = v; }); }
  if (c.rank !== x.rank) { if (live && race.t > 4) { x.q.rank.classList.remove('up', 'down'); void x.q.rank.offsetWidth; x.q.rank.classList.add(c.rank < x.rank ? 'up' : 'down'); if (c.rank < x.rank) snd.play('pass', x.pan); } x.rank = c.rank; }
  const lv = DRIFT[Math.min(2, c.tier)], from = c.tier ? DRIFT[Math.min(2, c.tier - 1)][0] : 0, p = c.drift ? 'd' + c.tier + ',' + (c.tier > 2 ? 100 : Math.round(((c.charge - from) / (lv[0] - from)) * 20) * 5) : c.tow > 0.05 ? 't,' + Math.round(c.tow * 20) * 5 : ''; // 漂移蓄力与尾流共用一条弧
  set(x, 'arc', p, (e, v) => { const [k, n] = v.split(','); e.className = 'arc' + (v ? ' show ' + k : ''); if (v) e.firstChild.lastChild.style.strokeDashoffset = 100 - n; });
  // 后方来车：箭头指出它在左后还是右后；被导弹锁定时变红闪烁
  let near = 20, who = null; if (live) for (const o of race.cars) { if (o === c || Math.abs(o.y - c.y) > 2) continue; const a = gap(c.s, o.s, track.length); if (a > 1.5 && a < near && o.vf > c.vf - 6) { near = a; who = o; } }
  const hot = live && c.threat > race.t; set(x, 'back', hot ? 'hot' : who ? `${who.color},${Math.round(Math.max(-1, Math.min(1, (who.d - c.d) / 7)) * 8)}` : '', (e, v) => { e.className = 'back' + (v ? ' show' : '') + (v === 'hot' ? ' hot' : ''); if (v === 'hot') { e.textContent = '导弹来袭'; e.style.left = '50%'; } else if (v) { const [k, d] = v.split(','); e.textContent = ''; e.style.setProperty('--b', COLORS[k].hex); e.style.left = 50 + d * 2.6 + '%'; } });
  if (hot && now - (x.warned || 0) > 260) { x.warned = now; snd.play('alarm', x.pan); }
}
let hudAt = 0;
function hud(now) {
  if (now - hudAt < 70) return; hudAt = now;
  for (const x of cells) {
    const c = x.c; set(x, 'rank', c.rank, (e, v) => { e.replaceChildren(String(v), h('small', {}, `/${race.cars.length}`)); }); set(x, 'lap', Math.min(race.laps, Math.max(1, c.lap + 1)), (e, v) => { e.textContent = `第 ${v}/${race.laps} 圈`; }); set(x, 'speed', Math.round(Math.abs(c.vf) * 5), (e, v) => { e.replaceChildren(String(v), h('small', {}, 'km/h')); });
    set(x, 'item', c.rolling > 0 ? '…' + ((now / 90) | 0) % 6 : c.item || '', (e, v) => { const k = v.startsWith('…') ? Object.keys(ICONS)[v[1]] : v; e.className = 'item' + (v ? (v[0] === '…' ? ' roll' : ' has') : ''); e.innerHTML = k ? ICONS[k] : ''; });
    if (now > x.msgUntil && x.msgUntil) { x.q.msg.className = 'msg'; x.msgUntil = 0; }
    const left = race.timeLeft, note = c.done !== null ? `完赛 第 ${c.rank} 名` : c.wrong > 0.5 ? '方向反了' : c.auto ? '已断线，电脑代驾中' : left !== null && left < 30 ? `还剩 ${Math.ceil(left)} 秒` : ''; set(x, 'note', note, (e, v) => { e.textContent = v; e.classList.toggle('show', !!v); });
  }
  for (const x of cells) extra(x, now);
  const g = map.getContext('2d'); g.clearRect(0, 0, map.width, map.height); g.drawImage(mapBg, 0, 0); const r = side ? 11 : 8;
  for (let i = race.ranking.length; i--;) { const c = race.ranking[i]; g.beginPath(); g.arc(map.px(c.x), map.pz(c.z), c.bot ? r * 0.72 : r, 0, 7); g.fillStyle = COLORS[c.color].hex; g.fill(); g.lineWidth = 2.5; g.strokeStyle = c.bot ? 'rgba(15,17,22,.7)' : '#15171c'; g.stroke(); }
  if (side) { const key = race.ranking.map((c) => c.i).join(); if (side.key !== key) { side.key = key; side.lastChild.replaceChildren(...race.ranking.map((c) => h('li', { style: paint(c.color) }, h('b', {}, String(c.rank)), h('i', { class: 'swatch' }), h('span', { class: 'nm' }, c.name)))); } }
}
// 赛道纪录：每条赛道最快的一圈，只记真人自己开出来的，存在这台电脑上
const records = saved('records', {}), recordOf = (d) => records[d.id + (d.mirrored ? '~' : '')];
function record(c, time) {
  if (!time || c.auto || phase !== 'race') return; const d = track.def, old = recordOf(d); if (old && old.t <= time) return;
  records[d.id + (d.mirrored ? '~' : '')] = { t: +time.toFixed(3), name: c.name }; localStorage.setItem('records', JSON.stringify(records)); if (old) { flash(c.i, '赛道新纪录', 1800, 'small gold'); snd.play('record', cells.find((x) => x.c === c)?.pan); }
}
function onEvent(e) {
  view.event(e); if (phase === 'lobby') return; const human = e.car >= 0 && !race.cars[e.car].bot, name = (i) => race.cars[i]?.name;
  if (e.type === 'beep') { snd.play('beep'); for (const x of cells) flash(x.c.i, String(e.n), 900, 'count'); } else if (e.type === 'go') { snd.play('go'); for (const x of cells) flash(x.c.i, '出发！', 800, 'count'); }
  else if (e.type === 'boom') snd.play('boom'); else if (e.type === 'end' && phase === 'race') later(finishRace, 1200);
  if (e.type === 'hit' && e.by >= 0 && e.by !== e.car && !race.cars[e.by].bot) flash(e.by, `命中 ${name(e.car)}`, 1100, 'small');
  if (!human) return; const id = race.cars[e.car].id;
  const pan = cells.find((x) => x.c.i === e.car)?.pan || 0; if (e.type === 'use') snd.play(e.item, pan); else if (e.type !== 'boom') snd.play(e.type, pan, e);
  if (e.type === 'perfect') flash(e.car, '完美起步', 1100, 'small'); else if (e.type === 'lap') { flash(e.car, e.lap === race.laps ? '最后一圈' : e.best ? '个人最快圈' : `第 ${e.lap} 圈`, 1300, 'small'); record(race.cars[e.car], e.time); } else if (e.type === 'sling') flash(e.car, '尾流弹弓', 900, 'small'); else if (e.type === 'finish') { flash(e.car, '冲线！', 1800); record(race.cars[e.car], race.cars[e.car].last); } else if (e.type === 'block') flash(e.car, '护盾挡下', 900, 'small');
  if (['hit', 'wall', 'bump', 'land', 'pad', 'box', 'item', 'finish', 'block', 'driftboost', 'perfect', 'charge', 'sling'].includes(e.type)) pad(id, { t: 'fx', k: e.type, by: e.kind, n: e.tier });
}

// ---- 同步到手机 ----
const padCache = new Map(); let padAt = 0;
const pad = (id, m) => { if (id[0] === 'p') send({ t: 'pad', id, m }); };
function sendPads(force) {
  const now = performance.now(); if (!force && now - padAt < 90) return; padAt = now; const tot = match && standings();
  for (const p of roster) {
    if (p.kind !== 'pad' || !p.online) continue; const c = phase !== 'lobby' && race?.cars.find((x) => x.id === p.id), s = match?.scores.get(p.id);
    const m = { t: 'state', phase: paused ? 'paused' : phase }; if (phase === 'lobby') m.n = roster.filter((r) => r.online).length;
    else { m.round = match.round + 1; m.rounds = match.rounds; if (c && !c.retired) { m.rank = c.rank; m.of = race.cars.length; m.lap = Math.min(race.laps, Math.max(1, c.lap + 1)); m.laps = race.laps; m.item = c.item; m.roll = c.rolling > 0; m.done = c.done !== null; m.name = c.item && ITEM_NAMES[c.item]; } else m.wait = true; if (s) { m.points = s.points; m.gain = s.last; m.place = tot.indexOf(s) + 1; m.total = tot.length; } }
    const j = JSON.stringify(m); if (padCache.get(p.id) !== j) { padCache.set(p.id, j); pad(p.id, m); }
  }
}

// ---- 主循环：物理固定 120Hz，画面按显示器刷新率插值 ----
let last = 0, acc = 0, flyT = 0, T0 = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last; last = now; if (!race) return; if (raw < 200) view.pace(raw, now); const dt = paused ? 0 : Math.min(0.1, raw / 1000); T0 += dt;
  const run = phase === 'race' || phase === 'lobby' || phase === 'result' || phase === 'final';
  if (run && !paused) { if (phase === 'race') readInputs(dt); acc += dt; while (acc >= DT) { acc -= DT; race.step(); } for (const e of race.events) onEvent(e); race.events.length = 0; }
  if (phase === 'intro') flyT += dt;
  const alpha = run ? acc / DT : 1; if (run && race.phase === 'done') acc = 0;
  view.draw({ t: T0, dt, alpha, views, mode: phase === 'race' ? 'race' : phase === 'intro' ? 'fly' : 'tv', fly: 0.012 + flyT * 0.024, focus: phase === 'lobby' ? 2 : race.ranking[0]?.i || 0 });
  if (phase === 'race') { hud(now); if (race.phase === 'race' && !paused) for (const x of cells) snd.engine(x.c.id, x.c, cells.length, x.pan); } sendPads();
  if (!$('fps').hidden && (now | 0) % 20 === 0) $('fps').textContent = `${view.stats.fps.toFixed(0)} 帧  清晰度 ${(view.stats.scale * 100).toFixed(0)}%${view.stats.lean ? '  已自动改用流畅档' : ''}`;
}
const drawMute = () => { $('mute').textContent = snd.isMuted() ? '声音：关' : '声音：开'; }; $('mute').onclick = () => { snd.setMuted(!snd.isMuted()); drawMute(); }; drawMute();
$('menu').onclick = () => setPaused(!paused);
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
info = await fetch('/api/info').then((r) => r.json()).catch(() => info);
toLobby(); connect(); requestAnimationFrame((t) => { last = t; frame(t); });
window.game = { view, show: (id) => toLobby(0, id), get track() { return track; }, get race() { return race; }, get match() { return match; }, get phase() { return phase; }, startMatch, startRace, endMatch, playerLeft, finishRace, advance, inputs, cfg }; // 调试用
