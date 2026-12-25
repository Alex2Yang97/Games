// 画风共用的小工具
import { W, H, BRICK, STEEL } from '../sim/maps.js';
import { ITEM_ICON } from '../shared.js';

export const TAU = Math.PI * 2;
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export const alpha = (h, a) => `rgba(${rgb(h).join()},${a})`;
// 固定的伪随机：同一个位置每次画出来都一样
export const hash = (x, y, k = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };
export const solid = (k) => k === BRICK || k === STEEL;
export function cells(w, box, fn) {
  const [x0, y0, x1, y1] = box;
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) fn(w.grid[y * W + x], x, y);
}
// 某类格子的外轮廓线段：和邻居不同才画
export function edges(w, box, kind, fn) {
  cells(w, box, (k, x, y) => {
    if (k !== kind) return; const n = (i, j) => (i < 0 || j < 0 || i >= W || j >= H ? -1 : w.grid[j * W + i]);
    if (n(x, y - 1) !== k) fn(x, y, x + 1, y); if (n(x, y + 1) !== k) fn(x, y + 1, x + 1, y + 1);
    if (n(x - 1, y) !== k) fn(x, y, x, y + 1); if (n(x + 1, y) !== k) fn(x + 1, y, x + 1, y + 1);
  });
}
const icons = {};
export function icon(kind) { // SVG 图标转成画布路径，24×24
  if (icons[kind]) return icons[kind]; const p = new Path2D(), s = ITEM_ICON[kind];
  for (const m of s.matchAll(/ d="([^"]+)"/g)) p.addPath(new Path2D(m[1]));
  for (const m of s.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)) { const c = new Path2D(); c.arc(+m[1], +m[2], +m[3], 0, TAU); p.addPath(c); }
  return (icons[kind] = p);
}
export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
export function star(g, x, y, r, n = 5, inner = 0.42) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r * inner : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); }
