// 画面：岩层用等值线画成平滑轮廓并分块缓存，只重画被挖动的部分
import { COLORS, TEAMS } from '../shared.js';
import { ORES } from '../sim/ores.js';
import { W, H, rng } from '../sim/maps.js';
import { DT, BLAST } from '../sim/mine.js';
import * as art from './ore-art.js';

const CW = 16, CH = 12, NX = W / CW, NY = H / CH, COL = W + 1, TAU = Math.PI * 2;
const SKIN = { // 底色上下、岩层、纹理、硬岩、亮边
  comb: ['#141a33', '#0c1024', ['#3f6f78', '#2f5564'], '#58919280', '#24344a', '#8fe0d2'],
  rings: ['#24152f', '#150d1f', ['#8a4a5a', '#64344f'], '#b8697080', '#3d2440', '#ffb59a'],
  swirl: ['#13182f', '#0b0e1e', ['#5a539c', '#3f3a78'], '#8178c980', '#2a2752', '#b9b0ff'],
};
const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion:reduce)').matches;
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });

export class View {
  constructor(el) { this.el = el; this.c = el.getContext('2d'); this.mine = null; this.t = 0; this.shake = 0; this.dim = 0; this.bits = []; this.rings = []; this.notes = []; this.shade = canvas(320, 180); }
  resize(w, h) {
    const s = Math.min(w / W, h / H), d = Math.min(devicePixelRatio || 1, 2), px = Math.min(2560, Math.round(W * s * d)); this.el.style.width = W * s + 'px'; this.el.style.height = H * s + 'px';
    if (px < 1 || px === this.el.width) return; this.el.width = px; this.el.height = Math.round((px * H) / W); this.build();
  }
  setMine(m) { this.mine = m; this.bits = []; this.rings = []; this.notes = []; this.dim = 0; this.build(); }
  color(id) { const p = this.mine.pods.find((q) => q.id === id); return p ? COLORS[p.color] : '#ffffff'; }
  dockColor(d) { const m = this.mine; return m.mode === 'team' ? TEAMS[d.id].hex : m.mode === 'coop' ? '#ffe08a' : d.owner ? this.color(d.owner) : '#7a7390'; }

  // ---- 岩层 ----
  build() {
    const m = this.mine; if (!m || this.el.width < 2) return; const S = (this.S = Math.max(4, Math.min(16, Math.ceil(this.el.width / W)))), [top, low, rock, vein, hard] = SKIN[m.map.id], w = W * S, h = H * S, r = rng(m.map.id.length * 99 + 5);
    this.rim = SKIN[m.map.id][5]; const tex = canvas(w, h), t = tex.getContext('2d'); let g = t.createLinearGradient(0, 0, w * 0.3, h); g.addColorStop(0, rock[0]); g.addColorStop(1, rock[1]); t.fillStyle = g; t.fillRect(0, 0, w, h);
    t.strokeStyle = vein; for (let i = 0; i < 22; i++) { t.lineWidth = S * (0.15 + r() * 0.8); t.globalAlpha = 0.25 + r() * 0.4; t.beginPath(); const y = (i / 20) * h * 1.3 - h * 0.15, p = r() * 6; for (let x = 0; x <= w; x += S * 3) t.lineTo(x, y + Math.sin(x / S / 13 + p) * S * 2.4 + (x / w) * S * 9); t.stroke(); } t.globalAlpha = 1;
    for (let i = 0; i < 900; i++) { t.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.14)'; const x = r() * w, y = r() * h, q = S * (0.15 + r() * 0.5); t.beginPath(); t.moveTo(x, y - q); t.lineTo(x + q, y); t.lineTo(x, y + q * 0.7); t.lineTo(x - q * 0.8, y); t.fill(); }
    t.fillStyle = hard; for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) if (m.hard[y * COL + x]) { t.beginPath(); t.arc(x * S, y * S, S * 0.85, 0, TAU); t.fill(); } // 硬岩：深色，带铆钉似的亮点
    t.fillStyle = 'rgba(255,255,255,.2)'; for (let y = 0; y <= H; y += 2) for (let x = (y / 2) % 2; x <= W; x += 2) if (m.hard[y * COL + x]) { t.beginPath(); t.moveTo(x * S, (y - 0.35) * S); t.lineTo((x + 0.35) * S, y * S); t.lineTo(x * S, (y + 0.35) * S); t.lineTo((x - 0.35) * S, y * S); t.fill(); }
    this.layer = canvas(w, h); this.l = this.layer.getContext('2d'); this.fillRock = this.l.createPattern(tex, 'no-repeat');
    this.back = canvas(w, h); const b = this.back.getContext('2d'); g = b.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, low); b.fillStyle = g; b.fillRect(0, 0, w, h); b.globalAlpha = 0.13; b.drawImage(tex, 0, 0); b.globalAlpha = 1;
    for (let i = 0; i < 160; i++) { b.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.22})`; b.fillRect(r() * w, r() * h, S * 0.12, S * 0.12); }
    for (let i = 0; i < NX * NY; i++) this.chunk(i); m.dirty.clear();
  }
  chunk(i) {
    const { l, S, mine } = this, cx = (i % NX) * CW, cy = Math.floor(i / NX) * CH, k = mine.rock, body = new Path2D(), edge = new Path2D();
    for (let y = Math.max(0, cy - 1); y < Math.min(H, cy + CH + 1); y++) for (let x = Math.max(0, cx - 1); x < Math.min(W, cx + CW + 1); x++) {
      const n = y * COL + x, v = [k[n], k[n + 1], k[n + COL + 1], k[n + COL]], inside = v.reduce((s, q) => s + (q > 0.5), 0); if (!inside) continue; if (inside === 4) { body.rect(x * S, y * S, S, S); continue; }
      const at = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], pts = []; let out = null, first = null;
      for (let j = 0; j < 4; j++) {
        const a = v[j], b = v[(j + 1) % 4], p = at[j], q = at[(j + 1) % 4]; if (a > 0.5) pts.push(p); if (a > 0.5 === b > 0.5) continue;
        const f = (0.5 - a) / (b - a), z = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; pts.push(z);
        if (a > 0.5) out = z; else if (out) { edge.moveTo(out[0] * S, out[1] * S); edge.lineTo(z[0] * S, z[1] * S); out = null; } else first = z;
      }
      if (out && first) { edge.moveTo(out[0] * S, out[1] * S); edge.lineTo(first[0] * S, first[1] * S); }
      pts.forEach((p, j) => body[j ? 'lineTo' : 'moveTo'](p[0] * S, p[1] * S)); body.closePath();
    }
    l.save(); l.beginPath(); l.rect(cx * S, cy * S, CW * S, CH * S); l.clip(); l.clearRect(cx * S, cy * S, CW * S, CH * S); l.lineCap = 'round';
    l.strokeStyle = 'rgba(6,4,14,.42)'; l.lineWidth = S * 1.1; l.stroke(edge); l.fillStyle = this.fillRock; l.fill(body); l.strokeStyle = this.rim; l.lineWidth = Math.max(1.5, S * 0.17); l.stroke(edge); l.restore();
  }
  refresh() {
    const d = this.mine.dirty; if (!d.size) return; const set = new Set();
    for (const n of d) { const x = n % COL, y = (n - x) / COL; for (const u of [x - 2, x + 1]) for (const v of [y - 2, y + 1]) if (u >= 0 && v >= 0 && u < W && v < H) set.add(Math.floor(v / CH) * NX + Math.floor(u / CW)); }
    d.clear(); for (const i of set) this.chunk(i);
  }

  // ---- 特效 ----
  burst(x, y, n, color, speed = 14, life = 0.5) { if (this.bits.length > 420) return; for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = speed * (0.3 + Math.random()); this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: life * (0.5 + Math.random() * 0.7), max: life, color, r: 0.15 + Math.random() * 0.35 }); } }
  note(x, y, text, color, size = 3) { this.notes.push({ x, y, text, color, size, t: 1.3 }); }
  event(e) {
    if (e.t === 'bank') { const c = this.dockColor(this.mine.docks[e.dock]); this.note(e.x, e.y - 3, '+' + e.v, c, 2.6 + Math.min(3, e.v / 6)); this.burst(e.x, e.y, 10 + e.v, ORES[e.kind].color, 18, 0.7); this.rings.push({ x: e.x, y: e.y, r: 2, to: 8, t: 0.4, max: 0.4, color: c }); }
    if (e.t === 'raid' && e.loss) this.note(e.x, e.y - 7, '−' + e.loss, '#ff6b81', 5);
    if (e.t === 'grab') this.burst(e.x, e.y, 8, ORES[e.kind].color, 10, 0.35); if (e.t === 'miss') this.burst(e.x, e.y, 4, '#cfd6e6', 7, 0.25); if (e.t === 'cut') this.burst(e.x, e.y, 9, '#fff3c4', 13, 0.35);
    if (e.t === 'stun') { this.burst(e.x, e.y, 16, '#ffe08a', 20, 0.5); this.shake = Math.max(this.shake, 0.35); } if (e.t === 'daze') this.burst(e.x, e.y, 12, '#8ccf4f', 14, 0.5); if (e.t === 'eaten') this.burst(e.x, e.y, 14, ORES[e.kind].color, 9, 0.6);
    if (e.t === 'boost') this.rings.push({ x: e.x, y: e.y, r: 1, to: 4, t: 0.25, max: 0.25, color: '#8ff0ff' }); if (e.t === 'land') { this.burst(e.x, e.y, 14, this.rim, 14, 0.5); this.shake = Math.max(this.shake, 0.15); }
    if (e.t === 'blast') { this.burst(e.x, e.y, 46, '#ff7a4a', 34, 0.8); this.burst(e.x, e.y, 20, '#fff3c4', 22, 0.6); this.rings.push({ x: e.x, y: e.y, r: 2, to: BLAST, t: 0.45, max: 0.45, color: '#ffd0a0' }); this.shake = 1; }
  }

  // ---- 每帧 ----
  draw(alpha, dt) {
    const m = this.mine; if (!m || !this.layer) return; this.t += dt; this.refresh(); const { c, el, t } = this, k = el.width / W, back = -(1 - alpha) * DT; const at = (o) => [o.x + o.vx * back, o.y + o.vy * back];
    this.shake = Math.max(0, this.shake - dt * 2.4); const q = calm ? 0 : this.shake ** 2 * 1.1; c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.back, 0, 0, el.width, el.height); c.setTransform(k, 0, 0, k, Math.sin(t * 71) * q * k, Math.cos(t * 83) * q * k); c.lineJoin = c.lineCap = 'round';
    const put = (x, y, f) => { c.save(); c.translate(x, y); f(); c.restore(); };
    for (const p of m.pods) { const [x, y] = at(p); put(x, y, () => { c.rotate(p.a); const g = c.createRadialGradient(0, 0, 1, 0, 0, 17); g.addColorStop(0, 'rgba(255,244,205,.26)'); g.addColorStop(1, 'rgba(255,244,205,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 17, -0.5, 0.5); c.fill(); }); } // 头灯
    c.drawImage(this.layer, 0, 0, W, H);
    for (const d of m.docks) put(d.x, d.y, () => { const owner = m.pods.find((p) => p.id === d.owner); c.globalAlpha = m.mode === 'ffa' && !owner ? 0.25 : 1; art.dock(c, d, this.dockColor(d), t, m.mode === 'ffa' ? owner?.color ?? 0 : d.id); });
    for (const g of m.grubs) { const [x, y] = at(g); put(x, y, () => art.grub(c, g, t)); }
    for (const o of m.ores) {
      const [x, y] = at(o); if (o.fall) { put(x, y, () => { const f = o.fall / 1.3; c.strokeStyle = '#fff3c4'; c.globalAlpha = 1 - f * 0.7; c.lineWidth = 0.25; c.setLineDash([1, 0.8]); c.beginPath(); c.arc(0, 0, o.r + 1 + f * 5, 0, TAU); c.stroke(); c.setLineDash([]); c.translate(f * 26, -f * 40); c.globalAlpha = 1; art.ore(c, o, t); }); continue; }
      if (o.kind === 'comet' && Math.hypot(o.vx, o.vy) > 5) this.bits.push({ x, y, vx: -o.vx * 0.2 + Math.random() * 4 - 2, vy: Math.random() * 4 - 2, t: 0.7, max: 0.7, color: '#8ff0ff', r: 0.7 });
      put(x, y, () => { if (o.v >= 7 || o.kind === 'boom') { const g = c.createRadialGradient(0, 0, 0, 0, 0, o.r * 2.1); g.addColorStop(0, ORES[o.kind].color + '70'); g.addColorStop(1, ORES[o.kind].color + '00'); c.fillStyle = g; c.beginPath(); c.arc(0, 0, o.r * 2.1, 0, TAU); c.fill(); } art.ore(c, o, t); });
      if (o.fuse) this.text(Math.ceil(o.fuse), x, y - 3, 2.6, '#fff');
    }
    for (const p of m.pods) if (p.line) { const l = p.line, [x, y] = at(p), [u, v] = l.ore ? at(l.ore) : [l.x, l.y], sag = l.ore && !l.tight ? 1.6 : 0; for (const [s, w] of [['#150f26', 0.62], [COLORS[p.color], 0.32]]) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + u) / 2, (y + v) / 2 + sag, u, v); c.stroke(); } c.fillStyle = '#fff'; c.beginPath(); c.arc(u, v, 0.45, 0, TAU); c.fill(); }
    for (const p of m.pods) { const [x, y] = at(p); if (p.dig > 0.08 && Math.hypot(p.vx, p.vy) > 2 && Math.random() < 0.5) this.burst(x + Math.cos(p.a) * 2, y + Math.sin(p.a) * 2, 1, this.rim, 8, 0.4); put(x, y, () => { if (p.safe && !p.stun) c.globalAlpha = 0.6 + 0.3 * Math.sin(t * 20); art.pod(c, p, COLORS[p.color], t); }); }
    for (const b of this.bits) { b.t -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - 2.5 * dt; b.vy *= 1 - 2.5 * dt; c.globalAlpha = Math.max(0, Math.min(1, b.t / b.max)); c.fillStyle = b.color; c.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); } this.bits = this.bits.filter((b) => b.t > 0);
    for (const r of this.rings) { r.t -= dt; const f = Math.max(0, r.t / r.max); c.globalAlpha = f; c.strokeStyle = r.color; c.lineWidth = 0.8 * f + 0.1; c.beginPath(); c.arc(r.x, r.y, r.to + (r.r - r.to) * f, 0, TAU); c.stroke(); } this.rings = this.rings.filter((r) => r.t > 0); c.globalAlpha = 1;
    this.dim += ((m.dark > 0 ? 1 : 0) - this.dim) * Math.min(1, dt * 4); if (this.dim > 0.02) this.night(at);
    for (const d of m.docks) if (m.mode !== 'ffa' || d.owner) this.text(d.score, d.x, d.y + d.r * 0.3, 4, '#fff'); for (const p of m.pods) { const [x, y] = at(p); this.text(p.name, x, y + 3.6, 1.7, COLORS[p.color], 0.45); }
    for (const n of this.notes) { n.t -= dt; c.globalAlpha = Math.min(1, Math.max(0, n.t * 2)); this.text(n.text, n.x, Math.max(3, n.y - (1.3 - n.t) * 4), n.size, n.color); } this.notes = this.notes.filter((n) => n.t > 0); c.globalAlpha = 1;
  }
  text(s, x, y, size, color, edge = size * 0.22) { const { c } = this; c.font = `800 ${size}px ui-rounded,"SF Pro Rounded","PingFang SC","Microsoft YaHei",system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.strokeStyle = '#150f26'; c.lineWidth = edge; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); }
  night(at) { // 灯灭了：只剩头灯、船坞和发光的矿石
    const s = this.shade, g = s.getContext('2d'), k = s.width / W; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, s.width, s.height); g.fillStyle = `rgba(5,3,14,${0.93 * this.dim})`; g.fillRect(0, 0, s.width, s.height); g.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, a = 1) => { const f = g.createRadialGradient(x * k, y * k, 0, x * k, y * k, r * k); f.addColorStop(0, `rgba(0,0,0,${a})`); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect((x - r) * k, (y - r) * k, r * 2 * k, r * 2 * k); };
    for (const p of this.mine.pods) { const [x, y] = at(p); hole(x, y, 8); hole(x + Math.cos(p.a) * 8, y + Math.sin(p.a) * 8, 9); } for (const d of this.mine.docks) hole(d.x, d.y, 9, 0.8); for (const o of this.mine.ores) if (['ember', 'core', 'comet', 'boom'].includes(o.kind)) hole(o.x, o.y, o.r * 2, 0.6);
    this.c.drawImage(s, 0, 0, W, H);
  }
}
