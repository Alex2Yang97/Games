// Rules of the table. Pure state changes: no network, no clock-dependent logic.
// Two ways to play. Real cards: the app tracks chips, players may enter the board, people name the winners.
// Online: the app also shuffles, deals and compares hands (phase 'runout' turns the last cards over one step at a time).
const { randomInt } = require('crypto');
const { DECK, HANDS, isCard, best } = require('./public/cards.js');
const STREETS = ['preflop', 'flop', 'turn', 'river'];
const BOARD = { preflop: 0, flop: 3, turn: 4, river: 5 };
const CURRENCIES = ['$', '¥', '€', '£'];
const UNDO_LIMIT = 40;

class Refusal extends Error {}
const need = (ok, msg) => { if (!ok) throw new Refusal(msg); };
const int = (v, lo, hi, what) => {
  const n = Number(v);
  need(Number.isInteger(n) && n >= lo && n <= hi, `${what} must be a whole number from ${lo.toLocaleString('en-US')} to ${hi.toLocaleString('en-US')}`);
  return n;
};
const cleanName = (v) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 14);
  need(s, 'Enter a name');
  return s;
};

function cleanSettings(s) {
  const out = {
    start: int(s.start, 2, 10000000, 'Starting stack'),
    sb: int(s.sb, 1, 1000000, 'Small blind'),
    bb: int(s.bb, 1, 1000000, 'Big blind'),
    ante: int(s.ante ?? 0, 0, 1000000, 'Ante'),
    rebuys: !!s.rebuys,
    online: !!s.online,
    // rateChips points are worth rateMoney. 0 means no money value is shown.
    rateChips: int(s.rateChips ?? 100, 1, 10000000, 'Points'),
    rateMoney: Math.round(Number(s.rateMoney ?? 0) * 100) / 100,
    currency: CURRENCIES.includes(s.currency) ? s.currency : '$',
  };
  need(out.rateMoney >= 0 && out.rateMoney <= 1000000, 'The money value must be from 0 to 1,000,000');
  need(out.bb >= out.sb, 'The big blind must be at least the small blind');
  return out;
}

function createTable(code, name, settings) {
  return {
    code, name: String(name || 'Poker night').trim().slice(0, 24) || 'Poker night', settings: cleanSettings(settings),
    players: [], hostId: null, button: null, nextButton: null, handNo: 0, hand: null,
    history: [], events: [], eventSeq: 0, step: 0, ended: false, undo: [],
  };
}

function emit(t, type, data = {}) {
  t.events.push({ id: ++t.eventSeq, type, ...data });
  if (t.events.length > 40) t.events.splice(0, t.events.length - 40);
}

const seat = (t, id) => t.players.find((p) => p.id === id);
const seated = (t) => t.players.filter((p) => !p.gone);
const ready = (t) => t.players.filter((p) => !p.gone && !p.out && p.stack > 0);
const running = (t) => !!t.hand && t.hand.phase !== 'done';
const live = (h) => h.order.filter((id) => !h.p[id].folded);
const inPlay = (t, id) => running(t) && t.hand.p[id] && !t.hand.p[id].folded;

function addPlayer(t, id, name, avatar, phoneless = false) {
  need(seated(t).length < 10, 'The table is full (10 seats)');
  need(!phoneless || !t.settings.online, 'Everyone needs their own phone when the app deals');
  name = cleanName(name);
  need(!seated(t).some((p) => p.name.toLowerCase() === name.toLowerCase()), `${name} is already at the table. Add an initial`);
  const p = { id, name, avatar: (Number(avatar) | 0) % 10, stack: t.settings.start, buyin: t.settings.start, out: false, gone: false, phoneless };
  t.players.push(p);
  t.hostId ??= id;
  emit(t, 'join', { pid: id });
  return p;
}

// ---- undo ----
const dealt = (t) => running(t) && !!t.hand.online;
function remember(t) {
  if (dealt(t)) return; // cards have been seen, so an online hand can't be rewound
  t.undo.push(JSON.stringify({
    hand: t.hand, handNo: t.handNo, button: t.button, nextButton: t.nextButton, hist: t.history.length,
    chips: t.players.map((p) => [p.id, p.stack, p.buyin, p.topup]),
  }));
  if (t.undo.length > UNDO_LIMIT) t.undo.shift();
}
function undo(t) {
  need(t.undo.length, 'Nothing to undo');
  const s = JSON.parse(t.undo.pop());
  if (s.hand && t.hand?.no === s.hand.no && t.hand.cards) s.hand.cards = t.hand.cards.slice(0, BOARD[s.hand.street]); // keep the board people entered
  t.hand = s.hand; t.handNo = s.handNo; t.button = s.button; t.nextButton = s.nextButton;
  t.history.length = Math.min(t.history.length, s.hist);
  for (const [id, stack, buyin, topup] of s.chips) Object.assign(seat(t, id), { stack, buyin, topup: topup || 0 });
  t.step++;
  emit(t, 'undo');
}

// ---- a hand ----
function put(t, id, amount, countsAsBet = true) {
  const p = seat(t, id), h = t.hand.p[id], n = Math.min(amount, p.stack);
  p.stack -= n; h.total += n;
  if (countsAsBet) h.bet += n;
  return n;
}

function shuffled() {
  const d = [...DECK];
  for (let i = d.length - 1; i > 0; i--) { const j = randomInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

function startHand(t, deck) { // cards come off the end of the deck; tests pass their own
  need(!t.ended, 'The game is finished. The host can resume it');
  need(!running(t), 'Finish this hand first');
  const able = ready(t);
  need(able.length >= 2, 'Two players with chips are needed');
  const { settings } = t;
  need(!settings.online || !able.some((p) => p.phoneless), 'Everyone needs their own phone when the app deals');
  if (settings.online) t.undo = []; else remember(t);
  const all = t.players, from = all.findIndex((p) => p.id === t.button);
  let btn = able.find((p) => p.id === t.nextButton);
  for (let i = 1; !btn; i++) {
    const c = all[(from + i + all.length) % all.length];
    if (able.includes(c)) btn = c;
  }
  t.button = btn.id; t.nextButton = null; t.handNo++;
  const k = able.indexOf(btn);
  const order = able.map((_, i) => able[(k + 1 + i) % able.length].id); // left of the button first, button last
  const heads = order.length === 2;
  const sb = heads ? order[1] : order[0], bb = heads ? order[0] : order[1];
  t.hand = {
    no: t.handNo, street: 'preflop', phase: 'bet', order, button: btn.id, sb, bb, turn: null,
    current: settings.bb, minRaise: settings.bb, bigBlind: settings.bb, pots: [], result: null, cards: [],
    before: Object.fromEntries(order.map((id) => [id, seat(t, id).stack])),
    p: Object.fromEntries(order.map((id) => [id, { bet: 0, total: 0, folded: false, acted: false, last: '' }])),
  };
  if (settings.online) {
    const d = deck ? [...deck] : shuffled();
    const first = order.map(() => d.pop()), second = order.map(() => d.pop());
    Object.assign(t.hand, { online: true, shown: [], hole: Object.fromEntries(order.map((id, i) => [id, [first[i], second[i]]])), deck: d });
  }
  if (settings.ante) for (const id of order) put(t, id, settings.ante, false);
  t.hand.p[sb].last = 'Small blind'; t.hand.p[bb].last = 'Big blind';
  const s = put(t, sb, settings.sb), b = put(t, bb, settings.bb);
  t.step++;
  emit(t, 'deal', { no: t.handNo, order, button: btn.id, posts: [[sb, s], [bb, b]] });
  advance(t, bb);
}

const othersCanAct = (t, id) => live(t.hand).some((o) => o !== id && seat(t, o).stack > 0);
// What this player must match. If nobody else can bet, it's only the largest live bet.
function target(t, id) {
  const h = t.hand;
  return othersCanAct(t, id) ? h.current : Math.max(0, ...live(h).filter((o) => o !== id).map((o) => h.p[o].bet));
}
function mustAct(t, id) {
  const h = t.hand, me = h.p[id];
  if (me.folded || seat(t, id).stack === 0) return false;
  if (me.bet < target(t, id)) return true;
  return othersCanAct(t, id) && !me.acted;
}

function legal(t) {
  const h = t.hand;
  if (!h || h.phase !== 'bet' || !h.turn) return null;
  const id = h.turn, me = h.p[id], { stack } = seat(t, id);
  const toCall = Math.min(stack, Math.max(0, target(t, id) - me.bet));
  const maxTo = me.bet + stack;
  // A short all-in does not reopen raising to someone who has already acted.
  const reopened = !me.acted || h.current - me.bet >= h.minRaise;
  return {
    pid: id, toCall, canCheck: toCall === 0, callIsAllIn: toCall > 0 && toCall === stack,
    canRaise: stack > toCall && maxTo > h.current && reopened && othersCanAct(t, id),
    minTo: Math.min(h.current + h.minRaise, maxTo), maxTo,
  };
}

function act(t, id, kind, to) {
  const l = legal(t);
  need(l && l.pid === id, "It isn't that player's turn");
  const h = t.hand, me = h.p[id];
  let amount = 0;
  if (kind === 'check') need(l.canCheck, 'There is a bet to call');
  else if (kind === 'call') need(!l.canCheck, 'There is nothing to call');
  else if (kind === 'raise') {
    need(l.canRaise, "You can't raise here");
    to = Number(to);
    need(Number.isInteger(to) && to >= l.minTo && to <= l.maxTo, `Choose from ${l.minTo} to ${l.maxTo}`);
  } else need(kind === 'fold', 'Unknown action');

  remember(t);
  const opening = h.current === 0;
  if (kind === 'fold') { me.folded = true; me.last = 'Fold'; }
  if (kind === 'check') me.last = 'Check';
  if (kind === 'call') { amount = put(t, id, l.toCall); me.last = 'Call'; }
  if (kind === 'raise') {
    amount = put(t, id, to - me.bet);
    h.minRaise = Math.max(h.minRaise, to - h.current);
    h.current = to;
    me.last = opening ? 'Bet' : 'Raise';
  }
  me.acted = true;
  const allIn = amount > 0 && seat(t, id).stack === 0;
  if (allIn) me.last = 'All in';
  t.step++;
  emit(t, 'act', { pid: id, kind: kind === 'raise' && opening ? 'bet' : kind, amount, to: me.bet, allIn });
  advance(t, id);
}

function advance(t, after) {
  const h = t.hand, alive = live(h);
  if (alive.length === 1) return closeBetting(t, true);
  const start = h.order.indexOf(after);
  for (let i = 1; i <= h.order.length; i++) {
    const id = h.order[(start + i) % h.order.length];
    if (mustAct(t, id)) { h.turn = id; return; }
  }
  closeBetting(t, false);
}

function returnUncalled(t) {
  const h = t.hand, by = [...h.order].sort((a, b) => h.p[b].total - h.p[a].total);
  const extra = h.p[by[0]].total - h.p[by[1]].total;
  if (extra <= 0) return;
  const me = h.p[by[0]];
  me.total -= extra; me.bet = Math.max(0, me.bet - extra);
  seat(t, by[0]).stack += extra;
  emit(t, 'refund', { pid: by[0], amount: extra });
}

function closeBetting(t, foldedOut) {
  const h = t.hand;
  h.turn = null;
  returnUncalled(t);
  const sweep = h.order.filter((id) => h.p[id].bet > 0).map((id) => [id, h.p[id].bet]);
  for (const id of h.order) { h.p[id].bet = 0; h.p[id].acted = false; }
  h.current = 0; h.minRaise = h.bigBlind;
  if (sweep.length) emit(t, 'sweep', { from: sweep });
  if (foldedOut) return finish(t, buildPots(h).map((p) => ({ ...p, winners: live(h) })), '');
  for (const id of h.order) if (!h.p[id].folded && seat(t, id).stack > 0) h.p[id].last = '';

  const i = STREETS.indexOf(h.street);
  const bettors = live(h).filter((id) => seat(t, id).stack > 0).length;
  if (i < 3 && bettors >= 2) {
    nextStreet(t);
    return advance(t, h.order[h.order.length - 1]);
  }
  h.pots = buildPots(h);
  if (h.online) {
    h.phase = 'runout'; h.shown = live(h);
    emit(t, 'reveal');
    return;
  }
  h.phase = 'showdown';
  emit(t, 'showdown', { missing: 3 - i, street: h.street });
  h.street = 'river';
}

function nextStreet(t) {
  const h = t.hand;
  h.street = STREETS[STREETS.indexOf(h.street) + 1];
  if (h.online) while (h.cards.length < BOARD[h.street]) h.cards.push(h.deck.pop());
  emit(t, 'street', { street: h.street });
}

// Online, once betting is over: turn over the next street, or settle when the board is complete.
function runout(t) {
  const h = t.hand;
  need(h?.phase === 'runout', 'There is no pot to award');
  if (h.cards.length < 5) { nextStreet(t); t.step++; return; }
  const made = Object.fromEntries(live(h).map((id) => [id, best([...h.hole[id], ...h.cards])]));
  const pots = h.pots.map((pot) => {
    const top = Math.max(...pot.eligible.map((id) => made[id].score));
    return { ...pot, winners: pot.eligible.filter((id) => made[id].score === top) };
  });
  const names = new Set(pots.flatMap((p) => p.winners).map((id) => made[id].name));
  finish(t, pots, names.size === 1 ? [...names][0] : '');
}
function show(t, id) {
  const h = t.hand;
  need(h?.online && h.phase === 'done' && h.hole[id], 'You can show your cards after the hand');
  if (h.shown.includes(id)) return;
  h.shown.push(id);
  noteCards(t);
  emit(t, 'show', { pid: id });
}

// Real cards: anyone at the table can enter the board so every screen shows it.
function boardCard(t, no, card, index) {
  const h = t.hand;
  need(h && h.no === no, 'The table just moved on. Look again');
  need(!h.online, 'The app deals the cards in this game');
  h.cards ??= [];
  if (card) {
    need(isCard(card), 'Unknown card');
    need(!h.cards.includes(card), 'That card is already on the table');
    need(h.cards.length < BOARD[h.street], 'All the cards for this round are in');
    h.cards.push(card);
  } else {
    need(h.cards[index], 'Unknown card');
    h.cards.splice(index, 1);
  }
  noteCards(t);
  emit(t, 'card', { card: card || null });
}
function noteCards(t) { // keep the finished hand's record in step
  const h = t.hand, r = t.history[t.history.length - 1];
  if (h.phase !== 'done' || r?.no !== h.no) return;
  h.result = r;
  r.cards = [...h.cards];
  if (h.online) r.shown = Object.fromEntries(h.shown.map((id) => [id, h.hole[id]]));
}

function buildPots(h) {
  const alive = live(h), pots = [];
  const levels = [...new Set(alive.map((id) => h.p[id].total))].filter((n) => n > 0).sort((a, b) => a - b);
  let floor = 0;
  levels.forEach((top, i) => {
    const last = i === levels.length - 1;
    const amount = h.order.reduce((s, id) => s + Math.max(0, (last ? h.p[id].total : Math.min(h.p[id].total, top)) - floor), 0);
    const eligible = alive.filter((id) => h.p[id].total >= top);
    const prev = pots[pots.length - 1];
    if (prev && prev.eligible.length === eligible.length) prev.amount += amount;
    else if (amount) pots.push({ amount, eligible });
    floor = top;
  });
  return pots;
}

function award(t, choices, tag) {
  const h = t.hand;
  need(h && h.phase === 'showdown', 'There is no pot to award');
  const pots = h.pots.map((pot, i) => {
    if (pot.eligible.length === 1) return { ...pot, winners: pot.eligible };
    const w = [...new Set(Array.isArray(choices?.[i]) ? choices[i] : [])];
    need(w.length, 'Pick a winner for every pot');
    need(w.every((id) => pot.eligible.includes(id)), "That player isn't in this pot");
    return { ...pot, winners: w };
  });
  remember(t);
  finish(t, pots, HANDS.includes(tag) ? tag : '');
}

function finish(t, pots, tag) {
  const h = t.hand, won = {};
  for (const pot of pots) {
    const w = h.order.filter((id) => pot.winners.includes(id)); // odd chips go left of the button first
    const each = Math.floor(pot.amount / w.length), odd = pot.amount % w.length;
    w.forEach((id, i) => { won[id] = (won[id] || 0) + each + (i < odd ? 1 : 0); });
  }
  for (const id in won) seat(t, id).stack += won[id];
  const showdown = h.phase === 'showdown' || h.phase === 'runout';
  h.pots = pots; h.phase = 'done'; h.turn = null;
  h.result = {
    no: h.no, pot: pots.reduce((s, p) => s + p.amount, 0), won, tag, showdown,
    delta: Object.fromEntries(h.order.map((id) => [id, seat(t, id).stack - h.before[id]])),
  };
  t.history.push(h.result);
  noteCards(t);
  t.step++;
  emit(t, 'win', { won, tag, showdown, busted: h.order.filter((id) => seat(t, id).stack === 0) });
  for (const p of t.players) if (p.topup) { p.stack += p.topup; p.buyin += p.topup; p.topup = 0; } // chips bought during the hand
}

// ---- between hands ----
function giveChips(t, ids, amount) { // one player or a list. Stacks can't change mid-hand, so chips for someone in it wait in `topup`
  const list = [].concat(ids).map((id) => seat(t, id)), waits = (p) => running(t) && !!t.hand.p[p.id];
  need(list.length && list.every(Boolean), 'No such player');
  need(Number.isInteger(amount) && amount !== 0 && Math.abs(amount) <= 10000000, 'Enter a whole number of chips');
  for (const p of list) {
    need(!waits(p) || (p.topup || 0) + amount >= 0, 'Wait until this hand is over');
    need(waits(p) || p.stack + amount >= 0, `${p.name} only has ${p.stack}`);
  }
  remember(t);
  for (const p of list) {
    if (waits(p)) p.topup = (p.topup || 0) + amount; else { p.stack += amount; p.buyin += amount; }
    emit(t, waits(p) ? 'topup' : 'chips', { pid: p.id, amount });
  }
  if (!running(t)) t.step++; // mid-hand, don't interrupt whoever is choosing a bet
}

function leave(t, id) {
  const p = seat(t, id);
  need(p && !p.gone, 'No such player');
  need(!inPlay(t, id), `${p.name} is still in this hand. Fold or finish it first`);
  p.gone = true; p.topup = 0;
  if (t.hostId === id) t.hostId = (seated(t).find((o) => !o.phoneless) || seated(t)[0])?.id ?? null;
  emit(t, 'leave', { pid: id });
}

function moveSeat(t, id, dir) {
  need(!running(t), 'Change seats between hands');
  const s = seated(t), i = s.findIndex((p) => p.id === id);
  need(i >= 0 && s.length > 1, 'No such player');
  const j = (i + (dir < 0 ? -1 : 1) + s.length) % s.length;
  const [moved] = s.splice(i, 1);
  s.splice(j, 0, moved);
  t.players = [...s, ...t.players.filter((p) => p.gone)];
}

function setSettings(t, s) {
  const next = cleanSettings({ ...t.settings, ...s });
  need(!next.online || !seated(t).some((p) => p.phoneless), 'Everyone needs their own phone when the app deals');
  t.settings = next;
  if (t.handNo === 0) for (const p of t.players) p.stack = p.buyin = t.settings.start;
}

function standings(t) {
  return t.players.map((p) => {
    const stack = p.stack + (running(t) ? t.hand.p[p.id]?.total || 0 : 0);
    const wins = t.history.filter((h) => h.won[p.id]);
    return { id: p.id, stack, buyin: p.buyin, net: stack - p.buyin, wins: wins.length, hands: t.history.filter((h) => p.id in h.delta).length, best: Math.max(0, ...wins.map((h) => h.won[p.id])) };
  }).sort((a, b) => b.net - a.net);
}

function settle(rows) {
  const up = rows.filter((r) => r.net > 0).map((r) => ({ id: r.id, n: r.net }));
  const down = rows.filter((r) => r.net < 0).map((r) => ({ id: r.id, n: -r.net })).sort((a, b) => b.n - a.n);
  const out = [];
  for (const d of down) while (d.n > 0 && up.length) {
    const n = Math.min(d.n, up[0].n);
    out.push({ from: d.id, to: up[0].id, amount: n });
    d.n -= n; up[0].n -= n;
    if (!up[0].n) up.shift();
  }
  return out;
}

// What one phone may see. In an online hand that is its own cards and any that have been shown; never the deck.
function view(t, viewer) {
  const h = t.hand, rows = standings(t);
  const hole = h?.online ? Object.fromEntries(h.order.filter((id) => id === viewer || h.shown.includes(id)).map((id) => [id, h.hole[id]])) : undefined;
  return {
    code: t.code, name: t.name, settings: t.settings, hostId: t.hostId, button: t.nextButton || t.button, handNo: t.handNo, step: t.step, ended: t.ended,
    players: t.players.map(({ key, ...p }) => p), canUndo: t.undo.length > 0, canDeal: ready(t).length >= 2 && !running(t) && !t.ended,
    hand: h && { ...h, before: undefined, deck: undefined, hole, legal: legal(t), pots: h.phase === 'bet' ? (h.order.some((id) => !h.p[id].folded && seat(t, id).stack === 0) ? buildPots(h) : []) : h.pots },
    history: t.history.slice(-80), standings: rows, settle: settle(rows), events: t.events,
  };
}

module.exports = { runout, show, boardCard, inPlay, dealt, Refusal, need, cleanName, createTable, addPlayer, startHand, act, award, undo, giveChips, leave, moveSeat, setSettings, legal, buildPots, standings, settle, view, emit, seat, seated, running, HANDS };
