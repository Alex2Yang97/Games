// 电脑端：大厅、比赛流程、回放与界面。规则在 sim/，画面在 view.js
import { COLORS, TEAMS, MODES, FIELDS, SHOOT, PASS, SPRINT, cupPlan } from '../shared.js';
import { Match, DT } from '../sim/match.js';
import { L, onLang, dress } from '../i18n.js';
import { View } from './view.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id), root = document.documentElement;
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === false || v === null) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'html') e.innerHTML = v; else if (k === 'c' || k === 't') e.style.setProperty('--' + k, v); else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return e;
}
const BOTS = ['阿飞', '老铁', '大脚', '小旋风', '门板', '泥鳅', '跑不死', '铁腿', '替补王', '脚后跟', '香蕉球', '中场大叔', '慢热型', '左边锋', '闪电', '不传球'];
const RIVALS = [{ name: '隔壁班', level: 0.1, field: 'grass' }, { name: '沙滩帮', level: 0.1, field: 'sand' }, { name: '天台队', level: 0.65, field: 'roof' }, { name: '雨夜传说', level: 1, field: 'rain' }]; // 杯赛四个对手，越来越强
const find = (list, id) => list.find((x) => x.id === id), pickOf = (l) => l[Math.floor(Math.random() * l.length)];

// ---- 设置 ----
const set = { mode: 'team', field: 'random', time: '180', size: '3', seats: '4', level: '1', replay: '1' };
const CHOICES = { mode: MODES.map((m) => m.id), field: ['random', ...FIELDS.map((f) => f.id)], time: ['120', '180', '300'], size: ['2', '3', '4', '5'], seats: ['3', '4', '5', '6', '7', '8'], level: ['0', '1', '2'], replay: ['1', '0'] };
try { const s = JSON.parse(localStorage.getItem('kickabout')) || {}; for (const k in set) if (CHOICES[k].includes(s[k])) set[k] = s[k]; } catch { /* 用默认设置 */ }
function change(k, v) {
  if (phase !== 'lobby' || !CHOICES[k]?.includes(v) || set[k] === v) return; set[k] = v; try { localStorage.setItem('kickabout', JSON.stringify(set)); } catch { /* 无痕模式 */ }
  if (['mode', 'field', 'size', 'seats'].includes(k)) practice(); tell(); redraw();
}

// ---- 比赛流程 ----
const view = new View($('field')), inputs = new Map(), sentState = new Map(), sentCtx = new Map();
let phase = 'lobby', roster = [], w = null, stage = 0, info = null, wait = 0, prev = null, cur = null, tape = [], goalAt = 0, film = null, skips = new Set(), ending = 0, cuts = 0;
const live = () => phase === 'match' || phase === 'paused', nameOf = (m) => h('b', { c: COLORS[m.color] }, m.name);

function crew(list, level) { // 真人加电脑补位；两队人数相等，只有杯赛里真人很多时对手少几个
  const names = [...BOTS].sort(() => Math.random() - 0.5), people = list.map((p) => ({ id: p.id, name: p.name, color: p.color, team: set.mode === 'cup' ? 0 : p.team, bot: false, level: 1 }));
  const add = (team, lv) => { const used = new Set(people.map((p) => p.color)), i = people.length; people.push({ id: 'bot' + i, name: L(names[i]), color: [0, 1, 2, 3, 4, 5, 6, 7].find((c) => !used.has(c)) ?? i % 8, team, bot: true, level: lv }); };
  if (set.mode === 'ffa') { while (people.length < +set.seats) add(0, level); return people; }
  const count = (t) => people.filter((p) => p.team === t).length, n = count(0), per = Math.max(+set.size, n, count(1)), plan = set.mode === 'cup' && cupPlan(n, +set.size, level, lost), want = plan ? [plan.us, plan.them] : [per, per]; for (const t of [0, 1]) while (count(t) < want[t]) add(t, plan ? (t ? plan.level : 2 /* 杯赛里电脑队友用高手档，帮真人撑住场面 */) : level); return people;
}
function load(o) { w = new Match({ seed: Date.now() % 1e9, mode: set.mode, ...o }); prev = w.snap(); cur = w.snap(); tape = []; film = null; skips.clear(); view.setMatch(w); for (const m of w.men) { const r = find(roster, m.id); if (r) m.auto = !r.online; } }
let lost = 0; // 杯赛里这一场已经输了几次
let demo = 'grass'; // 大厅：真人可以试踢，没人时电脑自己踢
function practice() { demo = set.field === 'random' ? demo : set.field; load({ practice: true, field: demo, players: crew(roster, 0) }); }
const canStart = () => roster.some((p) => p.online);
function begin(next = 0, again = false) { if (!canStart()) return; stage = set.mode === 'cup' ? next : 0; lost = again ? lost + 1 : 0; kick(); }
function kick() {
  phase = 'match'; ending = 0; const cup = set.mode === 'cup', rival = RIVALS[stage], field = set.field === 'random' ? (cup ? rival.field : pickOf(FIELDS).id) : set.field;
  load({ field, time: +set.time, replay: set.replay === '1' && set.mode !== 'ffa', players: crew(roster.filter((p) => p.online), cup ? rival.level : +set.level) }); w.wait += 1.5; /* 倒数前留点时间，让大家看清对手和场地 */ $('feed').replaceChildren(); tell(); redraw(); if (cup) big(L(rival.name), L(lost ? '第 {n} 场，对手放慢了一点' : '第 {n} 场，共 4 场', { n: stage + 1 }), 1.5); else big(L(find(FIELDS, field).name), L(find(MODES, set.mode).name), 1.5);
}
function lobby() { phase = 'lobby'; lost = 0; big(''); endFilm(); $('feed').replaceChildren(); practice(); tell(); redraw(); }
function finish() { phase = 'result'; big(''); tell(); redraw(); const won = w.ranking.some((p) => !p.bot && p.team === w.winner); audio.play(won ? 'win' : 'lose'); }
function pause(v) { if (v && phase === 'match') phase = 'paused'; else if (!v && phase === 'paused') phase = 'match'; else return; for (const i of inputs.values()) i.held = i.press = i.release = 0; sentCtx.clear(); tell(); redraw(); }
const cupWon = () => set.mode === 'cup' && w.winner === 0, again = () => { if (!canStart()) lobby(); else if (set.mode === 'cup') begin(cupWon() ? (stage + 1) % 4 : stage, !cupWon()); else begin(); };

// ---- 回放：比赛时一直录着最近几秒的快照 ----
function startFilm() { const from = Math.max(0, goalAt - 130), to = Math.min(tape.length - 1, goalAt + 50); if (to - from < 30) { w.resume(); return; } const g = w.lastGoal.goal; film = { from, to, at: from, goal: g, cut: cuts++, flip: Math.random() < 0.5 ? 1 : -1 }; skips.clear(); $('replay').hidden = false; $('replay').lastElementChild.textContent = L('按射门跳过'); document.body.classList.add('film'); big(''); sentState.clear(); }
function endFilm() { if (!film) return; film = null; $('replay').hidden = true; document.body.classList.remove('film'); sentState.clear(); }
function skip(id) { if (!film) return; skips.add(id); if (skips.size * 2 >= roster.filter((p) => p.online).length) { endFilm(); w.resume(); } } // 一半人同意就跳过

// ---- 与服务器通信 ----
let ws = null, retry = true; const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
const tell = () => { send({ t: 'room', phase: phase === 'lobby' ? 'lobby' : 'match', mode: set.mode }); sentState.clear(); };
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws?role=host`); ws.onopen = () => { notice(''); tell(); }; ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => { if (retry) { notice(L('与本地服务器断开，正在重连…')); setTimeout(connect, 700); } };
}
function receive(m) {
  if (Array.isArray(m)) return input(m[0], m[1] / 100, m[2] / 100, m[3], m[4] / 100, m[5] / 100);
  if (m.t === 'roster') {
    const old = roster; roster = m.list; if (roster.some((p) => !find(old, p.id))) audio.play('join');
    if (phase === 'lobby') { const same = old.length === roster.length && roster.every((p) => { const q = find(old, p.id); return q && q.team === p.team && q.color === p.color && q.name === p.name; }); if (!same) practice(); }
    else if (live()) { let fresh = false; for (const p of roster) if (p.online && !find(w.men, p.id)) { const s = w.takeover(p); if (s) { fresh = true; feed(nameOf(s), ' ' + L('加入了比赛')); } } if (fresh) view.dress(); }
    for (const p of w.men) { const r = find(roster, p.id); if (r) p.auto = !r.online; } sentState.clear(); sentCtx.clear(); redraw();
  } else if (m.t === 'left') { inputs.delete(m.id); if (live()) { const p = find(w.men, m.id); if (p) { feed(L('{name} 退出了', { name: p.name })); w.leave(m.id, L(pickOf(BOTS))); view.dress(); } if (!w.men.some((q) => !q.bot)) lobby(); } }
  else if (m.t === 'go') { audio.unlock(); if (phase === 'lobby') begin(); else if (phase === 'result') again(); }
  else if (m.t === 'end') { if (phase !== 'lobby') lobby(); }
  else if (m.t === 'set') change(m.k, m.v);
  else if (m.t === 'skip') skip(m.id);
  else if (m.t === 'replaced') { retry = false; notice(L('游戏已在另一个窗口打开，这个窗口可以关闭。')); }
}

// ---- 输入 ----
function input(id, x, y, held, cx = 0, cy = 0) {
  const i = inputs.get(id) || { x: 0, y: 0, held: 0, press: 0, release: 0, cx: 0, cy: 0 }, down = held & ~i.held, up = i.held & ~held; i.press |= down; i.release |= up; Object.assign(i, { x, y, held, cx, cy, at: performance.now() }); inputs.set(id, i); if (film && down & SHOOT && id.startsWith('key')) skip(id);
}
const KEYS = [{ id: 'key1', dirs: ['KeyW', 'KeyD', 'KeyS', 'KeyA'], shoot: ['KeyJ', 'Space'], pass: ['KeyK'], dash: ['ShiftLeft'] }, { id: 'key2', dirs: ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'], shoot: ['Enter', 'NumpadEnter'], pass: ['Slash', 'Numpad0'], dash: ['ShiftRight'] }], downs = new Set();
function keySend(k) { const [u, r, d, l] = k.dirs.map((c) => +downs.has(c)), x = r - l, y = d - u, n = Math.hypot(x, y) || 1, on = (a, b) => (a.some((c) => downs.has(c)) ? b : 0); input(k.id, x / n, y / n, on(k.shoot, SHOOT) | on(k.pass, PASS) | on(k.dash, SPRINT)); }
function keys(e, press) {
  const k = KEYS.find((q) => [...q.dirs, ...q.shoot, ...q.pass, ...q.dash].includes(e.code)); if (!k || !find(roster, k.id)) return;
  if (!press) { downs.delete(e.code); keySend(k); return; } if (e.metaKey || e.ctrlKey || e.altKey || !(phase === 'lobby' || phase === 'match') || e.target.tagName === 'SELECT') return; e.preventDefault(); if (e.repeat) return; downs.add(e.code); keySend(k);
}
addEventListener('keydown', (e) => { audio.unlock(); if (e.code === 'Escape' && !e.repeat && live()) pause(phase === 'match'); else keys(e, true); }); addEventListener('keyup', (e) => keys(e, false));
addEventListener('blur', () => { downs.clear(); for (const k of KEYS) if (inputs.has(k.id)) keySend(k); }); addEventListener('pointerdown', () => audio.unlock());

// ---- 主循环：规则固定每秒 120 步，画面按显示器刷新率插值 ----
let last = performance.now(), acc = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame); const ms = now - last, dt = Math.min(0.1, ms / 1000); last = now; view.pace(ms, now); const still = phase === 'paused' || phase === 'result';
  if (film && !still) {
    const near = film.at > goalAt - 45; film.at += dt * 60 * (near ? 0.36 : 0.85); if (film.at >= film.to - 1) { endFilm(); w.resume(); } else { const i = Math.floor(film.at); view.draw(tape[i], tape[i + 1], film.at - i, dt * (near ? 0.36 : 0.85), film); }
  }
  if (!film) { if (!still) { acc += dt; while (acc >= DT && !film) { acc -= DT; tick(); if (phase === 'result') { acc = 0; break; } } if (wait > 0 && (wait -= dt) <= 0) big(''); } if (!film) view.draw(prev, cur, still ? 1 : acc / DT, phase === 'paused' ? 0 : dt); else view.draw(tape[film.at], tape[film.at + 1], 0, dt, film); /* 回放就在这一帧开始：也要画，不然画面停一帧 */ }
  $('big').classList.toggle('low', !film && !!view.closeup); // 特写时标题让到画面下方
  contexts(); if ((slow += dt) > 0.1) { slow = 0; hud(); padStates(); if (w.phase === 'play') { const g = w.ahead({ team: -1 }), d = Math.hypot(g.x - w.ball.x, g.y - w.ball.y); if (d < 9) audio.excite(0.75 - d * 0.06); } }
}
function tick() {
  const now = performance.now(); // 手机每 250 毫秒报一次平安；超过 1 秒没消息就当松手，免得一直往前冲
  for (const m of w.men) if (!m.bot && !m.auto) { const i = inputs.get(m.id); if (i && i.held + Math.abs(i.x) + Math.abs(i.y) && m.id[0] === 'p' && now - i.at > 1000) i.x = i.y = i.held = 0; w.control(m, i || { x: 0, y: 0, held: 0, press: 0, release: 0, cx: 0, cy: 0 }); if (i) i.press = i.release = 0; }
  w.step(); [prev, cur] = [cur, prev]; w.snap(cur); if (w.tick % 2 === 0 && !w.practice && w.phase !== 'count') { tape.push(cur.slice()); if (tape.length > 420) { tape.shift(); goalAt--; } }
  for (const e of w.events.splice(0)) happen(e); if (ending > 0 && (ending -= DT) <= 0) finish();
}
const toPad = (id, m) => { if (id?.[0] === 'p') send({ t: 'pad', id, m }); }, buzz = (id, p) => toPad(id, { t: 'buzz', p });
function happen(e) {
  view.event(e); if (!w.practice || roster.length) audio.play(e.t, e); const who = find(w.men, e.id);
  if (e.t === 'steal') buzz(e.from, [30, 30, 30]); if (e.t === 'pass') buzz(e.to, 25); if (e.t === 'call' && e.to) buzz(e.to, [15, 40, 15]); if (e.t === 'foul') { toPad(e.on, { t: 'hit' }); toPad(e.id, { t: 'hit' }); } if (e.t === 'kick' && e.kind === 'shot') buzz(e.id, 30);
  if (w.practice) return;
  if (e.t === 'count') big(String(e.n)); if (e.t === 'whistle') { tape = []; if (e.first) big(L('开球！'), '', 0.7); } if (e.t === 'late') big(L('最后 30 秒'), '', 1.4); if (e.t === 'golden') big(L('金球决胜'), L('门将离场，进球就赢'), 2.4);
  if (e.t === 'foul') feed(nameOf(who), ' ' + L('铲人犯规，6 秒内不能再铲')); if (e.t === 'save' && e.v > 17) feed(L('门将扑出了 {v} km/h 的射门', { v: Math.round(e.v * 3.6) })); if (e.t === 'replay') startFilm();
  if (e.t === 'goal') { goalAt = tape.length - 1; const g = w.lastGoal, sub = [who?.name, g.help && L('助攻 {name}', { name: g.help.name }), !e.own && Math.round(g.v) + ' km/h'].filter(Boolean).join('  '); big(e.own ? L('乌龙球') : L('进球！'), sub, 2.6); for (const m of w.men) if (!m.bot) buzz(m.id, m.team === e.side ? [60, 50, 60, 50, 160] : 90); }
  if (e.t === 'end') { ending = 2.4; big(verdict(), w.mode === 'ffa' ? '' : w.score.join(' : ')); }
}
const teamName = (i) => (w.mode === 'cup' && i === 1 ? L(RIVALS[stage].name) : L(TEAMS[i].name));
const verdict = () => (w.winner < 0 ? L('平局') : L('{name}获胜', { name: w.mode === 'ffa' ? find(w.ranking, w.men.find((m) => m.team === w.winner && !m.gk).id).name : teamName(w.winner) }));

function contexts() { // 手机按键的含义随球权变化，一变就立刻通知
  for (const r of roster) { if (r.kind !== 'pad') continue; const m = find(w.men, r.id); if (!m) continue; const party = w.phase === 'goal' && w.scorer === m.team, c = film ? 5 : party ? 4 : w.context(m), s = Math.round(m.stam * 12) * (m.tired ? -1 : 1), card = +(m.card > 0), k = c * 1000 + s * 10 + card; if (sentCtx.get(r.id) !== k) { sentCtx.set(r.id, k); send({ t: 'pad', id: r.id, m: { t: 'c', c, s, card } }); } }
}
function padStates() { // 手机上的状态：有变化才发
  for (const r of roster) {
    if (r.kind !== 'pad') continue; const p = phase === 'result' ? find(w.ranking, r.id) : find(w.men, r.id), taken = roster.filter((q) => q !== r).map((q) => q.color), s = w.score;
    const m = { t: 'state', phase, taken, wait: !p, ...(p && { num: p.num, side: p.team, mode: w.mode, score: w.mode === 'ffa' ? [s[p.team]] : s }), ...(p && phase === 'result' && { won: w.winner < 0 ? null : p.team === w.winner, rank: p.rank, goals: p.goals, assists: p.assists, steals: p.steals, next: cupWon() && stage < 3 }) };
    const k = JSON.stringify(m); if (sentState.get(r.id) !== k) { sentState.set(r.id, k); send({ t: 'pad', id: r.id, m }); }
  }
}

// ---- 界面 ----
function big(text, sub = '', secs = 0) { const b = $('big'); b.classList.remove('pop'); b.replaceChildren(...(text ? [h('div', {}, text, sub && h('small', {}, sub))] : [])); void b.offsetWidth; if (text) b.classList.add('pop'); wait = secs; }
function feed(...kids) { const p = h('p', {}, kids); $('feed').append(p); while ($('feed').children.length > 4) $('feed').firstChild.remove(); setTimeout(() => p.remove(), 4500); }
function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }
let hudKey = '';
function hud() {
  if (phase === 'lobby') return; const s = Math.max(0, Math.ceil(w.time)), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, men = w.men.filter((m) => !m.gk), key = JSON.stringify([clock, w.golden, w.score, men.map((m) => m.name), stage, root.lang]); if (key === hudKey) return; hudKey = key;
  const time = h('span', { class: 'num clock' + (w.golden ? ' gold' : s <= 15 ? ' low' : '') }, clock), top = Math.max(...w.score);
  $('hud').replaceChildren(...(w.mode === 'ffa' ? [h('div', { id: 'board' }, time), ...men.map((m) => h('div', { class: 'chip' + (w.score[m.team] === top ? ' lead' : ''), c: COLORS[m.color] }, m.name, h('span', { class: 'num' }, String(w.score[m.team]))))]
    : [h('div', { id: 'board' }, h('span', { class: 'name', c: TEAMS[0].hex }, teamName(0)), h('span', { class: 'num side', c: TEAMS[0].hex }, String(w.score[0])), time, h('span', { class: 'num side', c: TEAMS[1].hex }, String(w.score[1])), h('span', { class: 'name', c: TEAMS[1].hex }, teamName(1)))]));
}
function redraw() {
  const inLobby = phase === 'lobby'; document.body.className = (inLobby ? 'lobby' : phase === 'match' ? 'play' : 'play still') + (film ? ' film' : ''); $('hud').hidden = inLobby; $('menu').hidden = phase !== 'match'; hudKey = ''; hud(); audio.scene(phase === 'match' || phase === 'result');
  $('mute').textContent = audio.isMuted() ? L('声音：关') : L('声音：开');
  if (inLobby) { const focus = document.activeElement?.dataset?.k, top = $('side').scrollTop; drawSide(); drawCrew(); $('side').scrollTop = top; if (focus) $('side').querySelector(`[data-k=${focus}]`)?.focus(); } drawOver();
}
const pickOne = (k, label, names) => h('label', {}, L(label), h('select', { onchange: (e) => change(k, e.target.value), 'data-k': k }, CHOICES[k].map((v, i) => h('option', { value: v, selected: set[k] === v }, names[i]))));
const HOW = [['射门', '按住蓄力，松手起脚；手指往哪边滑，球就往哪边拐，往回拉是挑射'], ['传球', '点一下传给摇杆方向的队友，按久一点是过顶球'], ['要球', '队友拿球时按传球键'], ['抢断', '对手拿球时按传球键，出脚快、风险小'], ['铲球', '对手拿球时按射门键；先碰到人算犯规'], ['加速', '冲得越快，球趟得越远，也越容易被断']];
function drawSide() {
  $('side').replaceChildren(
    h('header', {}, h('div', { class: 'qr', html: info ? qrSvg(info.join, L('扫码加入')) : '' }), h('h1', {}, L('踢野球')), h('p', { class: 'url' }, info?.join.replace(/\/$/, '') || ''), h('p', {}, L('手机连同一 Wi-Fi，扫码当手柄'))),
    h('div', { id: 'modes' }, MODES.map((m) => h('button', { type: 'button', 'aria-pressed': String(m.id === set.mode), onclick: () => change('mode', m.id) }, h('b', {}, L(m.name)), h('span', {}, L(m.desc))))),
    h('div', { id: 'opts' }, pickOne('field', '场地', [set.mode === 'cup' ? L('每场不同') : L('随机'), ...FIELDS.map((f) => L(f.name))]), set.mode === 'ffa' ? pickOne('seats', '人数', CHOICES.seats.map((n) => L('至少 {n} 人', { n }))) : pickOne('size', '人数', CHOICES.size.map((n) => L('每队 {n} 人', { n }))), pickOne('time', '时间', CHOICES.time.map((v) => L('{n} 分钟', { n: v / 60 }))), set.mode !== 'cup' && pickOne('level', '电脑水平', [L('轻松'), L('普通'), L('高手')]), set.mode !== 'ffa' && pickOne('replay', '进球回放', [L('开'), L('关')])),
    h('div', {}, h('h2', {}, L('怎么踢')), h('div', { id: 'how' }, HOW.flatMap(([a, b]) => [h('b', {}, L(a)), h('span', {}, L(b))]))));
}
function drawCrew() {
  const team = set.mode === 'team', ok = canStart(), hint = [L('WASD 移动，J 射门或铲球，K 传球或抢断，左 Shift 加速'), L('方向键移动，回车射门或铲球，/ 传球或抢断，右 Shift 加速')];
  const seat = (p) => h('div', { class: 'seat' + (p.online ? '' : ' off'), c: COLORS[p.color] }, h('b', {}, p.name), !p.online ? h('small', {}, L('已断线')) : p.captain && h('small', {}, L('房主')), team && h('button', { class: 'team', t: TEAMS[p.team].hex, type: 'button', 'aria-label': L('{name}，点击换队', { name: p.name }), onclick: () => send({ t: 'team', id: p.id }) }, L(TEAMS[p.team].name)), h('button', { type: 'button', 'aria-label': L('移除 {name}', { name: p.name }), onclick: () => send({ t: 'kick', id: p.id }) }, '×'));
  $('crew').replaceChildren(
    h('div', { id: 'list' }, roster.length ? roster.map(seat) : h('p', {}, L('还没有人加入'), ' ', h('small', {}, L('加入后就能在上面的球场热身，人不够由电脑补位')))),
    h('button', { id: 'start', class: 'go', type: 'button', disabled: !ok, onclick: () => begin() }, ok ? L('开始') : L('等待玩家加入')),
    h('div', { id: 'keys' }, [1, 2].map((n) => { const p = find(roster, 'key' + n), name = n === 1 ? L('键盘 1') : L('键盘 2'); return p ? h('span', {}, h('b', {}, p.name), ' ', hint[n - 1]) : h('button', { type: 'button', title: hint[n - 1], 'aria-label': L('添加键盘玩家') + ' ' + n, onclick: () => send({ t: 'key', n, name }) }, '+ ' + name); })));
}
function drawOver() {
  const o = $('over'); o.hidden = live() ? phase !== 'paused' : phase !== 'result'; if (o.hidden) { o.replaceChildren(); return; }
  if (phase === 'paused') o.replaceChildren(h('section', { role: 'dialog', 'aria-label': L('已暂停') }, h('h2', {}, L('已暂停')), h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', onclick: () => pause(false) }, L('继续')), h('button', { type: 'button', onclick: () => { endFilm(); begin(stage); } }, L('重新开始')), h('button', { type: 'button', onclick: lobby }, L('回到大厅'))), h('div', { class: 'row' }, roster.map((p) => h('button', { type: 'button', onclick: () => send({ t: 'kick', id: p.id }) }, L('移除 {name}', { name: p.name }))))));
  else {
    const cup = w.mode === 'cup', ffa = w.mode === 'ffa', champ = cupWon() && stage === 3, title = champ ? L('夺冠！') : cup && !cupWon() ? L('输给了{name}', { name: teamName(1) }) : verdict(), c = w.winner < 0 ? undefined : ffa ? COLORS[w.men.find((m) => m.team === w.winner).color] : TEAMS[w.winner].hex, best = w.ranking[0];
    o.replaceChildren(h('section', { role: 'dialog', 'aria-label': title }, h('h2', { c: ffa ? undefined : c }, title), !ffa && h('p', { class: 'final num' }, w.score.join(' : ')), h('table', {}, h('tr', {}, [L('球员'), ffa && L('得分'), L('进球'), !ffa && L('助攻'), L('抢断'), L('射门'), L('最快射门'), L('跑动')].filter(Boolean).map((t) => h('th', {}, t))),
      w.ranking.map((p) => h('tr', {}, h('td', {}, h('i', { c: ffa ? COLORS[p.color] : TEAMS[p.team].hex }), p.name, p === best && !ffa && h('em', {}, L('最佳'))), ffa && h('td', {}, String(p.score)), h('td', {}, String(p.goals)), !ffa && h('td', {}, String(p.assists)), h('td', {}, String(p.steals)), h('td', {}, String(p.shots)), h('td', {}, p.top ? Math.round(p.top) + ' km/h' : '–'), h('td', {}, Math.round(p.dist) + ' m')))),
    h('div', { class: 'row' }, h('button', { class: 'go', type: 'button', onclick: again }, cup && !champ ? (cupWon() ? L('下一场') : L('再战这一场')) : L('再来一局')), h('button', { type: 'button', onclick: lobby }, L('回到大厅')))));
  }
  o.querySelector('.go')?.focus();
}
$('menu').onclick = () => pause(true); $('mute').onclick = () => { audio.setMuted(!audio.isMuted()); redraw(); }; $('full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.().catch(() => {}); };
document.addEventListener('click', (e) => { if (e.target.closest?.('button') && !$('over').contains(document.activeElement)) document.activeElement?.blur(); }); // 空格和回车留给键盘玩家
onLang(redraw); new ResizeObserver(([e]) => view.resize(e.contentRect.width, e.contentRect.height)).observe($('stage'));
await View.load(); practice(); dress(); redraw(); connect(); requestAnimationFrame(frame); fetch('/api/info').then((r) => r.json()).then((i) => { info = i; redraw(); });
if (new URLSearchParams(location.search).has('debug')) window.kick = { view, get w() { return w; }, get film() { return film; }, set, lobby, begin }; // 调试：?debug
