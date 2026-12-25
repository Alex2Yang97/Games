// 画矿石、拖船、船坞、噬矿虫。坐标以格为单位，原点在物体中心
const TAU = Math.PI * 2, INK = '#150f26';
function blob(c, n, r, seed, rough = 0.18) { c.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, k = r * (1 - rough * (0.5 + 0.5 * Math.sin(seed * 7.3 + i * 2.7))); c.lineTo(Math.cos(a) * k, Math.sin(a) * k); } c.closePath(); }
const fill = (c, s) => { c.fillStyle = s; c.fill(); }, line = (c, s, w = 0.18) => { c.strokeStyle = s; c.lineWidth = w; c.stroke(); };
const PAINT = {
  sand(c, o) { for (let i = 0; i < 4; i++) { const a = i * 1.7 + o.id; c.beginPath(); c.arc(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.45 - i * 0.05, 0, TAU); fill(c, i % 2 ? '#a9d84c' : '#d8ff7a'); line(c, INK, 0.12); } },
  prism(c) { c.beginPath(); for (const [x, y] of [[0, -1.5], [0.8, -0.6], [0.6, 1.1], [-0.5, 1.3], [-0.9, -0.4]]) c.lineTo(x, y); c.closePath(); fill(c, '#4aa9e0'); line(c, INK); c.beginPath(); c.moveTo(0, -1.4); c.lineTo(0.7, -0.6); c.lineTo(0, 0.1); c.lineTo(-0.8, -0.4); c.closePath(); fill(c, '#c4f1ff'); },
  ember(c, o, t) { blob(c, 9, 2, o.id); fill(c, '#5b2a2c'); line(c, INK); c.beginPath(); for (let i = 0; i < 3; i++) { const a = o.id + i * 2.1; c.moveTo(0, 0); c.lineTo(Math.cos(a) * 0.9, Math.sin(a) * 0.9); c.lineTo(Math.cos(a + 0.4) * 1.6, Math.sin(a + 0.4) * 1.6); } line(c, `hsl(${16 + 10 * Math.sin(t * 3 + o.id)} 100% 62%)`, 0.42); },
  core(c, o, t) { blob(c, 12, 3.2, o.id, 0.1); fill(c, '#a86b2d'); line(c, INK, 0.24); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; c.beginPath(); c.moveTo(Math.cos(a) * 2.7, Math.sin(a) * 2.7); c.lineTo(Math.cos(a + 0.5) * 1.5, Math.sin(a + 0.5) * 1.5); c.lineTo(Math.cos(a - 0.5) * 1.5, Math.sin(a - 0.5) * 1.5); c.closePath(); fill(c, '#d99a45'); } c.beginPath(); c.arc(0, 0, 1.35 + 0.1 * Math.sin(t * 4), 0, TAU); fill(c, '#ffe9a8'); },
  bubble(c, o, t) { const s = 1 + 0.06 * Math.sin(t * 3 + o.id); c.beginPath(); c.ellipse(0, 0, 1.5 * s, 1.5 / s, 0, 0, TAU); fill(c, 'rgba(255,179,240,.45)'); line(c, '#ffd3f7'); c.beginPath(); c.arc(-0.5, -0.5, 0.35, 0, TAU); fill(c, '#fff'); c.beginPath(); c.arc(0.45, 0.4, 0.5, 0, TAU); fill(c, '#e879d0'); },
  geode(c, o) { blob(c, 8, 1.8, o.id, 0.14); fill(c, '#8b7b9e'); line(c, INK); c.beginPath(); c.moveTo(-1.2, 0.1); for (let i = 1; i < 6; i++) c.lineTo(-1.2 + i * 0.45, i % 2 ? -0.4 : 0.3); line(c, '#f4e6ff', 0.26); },
  boom(c, o, t) { const hot = o.fuse && Math.sin(t * (30 - o.fuse * 5)) > 0; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.beginPath(); c.moveTo(Math.cos(a - 0.25) * 1.1, Math.sin(a - 0.25) * 1.1); c.lineTo(Math.cos(a) * 1.75, Math.sin(a) * 1.75); c.lineTo(Math.cos(a + 0.25) * 1.1, Math.sin(a + 0.25) * 1.1); fill(c, '#7c1238'); } c.beginPath(); c.arc(0, 0, 1.25, 0, TAU); fill(c, hot ? '#fff' : '#ff3b6b'); line(c, INK); c.beginPath(); c.moveTo(0.25, -0.85); c.lineTo(-0.4, 0.1); c.lineTo(0.05, 0.1); c.lineTo(-0.25, 0.85); c.lineTo(0.45, -0.15); c.lineTo(0, -0.15); c.closePath(); fill(c, hot ? '#ff3b6b' : '#fff3c4'); },
  comet(c, o, t) { blob(c, 7, 2.1, o.id, 0.2); fill(c, '#e9fbff'); line(c, '#7fe7ff', 0.3); c.beginPath(); c.arc(0, 0, 0.8 + 0.15 * Math.sin(t * 9), 0, TAU); fill(c, '#8ff0ff'); },
};
export function ore(c, o, t) { c.save(); c.rotate(o.spin); PAINT[o.kind](c, o, t); c.restore(); }

// 船身上的标志：颜色分不清时看形状
const MARKS = [(c) => c.arc(0, 0, 0.42, 0, TAU), (c) => c.rect(-0.38, -0.38, 0.76, 0.76), (c) => poly(c, 3), (c) => poly(c, 4), (c) => poly(c, 5), (c) => { c.rect(-0.45, -0.14, 0.9, 0.28); c.rect(-0.14, -0.45, 0.28, 0.9); }, (c) => c.rect(-0.45, -0.16, 0.9, 0.32), (c) => poly(c, 6)];
function poly(c, n) { for (let i = 0; i < n; i++) { const a = (i / n) * TAU - Math.PI / 2; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.52, Math.sin(a) * 0.52); } c.closePath(); }
export function mark(c, i, s) { c.beginPath(); MARKS[i % 8](c); fill(c, s); }

export function pod(c, p, hex, t) { // 圆罐小拖船：前面是钻环，罩子里坐着一团果冻驾驶员
  c.save(); c.rotate(p.a); const go = Math.hypot(p.ix, p.iy) > 0.12 && !p.stun;
  if (go || p.boost) for (const s of [-1, 1]) { const l = (p.boost ? 3.4 : 1.3) + Math.random() * 0.7; c.beginPath(); c.moveTo(-1.3, s * 0.95 - 0.35); c.lineTo(-1.3 - l, s * 0.95); c.lineTo(-1.3, s * 0.95 + 0.35); fill(c, p.boost ? '#fff3c4' : '#8ff0ff'); }
  c.fillStyle = '#3a3152'; for (const s of [-1, 1]) { c.beginPath(); c.roundRect(-1.5, s * 0.95 - 0.5, 1.7, 1, 0.35); c.fill(); }
  const spin = (t * (p.dig > 0.05 ? 16 : 3)) % 1; c.beginPath(); c.moveTo(1.1, -1); c.lineTo(2.5, 0); c.lineTo(1.1, 1); c.closePath(); fill(c, '#cfd6e6'); line(c, INK, 0.16); c.beginPath(); for (const k of [spin * 0.5, 0.5 + spin * 0.5]) { const x = 1.1 + k * 1.3, w = 1 - k; c.moveTo(x, -w); c.lineTo(x + 0.25, w * 0.8); } line(c, '#7b86a3', 0.16);
  c.beginPath(); c.arc(0, 0, 1.55, 0, TAU); fill(c, hex); line(c, INK, 0.2); c.rotate(-p.a);
  c.beginPath(); c.arc(0, 0, 1.08, 0, TAU); fill(c, '#d9f6ff'); c.beginPath(); c.arc(0, 0.25, 0.8, Math.PI, 0); c.quadraticCurveTo(0.8, 0.95, 0, 0.98); c.quadraticCurveTo(-0.8, 0.95, -0.8, 0.25); fill(c, hex);
  const ex = Math.cos(p.a) * 0.2, ey = Math.sin(p.a) * 0.16; for (const s of [-1, 1]) { if (p.stun) { c.beginPath(); c.moveTo(s * 0.32 - 0.16, -0.06); c.lineTo(s * 0.32 + 0.16, 0.26); c.moveTo(s * 0.32 + 0.16, -0.06); c.lineTo(s * 0.32 - 0.16, 0.26); line(c, INK, 0.12); } else { c.beginPath(); c.arc(s * 0.32 + ex * 0.4, 0.1 + ey * 0.4, 0.24, 0, TAU); fill(c, '#fff'); c.beginPath(); c.arc(s * 0.32 + ex, 0.1 + ey, 0.13, 0, TAU); fill(c, INK); } }
  c.beginPath(); c.arc(-0.42, -0.5, 0.2, 0, TAU); fill(c, 'rgba(255,255,255,.85)'); c.restore();
  if (p.stun) for (let i = 0; i < 3; i++) { const a = t * 6 + (i * TAU) / 3; c.save(); c.translate(Math.cos(a) * 1.9, -1.7 + Math.sin(a) * 0.5); c.beginPath(); poly(c, 5); fill(c, '#ffe08a'); c.restore(); }
}
export function dock(c, d, hex, t, glyph) { // 船坞：转动的卡环和引导灯
  const g = c.createRadialGradient(0, 0, 1, 0, 0, d.r * 1.5); g.addColorStop(0, hex + '66'); g.addColorStop(1, hex + '00'); c.fillStyle = g; c.fillRect(-d.r * 1.5, -d.r * 1.5, d.r * 3, d.r * 3);
  c.beginPath(); c.arc(0, 0, d.r, 0, TAU); fill(c, 'rgba(21,15,38,.72)'); line(c, hex, 0.35);
  c.save(); c.rotate(t * 0.25); for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); c.beginPath(); c.moveTo(d.r - 0.3, -0.8); c.lineTo(d.r + 1.1, -0.45); c.lineTo(d.r + 1.1, 0.45); c.lineTo(d.r - 0.3, 0.8); c.closePath(); fill(c, hex); } c.restore();
  c.save(); c.translate(0, -d.r * 0.56); c.scale(1.5, 1.5); mark(c, glyph, hex); c.restore();
}
export function grub(c, g, t) { // 噬矿虫：一串发光的环节
  c.save(); c.rotate(g.a); const w = g.stun ? 0 : t * 7;
  for (let i = 5; i >= 0; i--) { c.beginPath(); c.arc(-i * 1.15, Math.sin(w - i * 0.9) * 0.55, 1.5 - i * 0.16, 0, TAU); fill(c, i % 2 ? '#5e8f3a' : '#8ccf4f'); line(c, INK, 0.16); }
  const j = g.eat ? 0.35 + 0.3 * Math.abs(Math.sin(t * 12)) : 0.25; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0.9, s * 0.9); c.lineTo(2.4, s * j); c.lineTo(1.2, s * 0.25); fill(c, '#f3e6c0'); line(c, INK, 0.12); c.beginPath(); c.arc(0.3, s * 0.6, 0.3, 0, TAU); fill(c, g.stun ? '#777' : '#ff4a4a'); } c.restore();
}
