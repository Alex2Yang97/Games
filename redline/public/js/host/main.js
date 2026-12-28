// 大厅 → 多轮比赛 → 积分榜 → 总排名 的完整流程
import { createView, layout, CAMS } from './view.js';
import { buildTrack } from '../sim/track.js';
import { TRACKS, mirror } from '../sim/tracks.js';
import { Race, DT, REV, gap } from '../sim/race.js';
import { COLORS, CARS } from '../shared.js';
import * as snd from './audio.js';
import * as music from './music.js';

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'html') e.innerHTML = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat().filter((x) => x != null)); return e; };
const paint = (c) => `--c:${COLORS[c].hex};--ink:${COLORS[c].ink}`, clock = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`), KMH = 3.6;
const BOT_NAMES = ['夜枭', '老油门', '零度', '铁壁', '影子', '风眼', '直线王', '不刹车'];
const saved = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const cfg = Object.assign({ rounds: 3, laps: 2, fill: 6, level: 1, police: 1, traffic: true, double: true, off: [], look: 'fine', mode: 'race', line: 1, assist: true, harm: true, music: 2 }, saved('redline', {})); // off：不想跑的赛道
const keepCfg = () => localStorage.setItem('redline', JSON.stringify(cfg)), chosen = () => { const l = TRACKS.filter((d) => !cfg.off.includes(d.id)); return l.length ? l : TRACKS; };
const LEVEL = [[0.84, 0.89], [0.91, 0.96], [0.98, 1.03]], LOOKS = [['smooth', '流畅'], ['fine', '精致']], TUNES = [[0, '关'], [1, '轻'], [2, '标准'], [3, '响']];
let info = { join: location.origin, secure: true }, roster = [], phase = 'lobby', match = null, race = null, track = null, paused = false, ready = false;
const inputs = new Map(); // id -> {steer, gas, brake, nos, hand, at}
const view = createView($('gl')); view.quality(cfg.look === 'fine'); music.setVolume(cfg.music); const setTune = (v) => { cfg.music = v; keepCfg(); music.setVolume(v); }; const setLook = (v) => { cfg.look = v; keepCfg(); view.quality(v === 'fine'); };
// 视角按玩家记住；每条赛道的最快单圈连同行车轨迹一起存下来
const cams = saved('redline-cams', {}); view.camOf = (id) => cams[id] || 0; const turnCam = (id) => { cams[id] = ((cams[id] || 0) + 1) % CAMS.length; localStorage.setItem('redline-cams', JSON.stringify(Object.fromEntries(Object.entries(cams).slice(-24)))); const c = race?.racers.find((x) => x.id === id && !x.bot); if (c && phase === 'race') feed(c.i, `视角：${CAMS[cams[id]]}`); };
const records = saved('redline-records', {}), recKey = (d) => d.id + (d.mirrored ? '-m' : ''), record = () => records[recKey(track.def)];
function checkRecord(c, time) { const old = record(); if (c.bot || !c.bestRec || (old && old.time <= time)) return false; records[recKey(track.def)] = { time, name: c.name, spec: c.specId, color: c.color, rec: Array.from(c.bestRec, (v) => Math.round(v * 100) / 100), log: Array.from(c.bestLog, (v) => Math.round(v * 1000) / 1000) }; try { localStorage.setItem('redline-records', JSON.stringify(records)); } catch { /* 存满了就只在本次有效 */ } return true; }

// ---- 与服务器通信 ----
let ws; const send = (m) => { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); };
function connect() {
  let dead = false; ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=host`);
  ws.onopen = () => { notice(''); send({ t: 'phase', phase: phase === 'lobby' ? 'lobby' : 'match' }); padCache.clear(); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (Array.isArray(m)) { let i = inputs.get(m[0]); if (!i) inputs.set(m[0], (i = {})); i.steer = m[1]; i.gas = !!m[2]; i.brake = !!m[3]; i.nos = !!m[4]; i.hand = !!m[5]; i.back = !!m[6]; i.aid = !!m[7]; i.at = performance.now(); return; }
    if (m.t === 'roster') { const grew = m.list.length > roster.length; roster = m.list; if (phase === 'lobby') { drawLobby(); if (grew) snd.play('join'); } padCache.clear(); }
    else if (m.t === 'go') advance(); else if (m.t === 'left') playerLeft(m.id); else if (m.t === 'end') endMatch(); else if (m.t === 'cam') turnCam(m.id);
    else if (m.t === 'replaced') { dead = true; paused = true; notice('比赛已在另一个窗口打开，这个窗口可以关闭。'); }
  };
  ws.onclose = () => { if (!dead) { notice('与本地服务器断开，正在重连…'); setTimeout(connect, 800); } };
}
let toastT; const toast = (s) => { notice(s); $('notice').className = 'calm'; clearTimeout(toastT); toastT = setTimeout(() => { if ($('notice').textContent === s) notice(''); }, 5000); };
function notice(s) { $('notice').className = ''; $('notice').hidden = !s; $('notice').textContent = s; }

// ---- 键盘玩家 ----
const keys = new Set(), KEYMAP = { k1: { l: 'KeyA', r: 'KeyD', g: 'KeyW', b: 'KeyS', n: 'ShiftLeft', h: 'Space', v: 'KeyC', q: 'KeyQ' }, k2: { l: 'ArrowLeft', r: 'ArrowRight', g: 'ArrowUp', b: 'ArrowDown', n: 'ShiftRight', h: 'Slash', v: 'Period', q: 'Comma' } };
addEventListener('keydown', (e) => { snd.unlock(); if (phase === 'race' && !paused && (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Slash')) e.preventDefault(); if (e.repeat) return; keys.add(e.code); for (const k in KEYMAP) if (e.code === KEYMAP[k].v && phase === 'race' && roster.some((p) => p.id === k)) turnCam(k); if (e.code === 'Escape' && match && phase !== 'final') setPaused(!paused); if (e.code === 'KeyF' && e.altKey) $('fps').hidden = !$('fps').hidden; });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); addEventListener('pointerdown', () => snd.unlock());
function readInputs(dt) {
  const now = performance.now();
  for (const c of race.racers) {
    if (c.bot) continue; const km = KEYMAP[c.id], p = roster.find((r) => r.id === c.id), I = c.in;
    if (km) { c.auto = !p; if (c.auto || c.done !== null) continue; const w = (keys.has(km.r) ? 1 : 0) - (keys.has(km.l) ? 1 : 0); c.key = (c.key || 0) + (w - (c.key || 0)) * Math.min(1, dt * (w ? 5.5 : 11)); I.steer = c.key; I.gas = keys.has(km.g); I.brake = keys.has(km.b); I.nos = keys.has(km.n); I.hand = keys.has(km.h); I.back = keys.has(km.q); I.aid = true; continue; }
    const i = inputs.get(c.id); c.auto = !p?.online; if (c.auto || c.done !== null) continue; // 掉线时由电脑代驾，重连立刻交还
    const live = i && now - i.at < 1200; I.steer = live ? i.steer : 0; I.gas = !!(live && i.gas); I.brake = !!(live && i.brake); I.nos = !!(live && i.nos); I.hand = !!(live && i.hand); I.back = !!(live && i.back); I.aid = !!i?.aid;
  }
}

// ---- 比赛流程 ----
let timers = []; const later = (f, ms) => { const go = () => (paused ? timers.push(setTimeout(go, 200)) : f()); timers.push(setTimeout(go, ms)); }, clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
function setPhase(p) { phase = p; music.scene(p === 'race' ? 'intro' : p === 'final' ? 'result' : p, track?.def.place); $('menu').hidden = p === 'lobby' || p === 'final'; document.body.dataset.phase = p; send({ t: 'phase', phase: p === 'lobby' ? 'lobby' : 'match' }); padCache.clear(); }
async function load(def, list, opt, then) { // 换赛道期间画面停在上一帧，准备好再切换
  ready = false; const T = buildTrack(def), R = new Race(T, list, opt); track = T; race = R; acc = 0; music.scene(phase === 'final' ? 'result' : phase, def.place); let ok; try { ok = await view.load(T, R); } catch (e) { console.error(e); notice('赛道加载失败，请刷新页面重试'); return; } if (!ok || race !== R) return; ready = true; then?.();
}
const DEMO = [8, 6, 3, 0, 5, 7], BOT_CARS = [8, 3, 6, 1, 4, 5, 7, 0];
function toLobby(_, id) { // 大厅背景是一场电脑车手的表演赛
  clearTimers(); match = null; setPaused(false); snd.stopEngines(); setPhase('lobby'); clearHud(); drawLobby(); const pool = chosen(), def = TRACKS.find((d) => d.id === id) || pool[Math.floor(Math.random() * pool.length)];
  load(def, COLORS.slice(0, 6).map((_, i) => ({ id: 'demo' + i, name: '', color: i, spec: DEMO[i], bot: true, skill: 0.88 + i * 0.015 })), { laps: 99, seed: Date.now() & 0xffff, police: 1 }, () => { race.count = 0.1; });
}
// 从洗好的一叠赛道里依次抽，全部跑过一遍才会重复；同一场里再次遇到时左右镜像
function pickTracks(n) {
  const pool = chosen().map((d) => d.id); let bag = saved('redline-bag', []).filter((id) => pool.includes(id)); const out = [];
  while (out.length < n) { if (!bag.length) { bag = [...pool]; for (let i = bag.length; --i > 0;) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (bag.length > 1 && bag[0] === out.at(-1)) bag.push(bag.shift()); } out.push(bag.shift()); }
  localStorage.setItem('redline-bag', JSON.stringify(bag)); const seen = new Map(); return out.map((id) => { const k = seen.get(id) || 0, d = TRACKS.find((t) => t.id === id); seen.set(id, k + 1); return k % 2 ? mirror(d) : d; });
}
function startMatch() { if (phase !== 'lobby' && phase !== 'final') return; if (!roster.some((p) => p.online)) return; match = { round: 0, played: 0, rounds: cfg.rounds, laps: cfg.laps, order: pickTracks(cfg.rounds), scores: new Map(), left: new Set() }; nextRound(); }
function entrants() {
  const list = roster.filter((p) => p.online || match.scores.has(p.id)).map((p) => ({ id: p.id, name: p.name, color: p.color, spec: p.car || 0 })), used = new Set(list.map((p) => p.color)), [lo, hi] = LEVEL[cfg.level];
  for (let i = 0; list.length < cfg.fill && i < 8; i++) { const old = match.scores.get('bot' + i), color = old && !used.has(old.color) ? old.color : COLORS.findIndex((_, k) => !used.has(k)); used.add(color); list.push({ id: 'bot' + i, name: BOT_NAMES[i], color, spec: BOT_CARS[i], bot: true, skill: lo + (hi - lo) * ((i * 0.37 + 0.2) % 1) }); }
  for (const e of list) { match.left.delete(e.id); const s = match.scores.get(e.id); if (s) Object.assign(s, { name: e.name, color: e.color }); else match.scores.set(e.id, { id: e.id, name: e.name, color: e.color, bot: !!e.bot, points: 0, wins: 0, last: 0, rounds: Array(match.round).fill(null) }); }
  // 首轮随机发车，之后积分高的排在后面
  const key = new Map(list.map((e) => [e.id, match.round ? match.scores.get(e.id).points + Math.random() * 0.5 : Math.random()])); return list.sort((a, b) => key.get(a.id) - key.get(b.id));
}
const isDouble = () => cfg.double && match.rounds > 1 && match.round === match.rounds - 1;
function nextRound() {
  clearTimers(); clearHud(); snd.stopEngines(); const def = match.order[match.round]; setPhase('intro'); const wait = h('p', { class: 'wait' }, '正在布置赛道…');
  $('screen').replaceChildren(h('section', { class: 'intro' }, h('p', { class: 'round' }, `第 ${match.round + 1} / ${match.rounds} 轮 · ${match.laps} 圈`, cfg.mode === 'time' ? h('b', {}, '计时赛') : null, isDouble() ? h('b', {}, '积分双倍') : null), h('h1', {}, def.name), h('p', { class: 'hint' }, def.hint), h('p', { class: 'song' }, '♪ ' + music.title(def.place)), records[recKey(def)] ? h('p', { class: 'hint' }, `单圈纪录 ${clock(records[recKey(def)].time)}，${records[recKey(def)].name}`) : null, wait));
  load(def, entrants(), { laps: match.laps, seed: (Math.random() * 1e9) | 0, police: cfg.police, traffic: cfg.traffic, mode: cfg.mode, assist: cfg.assist, harm: cfg.harm }, () => { wait.textContent = ''; flyT = 0; later(startRace, 4200); if (race.mode === 'time') { const r = record(); view.warmGhosts(race.racers.filter((c) => !c.bot).flatMap((c) => [[c.i, c.specId, c.color], ...(r?.rec ? [[c.i, r.spec, r.color]] : [])])); } snd.prime(roster.map((p) => race.racers.find((c) => c.id === p.id)?.specId ?? 0)); });
}
function startRace() { clearTimers(); $('screen').replaceChildren(); setPhase('race'); view.line = cfg.line; buildHud(); if (race.mode === 'time') for (const x of cells) ghostFor(x.c); }
// 计时赛的幽灵车：先追赛道纪录，自己跑出成绩后追自己的最快圈
function ghostFor(c) { const r = record(); if (c.bestRec) { view.setGhost(c.i, { rec: c.bestRec, spec: c.specId, color: c.color, name: '最快圈' }); c.ref = c.bestLog; } else if (r?.rec) { view.setGhost(c.i, { rec: r.rec, spec: r.spec, color: r.color, name: r.name }); c.ref = r.log.length === race.marks ? r.log : null; } }
function finishRace() {
  snd.stopEngines(); const res = race.results(), mul = isDouble() ? 2 : 1;
  for (const r of res) { const s = match.scores.get(r.id); s.last = r.points * mul; s.points += s.last; s.rounds.push(s.last); if (r.rank === 1 && !r.quit) s.wins++; }
  for (const s of match.scores.values()) if (s.rounds.length < match.round + 1) { s.rounds.push(null); s.last = 0; }
  match.played = match.round + 1; match.last = res; setPhase('result'); clearHud(); drawResult(mul);
}
const standings = () => [...match.scores.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || (b.rounds.at(-1) || 0) - (a.rounds.at(-1) || 0));
function advance() { if (paused) return; if (phase === 'lobby') startMatch(); else if (phase === 'result') { clearTimers(); if (++match.round < match.rounds) nextRound(); else drawFinal(); } else if (phase === 'final') toLobby(); }
const people = () => [...match.scores.values()].filter((s) => !s.bot && !match.left.has(s.id));
// 玩家主动退出：画面让给其他人，车由电脑开完这一轮。（断线不同：电脑只是代驾，重连就交还）
function playerLeft(id) {
  const s = match?.scores.get(id); if (!s || s.bot || match.left.has(id) || phase === 'final') return; match.left.add(id);
  const c = race.racers.find((x) => x.id === id && !x.bot); if (c && phase !== 'result') { if (c.done === null) race.retire(c); else c.bot = true; snd.stopEngines(); }
  if (!people().length) { if (roster.some((p) => p.online && p.id !== id)) { setPaused(false); if (phase !== 'result') nextRound(); } else { toLobby(); toast('所有玩家都退出了，比赛已结束'); } return; }
  toast(`${s.name} 退出了比赛`); if (phase === 'race') buildHud(); if (paused) setPaused(true);
}
// 提前结束：只按已经跑完的轮次排名；一轮都没跑完就直接回大厅
function endMatch() {
  if (!match || phase === 'final' || phase === 'lobby') return; setPaused(false); snd.stopEngines(); clearTimers(); clearHud(); if (!match.played) { toLobby(); toast('比赛已提前结束'); return; }
  match.early = match.played < match.rounds; match.order.length = match.rounds = match.played; for (const c of race.racers) c.auto = true; drawFinal();
}
function setPaused(v) {
  paused = v; $('pause')?.remove(); if (!v) return; snd.stopEngines(); const n = match.played;
  document.body.append(h('div', { id: 'pause' }, h('section', {}, h('h2', {}, '已暂停'), h('button', { class: 'go', onclick: () => setPaused(false) }, '继续比赛'), phase === 'result' ? null : h('button', { onclick: () => { setPaused(false); nextRound(); } }, '重跑这一轮'),
    n ? h('button', { onclick: endMatch }, `提前结束，按已完成的 ${n} 轮排名`) : null, h('button', { onclick: () => toLobby() }, n ? '放弃成绩，回到大厅' : '结束比赛，回到大厅'),
    h('div', { class: 'look' }, h('span', {}, '画质'), LOOKS.map(([k, t]) => h('button', { 'aria-pressed': String(cfg.look === k), onclick: () => { setLook(k); setPaused(true); } }, t))),
    h('div', { class: 'look' }, h('span', {}, '音乐'), TUNES.map(([k, t]) => h('button', { 'aria-pressed': String(cfg.music === k), onclick: () => { setTune(k); setPaused(true); } }, t))),
    h('h3', {}, '让某位玩家退出'), h('div', { class: 'people' }, people().map((s) => h('button', { style: paint(s.color), onclick: () => { playerLeft(s.id); send({ t: 'kick', id: s.id }); } }, h('i', { class: 'swatch' }), h('span', { class: 'nm' }, s.name), '退出'))))));
}

// ---- 界面 ----
function plate(p) { return h('div', { class: 'plate', style: paint(p.color) }, h('i', { class: 'swatch' }), h('span', { class: 'nm' }, p.name), match?.left.has(p.id) ? h('small', {}, '已退出') : null, (p.awards || []).map((a) => h('em', {}, a + ' +2'))); }
function choice(label, key, opts) { return h('fieldset', {}, h('legend', {}, label), h('div', { class: 'seg' }, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cfg[key] === v), onclick: () => { if (key === 'look') setLook(v); else if (key === 'music') setTune(v); else { cfg[key] = v; keepCfg(); } drawLobby(); } }, t)))); }
const thumbs = new Map(); function thumb(d) { // 赛道缩略图：俯视轮廓，隧道用虚线
  if (!thumbs.has(d.id)) { const T = buildTrack(d), x0 = Math.min(...T.x), x1 = Math.max(...T.x), z0 = Math.min(...T.z), z1 = Math.max(...T.z), k = Math.min(90 / (x1 - x0), 50 / (z1 - z0)), P = (i) => `${(50 + ((x0 + x1) / 2 - T.x[i % T.N]) * k).toFixed(1)} ${(29 + ((z0 + z1) / 2 - T.z[i % T.N]) * k).toFixed(1)}`; let all = ''; for (let i = 0; i < T.N; i += 5) all += (i ? 'L' : 'M') + P(i);
    thumbs.set(d.id, `<svg viewBox="0 0 100 58" aria-hidden="true" fill="none" stroke-linejoin="round"><path d="${all}Z" stroke="currentColor" stroke-width="3.2"/><path d="M${P(0)}L${P(18)}" stroke="#ff2a1f" stroke-width="5"/></svg>`); } return thumbs.get(d.id);
}
function trackPicker() { const flip = (id) => { const off = new Set(cfg.off); off.has(id) ? off.delete(id) : off.add(id); if (off.size < TRACKS.length) { cfg.off = [...off]; keepCfg(); drawLobby(); } }; return h('fieldset', { class: 'tracks' }, h('legend', {}, `赛道：已选 ${chosen().length} 条，随机抽取`), h('div', {}, TRACKS.map((d) => h('button', { type: 'button', 'data-track': d.id, 'aria-pressed': String(!cfg.off.includes(d.id)), onclick: () => flip(d.id) }, h('span', { html: thumb(d) }), h('span', {}, h('strong', {}, d.name), h('small', {}, records[d.id] ? `纪录 ${clock(records[d.id].time)}　${records[d.id].name}` : d.hint)))))); }
function drawLobby() {
  if (phase !== 'lobby') return; const had = document.activeElement?.dataset?.track, n = roster.filter((p) => p.online).length, slots = Array.from({ length: 8 }, (_, i) => roster[i]);
  const slot = (p, i) => (p ? h('div', { class: 'slot on' + (p.online ? '' : ' off'), style: paint(p.color) }, h('b', {}, String(i + 1)), h('img', { src: `assets/thumb_${CARS[p.car].id}.webp`, alt: '' }), h('span', { class: 'nm' }, p.name), p.kind === 'key' ? h('button', { type: 'button', class: 'car', style: 'text-align:left', title: '点一下换车', onclick: () => send({ t: 'car', id: p.id, c: (p.car + 1) % CARS.length }) }, h('small', {}, '换车：' + CARS[p.car].name)) : h('small', {}, p.online ? CARS[p.car].name : '已断线'), h('button', { class: 'x', 'aria-label': `移除${p.name}`, onclick: () => send({ t: 'kick', id: p.id }) }, '×')) : h('div', { class: 'slot' }, h('b', {}, String(i + 1)), h('span', { class: 'nm' }, '空位')));
  $('screen').replaceChildren(h('section', { class: 'lobby' },
    h('aside', {}, h('h1', {}, h('span', {}, '红线'), h('br'), '狂飙'), h('div', { class: 'qr', html: qrSvg(info.join, '扫码加入比赛') }), h('p', { class: 'url' }, info.join.replace(/\/$/, '')), h('ol', {}, h('li', {}, '手机连同一 Wi-Fi，用相机扫码'), h('li', {}, info.secure ? '提示“连接非私人”时：iPhone 点“显示详细信息 → 访问此网站”，安卓点“高级 → 继续前往”' : '当前没有 HTTPS，手机将使用触摸转向'), h('li', {}, '横握手机当方向盘；右手油门，上推放氮气；左手刹车，上推拉手刹漂移'), h('li', {}, '进弯先松油门再刹车，抓地最好；踩着油门点刹车会甩尾漂移'))),
    h('div', { class: 'garage' }, h('div', { class: 'grid' }, slots.map(slot)),
      h('div', { class: 'keys' }, '没带手机？', [1, 2].map((k) => h('button', { type: 'button', disabled: roster.some((p) => p.id === 'k' + k) || roster.length >= 8, onclick: () => send({ t: 'addKey', n: k }) }, k === 1 ? '键盘玩家 1：WASD，左 Shift 氮气，空格手刹，C 视角，Q 回看' : '键盘玩家 2：方向键，右 Shift 氮气，/ 手刹，句号视角，逗号回看'))), trackPicker(),
      h('div', { class: 'opts' }, choice('玩法', 'mode', [['race', '竞速'], ['time', '计时赛']]), choice('轮数', 'rounds', [[1, '1'], [3, '3'], [5, '5'], [8, '8']]), choice('每轮圈数', 'laps', [[1, '1'], [2, '2'], [3, '3']]), ...(cfg.mode === 'time' ? [] : [choice('警察', 'police', [[0, '关'], [1, '普通'], [2, '疯狂']]), choice('路上车流', 'traffic', [[true, '开'], [false, '关']]), choice('落后追赶', 'assist', [[true, '开'], [false, '关']]), choice('车损', 'harm', [[true, '影响驾驶'], [false, '只看外观']])]), choice('刹车提示线', 'line', [[0, '关'], [1, '该刹车时'], [2, '一直']]), choice('电脑车手', 'fill', [[0, '不要'], [4, '补到 4'], [6, '补到 6'], [8, '补到 8']]), choice('电脑水平', 'level', [[0, '轻松'], [1, '普通'], [2, '高手']]), choice('末轮双倍', 'double', [[true, '开'], [false, '关']]), choice('画质', 'look', LOOKS), choice('音乐', 'music', TUNES), h('button', { class: 'go', disabled: !n, onclick: startMatch }, n ? `${n} 人就位，开始比赛` : '等待车手加入')))));
  if (had) document.querySelector(`[data-track=${had}]`)?.focus();
}
function table(rows, cols) { return h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c[2] || '' }, c[0])))), h('tbody', {}, rows.map((r, i) => h('tr', { class: r.bot ? 'bot' : '', style: paint(r.color) }, cols.map((c) => h('td', { class: c[2] || '' }, c[1](r, i))))))); }
function drawResult(mul) {
  const res = match.last.map((r) => ({ ...match.scores.get(r.id), ...r, total: match.scores.get(r.id).points })), last = match.round === match.rounds - 1, tot = standings(); let left = 15; const btn = h('button', { class: 'go', onclick: advance }), tick = () => { btn.textContent = `${last ? '看总排名' : '下一轮'}（${left}）`; if (left-- <= 0) advance(); else later(tick, 1000); };
  $('screen').replaceChildren(h('section', { class: 'sheet' }, h('header', {}, h('h2', {}, `第 ${match.round + 1} 轮 · ${track.name}`), mul > 1 ? h('b', {}, '积分双倍') : null),
    table(res, [['名次', (r) => r.rank, 'num big'], ['车手', plate, 'who2'], ['用时', (r) => (r.time ? clock(r.time) : r.quit ? '中途退出' : '未完赛'), 'num'], ['最快圈', (r) => clock(r.lap), 'num'], ['最高时速', (r) => Math.round(r.top * KMH), 'num'], ['漂移', (r) => r.drift, 'num'], ...(race.police ? [['撞毁警车', (r) => r.downs, 'num'], ['被捕', (r) => r.busts, 'num']] : []), ['本轮', (r) => '+' + r.last, 'num'], ['总分', (r) => r.total, 'num big'], ['总排名', (r) => tot.findIndex((s) => s.id === r.id) + 1, 'num']]), h('footer', {}, h('p', {}, race.mode === 'time' ? '计时赛按最快单圈排名。单项第一各加 2 分：极速王、漂移王' : '单项第一各加 2 分：最快圈、极速王、漂移王、克星（撞毁警车最多）'), btn))); tick(); sendPads(true);
}
function drawFinal() {
  clearTimers(); setPhase('final'); const tot = standings(); champ = tot[0].id; snd.play('finish');
  $('screen').replaceChildren(h('section', { class: 'final' }, h('div', { class: 'champ', style: paint(tot[0].color) }, h('p', {}, `总冠军，${tot[0].points} 分`), h('h1', { class: 'nm' }, tot[0].name)), h('div', { class: 'sheet' }, h('header', {}, h('h2', {}, '总排名'), match.early ? h('b', {}, `提前结束，共 ${match.rounds} 轮`) : null), table(tot, [['名次', (_, i) => i + 1, 'num big'], ['车手', plate, 'who2'], ...match.order.map((_, k) => [`第${k + 1}轮`, (r) => r.rounds[k] ?? '–', 'num dim']), ['总分', (r) => r.points, 'num big']]), h('footer', {}, h('button', { onclick: () => toLobby() }, '回到大厅'), h('button', { class: 'go', onclick: startMatch }, '再来一场'))))); sendPads(true);
}

// ---- 比赛中的 HUD ----
let cells = [], side = null, mapBg = null, views = [], hudAt = 0; const map = $('map'), ARC = 2 * Math.PI * 50 * 0.75, ARN = 2 * Math.PI * 41 * 0.75;
function clearHud() { $('hud').replaceChildren(); cells = []; side = null; map.hidden = true; }
function gauge(q) { const box = h('div', { class: 'gauge', html: `<svg viewBox="0 0 120 120"><g transform="rotate(135 60 60)"><circle class="bg" cx="60" cy="60" r="50" stroke-dasharray="${ARC} 999"/><circle class="hot" cx="60" cy="60" r="50" stroke-dasharray="${ARC * 0.12} 999" stroke-dashoffset="${-ARC * 0.88}"/><circle class="rpm" cx="60" cy="60" r="50" stroke-dasharray="0 999"/><circle class="sweet" cx="60" cy="60" r="50" stroke-dasharray="${ARC * (REV[1] - REV[0])} 999" stroke-dashoffset="${-ARC * REV[0]}"/><circle class="nbg" cx="60" cy="60" r="41" stroke-dasharray="${ARN} 999"/><circle class="nos" cx="60" cy="60" r="41" stroke-dasharray="0 999"/></g></svg>` }, (q.gear = h('div', { class: 'gear' })), (q.speed = h('div', { class: 'speed' })), h('div', { class: 'unit' }, 'km/h'), (q.slip = h('div', { class: 'slip' }, '尾流'))); q.rpm = box.querySelector('.rpm'); q.nos = box.querySelector('.nos'); return box; }
function buildHud() {
  clearHud(); const mine = race.racers.filter((c) => !c.bot), n = mine.length, [cols, rows] = layout(n); $('hud').style.cssText = `grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));--u:${Math.max(0.52, 1 / Math.max(cols, rows * 0.85)).toFixed(3)}`; $('hud').classList.toggle('tight', cols > 2);
  mine.sort((a, b) => roster.findIndex((p) => p.id === a.id) - roster.findIndex((p) => p.id === b.id));
  cells = mine.map((c, i) => { const q = {}, el = h('div', { class: 'cell' + (i === cols - 1 ? ' edge' : ''), style: paint(c.color) }, h('div', { class: 'tl' }, (q.rank = h('div', { class: 'rank' })), h('div', { class: 'who' }, h('span', { class: 'nm' }, c.name), (q.lap = h('span', { class: 'lap' })))), h('div', { class: 'times' }, h('div', { class: 'now' }, (q.time = h('span')), (q.delta = h('b'))), (q.best = h('div', { class: 'best' })), (q.gapA = h('div', { class: 'gap' })), (q.gapB = h('div', { class: 'gap' }))), gauge(q), (q.msg = h('div', { class: 'msg' })), (q.feed = h('div', { class: 'feed' })), (q.note = h('div', { class: 'note' }))); $('hud').append(el); return { c, el, q, cache: {}, msgUntil: 0, feedUntil: 0 }; }); views = cells.map((x) => x.c.i);
  if (cols * rows - n) { side = h('div', { class: 'cell side', style: `grid-column:${n % cols + 1}/-1` }, h('div', { class: 'mapbox' }), h('ol')); $('hud').append(side); }
  // 小地图：只画一次底图，比赛中只更新圆点
  const T = track, a = 40, minX = Math.min(...T.x) - a, maxX = Math.max(...T.x) + a, minZ = Math.min(...T.z) - a, maxZ = Math.max(...T.z) + a, w = side ? 520 : 340, k = w / Math.max(maxX - minX, (maxZ - minZ) * 0.9); map.width = Math.round((maxX - minX) * k); map.height = Math.round((maxZ - minZ) * k); map.hidden = false;
  mapBg = document.createElement('canvas'); mapBg.width = map.width; mapBg.height = map.height; const g = mapBg.getContext('2d'); map.px = (x) => (maxX - x) * k; map.pz = (z) => (maxZ - z) * k; g.lineJoin = 'round';
  for (const [c, lw] of [['rgba(11,13,16,.7)', 13], ['#eef1f4', 6]]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (let i = 0; i < T.N; i += 3) g.lineTo(map.px(T.x[i]), map.pz(T.z[i])); g.closePath(); g.stroke(); }
  const o = T.at(0); g.strokeStyle = '#ff2a1f'; g.lineWidth = 5; g.beginPath(); g.moveTo(map.px(o.x + o.nx * 26), map.pz(o.z + o.nz * 26)); g.lineTo(map.px(o.x - o.nx * 26), map.pz(o.z - o.nz * 26)); g.stroke();
  map.className = side ? 'inside' : n === 1 ? 'solo' : rows === 1 ? 'low' : 'mid'; map.style.left = side || n === 1 ? '' : `calc(${(Math.floor(cols / 2) / cols) * 100}% + .7vw)`; if (side) side.firstChild.append(map); else document.body.insertBefore(map, $('screen'));
}
const set = (x, k, v, f) => { if (x.cache[k] !== v) { x.cache[k] = v; f(x.q[k] || x.el, v); } }, cellOf = (i) => cells.find((q) => q.c.i === i);
const flash = (i, s, ms = 900, cls = '') => { const x = cellOf(i); if (!x) return; x.q.msg.textContent = s; x.q.msg.className = 'msg show ' + cls; x.msgUntil = performance.now() + ms; }, feed = (i, s, ms = 1100) => { const x = cellOf(i); if (!x) return; x.q.feed.textContent = s; x.q.feed.className = 'feed show'; x.feedUntil = performance.now() + ms; };
const chaser = (c) => { let d = 1e9; for (const o of race.cars) if (o.cop && !o.out && o.mode === 'chase') { const a = Math.abs(gap(o.s, c.s, track.length)); if (a < d) d = a; } return d; };
function hud(now) {
  if (now - hudAt < 33) return; hudAt = now; let near = 1e9;
  for (const x of cells) {
    const c = x.c, wanted = c.done === null ? chaser(c) : 1e9; near = Math.min(near, wanted); set(x, 'rank', c.rank, (e, v) => e.replaceChildren(String(v), h('small', {}, `/${race.racers.length}`))); set(x, 'lap', Math.min(race.laps, Math.max(1, c.lap + 1)), (e, v) => { e.textContent = `第 ${v}/${race.laps} 圈`; });
    set(x, 'speed', Math.round(Math.abs(c.vf) * KMH), (e, v) => { e.textContent = v; }); set(x, 'gear', c.vf < -0.5 ? 'R' : String(c.gear), (e, v) => { e.textContent = v; }); set(x, 'rpm', Math.round(c.rpm * 60), (e, v) => { e.setAttribute('stroke-dasharray', `${(ARC * v / 60).toFixed(1)} 999`); e.classList.toggle('red', v > 53); }); set(x, 'nos', Math.round(c.nitro * 60), (e, v) => e.setAttribute('stroke-dasharray', `${(ARN * v / 60).toFixed(1)} 999`));
    // 圈速、与参考圈的差、前后车的时间差
    const live = race.phase === 'race' && c.done === null && c.lap >= 0; set(x, 'time', live ? clock(race.t - c.lapAt).slice(0, -1) : c.done !== null ? clock(c.done) : '', (e, v) => { e.textContent = v; }); const dl = live ? race.delta(c, race.mode === 'time' ? c.ref || c.bestLog : c.bestLog) : null; set(x, 'delta', dl === null ? '' : (dl < 0 ? '−' : '+') + Math.abs(dl).toFixed(2), (e, v) => { e.textContent = v; e.className = v[0] === '−' ? 'fast' : 'slow'; }); set(x, 'best', c.bestLap ? `最快 ${clock(c.bestLap)}` : '', (e, v) => { e.textContent = v; });
    if (race.t - (x.gapAt || -9) > 0.4 || race.t < 1) { x.gapAt = race.t; const show = (k, o, sign) => { const g = o && live && race.mode !== 'time' && o.done === null ? race.gapTime(sign > 0 ? c : o, sign > 0 ? o : c) : null; set(x, k, g === null || !(g >= 0) ? '' : `${o.color}|${sign > 0 ? '▲' : '▼'}|${g.toFixed(1)}`, (e, v) => { const [col, ar, s] = v.split('|'); e.replaceChildren(...(v ? [ar, h('i', { class: 'swatch', style: paint(col) }), s] : [])); }); }; show('gapA', race.ranking[c.rank - 2], 1); show('gapB', race.ranking[c.rank], -1); }
    set(x, 'slip', c.slip > 0.3 && c.done === null, (e, v) => e.classList.toggle('on', v)); set(x, 'grid', race.phase === 'countdown', (_, v) => x.el.classList.toggle('grid', v)); if (race.phase === 'countdown') { x.q.feed.textContent = cells.length > 4 ? '转速停在绿区' : '转速停在绿区时出发，起步更快'; x.q.feed.className = 'feed show'; x.feedUntil = now + 150; }
    if ((c.rough > 0.4 || c.sus.soak > 0.12) && c.vf > 12 && now - (x.roughAt || 0) > 220) { x.roughAt = now; pad(c.id, { t: 'fx', k: 'rough', p: 1 }); }
    if (now > x.msgUntil && x.msgUntil) { x.q.msg.className = 'msg'; x.msgUntil = 0; } if (now > x.feedUntil && x.feedUntil) { x.q.feed.className = 'feed'; x.feedUntil = 0; } if (c.drift > 22 && c.driftT > 0) { x.q.feed.textContent = `${c.spec.bike ? '压弯' : c.link > 1 ? `连续漂移 ×${c.link}` : '漂移'} ${Math.round(c.drift * 10)}`; x.q.feed.className = 'feed show'; x.feedUntil = now + 200; }
    set(x, 'el', wanted < 32 && c.hold <= 0, (_, v) => x.el.classList.toggle('chase', v)); const left = race.timeLeft === null ? null : race.timeLeft + (race.mode === 'time' ? 60 : 0), ar = Math.round(c.arrest * 20) / 20, note = c.done !== null ? `完赛 第 ${c.rank} 名` : ar > 0 ? '快跑！正在被逮捕|' + ar : c.wrong > 0.6 ? '方向反了' : c.down > 0 ? (c.spec.bike ? '摔车了，马上扶起来' : '翻车了，马上回到赛道') : c.auto ? '已断线，电脑代驾中' : c.flat > 0 ? '爆胎了' : left !== null && left < 30 ? `还剩 ${Math.ceil(left)} 秒` : ''; set(x, 'note', note, (e, v) => { const [t, p] = v.split('|'); e.replaceChildren(t, ...(p ? [h('i', { style: `transform:scaleX(${p})` })] : [])); e.classList.toggle('show', !!v); });
  }
  snd.police(near); const g = map.getContext('2d'); g.clearRect(0, 0, map.width, map.height); g.drawImage(mapBg, 0, 0); const r = side ? 11 : 9, dot = (c, s, fill, line) => { g.beginPath(); g.arc(map.px(c.x), map.pz(c.z), s, 0, 7); g.fillStyle = fill; g.fill(); g.lineWidth = 2.5; g.strokeStyle = line; g.stroke(); };
  if (race.block && race.props.some((p) => !p.old)) { const o = track.at(race.block.s); g.fillStyle = '#ff2a1f'; g.fillRect(map.px(o.x) - 7, map.pz(o.z) - 7, 14, 14); } for (const c of race.cars) if (c.cop && !c.out && c.mode !== 'wreck') dot(c, r * 0.62, (now | 0) % 400 < 200 ? '#ff2a1f' : '#2c6bff', '#fff');
  for (let i = race.ranking.length; i--;) { const c = race.ranking[i]; dot(c, c.bot ? r * 0.7 : r, COLORS[c.color].hex, '#0b0d10'); }
  if (side) { const key = race.ranking.map((c) => c.i).join(); if (side.key !== key) { side.key = key; side.lastChild.replaceChildren(...race.ranking.map((c) => h('li', { style: paint(c.color) }, h('b', {}, String(c.rank)), h('i', { class: 'swatch' }), h('span', { class: 'nm' }, c.name)))); } }
}
function onEvent(e) {
  view.event(e); if (phase !== 'race') return; const c = race.cars[e.car], human = c && !c.bot && !c.cop, T = e.type;
  if (T === 'count') { music.countdown(e.n); snd.play('count'); for (const x of cells) flash(x.c.i, String(e.n), 900, 'count'); } else if (T === 'go') { music.countdown(0); snd.play('go'); for (const x of cells) flash(x.c.i, '出发', 800, ''); } else if (T === 'over') later(finishRace, 1200);
  else if (T === 'roadblock') { snd.play('roadblock'); for (const x of cells) { const a = gap(e.s, x.c.s, track.length); if (x.c.done === null && a > 0 && a < 900) flash(x.c.i, e.spikes ? '前方路障，小心钉刺' : '前方路障', 1500, 'small'); } }
  if (T === 'crash' && e.other >= 0 && !human) { const o = race.cars[e.other]; if (o && !o.bot && !o.cop) { snd.play('crash', e.power); pad(o.id, { t: 'fx', k: 'crash', p: Math.round(e.power) }); } }
  if (T === 'wreck' && e.by >= 0 && e.by !== e.car) { const by = race.cars[e.by]; if (by && !by.bot && !by.cop) { feed(e.by, `撞翻 ${c?.cop ? '警车' : c?.name}，氮气增加`, 1800); snd.play('wreck', e.power); pad(by.id, { t: 'fx', k: 'takedown', p: 10 }); } }
  if (T === 'honk') { const d = Math.min(...cells.map((x) => Math.hypot(x.c.x - e.x, x.c.z - e.z))); if (d < 90) snd.play(e.big ? 'airhorn' : 'honk', 10 * (1 - d / 100)); }
  if (T === 'slam' && !human) { const near = cells.some((x) => Math.hypot(x.c.x - e.x, x.c.z - e.z) < 45); if (near) snd.play('slam', e.power * 0.6); }
  if (!human) return; const id = c.id; if (!['near', 'cop', 'siren'].includes(T)) snd.play(T === 'link' ? 'near' : T === 'smash' && e.kind || T, e.power);
  if (T === 'launch') { if (e.good) { feed(e.car, '完美起步'); snd.play('drift'); } else if (!e.late) feed(e.car, '转速过高，轮胎打滑'); }
  if (T === 'lap') { const rec = e.time && checkRecord(c, e.time), next = e.lap >= race.laps ? '' : e.lap === race.laps - 1 ? '最后一圈' : `第 ${e.lap + 1} 圈`; if (e.time) feed(e.car, `${rec ? '打破赛道纪录 ' : e.best && c.laps.length > 1 ? '个人最快 ' : ''}${clock(e.time)}`, 2600); if (next) flash(e.car, next, 1300, 'small'); if (race.mode === 'time') ghostFor(c); if (rec) match.newRec = c.id; } else if (T === 'finish') flash(e.car, e.rank === 1 ? '冠军！' : `第 ${e.rank} 名`, 2200); else if (T === 'busted') flash(e.car, '你被捕了', 2600, 'bad'); else if (T === 'takedown') flash(e.car, '撞毁警车', 1500, 'small'); else if (T === 'escape') feed(e.car, '甩掉警车'); else if (T === 'drift') feed(e.car, `${c.spec.bike ? '压弯' : '漂移'} ${e.score}，氮气增加`); else if (T === 'near') { snd.play('near'); feed(e.car, e.tight ? '极限擦身，氮气增加' : '擦身而过，氮气增加'); } else if (T === 'spill') flash(e.car, '摔车', 1300, 'bad'); else if (T === 'wreck') { if (cells.length < 3) music.crash(); flash(e.car, '翻车', 1500, 'bad'); } else if (T === 'flat') flash(e.car, '爆胎', 1200, 'bad');
  if (['crash', 'wall', 'land', 'takedown', 'busted', 'flat', 'smash', 'finish', 'near', 'link', 'spill', 'wreck', 'slam'].includes(T)) pad(id, { t: 'fx', k: T, p: Math.round(e.power || 0) });
}

// ---- 同步到手机 ----
const padCache = new Map(); let padAt = 0; const pad = (id, m) => { if (id[0] === 'p') send({ t: 'pad', id, m }); };
function sendPads(force) {
  const now = performance.now(); if (!force && now - padAt < 90) return; padAt = now; const tot = match && standings();
  for (const p of roster) {
    if (p.kind !== 'pad' || !p.online) continue; const c = phase !== 'lobby' && race?.racers.find((x) => x.id === p.id), s = match?.scores.get(p.id), m = { t: 'state', phase: paused ? 'paused' : phase };
    if (phase !== 'lobby') { m.round = match.round + 1; m.rounds = match.rounds; if (c && !c.quit) { m.rank = c.rank; m.of = race.racers.length; m.lap = Math.min(race.laps, Math.max(1, c.lap + 1)); m.laps = race.laps; m.nos = Math.round(c.nitro * 20) * 5; m.done = c.done !== null; m.cop = phase === 'race' && c.done === null && chaser(c) < 32; m.held = c.hold > 0; } else m.wait = true; if (s) { m.points = s.points; m.gain = s.last; m.place = tot.indexOf(s) + 1; m.total = tot.length; } }
    const j = JSON.stringify(m); if (padCache.get(p.id) !== j) { padCache.set(p.id, j); pad(p.id, m); }
  }
}

// ---- 主循环：物理固定 120Hz，画面按显示器刷新率插值 ----
let last = 0, acc = 0, flyT = 0, T0 = 0, champ = '';
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last; last = now; sendPads(); if (!race || !ready) return; if (raw < 200) view.pace(raw, now); const dt = paused ? 0 : Math.min(0.1, raw / 1000); T0 += dt; const run = phase !== 'intro';
  if (run && !paused) { if (phase === 'race') readInputs(dt); acc += dt; while (acc >= DT) { acc -= DT; race.step(DT); } for (const e of race.events) onEvent(e); race.events.length = 0; } if (phase === 'intro') flyT += dt;
  view.draw({ t: T0, dt, alpha: run ? acc / DT : 1, views, mode: phase === 'race' ? 'race' : phase === 'intro' ? 'fly' : 'tv', fly: 0.008 + flyT * 0.011, focus: phase === 'lobby' ? 2 : (phase === 'final' && race.racers.find((c) => c.id === champ)?.i) || race.ranking[0]?.i || 0 });
  if (phase === 'race') { hud(now); if (!paused) { const cols = layout(cells.length)[0]; cells.forEach((x, i) => snd.engine(x.c.id, x.c, cells.length, race.mu < 1 ? 1 : 0, (((i % cols) + 0.5) / cols * 2 - 1) * 0.6)); } }
  let heat = 0; if (phase === 'race') for (const x of cells) { const c = x.c; if (c.done === null) heat = Math.max(heat, c.burn, c.lap >= race.laps - 1 && race.laps > 1 ? 0.6 : 0, chaser(c) < 60 ? 0.85 : 0); } music.update(heat, paused);
  if (!$('fps').hidden && (now | 0) % 20 === 0) $('fps').textContent = `${view.stats.fps.toFixed(0)} 帧  清晰度 ${(view.stats.scale * 100).toFixed(0)}%`;
}
const drawMute = () => { $('mute').textContent = snd.isMuted() ? '声音：关' : '声音：开'; }; $('mute').onclick = () => { snd.setMuted(!snd.isMuted()); drawMute(); }; drawMute(); $('menu').onclick = () => setPaused(!paused);
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
info = await fetch('/api/info').then((r) => r.json()).catch(() => info); toLobby(); connect(); requestAnimationFrame((t) => { last = t; frame(t); });
window.game = { view, music, show: (id) => toLobby(0, id), get track() { return track; }, get race() { return race; }, get match() { return match; }, get phase() { return phase; }, get ready() { return ready; }, startMatch, startRace, endMatch, playerLeft, finishRace, advance, inputs, cfg, frame }; // 调试用
