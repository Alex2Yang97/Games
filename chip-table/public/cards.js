// Cards and hand ranking, shared by the server and the phones. A card is two letters: 'As', 'Td', '7h'.
(() => {
  const RANKS = '23456789TJQKA', SUITS = 'shdc';
  const HANDS = ['High card', 'Pair', 'Two pair', 'Trips', 'Straight', 'Flush', 'Full house', 'Quads', 'Straight flush', 'Royal flush'];
  const DECK = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s));
  const isCard = (c) => DECK.includes(c);

  // Up to five cards -> { cat, score }. A higher score wins; equal scores split.
  function rank(cards) {
    const counts = new Array(13).fill(0);
    for (const c of cards) counts[RANKS.indexOf(c[0])]++;
    const groups = [];
    for (let r = 12; r >= 0; r--) if (counts[r]) groups.push([counts[r], r]);
    groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    let order = groups.map((g) => g[1]);
    const [a, b] = groups.map((g) => g[0]);
    let cat = a === 4 ? 7 : a === 3 ? (b >= 2 ? 6 : 3) : a === 2 ? (b === 2 ? 2 : 1) : 0;
    if (cards.length === 5 && order.length === 5) {
      const flush = cards.every((c) => c[1] === cards[0][1]);
      const wheel = order[0] === 12 && order[1] === 3; // A-2-3-4-5
      const straight = wheel || order[0] - order[4] === 4;
      if (wheel) order = [3, 2, 1, 0, 0];
      if (straight && flush) cat = order[0] === 12 ? 9 : 8;
      else if (flush) cat = 5;
      else if (straight) cat = 4;
    }
    let score = cat;
    for (let i = 0; i < 5; i++) score = score * 13 + (order[i] ?? 0);
    return { cat, score };
  }
  // The best five (or fewer, early in a hand) from the cards available.
  function best(cards) {
    const size = Math.min(5, cards.length);
    let top = null;
    const pick = (from, chosen) => {
      if (chosen.length === size) { const r = rank(chosen); if (!top || r.score > top.score) top = { ...r, name: HANDS[r.cat], cards: chosen }; return; }
      for (let i = from; i <= cards.length - (size - chosen.length); i++) pick(i + 1, [...chosen, cards[i]]);
    };
    pick(0, []);
    return top;
  }
  const Cards = { RANKS, SUITS, HANDS, DECK, isCard, rank, best };
  if (typeof module !== 'undefined') module.exports = Cards; else window.Cards = Cards;
})();
