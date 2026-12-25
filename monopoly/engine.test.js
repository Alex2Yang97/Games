const test = require('node:test'), A = require('node:assert');
const E = require('./engine'), Bot = require('./bot'), { SPACES, CARDS } = require('./public/board.js');
const die = E.R.die;
test.afterEach(() => { E.R.die = die; });
const dice = (...n) => { E.R.die = () => { A.ok(n.length, 'ran out of dice'); return n.shift(); }; };
function game(n = 2, settings = {}, bot = false) {
  const g = E.createGame('TEST', { items: false, events: false, ...settings });
  for (let i = 0; i < n; i++) E.addPlayer(g, 'abcdefgh'[i], 'P' + i, i, bot);
  E.start(g);
  g.players.sort((a, b) => (a.id < b.id ? -1 : 1)); g.turn = 'a';
  return g;
}
const own = (g, id, ...pos) => pos.forEach((i) => { g.props[i] = { owner: id, houses: 0, mort: false }; });
const stack = (g, deck, f) => { const i = CARDS[deck].findIndex(f); g.decks[deck] = [i, ...g.decks[deck].filter((x) => x !== i)]; };
const refused = (f, code) => A.throws(f, (e) => e instanceof E.Refusal && e.message === code);

test('buy, then rent; doubled for a full set, then by houses, nothing when mortgaged', () => {
  const g = game();
  dice(1, 2); E.roll(g, 'a'); A.equal(g.stage, 'buy'); E.buy(g, 'a'); A.equal(E.P(g, 'a').cash, 1440);
  E.endTurn(g, 'a'); dice(1, 2); E.roll(g, 'b');
  A.equal(E.P(g, 'b').cash, 1484); A.equal(E.P(g, 'a').cash, 1456);
  A.equal(E.rentAt(g, 3), 16); own(g, 'a', 1); A.equal(E.rentAt(g, 3), 32);
  g.props[3].houses = 5; A.equal(E.rentAt(g, 3), 1800); g.props[3].houses = 0; g.props[3].mort = true; A.equal(E.rentAt(g, 3), 0);
});
test('airports double per airport, utilities follow the dice', () => {
  const g = game(); own(g, 'a', 5, 15, 25);
  A.equal(E.rentAt(g, 5), 400); A.equal(E.rentAt(g, 5, 7, 'near'), 800);
  own(g, 'a', 12); A.equal(E.rentAt(g, 12, 9), 144); own(g, 'a', 28); A.equal(E.rentAt(g, 12, 9), 360);
});
test('passing Start pays 200, going back does not', () => {
  const g = game(); E.P(g, 'a').pos = 38; dice(1, 2); E.roll(g, 'a');
  A.equal(E.P(g, 'a').cash, 1700); A.equal(E.P(g, 'a').pos, 1);
  const h = game(); E.P(h, 'a').pos = 4; stack(h, 'chance', (c) => c.back); dice(1, 2); E.roll(h, 'a');
  A.equal(E.P(h, 'a').pos, 4); A.equal(E.P(h, 'a').cash, 1300, 'only the tax');
});
test('doubles roll again and the third goes to jail', () => {
  const g = game(); own(g, 'a', 5, 15); E.P(g, 'a').pos = 9;
  dice(3, 3, 5, 5, 1, 1); E.roll(g, 'a'); A.equal(g.stage, 'roll'); refused(() => E.endTurn(g, 'a'), 'e.now');
  own(g, 'a', 25); E.roll(g, 'a'); E.roll(g, 'a');
  A.equal(E.P(g, 'a').pos, 10); A.equal(E.P(g, 'a').jail, 1); A.equal(g.stage, 'end');
});
test('jail: three tries, then bail and move; doubles free you without another roll', () => {
  const g = game(); const p = E.P(g, 'a'); Object.assign(p, { pos: 10, jail: 1 }); own(g, 'a', 13, 14);
  for (let i = 0; i < 2; i++) { dice(1, 2); E.roll(g, 'a'); A.equal(p.pos, 10); g.turn = 'a'; g.stage = 'roll'; }
  dice(1, 2); E.roll(g, 'a'); A.equal(p.pos, 13); A.equal(p.jail, 0); A.equal(p.cash, 1450);
  Object.assign(p, { pos: 10, jail: 1 }); g.stage = 'roll'; dice(2, 2); E.roll(g, 'a'); A.equal(p.pos, 14); A.equal(g.stage, 'end');
});
test('forced bail with no money: raise it, then the move happens', () => {
  const g = game(); const p = E.P(g, 'a'); Object.assign(p, { pos: 10, jail: 3, cash: 10 }); own(g, 'a', 13, 39);
  dice(1, 2); E.roll(g, 'a'); A.equal(p.pos, 10); refused(() => E.endTurn(g, 'a'), 'e.debt');
  E.mortgage(g, 'a', 39); A.equal(p.pos, 13); A.equal(p.jail, 0); A.equal(p.cash, 160); A.equal(g.stage, 'end');
});
test('auction goes to the highest bidder; the leader cannot pass', () => {
  const g = game(3); dice(1, 2); E.roll(g, 'a'); E.decline(g, 'a');
  E.bid(g, 'b', 10); refused(() => E.bid(g, 'c', 10), 'e.bid'); refused(() => E.pass(g, 'b'), 'e.leading'); refused(() => E.bid(g, 'c', 9999), 'e.cash');
  E.bid(g, 'c', 25); E.pass(g, 'a'); refused(() => E.bid(g, 'a', 30), 'e.passed'); E.pass(g, 'b');
  A.equal(g.props[3].owner, 'c'); A.equal(E.P(g, 'c').cash, 1475); A.equal(g.stage, 'end');
});
test('houses go up and come down evenly, and block mortgages and trades', () => {
  const g = game(); own(g, 'a', 1); refused(() => E.build(g, 'a', 1), 'e.set');
  own(g, 'a', 3); E.build(g, 'a', 1); refused(() => E.build(g, 'a', 1), 'e.even'); E.build(g, 'a', 3); E.build(g, 'a', 1);
  refused(() => E.sell(g, 'a', 3), 'e.evensell'); refused(() => E.mortgage(g, 'a', 3), 'e.housefirst');
  refused(() => E.propose(g, 'a', 'b', { props: [3] }, {}), 'e.tradehouse');
  E.sell(g, 'a', 1); A.equal(E.P(g, 'a').cash, 1375);
  refused(() => E.build(g, 'b', 1), 'e.notyours');
});
test('trades swap everything and are checked again when accepted', () => {
  const g = game(); own(g, 'a', 1); own(g, 'b', 3); E.P(g, 'b').cards = ['fate'];
  const t = E.propose(g, 'a', 'b', { cash: 100, props: [1] }, { props: [3], cards: 1 });
  refused(() => E.answer(g, 'a', t.id, true), 'e.tradegone');
  E.P(g, 'a').cash = 50; refused(() => E.answer(g, 'b', t.id, true), 'e.tradecash'); E.P(g, 'a').cash = 100;
  E.answer(g, 'b', t.id, true);
  A.equal(g.props[1].owner, 'b'); A.equal(g.props[3].owner, 'a'); A.deepEqual(E.P(g, 'a').cards, ['fate']); A.equal(E.P(g, 'b').cash, 1600);
  for (const bad of [{ cash: -5 }, { cash: 1.5 }, { cards: -1 }, { props: [3] }]) A.throws(() => E.propose(g, 'b', 'a', bad, {}), E.Refusal);
});
test('bankruptcy hands everything to the creditor and ends a two-player game', () => {
  const g = game(); own(g, 'a', 39); g.props[39].houses = 5; own(g, 'b', 5); E.P(g, 'b').cash = 30; E.P(g, 'b').pos = 36; g.turn = 'b';
  dice(1, 2); E.roll(g, 'b'); A.equal(E.actor(g), 'b'); A.equal(g.debts[0].amount, 8000);
  E.bankrupt(g, 'b'); A.equal(g.props[5].owner, 'a'); A.equal(E.P(g, 'a').cash, 1530); A.equal(g.phase, 'over'); A.equal(g.winner, 'a');
});
test('a player who quits mid-auction does not block it', () => {
  const g = game(3); dice(1, 2); E.roll(g, 'a'); E.decline(g, 'a'); E.bid(g, 'a', 50); E.resign(g, 'a');
  A.equal(g.auction.leader, null); E.pass(g, 'b'); E.pass(g, 'c'); A.equal(g.auction, null); A.equal(g.turn, 'b'); A.equal(g.stage, 'roll');
});
test('fines fill the free parking jackpot; birthday debts name the right player', () => {
  const g = game(3); g.pot = 0; E.P(g, 'a').pos = 1; dice(1, 2); E.roll(g, 'a'); A.equal(g.pot, 200);
  E.endTurn(g, 'a'); E.P(g, 'b').pos = 17; dice(1, 2); E.roll(g, 'b'); A.equal(E.P(g, 'b').cash, 1700); A.equal(g.pot, 0);
  E.endTurn(g, 'b'); E.P(g, 'a').cash = 0; own(g, 'a', 39); E.P(g, 'c').pos = 14; stack(g, 'fate', (c) => c.each); dice(1, 2); E.roll(g, 'c');
  A.equal(E.actor(g), 'a'); refused(() => E.endTurn(g, 'c'), 'e.debt'); E.mortgage(g, 'a', 39); A.equal(E.P(g, 'a').cash, 190); A.equal(E.actor(g), 'c');
});
test('the round limit ends the game with the richest player ahead', () => {
  const g = game(2, { rounds: 15 }); g.round = 15; g.turn = 'b'; g.stage = 'end'; own(g, 'b', 39); E.endTurn(g, 'b');
  A.equal(g.phase, 'over'); A.equal(g.winner, 'b');
});
test('items: remote dice, roadblocks, free stays, wrecking, banana skins and festivals', () => {
  const g = game(3, { items: true }), a = E.P(g, 'a'), b = E.P(g, 'b'), next = () => { g.turnNo++; g.turn = 'a'; g.stage = 'roll'; };
  a.items = ['remote', 'block', 'shield', 'wreck', 'slow', 'boost'];
  refused(() => E.useItem(g, 'b', 'block', 9), 'e.turn'); refused(() => E.useItem(g, 'a', 'remote', 7), 'e.target');
  E.useItem(g, 'a', 'remote', 3); A.equal(a.pos, 3); A.equal(g.stage, 'buy'); E.buy(g, 'a'); refused(() => E.useItem(g, 'a', 'block', 9), 'e.oneitem');
  next(); E.useItem(g, 'a', 'boost', 3); A.equal(E.rentAt(g, 3), 32); g.round += 3; A.equal(E.rentAt(g, 3), 16);
  next(); refused(() => E.useItem(g, 'a', 'block', 10), 'e.target'); E.useItem(g, 'a', 'block', 6); own(g, 'b', 6);
  dice(4, 5); E.roll(g, 'a'); A.equal(a.pos, 6, 'stopped by the block'); A.deepEqual(g.blocks, []); A.equal(a.cash, 1416);
  next(); own(g, 'b', 8, 9); g.props[8].houses = 2; g.props[6].houses = g.props[9].houses = 1;
  refused(() => E.useItem(g, 'a', 'wreck', 6), 'e.target'); E.useItem(g, 'a', 'wreck', 8); A.equal(g.props[8].houses, 1);
  next(); E.useItem(g, 'a', 'shield'); dice(1, 1); a.pos = 6; E.roll(g, 'a'); A.equal(a.cash, 1416, 'rent waived'); A.equal(a.shield, false);
  next(); E.useItem(g, 'a', 'slow', 'b'); g.turn = 'b'; b.pos = 0; dice(4); E.roll(g, 'b'); A.equal(b.pos, 4); A.equal(g.dice.length, 1);
});
test('flights: only from your own airport, once a turn, and for a fee', () => {
  const g = game(), a = E.P(g, 'a'); own(g, 'a', 5); a.pos = 5; g.stage = 'end';
  refused(() => E.fly(g, 'a', 5), 'e.target'); refused(() => E.fly(g, 'a', 6), 'e.target');
  E.fly(g, 'a', 25); A.equal(a.pos, 25); A.equal(a.cash, 1450); A.equal(g.stage, 'buy'); E.buy(g, 'a'); refused(() => E.fly(g, 'a', 5), 'e.fly');
});
test('world events change prices and rents, then pass', () => {
  const g = game(2, { events: true }); own(g, 'a', 1, 3, 5);
  g.event = { k: 'boom', g: 0, until: 4 }; A.equal(E.rentAt(g, 1), 32); g.event.k = 'strike'; A.equal(E.rentAt(g, 5), 0);
  g.event.k = 'sale'; E.build(g, 'a', 1); A.equal(E.P(g, 'a').cash, 1475);
  g.event.k = 'cheap'; dice(2, 4); E.P(g, 'a').pos = 33; g.props = {}; E.roll(g, 'a'); E.buy(g, 'a'); A.equal(E.P(g, 'a').cash, 1475 - 320);
  g.round = 5; E.worldEvent(g); A.equal(g.event, null);
});
test('the host can end the game early, and the richest player wins', () => {
  const g = game(3); E.P(g, 'c').cash = 2000; E.endNow(g); A.equal(g.phase, 'over'); A.equal(g.winner, 'c'); refused(() => E.endNow(g), 'e.now');
});
test('games saved by the first version still load', () => {
  const g = game(); for (const k of ['blocks', 'boosts', 'event', 'usedItem', 'flew']) delete g[k];
  delete g.settings.items; delete g.settings.events; g.players.forEach((p) => { delete p.items; delete p.shield; delete p.slow; });
  E.upgrade(g); dice(1, 2); E.roll(g, 'a'); E.buy(g, 'a'); E.endTurn(g, 'a'); E.view(g); A.equal(g.turn, 'b');
});
test('phones never see keys or the card order', () => {
  const g = game(); E.P(g, 'a').key = 'secret'; const s = JSON.stringify(E.view(g)); A.ok(!s.includes('secret') && !s.includes('decks'));
});
test('300 games between robots keep every rule and nearly always finish', () => {
  let done = 0, turns = 0;
  for (let k = 0; k < 300; k++) {
    const g = game(2 + (k % 7), { auction: k % 3 > 0, jackpot: k % 2 > 0, items: k % 4 > 0, events: k % 5 > 0 }, true);
    for (let i = 0; g.phase === 'play' && i < 12000; i++) {
      A.ok(Bot.act(g), 'never stuck');
      for (const p of g.players) { A.ok(Number.isInteger(p.cash) && p.cash >= 0, 'cash ' + p.cash); A.ok(p.items.length <= 4); }
      for (const [pos, o] of Object.entries(g.props)) {
        A.ok(!E.P(g, o.owner).out); A.ok(o.houses >= 0 && o.houses <= 5);
        if (o.houses) A.ok(E.fullSet(g, +pos) && !o.mort);
      }
      const kept = (d) => g.players.reduce((n, p) => n + p.cards.filter((c) => c === d).length, 0);
      for (const d of ['chance', 'fate']) A.equal(g.decks[d].length + kept(d), 16);
    }
    if (g.phase === 'over') { done++; turns += g.round; }
  }
  console.log(`# ${done}/300 finished, ${Math.round(turns / done)} rounds on average`);
  A.ok(done > 280); A.equal(SPACES.length, 40);
});
