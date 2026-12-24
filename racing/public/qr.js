// Small QR encoder: byte mode, error level L, versions 1-5 (up to 106 characters).
function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const V = [[19, 7], [34, 10], [55, 15], [80, 20], [108, 26]];
  const v = V.findIndex(([d]) => bytes.length <= d - 2) + 1;
  if (!v) return null;
  const [dataLen, ecLen] = V[v - 1], size = 17 + 4 * v;
  const bits = [];
  const push = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push((n >> i) & 1); };
  push(4, 4); push(bytes.length, 8); bytes.forEach((b) => push(b, 8)); push(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0xec; data.length < dataLen; p ^= 0xfd) data.push(p);
  // Reed-Solomon over GF(256)
  const exp = [], log = [];
  for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  const mul = (a, b) => (a && b ? exp[(log[a] + log[b]) % 255] : 0);
  let gen = [1];
  for (let i = 0; i < ecLen; i++) { const g = [...gen, 0]; gen.forEach((c, j) => { g[j + 1] ^= mul(c, exp[i]); }); gen = g; }
  const rem = [...data, ...Array(ecLen).fill(0)];
  for (let i = 0; i < dataLen; i++) { const f = rem[i]; if (f) gen.forEach((c, j) => { rem[i + j] ^= mul(c, f); }); }
  const code = [...data, ...rem.slice(dataLen)];

  const m = Array.from({ length: size }, () => Array(size).fill(null));
  const finder = (r, c) => { for (let y = -1; y < 8; y++) for (let x = -1; x < 8; x++) if (m[r + y]?.[c + x] !== undefined) m[r + y][c + x] = +(y >= 0 && y < 7 && x >= 0 && x < 7 && (y % 6 === 0 || x % 6 === 0 || (y > 1 && y < 5 && x > 1 && x < 5))); };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  if (v > 1) { const a = size - 7; for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) m[a + y][a + x] = +(Math.max(Math.abs(x), Math.abs(y)) !== 1); }
  for (let i = 8; i < size - 8; i++) m[6][i] = m[i][6] = +(i % 2 === 0);
  let f = 1 << 3; // level L, mask 0
  let r = f << 10; for (let i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
  f = ((f << 10) | r) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const b = (f >> i) & 1;
    if (i < 6) m[i][8] = b; else if (i < 8) m[i + 1][8] = b; else m[size - 15 + i][8] = b;
    if (i < 8) m[8][size - 1 - i] = b; else if (i < 9) m[8][7] = b; else m[8][14 - i] = b;
  }
  m[size - 8][8] = 1;
  let n = 0;
  for (let c = size - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let k = 0; k < size; k++) for (const x of [c, c - 1]) {
      const y = up ? size - 1 - k : k;
      if (m[y][x] !== null) continue;
      m[y][x] = ((code[n >> 3] >> (7 - (n & 7))) & 1) ^ +((x + y) % 2 === 0); n++;
    }
  }
  return m;
}
function qrSvg(text, label = 'QR code to join') {
  const m = qrMatrix(text);
  if (!m) return '';
  const s = m.length + 8;
  const d = m.map((row, y) => row.map((b, x) => (b ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
  return `<svg viewBox="0 0 ${s} ${s}" role="img" aria-label="${label}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${s}v${s}H0z"/><path fill="#04211f" d="${d}"/></svg>`;
}
if (typeof module !== 'undefined') module.exports = { qrMatrix };
