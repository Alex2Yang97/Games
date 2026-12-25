// 现代写实：俯视光照（光从左上来）、投影、硝烟、履带印和弹坑
import { BRICK, STEEL, BUSH, ICE, WATER, W, H } from '../sim/maps.js';
import { TAU, alpha, canvas, cells, hash, icon, mix, rr, solid } from './draw.js';

const blob = (g, x, y, r, c0, c1) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
let puff; // 预先画好的烟团，避免每帧建渐变
const smoke = () => { if (!puff) { puff = canvas(64, 64); blob(puff.getContext('2d'), 32, 32, 32, 'rgba(52,48,44,.75)', 'rgba(52,48,44,0)'); } return puff; };
let fire; const glow = () => { if (!fire) { fire = canvas(64, 64); const g = fire.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,250,220,1)'); q.addColorStop(0.3, 'rgba(255,190,80,.85)'); q.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); } return fire; };

export default {
  id: 'modern', cell: 0, turn: true, tag: '600 {s}px "Avenir Next Condensed","Roboto Condensed","PingFang SC","Microsoft YaHei",sans-serif', brick: '#a2573a',
  floor(g, S, w) {
    g.fillStyle = '#7b7a5c'; g.fillRect(0, 0, W * S, H * S);
    for (let i = 0; i < 90; i++) { const c = ['#8b8765', '#6a6d4c', '#83775a', '#5f6846'][i % 4]; blob(g, hash(i, 1) * W * S, hash(i, 2) * H * S, (4 + hash(i, 3) * 11) * S, alpha(c, 0.55), alpha(c, 0)); }
    for (let i = 0; i < 2600; i++) { const s = (0.05 + hash(i, 6) * 0.13) * S; g.fillStyle = hash(i, 7) > 0.5 ? 'rgba(40,38,24,.28)' : 'rgba(215,205,165,.2)'; g.fillRect(hash(i, 4) * W * S, hash(i, 5) * H * S, s, s); }
    for (let i = 0; i < 240; i++) { const x = hash(i, 8) * W * S, y = hash(i, 9) * H * S; g.strokeStyle = 'rgba(74,92,44,.55)'; g.lineWidth = S * 0.07; g.beginPath(); for (let j = -1; j < 2; j++) { g.moveTo(x, y); g.lineTo(x + j * S * 0.25, y - S * (0.35 + hash(i, j + 20) * 0.3)); } g.stroke(); }
    cells(w, [0, 0, 95, 51], (k, x, y) => { if (k === ICE) { g.fillStyle = hash(x >> 1, y >> 1, 2) > 0.5 ? '#c3d8de' : '#b7cfd8'; g.fillRect(x * S, y * S, S + 0.5, S + 0.5); } if (k === WATER) { g.fillStyle = '#4f4a35'; g.fillRect((x - 0.35) * S, (y - 0.35) * S, S * 1.7, S * 1.7); } });
    g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = Math.max(1, S * 0.06); g.beginPath(); cells(w, [0, 0, 95, 51], (k, x, y) => { if (k === ICE && hash(x, y, 5) > 0.93) { g.moveTo(x * S, y * S); g.lineTo((x + 1.5 * hash(x, y, 6)) * S, (y + 1.6) * S); } }); g.stroke();
  },
  walls(g, S, w, box) {
    g.fillStyle = 'rgba(20,18,10,.36)'; cells(w, box, (k, x, y) => { if (solid(k)) g.fillRect((x + 0.35) * S, (y + 0.45) * S, S * 1.15, S * 1.2); });
    cells(w, box, (k, x, y) => {
      const X = x * S, Y = y * S, h = hash(x, y);
      if (k === BRICK) {
        g.fillStyle = '#54301f'; g.fillRect(X, Y, S, S); const off = y % 2 ? 0 : 0.5, c = mix('#a2573a', h > 0.5 ? '#c27a50' : '#7d3f2a', hash(x, y, 2) * 0.6); g.fillStyle = c;
        const a = S * 0.07; if (((x + (off ? 1 : 0)) & 1) === 0) g.fillRect(X + a, Y + a, S - a, S - a * 2); else g.fillRect(X, Y + a, S - a, S - a * 2); g.fillStyle = 'rgba(255,225,190,.22)'; g.fillRect(X, Y + a, S, a * 1.4);
      } else if (k === STEEL) {
        const l = x % 2 === 0, t = y % 2 === 0, e = S * 0.16; g.fillStyle = mix('#7f8a90', '#99a4a8', hash(x >> 1, y >> 1)); g.fillRect(X, Y, S, S);
        g.fillStyle = 'rgba(255,255,255,.42)'; if (t) g.fillRect(X, Y, S, e); if (l) g.fillRect(X, Y, e, S); g.fillStyle = 'rgba(20,26,32,.5)'; if (!t) g.fillRect(X, Y + S - e, S, e); if (!l) g.fillRect(X + S - e, Y, e, S);
        g.fillStyle = 'rgba(30,36,42,.65)'; g.beginPath(); g.arc(X + S * (l ? 0.42 : 0.58), Y + S * (t ? 0.42 : 0.58), S * 0.1, 0, TAU); g.fill();
      }
    });
  },
  bush(g, S, w) {
    const at = []; cells(w, [0, 0, 95, 51], (k, x, y) => { if (k === BUSH && (x + y) % 2 === 0) at.push([x + hash(x, y) * 0.9, y + hash(x, y, 2) * 0.9, 1 + hash(x, y, 3) * 0.55]); });
    g.fillStyle = 'rgba(16,20,8,.3)'; for (const [x, y, r] of at) { g.beginPath(); g.arc((x + 0.6) * S, (y + 0.75) * S, r * S, 0, TAU); g.fill(); }
    for (const [x, y, r] of at) { g.fillStyle = mix('#33501f', '#48682a', hash(x, y, 4)); g.beginPath(); g.arc(x * S, y * S, r * S, 0, TAU); g.fill(); }
    for (const [x, y, r] of at) { g.fillStyle = alpha(hash(x, y, 5) > 0.5 ? '#7c9c3f' : '#66883a', 0.75); for (let i = 0; i < 5; i++) { const a = hash(x, i, 6) * TAU, d = r * hash(y, i, 7) * 0.7; g.beginPath(); g.ellipse((x - 0.18 + Math.cos(a) * d) * S, (y - 0.22 + Math.sin(a) * d) * S, S * 0.27, S * 0.15, a, 0, TAU); g.fill(); } }
  },
  water(g, S, x, y, t) { const X = x * S, Y = y * S, v = Math.sin(t * 1.3 + x * 0.7 + y * 0.45); g.fillStyle = mix('#2c5a68', '#3b7280', 0.5 + v * 0.3); g.fillRect(X, Y, S * 2 + 0.5, S * 2 + 0.5); g.fillStyle = `rgba(205,232,230,${0.13 + 0.13 * Math.sin(t * 1.7 + x * 1.9 + y)})`; g.fillRect(X + S * (0.3 + 0.5 * hash(x, y)), Y + S * (0.4 + hash(y, x)), S * 0.9, S * 0.1); },
  tank(g, S, { hex, kind, star, phase }) {
    const u = S, lo = mix(hex, '#14160e', 0.62), mid = mix(hex, '#3a3b2c', 0.28), hi = mix(hex, '#ffffff', 0.3), fast = kind === 'fast', heavy = kind === 'heavy', hw = fast ? 1.05 : 1.25;
    for (const s of [-1, 1]) {
      const x = s < 0 ? -1.9 : 1.05; g.fillStyle = '#1b1b18'; rr(g, x * u, -1.9 * u, 0.85 * u, 3.8 * u, 0.25 * u); g.fill();
      g.fillStyle = '#4c4a41'; for (let i = 0; i < 9; i++) { const y = -1.85 + ((i * 0.44 + phase * 0.11) % 3.7); g.fillRect((x + 0.07) * u, y * u, 0.71 * u, 0.16 * u); }
      if (heavy) { g.fillStyle = mid; rr(g, (s < 0 ? -1.98 : 1.5) * u, -1.6 * u, 0.48 * u, 3.2 * u, 0.1 * u); g.fill(); }
    }
    const q = g.createLinearGradient(-hw * u, -1.6 * u, hw * u, 1.6 * u); q.addColorStop(0, hi); q.addColorStop(0.45, mid); q.addColorStop(1, lo); g.fillStyle = q;
    g.beginPath(); g.moveTo(-hw * u, -1.1 * u); g.lineTo(-0.8 * u, -1.65 * u); g.lineTo(0.8 * u, -1.65 * u); g.lineTo(hw * u, -1.1 * u); g.lineTo(hw * u, 1.6 * u); g.lineTo(-hw * u, 1.6 * u); g.closePath(); g.fill(); g.strokeStyle = 'rgba(15,15,8,.6)'; g.lineWidth = u * 0.07; g.stroke();
    g.fillStyle = 'rgba(15,15,8,.5)'; for (let i = 0; i < 3; i++) g.fillRect(-0.7 * u, (1.02 + i * 0.18) * u, 1.4 * u, 0.09 * u);
    g.fillStyle = 'rgba(10,10,5,.4)'; g.beginPath(); g.ellipse(0.16 * u, 0.24 * u, 0.98 * u, 1.02 * u, 0, 0, TAU); g.fill();
    const gun = (x, l) => { const c = g.createLinearGradient((x - 0.17) * u, 0, (x + 0.17) * u, 0); c.addColorStop(0, hi); c.addColorStop(0.4, mid); c.addColorStop(1, lo); g.fillStyle = c; g.fillRect((x - 0.15) * u, -l * u, 0.3 * u, l * u); g.fillStyle = '#22221c'; g.fillRect((x - 0.21) * u, -l * u, 0.42 * u, 0.32 * u); };
    if (star >= 2 || kind === 'power') { gun(-0.3, 2.35); gun(0.3, 2.35); } else gun(0, star ? 2.45 : 2.15);
    const r = heavy ? 1.08 : fast ? 0.76 : 0.93, tq = g.createRadialGradient(-0.35 * u, -0.4 * u, 0.1 * u, 0, 0, r * u); tq.addColorStop(0, mix(hex, '#ffffff', 0.5)); tq.addColorStop(0.5, mix(hex, '#3a3b2c', 0.12)); tq.addColorStop(1, lo); g.fillStyle = tq;
    rr(g, -r * u, -r * 0.92 * u, r * 2 * u, r * 1.95 * u, r * 0.62 * u); g.fill(); g.stroke();
    g.fillStyle = lo; g.beginPath(); g.arc(0.28 * u, 0.25 * u, 0.3 * u, 0, TAU); g.fill(); g.fillStyle = mid; g.beginPath(); g.arc(0.24 * u, 0.2 * u, 0.24 * u, 0, TAU); g.fill();
    if (star >= 3) { g.strokeStyle = '#ffd766'; g.lineWidth = u * 0.12; rr(g, -r * u, -r * 0.92 * u, r * 2 * u, r * 1.95 * u, r * 0.62 * u); g.stroke(); }
  },
  shadow(g, S) { g.fillStyle = 'rgba(15,14,6,.38)'; rr(g, -1.55 * S, -1.4 * S, 3.7 * S, 3.75 * S, 0.5 * S); g.fill(); },
  bullet(g, S, b, dx, dy) { const q = g.createLinearGradient(-dx * 3 * S, -dy * 3 * S, 0, 0); q.addColorStop(0, 'rgba(255,190,90,0)'); q.addColorStop(1, b.pow > 1 ? 'rgba(255,120,50,.95)' : 'rgba(255,225,150,.9)'); g.strokeStyle = q; g.lineCap = 'round'; g.lineWidth = S * 0.34; g.beginPath(); g.moveTo(-dx * 3 * S, -dy * 3 * S); g.lineTo(0, 0); g.stroke(); g.fillStyle = '#fffbe6'; g.beginPath(); g.arc(0, 0, S * 0.26, 0, TAU); g.fill(); },
  base(g, S, { hex, dead, hurt, t }) {
    g.fillStyle = 'rgba(15,14,6,.4)'; rr(g, -1.6 * S, -1.5 * S, 3.9 * S, 3.9 * S, 0.4 * S); g.fill();
    const q = g.createLinearGradient(-2 * S, -2 * S, 2 * S, 2 * S); q.addColorStop(0, dead ? '#5a564c' : '#b9b6a4'); q.addColorStop(1, dead ? '#2b2923' : '#77745f'); g.fillStyle = q; rr(g, -1.95 * S, -1.95 * S, 3.9 * S, 3.9 * S, 0.35 * S); g.fill();
    if (dead) { for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#1d1b17' : '#6f6a5c'; const s = (0.3 + hash(i, 3) * 0.7) * S; g.save(); g.translate((hash(i, 1) - 0.5) * 3 * S, (hash(i, 2) - 0.5) * 3 * S); g.rotate(i); g.fillRect(-s / 2, -s / 2, s, s * 0.7); g.restore(); } return; }
    g.fillStyle = hurt ? '#fff' : mix(hex, '#2c2c20', 0.25); rr(g, -1.4 * S, -1.4 * S, 2.8 * S, 2.8 * S, 0.25 * S); g.fill(); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(-1.4 * S, -1.4 * S, 2.8 * S, 0.25 * S);
    g.save(); g.rotate(t * 1.1); g.fillStyle = 'rgba(10,10,5,.35)'; g.beginPath(); g.arc(0.12 * S, 0.15 * S, 0.95 * S, 0, TAU); g.fill(); g.fillStyle = '#dcdccd'; g.beginPath(); g.arc(0, 0, 0.92 * S, 0.45, Math.PI - 0.45); g.closePath(); g.fill(); g.strokeStyle = '#55564a'; g.lineWidth = S * 0.16; g.beginPath(); g.moveTo(0, 0.3 * S); g.lineTo(0, -0.75 * S); g.stroke(); g.restore();
  },
  item(g, S, { kind, t }) { const y = Math.sin(t * 3) * 0.12 * S; g.fillStyle = 'rgba(15,14,6,.4)'; rr(g, -1.3 * S, -1.1 * S, 3.1 * S, 3.2 * S, 0.3 * S); g.fill(); g.translate(0, y); g.fillStyle = '#5b6b3a'; rr(g, -1.6 * S, -1.6 * S, 3.2 * S, 3.2 * S, 0.25 * S); g.fill(); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-1.6 * S, -1.6 * S, 3.2 * S, 0.22 * S); g.strokeStyle = '#ffd766'; g.lineWidth = S * (0.1 + 0.06 * Math.sin(t * 6)); rr(g, -1.6 * S, -1.6 * S, 3.2 * S, 3.2 * S, 0.25 * S); g.stroke(); g.scale(S / 11, S / 11); g.translate(-12, -12); g.fillStyle = '#fff6d8'; g.fill(icon(kind), 'evenodd'); },
  shield(g, S, t) { const q = g.createRadialGradient(0, 0, 1.6 * S, 0, 0, 2.8 * S); q.addColorStop(0, 'rgba(150,215,255,0)'); q.addColorStop(0.8, `rgba(165,222,255,${0.42 + 0.15 * Math.sin(t * 9)})`); q.addColorStop(1, 'rgba(220,245,255,0)'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 2.8 * S, 0, TAU); g.fill(); },
  spawn(g, S, q) { g.strokeStyle = `rgba(255,236,170,${1 - q})`; g.lineWidth = S * 0.2; g.beginPath(); g.arc(0, 0, (3.6 - q * 2.2) * S, 0, TAU); g.stroke(); },
  part(g, S, p, q) {
    const x = p.x * S, y = p.y * S;
    if (p.kind === 'smoke') { const r = p.size * S * (0.7 + q * 1.9); g.globalAlpha = (1 - q) * 0.75; g.drawImage(smoke(), x - r, y - r, r * 2, r * 2); }
    else if (p.kind === 'flash') { const r = p.size * S * (1.3 + q); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - q; g.drawImage(glow(), x - r, y - r, r * 2, r * 2); }
    else if (p.kind === 'ring') { g.globalAlpha = (1 - q) * 0.5; g.strokeStyle = '#fff1cf'; g.lineWidth = S * 0.35 * (1 - q); g.beginPath(); g.arc(x, y, p.size * S * Math.sqrt(q), 0, TAU); g.stroke(); }
    else if (p.kind === 'spark') { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - q; g.strokeStyle = '#ffc265'; g.lineWidth = S * 0.13; g.beginPath(); g.moveTo(x, y); g.lineTo(x - p.vx * S * 0.045, y - p.vy * S * 0.045); g.stroke(); }
    else { const s = p.size * S; g.globalAlpha = Math.min(1, (1 - q) * 3); g.fillStyle = p.col; g.translate(x, y); g.rotate(p.rot + q * 5); g.fillRect(-s / 2, -s / 2, s, s * 0.7); }
  },
  track(g, S) { g.fillStyle = 'rgba(38,34,20,.2)'; g.fillRect(-1.85 * S, -0.2 * S, 0.75 * S, 0.28 * S); g.fillRect(1.1 * S, -0.2 * S, 0.75 * S, 0.28 * S); },
  scorch(g, S, x, y) { blob(g, x * S, y * S, 3.2 * S, 'rgba(22,18,12,.72)', 'rgba(22,18,12,0)'); },
  overlay(g, w, h) { if (this.vig?.width !== w || this.vig.height !== h) { const c = this.vig = canvas(w, h), q = c.getContext('2d'), v = q.createLinearGradient(0, 0, w, h); v.addColorStop(0, 'rgba(255,214,140,.13)'); v.addColorStop(0.5, 'rgba(255,214,140,0)'); v.addColorStop(1, 'rgba(18,24,44,.3)'); q.fillStyle = v; q.fillRect(0, 0, w, h); } g.drawImage(this.vig, 0, 0); },
};
