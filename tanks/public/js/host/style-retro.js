// 复古像素：每小格固定 4 像素（一辆坦克 16×16），画在小画布上再整数倍放大，加显像管扫描线
import { BRICK, STEEL, BUSH, ICE } from '../sim/maps.js';
import { canvas, cells, hash, icon, mix } from './draw.js';

const px = (g, c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
// 基地：碉堡和旗子。. 透明  o 深灰  g 灰  w 白  t 队伍色  T 队伍深色
const FORT = ['.......o........', '.......ottttt...', '.......otttttt..', '.......oTTTTT...', '.......o........', '.......o........', '..gg..ggg..gg...', '..gg..ggg..gg...', '.wwwwwwwwwwwww..', '.ggggggggggggo..', '.ggooggooggooo..', '.ggooggooggooo..', '.ggggggggggggo..', '.wwwwooooowwww..', '.ggggoooooggggo.', '.ggggoooooggggo.'];
const RUIN = ['................', '................', '................', '................', '................', '......o.........', '......o.........', '..g...oTT.......', '..gg..o.........', '..ggo.g....g....', '.wggo.gg..ggo...', '.ggoogggo.ggoo..', '.gogoggoogggoo..', '.wogwooooogwgo..', 'ogggoooooooggoo.', 'oggogoooogogggo.'];

export default {
  id: 'retro', cell: 4, turn: false, tag: '700 {s}px ui-monospace,Menlo,Consolas,"PingFang SC","Microsoft YaHei",monospace',
  floor(g, S, w) {
    px(g, '#0a0a0e', 0, 0, 999, 999);
    for (let i = 0; i < 420; i++) px(g, '#16161f', Math.floor(hash(i, 1) * 384), Math.floor(hash(i, 2) * 208));
    cells(w, [0, 0, 95, 51], (k, x, y) => { if (k !== ICE) return; px(g, '#a9c4d6', x * 4, y * 4, 4, 4); px(g, '#dcecf5', x * 4 + ((x + y) % 4), y * 4 + (3 - ((x + y) % 4)), 1, 1); if ((x + y) % 4 === 0) px(g, '#eef8ff', x * 4, y * 4, 2, 1); });
  },
  walls(g, S, w, box) {
    cells(w, box, (k, x, y) => {
      const X = x * 4, Y = y * 4;
      if (k === BRICK) { px(g, '#a8461c', X, Y, 4, 4); px(g, '#d8682c', X, Y, 4, 1); px(g, '#5a5048', X, Y + 3, 4, 1); if ((x + y) % 2) px(g, '#5a5048', X + 3, Y, 1, 4); }
      if (k === STEEL) { const l = x % 2 === 0, t = y % 2 === 0; px(g, '#a9aeb8', X, Y, 4, 4); if (t) px(g, '#eef1f5', X, Y, 4, 1); if (l) px(g, '#eef1f5', X, Y, 1, 4); if (!t) px(g, '#5c616c', X, Y + 3, 4, 1); if (!l) px(g, '#5c616c', X + 3, Y, 1, 4); px(g, '#d9dde3', X + (l ? 2 : 0), Y + (t ? 2 : 0), 2, 2); }
    });
  },
  bush(g, S, w) { cells(w, [0, 0, 95, 51], (k, x, y) => { if (k !== BUSH) return; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const h = hash(x * 4 + i, y * 4 + j, 3); if (h > 0.14) px(g, h > 0.72 ? '#6fd13c' : h > 0.4 ? '#2f9a2c' : '#17601f', x * 4 + i, y * 4 + j); } }); },
  water(g, S, x, y, t) { const f = Math.floor(t * 2.5) % 3, X = x * 4, Y = y * 4; px(g, '#1f4fd0', X, Y, 8, 8); const a = Math.floor(hash(x, y, f) * 5), b = Math.floor(hash(y, x, f) * 7); px(g, '#7fb2ff', X + a, Y + b, 3, 1); px(g, '#3f78ee', X + ((a + 4) % 6), Y + ((b + 4) % 8), 2, 1); },
  tank(g, S, { hex, kind, star, phase }) {
    const lo = mix(hex, '#000000', 0.5), hi = mix(hex, '#ffffff', 0.62), wide = kind === 'heavy' ? 1 : 0, slim = kind === 'fast' ? 1 : 0;
    for (const s of [-1, 1]) { const x = s < 0 ? -7 : 4; px(g, lo, x, -6, 3, 13); for (let y = -6; y < 7; y++) if ((y + 8 + phase) % 3 === 0) px(g, '#0a0a0e', x, y, 3, 1); px(g, s < 0 ? hex : lo, s < 0 ? -7 : 6, -6, 1, 13); }
    px(g, hex, -4 + slim, -5, 8 - slim * 2, 11); px(g, hi, -4 + slim, -5, 1, 10); px(g, lo, 3 - slim, -5, 1, 11); px(g, lo, -4, 5, 8, 1);
    px(g, lo, -3 - wide, -3, 6 + wide * 2, 7); px(g, hi, -2 - wide, -2, 4 + wide * 2, 5); px(g, hex, -1, -1, 3 + wide, 4);
    if (star >= 2 || kind === 'power') { px(g, hi, -2, -8, 1, 7); px(g, hi, 1, -8, 1, 7); px(g, lo, -1, -7, 2, 4); } else { px(g, hi, -1, star ? -8 : -7, 1, 7); px(g, lo, 0, star ? -8 : -7, 1, 7); }
    if (star >= 3) { px(g, '#ffffff', -1, 0, 2, 2); }
  },
  bullet(g, S, b) { const v = b.dir % 2; px(g, '#ffffff', -1, -1, 2, 2); px(g, b.pow > 1 ? '#ff6a3c' : '#b8b8b8', v ? (b.dir === 1 ? -2 : 1) : -1, v ? -1 : b.dir === 2 ? -2 : 1, v ? 1 : 2, v ? 2 : 1); },
  base(g, S, { hex, dead, hurt }) { const pal = { o: '#4a4e59', g: '#8f95a3', w: '#e8ebf0', t: hurt ? '#ffffff' : hex, T: mix(hex, '#000000', 0.4) }; (dead ? RUIN : FORT).forEach((r, y) => [...r].forEach((c, x) => { if (pal[c]) px(g, pal[c], x - 8, y - 8); })); },
  item(g, S, { kind, t }) {
    const on = Math.floor(t * 5) % 2; px(g, on ? '#f2483b' : '#ffffff', -8, -8, 16, 16); px(g, '#ffffff', -7, -7, 14, 14); px(g, '#2447b5', -6, -6, 12, 12);
    this.icons ||= {}; if (!this.icons[kind]) { const c = canvas(12, 12), q = c.getContext('2d'); q.scale(0.5, 0.5); q.fillStyle = '#fff'; q.fill(icon(kind), 'evenodd'); const d = q.getImageData(0, 0, 12, 12); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 105 ? 255 : 0; q.putImageData(d, 0, 0); this.icons[kind] = c; } g.drawImage(this.icons[kind], -6, -6);
  },
  shield(g, S, t) { const f = Math.floor(t * 12) % 2, c = f ? '#ffffff' : '#7fd6ff'; for (let i = -8; i < 8; i++) if ((i + 8 + f) % 3) { px(g, c, i, -9); px(g, c, i, 8); px(g, c, -9, i); px(g, c, 8, i); } },
  spawn(g, S, q) { const r = 2 + Math.floor(q * 24) % 4 * 2, c = '#ffffff'; px(g, c, -r, -1, r * 2, 2); px(g, c, -1, -r, 2, r * 2); px(g, '#7fd6ff', -2, -2, 4, 4); },
  part(g, S, p, q) {
    const x = Math.round(p.x * 4), y = Math.round(p.y * 4), z = Math.max(1, Math.round(p.size * 4 * (p.kind === 'smoke' ? 0.6 : 1 - q * 0.6)));
    if (p.kind === 'ring') { const n = 12, r = p.size * 4 * q; for (let i = 0; i < n; i++) px(g, '#ffffff', Math.round(x + Math.cos((i / n) * 6.283) * r), Math.round(y + Math.sin((i / n) * 6.283) * r), 2, 2); return; }
    if (p.kind === 'flash') { const r = Math.round(p.size * 4 * (0.6 + q * 0.6)); px(g, q < 0.4 ? '#ffffff' : '#fbbf24', x - r, y - (r >> 1), r * 2, r); px(g, q < 0.4 ? '#ffffff' : '#f2483b', x - (r >> 1), y - r, r, r * 2); return; }
    if (p.kind === 'smoke' && Math.floor(q * 12) % 2) return;
    px(g, p.kind === 'smoke' ? '#5c616c' : p.kind === 'spark' ? (q < 0.5 ? '#ffffff' : '#fbbf24') : p.col, x - (z >> 1), y - (z >> 1), z, z);
  },
  brick: '#d8682c',
  overlay(g, w, h, k) { // 扫描线和暗角
    if (this.crt?.width !== w || this.crt.height !== h) { const c = this.crt = canvas(w, h), q = c.getContext('2d'), n = Math.max(2, k); q.fillStyle = 'rgba(0,0,0,.2)'; for (let y = 0; y < h; y += n) q.fillRect(0, y + n - Math.max(1, n >> 2), w, Math.max(1, n >> 2)); const v = q.createRadialGradient(w / 2, h / 2, h * 0.55, w / 2, h / 2, w * 0.62); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.42)'); q.fillStyle = v; q.fillRect(0, 0, w, h); }
    g.drawImage(this.crt, 0, 0);
  },
};
