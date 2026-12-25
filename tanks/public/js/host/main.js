// 电脑端：大厅、对战流程、界面。规则在 sim/，画面在 view.js 和各个 style-*.js
import { COLORS, TEAMS, STYLES, MODES } from '../shared.js';
import { MAPS } from '../sim/maps.js';
import { Battle, DT, FIRE, DASH, ITEMS } from '../sim/battle.js';
import { think } from '../sim/bot.js';
import { L, nth, onLang, dress } from '../i18n.js';
import { View, swatch } from './view.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id), root = document.documentElement;
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === false || v === null) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'html') e.innerHTML = v; else if (k === 'c') e.style.setProperty('--c', v); else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return e;
}
const STAGES = MAPS.length, BOTS = ['铁憨憨', '小钢炮', '老六', '推土机', '火药桶', '慢半拍', '大块头', '咸鱼'];
const find = (list, id) => list.find((x) => x.id === id);

// ---- 设置 ----
const set = { style: 'retro', mode: 'coop', map: 'random', time: '180', fill: '4', level: '1', items: '1' };
const CHOICES = { style: STYLES.map((s) => s.id), mode: MODES.map((m) => m.id), map: ['random', ...MAPS.map((m) => m.id)], time: ['120', '180', '300'], fill: ['0', '2', '4', '6', '8'], level: ['0', '1', '2'], items: ['1', '0'] };
try { const s = JSON.parse(localStorage.getItem('settings')) || {}; for (const k in set) if (CHOICES[k].includes(s[k])) set[k] = s[k]; } catch { /* 用默认设置 */ }
function change(k, v) {
  if (!CHOICES[k]?.includes(v) || set[k] === v) return; if (phase !== 'lobby' && k !== 'style') return;
  set[k] = v; try { localStorage.setItem('settings', JSON.stringify(set)); } catch { /* 无痕模式 */ }
  if (k === 'style') applyStyle(true); else if (phase === 'lobby' && (k === 'mode' || k === 'map')) practice();
  tell(); redraw();
}
function applyStyle(say) {
  root.dataset.style = set.style; audio.setTone(set.style); view.setStyle(set.style);
  if (say && phase !== 'lobby') toast(L(find(STYLES, set.style).name));
}

// ---- 状态 ----
const view = new View($('field')), inputs = new Map();
let phase = 'lobby', roster = [], battle = null, stage = 0, info = null, wait = 0, resultOf = null, extras = [], demoAge = 0, playMaps = [];
const live = () => phase === 'match' || phase === 'paused';

// 红蓝对抗时按队伍换成暖色或冷色；自己的颜色合适就保留
function paint(list, mode) {
  if (mode !== 'team') return list; const used = new Set();
  for (const p of list) if (p.color % 2 === p.team && !used.has(p.color)) { p.keep = true; used.add(p.color); }
  for (const p of list) if (!p.keep) { p.color = [0, 1, 2, 3, 4, 5, 6, 7].find((c) => c % 2 === p.team && !used.has(c)) ?? p.team; used.add(p.color); }
  return list;
}
function crew(list, total, level) { // 真人加电脑补位
  const people = list.map((p) => ({ id: p.id, name: p.name, color: p.color, team: p.team, bot: false, level: 1 }));
  const names = [...BOTS].sort(() => Math.random() - 0.5);
  for (let i = 0; people.length < total; i++) {
    const colors = new Set(people.map((p) => p.color)), red = people.filter((p) => p.team === 0).length, team = red > people.length - red ? 1 : 0;
    people.push({ id: 'bot' + i, name: L(names[i]), color: [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !colors.has(c)), team, bot: true, level });
  }
  return paint(people, set.mode);
}
const pickMap = () => find(MAPS, set.map) || MAPS[Math.floor(Math.random() * MAPS.length)];
function practice(keep = false) { // 大厅：真人可以试开，电脑坦克陪练
  const map = keep && battle ? battle.map : pickMap(); battle = new Battle(map, { mode: set.mode, practice: true, seed: Date.now(), players: crew(roster, Math.max(4, roster.length), 0) });
  if (set.mode === 'coop') for (const t of battle.tanks) if (t.bot) t.team = 1; demoAge = 0; view.setBattle(battle);
}
function begin() {
  const list = roster.filter((p) => p.online); if (!list.length || !canStart()) return; stage = 0;
  const first = pickMap(), i = MAPS.indexOf(first); playMaps = [...MAPS.slice(i), ...MAPS.slice(0, i)];
  extras = crew(list, Math.max(list.length, +set.fill), +set.level); fight();
}
function fight(carry) {
  phase = 'match'; resultOf = null; battle = new Battle(playMaps[stage % STAGES], { mode: set.mode, time: +set.time, items: set.items === '1', seed: Date.now(), stage, carry, players: extras });
  $('feed').replaceChildren(); view.setBattle(battle); tell(); redraw(); if (set.mode === 'coop') big(L('第 {n} 关', { n: stage + 1 }), L(battle.map.name));
}
function canStart() { // 混战和对抗至少要有两方
  const n = roster.filter((p) => p.online), total = Math.max(n.length, +set.fill); if (!n.length) return false; if (set.mode === 'coop') return true;
  return set.mode === 'ffa' ? total > 1 : total > n.length || new Set(n.map((p) => p.team)).size > 1;
}
function lobby() { phase = 'lobby'; resultOf = null; big(''); $('feed').replaceChildren(); practice(); tell(); redraw(); }
function finish() { // 一场打完
  if (set.mode === 'coop' && battle.winner === 0 && stage + 1 < STAGES) { stage++; return fight(battle.carry()); }
  phase = 'result'; resultOf = battle; big(''); tell(); redraw();
  const people = battle.ranking.some((t) => !t.bot && (set.mode === 'ffa' ? t.rank === 1 : t.team === battle.winner)); audio.play(people ? 'win' : 'lose');
}
function pause(v) { if (v && phase === 'match') phase = 'paused'; else if (!v && phase === 'paused') phase = 'match'; else return; for (const i of inputs.values()) i.held = 0; tell(); redraw(); }

// ---- 与服务器通信 ----
let ws = null; const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const tell = () => { send({ t: 'room', phase: phase === 'lobby' ? 'lobby' : 'match', style: set.style, mode: set.mode }); sentState.clear(); };
let retry = true;
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws?role=host`);
  ws.onopen = () => { notice(''); tell(); }; ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => { if (retry) { notice(L('与本地服务器断开，正在重连…')); setTimeout(connect, 700); } };
}
function receive(m) {
  if (Array.isArray(m)) { input(m[0], m[1], m[2]); return; }
  if (m.t === 'roster') {
    const before = new Set(roster.map((p) => p.id)), old = roster; roster = m.list; if (roster.some((p) => !before.has(p.id))) audio.play('join');
    if (phase === 'lobby') syncPractice(old); else for (const t of battle.players) { const p = find(roster, t.id); if (p) { t.auto = !p.online; t.name = p.name; } }
    sentState.clear(); redraw();
  } else if (m.t === 'left') gone(m.id);
  else if (m.t === 'go') { audio.unlock(); if (phase === 'lobby') begin(); else if (phase === 'result') again(); }
  else if (m.t === 'end') { if (phase !== 'lobby') lobby(); }
  else if (m.t === 'set') change(m.k, m.v);
  else if (m.t === 'replaced') { retry = false; notice(L('游戏已在另一个窗口打开，这个窗口可以关闭。')); }
}
function syncPractice(old) { // 有人加入、改色或换队：队伍变了就重开试玩，否则只改外观
  const same = old.length === roster.length && roster.every((p) => { const q = find(old, p.id); return q && q.team === p.team && q.color === p.color; });
  if (!same) practice(true); else for (const t of battle.tanks) { const p = find(roster, t.id); if (p) t.name = p.name; }
}
function gone(id) {
  inputs.delete(id); if (phase === 'lobby') return; const t = battle.tanks.find((q) => q.id === id); if (!t) return;
  battle.leave(id); extras = extras.filter((p) => p.id !== id); if (live()) feed(L('{name} 退出了', { name: t.name }));
  if (live() && !battle.players.some((q) => !q.bot)) { lobby(); toast(L('所有玩家都退出了')); }
}
const again = () => { if (canStart()) begin(); else lobby(); };

// ---- 输入 ----
function input(id, dir, held) {
  const i = inputs.get(id) || { dir: -1, held: 0 }; const fresh = held & ~i.held; i.dir = dir; i.held = held; inputs.set(id, i);
  if (fresh && battle) { const t = battle.tanks.find((q) => q.id === id); if (t) t.edge |= fresh; }
}
const KEYS = [{ id: 'key1', dirs: ['KeyW', 'KeyD', 'KeyS', 'KeyA'], fire: ['Space'], dash: ['ShiftLeft'] }, { id: 'key2', dirs: ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'], fire: ['Enter', 'NumpadEnter'], dash: ['ShiftRight'] }];
const downs = []; // 按下的键，后按的方向优先
function keys(e, press) {
  if (e.metaKey || e.ctrlKey || e.altKey) return; const k = KEYS.find((q) => [...q.dirs, ...q.fire, ...q.dash].includes(e.code)); if (!k || !find(roster, k.id) || !(phase === 'lobby' || phase === 'match') || e.target.tagName === 'SELECT') return; e.preventDefault();
  const i = downs.indexOf(e.code); if (press && i < 0) downs.push(e.code); if (!press && i >= 0) downs.splice(i, 1); keySend(k);
}
const keySend = (k) => { const d = downs.findLast((c) => k.dirs.includes(c)); input(k.id, d ? k.dirs.indexOf(d) : -1, (downs.some((c) => k.fire.includes(c)) ? FIRE : 0) | (downs.some((c) => k.dash.includes(c)) ? DASH : 0)); };
addEventListener('keydown', (e) => { audio.unlock(); if (e.repeat) { keys(e, true); return; } if (e.code === 'Escape' && live()) { pause(phase === 'match'); return; } if (e.code === 'KeyT' && !e.metaKey && !e.ctrlKey) nextStyle(); keys(e, true); });
addEventListener('keyup', (e) => keys(e, false)); addEventListener('blur', () => { downs.length = 0; KEYS.forEach((k) => { if (inputs.has(k.id)) keySend(k); }); }); addEventListener('pointerdown', () => audio.unlock());

// ---- 主循环 ----
let last = performance.now(), acc = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (battle && phase !== 'paused' && phase !== 'result') { acc += dt; while (acc >= DT) { acc -= DT; tick(); if (phase === 'result') { acc = 0; break; } } }
  view.draw(phase === 'paused' || phase === 'result' ? 1 : acc / DT, phase === 'paused' ? 0 : dt); if ((slow += dt) > 0.1) { slow = 0; hud(); padStates(); }
}
function tick() {
  const w = battle;
  for (const t of w.tanks) { if (t.bot || t.auto) think(w, t); else { const i = inputs.get(t.id); t.want = i ? i.dir : -1; t.held = i ? i.held : 0; } }
  w.step(); for (const e of w.events) happen(e); w.events.length = 0;
  if (w.practice) { if ((demoAge += DT) > 75) practice(); } else if (w.phase === 'done') finish(); // 大厅的场地隔一阵换新，砖墙不会被打光
  if (wait > 0 && (wait -= DT) <= 0) big('');
}
const toPad = (id, m) => { if (id?.[0] === 'p') send({ t: 'pad', id, m }); };
function happen(e) {
  view.event(e); if (!battle.practice || !['boom', 'shot', 'spawn'].includes(e.t) || roster.length) audio.play(e.t === 'block' ? 'clink' : e.t); const nm = (t) => h('b', { c: COLORS[t.color] }, t.name);
  if (e.t === 'dash') toPad(e.id, { t: 'cool', ms: 3500 });
  if (e.t === 'pick') { toPad(e.id, { t: 'buzz', p: [15, 40, 15] }); const t = battle.tanks.find((q) => q.id === e.id); if (t && !battle.practice) feed(nm(t), ' ', L(ITEMS[e.kind])); }
  if (e.t === 'hit' || e.t === 'boom') toPad(e.id, { t: 'hit', dead: e.t === 'boom' });
  if (battle.practice) return;
  if (e.t === 'boom' && e.kind === 'player') { const k = battle.tanks.find((q) => q.id === e.by); feed(k?.name ? nm(k) : L('敌军'), ' ➜ ', nm(e)); }
  if (e.t === 'out') feed(L('{name} 出局', { name: e.name }));
  if (e.t === 'count') { if (set.mode !== 'coop' || stage + e.n < 0) big(String(e.n)); }
  if (e.t === 'go') { big(L('开战！')); wait = 0.8; }
  if (e.t === 'basehit') { const c = battle.mode === 'team' ? COLORS[e.team] : COLORS[2]; feed(h('b', { c }, battle.mode === 'team' ? L(TEAMS[e.team].name) + ' ' : '', L('基地遭到攻击！'))); }
  if (e.t === 'end') {
    const w = battle; if (w.mode === 'coop') { if (e.team === 0) big(stage + 1 < STAGES ? L('过关！') : L('全部通关！'), stage + 1 < STAGES ? L('准备下一关') : ''); else big(w.bases[0].hp > 0 ? L('全员阵亡') : L('基地失守')); audio.play(e.team === 0 ? 'win' : 'lose'); } else big(verdict(w));
  }
}
const verdict = (w) => (w.winner === -1 ? L('平局') : L('{name} 获胜', { name: w.mode === 'team' ? L(TEAMS[w.winner].name) : w.ranking[0].name }));

// ---- 手机上的状态：有变化才发 ----
const sentState = new Map();
function padStates() {
  for (const p of roster) {
    if (p.kind !== 'pad') continue; const t = phase === 'lobby' ? null : battle.players.find((q) => q.id === p.id); let m = { t: 'state', phase, taken: roster.filter((q) => q !== p).map((q) => q.color) };
    if (phase !== 'lobby') m = { ...m, mode: battle.mode, wait: !t, ...(t && { color: t.color, kills: t.kills, deaths: t.deaths, lives: battle.mode === 'coop' ? t.lives : 0, star: t.star, out: t.out, rank: t.rank, won: battle.winner === -1 ? null : battle.winner === t.team }) };
    const s = JSON.stringify(m); if (sentState.get(p.id) !== s) { sentState.set(p.id, s); send({ t: 'pad', id: p.id, m }); }
  }
}

// ---- 界面 ----
function big(text, sub = '') { const b = $('big'); b.classList.remove('pop'); b.replaceChildren(...(text ? [h('div', {}, text, sub && h('small', {}, sub))] : [])); void b.offsetWidth; if (text) b.classList.add('pop'); wait = 0; }
function toast(text) { feed(text); }
function feed(...kids) { const p = h('p', {}, kids); $('feed').append(p); while ($('feed').children.length > 3) $('feed').firstChild.remove(); setTimeout(() => p.remove(), 4200); }
function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }
const pips = (n, max, c) => h('span', { class: 'pips', c, role: 'img', 'aria-label': `${n}/${max}` }, Array.from({ length: max }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
let hudKey = '';
function hud() {
  if (phase === 'lobby') return; const w = battle, s = Math.max(0, Math.ceil(w.time)), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, foes = w.foesLeft + w.tanks.filter((t) => t.kind !== 'player').length;
  const key = JSON.stringify([w.mode, stage, w.mode === 'coop' ? foes : clock, w.bases.map((b) => b.hp), w.players.map((t) => [t.id, t.name, t.kills, t.lives, t.out]), root.lang]); if (key === hudKey) return; hudKey = key;
  const chip = (t) => h('div', { class: 'chip' + (t.out ? ' out' : ''), c: COLORS[t.color] }, h('span', {}, t.name), h('b', { class: 'num' }, String(t.kills)), w.mode === 'coop' && h('small', {}, '♥' + Math.max(0, t.lives)));
  const list = [...w.players].sort((a, b) => a.slot - b.slot), left = w.mode === 'team' ? list.filter((t) => t.team === 0) : list.slice(0, Math.ceil(list.length / 2)), right = list.filter((t) => !left.includes(t));
  const mid = w.mode === 'coop' ? [h('span', { class: 'num' }, L('第 {n} 关', { n: stage + 1 })), h('span', {}, h('small', {}, L('剩余敌人') + ' '), h('b', { class: 'num' }, String(foes))), h('span', {}, h('small', {}, L('基地') + ' '), pips(w.bases[0].hp, w.bases[0].max, COLORS[2]))]
    : [w.mode === 'team' && pips(w.bases[0].hp, w.bases[0].max, COLORS[0]), h('span', { class: 'num' + (s <= 15 ? ' low' : '') }, clock), w.mode === 'team' && pips(w.bases[1].hp, w.bases[1].max, COLORS[1])];
  $('hud').replaceChildren(h('div', { class: 'side' }, left.map(chip)), h('div', { id: 'mid' }, mid), h('div', { class: 'side' }, right.map(chip)));
}
const swatches = {}; const thumb = (id) => { swatches[id] ||= swatch(id); return swatches[id]; };
const looks = () => h('div', { id: 'looks' }, STYLES.map((s) => { const b = h('button', { type: 'button', 'aria-pressed': String(s.id === set.style), onclick: () => change('style', s.id) }, h('b', {}, L(s.name)), h('span', {}, L(s.desc))), c = h('canvas', { width: thumb(s.id).width, height: thumb(s.id).height }); c.getContext('2d').drawImage(thumb(s.id), 0, 0); b.prepend(c); return b; }));
const pickOne = (k, label, names) => h('label', {}, L(label), h('select', { onchange: (e) => { change(k, e.target.value); }, 'data-k': k }, CHOICES[k].map((v, i) => h('option', { value: v, selected: set[k] === v }, names[i]))));
function redraw() {
  const inLobby = phase === 'lobby'; document.body.className = inLobby ? 'lobby' : phase === 'match' ? 'play' : 'play still'; $('hud').hidden = inLobby; $('menu').hidden = phase !== 'match'; hudKey = ''; audio.music(phase === 'match' ? 1 : phase === 'lobby' && roster.length ? 0.5 : 0);
  $('look').textContent = phase === 'match' ? L('画风') : L('画风：{s}', { s: L(find(STYLES, set.style).name) }); $('mute').textContent = audio.isMuted() ? L('声音：关') : L('声音：开');
  if (inLobby) { const focus = document.activeElement?.dataset?.k, top = $('side').scrollTop; drawSide(); drawCrew(); $('side').scrollTop = top; if (focus) $('side').querySelector(`[data-k=${focus}]`)?.focus(); }
  drawOver();
}
function drawSide() {
  $('side').replaceChildren(
    h('header', {}, h('div', { class: 'qr', html: info ? qrSvg(info.join, L('扫码加入')) : '' }), h('h1', {}, L('坦克大战')), h('p', { class: 'url' }, info?.join.replace(/\/$/, '') || ''), h('p', {}, L('手机连同一 Wi-Fi，扫码当手柄'))),
    h('div', {}, h('h2', {}, L('画风')), looks()),
    h('div', {}, h('h2', {}, L('模式')), h('div', { id: 'modes' }, MODES.map((m) => h('button', { type: 'button', 'aria-pressed': String(m.id === set.mode), onclick: () => change('mode', m.id) }, h('b', {}, L(m.name)), h('span', {}, L(m.desc)))))),
    h('div', { id: 'opts' }, pickOne('map', '地图', [L('随机'), ...MAPS.map((m) => L(m.name))]), set.mode !== 'coop' && pickOne('time', '时间', CHOICES.time.map((v) => L('{n} 分钟', { n: v / 60 }))), pickOne('fill', '电脑补位', CHOICES.fill.map((v) => (v === '0' ? L('不要') : L('补到 {n} 人', { n: v })))), pickOne('level', '电脑水平', [L('轻松'), L('普通'), L('高手')]), pickOne('items', '道具', [L('开'), L('关')])));
}
function drawCrew() {
  const team = set.mode === 'team', ok = canStart(), some = roster.some((p) => p.online), hint = [L('WASD 移动，空格开炮，左 Shift 冲刺'), L('方向键移动，回车开炮，右 Shift 冲刺')];
  const seat = (p) => h('div', { class: 'seat' + (p.online ? '' : ' off'), c: COLORS[p.color] }, h('b', {}, p.name), !p.online ? h('small', {}, L('已断线')) : p.captain && h('small', {}, L('房主')), team && h('button', { type: 'button', 'aria-label': L('{name}，点击换队', { name: p.name }), onclick: () => send({ t: 'team', id: p.id }) }, L(TEAMS[p.team].name)), h('button', { type: 'button', 'aria-label': L('移除 {name}', { name: p.name }), onclick: () => send({ t: 'kick', id: p.id }) }, '×'));
  $('crew').replaceChildren(
    h('div', { id: 'list' }, roster.length ? roster.map(seat) : h('p', {}, L('还没有人加入'), ' ', h('small', {}, L('加入后就能在左边的场地试开')))),
    h('button', { id: 'start', class: 'go', type: 'button', disabled: !ok, onclick: begin }, ok ? L('开始对战') : some ? L('至少要两方，请打开电脑补位') : L('等待玩家加入')),
    h('div', { id: 'keys' }, [1, 2].map((n) => (find(roster, 'key' + n) ? h('span', {}, h('b', {}, find(roster, 'key' + n).name), ' ', hint[n - 1]) : h('button', { type: 'button', title: hint[n - 1], 'aria-label': L('添加键盘玩家') + ' ' + n, onclick: () => send({ t: 'key', n, name: n === 1 ? L('键盘 1') : L('键盘 2') }) }, '+ ' + (n === 1 ? L('键盘 1') : L('键盘 2')))))));
}
function drawOver() {
  const o = $('over'); o.hidden = !(phase === 'paused' || phase === 'result'); if (o.hidden) { o.replaceChildren(); return; }
  if (phase === 'paused') o.replaceChildren(h('section', { role: 'dialog', 'aria-label': L('已暂停') }, h('h2', {}, L('已暂停')), h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', onclick: () => pause(false) }, L('继续')), h('button', { type: 'button', onclick: again }, L('重新开始')), h('button', { type: 'button', onclick: lobby }, L('回到大厅'))), h('div', {}, h('p', {}, L('画风')), looks()), h('div', {}, h('p', {}, L('玩家')), h('div', { class: 'row' }, roster.map((p) => h('button', { type: 'button', onclick: () => send({ t: 'kick', id: p.id }) }, L('移除 {name}', { name: p.name })))))));
  else {
    const w = resultOf, coop = w.mode === 'coop', title = coop ? (w.winner === 0 ? L('全部通关！') : w.bases[0].hp > 0 ? L('全员阵亡') : L('基地失守')) : verdict(w), c = w.winner < 0 || coop ? undefined : w.mode === 'team' ? TEAMS[w.winner].hex : COLORS[w.ranking[0].color];
    o.replaceChildren(h('section', { role: 'dialog', 'aria-label': title, c }, h('h2', {}, title), coop && h('p', {}, L('坚持到第 {n} 关', { n: stage + 1 })), h('table', {}, h('tr', {}, [coop && '得分', '击毁', '被毁'].reduce((a, k) => (k ? [...a, h('th', {}, L(k))] : a), [h('th', {}, L('名次')), h('th', {}, L('玩家'))])), w.ranking.map((t) => h('tr', { c: COLORS[t.color] }, h('td', {}, root.lang === 'en' ? nth(t.rank) : String(t.rank)), h('td', {}, h('i'), t.name), coop && h('td', {}, String(t.score)), h('td', {}, String(t.kills)), h('td', {}, String(t.deaths))))), h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', onclick: again }, L('再来一局')), h('button', { type: 'button', onclick: lobby }, L('回到大厅')))));
  }
  o.querySelector('.go')?.focus();
}
const nextStyle = () => change('style', STYLES[(STYLES.findIndex((s) => s.id === set.style) + 1) % STYLES.length].id);
$('look').onclick = nextStyle; $('menu').onclick = () => pause(true); $('mute').onclick = () => { audio.setMuted(!audio.isMuted()); redraw(); };
$('full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.().catch(() => {}); };
document.addEventListener('click', (e) => { if (e.target.closest?.('button') && !$('over').contains(document.activeElement)) document.activeElement?.blur(); }); // 空格和回车留给键盘玩家
onLang(redraw);

new ResizeObserver(([e]) => view.resize(e.contentRect.width, e.contentRect.height)).observe($('stage'));
practice(); applyStyle(); dress(); redraw(); connect(); requestAnimationFrame(frame);
fetch('/api/info').then((r) => r.json()).then((i) => { info = i; redraw(); });
