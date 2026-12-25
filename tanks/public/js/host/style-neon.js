// 霓虹夜战：深色底、发光轮廓线、拖尾
import { BRICK, STEEL, BUSH, ICE, W, H } from '../sim/maps.js';
import { TAU, alpha, cells, edges, hash, icon, mix, star as starPath } from './draw.js';

const line = (g, S, c, w, blur, draw) => { g.save(); g.strokeStyle = c; g.lineWidth = Math.max(1, w * S); g.lineCap = g.lineJoin = 'round'; g.shadowColor = c; g.shadowBlur = blur * S; g.beginPath(); draw(); g.stroke(); g.restore(); };
let dots = {}; const dot = (hex) => { if (!dots[hex]) { const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d'), q = g.createRadialGradient(24, 24, 0, 24, 24, 24); q.addColorStop(0, '#fff'); q.addColorStop(0.22, hex); q.addColorStop(1, alpha(hex, 0)); g.fillStyle = q; g.fillRect(0, 0, 48, 48); dots[hex] = c; } return dots[hex]; };

export default {
  id: 'neon', cell: 0, turn: true, tag: '600 {s}px "Avenir Next","PingFang SC","Microsoft YaHei",sans-serif', brick: '#ff5c9a',
  floor(g, S, w) {
    g.fillStyle = '#080717'; g.fillRect(0, 0, W * S, H * S); g.lineWidth = 1;
    for (let x = 0; x <= W; x += 4) { g.strokeStyle = x % 16 ? 'rgba(94,84,200,.14)' : 'rgba(94,84,200,.32)'; g.beginPath(); g.moveTo(x * S, 0); g.lineTo(x * S, H * S); g.stroke(); }
    for (let y = 0; y <= H; y += 4) { g.strokeStyle = y % 16 ? 'rgba(94,84,200,.14)' : 'rgba(94,84,200,.32)'; g.beginPath(); g.moveTo(0, y * S); g.lineTo(W * S, y * S); g.stroke(); }
    cells(w, [0, 0, 95, 51], (k, x, y) => { if (k !== ICE) return; g.fillStyle = 'rgba(130,205,255,.15)'; g.fillRect(x * S, y * S, S, S); if ((x + y) % 4 === 0) { g.strokeStyle = 'rgba(190,232,255,.3)'; g.beginPath(); g.moveTo(x * S, (y + 1) * S); g.lineTo((x + 1) * S, y * S); g.stroke(); } });
  },
  walls(g, S, w, box) {
    cells(w, box, (k, x, y) => {
      if (k === BRICK) { g.fillStyle = 'rgba(255,72,140,.17)'; g.fillRect(x * S, y * S, S, S); g.fillStyle = 'rgba(255,120,170,.3)'; g.fillRect(x * S, (y + 1) * S - 1, S, 1); if ((x + y) % 2) g.fillRect((x + 1) * S - 1, y * S, 1, S); }
      if (k === STEEL) { g.fillStyle = 'rgba(150,170,255,.24)'; g.fillRect(x * S, y * S, S, S); if ((x + y) % 2 === 0) { g.fillStyle = 'rgba(200,214,255,.22)'; g.fillRect(x * S, y * S, S, S); } }
    });
    line(g, S, '#ff5c9a', 0.14, 0.8, () => edges(w, box, BRICK, (a, b, c, d) => { g.moveTo(a * S, b * S); g.lineTo(c * S, d * S); }));
    line(g, S, '#c3d0ff', 0.17, 0.8, () => edges(w, box, STEEL, (a, b, c, d) => { g.moveTo(a * S, b * S); g.lineTo(c * S, d * S); }));
  },
  bush(g, S, w) {
    cells(w, [0, 0, 95, 51], (k, x, y) => { if (k === BUSH) { g.fillStyle = 'rgba(10,48,34,.78)'; g.fillRect(x * S, y * S, S, S); } });
    line(g, S, '#2ee68b', 0.1, 0.5, () => { cells(w, [0, 0, 95, 51], (k, x, y) => { if (k !== BUSH || (x + y) % 2) return; const a = (x + 0.2 + hash(x, y) * 0.6) * S, b = (y + 0.9) * S; g.moveTo(a, b); g.lineTo(a - S * 0.45, b - S * 0.8); g.moveTo(a, b); g.lineTo(a + S * 0.4, b - S * 0.9); }); });
  },
  water(g, S, x, y, t) { g.fillStyle = 'rgba(16,64,150,.5)'; g.fillRect(x * S, y * S, S * 2, S * 2); g.strokeStyle = `rgba(60,170,255,${0.35 + 0.3 * Math.sin(t * 2 + x * 0.5 + y)})`; g.lineWidth = Math.max(1, S * 0.1); g.beginPath(); for (let i = 0; i <= 4; i++) g.lineTo((x + i / 2) * S, (y + 1 + Math.sin((x + i / 2) * 1.6 + t * 2.4 + y) * 0.35) * S); g.stroke(); },
  tank(g, S, { hex, kind, star, phase }) {
    const u = S, hot = mix(hex, '#ffffff', 0.55), hw = kind === 'fast' ? 0.85 : 1.1; g.fillStyle = '#0b0a1d'; g.fillRect(-1.85 * u, -1.8 * u, 3.7 * u, 3.6 * u);
    line(g, S, hex, 0.13, 0.7, () => { for (const x of [-1.85, 1.15]) { g.rect(x * u, -1.8 * u, 0.7 * u, 3.6 * u); for (let i = 0; i < 5; i++) { const y = -1.75 + ((i * 0.72 + phase * 0.18) % 3.5); g.moveTo(x * u, y * u); g.lineTo((x + 0.7) * u, y * u); } } });
    g.fillStyle = alpha(hex, 0.32); g.fillRect(-hw * u, -1.45 * u, hw * 2 * u, 2.95 * u);
    line(g, S, hot, 0.17, 0.9, () => { g.rect(-hw * u, -1.45 * u, hw * 2 * u, 2.95 * u); if (kind === 'heavy') { g.rect(-1.45 * u, -1.1 * u, 2.9 * u, 2.3 * u); } });
    line(g, S, '#ffffff', 0.2, 1, () => { const l = star ? 2.5 : 2.2; if (star >= 2 || kind === 'power') { g.moveTo(-0.32 * u, -0.6 * u); g.lineTo(-0.32 * u, -l * u); g.moveTo(0.32 * u, -0.6 * u); g.lineTo(0.32 * u, -l * u); } else { g.moveTo(0, -0.7 * u); g.lineTo(0, -l * u); } g.moveTo(0.72 * u, 0); g.arc(0, 0, 0.72 * u, 0, TAU); });
    if (star >= 3) { g.fillStyle = '#ffe45c'; starPath(g, 0, 0, 0.55 * u); g.fill(); }
  },
  bullet(g, S, b, dx, dy, hex) { const c = b.pow > 1 ? '#ff7a3c' : hex; g.globalCompositeOperation = 'lighter'; const q = g.createLinearGradient(-dx * 4.5 * S, -dy * 4.5 * S, 0, 0); q.addColorStop(0, alpha(c, 0)); q.addColorStop(1, alpha(c, 0.95)); g.strokeStyle = q; g.lineCap = 'round'; g.lineWidth = S * 0.4; g.beginPath(); g.moveTo(-dx * 4.5 * S, -dy * 4.5 * S); g.lineTo(0, 0); g.stroke(); g.drawImage(dot(c), -S, -S, S * 2, S * 2); },
  base(g, S, { hex, dead, hurt, t }) {
    g.fillStyle = '#0b0a1d'; g.fillRect(-1.9 * S, -1.9 * S, 3.8 * S, 3.8 * S); const c = dead ? '#4a4670' : hurt ? '#ffffff' : hex;
    line(g, S, c, 0.18, 1, () => { g.rect(-1.75 * S, -1.75 * S, 3.5 * S, 3.5 * S); if (dead) { g.moveTo(-1.1 * S, -1.1 * S); g.lineTo(1.1 * S, 1.1 * S); g.moveTo(1.1 * S, -1.1 * S); g.lineTo(-1.1 * S, 1.1 * S); } }); if (dead) return;
    const r = 0.95 + 0.12 * Math.sin(t * 3); g.save(); g.rotate(t * 0.8); g.fillStyle = alpha(hex, 0.45); line(g, S, mix(c, '#ffffff', 0.6), 0.17, 1.2, () => { g.moveTo(0, -r * S); g.lineTo(r * S, 0); g.lineTo(0, r * S); g.lineTo(-r * S, 0); g.closePath(); g.fill(); }); g.restore();
  },
  item(g, S, { kind, t }) { const c = '#ffe45c'; g.fillStyle = 'rgba(12,10,34,.85)'; g.beginPath(); g.arc(0, 0, 1.75 * S, 0, TAU); g.fill(); line(g, S, c, 0.15, 1, () => { g.arc(0, 0, 1.75 * S, t * 2, t * 2 + 4.6); }); g.scale(S / 11, S / 11); g.translate(-12, -12); g.shadowColor = c; g.shadowBlur = S; g.fillStyle = '#fffbd6'; g.fill(icon(kind), 'evenodd'); },
  shield(g, S, t) { line(g, S, '#8df6ff', 0.14, 1, () => { for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU + t * 1.5; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 2.75 * S, Math.sin(a) * 2.75 * S); } }); },
  spawn(g, S, q) { line(g, S, '#ffffff', 0.15, 1, () => { const r = (3.8 - q * 2) * S; g.rect(-r, -r, r * 2, r * 2); }); },
  part(g, S, p, q) {
    const x = p.x * S, y = p.y * S; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - q; if (p.kind === 'smoke') return;
    if (p.kind === 'ring') { g.strokeStyle = p.col; g.lineWidth = S * 0.4 * (1 - q); g.beginPath(); g.arc(x, y, p.size * S * Math.sqrt(q), 0, TAU); g.stroke(); return; }
    if (p.kind === 'flash') { const r = p.size * S * (1 + q); g.drawImage(dot(p.col), x - r, y - r, r * 2, r * 2); return; }
    g.strokeStyle = p.kind === 'spark' ? '#ffffff' : p.col; g.lineWidth = Math.max(1, S * 0.15); g.beginPath(); g.moveTo(x, y); g.lineTo(x - p.vx * S * 0.07, y - p.vy * S * 0.07); g.stroke();
  },
};
