// The rules. Plain functions that change a game object; no network, no timers.
const crypto = require('crypto');
const { GROUPS, SPACES, CARDS, groupOf, ITEMS, MAX_ITEMS, EVENTS, START_PAY, BAIL, FLIGHT, unmortgageCost } = require('./public/board.js');

class Refusal extends Error { constructor(code, v) { super(code); this.v = v; } } // code is a phrase key in public/i18n.js
const need = (ok, code, v) => { if (!ok) throw new Refusal(code, v); };
const R = { die: () => crypto.randomInt(6) + 1, int: (n) => crypto.randomInt(n) }; // tests replace these
const shuffled = (n) => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = R.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const MAX = 8, AUCTION_MS = 20000, BID_MS = 9000;
const P = (g, id) => g.players.find((p) => p.id === id);
const alive = (g) => g.players.filter((p) => !p.out);
const emit = (g, k, v = {}) => { g.log.push({ n: ++g.seq, k, ...v }); if (g.log.length > 80) g.log.splice(0, g.log.length - 80); };

// ---- lobby ----
const SETTINGS = { cash: [1000, 1500, 2000, 3000], rounds: [0, 15, 30, 50], auction: [true, false], jackpot: [true, false], items: [true, false], events: [true, false] };
function createGame(code, settings) {
  const g = { code, hostId: null, phase: 'lobby', settings: { cash: 1500, rounds: 0, auction: true, jackpot: true, items: true, events: true }, players: [], log: [], seq: 0, step: 0 };
  setSettings(g, settings || {});
  return g;
}
function setSettings(g, s) {
  need(g.phase === 'lobby', 'e.started');
  for (const k in SETTINGS) if (k in s) { need(SETTINGS[k].includes(s[k]), 'e.bad'); g.settings[k] = s[k]; }
}
function addPlayer(g, id, name, avatar, bot = false) {
  need(g.phase === 'lobby', 'e.started');
  need(g.players.length < MAX, 'e.full');
  name = String(name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 14);
  need(name, 'e.name');
  need(!g.players.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'e.taken');
  const used = new Set(g.players.map((p) => p.avatar));
  if (!Number.isInteger(avatar) || avatar < 0 || avatar > 9 || used.has(avatar)) avatar = [...Array(10).keys()].find((a) => !used.has(a));
  const p = { id, name, avatar, bot };
  g.players.push(p);
  if (!bot) g.hostId ??= id;
  emit(g, 'join', { p: id });
  return p;
}
function removePlayer(g, id) { // lobby only; in a game people resign
  need(g.phase === 'lobby', 'e.started');
  g.players = g.players.filter((p) => p.id !== id);
  if (g.hostId === id) g.hostId = g.players.find((p) => !p.bot)?.id ?? null;
}
function start(g) {
  need(g.phase === 'lobby', 'e.started');
  need(g.players.length >= 2, 'e.two');
  for (let i = g.players.length - 1; i > 0; i--) { const j = R.int(i + 1); [g.players[i], g.players[j]] = [g.players[j], g.players[i]]; }
  for (const p of g.players) Object.assign(p, { cash: g.settings.cash, pos: 0, jail: 0, cards: [], out: false, outNo: 0, auto: false, asked: {}, items: [], shield: false, slow: false });
  Object.assign(g, { phase: 'play', props: {}, turn: g.players[0].id, turnNo: 1, round: 1, stage: 'roll', dice: null, doubles: 0, again: false,
    auction: null, debts: [], trades: [], tradeNo: 0, pot: 0, decks: { chance: shuffled(CARDS.chance.length), fate: shuffled(CARDS.fate.length) }, winner: null, blocks: [], boosts: {}, event: null, usedItem: 0, flew: 0 });
  emit(g, 'start');
  for (const p of g.players) giveItem(g, p);
  emit(g, 'turn', { p: g.turn });
}
function upgrade(g) { // games saved before items and events existed keep their old rules
  g.settings = { items: false, events: false, ...g.settings };
  if (g.phase === 'lobby') return g;
  for (const p of g.players) { p.items ??= []; p.shield ??= false; p.slow ??= false; }
  g.blocks ??= []; g.boosts ??= {}; g.event ??= null; g.usedItem ??= 0; g.flew ??= 0;
  return g;
}
function rematch(g) {
  need(g.phase === 'over', 'e.now');
  g.phase = 'lobby'; g.step++;
}

// ---- looking things up ----
const owns = (g, id) => Object.keys(g.props).map(Number).filter((i) => g.props[i].owner === id);
const fullSet = (g, pos) => groupOf(pos).every((i) => g.props[i]?.owner === g.props[pos]?.owner);
const built = (g, pos) => SPACES[pos].type === 'city' && groupOf(pos).some((i) => g.props[i]?.houses);
function worth(g, id) {
  return owns(g, id).reduce((s, i) => s + SPACES[i].price / (g.props[i].mort ? 2 : 1) + (g.props[i].houses ? g.props[i].houses * GROUPS[SPACES[i].g][0] : 0), P(g, id).cash);
}
function rentAt(g, pos, dice = 7, mode) {
  const s = SPACES[pos], o = g.props[pos];
  if (!o || o.mort) return 0;
  const ev = g.event;
  if (s.type === 'air' && ev?.k === 'strike') return 0;
  const m = (g.boosts[pos] >= g.round ? 2 : 1) * (ev?.k === 'boom' && s.g === ev.g ? 2 : 1);
  const count = groupOf(pos).filter((i) => g.props[i]?.owner === o.owner).length;
  if (s.type === 'air') return m * s.rent[count - 1] * (mode === 'near' ? 2 : 1);
  if (s.type === 'util') return m * dice * s.rent[count === 2 || mode === 'near' ? 1 : 0];
  return m * (o.houses ? s.rent[o.houses] : s.rent[0] * (fullSet(g, pos) ? 2 : 1));
}
const priceOf = (g, pos) => SPACES[pos].price * (g.event?.k === 'cheap' ? 0.8 : 1);
const houseCost = (g, pos) => GROUPS[SPACES[pos].g][0] / (g.event?.k === 'sale' ? 2 : 1);
const total = (g) => g.dice.reduce((a, b) => a + b, 0);
const actor = (g) => (g.phase !== 'play' ? null : g.debts[0]?.from ?? (g.stage === 'auction' ? null : g.turn)); // who everyone is waiting for

function playing(g, id) { need(g.phase === 'play', 'e.now'); const p = P(g, id); need(p && !p.out, 'e.out'); return p; }
function myTurn(g, id, ...stages) {
  const p = playing(g, id);
  need(!g.debts.length, 'e.debt');
  need(g.turn === id, 'e.turn');
  need(stages.includes(g.stage), 'e.now');
  return p;
}

// ---- money ----
function transfer(g, from, to, amount, why, pos) {
  from.cash -= amount;
  if (to) to.cash += amount; else if (g.settings.jackpot) g.pot += amount;
  emit(g, why, { p: from.id, q: to?.id, amt: amount, pos });
}
function charge(g, from, to, amount, why, pos, move) { // pays now, or leaves a debt to settle
  if (amount <= 0) return true;
  if (from.cash >= amount && !g.debts.some((d) => d.from === from.id)) { transfer(g, from, to, amount, why, pos); return true; }
  g.debts.push({ from: from.id, to: to?.id ?? null, amount, why, pos, move });
  emit(g, 'owe', { p: from.id, q: to?.id, amt: amount });
  return false;
}
function settle(g) {
  let d;
  while (g.phase === 'play' && (d = g.debts[0]) && P(g, d.from).cash >= d.amount) {
    g.debts.shift();
    const p = P(g, d.from);
    transfer(g, p, d.to && P(g, d.to), d.amount, d.why, d.pos);
    if (d.move) { p.jail = 0; walk(g, p, d.move); }
  }
}
const gain = (g, p, amount, k) => { p.cash += amount; emit(g, k, { p: p.id, amt: amount }); };

// ---- moving ----
function roll(g, id) {
  const p = myTurn(g, id, 'roll');
  g.step++; g.again = false;
  if (p.slow && !p.jail) {
    const a = R.die();
    p.slow = false; g.dice = [a]; g.doubles = 0;
    emit(g, 'slowroll', { p: id, a });
    return walk(g, p, a);
  }
  const a = R.die(), b = R.die(), dbl = a === b;
  g.dice = [a, b];
  emit(g, 'roll', { p: id, a, b });
  if (p.jail) {
    if (dbl) { p.jail = 0; emit(g, 'freed', { p: id }); return walk(g, p, a + b); }
    g.stage = 'end';
    if (p.jail < 3) { p.jail++; return emit(g, 'stay', { p: id }); }
    if (charge(g, p, null, BAIL, 'bail', undefined, a + b)) { p.jail = 0; walk(g, p, a + b); }
    return;
  }
  g.doubles = dbl ? g.doubles + 1 : 0;
  if (g.doubles === 3) { emit(g, 'three', { p: id }); return toJail(g, p); }
  g.again = dbl;
  walk(g, p, a + b);
}
function walk(g, p, steps) { // moving by dice: a roadblock on the way ends the move
  for (let k = 1; k <= steps; k++) {
    const at = (p.pos + k) % 40;
    if (!g.blocks.includes(at)) continue;
    g.blocks = g.blocks.filter((x) => x !== at); steps = k;
    emit(g, 'blocked', { p: p.id, pos: at });
  }
  advance(g, p, steps);
}
function toJail(g, p) {
  p.pos = 10; p.jail = 1; g.again = false; g.stage = 'end';
  emit(g, 'jail', { p: p.id });
}
function advance(g, p, steps, mode) {
  const from = p.pos;
  p.pos = (from + steps + 40) % 40;
  emit(g, 'move', { p: p.id, from, steps, pos: p.pos });
  if (steps > 0 && from + steps >= 40) { gain(g, p, START_PAY, 'pass'); giveItem(g, p); }
  land(g, p, mode);
}
function land(g, p, mode) {
  const s = SPACES[p.pos], o = g.props[p.pos];
  g.stage = g.again ? 'roll' : 'end';
  if (s.price) {
    if (!o) g.stage = 'buy';
    else if (o.owner === p.id) giveItem(g, p); // welcome home
    else {
      const rent = rentAt(g, p.pos, total(g), mode);
      if (rent && p.shield) { p.shield = false; emit(g, 'shielded', { p: p.id, amt: rent }); } else charge(g, p, P(g, o.owner), rent, 'rent', p.pos);
    }
  } else if (s.type === 'tax') charge(g, p, null, s.amount, 'tax', p.pos);
  else if (s.type === 'gojail') toJail(g, p);
  else if (s.type === 'park') { if (g.pot) { const n = g.pot; g.pot = 0; gain(g, p, n, 'jackpot'); } giveItem(g, p); }
  else if (CARDS[s.type]) draw(g, p, s.type);
}
function draw(g, p, deck) {
  const i = g.decks[deck].shift(), c = CARDS[deck][i];
  emit(g, 'card', { p: p.id, deck, i });
  if (c.free) p.cards.push(deck); else g.decks[deck].push(i); // a kept card leaves the deck until it is used
  if ('go' in c) advance(g, p, (c.go - p.pos + 40) % 40);
  else if (c.near) { let n = 1; while (SPACES[(p.pos + n) % 40].type !== c.near) n++; advance(g, p, n, 'near'); }
  else if (c.back) advance(g, p, -c.back);
  else if (c.jail) toJail(g, p);
  else if (c.cash > 0) gain(g, p, c.cash, 'got');
  else if (c.cash) charge(g, p, null, -c.cash, 'paid');
  else if (c.repair) charge(g, p, null, owns(g, p.id).reduce((s, x) => { const h = g.props[x].houses; return s + (h === 5 ? c.repair[1] : h * c.repair[0]); }, 0), 'paid');
  else if (c.each) for (const q of alive(g)) if (q !== p) c.each > 0 ? charge(g, q, p, c.each, 'gave') : charge(g, p, q, -c.each, 'gave');
}

// ---- items, flights and world events ----
function giveItem(g, p) {
  if (!g.settings.items || p.items.length >= MAX_ITEMS) return;
  const all = Object.keys(ITEMS), item = all[R.int(all.length)];
  p.items.push(item);
  emit(g, 'item', { p: p.id, item });
}
function targets(g, id, item) { // every choice the rules allow, so phones and robots agree with the server
  const spaces = (f) => SPACES.flatMap((s, i) => (f(i, s) ? [i] : []));
  if (item === 'remote') return [1, 2, 3, 4, 5, 6];
  if (item === 'block') return spaces((i) => i % 10 && !g.blocks.includes(i));
  if (item === 'wreck') return spaces((i) => { const o = g.props[i]; return o && o.owner !== id && o.houses && groupOf(i).every((k) => g.props[k].houses <= o.houses); });
  if (item === 'boost') return spaces((i) => g.props[i]?.owner === id && !g.props[i].mort && !(g.boosts[i] >= g.round));
  if (item === 'slow') return alive(g).filter((q) => q.id !== id && !q.slow).map((q) => q.id);
  return [];
}
function useItem(g, id, item, target) {
  const p = myTurn(g, id, 'roll', 'end');
  need(p.items.includes(item), 'e.noitem');
  need(g.usedItem !== g.turnNo, 'e.oneitem');
  if (item === 'remote') need(g.stage === 'roll' && !p.jail, 'e.remote');
  if (item === 'shield') need(!p.shield, 'e.shield');
  if (ITEMS[item].on) need(targets(g, id, item).includes(target), 'e.target');
  p.items.splice(p.items.indexOf(item), 1);
  g.usedItem = g.turnNo; g.step++;
  emit(g, 'use', { p: id, item, ...(ITEMS[item].on === 'space' ? { pos: target } : ITEMS[item].on === 'player' ? { q: target } : {}) });
  if (item === 'remote') { p.slow = false; g.dice = [target]; g.again = false; walk(g, p, target); }
  else if (item === 'block') g.blocks.push(target);
  else if (item === 'shield') p.shield = true;
  else if (item === 'wreck') g.props[target].houses--;
  else if (item === 'slow') P(g, target).slow = true;
  else if (item === 'boost') g.boosts[target] = g.round + 2;
}
const canFly = (g, id) => g.phase === 'play' && g.turn === id && ['roll', 'end'].includes(g.stage) && !g.debts.length && g.flew !== g.turnNo && !P(g, id).jail && SPACES[P(g, id).pos].type === 'air' && g.props[P(g, id).pos]?.owner === id;
function fly(g, id, pos) { // from an airport you own to any other airport
  const p = myTurn(g, id, 'roll', 'end');
  need(canFly(g, id), 'e.fly');
  need(SPACES[pos]?.type === 'air' && pos !== p.pos, 'e.target');
  need(p.cash >= FLIGHT, 'e.cash');
  g.flew = g.turnNo; g.step++;
  transfer(g, p, null, FLIGHT, 'flight', pos);
  g.dice ??= [1];
  advance(g, p, (pos - p.pos + 40) % 40);
}
function worldEvent(g) {
  if (g.event && g.round > g.event.until) g.event = null;
  if (!g.settings.events || g.round < 3 || g.round % 3) return;
  const all = Object.keys(EVENTS).filter((k) => k !== 'gifts' || g.settings.items), k = all[R.int(all.length)];
  const ev = { k, ...(k === 'boom' && { g: R.int(GROUPS.length) }) };
  if (EVENTS[k].lasts) g.event = { ...ev, until: g.round + EVENTS[k].lasts - 1 };
  emit(g, 'event', { e: k, g: ev.g });
  if (k === 'bonus') alive(g).forEach((p) => gain(g, p, 100, 'got'));
  if (k === 'gifts') alive(g).forEach((p) => giveItem(g, p));
  if (k === 'wealth') { const p = [...alive(g)].sort((a, b) => b.cash - a.cash)[0]; charge(g, p, null, Math.floor(p.cash / 10), 'tax'); }
}
function endNow(g) { // the host calls it a day: the richest player wins
  need(g.phase === 'play', 'e.now');
  g.step++; emit(g, 'ended');
  finish(g);
}
function returnCard(g, deck) { g.decks[deck].push(CARDS[deck].findIndex((c) => c.free)); }
function leaveJail(g, id, how) {
  const p = myTurn(g, id, 'roll');
  need(p.jail, 'e.now');
  if (how === 'card') { need(p.cards.length, 'e.now'); returnCard(g, p.cards.shift()); emit(g, 'usecard', { p: id }); }
  else { need(p.cash >= BAIL, 'e.cash'); transfer(g, p, null, BAIL, 'bail'); }
  p.jail = 0; g.step++;
}
function endTurn(g, id) { myTurn(g, id, 'end'); g.step++; nextTurn(g); }
function nextTurn(g) {
  const n = g.players.length, i = g.players.findIndex((p) => p.id === g.turn);
  let j = i;
  do j = (j + 1) % n; while (g.players[j].out);
  const wrapped = j <= i;
  if (wrapped && ++g.round > g.settings.rounds && g.settings.rounds) { g.round--; return finish(g); }
  Object.assign(g, { turn: g.players[j].id, stage: 'roll', doubles: 0, again: false });
  g.turnNo++;
  g.trades = g.trades.filter((t) => t.until > g.turnNo);
  if (wrapped) worldEvent(g);
  emit(g, 'turn', { p: g.turn });
}
function finish(g) {
  g.phase = 'over'; g.auction = null; g.debts = []; g.trades = [];
  g.winner = ranking(g)[0].id;
  emit(g, 'win', { p: g.winner });
}
const ranking = (g) => [...g.players].sort((a, b) => a.out - b.out || (a.out ? b.outNo - a.outNo : worth(g, b.id) - worth(g, a.id)));

// ---- buying ----
const afterBuy = (g) => { g.stage = g.again ? 'roll' : 'end'; };
function buy(g, id) {
  const p = myTurn(g, id, 'buy'), price = priceOf(g, p.pos);
  need(p.cash >= price, 'e.cash');
  p.cash -= price; g.props[p.pos] = { owner: id, houses: 0, mort: false };
  g.step++; emit(g, 'buy', { p: id, pos: p.pos, amt: price });
  afterBuy(g);
}
function decline(g, id) {
  const p = myTurn(g, id, 'buy');
  g.step++;
  emit(g, 'decline', { p: id, pos: p.pos });
  if (!g.settings.auction) return afterBuy(g);
  g.stage = 'auction';
  g.auction = { pos: p.pos, bid: 0, leader: null, in: alive(g).map((q) => q.id), ends: Date.now() + AUCTION_MS };
}
function bid(g, id, amount) {
  const p = playing(g, id), a = g.auction;
  need(a, 'e.now');
  need(a.in.includes(id), 'e.passed');
  need(Number.isInteger(amount) && amount >= a.bid + (a.bid ? 1 : 10), 'e.bid');
  need(p.cash >= amount, 'e.cash');
  a.bid = amount; a.leader = id; a.ends = Math.max(a.ends, Date.now() + BID_MS);
  emit(g, 'bid', { p: id, amt: amount });
  if (a.in.length === 1) closeAuction(g);
}
function pass(g, id) {
  playing(g, id);
  const a = g.auction;
  need(a && a.in.includes(id), 'e.now');
  need(a.leader !== id, 'e.leading');
  a.in = a.in.filter((x) => x !== id);
  if (!a.in.length || (a.in.length === 1 && a.leader)) closeAuction(g);
}
function closeAuction(g) {
  const a = g.auction;
  if (!a) return;
  g.auction = null; g.step++;
  if (a.leader) {
    P(g, a.leader).cash -= a.bid;
    g.props[a.pos] = { owner: a.leader, houses: 0, mort: false };
    emit(g, 'sold', { p: a.leader, pos: a.pos, amt: a.bid });
  } else emit(g, 'unsold', { pos: a.pos });
  afterBuy(g);
  if (P(g, g.turn).out) nextTurn(g);
}

// ---- houses and mortgages ----
function mine(g, id, pos) {
  const p = playing(g, id);
  need(g.props[pos]?.owner === id, 'e.notyours');
  need(!g.auction, 'e.auction');
  return p;
}
function whyNotBuild(g, pos) { // null when a house may go here
  const o = g.props[pos], set = groupOf(pos);
  if (SPACES[pos].type !== 'city' || !fullSet(g, pos)) return 'e.set';
  if (set.some((i) => g.props[i].mort)) return 'e.mortset';
  if (o.houses === 5) return 'e.maxed';
  if (set.some((i) => g.props[i].houses < o.houses)) return 'e.even';
  return P(g, o.owner).cash < houseCost(g, pos) ? 'e.cash' : null;
}
function build(g, id, pos) {
  const p = mine(g, id, pos);
  myTurn(g, id, 'roll', 'end');
  const no = whyNotBuild(g, pos);
  need(!no, no);
  const cost = houseCost(g, pos);
  p.cash -= cost; g.props[pos].houses++;
  emit(g, g.props[pos].houses === 5 ? 'hotel' : 'house', { p: id, pos, amt: cost });
}
function sell(g, id, pos) {
  const p = mine(g, id, pos), o = g.props[pos];
  need(o.houses, 'e.nohouse');
  need(groupOf(pos).every((i) => g.props[i].houses <= o.houses), 'e.evensell');
  o.houses--; p.cash += GROUPS[SPACES[pos].g][0] / 2;
  emit(g, 'sell', { p: id, pos, amt: GROUPS[SPACES[pos].g][0] / 2 });
  settle(g);
}
function mortgage(g, id, pos) {
  const p = mine(g, id, pos), o = g.props[pos];
  need(!o.mort, 'e.now'); need(!built(g, pos), 'e.housefirst');
  o.mort = true; p.cash += SPACES[pos].price / 2;
  emit(g, 'mort', { p: id, pos, amt: SPACES[pos].price / 2 });
  settle(g);
}
function unmortgage(g, id, pos) {
  const p = mine(g, id, pos), cost = unmortgageCost(pos);
  need(g.props[pos].mort, 'e.now'); need(!g.debts.some((d) => d.from === id), 'e.debt'); need(p.cash >= cost, 'e.cash');
  p.cash -= cost; g.props[pos].mort = false;
  emit(g, 'unmort', { p: id, pos, amt: cost });
}

// ---- trades: { cash, props: [pos], cards: n } on each side ----
function side(g, p, x) {
  x = Object(x);
  const cash = x.cash ?? 0, cards = x.cards ?? 0, props = [...new Set(Array.isArray(x.props) ? x.props : [])];
  need(Number.isInteger(cash) && cash >= 0 && Number.isInteger(cards) && cards >= 0, 'e.bad');
  need(cash <= p.cash, 'e.tradecash', { p: p.name });
  need(cards <= p.cards.length && props.every((i) => g.props[i]?.owner === p.id), 'e.tradegone');
  need(!props.some((i) => built(g, i)), 'e.tradehouse');
  return { cash, props, cards };
}
function propose(g, from, to, give, get) {
  const p = playing(g, from), q = playing(g, to);
  need(p !== q, 'e.bad');
  const t = { id: ++g.tradeNo, from, to, give: side(g, p, give), get: side(g, q, get), until: g.turnNo + alive(g).length + 1 };
  need([t.give, t.get].some((x) => x.cash || x.cards || x.props.length), 'e.empty');
  g.trades = [...g.trades.filter((x) => x.from !== from), t]; // one open offer each
  emit(g, 'offer', { p: from, q: to });
  return t;
}
function answer(g, id, tradeId, yes) {
  playing(g, id);
  const t = g.trades.find((x) => x.id === tradeId);
  need(t && (t.to === id || (t.from === id && !yes)), 'e.tradegone');
  if (!yes) { g.trades = g.trades.filter((x) => x !== t); return emit(g, t.from === id ? 'withdraw' : 'refuse', { p: id, q: t.from }); }
  need(!g.auction, 'e.auction');
  const p = P(g, t.from), q = P(g, t.to);
  side(g, p, t.give); side(g, q, t.get);
  p.cash += t.get.cash - t.give.cash; q.cash += t.give.cash - t.get.cash;
  t.give.props.forEach((i) => { g.props[i].owner = q.id; }); t.get.props.forEach((i) => { g.props[i].owner = p.id; });
  const a = p.cards.splice(0, t.give.cards), b = q.cards.splice(0, t.get.cards);
  p.cards.push(...b); q.cards.push(...a);
  g.trades = g.trades.filter((x) => x !== t);
  emit(g, 'trade', { p: p.id, q: q.id, give: t.give, get: t.get });
  settle(g);
}

// ---- going broke ----
function bankrupt(g, id) { playing(g, id); const d = g.debts.find((x) => x.from === id); need(d, 'e.now'); eliminate(g, id, d.to); }
function resign(g, id) { playing(g, id); eliminate(g, id, null); }
function eliminate(g, id, toId) {
  const p = P(g, id), to = toId && P(g, toId);
  for (const i of owns(g, id)) {
    const o = g.props[i];
    if (o.houses) { p.cash += (o.houses * GROUPS[SPACES[i].g][0]) / 2; o.houses = 0; }
    if (to) o.owner = to.id; else delete g.props[i];
  }
  if (to) { to.cash += p.cash; to.cards.push(...p.cards); } else p.cards.forEach((d) => returnCard(g, d));
  Object.assign(p, { cash: 0, cards: [], items: [], out: true, outNo: ++g.step, jail: 0 });
  emit(g, 'bust', { p: id, q: to?.id });
  g.debts = g.debts.filter((d) => d.from !== id).map((d) => (d.to === id ? { ...d, to: null } : d));
  g.trades = g.trades.filter((t) => t.from !== id && t.to !== id);
  if (alive(g).length === 1) return finish(g);
  const a = g.auction;
  if (a) {
    a.in = a.in.filter((x) => x !== id);
    if (a.leader === id) { a.leader = null; a.bid = 0; }
    if (!a.in.length || (a.in.length === 1 && a.leader)) closeAuction(g);
  } else if (g.turn === id) nextTurn(g);
  settle(g);
}

// What phones may see: everything but private keys and the order of the cards.
function view(g) {
  const { decks, ...v } = g;
  return { ...v, canFly: g.phase === 'play' && canFly(g, g.turn), rents: g.phase === 'play' ? Object.fromEntries(Object.keys(g.props).filter((i) => SPACES[i].type !== 'util').map((i) => [i, rentAt(g, +i)])) : {},
    players: g.players.map(({ key, asked, ...p }) => (g.phase === 'lobby' ? p : { ...p, worth: worth(g, p.id) })),
    auction: g.auction && { ...g.auction, left: Math.max(0, g.auction.ends - Date.now()) }, ranks: g.phase === 'over' ? ranking(g).map((p) => p.id) : null };
}

module.exports = { R, Refusal, need, MAX, P, alive, emit, createGame, setSettings, addPlayer, removePlayer, start, upgrade, rematch, priceOf, houseCost, giveItem, targets, useItem, canFly, fly, endNow, worldEvent, finish, owns, fullSet, built, worth, rentAt, actor, whyNotBuild,
  roll, leaveJail, endTurn, buy, decline, bid, pass, closeAuction, build, sell, mortgage, unmortgage, propose, answer, bankrupt, resign, ranking, view };
