const test = require('node:test'), A = require('node:assert');
const E = require('./engine');
const mk = (stacks, s = {}) => {
  const t = E.createTable('TEST', 'T', { start: 1000, sb: 5, bb: 10, ante: 0, rebuys: true, ...s });
  stacks.forEach((n, i) => { const p = E.addPlayer(t, 'abcdefghij'[i], 'P' + i, i); p.stack = p.buyin = n; });
  t.nextButton = 'a';
  return t;
};
const S = (t) => t.players.map((p) => p.stack);
const sum = (t) => E.standings(t).reduce((n, r) => n + r.stack, 0);

test('three-handed order, big blind option, streets', () => {
  const t = mk([1000, 1000, 1000]); E.startHand(t);
  A.equal(t.hand.sb, 'b'); A.equal(t.hand.bb, 'c'); A.equal(t.hand.turn, 'a');
  E.act(t, 'a', 'call'); E.act(t, 'b', 'call');
  A.equal(t.hand.turn, 'c'); A.ok(E.legal(t).canCheck && E.legal(t).canRaise);
  E.act(t, 'c', 'check'); A.equal(t.hand.street, 'flop'); A.equal(t.hand.turn, 'b');
  for (let i = 0; i < 3; i++) for (const p of 'bca') E.act(t, p, 'check');
  A.equal(t.hand.phase, 'showdown'); E.award(t, [['b']], 'Flush');
  A.deepEqual(S(t), [990, 1020, 990]);
  E.startHand(t); A.equal(t.button, 'b');
});
test('heads-up: button posts small blind, acts first preflop and last after', () => {
  const t = mk([1000, 1000]); E.startHand(t);
  A.equal(t.hand.sb, 'a'); A.equal(t.hand.turn, 'a');
  E.act(t, 'a', 'call'); E.act(t, 'b', 'check'); A.equal(t.hand.turn, 'b');
});
test('everyone folds: uncalled bet returned', () => {
  const t = mk([1000, 1000, 1000]); E.startHand(t);
  E.act(t, 'a', 'raise', 500); E.act(t, 'b', 'fold'); E.act(t, 'c', 'fold');
  A.deepEqual(S(t), [1015, 995, 990]); A.equal(t.hand.result.pot, 25);
});
test('minimum raise follows the last full raise', () => {
  const t = mk([1000, 1000, 1000]); E.startHand(t);
  A.throws(() => E.act(t, 'a', 'raise', 15)); E.act(t, 'a', 'raise', 40);
  A.equal(E.legal(t).minTo, 70);
});
test('short all-in does not reopen raising; a full one does', () => {
  for (const [short, can] of [[130, false], [200, true]]) {
    const t = mk([1000, short, 1000]); E.startHand(t);
    E.act(t, 'a', 'raise', 100); E.act(t, 'b', 'raise', short); E.act(t, 'c', 'fold');
    A.equal(t.hand.phase, 'bet');
    A.equal(E.legal(t).toCall, short - 100); A.equal(E.legal(t).canRaise, false); // nobody left to bet against
    const u = mk([1000, short, 1000]); E.startHand(u);
    E.act(u, 'a', 'raise', 100); E.act(u, 'b', 'raise', short); E.act(u, 'c', 'call');
    A.equal(E.legal(u).canRaise, can);
  }
});
test('side pots, folded chips, split and odd chip', () => {
  const t = mk([100, 300, 700, 1000]); E.startHand(t); // btn a, sb b, bb c, first d
  E.act(t, 'd', 'raise', 700); E.act(t, 'a', 'call'); E.act(t, 'b', 'call'); E.act(t, 'c', 'call');
  A.deepEqual(t.hand.pots.map((p) => p.amount), [400, 600, 800]);
  A.throws(() => E.award(t, [['a'], ['a'], ['c']]));
  E.award(t, [['a'], ['b'], ['c', 'd']]);
  A.deepEqual(S(t), [400, 600, 400, 700]);
  const u = mk([1000, 1000, 1000], { sb: 5, bb: 11 }); E.startHand(u);
  E.act(u, 'a', 'call'); E.act(u, 'b', 'fold'); E.act(u, 'c', 'check');
  for (let i = 0; i < 3; i++) for (const p of 'ca') E.act(u, p, 'check');
  E.award(u, [['a', 'c']]); A.deepEqual(S(u), [1002, 995, 1003]);
});
test('blinds that put players all in', () => {
  const t = mk([4, 1000]); E.startHand(t);
  A.equal(t.hand.phase, 'showdown'); A.equal(t.hand.pots[0].amount, 8);
  E.award(t, [['b']]); A.deepEqual(S(t), [0, 1004]);
  A.throws(() => E.startHand(t));
  const u = mk([1000, 3]); E.startHand(u); A.equal(u.hand.phase, 'showdown'); A.equal(u.hand.pots[0].amount, 6);
});
test('undo restores chips, history and turn', () => {
  const t = mk([1000, 1000]); E.startHand(t); E.act(t, 'a', 'fold');
  A.equal(t.history.length, 1); E.undo(t);
  A.equal(t.history.length, 0); A.equal(t.hand.turn, 'a'); A.deepEqual(S(t), [995, 990]);
});
test('settlement balances', () => {
  const t = mk([1000, 1000, 1000]); [1700, 400, 900].forEach((n, i) => { t.players[i].stack = n; });
  A.deepEqual(E.settle(E.standings(t)), [{ from: 'b', to: 'a', amount: 600 }, { from: 'c', to: 'a', amount: 100 }]);
});
test('4,000 random games: chips are conserved and hands always end', () => {
  let seed = 7; const r = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let g = 0; g < 4000; g++) {
    const t = mk(Array.from({ length: 2 + r(8) }, () => 1 + r(r(2) ? 60 : 1500)), { ante: r(3) ? 0 : 2 });
    const total = sum(t);
    for (let k = 0; k < 4 && t.players.filter((p) => p.stack > 0).length > 1; k++) {
      E.startHand(t);
      let n = 0;
      while (t.hand.phase === 'bet') {
        A.ok(++n < 400, 'hand never ends');
        const l = E.legal(t), c = r(10);
        if (l.canRaise && c < 4) E.act(t, l.pid, 'raise', c ? l.minTo + r(l.maxTo - l.minTo + 1) : l.maxTo);
        else if (l.canCheck) E.act(t, l.pid, 'check');
        else E.act(t, l.pid, c < 6 ? 'fold' : 'call');
        A.equal(sum(t), total);
        A.ok(t.players.every((p) => p.stack >= 0));
      }
      if (t.hand.phase === 'showdown') {
        A.equal(t.hand.pots.reduce((s, p) => s + p.amount, 0), Object.values(t.hand.p).reduce((s, p) => s + p.total, 0));
        E.award(t, t.hand.pots.map((p) => p.eligible.filter((_, i) => !i || r(3) === 0)));
      }
      A.equal(sum(t), total);
      if (r(4) === 0) { E.undo(t); A.equal(sum(t), total); break; }
    }
  }
});

// ---- money, board and online cards ----
const C = require('./public/cards.js');
const deckWith = (...top) => [...C.DECK.filter((c) => !top.includes(c)), ...top.reverse()]; // top[0] is dealt first
const allIn = (t) => { while (t.hand.phase === 'bet') { const l = E.legal(t); if (l.canRaise) E.act(t, l.pid, 'raise', l.maxTo); else E.act(t, l.pid, l.canCheck ? 'check' : 'call'); } };

test('hand ranking matches the known counts of all 2,598,960 five-card hands', () => {
  const n = new Array(10).fill(0), d = C.DECK;
  for (let a = 0; a < 48; a++) for (let b = a + 1; b < 49; b++) for (let c = b + 1; c < 50; c++) for (let e = c + 1; e < 51; e++) for (let f = e + 1; f < 52; f++) n[C.rank([d[a], d[b], d[c], d[e], d[f]]).cat]++;
  A.deepEqual(n, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 36, 4]);
});
test('kickers, wheel and seven-card hands', () => {
  const s = (x) => C.best(x.split(' ')).score, n = (x) => C.best(x.split(' ')).name;
  A.ok(s('As Ah Kd 7c 2s') > s('Ac Ad Qd Jc Ts')); A.ok(s('6s 5h 4d 3c 2s') > s('As 5h 4d 3c 2s'));
  A.equal(n('As 2h 3d 4c 5s Kd Kh'), 'Straight'); A.equal(n('As Ks Qs Js Ts 2h 2d'), 'Royal flush'); A.equal(n('9s 9h 9d 4c 4s 4d 2h'), 'Full house');
  A.equal(s('2s 3h As Ks Qs Js Ts'), s('2c 4h As Ks Qs Js Ts')); A.ok(s('3s 3h 2d 2c Ks') > s('3d 3c 2h 2s Qs'));
  A.equal(n('Qs Qh'), 'Pair');
});
test('online hand: private cards, automatic winner, no undo', () => {
  const t = mk([1000, 1000, 1000], { online: true }); // order b, c, a
  E.startHand(t, deckWith('As', 'Kd', '2c', 'Ah', 'Kh', '7d', '3s', '4s', '9h', 'Jd', '8c'));
  A.deepEqual(E.view(t, 'b').hand.hole, { b: ['As', 'Ah'] }); A.deepEqual(E.view(t, null).hand.hole, {});
  A.ok(!JSON.stringify(E.view(t, 'b')).includes('"Kd"')); A.equal(E.view(t, 'b').hand.deck, undefined);
  E.act(t, 'a', 'fold'); E.act(t, 'b', 'call'); E.act(t, 'c', 'check');
  A.deepEqual(t.hand.cards, ['3s', '4s', '9h']); A.throws(() => E.undo(t)); A.throws(() => E.boardCard(t, 1, '5s'));
  for (let i = 0; i < 3; i++) { E.act(t, 'b', 'check'); E.act(t, 'c', 'check'); }
  A.equal(t.hand.phase, 'runout'); A.deepEqual(Object.keys(E.view(t, 'x').hand.hole), ['b', 'c'], 'folded cards stay private');
  A.throws(() => E.award(t, [['c']])); E.runout(t);
  A.deepEqual(S(t), [1000, 1010, 990]); A.equal(t.hand.result.tag, 'Pair'); A.equal(E.view(t, 'b').canUndo, false);
  E.show(t, 'a'); A.deepEqual(t.history[0].shown.a, ['2c', '7d']);
});
test('online all-in: side pot and board split', () => {
  const t = mk([100, 1000, 1000], { online: true });
  E.startHand(t, deckWith('Ks', 'Qd', 'As', 'Kh', 'Qh', 'Ah', '2c', '3d', '7h', '8s', 'Jd')); allIn(t);
  for (let i = 0; i < 4; i++) E.runout(t);
  A.deepEqual(S(t), [300, 1800, 0]);
  const u = mk([500, 500], { online: true }); E.startHand(u, deckWith('2s', '3d', '2h', '3h', 'As', 'Ks', 'Qs', 'Js', 'Ts')); allIn(u);
  for (let i = 0; i < 4; i++) E.runout(u);
  A.deepEqual(S(u), [500, 500]); A.equal(u.hand.result.tag, 'Royal flush');
});
test('1,000 random online games keep every chip and never repeat a card', () => {
  for (let g = 0; g < 1000; g++) {
    const t = mk(Array.from({ length: 2 + (g % 9) }, (_, i) => 20 + ((g * 37 + i * 91) % 800)), { online: true }), total = sum(t);
    for (let k = 0; k < 2 && t.players.filter((p) => p.stack).length > 1; k++) {
      E.startHand(t);
      let n = 0;
      while (t.hand.phase !== 'done') {
        A.ok(++n < 500);
        if (t.hand.phase === 'runout') { E.runout(t); continue; }
        const l = E.legal(t), r = Math.random();
        if (l.canRaise && r < 0.3) E.act(t, l.pid, 'raise', r < 0.08 ? l.maxTo : l.minTo); else E.act(t, l.pid, l.canCheck ? 'check' : r > 0.85 ? 'fold' : 'call');
        A.equal(sum(t), total);
      }
      A.equal(sum(t), total);
      const seen = [...t.hand.deck, ...t.hand.cards, ...Object.values(t.hand.hole).flat()];
      A.equal(new Set(seen).size, 52); A.equal(seen.length, 52);
    }
  }
});
test('entering the board with real cards', () => {
  const t = mk([1000, 1000]); E.startHand(t);
  A.throws(() => E.boardCard(t, 1, 'As')); // no flop yet
  E.act(t, 'a', 'call'); E.act(t, 'b', 'check');
  for (const c of ['As', 'Td', '7h']) E.boardCard(t, 1, c);
  A.throws(() => E.boardCard(t, 1, '2c')); E.boardCard(t, 1, null, 1); A.throws(() => E.boardCard(t, 1, 'As')); A.throws(() => E.boardCard(t, 1, 'Zz')); A.throws(() => E.boardCard(t, 2, '2c'));
  E.boardCard(t, 1, '2c'); A.deepEqual(t.hand.cards, ['As', '7h', '2c']);
  E.act(t, 'b', 'check'); E.undo(t); A.equal(t.hand.cards.length, 3);
  E.act(t, 'b', 'raise', 50); E.act(t, 'a', 'fold'); A.deepEqual(t.history[0].cards, ['As', '7h', '2c']);
});
test('money rate, and tables saved before it existed', () => {
  A.throws(() => mk([1], { rateMoney: -1 })); A.throws(() => mk([1], { rateMoney: 'abc' })); A.throws(() => mk([1], { rateChips: 0 }));
  const t = mk([10, 10], { rateChips: 200, rateMoney: 20, currency: '<b>' });
  A.deepEqual([t.settings.rateChips, t.settings.rateMoney, t.settings.currency], [200, 20, '$']);
  t.settings = { start: 10, sb: 1, bb: 2, ante: 0, rebuys: true }; E.startHand(t); delete t.hand.cards; E.view(t, 'a');
  E.act(t, 'a', 'call'); E.act(t, 'b', 'check'); E.boardCard(t, 1, 'As'); E.setSettings(t, { sb: 2 }); A.equal(t.settings.rateMoney, 0);
  E.addPlayer(t, 'z', 'Zed', 1, true); A.throws(() => E.setSettings(t, { online: true }), /own phone/);
});
test('a buy-in added during a hand waits for it to end, and undo takes it back', () => {
  const t = mk([1000, 1000, 1000]); E.startHand(t); const step = t.step, up = t.hand.turn;
  E.giveChips(t, ['a', 'b', 'c'], 1000);
  A.equal(t.step, step); A.equal(t.hand.turn, up); A.deepEqual(t.players.map((p) => p.topup), [1000, 1000, 1000]); A.equal(sum(t), 3000);
  E.undo(t); A.deepEqual(t.players.map((p) => p.topup), [0, 0, 0]);
  E.giveChips(t, 'a', 1000); A.throws(() => E.giveChips(t, 'a', -1500), /Wait/); E.giveChips(t, 'a', -400);
  E.act(t, t.hand.turn, 'fold'); E.act(t, t.hand.turn, 'fold');
  A.equal(sum(t), 3600); A.equal(E.seat(t, 'a').buyin, 1600); A.equal(E.seat(t, 'a').topup, 0);
  A.equal(Object.values(t.hand.result.delta).reduce((x, y) => x + y), 0); A.equal(E.standings(t).reduce((n, r) => n + r.net, 0), 0);
  E.undo(t); A.equal(E.seat(t, 'a').topup, 600); A.equal(sum(t), 3000);
});
test('an all-in player who buys in stays all in until the hand ends', () => {
  const t = mk([1000, 1000, 50]); E.startHand(t);
  while (t.hand.phase === 'bet' && E.seat(t, 'c').stack) { const l = E.legal(t); l.pid === 'c' ? (l.canRaise ? E.act(t, 'c', 'raise', l.maxTo) : E.act(t, 'c', 'call')) : E.act(t, l.pid, l.canCheck ? 'check' : 'call'); if (t.hand.phase === 'done') break; }
  A.equal(E.seat(t, 'c').stack, 0); E.giveChips(t, 'c', 1000); A.equal(E.seat(t, 'c').stack, 0); A.notEqual(t.hand.turn, 'c');
});
