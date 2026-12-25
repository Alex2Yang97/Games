// 手绘草稿：方格纸、抖动的墨线、蜡笔涂色；线条每秒换几次，像翻页动画
import { BRICK, STEEL, BUSH, ICE, W, H } from '../sim/maps.js';
import { TAU, alpha, cells, edges, hash, icon, mix, star as starPath } from './draw.js';

const INK = '#2b2b38';
const wob = (x, y, k) => (hash(x, y, k) - 0.5) * 0.24;
function sketch(g, pts, S, seed, close = true) { // 手抖的多边形
  g.beginPath(); pts.forEach(([x, y], i) => { const a = (x + wob(x, y, seed) * 0.7) * S, b = (y + wob(y, x, seed + 5) * 0.7) * S; if (i) { const [p, q] = pts[i - 1]; g.quadraticCurveTo(((p + x) / 2 + wob(x + p, q, seed + 9)) * S, ((q + y) / 2 + wob(q + y, p, seed + 7)) * S, a, b); } else g.moveTo(a, b); }); if (close) g.closePath();
}
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
function crayon(g, hex, S, seed, r = 2) { // 在已有路径里涂蜡笔
  g.save(); g.clip(); g.fillStyle = mix(hex, '#fbf8ef', 0.42); g.fillRect(-r * 1.5 * S, -r * 1.5 * S, r * 3 * S, r * 3 * S); g.strokeStyle = alpha(hex, 0.85); g.lineWidth = S * 0.17; g.beginPath(); for (let i = -r * 2; i < r * 2; i += 0.3) { g.moveTo((i + wob(i, 1, seed)) * S, -r * S); g.lineTo((i + r + wob(i, 2, seed)) * S, r * S); } g.stroke(); g.restore();
}
const pen = (g, S, c = INK, w = 0.14) => { g.strokeStyle = c; g.lineWidth = Math.max(1, w * S); g.lineCap = g.lineJoin = 'round'; };

export default {
  id: 'paper', cell: 0, turn: true, boil: 3, tag: '700 {s}px "Chalkboard SE","Comic Sans MS","Kaiti SC",KaiTi,cursive', light: true, brick: '#c4532e',
  floor(g, S, w) {
    g.fillStyle = '#faf7ee'; g.fillRect(0, 0, W * S, H * S); g.lineWidth = 1; g.strokeStyle = 'rgba(96,140,200,.24)'; g.beginPath(); for (let x = 0; x <= W; x += 2) { g.moveTo(x * S, 0); g.lineTo(x * S, H * S); } for (let y = 0; y <= H; y += 2) { g.moveTo(0, y * S); g.lineTo(W * S, y * S); } g.stroke();
    g.fillStyle = 'rgba(120,105,70,.05)'; for (let i = 0; i < 900; i++) g.fillRect(hash(i, 1) * W * S, hash(i, 2) * H * S, S * 0.25, S * 0.12);
    pen(g, S, 'rgba(80,160,205,.75)', 0.1); g.beginPath(); cells(w, [0, 0, 95, 51], (k, x, y) => { if (k !== ICE) return; g.fillStyle = 'rgba(150,210,235,.32)'; g.fillRect(x * S, y * S, S, S); if ((x + y) % 4 === 0 && hash(x, y) > 0.35) { g.moveTo(x * S, (y + 0.9) * S); g.lineTo((x + 0.9) * S, y * S); } }); g.stroke();
  },
  walls(g, S, w, area) {
    pen(g, S, '#c4532e', 0.2);
    cells(w, area, (k, x, y) => { if (k === BRICK) { g.fillStyle = '#f0b594'; g.fillRect(x * S, y * S, S, S); } if (k === STEEL) { g.fillStyle = '#c3cad6'; g.fillRect(x * S, y * S, S, S); } });
    g.beginPath(); cells(w, area, (k, x, y) => { if (k === BRICK) for (let i = 0; i < 2; i++) { g.moveTo((x + 0.1 + i * 0.5) * S, (y + 0.95 + wob(x, y, i)) * S); g.lineTo((x + 0.45 + i * 0.5) * S, (y + 0.1 + wob(y, x, i)) * S); } }); g.stroke();
    pen(g, S, '#7a2f18', 0.09); g.beginPath(); cells(w, area, (k, x, y) => { if (k !== BRICK) return; if (y % 2) { g.moveTo(x * S, (y + 1 + wob(x, y, 3) * 0.5) * S); g.lineTo((x + 1) * S, (y + 1 + wob(x + 1, y, 3) * 0.5) * S); } if (x % 2 === ((y >> 1) & 1)) { g.moveTo((x + 1) * S, y * S); g.lineTo((x + 1 + wob(x, y, 4)) * S, (y + 1) * S); } }); g.stroke();
    pen(g, S, '#66708a', 0.1); g.beginPath(); cells(w, area, (k, x, y) => { if (k === STEEL) { g.moveTo(x * S, y * S); g.lineTo((x + 1) * S, (y + 1) * S); g.moveTo((x + 1) * S, y * S); g.lineTo(x * S, (y + 1) * S); } }); g.stroke();
    for (const kind of [BRICK, STEEL]) { pen(g, S, INK, 0.17); g.beginPath(); edges(w, area, kind, (a, b, c, d) => { g.moveTo((a + wob(a, b, 1)) * S, (b + wob(b, a, 2)) * S); g.lineTo((c + wob(c, d, 1)) * S, (d + wob(d, c, 2)) * S); }); g.stroke(); }
  },
  bush(g, S, w) {
    const at = []; cells(w, [0, 0, 95, 51], (k, x, y) => { if (k === BUSH && x % 2 === 0 && y % 2 === 0) at.push([x + 1 + wob(x, y, 1) * 2, y + 1 + wob(y, x, 2) * 2]); });
    g.fillStyle = 'rgba(196,224,160,.93)'; for (const [x, y] of at) { g.beginPath(); g.arc(x * S, y * S, 1.35 * S, 0, TAU); g.fill(); }
    for (const [x, y] of at) { pen(g, S, hash(x, y) > 0.5 ? '#4c9440' : '#357a35', 0.16); g.beginPath(); for (let i = 0; i < 26; i++) { const a = i * 0.75, r = 0.25 + (i / 26) * 1.05 + wob(i, x, 3); g.lineTo((x + Math.cos(a) * r) * S, (y + Math.sin(a) * r) * S); } g.stroke(); }
  },
  water(g, S, x, y, t) { const f = Math.floor(t * 3) % 3; g.fillStyle = 'rgba(160,200,240,.6)'; g.fillRect(x * S, y * S, S * 2, S * 2); pen(g, S, '#3d74c9', 0.13); g.beginPath(); for (const j of [0.6, 1.5]) for (let i = 0; i <= 4; i++) g[i ? 'lineTo' : 'moveTo']((x + i / 2) * S, (y + j + Math.sin((x + i / 2) * 2.2 + f * 2 + j * 3) * 0.2) * S); g.stroke(); },
  tank(g, S, { hex, kind, star, phase }) {
    const k = phase * 11 + 3, hw = kind === 'fast' ? 0.9 : 1.15; g.fillStyle = '#fbf8ef'; g.fillRect(-1.85 * S, -1.8 * S, 3.7 * S, 3.6 * S);
    for (const x of [-1.85, 1.1]) { sketch(g, box(x, -1.8, 0.75, 3.6), S, k); g.fillStyle = '#8b8a94'; g.fill(); pen(g, S); g.stroke(); g.beginPath(); for (let i = 0; i < 6; i++) { const y = -1.6 + ((i * 0.6 + phase * 0.2) % 3.3); g.moveTo(x * S, y * S); g.lineTo((x + 0.75) * S, (y + wob(i, x, k)) * S); } g.stroke(); }
    const hull = () => sketch(g, box(-hw, -1.5, hw * 2, 3), S, k + 1); hull(); crayon(g, hex, S, k); hull(); pen(g, S, INK, 0.17); g.stroke();
    const l = star ? 2.45 : 2.15, gun = (x) => { sketch(g, box(x - 0.17, -l, 0.34, l - 0.4), S, k + 2); g.fillStyle = '#fbf8ef'; g.fill(); pen(g, S, INK, 0.14); g.stroke(); }; if (star >= 2 || kind === 'power') { gun(-0.32); gun(0.32); } else gun(0);
    const n = 9, r = kind === 'heavy' ? 1.05 : 0.8; sketch(g, Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r]), S, k + 3); g.fillStyle = mix(hex, '#fbf8ef', 0.2); g.fill(); pen(g, S, INK, 0.16); g.stroke();
    if (star >= 3) { g.fillStyle = '#ffd23d'; starPath(g, 0, 0, 0.6 * S); g.fill(); pen(g, S, INK, 0.08); g.stroke(); }
  },
  bullet(g, S, b, dx, dy) { g.fillStyle = b.pow > 1 ? '#d9372c' : INK; g.beginPath(); g.arc(0, 0, S * 0.36, 0, TAU); g.fill(); pen(g, S, 'rgba(43,43,56,.55)', 0.1); g.beginPath(); for (const o of [-0.25, 0.25]) { g.moveTo((-dx * 0.7 + dy * o) * S, (-dy * 0.7 + dx * o) * S); g.lineTo((-dx * 1.9 + dy * o) * S, (-dy * 1.9 + dx * o) * S); } g.stroke(); },
  base(g, S, { hex, dead, hurt, t }) {
    const k = Math.floor(t * 4) % 3; g.fillStyle = '#fbf8ef'; g.fillRect(-1.95 * S, -1.95 * S, 3.9 * S, 3.9 * S);
    if (dead) { pen(g, S, INK, 0.2); g.beginPath(); for (let i = 0; i < 40; i++) g.lineTo((hash(i, k) - 0.5) * 3.4 * S, (hash(i, k, 2) - 0.3) * 2.4 * S); g.stroke(); return; }
    sketch(g, [[-1.7, 1.8], [-1.7, -0.4], [-1.05, -0.4], [-1.05, 0], [-0.4, 0], [-0.4, -0.4], [0.4, -0.4], [0.4, 0], [1.05, 0], [1.05, -0.4], [1.7, -0.4], [1.7, 1.8]], S, k); g.fillStyle = hurt ? '#ffb8ae' : '#dcd8cc'; g.fill(); pen(g, S, INK, 0.17); g.stroke(); g.beginPath(); g.arc(0, 1.8 * S, 0.5 * S, Math.PI, 0); g.fillStyle = INK; g.fill();
    g.beginPath(); g.moveTo(0, -0.4 * S); g.lineTo(0, -1.85 * S); g.stroke(); sketch(g, [[0, -1.85], [1.3, -1.5 + wob(k, 1, 2)], [0, -1.05]], S, k); g.fillStyle = hex; g.fill(); g.stroke();
  },
  item(g, S, { kind, t }) { const k = Math.floor(t * 4) % 3; g.rotate(Math.sin(t * 3) * 0.08); sketch(g, box(-1.6, -1.6, 3.2, 3.2), S, k); g.fillStyle = '#ffe682'; g.fill(); pen(g, S, INK, 0.16); g.stroke(); g.scale(S / 11, S / 11); g.translate(-12, -12); g.fillStyle = INK; g.fill(icon(kind), 'evenodd'); },
  shield(g, S, t) { const k = Math.floor(t * 8) % 3; pen(g, S, '#2f8fd0', 0.17); sketch(g, Array.from({ length: 13 }, (_, i) => [Math.cos((i / 13) * TAU) * 2.7, Math.sin((i / 13) * TAU) * 2.7]), S, k); g.stroke(); },
  spawn(g, S, q) { pen(g, S, INK, 0.15); g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r = 1 + q * 1.8; g.moveTo(Math.cos(a) * r * S, Math.sin(a) * r * S); g.lineTo(Math.cos(a) * (r + 0.8) * S, Math.sin(a) * (r + 0.8) * S); } g.stroke(); },
  part(g, S, p, q) {
    const x = p.x * S, y = p.y * S, k = Math.floor(q * 5);
    if (p.kind === 'flash') { starPath(g, x, y, p.size * S * (0.75 + q * 0.5), 9, 0.55); g.fillStyle = q < 0.45 ? '#ffd23d' : '#f58b3c'; g.globalAlpha = q > 0.75 ? (1 - q) * 4 : 1; g.fill(); pen(g, S, INK, 0.15); g.stroke(); }
    else if (p.kind === 'smoke') { g.globalAlpha = 1 - q; pen(g, S, '#77767f', 0.12); g.beginPath(); for (let i = 0; i < 12; i++) { const a = i * 0.8, r = p.size * (0.3 + q) * (i / 12) * 1.4 + wob(i, k, 1); g.lineTo(x + Math.cos(a) * r * S, y + Math.sin(a) * r * S); } g.stroke(); }
    else if (p.kind === 'ring') { g.globalAlpha = 1 - q; pen(g, S, INK, 0.12); g.beginPath(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r = p.size * Math.sqrt(q); g.moveTo(x + Math.cos(a) * r * 0.75 * S, y + Math.sin(a) * r * 0.75 * S); g.lineTo(x + Math.cos(a) * r * S, y + Math.sin(a) * r * S); } g.stroke(); }
    else { g.globalAlpha = Math.min(1, (1 - q) * 2.5); pen(g, S, p.kind === 'spark' ? INK : p.col, 0.16); g.translate(x, y); g.rotate(p.rot + k); const s = p.size * S * 0.6; if (p.kind === 'spark') { g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); } else { g.beginPath(); g.rect(-s, -s, s * 2, s * 1.4); } g.stroke(); }
  },
  scorch(g, S, x, y) { pen(g, S, 'rgba(60,58,70,.3)', 0.14); g.beginPath(); for (let i = 0; i < 26; i++) g.lineTo((x + (hash(i, x) - 0.5) * 3.6) * S, (y + (hash(i, y, 2) - 0.5) * 3) * S); g.stroke(); },
  track(g, S) { g.fillStyle = 'rgba(70,68,84,.13)'; g.fillRect(-1.6 * S, -0.1 * S, 0.5 * S, 0.12 * S); g.fillRect(1.1 * S, -0.1 * S, 0.5 * S, 0.12 * S); },
};
