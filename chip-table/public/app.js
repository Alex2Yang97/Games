const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// Amounts are always kept in points. Each phone chooses to read them as points, money or both.
const pts = (n) => n.toLocaleString('en-US');
const rated = () => S?.settings.rateMoney > 0;
const money = (n) => { const { rateChips: c, rateMoney: m, currency } = S.settings, v = Math.round((n * m * 100) / c) / 100; return currency + v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); };
const both = (n) => (rated() ? `${pts(n)} (${money(n)})` : pts(n));
const inUnit = () => (rated() ? unit : 'chips');
const fmt = (n) => ({ chips: pts, money, both }[inUnit()](n));
const main = (n) => (inUnit() === 'money' ? money(n) : pts(n)); // where there's room for one number,
const short = (n) => (inUnit() === 'money' ? money(n) : brief(n));
const sub = (n) => (inUnit() === 'both' ? `<em class="worth">${money(n)}</em>` : ''); // with the money beneath
const signOf = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
const signed = (n) => signOf(n) + fmt(Math.abs(n));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const UNITS = { both: () => `${L('Points')} + ${S.settings.currency}`, money: () => S.settings.currency, chips: () => L('Points') };
let unit = store.get('unit') in UNITS ? store.get('unit') : 'both';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SAYINGS = ['Nice hand!', 'Bluff!', 'Hmm…', 'So lucky!', 'Pay me!', 'Respect.', 'Ouch!', 'Show it!'];
const STREET = { preflop: 'Pre-flop', flop: 'Flop', turn: 'Turn', river: 'River' };
const BOARD = { preflop: 0, flop: 3, turn: 4, river: 5 };

let hidden = false, pickR = '', dealOnline = false;
let S = null, me = null, code = null, es = null, lastEvent = 0, lastHeard = 0, lan = location.origin;
let bet = null, picks = [], tag = '', trayKey = '', sheetName = '', actingFor = null, busy = false;
const P = (id) => S.players.find((p) => p.id === id) || { name: L('Someone'), avatar: 0, stack: 0 };
const mine = () => (me ? S?.players.find((p) => p.id === me.id && !p.gone) : null);
const isHost = () => !!mine() && S.hostId === me.id;
const live = () => S.hand && S.hand.phase !== 'done';

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
async function send(type, data = {}) {
  if (busy) return null;
  busy = true;
  try {
    const r = await fetch('/api/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, t: code, id: me?.id, key: me?.key, step: S?.step, ...data }) });
    const j = await r.json();
    if (!r.ok) { toast(fromServer(j.error)); return null; }
    return j;
  } catch { toast(L("Can't reach the table. Check the Wi-Fi")); return null; } finally { busy = false; }
}

// ---- home ----
let mode = 'start', face = Math.floor(Math.random() * 10), joinInfo = null;
const castHtml = () => `<div class="cast" role="group" aria-label="${L('Your character')}">${CAST.map((a, i) => `<button type="button" data-face="${i}" aria-label="${L(a.n)}" aria-pressed="${i === face}">${avatar(i)}</button>`).join('')}</div>`;
const dealHint = () => (dealOnline ? L('No cards needed. The app deals and compares hands, and only you see yours.') : L('You deal. The app tracks the chips, and anyone can enter the cards on the table.'));
const rateHtml = (k, s) => `<div class="rate"><b>${L('Points and money')}</b><div><input id="${k}-rc" inputmode="numeric" aria-label="${L('Points')}" value="${s.rateChips || 100}"><span>${L('Points')} =</span><select id="${k}-cur" aria-label="${L('Currency')}">${['$', '¥', '€', '£'].map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select><input id="${k}-rm" inputmode="decimal" aria-label="${L('Money')}" placeholder="0" value="${s.rateMoney || ''}"></div><p class="quiet">${L('Just for fun between friends. Leave the money empty to show points only.')}</p></div>`;
const readRate = (k) => { const v = (id) => $(`#${k}-${id}`).value.replace(/[, ]/g, ''); return { rateChips: Number(v('rc')), rateMoney: v('rm') || 0, currency: v('cur') }; };
function home() {
  $('#game').hidden = true; $('#home').hidden = false;
  const name = store.get('name') || '', join = mode === 'join';
  $('#home').innerHTML = `<div id="poster"><button type="button" class="btn langb" data-lang>${lang === 'zh' ? 'English' : '中文'}</button><h1>${L('Chip Table')}</h1><p>${L('Play with friends, with or without real cards. The chips live on your phones.')}</p><div class="piles">${pile(23, 1)}${pile(25 * 6, 1)}${pile(500 * 8, 1)}${pile(25000 * 5, 1)}${pile(1000 * 7, 1)}</div></div>
  <form id="entry"><div class="switch"><button type="button" data-mode="start" aria-pressed="${!join}">${L('Start a table')}</button><button type="button" data-mode="join" aria-pressed="${join}">${L('Join a table')}</button></div>
  ${join ? `<label>${L('Table code')}<input id="f-code" class="code" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code || '')}" required></label><div id="known"></div>` : ''}
  <label>${L('Your name')}<input id="f-name" maxlength="14" autocomplete="off" value="${esc(name)}" required></label>${castHtml()}
  ${join ? '' : `<div class="switch deals"><button type="button" data-deal="" aria-pressed="${!dealOnline}">${L('We have real cards')}</button><button type="button" data-deal="1" aria-pressed="${dealOnline}">${L('Deal cards online')}</button></div><p class="quiet" id="dealhint">${dealHint()}</p>
  <div class="two"><label>${L('Starting stack')}<input id="f-start" inputmode="numeric" value="1000"></label><label>${L('Ante')}<input id="f-ante" inputmode="numeric" value="0"></label><label>${L('Small blind')}<input id="f-sb" inputmode="numeric" value="5"></label><label>${L('Big blind')}<input id="f-bb" inputmode="numeric" value="10"></label></div>
  <label class="tick"><input id="f-rebuys" type="checkbox" checked>${L('Players can rebuy themselves')}</label>${rateHtml('f', {})}`}
  <button class="btn hot wide">${join ? L('Take a seat') : L('Open the table')}</button>
  ${join ? `<button type="button" class="btn wide" id="watch" style="margin-top:10px">${L('Just show the table')}</button><p class="quiet">${L('Good for a TV or laptop everyone can see.')}</p>` : ''}</form>`;
  if (join && code) lookup();
}
function lookup() { // offer seats nobody is holding, for a new phone or a player the host added
  const c = $('#f-code')?.value.trim().toUpperCase();
  $('#known').innerHTML = '';
  if (c?.length !== 4) return;
  const peek = new EventSource(`/api/stream?t=${encodeURIComponent(c)}`);
  peek.onerror = () => { peek.close(); toast(L('No table with that code')); };
  peek.onmessage = (e) => {
    peek.close();
    const s = JSON.parse(e.data), free = s.players.filter((p) => !s.online.includes(p.id));
    if (!$('#known') || !free.length) return;
    $('#known').innerHTML = `<b>${L('Already playing? Tap your seat')}</b><div class="seatpick">${free.map((p) => `<button type="button" data-claim="${esc(p.id)}">${avatar(p.avatar)}${esc(p.name)}</button>`).join('')}</div>`;
  };
}
function sit(r) { if (!r) return; Sound.play('chips'); code = r.code; me = { id: r.id, key: r.key }; store.set('seat:' + code, me); enter(); }
$('#home').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mode) { store.set('name', $('#f-name').value); mode = b.dataset.mode; home(); }
  if ('deal' in b.dataset) { dealOnline = !!b.dataset.deal; document.querySelectorAll('[data-deal]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#dealhint').textContent = dealHint(); }
  if (b.dataset.face) { face = +b.dataset.face; Sound.play('chip'); document.querySelectorAll('[data-face]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
  if (b.dataset.claim) { const c = $('#f-code').value.trim().toUpperCase(); sit(await send('claim', { t: c, pid: b.dataset.claim })); }
  if (b.id === 'watch') { const c = $('#f-code').value.trim().toUpperCase(); if (c.length !== 4) return toast(L('Enter the 4-letter table code')); code = c; me = null; enter(); }
});
$('#home').addEventListener('input', (e) => { if (e.target.id === 'f-code' && e.target.value.length === 4) lookup(); });
$('#home').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = (id) => $('#f-' + id).value.trim(), num = (id) => Number(v(id).replace(/[, ]/g, ''));
  store.set('name', v('name'));
  if (mode === 'join') sit(await send('join', { t: v('code').toUpperCase(), name: v('name'), avatar: face }));
  else sit(await send('create', { name: v('name'), avatar: face, table: L("{name}'s table", { name: v('name') }), settings: { start: num('start'), sb: num('sb'), bb: num('bb'), ante: num('ante'), rebuys: $('#f-rebuys').checked, online: dealOnline, ...readRate('f') } }));
});

// ---- connection ----
function enter() {
  history.replaceState(null, '', '/?t=' + code);
  $('#home').hidden = true; $('#game').hidden = false;
  S = null; lastEvent = 0; trayKey = '';
  connect(); keepAwake();
}
function connect() {
  es?.close(); lastHeard = Date.now();
  const q = new URLSearchParams({ t: code, ...(me || {}) });
  es = new EventSource('/api/stream?' + q);
  es.onmessage = (e) => { lastHeard = Date.now(); $('#offline').hidden = true; update(JSON.parse(e.data)); };
  es.addEventListener('beat', () => { lastHeard = Date.now(); $('#offline').hidden = true; });
  es.onerror = () => {
    $('#offline').hidden = false;
    if (es.readyState === 2 && !S) { es.close(); $('#offline').hidden = true; toast(L('That table is no longer open')); mode = 'start'; code = null; history.replaceState(null, '', '/'); home(); }
  };
}
setInterval(() => { if (es && S && Date.now() - lastHeard > 25000) { $('#offline').hidden = false; connect(); } }, 3000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && es) { connect(); keepAwake(); } });
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch {} }

function update(next) {
  const first = !S, prev = S; S = next;
  if (me && !mine()) { store.del('seat:' + code); me = null; toast(L('You left the table')); }
  if (!prev || prev.step !== S.step) { bet = null; picks = S.hand?.phase === 'showdown' ? S.hand.pots.map((p) => (p.eligible.length === 1 ? [...p.eligible] : [])) : []; tag = ''; actingFor = null; sure = false; }
  const fresh = S.events.filter((e) => e.id > lastEvent);
  lastEvent = S.events.at(-1)?.id || 0;
  const origins = first ? null : snapshotPlaces();
  render();
  if (!first && !document.hidden) fresh.forEach((e) => play(e, origins));
  if (sheetName && !$('#sheet').contains(document.activeElement?.closest('input'))) sheet(sheetName);
}

// ---- table ----
function places() {
  const list = S.players.filter((p) => !p.gone), k = Math.max(0, list.findIndex((p) => p.id === me?.id));
  const R = $('#room').getBoundingClientRect(), F = $('#felt').getBoundingClientRect();
  const cx = F.left - R.left + F.width / 2, cy = F.top - R.top + F.height / 2, out = {};
  list.forEach((_, i) => {
    const p = list[(k + i) % list.length], a = Math.PI / 2 + (i * 2 * Math.PI) / list.length, pw = (v) => Math.sign(v) * Math.abs(v) ** 0.72;
    const x = cx + (F.width / 2) * pw(Math.cos(a)), y = cy + (F.height / 2) * pw(Math.sin(a));
    out[p.id] = { x, y, bx: x + (cx - x) * 0.45, by: y + (cy - y) * (Math.abs(Math.sin(a)) > 0.9 ? 0.4 : 0.3), dx: x + (cx - x) * 0.24 + (cy - y) * 0.12, dy: y + (cy - y) * 0.24 - (cx - x) * 0.12 };
  });
  return out;
}
const seatEls = new Map();
// After an online showdown: the cards that made the winning hands.
function winningCards(h) {
  if (!h?.online || h.phase !== 'done' || !h.result.showdown) return null;
  return new Set(Object.keys(h.result.won).flatMap((id) => Cards.best([...h.hole[id], ...h.cards]).cards));
}
function board(h, win) {
  const B = $('#board'), cards = h?.cards || [], n = h ? (h.online ? cards.length : BOARD[h.street]) : 0;
  while (B.children.length < 5) B.append(document.createElement('span'));
  let fresh = 0;
  [...B.children].forEach((el, i) => {
    const c = cards[i], html = c ? card(c, win ? (win.has(c) ? 'best' : 'dim') : '') : `<i class="card ${i < n ? 'back' : 'empty'}"></i>`;
    if (el._h === html) return;
    const flip = (c || i < n) && el._c !== (c || i < n);
    el.innerHTML = html; el._h = html; el._c = c || i < n;
    if (flip) { el.firstChild.classList.add('flip'); el.firstChild.style.animationDelay = fresh++ * 0.12 + 's'; }
  });
  B.disabled = !(h && !h.online && n && mine());
  B.setAttribute('aria-label', L('Cards on the table') + (cards.length ? ': ' + cards.map(cardName).join(' ') : ''));
  return n - cards.length;
}
function render() {
  tray(); // first, because its height decides how much room the table gets
  $('#room').classList.toggle('tight', $('#room').clientHeight < 470); $('#room').classList.toggle('tiny', $('#room').clientHeight < 340);
  $('#b-unit').hidden = !rated(); $('#room').classList.toggle('rated', rated());
  const h = S.hand, pl = places(), win = winningCards(h);
  if (rated()) { $('#b-unit').textContent = UNITS[unit](); $('#b-unit').setAttribute('aria-label', `${L('Show amounts as')}: ${UNITS[unit]()}`); }
  $('#tname').textContent = S.name;
  $('#blinds').textContent = `${S.handNo ? L('Hand {n}', { n: S.handNo }) + ' · ' : ''}${L('Blinds {sb}/{bb}', { sb: short(S.settings.sb), bb: short(S.settings.bb) })}${S.settings.ante ? ' · ' + L('Ante {n}', { n: short(S.settings.ante) }) : ''}`;
  for (const [id, el] of seatEls) if (!pl[id]) { el.remove(); seatEls.delete(id); }
  for (const id in pl) {
    const p = P(id), hp = h?.p[id], inHand = live() && hp && !hp.folded;
    let el = seatEls.get(id);
    if (!el) { el = document.createElement('button'); el.dataset.seat = id; $('#seats').append(el); seatEls.set(id, el); }
    const won = h?.phase === 'done' && h.result.won[id];
    const known = h?.online && h.hole[id] && (h.shown.includes(id) || (id === me?.id && bet !== null && !hidden)) && h.hole[id];
    el.className = ['seat', known && 'bare', id === me?.id && 'me', h?.turn === id && 'turn', live() && hp?.folded && 'fold', (p.out || (live() && !hp) || (!live() && !p.stack)) && 'idle', won && 'won'].filter(Boolean).join(' ');
    el.style.left = pl[id].x + 'px'; el.style.top = pl[id].y + 'px';
    const allin = inHand && p.stack === 0;
    const label = allin ? L('All in') : live() ? (h.turn === id ? '' : L({ 'Small blind': 'SB', 'Big blind': 'BB' }[hp?.last] || hp?.last || '')) : won ? '+' + short(won) : p.out ? L('Sitting out') : '';
    const html = `<span class="face">${avatar(p.avatar)}${known ? `<span class="hole open">${known.map((c) => card(c, win && h.result.won[id] ? (win.has(c) ? 'best' : 'dim') : '')).join('')}</span>` : inHand ? '<span class="hole"><i class="cardback"></i><i class="cardback"></i></span>' : ''}${!S.online.includes(id) && !p.phoneless ? `<span class="off" title="${L('Disconnected')}"></span>` : ''}</span><span class="plate"><span class="nm">${esc(p.name)}</span><span class="st">${short(p.stack)}</span>${sub(p.stack)}</span><span class="tag ${allin ? 'allin' : ''}">${label}</span>`;
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
  }
  let flow = '';
  if (S.button && pl[S.button]) flow += `<span class="puck" id="puck" title="${L('Dealer')}">${L('D')}</span>`;
  if (h && h.phase === 'bet') for (const id of h.order) if (h.p[id].bet && pl[id]) flow += `<span class="bet" data-bet="${id}" style="left:${pl[id].bx}px;top:${pl[id].by}px">${chip(chipColor(h.p[id].bet))}${short(h.p[id].bet)}</span>`;
  const puck = $('#puck'), was = puck && [puck.style.left, puck.style.top];
  $('#flow').innerHTML = flow;
  const np = $('#puck');
  if (np) { const go = () => { np.style.left = pl[S.button].dx + 'px'; np.style.top = pl[S.button].dy + 'px'; }; if (was) { [np.style.left, np.style.top] = was; requestAnimationFrame(go); } else go(); }

  const total = h ? Object.values(h.p).reduce((s, p) => s + p.total, 0) : 0;
  $('#street').textContent = S.ended ? L('Game over') : !h ? L('Waiting to start') : /showdown|runout/.test(h.phase) ? L('Showdown') : h.phase === 'done' ? L('Hand {n} done', { n: h.no }) : L(STREET[h.street]);
  const missing = board(h, win);
  $('#pot').innerHTML = live() ? `${pile(total, 3, 6)}<span>${short(total)}</span>${sub(total)}${h.pots.length > 1 ? `<small>${h.pots.map((p, i) => (i ? L('Side {i} {n}', { i: h.pots.length > 2 ? i : '', n: short(p.amount) }).replace('  ', ' ') : L('Main {n}', { n: short(p.amount) }))).join(' · ')}</small>` : ''}` : '';
  $('#note').textContent = !h && !S.ended ? L('Table code {code}', { code: S.code }) : h?.phase === 'done' && !S.ended ? wonLine(h.result) : live() && missing > 0 && mine() ? L('Tap to enter the cards') : '';
}
const names = (ids) => listNames(ids.map((id) => P(id).name));
const wonLine = (r) => {
  const w = Object.keys(r.won), who = names(w), n = fmt(r.pot);
  if (lang === 'zh') return `${who}${r.tag ? `以${L(r.tag)}` : ''}${w.length > 1 ? '分得' : '赢得'} ${n}`;
  return `${who} ${w.length > 1 ? 'share' : 'won'} ${n}${r.tag ? ` with ${/^(Trips|Quads|Two pair)$/.test(r.tag) ? '' : 'a '}${r.tag.toLowerCase()}` : ''}`;
};

// ---- the tray: everything you can do right now ----
let sure = false; // the first of two taps on Add a buy-in
function tray(force) {
  const h = S.hand, m = mine(), l = h?.legal, host = isHost();
  const turnP = l && P(l.pid);
  const who = l && m ? (l.pid === m.id ? m.id : host && (turnP.phoneless || actingFor === l.pid) ? l.pid : null) : null;
  const key = JSON.stringify([S.step, S.ended, m, host, who, actingFor, bet !== null, S.canDeal, S.canUndo, S.settings, S.players.length, S.hostId, picks, tag, sure, S.online.includes(S.hostId), turnP?.name, hidden, h?.shown?.length]);
  if (key === trayKey && !force) return;
  trayKey = key;
  const T = $('#tray');
  T.classList.toggle('mine', !!who || (h?.phase === 'showdown' && !!m));
  const say = `<button class="say-b" data-sheet="say" aria-label="${L('Say something')}">${ICONS.say}</button>`;
  const undo = host && S.canUndo ? `<button class="btn" data-do="undo">${L('Undo')}</button>` : '';
  const hole = live() && h.online && m && h.hole[m.id], made = hole && !hidden && !h.p[m.id].folded ? L(Cards.best([...hole, ...h.cards]).name) + ' · ' : '';
  const showB = h?.online && h.phase === 'done' && m && h.p[m.id] && !h.shown.includes(m.id) ? `<button class="btn" data-do="show">${L('Show my cards')}</button>` : '';
  const stack = (p, line) => {
    const own = hole && p.id === m.id;
    return `<div class="mystack">${own ? `<button class="myhand ${h.p[m.id].folded ? 'folded' : ''}" data-do="peek" aria-label="${hidden ? L('Show my cards to me') : L('Hide my cards')}">${hole.map((c) => (hidden ? '<i class="card back"></i>' : card(c))).join('')}</button>` : pile(p.stack, 3, 7)}<div><strong>${main(p.stack)}${sub(p.stack)}</strong><span>${own ? made : ''}${line}${p.topup ? ' · ' + L('{n} after this hand', { n: signed(p.topup) }) : ''}</span></div>${undo}${showB}${m ? say : ''}</div>`;
  };

  if (S.ended) { T.innerHTML = `<div class="acts"><button class="big sun" data-sheet="results">${L('See final results')}</button>${host ? `<button class="big foldb" data-do="resume">${L('Resume game')}</button>` : ''}</div>`; return; }
  if (h?.phase === 'showdown') {
    if (!m) { T.innerHTML = `<h3>${L('Showdown. The players are choosing the winner.')}</h3>`; return; }
    const ready = picks.every((p) => p.length), solo = picks.length === 1 ? picks[0] : null;
    T.innerHTML = `<div class="pots">${h.pots.map((p, i) => `<h3>${h.pots.length > 1 ? (i ? L('Side pot {i}', { i: h.pots.length > 2 ? i : '' }) : L('Main pot')) : L('Who won')} <b>${fmt(p.amount)}</b></h3><div class="pick">${p.eligible.map((id) => `<button data-pick="${i}" data-id="${id}" aria-pressed="${picks[i].includes(id)}" ${p.eligible.length === 1 ? 'disabled' : ''}>${avatar(P(id).avatar)}${esc(P(id).name)}</button>`).join('')}</div>`).join('')}</div>
      <div class="tags">${HANDS.map((t) => `<button data-tag="${t}" aria-pressed="${t === tag}">${L(t)}</button>`).join('')}</div>
      <div class="acts">${undo}<button class="big hot" data-do="award" ${ready ? '' : 'disabled'}>${!ready ? L('Tap the winner') : solo ? (solo.length > 1 ? L('Split the pot') : L('Push it to {name}', { name: esc(P(solo[0]).name) })) : L('Push the pots')}<small>${ready ? L('Everyone will see this') : L('Tap two or more to split')}</small></button></div>`;
    return;
  }
  if (h?.phase === 'runout') { T.innerHTML = m ? stack(m, L('Showdown')) : `<h3>${L('Showdown')}</h3>`; return; }
  if (!live()) {
    if (!m) { T.innerHTML = `<div class="acts"><button class="big hot" data-do="joinnow">${L('Join this table')}</button></div>`; return; }
    const few = S.players.filter((p) => !p.gone).length < 2;
    T.innerHTML = stack(m, m.out ? L('Sitting out') : h?.result.delta[m.id] ? L('{n} last hand', { n: signed(h.result.delta[m.id]) }) : L('Your stack')) + `<div class="acts">
      ${m.out ? `<button class="big sun" data-do="in">${L('Deal me in')}</button>` : S.settings.rebuys ? `<button class="big ${m.stack ? 'foldb' : 'sun'}" data-do="rebuy">${sure ? L('Tap again to add') : L('Add a buy-in')}<small>+${short(S.settings.start)}</small></button>` : ''}
      ${few ? `<button class="big hot" data-sheet="invite">${L('Invite players')}</button>` : `<button class="big hot" data-do="deal" ${S.canDeal ? '' : 'disabled'}>${h ? L('Deal next hand') : L('Deal first hand')}${S.canDeal ? '' : `<small>${L('Needs two players with chips')}</small>`}</button>`}</div>`;
    return;
  }
  if (!who) {
    const line = l ? L('Waiting for {name}', { name: esc(turnP.name) }) : '';
    if (!m) { T.innerHTML = `<h3>${line}</h3><div class="acts" style="margin-top:12px"><button class="big hot" data-do="joinnow">${L('Join this table')}</button></div>`; return; }
    const hp = h.p[m.id];
    T.innerHTML = stack(m, !hp ? L("You're in from the next hand") : hp.folded ? L('You folded') : m.stack ? L('Your stack') : L("You're all in")) + `<div class="acts">${l.pid !== m.id ? `<button class="big foldb" data-do="nudge">${L('Nudge')}<small>${esc(turnP.name)}</small></button>${host ? `<button class="big foldb" data-do="actfor">${L('Act for')}<small>${esc(turnP.name)}</small></button>` : ''}` : ''}</div>`;
    return;
  }
  const p = P(who), forOther = who !== m.id;
  if (bet === null) {
    T.innerHTML = stack(p, forOther ? L("{name}'s chips. You're acting for them", { name: esc(p.name) }) : l.toCall ? L('{n} to call', { n: fmt(l.toCall) }) : L('Your turn')) + `<div class="acts">
      ${l.canCheck ? '' : `<button class="big foldb" data-do="fold">${L('Fold')}</button>`}
      ${l.canCheck ? `<button class="big pale" data-do="check">${L('Check')}</button>` : `<button class="big ${l.callIsAllIn ? 'hot' : 'pale'}" data-do="call">${l.callIsAllIn ? L('All in') : L('Call')}<small>${fmt(l.toCall)}</small></button>`}
      ${l.canRaise ? `<button class="big sun" data-do="openbet">${h.current ? L('Raise') : L('Bet')}</button>` : ''}</div>`;
    return;
  }
  const rack = DENOMS.filter(([d]) => d <= l.maxTo).slice(0, 5).reverse();
  T.innerHTML = `<div class="amount"><button data-step="-1" aria-label="${L('Less')}">−</button><input id="amt" inputmode="numeric" aria-label="${h.current ? L('Raise to') : L('Bet')}" autocomplete="off"><button data-step="1" aria-label="${L('More')}">+</button></div>
    <div class="rack">${rack.map(([d, c]) => `<button data-chip="${d}" aria-label="${L('Add {n}', { n: d })}">${chip(c, chipFace(d))}</button>`).join('')}</div>
    <input type="range" id="slide" aria-label="${L('Amount')}" min="${l.minTo}" max="${l.maxTo}" step="1">
    <div class="quick"><button data-to="min">${L('Min')}</button><button data-to="half">${L('½ pot')}</button><button data-to="pot">${L('Pot')}</button><button data-to="max">${L('All in')}</button></div>
    <div class="acts"><button class="big foldb" data-do="closebet" style="flex:.6">${L('Back')}</button><button class="big sun" id="go" data-do="raise"></button></div>`;
  showBet();
}
function setBet(n, l = S.hand.legal) { bet = Math.max(l.minTo, Math.min(l.maxTo, Math.round(n) || 0)); showBet(); }
function showBet(typing) {
  const l = S.hand.legal, ok = bet >= l.minTo && bet <= l.maxTo;
  if (!typing) $('#amt').value = main(bet);
  $('#slide').value = bet;
  $('#go').disabled = !ok;
  $('#go').className = 'big ' + (bet === l.maxTo ? 'hot' : 'sun');
  $('#go').innerHTML = !ok ? L('{a} to {b}', { a: fmt(l.minTo), b: fmt(l.maxTo) }) : bet === l.maxTo ? `${L('All in')}<small>${fmt(bet)}</small>` : L(S.hand.current ? 'Raise to {n}' : 'Bet {n}', { n: fmt(bet) });
}
const { HANDS } = Cards;

$('#tray').addEventListener('input', (e) => {
  if (e.target.id === 'slide') { const l = S.hand.legal, v = +e.target.value, sb = S.settings.sb; setBet(v === l.maxTo || v === l.minTo ? v : Math.round(v / sb) * sb); if (Date.now() - (tray.s || 0) > 70) { tray.s = Date.now(); Sound.play('chip'); } }
  if (e.target.id === 'amt') { const v = Number(e.target.value.replace(/[^\d.]/g, '')) || 0; bet = Math.round(inUnit() === 'money' ? (v * S.settings.rateChips) / S.settings.rateMoney : v); showBet(true); }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || !S) return;
  const d = b.dataset, l = S.hand?.legal;
  if (b.id === 'b-unit' || d.unit) { const k = Object.keys(UNITS); setUnit(d.unit || k[(k.indexOf(unit) + 1) % 3]); return; }
  if (d.sheet) return sheet(d.sheet);
  if (b.id === 'b-sound') { b.innerHTML = Sound.toggle() ? ICONS.on : ICONS.off; toast(Sound.on ? L('Sound on. iPhones also need the ring switch on') : L('Sound off')); setTimeout(() => Sound.play('chips'), 60); return; }
  if (d.seat) { if (S.hand?.turn === d.seat && d.seat !== me?.id && mine()) send('nudge'); return; }
  if (d.pick) { const a = picks[d.pick], i = a.indexOf(d.id); i < 0 ? a.push(d.id) : a.splice(i, 1); Sound.play('chip'); return tray(); }
  if (d.tag) { const x = $('.tags').scrollLeft; tag = tag === d.tag ? '' : d.tag; tray(); $('.tags').scrollLeft = x; return; }
  if (d.chip) { setBet(bet + +d.chip); Sound.play('chip'); fly(b, $('#amt'), +d.chip, 1); return; }
  if (d.step) { Sound.play('chip'); return setBet(bet + d.step * S.settings.bb); }
  if (d.to) {
    const h = S.hand, pot = Object.values(h.p).reduce((s, p) => s + p.total, 0) + l.toCall;
    Sound.play(d.to === 'max' ? 'chips' : 'chip');
    return setBet({ min: l.minTo, max: l.maxTo, half: h.current + pot / 2, pot: h.current + pot }[d.to]);
  }
  if (!d.do) return;
  const act = (kind, to) => send('act', { kind, to, pid: l.pid });
  switch (d.do) {
    case 'fold': case 'check': case 'call': return act(d.do);
    case 'raise': return act('raise', bet);
    case 'openbet': bet = l.minTo; return render();
    case 'closebet': bet = null; return render();
    case 'peek': hidden = !hidden; Sound.play('card'); return render();
    case 'show': return send('show');
    case 'actfor': actingFor = l.pid; return tray();
    case 'rebuy': sure = !sure; tray(); return sure ? undefined : send('rebuy');
    case 'deal': case 'undo': case 'nudge': return send(d.do);
    case 'award': return send('award', { winners: picks, tag });
    case 'in': return send('out', { out: false });
    case 'resume': return send('end', { ended: false });
    case 'joinnow': es.close(); es = null; S = null; mode = 'join'; return home();
  }
});

function redraw() { const amount = bet; trayKey = ''; render(); if (amount !== null && $('#amt')) setBet(amount); if (sheetName) sheet(sheetName); }
function setUnit(u) { unit = u; store.set('unit', u); Sound.play('chip'); redraw(); }

// ---- sheets ----
const dlg = $('#sheet');
let confirmFor = '';
function sheet(name) {
  sheetName = name;
  const m = mine(), host = isHost(), top = dlg.scrollTop, seats = S.players.filter((p) => !p.gone);
  const title = { invite: L('Bring players in'), results: S.ended ? L('Final results') : L('Results'), table: L('Table'), cards: L('Cards on the table'), say: L('Say something') }[name];
  const url = `${lan}/?t=${S.code}`;
  const body = {
    invite: () => `<div class="qr">${qrSvg(url, L('QR code to join'))}</div><p class="link">${esc(url)}</p><p class="quiet">${L('Scan with the phone camera while on the same Wi-Fi, or open the address and enter code {code}.', { code: `<b>${S.code}</b>` })}</p>${host && !S.settings.online ? `<h3>${L('Someone without a phone?')}</h3><form id="addform"><input id="addname" maxlength="14" placeholder="${L('Their name')}" aria-label="${L('Their name')}" autocomplete="off"><button class="btn sun wide" style="margin-top:8px">${L('Add them. You tap their bets')}</button></form>` : ''}`,
    results: () => `${S.standings.map((r, i) => { const p = P(r.id); return `<div class="row">${avatar(p.avatar)}<div><b>${esc(p.name)}</b>${p.gone ? ' ' + L('(left)') : ''}<small>${L('{stack} chips from {buyin} bought. Won {w} of {h} hands', { stack: pts(r.stack), buyin: pts(r.buyin), w: r.wins, h: r.hands })}${r.best ? L(', biggest pot {n}', { n: pts(r.best) }) : ''}</small></div><div class="n ${r.net > 0 ? 'up' : r.net < 0 ? 'down' : ''}">${signOf(r.net)}${pts(Math.abs(r.net))}${rated() ? `<em class="worth">${signOf(r.net)}${money(Math.abs(r.net))}</em>` : ''}</div></div>`; }).join('')}
      <h3>${S.ended ? L('Settling up') : L('If you stopped now')}</h3>${S.settle.map((x) => `<div class="hist">${L(rated() ? '{a} owes {b} {n}' : '{a} owes {b} {n} chips', { a: esc(P(x.from).name), b: esc(P(x.to).name), n: `<b>${both(x.amount)}</b>` })}</div>`).join('') || `<p class="quiet">${L('Everyone is even.')}</p>`}
      <h3>${L('Hands played')}</h3>${[...S.history].reverse().map((r) => `<div class="hist"><b>${L('Hand {n}', { n: r.no })}${lang === 'zh' ? '：' : '.'}</b> ${esc(wonLine(r))}<small>${Object.entries(r.delta).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${esc(P(id).name)} ${signed(n)}`).join(lang === 'zh' ? '，' : ', ')}</small>${r.cards?.length || Object.keys(r.shown || {}).length ? `<div class="minis">${(r.cards || []).map((c) => card(c)).join('')}${Object.entries(r.shown || {}).map(([id, c]) => `<span>${esc(P(id).name)} ${c.map((x) => card(x)).join('')}</span>`).join('')}</div>` : ''}</div>`).join('') || `<p class="quiet">${L('The first hand will show up here.')}</p>`}
      ${host && !live() ? `<p><button class="btn ${S.ended ? 'sun' : 'hot'} wide" data-s="end">${S.ended ? L('Resume game') : L('Finish the game')}</button></p>` : ''}`,
    table: () => `${m ? `<div class="two"><button class="btn" data-s="${m.out ? 'in' : 'out'}">${m.out ? L('Deal me in') : L('Sit out next hand')}</button><button class="btn" data-s="leave">${confirmFor === 'leave' ? L('Tap again to leave') : L('Leave table')}</button></div>` : ''}
      ${m && !S.ended && (S.settings.rebuys || host) ? `<h3>${L('Add chips')}</h3><div class="two">${S.settings.rebuys ? `<button class="btn sun" data-s="rebuy">${confirmFor === 'rebuy' ? L('Tap again to add') : L('Add a buy-in')} +${short(S.settings.start)}</button>` : ''}${host ? `<button class="btn sun" data-s="chipsall">${confirmFor === 'chipsall' ? L('Tap again to add') : L('One for everyone')} +${short(S.settings.start)}</button>` : ''}</div><p class="quiet">${L('During a hand, the chips arrive when it ends.')}</p>` : ''}
      ${m && !host && !S.online.includes(S.hostId) ? `<p><button class="btn sun wide" data-s="host">${L('The host is away. Take over')}</button></p>` : ''}
      <h3>${L('Seats, clockwise')}</h3>${host ? `<p class="quiet">${L('Match this order to where people are sitting.')}</p>` : ''}${seats.map((p) => `<div class="row">${avatar(p.avatar)}<div><b>${esc(p.name)}</b><small>${[p.id === S.hostId && 'Host', p.id === S.button && 'Dealer', p.phoneless ? 'No phone' : !S.online.includes(p.id) && 'Disconnected', p.out && 'Sitting out'].filter(Boolean).map((x) => L(x)).join(lang === 'zh' ? '，' : ', ') || L('Playing')}${p.topup ? ' · ' + L('{n} after this hand', { n: signed(p.topup) }) : ''}</small></div><div class="n">${main(p.stack)}${sub(p.stack)}</div>${host ? `<div class="btns">${live() ? '' : `<button class="btn" data-s="up" data-p="${p.id}">${L('Up')}</button><button class="btn" data-s="down" data-p="${p.id}">${L('Down')}</button><button class="btn" data-s="button" data-p="${p.id}">${L('Dealer')}</button>`}<button class="btn" data-s="give" data-p="${p.id}">${L('Chips')}</button>${p.id !== m.id ? `${p.phoneless ? '' : `<button class="btn" data-s="host" data-p="${p.id}">${L('Host')}</button>`}<button class="btn" data-s="leave" data-p="${p.id}">${confirmFor === p.id ? L('Sure?') : L('Remove')}</button>` : ''}</div>` : ''}</div>${giving === p.id ? `<form id="giveform"><input id="giveamt" inputmode="text" aria-label="${L('Chips to add')}" value="${S.settings.start}"><p class="quiet">${L('Adds to their stack and buy-in. Use a minus to take chips back.')}</p><button class="btn sun wide">${L('Give to {name}', { name: esc(p.name) })}</button></form>` : ''}`).join('')}
      ${rated() ? `<h3>${L('Show amounts as')}</h3><div class="three">${Object.keys(UNITS).map((k) => `<button class="btn ${k === unit ? 'sun' : ''}" data-unit="${k}" aria-pressed="${k === unit}">${UNITS[k]()}</button>`).join('')}</div>` : ''}
      ${host ? `<h3>${L('Who deals')}</h3><div class="two">${[['live', 'Real cards'], ['online', 'Deal cards online']].map(([k, n]) => `<button class="btn ${(k === 'online') === !!S.settings.online ? 'sun' : ''}" data-s="${k}" aria-pressed="${(k === 'online') === !!S.settings.online}">${L(n)}</button>`).join('')}</div><p class="quiet">${L('Changes start with the next hand.')}</p>` : ''}
      ${host ? `<h3>${L('Blinds and buy-in')}</h3><form id="setform"><div class="two">${[['sb', 'Small blind'], ['bb', 'Big blind'], ['ante', 'Ante'], ['start', 'Starting stack']].map(([k, n]) => `<label>${L(n)}<input id="s-${k}" inputmode="numeric" value="${S.settings[k]}"></label>`).join('')}</div><label class="tick"><input type="checkbox" id="s-rebuys" ${S.settings.rebuys ? 'checked' : ''}>${L('Players can rebuy themselves')}</label>${rateHtml('s', S.settings)}<button class="btn sun wide">${L('Save')}</button><p class="quiet">${L('Blind changes start with the next hand.')}</p></form>` : ''}
      <h3>${L('Language')}</h3><div class="two">${[['en', 'English'], ['zh', '中文']].map(([k, n]) => `<button class="btn ${k === lang ? 'sun' : ''}" data-lang="${k}" aria-pressed="${k === lang}">${n}</button>`).join('')}</div>`,
    cards: () => {
      const h = S.hand, lim = h && !h.online ? BOARD[h.street] : 0, c = h?.cards || [], full = c.length >= lim;
      if (!lim) return `<p class="quiet">${L('You can enter cards once the flop is dealt.')}</p>`;
      return `<div class="slots">${[0, 1, 2, 3, 4].map((i) => (c[i] ? `<button data-rm="${i}" aria-label="${L('Remove {n}', { n: cardName(c[i]) })}">${card(c[i])}</button>` : `<i class="card ${i < lim ? 'back' : 'empty'}"></i>`)).join('')}</div>
        <p class="quiet">${full ? L('All set. Tap a card to take it back.') : L('Tap a number, then a suit. Everyone sees it at once.')}</p>
        <div class="ranks">${[...Cards.RANKS].reverse().map((r) => `<button class="btn ${r === pickR ? 'sun' : ''}" data-rank="${r}" aria-pressed="${r === pickR}" ${full ? 'disabled' : ''}>${rankName(r)}</button>`).join('')}</div>
        <div class="suits">${[...Cards.SUITS].map((s) => `<button class="btn ${/[hd]/.test(s) ? 'red' : ''}" data-suit="${s}" aria-label="${cardName((pickR || ' ') + s)}" ${full || !pickR || c.includes(pickR + s) ? 'disabled' : ''}>${suit(s)}</button>`).join('')}</div>`;
    },
    say: () => `<div class="saylist">${SAYINGS.map((s, i) => `<button class="btn" data-say="${i}">${L(s)}</button>`).join('')}</div>`,
  }[name]();
  dlg.innerHTML = `<div class="in"><div class="head"><h2>${title}</h2><button class="btn" data-s="close">${L('Close')}</button></div>${body}</div>`;
  if (!dlg.open) dlg.showModal(); else dlg.scrollTop = top;
}
let giving = null;
// Forget the sheet at once: the close event fires late, and a table update in between would reopen it.
const closed = () => { sheetName = ''; pickR = ''; giving = null; confirmFor = ''; };
const closeSheet = () => { closed(); dlg.close(); };
dlg.addEventListener('cancel', closed);
dlg.addEventListener('close', () => { if (!dlg.open) closed(); });
dlg.addEventListener('click', async (e) => {
  if (e.target === dlg) return closeSheet();
  const b = e.target.closest('button'); if (!b) return;
  const { s, p, say } = b.dataset;
  const { rank, suit: su, rm } = b.dataset, H = S.hand;
  if (rank) { pickR = rank; Sound.play('chip'); return sheet('cards'); }
  if (rm) return send('card', { no: H.no, index: +rm });
  if (su) {
    const last = H.cards.length + 1 >= BOARD[H.street], c = pickR + su;
    pickR = '';
    if (await send('card', { no: H.no, card: c }) && last) closeSheet(); else if (sheetName) sheet('cards');
    return;
  }
  if (say) { closeSheet(); return send('say', { n: +say }); }
  if (!s) return;
  if (s === 'close') return closeSheet();
  if (s === 'give') { giving = giving === p ? null : p; return sheet('table'); }
  if (s === 'leave') { const k = p || 'leave'; if (confirmFor !== k) { confirmFor = k; return sheet('table'); } confirmFor = ''; if (await send('leave', p ? { pid: p } : {})) { if (!p) closeSheet(); } else sheet('table'); return; }
  if (s === 'rebuy' || s === 'chipsall') { const go = confirmFor === s; confirmFor = go ? '' : s; sheet('table'); return go ? send(s) : undefined; }
  if (s === 'out' || s === 'in') return send('out', { out: s === 'out' });
  if (s === 'live' || s === 'online') return send('settings', { settings: { online: s === 'online' } });
  if (s === 'end') { closeSheet(); return send('end', { ended: !S.ended }); }
  if (s === 'up' || s === 'down') return send('move', { pid: p, dir: s === 'up' ? -1 : 1 });
  if (s === 'button') return send('button', { pid: p });
  if (s === 'host') return send('host', { pid: p || me.id });
});
dlg.addEventListener('submit', async (e) => {
  e.preventDefault();
  document.activeElement?.blur();
  const n = (id) => Number($(id).value.replace(/[, ]/g, '').replace('−', '-'));
  if (e.target.id === 'addform' && await send('addseat', { name: $('#addname').value })) { toast(L('Added')); sheet('invite'); }
  if (e.target.id === 'giveform') { const pid = giving, amount = n('#giveamt'); if (await send('chips', { pid, amount })) { giving = null; sheet('table'); } }
  if (e.target.id === 'setform' && await send('settings', { settings: { sb: n('#s-sb'), bb: n('#s-bb'), ante: n('#s-ante'), start: n('#s-start'), rebuys: $('#s-rebuys').checked, ...readRate('s') } })) toast(L('Saved'));
});

// ---- motion ----
const mid = (el) => { const r = el?.getBoundingClientRect?.(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
const at = (x) => (x?.nodeType ? mid(x) : x);
const seatAt = (id) => mid($('.face', seatEls.get(id) || document.createElement('i')) || (id === me?.id ? $('#tray') : $('#pot')));
const potAt = () => mid($('#center'));
function snapshotPlaces() { const o = {}; document.querySelectorAll('[data-bet]').forEach((b) => { o[b.dataset.bet] = mid(b); }); return o; }
function fly(from, to, amount, count = Math.min(8, 2 + Math.floor(Math.log10(amount + 1) * 1.6)), delay = 0, html) {
  from = at(from); to = at(to);
  if (calm || !from || !to) return;
  const ds = DENOMS.filter(([d]) => d <= amount);
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.innerHTML = html || chip((ds[i % Math.min(3, ds.length)] || DENOMS[7])[1]);
    $('#fx').append(el);
    const j = () => (Math.random() - 0.5) * 22, mx = (from.x + to.x) / 2 + j(), my = Math.min(from.y, to.y) - 40 - Math.random() * 40, c = 13;
    const T = (x, y, r, s) => `translate(${x - c}px,${y - c}px) rotate(${r}deg) scale(${s})`;
    el.animate([{ transform: T(from.x + j() / 2, from.y, 0, 1) }, { transform: T(mx, my, 200, 1.35), offset: 0.5 }, { transform: T(to.x + j() / 2, to.y + j() / 2, 380, 1) }], { duration: 520, delay: delay + i * 45, easing: 'cubic-bezier(.4,.1,.4,1)', fill: 'both' }).onfinish = () => el.remove();
  }
}
function rain(n = 70) {
  if (calm) return;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div'), x = Math.random() * innerWidth;
    el.innerHTML = chip(DENOMS[i % 8][1]);
    $('#fx').append(el);
    el.animate([{ transform: `translate(${x}px,-60px) rotate(0)` }, { transform: `translate(${x + (Math.random() - 0.5) * 160}px,${innerHeight + 60}px) rotate(${Math.random() * 900}deg)` }], { duration: 1400 + Math.random() * 1500, delay: Math.random() * 900, easing: 'cubic-bezier(.4,0,.9,.7)', fill: 'both' }).onfinish = () => el.remove();
  }
}
const queue = [];
let showing = false;
function splash(big, small, cls = '', ms = 1500) { if (queue.length > 1) queue.shift(); queue.push([big, small, cls, ms]); if (!showing) next(); }
function next() {
  const q = queue.shift(); if (!q) { showing = false; return; }
  showing = true;
  const el = $('#splash');
  el.className = q[2]; el.style.setProperty('--d', q[3] + 'ms');
  el.innerHTML = `<div><strong>${esc(q[0])}</strong><span>${esc(q[1])}</span></div>`;
  void el.offsetWidth; el.classList.add('go');
  setTimeout(() => { el.className = ''; next(); }, q[3]);
}
const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };
const bubble = (id, text) => { const a = seatAt(id), el = document.createElement('div'); if (!a) return; el.className = 'say'; el.textContent = text; $('#fx').append(el); el.style.cssText = `left:${Math.max(70, Math.min(innerWidth - 70, a.x))}px;top:${Math.max(60, a.y - 34)}px`; setTimeout(() => el.remove(), 2600); };
const pulse = (el, c, ms = 600) => { if (!el) return; el.classList.remove(c); void el.offsetWidth; el.classList.add(c); setTimeout(() => el.classList.remove(c), ms); };
const myTurn = () => { if (S.hand?.turn && S.hand.turn === me?.id) { Sound.play('turn', 0.35); buzz([60, 40, 60]); } };

function play(e, origins) {
  switch (e.type) {
    case 'deal': {
      const from = seatAt(e.button);
      [...e.order, ...e.order].forEach((id, i) => fly(from, seatAt(id), 1, 1, i * 90, '<i class="cardback" style="display:block"></i>'));
      Sound.play('deal');
      for (const [id, n] of e.posts) if (n) { fly(seatAt(id), $(`[data-bet="${id}"]`), n, 2, 500); }
      Sound.play('chips', 0.6); myTurn(); break;
    }
    case 'act': {
      if (e.kind === 'fold') { Sound.play('fold'); fly(seatAt(e.pid), potAt(), 1, 2, 0, '<i class="cardback" style="display:block"></i>'); }
      else if (e.kind === 'check') { Sound.play('check'); pulse(seatEls.get(e.pid), 'boom'); buzz(20); }
      else {
        fly(seatAt(e.pid), $(`[data-bet="${e.pid}"]`) || potAt(), e.amount);
        if (e.allIn) { Sound.play('allin'); splash(L('All in!'), L('{name} pushes {n}', { name: P(e.pid).name, n: fmt(e.amount) }), '', 1700); setTimeout(() => pulse($('#game'), 'quake'), 650); pulse(seatEls.get(e.pid), 'boom'); buzz([40, 60, 200]); }
        else Sound.play('chips');
      }
      pulse($('#pot'), 'bump', 350); myTurn(); break;
    }
    case 'sweep': for (const [id, n] of e.from) fly(origins?.[id] || seatAt(id), potAt(), n, 4, 420); Sound.play('chips', 0.55); break;
    case 'refund': fly(potAt(), seatAt(e.pid), e.amount, 3, 300); break;
    case 'reveal': if (!showing) splash(L('Showdown'), L('Cards face up'), 'calm', 1000); Sound.play('nudge', 0.2); break;
    case 'card': if (e.card) Sound.play('card'); break;
    case 'show': Sound.play('card'); bubble(e.pid, L('Look at these!')); break;
    case 'street': if (S.hand?.online) { Sound.play('card'); if (e.street === 'flop') { Sound.play('card', 0.12); Sound.play('card', 0.24); } myTurn(); break; } splash(L(STREET[e.street]), e.street === 'flop' ? L('Deal three cards') : L('Deal one card'), 'calm', 1300); Sound.play('card', 0.5); if (e.street === 'flop') { Sound.play('card', 0.65); Sound.play('card', 0.8); } break;
    case 'showdown': splash(L('Showdown'), !e.missing ? L('Show your hands') : e.missing === 5 || e.missing === 3 ? L('Deal all five cards, then show your hands') : e.missing === 1 ? L('Deal the river, then show your hands') : L('Deal the turn and river, then show your hands'), 'sunny', 1700); Sound.play('nudge', 0.3); break;
    case 'win': {
      const ids = Object.keys(e.won), i = ids.includes(me?.id);
      ids.forEach((id) => fly(potAt(), seatAt(id), e.won[id], 10, 250));
      if (e.showdown || i) splash(e.tag ? L(e.tag) : ids.length > 1 ? L('Split pot') : i ? L('You win!') : L('{name} wins', { name: P(ids[0]).name }), ids.map((id) => L('{name} takes {n}', { name: P(id).name, n: fmt(e.won[id]) })).join(lang === 'zh' ? '，' : ', '), 'sunny', 2100);
      if (i) { Sound.play('win'); rain(e.showdown ? 70 : 25); buzz([80, 50, 80, 50, 200]); }
      else if (S.hand?.result?.delta[me?.id] < 0 && e.showdown) Sound.play('lose');
      else Sound.play('cascade');
      for (const id of e.busted) splash(L('Busted'), L('{name} is out of chips', { name: P(id).name }), '', 1500);
      break;
    }
    case 'topup': Sound.play('chip'); toast(L('{name}: {n} after this hand', { name: P(e.pid).name, n: signed(e.amount) })); break;
    case 'chips': Sound.play('chips'); fly(potAt(), seatAt(e.pid), Math.abs(e.amount), 6); toast(L(e.amount > 0 ? '{name} bought {n}' : '{name} gave back {n}', { name: P(e.pid).name, n: fmt(Math.abs(e.amount)) })); break;
    case 'join': case 'claim': Sound.play('pop'); toast(L(e.type === 'join' ? '{name} sat down' : '{name} is back', { name: P(e.pid).name })); break;
    case 'leave': if (e.pid !== me?.id) toast(L('{name} left', { name: P(e.pid).name })); break;
    case 'host': toast(L('{name} is the host now', { name: P(e.pid).name })); break;
    case 'undo': Sound.play('undo'); toast(L('The host undid the last move')); break;
    case 'settings': toast('online' in e ? (e.online ? L('The app deals from the next hand') : L('Real cards from the next hand')) : L('Blinds are {sb}/{bb}', { sb: fmt(S.settings.sb), bb: fmt(S.settings.bb) })); break;
    case 'nudge': if (e.pid === me?.id) { Sound.play('nudge'); buzz([100, 60, 100, 60, 100]); pulse($('#game'), 'quake'); } bubble(e.pid, e.pid === me?.id ? L('{name}: your turn!', { name: P(e.by).name }) : L('Wake up!')); break;
    case 'say': Sound.play('pop'); bubble(e.pid, L(SAYINGS[e.n])); break;
    case 'end': { const w = S.standings[0], tied = S.standings.filter((r) => r.net === w.net); splash(!w.net ? L('All even') : tied.length > 1 ? L('{names} tie', { names: names(tied.map((r) => r.id)) }) : L('{name} wins the night', { name: P(w.id).name }), w.net ? L(rated() ? 'Up {n}' : 'Up {n} chips', { n: both(w.net) }) : L('Nobody owes anybody'), 'sunny', 3000); Sound.play('win'); rain(120); setTimeout(() => S?.ended && sheet('results'), 3000); break; }
  }
}

// ---- start ----
$('#b-invite').innerHTML = ICONS.invite; $('#b-results').innerHTML = ICONS.results; $('#b-table').innerHTML = ICONS.table; $('#b-sound').innerHTML = Sound.on ? ICONS.on : ICONS.off;
function labels() {
  [['invite', 'Invite players'], ['results', 'Results'], ['table', 'Table and seats'], ['sound', 'Sound']].forEach(([k, n]) => $('#b-' + k).setAttribute('aria-label', L(n)));
  $('#offline').textContent = L('Reconnecting to the table…'); $('#tray').setAttribute('aria-label', L('Your actions'));
}
labels();
document.addEventListener('click', (e) => { // each phone picks its own language
  const b = e.target.closest('[data-lang]'); if (!b) return;
  setLang(b.dataset.lang || (lang === 'zh' ? 'en' : 'zh'));
  try { localStorage.setItem('lang', lang); } catch {}
  labels();
  if (!$('#home').hidden) {
    const typed = [...document.querySelectorAll('#entry input, #entry select')].map((x) => [x.id, x.value, x.checked]);
    home();
    for (const [id, v, c] of typed) { const x = document.getElementById(id); x.value = v; x.checked = c; }
    return;
  }
  redraw();
});
new ResizeObserver(() => { if (S && !$('#game').hidden) render(); }).observe($('#room'));
if (/^(localhost|127\.|\[?::1)/.test(location.hostname)) fetch('/api/info').then((r) => r.json()).then((j) => { lan = j.lan; }).catch(() => {});
code = (new URLSearchParams(location.search).get('t') || '').toUpperCase().slice(0, 4) || null;
me = code && store.get('seat:' + code);
if (code && me) enter(); else { mode = code ? 'join' : 'start'; home(); }
