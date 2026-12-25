// 电脑端：大厅、比赛流程、界面。规则在 sim/，画面在 view.js
import { COLORS, TEAMS, MODES } from '../shared.js';
import { MAPS } from '../sim/maps.js';
import { ORES } from '../sim/ores.js';
import { Mine, DT, HOOK, BOOST, BOOST_CD, STAGES, EVENTS } from '../sim/mine.js';
import { think } from '../sim/bot.js';
import { L, nth, onLang, dress } from '../i18n.js';
import { View } from './view.js';
import { ore as drawOre } from './ore-art.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id), root = document.documentElement;
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === false || v === null) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'html') e.innerHTML = v; else if (k === 'c') e.style.setProperty('--c', v); else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return e;
}
const BOTS = ['螺丝', '豆包侠', '哐当', '慢慢来', '铁胃', '打滑', '小陀螺', '迷路了'];
const find = (list, id) => list.find((x) => x.id === id);

// ---- 设置 ----
const set = { mode: 'ffa', map: 'random', time: '150', fill: '4', level: '1', events: '1' };
const CHOICES = { mode: MODES.map((m) => m.id), map: ['random', ...MAPS.map((m) => m.id)], time: ['90', '150', '240'], fill: ['0', '2', '4', '6', '8'], level: ['0', '1', '2'], events: ['1', '0'] };
try { const s = JSON.parse(localStorage.getItem('tuggers')) || {}; for (const k in set) if (CHOICES[k].includes(s[k])) set[k] = s[k]; } catch { /* 用默认设置 */ }
function change(k, v) {
  if (phase !== 'lobby' || !CHOICES[k]?.includes(v) || set[k] === v) return;
  set[k] = v; try { localStorage.setItem('tuggers', JSON.stringify(set)); } catch { /* 无痕模式 */ }
  if (k === 'mode' || k === 'map') practice(); tell(); redraw();
}

// ---- 比赛流程 ----
const view = new View($('field')), inputs = new Map(), sentState = new Map();
let phase = 'lobby', roster = [], mine = null, stage = 0, info = null, wait = 0, extras = [], playMaps = [];
const live = () => phase === 'match' || phase === 'paused';

function paint(list) { // 红蓝拔河时按队伍换成暖色或冷色；自己的颜色合适就保留
  if (set.mode !== 'team') return list; const used = new Set(), keep = new Set();
  for (const p of list) if (p.color % 2 === p.team && !used.has(p.color)) { keep.add(p); used.add(p.color); }
  for (const p of list) if (!keep.has(p)) { p.color = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => c % 2 === p.team && !used.has(c)) ?? p.team; used.add(p.color); }
  return list;
}
function crew(list, total, level) { // 真人加电脑补位
  const people = list.map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team, bot: false, level: 1 })), names = [...BOTS].sort(() => Math.random() - 0.5);
  for (let i = 0; people.length < total; i++) {
    const colors = new Set(people.map((p) => p.color)), red = people.filter((p) => p.team === 0).length;
    people.push({ id: 'bot' + i, name: L(names[i]), color: [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !colors.has(c)), team: red > people.length - red ? 1 : 0, bot: true, level });
  }
  return paint(people);
}
const pickMap = () => find(MAPS, set.map) || MAPS[Math.floor(Math.random() * MAPS.length)];
function practice(keep = false) { mine = new Mine(keep && mine ? mine.map.id : pickMap().id, { mode: set.mode, practice: true, seed: Date.now(), players: crew(roster, Math.max(3, roster.length), 0) }); view.setMine(mine); } // 大厅：真人可以试开，电脑陪练
function canStart() { // 比拼至少要有两方
  const n = roster.filter((p) => p.online), total = Math.max(n.length, +set.fill); if (!n.length) return false; if (set.mode === 'coop') return true;
  return set.mode === 'ffa' ? total > 1 : total > n.length || new Set(n.map((p) => p.team)).size > 1;
}
function begin() {
  if (!canStart()) return; const list = roster.filter((p) => p.online), i = MAPS.indexOf(pickMap()); stage = 0; playMaps = [...MAPS.slice(i), ...MAPS.slice(0, i)];
  extras = crew(list, Math.max(list.length, +set.fill), +set.level); dig();
}
function dig(carry) {
  phase = 'match'; mine = new Mine(playMaps[stage % MAPS.length].id, { mode: set.mode, time: +set.time, events: set.events === '1', seed: Date.now(), stage, carry, players: extras });
  $('feed').replaceChildren(); view.setMine(mine); tell(); redraw(); if (set.mode === 'coop') for (const p of mine.pods) { const r = find(roster, p.id); if (r) p.auto = !r.online; }
}
function lobby() { phase = 'lobby'; big(''); $('feed').replaceChildren(); practice(); tell(); redraw(); }
function finish() {
  if (set.mode === 'coop' && mine.winner === 0 && stage + 1 < STAGES) { stage++; dig(mine.carry()); return; }
  phase = 'result'; big(''); tell(); redraw(); const happy = mine.ranking.some((p) => !p.bot && (set.mode === 'ffa' ? p.rank === 1 : p.team === mine.winner)); audio.play(happy ? 'win' : 'lose');
}
function pause(v) { if (v && phase === 'match') phase = 'paused'; else if (!v && phase === 'paused') phase = 'match'; else return; for (const i of inputs.values()) i.held = 0; tell(); redraw(); }
const again = () => { if (canStart()) begin(); else lobby(); };

// ---- 与服务器通信 ----
let ws = null, retry = true; const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const tell = () => { send({ t: 'room', phase: phase === 'lobby' ? 'lobby' : 'match', mode: set.mode }); sentState.clear(); };
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws?role=host`); ws.onopen = () => { notice(''); tell(); }; ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => { if (retry) { notice(L('与本地服务器断开，正在重连…')); setTimeout(connect, 700); } };
}
function receive(m) {
  if (Array.isArray(m)) return input(m[0], m[1] / 100, m[2] / 100, m[3]);
  if (m.t === 'roster') {
    const old = roster; roster = m.list; if (roster.some((p) => !find(old, p.id))) audio.play('join');
    if (phase === 'lobby') { const same = old.length === roster.length && roster.every((p) => { const q = find(old, p.id); return q && q.team === p.team && q.color === p.color; }); if (!same) practice(true); }
    for (const p of mine.pods) { const r = find(roster, p.id); if (r) { p.auto = !r.online; p.name = r.name; } } sentState.clear(); redraw();
  } else if (m.t === 'left') gone(m.id);
  else if (m.t === 'go') { audio.unlock(); if (phase === 'lobby') begin(); else if (phase === 'result') again(); }
  else if (m.t === 'end') { if (phase !== 'lobby') lobby(); }
  else if (m.t === 'set') change(m.k, m.v);
  else if (m.t === 'replaced') { retry = false; notice(L('游戏已在另一个窗口打开，这个窗口可以关闭。')); }
}
function gone(id) {
  inputs.delete(id); if (!live()) return; const p = find(mine.pods, id); if (!p) return; mine.leave(id); extras = extras.filter((q) => q.id !== id); feed(L('{name} 退出了', { name: p.name }));
  if (!mine.pods.some((q) => !q.bot)) { lobby(); feed(L('所有玩家都退出了')); }
}

// ---- 输入 ----
function input(id, x, y, held) { const i = inputs.get(id) || { x: 0, y: 0, held: 0 }, fresh = held & ~i.held; Object.assign(i, { x, y, held }); inputs.set(id, i); const p = fresh && phase !== 'paused' && find(mine.pods, id); if (p) p.edge |= fresh; }
const KEYS = [{ id: 'key1', dirs: ['KeyW', 'KeyD', 'KeyS', 'KeyA'], hook: ['Space'], boost: ['ShiftLeft'] }, { id: 'key2', dirs: ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'], hook: ['Enter', 'NumpadEnter'], boost: ['ShiftRight'] }], downs = new Set();
function keySend(k) { const [u, r, d, l] = k.dirs.map((c) => +downs.has(c)), x = r - l, y = d - u, n = Math.hypot(x, y) || 1; input(k.id, x / n, y / n, (k.hook.some((c) => downs.has(c)) ? HOOK : 0) | (k.boost.some((c) => downs.has(c)) ? BOOST : 0)); }
function keys(e, press) {
  const k = KEYS.find((q) => [...q.dirs, ...q.hook, ...q.boost].includes(e.code)); if (!k || !find(roster, k.id)) return;
  if (!press) { downs.delete(e.code); keySend(k); return; } if (e.metaKey || e.ctrlKey || e.altKey || !(phase === 'lobby' || phase === 'match') || e.target.tagName === 'SELECT') return; e.preventDefault(); downs.add(e.code); keySend(k);
}
addEventListener('keydown', (e) => { audio.unlock(); if (e.code === 'Escape' && !e.repeat && live()) pause(phase === 'match'); else keys(e, true); }); addEventListener('keyup', (e) => keys(e, false));
addEventListener('blur', () => { downs.clear(); for (const k of KEYS) if (inputs.has(k.id)) keySend(k); }); addEventListener('pointerdown', () => audio.unlock());

// ---- 主循环 ----
let last = performance.now(), acc = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000), still = phase === 'paused' || phase === 'result'; last = now;
  if (!still) { acc += dt; while (acc >= DT) { acc -= DT; tick(); if (phase === 'result') { acc = 0; break; } } }
  view.draw(still ? 1 : acc / DT, phase === 'paused' ? 0 : dt); if ((slow += dt) > 0.1) { slow = 0; hud(); padStates(); }
}
function tick() {
  for (const p of mine.pods) { if (p.bot || p.auto) think(mine, p); else { const i = inputs.get(p.id); p.ix = i?.x || 0; p.iy = i?.y || 0; } }
  mine.step(); for (const e of mine.events) happen(e); mine.events.length = 0; if (mine.phase === 'done') finish(); if (wait > 0 && (wait -= DT) <= 0) big('');
}
const toPad = (id, m) => { if (id?.[0] === 'p') send({ t: 'pad', id, m }); };
function happen(e) {
  view.event(e); if (!mine.practice || roster.some((p) => p.id === e.id)) audio.play(e.t, e);
  if (e.t === 'boost') toPad(e.id, { t: 'cool', ms: BOOST_CD * 1000 }); if (e.t === 'grab') toPad(e.id, { t: 'buzz', p: 25 }); if (e.t === 'bank') toPad(e.id, { t: 'buzz', p: [20, 40, 30] }); if (e.t === 'stun') toPad(e.id, { t: 'hit' });
  if (mine.practice) return; const nm = (p) => h('b', { c: COLORS[p.color] }, p.name), who = find(mine.pods, e.id), by = find(mine.pods, e.by);
  if (e.t === 'stun' && by && who) feed(nm(by), ' ' + L('撞晕了') + ' ', nm(who)); if (e.t === 'bank' && e.v >= 7 && who) feed(nm(who), ' ' + L(ORES[e.kind].name) + ' +' + e.v);
  if (e.t === 'raid' && by && mine.mode !== 'coop') feed(nm(by), ' ' + L('炸了一座船坞') + ' −' + e.loss); if (e.t === 'eaten') feed(L('噬矿虫吃掉了 {ore}', { ore: L(ORES[e.kind].name) }));
  if (e.t === 'count') big(String(e.n), mine.mode === 'coop' ? L('第 {n} 关', { n: stage + 1 }) + ' · ' + L('定额 {n}', { n: mine.quota }) : L(mine.map.name)); if (e.t === 'go') { big(L('开拖！')); wait = 0.8; }
  if (e.t === 'event') { big(L(EVENTS[e.kind])); wait = 1.3; } if (e.t === 'rush') { big(L('矿值翻倍！'), L('最后 30 秒')); wait = 1.8; audio.music(2); }
  if (e.t === 'end') { if (mine.mode === 'coop') { const more = stage + 1 < STAGES; big(e.won ? (more ? L('达标！') : L('全部赶完！')) : L('没赶上'), e.won && more ? L('准备下一关') : ''); audio.play(e.won ? 'win' : 'lose'); } else big(verdict(mine)); }
}
const verdict = (w) => (w.winner < 0 ? L('平局') : L('{name} 获胜', { name: w.mode === 'team' ? L(TEAMS[w.winner].name) : w.ranking[0].name }));

function padStates() { // 手机上的状态：有变化才发
  for (const r of roster) {
    if (r.kind !== 'pad') continue; const p = phase === 'lobby' ? null : find(mine.pods, r.id) || (phase === 'result' && find(mine.ranking, r.id)), taken = roster.filter((q) => q !== r).map((q) => q.color);
    const m = phase === 'lobby' ? { t: 'state', phase, taken } : { t: 'state', phase, taken, wait: !p, ...(p && { color: p.color, mode: mine.mode, score: mine.mode === 'ffa' ? mine.docks[p.dock].score : p.earned, sum: mine.docks[p.dock].score, tow: p.line?.ore?.kind || '', rank: p.rank, hauls: p.hauls, won: mine.winner < 0 ? null : p.team === mine.winner }) };
    const s = JSON.stringify(m); if (sentState.get(r.id) !== s) { sentState.set(r.id, s); send({ t: 'pad', id: r.id, m }); }
  }
}

// ---- 界面 ----
function big(text, sub = '') { const b = $('big'); b.classList.remove('pop'); b.replaceChildren(...(text ? [h('div', {}, text, sub && h('small', {}, sub))] : [])); void b.offsetWidth; if (text) b.classList.add('pop'); wait = 0; }
function feed(...kids) { const p = h('p', {}, kids); $('feed').append(p); while ($('feed').children.length > 3) $('feed').firstChild.remove(); setTimeout(() => p.remove(), 4000); }
function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }
let hudKey = '';
function hud() {
  if (phase === 'lobby') return; const w = mine, s = Math.max(0, Math.ceil(w.time)), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, score = (p) => (w.mode === 'ffa' ? w.docks[p.dock].score : p.earned);
  const key = JSON.stringify([stage, clock, w.docks.map((d) => d.score), w.pods.map((p) => [p.id, p.name, score(p)]), root.lang]); if (key === hudKey) return; hudKey = key;
  const top = Math.max(1, ...w.pods.map(score)), chip = (p) => h('div', { class: 'chip' + (score(p) === top ? ' lead' : ''), c: COLORS[p.color] }, h('span', {}, p.name), h('b', { class: 'num' }, String(score(p)))), left = w.mode === 'team' ? w.pods.filter((p) => p.team === 0) : w.pods.slice(0, Math.ceil(w.pods.length / 2)), right = w.pods.filter((p) => !left.includes(p));
  const time = h('span', { class: 'num' + (s <= 15 ? ' low' : '') }, clock), side = (i) => h('span', { class: 'num', c: TEAMS[i].hex }, String(w.docks[i].score));
  const mid = w.mode === 'coop' ? [h('span', {}, L('第 {n} 关', { n: stage + 1 })), time, h('span', { class: 'bar', role: 'img', 'aria-label': `${w.docks[0].score}/${w.quota}` }, h('i', { style: `width:${Math.min(100, (w.docks[0].score / w.quota) * 100)}%` }), h('b', {}, `${w.docks[0].score} / ${w.quota}`))] : w.mode === 'team' ? [side(0), time, side(1)] : [time];
  $('hud').replaceChildren(h('div', { class: 'side' }, left.map(chip)), h('div', { id: 'mid' }, mid), h('div', { class: 'side' }, right.map(chip)));
}
function redraw() {
  const inLobby = phase === 'lobby'; document.body.className = inLobby ? 'lobby' : phase === 'match' ? 'play' : 'play still'; $('hud').hidden = inLobby; $('menu').hidden = phase !== 'match'; hudKey = ''; audio.music(phase === 'match' ? (mine.rush ? 2 : 1) : inLobby && roster.length ? 0.5 : 0);
  $('mute').textContent = audio.isMuted() ? L('声音：关') : L('声音：开');
  if (inLobby) { const focus = document.activeElement?.dataset?.k, top = $('side').scrollTop; drawSide(); drawCrew(); $('side').scrollTop = top; if (focus) $('side').querySelector(`[data-k=${focus}]`)?.focus(); } drawOver();
}
const pickOne = (k, label, names) => h('label', {}, L(label), h('select', { onchange: (e) => change(k, e.target.value), 'data-k': k }, CHOICES[k].map((v, i) => h('option', { value: v, selected: set[k] === v }, names[i]))));
const TIPS = [['sand', '1 分，轻'], ['prism', '3 分'], ['ember', '7 分，偏重'], ['core', '20 分，很重，适合一起拖'], ['bubble', '4 分，几乎没有重量'], ['geode', '1–12 分，入坞揭晓'], ['boom', '钩住 4 秒后爆炸，甩给对手'], ['comet', '15 分，飞过就没了']];
function legend() { return h('div', { id: 'ores' }, TIPS.map(([k, tip]) => { const c = h('canvas', { width: 68, height: 68 }), g = c.getContext('2d'), s = 30 / Math.max(1.8, ORES[k].r * 1.08); g.translate(34, 34); g.scale(s, s); drawOre(g, { kind: k, id: 3, spin: 0, fuse: 0 }, 0); return h('div', {}, c, h('span', {}, h('b', {}, L(ORES[k].name)), h('small', {}, L(tip)))); })); }
function drawSide() {
  $('side').replaceChildren(
    h('header', {}, h('div', { class: 'qr', html: info ? qrSvg(info.join, L('扫码加入')) : '' }), h('h1', {}, L('拽星小队')), h('p', { class: 'url' }, info?.join.replace(/\/$/, '') || ''), h('p', {}, L('手机连同一 Wi-Fi，扫码当手柄'))),
    h('div', {}, h('h2', {}, L('模式')), h('div', { id: 'modes' }, MODES.map((m) => h('button', { type: 'button', 'aria-pressed': String(m.id === set.mode), onclick: () => change('mode', m.id) }, h('b', {}, L(m.name)), h('span', {}, L(m.desc)))))),
    h('div', { id: 'opts' }, pickOne('map', '矿区', [L('随机'), ...MAPS.map((m) => L(m.name))]), set.mode !== 'coop' && pickOne('time', '时间', CHOICES.time.map((v) => L('{n} 分钟', { n: v / 60 }))), pickOne('fill', '电脑补位', CHOICES.fill.map((v) => (v === '0' ? L('不要') : L('补到 {n} 人', { n: v })))), pickOne('level', '电脑水平', [L('轻松'), L('普通'), L('高手')]), pickOne('events', '突发事件', [L('开'), L('关')])),
    h('div', {}, h('h2', {}, L('矿石')), legend()));
}
function drawCrew() {
  const team = set.mode === 'team', ok = canStart(), some = roster.some((p) => p.online), hint = [L('WASD 移动，空格放绳或松开，左 Shift 冲刺'), L('方向键移动，回车放绳或松开，右 Shift 冲刺')];
  const seat = (p) => h('div', { class: 'seat' + (p.online ? '' : ' off'), c: COLORS[p.color] }, h('b', {}, p.name), !p.online ? h('small', {}, L('已断线')) : p.captain && h('small', {}, L('房主')), team && h('button', { type: 'button', 'aria-label': L('{name}，点击换队', { name: p.name }), onclick: () => send({ t: 'team', id: p.id }) }, L(TEAMS[p.team].name)), h('button', { type: 'button', 'aria-label': L('移除 {name}', { name: p.name }), onclick: () => send({ t: 'kick', id: p.id }) }, '×'));
  $('crew').replaceChildren(
    h('div', { id: 'list' }, roster.length ? roster.map(seat) : h('p', {}, L('还没有人加入'), ' ', h('small', {}, L('加入后就能在上面的矿区试开')))),
    h('button', { id: 'start', class: 'go', type: 'button', disabled: !ok, onclick: begin }, ok ? L('开始') : some ? L('至少要两方，请打开电脑补位') : L('等待玩家加入')),
    h('div', { id: 'keys' }, [1, 2].map((n) => { const p = find(roster, 'key' + n), name = n === 1 ? L('键盘 1') : L('键盘 2'); return p ? h('span', {}, h('b', {}, p.name), ' ', hint[n - 1]) : h('button', { type: 'button', title: hint[n - 1], 'aria-label': L('添加键盘玩家') + ' ' + n, onclick: () => send({ t: 'key', n, name }) }, '+ ' + name); })));
}
function drawOver() {
  const o = $('over'); o.hidden = live() ? phase !== 'paused' : phase !== 'result'; if (o.hidden) { o.replaceChildren(); return; }
  if (phase === 'paused') o.replaceChildren(h('section', { role: 'dialog', 'aria-label': L('已暂停') }, h('h2', {}, L('已暂停')), h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', onclick: () => pause(false) }, L('继续')), h('button', { type: 'button', onclick: again }, L('重新开始')), h('button', { type: 'button', onclick: lobby }, L('回到大厅'))), h('div', { class: 'row' }, roster.map((p) => h('button', { type: 'button', onclick: () => send({ t: 'kick', id: p.id }) }, L('移除 {name}', { name: p.name }))))));
  else {
    const w = mine, coop = w.mode === 'coop', title = coop ? (w.winner === 0 ? L('全部赶完！') : L('没赶上')) : verdict(w), c = w.winner < 0 || coop ? undefined : w.mode === 'team' ? TEAMS[w.winner].hex : COLORS[w.ranking[0].color];
    o.replaceChildren(h('section', { role: 'dialog', 'aria-label': title, c }, h('h2', {}, title), coop && h('p', {}, L('坚持到第 {n} 关', { n: stage + 1 })), h('table', {}, h('tr', {}, [L('名次'), L('玩家'), L('矿值'), L('入坞'), L('争抢')].map((t) => h('th', {}, t))), w.ranking.map((p) => h('tr', { c: COLORS[p.color] }, h('td', {}, root.lang === 'en' ? nth(p.rank) : String(p.rank)), h('td', {}, h('i'), p.name), h('td', {}, String(p.total)), h('td', {}, String(p.hauls)), h('td', {}, String(p.steals))))), h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', onclick: again }, L('再来一局')), h('button', { type: 'button', onclick: lobby }, L('回到大厅')))));
  }
  o.querySelector('.go')?.focus();
}
$('menu').onclick = () => pause(true); $('mute').onclick = () => { audio.setMuted(!audio.isMuted()); redraw(); }; $('full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.().catch(() => {}); };
document.addEventListener('click', (e) => { if (e.target.closest?.('button') && !$('over').contains(document.activeElement)) document.activeElement?.blur(); }); // 空格和回车留给键盘玩家
onLang(redraw); new ResizeObserver(([e]) => view.resize(e.contentRect.width, e.contentRect.height)).observe($('stage'));
practice(); dress(); redraw(); connect(); requestAnimationFrame(frame); fetch('/api/info').then((r) => r.json()).then((i) => { info = i; redraw(); });
