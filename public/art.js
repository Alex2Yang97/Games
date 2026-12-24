// Avatars, chips and icons, all drawn in SVG.
const CAST = [
  { n: 'Fox', bg: '#ffd23f', c: '#f26b21', ear: 'point', inn: '#3b1a10', muz: '#fff3dd', eye: 'dot' },
  { n: 'Panda', bg: '#ff8fa3', c: '#ffffff', ear: 'round', earc: '#20242c', inn: '#20242c', muz: '#ffffff', eye: 'patch' },
  { n: 'Frog', bg: '#ff6b4a', c: '#5cc84b', ear: 'bump', inn: '#fff', muz: '#c9f0a8', eye: 'none', mouth: 'wide' },
  { n: 'Shark', bg: '#ffe2a8', c: '#4c86c6', ear: 'fin', inn: '#4c86c6', muz: '#eaf4ff', eye: 'mean', mouth: 'teeth' },
  { n: 'Cat', bg: '#7fd6ff', c: '#3a3350', ear: 'point', inn: '#ff8fa3', muz: '#5a5176', eye: 'slit' },
  { n: 'Bear', bg: '#b9f0c8', c: '#8a5230', ear: 'round', inn: '#d99a6c', muz: '#e6b98d', eye: 'shades' },
  { n: 'Rabbit', bg: '#c39bff', c: '#fff6ea', ear: 'long', inn: '#ffb3c1', muz: '#ffffff', eye: 'dot' },
  { n: 'Robot', bg: '#ffb13d', c: '#b8c7d4', ear: 'ant', inn: '#ff5a3c', muz: '#8fa3b3', eye: 'visor', mouth: 'grid' },
  { n: 'Alien', bg: '#3f3a78', c: '#a8f05a', ear: 'ant', inn: '#ff7ad1', muz: '#a8f05a', eye: 'big' },
  { n: 'Tiger', bg: '#63e0d0', c: '#ffa62b', ear: 'round', inn: '#40210d', muz: '#fff6e0', eye: 'dot', stripes: 1 },
];
function avatar(i) {
  const a = CAST[(i | 0) % CAST.length], ec = a.earc || a.c, two = (f) => f(1) + f(-1), X = (s, d) => 50 + s * d;
  const ears = {
    point: () => two((s) => `<path d="M${X(s, 38)} 14L${X(s, 34)} 52 ${X(s, 6)} 32z" fill="${ec}"/><path d="M${X(s, 33)} 23L${X(s, 30)} 42 ${X(s, 16)} 32z" fill="${a.inn}"/>`),
    round: () => two((s) => `<circle cx="${X(s, 27)}" cy="30" r="13" fill="${ec}"/><circle cx="${X(s, 27)}" cy="30" r="7" fill="${a.inn}"/>`),
    bump: () => two((s) => `<circle cx="${X(s, 19)}" cy="32" r="14" fill="${a.c}"/><circle cx="${X(s, 19)}" cy="31" r="9" fill="#fff"/><circle cx="${X(s, 17)}" cy="32" r="4.5" fill="#1b1b1b"/>`),
    fin: () => `<path d="M42 34Q46 8 70 8 60 20 64 36z" fill="${a.c}"/>`,
    long: () => two((s) => `<ellipse cx="${X(s, 15)}" cy="22" rx="8.5" ry="24" fill="${ec}" transform="rotate(${s * 9} 50 50)"/><ellipse cx="${X(s, 15)}" cy="24" rx="4" ry="17" fill="${a.inn}" transform="rotate(${s * 9} 50 50)"/>`),
    ant: () => two((s) => `<path d="M${X(s, 14)} 36L${X(s, 20)} 17" stroke="${a.c}" stroke-width="4"/><circle cx="${X(s, 20)}" cy="15" r="5" fill="${a.inn}"/>`),
  }[a.ear]();
  const eyes = {
    dot: () => two((s) => `<circle cx="${X(s, 14)}" cy="53" r="4.6" fill="#1b1b1b"/><circle cx="${X(s, 14) + 1.5}" cy="51.4" r="1.5" fill="#fff"/>`),
    patch: () => two((s) => `<ellipse cx="${X(s, 15)}" cy="54" rx="9" ry="11" fill="#20242c" transform="rotate(${s * 22} ${X(s, 15)} 54)"/><circle cx="${X(s, 14)}" cy="53" r="3.6" fill="#fff"/>`),
    mean: () => two((s) => `<circle cx="${X(s, 15)}" cy="52" r="4.6" fill="#10202e"/><path d="M${X(s, 23)} 43L${X(s, 8)} 49" stroke="#10202e" stroke-width="3.4" stroke-linecap="round"/>`),
    slit: () => two((s) => `<ellipse cx="${X(s, 15)}" cy="53" rx="7" ry="6" fill="#ffe14d"/><ellipse cx="${X(s, 15)}" cy="53" rx="1.9" ry="5.4" fill="#1b1b1b"/>`),
    shades: () => `<path d="M24 47h52v4q-1 12-12 12T52 52h-4Q47 63 36 63T24 51z" fill="#14171c"/><path d="M30 51l7 7M58 51l7 7" stroke="#fff" stroke-opacity=".5" stroke-width="2.4"/>`,
    visor: () => `<rect x="25" y="45" width="50" height="15" rx="7.5" fill="#14262f"/><circle cx="38" cy="52.500" r="4" fill="#5ff4ff"/><circle cx="62" cy="52.500" r="4" fill="#5ff4ff"/>`,
    big: () => two((s) => `<ellipse cx="${X(s, 15)}" cy="54" rx="9" ry="12" fill="#14171c" transform="rotate(${s * -20} ${X(s, 15)} 54)"/><circle cx="${X(s, 13)}" cy="49" r="2.6" fill="#fff"/>`),
    none: () => '',
  }[a.eye]();
  const mouth = {
    wide: '<path d="M30 64Q50 82 70 64" stroke="#1d5c18" stroke-width="3.6" fill="none" stroke-linecap="round"/>',
    teeth: '<path d="M30 67h40q-6 13-20 13T30 67z" fill="#7a1022"/><path d="M31 67l5 6 5-6 4.500 6 4.500-6 5 6 5-6 5 6 4-6z" fill="#fff"/>',
    grid: '<rect x="35" y="66" width="30" height="10" rx="3" fill="#e9f1f6"/><path d="M42 66v10M50 66v10M58 66v10" stroke="#5b6e7b" stroke-width="2"/>',
  }[a.mouth] || '<path d="M45 63h10l-5 5z" fill="#1b1b1b"/><path d="M41 70q4.500 5 9 0 4.500 5 9 0" stroke="#1b1b1b" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
  const st = a.stripes ? '<path d="M50 28v11M40 30l2 9M60 30l-2 9M19 54l9 2M20 64l8-1M81 54l-9 2M80 64l-8-1" stroke="#40210d" stroke-width="4" stroke-linecap="round"/>' : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="${a.bg}"/>${ears}<path d="M50 26c22 0 34 14 34 31S70 88 50 88 16 74 16 57s12-31 34-31z" fill="${a.c}"/><path d="M50 26c22 0 34 14 34 31S70 88 50 88c14-6 22-18 22-32S64 30 50 26z" fill="#000" opacity=".1"/><ellipse cx="50" cy="69" rx="19" ry="14" fill="${a.muz}"/>${st}${eyes}${mouth}</svg>`;
}

const DENOMS = [[25000, '#2a6df4'], [5000, '#ff7ab8'], [1000, '#ffc531'], [500, '#8a4be0'], [100, '#20262e'], [25, '#23a55a'], [5, '#e8372f'], [1, '#e9e4d8']];
const chipColor = (n) => (DENOMS.find(([d]) => n >= d) || DENOMS[7])[1];
const brief = (n) => (n >= 1e6 ? +(n / 1e6).toFixed(2) + 'M' : n >= 1e5 ? +(n / 1e3).toFixed(1) + 'k' : n.toLocaleString('en-US'));
const chipFace = (d) => (d >= 1000 ? d / 1000 + 'k' : d);

// Piles of chips seen from the side, sized from the real amount.
function pile(amount, maxCols = 4, maxHigh = 8) {
  const cols = [];
  let left = amount;
  const usable = DENOMS.filter(([d]) => amount >= d * 3 || d === 1); // make change, so a stack looks like a stack
  for (const [d, c] of usable) {
    let n = Math.floor(left / d); left -= n * d;
    while (n > 0 && cols.length < maxCols) { cols.push([c, Math.min(n, maxHigh)]); n -= maxHigh; }
  }
  if (!cols.length) return '';
  const W = 34, H = 5.5, tall = Math.max(...cols.map((c) => c[1])), h = tall * H + 16, w = cols.length * (W + 2);
  return `<svg class="pile" viewBox="0 0 ${w} ${h}" style="width:${w}px" aria-hidden="true">${cols.map(([c, n], i) => {
    const x = i * (W + 2), dark = c === '#e9e4d8' ? '#4a7fb5' : '#fff';
    let s = '';
    for (let k = 0; k < n; k++) {
      const y = h - 13 - k * H, j = ((k * 7 + i * 3) % 3) - 1;
      s += `<path d="M${x + 1 + j * 0.6} ${y}v5.200a16 6 0 0 0 32 0v-5.200z" fill="${c}" stroke="#04211f" stroke-opacity=".45" stroke-width=".8"/><path d="M${x + 6 + j * 2} ${y + 3.500}l5 1.800v5l-5-1.800zM${x + 22 + j * 2} ${y + 5}l5-1.600v5l-5 1.600z" fill="${dark}" opacity=".9"/>`;
    }
    const y = h - 13 - (n - 1) * H;
    return s + `<ellipse cx="${x + 17}" cy="${y}" rx="16" ry="6" fill="${c}"/><ellipse cx="${x + 17}" cy="${y}" rx="10.500" ry="3.700" fill="none" stroke="${dark}" stroke-width="1.500" stroke-dasharray="4 2.500"/>`;
  }).join('')}</svg>`;
}
const chip = (c, label = '') => `<span class="chip" style="--c:${c};--s:${c === '#e9e4d8' ? '#4a7fb5' : '#fff'};--t:${c === '#e9e4d8' || c === '#ffc531' ? '#20262e' : '#fff'}"><b>${label}</b></span>`;
// Playing cards. Suits are drawn, because some phones turn the symbols into emoji.
const SUIT = {
  s: 'M12 2C9 7 3 10 3 15a4.500 4.500 0 0 0 7.500 3.300L9 22h6l-1.500-3.700A4.500 4.500 0 0 0 21 15c0-5-6-8-9-13z',
  h: 'M12 21C5 15.500 2.500 12 2.500 8.300A5 5 0 0 1 12 6a5 5 0 0 1 9.500 2.300C21.500 12 19 15.500 12 21z',
  d: 'M12 1.500 20 12l-8 10.500L4 12z',
  c: 'M12 2a4.700 4.700 0 0 0-4 7.200A4.700 4.700 0 1 0 10.500 17L9 22h6l-1.500-5A4.700 4.700 0 1 0 16 9.200 4.700 4.700 0 0 0 12 2z',
};
const suit = (s) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SUIT[s]}" fill="currentColor"/></svg>`;
const rankName = (r) => (r === 'T' ? '10' : r);
const cardName = (c) => rankName(c[0]) + { s: '♠', h: '♥', d: '♦', c: '♣' }[c[1]];
const card = (c, cls = '') => `<i class="card ${/[hd]/.test(c[1]) ? 'red' : ''} ${cls}" role="img" aria-label="${cardName(c)}"><b>${rankName(c[0])}</b>${suit(c[1])}</i>`;
const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = {
  on: icon('M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11'),
  off: icon('M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5'),
  results: icon('M5 20v-7M12 20V4M19 20v-11'),
  table: icon('M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5'),
  invite: icon('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6'),
  say: icon('M4 5h16v11h-9l-4.500 4V16H4z'),
};
