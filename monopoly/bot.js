// Computer players, and the autopilot for people who lose their connection.
const E = require('./engine');
const { GROUPS, SPACES, groupOf, unmortgageCost } = require('./public/board.js');
const robot = (p) => p && !p.out && (p.bot || p.auto);

// What a player's holdings feel worth, if `owner(pos)` says who has what.
function feel(owner, id, g) {
  let sum = 0;
  for (const k in g.props) {
    if (owner(+k) !== id) continue;
    const set = groupOf(+k), n = set.filter((i) => owner(i) === id).length, type = SPACES[k].type;
    const m = type === 'city' ? (n === set.length ? 2.4 : n > 1 ? 1.25 : 1) : 1 + (n - 1) * 0.2;
    sum += SPACES[k].price * m * (g.props[k].mort ? 0.6 : 1);
  }
  return sum;
}
function gainFor(g, t, id) {
  const now = (i) => g.props[i]?.owner;
  const then = (i) => (t.give.props.includes(i) ? t.to : t.get.props.includes(i) ? t.from : now(i));
  const other = t.from === id ? t.to : t.from, sign = t.from === id ? 1 : -1;
  const cash = sign * (t.get.cash - t.give.cash) + sign * 40 * (t.get.cards - t.give.cards);
  if (E.P(g, id).cash + cash < 30 && cash < 0) return -1;
  return cash + feel(then, id, g) - feel(now, id, g) - 0.45 * Math.max(0, feel(then, other, g) - feel(now, other, g));
}
const likes = (g, t, id) => gainFor(g, t, id) > 15;

function offerTrade(g, p) { // look for the one missing piece of a colour group
  for (let gi = 7; gi >= 0; gi--) {
    const set = groupOf(SPACES.findIndex((s) => s.g === gi)), miss = set.filter((i) => g.props[i]?.owner !== p.id);
    if (miss.length !== 1 || !g.props[miss[0]] || E.built(g, miss[0])) continue;
    const want = miss[0], q = g.props[want].owner;
    if (g.turnNo < (p.asked[want] || 0)) continue;
    p.asked[want] = g.turnNo + E.alive(g).length * 4;
    const spare = E.owns(g, p.id).filter((i) => !set.includes(i) && !E.built(g, i) && !E.fullSet(g, i));
    for (const extra of [[], ...spare.map((i) => [i])]) for (let cash = 0; cash <= p.cash - 100; cash += 50) {
      const t = { from: p.id, to: q, give: { cash, props: extra, cards: 0 }, get: { cash: 0, props: [want], cards: 0 } };
      if (!likes(g, t, p.id)) break;
      if (likes(g, t, q)) { E.propose(g, p.id, q, t.give, t.get); return true; }
    }
  }
  return false;
}
function improve(g, p) { // one house, one repaid mortgage or one trade offer
  const props = E.owns(g, p.id), spare = p.cash - 180;
  const site = props.filter((i) => SPACES[i].type === 'city' && !E.whyNotBuild(g, i) && E.houseCost(g, i) <= spare)
    .sort((a, b) => (g.props[b].houses < 3) - (g.props[a].houses < 3) || SPACES[b].price - SPACES[a].price)[0];
  if (site !== undefined) { E.build(g, p.id, site); return true; }
  const back = props.filter((i) => g.props[i].mort && unmortgageCost(i) <= spare - 150).sort((a, b) => E.fullSet(g, b) - E.fullSet(g, a))[0];
  if (back !== undefined) { E.unmortgage(g, p.id, back); return true; }
  return p.bot && !p.auto && offerTrade(g, p);
}
function playItem(g, p) {
  if (g.usedItem === g.turnNo || p.jail) return false;
  const go = (item, target) => { E.useItem(g, p.id, item, target); return true; };
  const rentFor = (i) => (g.props[i] && g.props[i].owner !== p.id ? E.rentAt(g, i) : 0);
  for (const item of new Set(p.items)) {
    const list = E.targets(g, p.id, item);
    if (item === 'shield' && !p.shield) return go(item);
    if (item === 'wreck' && list.length) return go(item, list.sort((a, b) => E.rentAt(g, b) - E.rentAt(g, a))[0]);
    if (item === 'boost' && list.length) { const best = list.sort((a, b) => E.rentAt(g, b) - E.rentAt(g, a))[0]; if (E.rentAt(g, best) >= 25) return go(item, best); }
    if (item === 'slow' && list.length) return go(item, list.sort((a, b) => E.worth(g, b) - E.worth(g, a))[0]);
    if (item === 'block') { const spot = list.filter((i) => g.props[i]?.owner === p.id && E.rentAt(g, i) >= 50 && (i - p.pos + 40) % 40 > 12).sort((a, b) => E.rentAt(g, b) - E.rentAt(g, a))[0]; if (spot !== undefined) return go(item, spot); }
    if (item === 'remote') { // step onto something worth having, or past trouble ahead
      const at = (n) => (p.pos + n) % 40, good = list.filter((n) => SPACES[at(n)].price && !g.props[at(n)] && p.cash - E.priceOf(g, at(n)) > 80)
        .sort((a, b) => groupOf(at(b)).filter((i) => g.props[i]?.owner === p.id).length - groupOf(at(a)).filter((i) => g.props[i]?.owner === p.id).length || SPACES[at(b)].price - SPACES[at(a)].price)[0];
      if (good) return go(item, good);
      if ([...Array(12).keys()].some((n) => rentFor(at(n + 1)) > p.cash / 2)) { const safe = list.sort((a, b) => rentFor(at(a)) - rentFor(at(b)))[0]; if (rentFor(at(safe)) < 60) return go(item, safe); }
    }
  }
  return false;
}
function raise(g, p) {
  const props = E.owns(g, p.id), free = props.filter((i) => !g.props[i].mort && !E.built(g, i)).sort((a, b) => SPACES[a].price - SPACES[b].price);
  const easy = free.find((i) => !(SPACES[i].type === 'city' && E.fullSet(g, i)));
  if (easy !== undefined) return E.mortgage(g, p.id, easy);
  const top = props.filter((i) => g.props[i].houses).sort((a, b) => g.props[b].houses - g.props[a].houses || SPACES[a].price - SPACES[b].price)[0];
  if (top !== undefined) return E.sell(g, p.id, top);
  if (free.length) return E.mortgage(g, p.id, free[0]);
  E.bankrupt(g, p.id);
}
function limit(g, p, pos) { // the most it would bid
  const set = groupOf(pos), have = set.filter((i) => g.props[i]?.owner === p.id).length;
  const rival = E.alive(g).some((q) => q !== p && set.every((i) => i === pos || g.props[i]?.owner === q.id));
  return Math.min(p.cash - 40, SPACES[pos].price * (have === set.length - 1 ? 1.7 : rival ? 1.3 : have ? 1.05 : 0.8));
}
const bidders = (g) => g.auction.in.filter((id) => id !== g.auction.leader && robot(E.P(g, id)));
const asked = (g) => (g.auction ? null : g.trades.find((t) => E.P(g, t.to).bot));

const waiting = (g) => g.phase === 'play' && (g.auction ? bidders(g).length > 0 : !!asked(g) || robot(E.P(g, E.actor(g))));

function act(g) { // makes one move for one robot
  if (!waiting(g)) return false;
  if (g.auction) {
    const ids = bidders(g), id = ids[E.R.int(ids.length)], a = g.auction, next = a.bid + (a.bid ? 10 * (1 + E.R.int(3)) : 10);
    if (next <= limit(g, E.P(g, id), a.pos)) E.bid(g, id, next); else E.pass(g, id);
    return true;
  }
  const t = asked(g);
  if (t) {
    let ok = likes(g, t, t.to);
    if (ok) try { E.answer(g, t.to, t.id, true); } catch (e) { if (!(e instanceof E.Refusal)) throw e; ok = false; }
    if (!ok) E.answer(g, t.to, t.id, false);
    return true;
  }
  const p = E.P(g, E.actor(g));
  if (g.debts.length) raise(g, p);
  else if (g.stage === 'buy') {
    const left = p.cash - E.priceOf(g, p.pos), finishes = groupOf(p.pos).every((i) => i === p.pos || g.props[i]?.owner === p.id);
    if (left >= (finishes ? 0 : 80)) E.buy(g, p.id); else E.decline(g, p.id);
  } else if (g.stage === 'end') {
    const hop = E.canFly(g, p.id) && p.cash > 400 && [5, 15, 25, 35].find((i) => !g.props[i]);
    if (hop) E.fly(g, p.id, hop); else E.endTurn(g, p.id);
  }
  else if (p.jail) {
    const quiet = Object.values(g.props).filter((o) => o.houses && o.owner !== p.id).length > 4; // jail is safer late on
    if (!quiet && p.cards.length) E.leaveJail(g, p.id, 'card'); else if (!quiet && p.cash > 350) E.leaveJail(g, p.id, 'pay'); else E.roll(g, p.id);
  } else if (!improve(g, p) && !playItem(g, p)) E.roll(g, p.id);
  return true;
}
module.exports = { act, waiting, robot };
