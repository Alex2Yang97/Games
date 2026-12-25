// 画面：把战斗状态画到画布上。具体怎么画交给当前画风
import { W, H, WATER } from '../sim/maps.js';
import { DIRS } from '../sim/battle.js';
import { COLORS } from '../shared.js';
import { canvas } from './draw.js';
import retro from './style-retro.js';
import modern from './style-modern.js';
import neon from './style-neon.js';
import paper from './style-paper.js';

export const LOOKS = { retro, modern, neon, paper };
const FOE = { basic: '#b9bdc6', fast: '#e3c08d', power: '#7fbf8f', heavy: '#d8756b' };
const tint = (t) => (t.kind === 'player' ? COLORS[t.color] : FOE[t.kind]);
const calm = matchMedia('(prefers-reduced-motion:reduce)');

export class View {
  constructor(el) { this.el = el; this.g = el.getContext('2d'); this.look = retro; this.w = null; this.S = 0; this.t = 0; this.parts = []; this.motion = new Map(); this.sprites = new Map(); this.shake = 0; }
  setStyle(id) { this.look = LOOKS[id] || retro; this.S = 0; this.parts.length = 0; this.resize(); }
  setBattle(w) { this.w = w; this.parts.length = 0; this.motion.clear(); w.changed.length = 0; if (this.S) this.build(); }
  // 每小格用整数像素画，再由浏览器缩放到合适大小，线条不会有接缝
  resize(boxW = this.boxW, boxH = this.boxH) {
    this.boxW = boxW; this.boxH = boxH; if (!boxW || !boxH) return; const fit = Math.min(boxW / W, boxH / H), dpr = Math.min(devicePixelRatio || 1, 2);
    this.el.style.width = fit * W + 'px'; this.el.style.height = fit * H + 'px';
    const cell = this.look.cell, out = Math.max(4, Math.min(27, Math.ceil(fit * dpr - 0.01))), up = cell ? Math.max(1, Math.ceil(out / cell)) : 1, S = cell || out;
    if (S === this.S && up === this.up) return; this.S = S; this.up = up; this.el.width = W * S * up; this.el.height = H * S * up; this.sprites.clear();
    this.low = cell ? canvas(W * S, H * S) : null; for (const k of ['floor0', 'floor', 'walls', 'top']) this[k] = canvas(W * S, H * S); if (this.w) this.build();
  }
  build() {
    const { look, S, w } = this, fresh = (k) => { const g = this[k].getContext('2d'); g.clearRect(0, 0, W * S, H * S); return g; };
    look.floor(fresh('floor0'), S, w); fresh('floor').drawImage(this.floor0, 0, 0); look.walls(fresh('walls'), S, w, [0, 0, W - 1, H - 1]); look.bush(fresh('top'), S, w);
    this.pools = []; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (w.grid[y * W + x] === WATER) this.pools.push([x, y]); w.changed.length = 0; this.fade = 0;
  }
  patch() { // 只重画变化的那一小块墙
    const c = this.w.changed; if (!c.length) return; const S = this.S, g = this.walls.getContext('2d');
    // 相邻的变化合并；分散的（例如两座基地同时加固）各画各的
    const boxes = []; for (let i = 0; i < c.length; i += 2) { const b = boxes.find((q) => c[i] >= q[0] - 5 && c[i] <= q[2] + 5 && c[i + 1] >= q[1] - 5 && c[i + 1] <= q[3] + 5); if (b) { b[0] = Math.min(b[0], c[i]); b[1] = Math.min(b[1], c[i + 1]); b[2] = Math.max(b[2], c[i]); b[3] = Math.max(b[3], c[i + 1]); } else boxes.push([c[i], c[i + 1], c[i], c[i + 1]]); }
    c.length = 0;
    for (const [a, b, d, e] of boxes) { g.save(); g.beginPath(); g.rect((a - 2) * S, (b - 2) * S, (d - a + 5) * S, (e - b + 5) * S); g.clip(); g.clearRect(0, 0, W * S, H * S); this.look.walls(g, S, this.w, [a - 5, b - 5, d + 5, e + 5]); g.restore(); }
  }

  // ---- 特效 ----
  puff(kind, x, y, n, o = {}) {
    if (this.parts.length > 700) return; const { speed = 0, size = 0.4, life = 0.4, col = '#ffffff', dir = null, spread = Math.PI * 2, jitter = 0 } = o;
    for (let i = 0; i < n; i++) { const a = dir === null ? Math.random() * Math.PI * 2 : Math.atan2(DIRS[dir][1], DIRS[dir][0]) + (Math.random() - 0.5) * spread, v = speed * (0.35 + Math.random() * 0.65); this.parts.push({ kind, x: x + (Math.random() - 0.5) * jitter, y: y + (Math.random() - 0.5) * jitter, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: life * (0.7 + Math.random() * 0.6), size: size * (0.7 + Math.random() * 0.6), col, rot: Math.random() * 6 }); }
  }
  jolt(v) { if (!calm.matches) this.shake = Math.max(this.shake, v); }
  event(e) {
    const { x, y } = e, back = (e.dir + 2) % 4, look = this.look;
    if (e.t === 'shot') { this.puff('flash', x, y, 1, { size: 0.9, life: 0.09, col: '#ffe9b0' }); this.puff('smoke', x, y, 2, { speed: 3, dir: e.dir, spread: 1, size: 0.5, life: 0.4 }); const m = this.motion.get(e.id); if (m) m.kick = 1; }
    else if (e.t === 'brick') { this.puff('chunk', x, y, 8, { speed: 13, dir: back, spread: 2.6, size: 0.45, life: 0.45, col: look.brick }); this.puff('smoke', x, y, 2, { speed: 2, size: 0.7, life: 0.5 }); this.puff('flash', x, y, 1, { size: 0.9, life: 0.1, col: '#ffc27a' }); }
    else if (e.t === 'clink' || e.t === 'block') { this.puff('spark', x, y, 6, { speed: 18, size: 0.3, life: 0.25, ...(e.t === 'clink' ? { dir: back, spread: 2.4 } : {}) }); this.puff('flash', x, y, 1, { size: 0.6, life: 0.08, col: '#ffffff' }); }
    else if (e.t === 'hit' || e.t === 'basehit') { this.puff('spark', x, y, 12, { speed: 22, size: 0.4, life: 0.35 }); this.puff('flash', x, y, 1, { size: 1.8, life: 0.16, col: '#ffb35c' }); this.jolt(e.t === 'hit' ? 0.25 : 0.6); if (e.t === 'basehit') { this.hurt = { team: e.team, t: 0.25 }; this.puff('smoke', x, y, 5, { speed: 4, size: 1, life: 0.8, jitter: 2 }); } }
    else if (e.t === 'boom' || e.t === 'baseboom') {
      const big = e.t === 'boom' ? 1 : 2.2, col = e.t === 'boom' ? tint(e) : '#ffb35c';
      this.puff('flash', x, y, 1, { size: 3 * big, life: 0.22, col: '#ffb35c' }); this.puff('flash', x, y, Math.round(4 * big), { size: 1.6 * big, life: 0.35, jitter: 3 * big, col }); this.puff('ring', x, y, 1, { size: 5.5 * big, life: 0.45, col }); this.puff('chunk', x, y, Math.round(14 * big), { speed: 17 * big, size: 0.6, life: 0.7, col }); this.puff('spark', x, y, Math.round(14 * big), { speed: 30, size: 0.4, life: 0.45 }); this.puff('smoke', x, y, Math.round(8 * big), { speed: 4 * big, size: 1.4 * big, life: 1.2, jitter: 2.5 });
      look.scorch?.(this.floor.getContext('2d'), this.S, x, y); this.jolt(0.55 * big);
    }
    else if (e.t === 'pick') this.puff('ring', x, y, 1, { size: 4, life: 0.4, col: '#ffe45c' });
    else if (e.t === 'dash') this.puff('smoke', x - DIRS[e.dir][0] * 2, y - DIRS[e.dir][1] * 2, 6, { speed: 8, dir: back, spread: 1, size: 0.8, life: 0.45, jitter: 2 });
    else if (e.t === 'freeze') this.frost = 0.5;
  }

  // ---- 每帧 ----
  sprite(key, r, draw) { let c = this.sprites.get(key); if (!c) { const S = this.S; c = canvas(r * 2 * S, r * 2 * S); const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); draw(g); if (this.sprites.size > 600) this.sprites.clear(); this.sprites.set(key, c); } return c; }
  draw(a, dt) {
    const { look, S, w } = this; if (!S || !w) return; const pixel = !!look.cell, g = pixel ? this.low.getContext('2d') : this.g, snap = pixel ? Math.round : (v) => v; this.t += dt; this.patch();
    const at = (o) => [snap((o.px + (o.x - o.px) * a) * S), snap((o.py + (o.y - o.py) * a) * S)], put = (x, y, f) => { g.save(); g.translate(x, y); f(); g.restore(); };
    this.shake *= Math.exp(-dt * 9); const jx = snap((Math.random() - 0.5) * this.shake * 2 * S), jy = snap((Math.random() - 0.5) * this.shake * 2 * S);
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = !pixel; if (this.shake > 0.02) g.setTransform(1, 0, 0, 1, jx, jy);
    if (look.track && (this.fade += dt) > 3) { this.fade = 0; const f = this.floor.getContext('2d'); f.globalAlpha = 0.07; f.drawImage(this.floor0, 0, 0); f.globalAlpha = 1; } // 履带印慢慢淡掉
    g.drawImage(this.floor, 0, 0); for (const [x, y] of this.pools) look.water(g, S, x, y, this.t); g.drawImage(this.walls, 0, 0);
    if (this.hurt && (this.hurt.t -= dt) <= 0) this.hurt = null;
    for (const b of w.bases) put(b.x * S, b.y * S, () => look.base(g, S, { hex: w.mode === 'team' ? COLORS[b.team] : COLORS[2], dead: b.hp <= 0, hurt: this.hurt?.team === b.team, t: this.t }));
    for (const it of w.items) if (it.life > 4 || Math.floor(it.life * 6) % 2) put(it.x * S, it.y * S, () => look.item(g, S, { kind: it.kind, t: this.t + it.id }));

    const tags = [], floor = this.floor.getContext('2d');
    for (const t of w.tanks) {
      if (!t.alive) { this.motion.delete(t.id); continue; } const [x, y] = at(t), goal = (t.dir * Math.PI) / 2;
      if (t.appear > 0) { put(x, y, () => look.spawn(g, S, 1 - t.appear / 0.9)); this.motion.delete(t.id); continue; }
      let m = this.motion.get(t.id); if (!m) this.motion.set(t.id, (m = { ang: goal, roll: 0, x: t.x, y: t.y, kick: 0, mark: 0 }));
      const step = Math.abs(t.x - m.x) + Math.abs(t.y - m.y); m.x = t.x; m.y = t.y; m.roll += step; m.mark += step; m.kick = Math.max(0, m.kick - dt * 7);
      const turn = Math.atan2(Math.sin(goal - m.ang), Math.cos(goal - m.ang)); m.ang = look.turn ? m.ang + turn * Math.min(1, dt * 24) : goal;
      if (look.track && m.mark > 0.6 && step < 4) { m.mark = 0; floor.save(); floor.translate(t.x * S, t.y * S); floor.rotate(goal); look.track(floor, S); floor.restore(); }
      const hex = t.loot && Math.floor(this.t * 6) % 2 ? '#ff5147' : tint(t), phase = look.boil ? (Math.floor(this.t * 5) + t.id.length) % look.boil : Math.floor(m.roll * 1.6) % 4, frozen = t.frozen > 0;
      look.shadow && put(x, y, () => { g.rotate(m.ang % (Math.PI / 2)); look.shadow(g, S); });
      const img = this.sprite(`${hex}${t.kind}${t.star}${phase}`, 3.5, (q) => look.tank(q, S, { hex, kind: t.kind, star: t.star, phase }));
      put(x, y, () => { g.rotate(m.ang); if (look.turn) g.translate(0, m.kick * 0.35 * S); if (frozen) g.globalAlpha = 0.6; g.drawImage(img, -img.width / 2, -img.height / 2); });
      if (frozen) put(x, y, () => { g.fillStyle = 'rgba(150,215,255,.5)'; g.fillRect(-2 * S, -2 * S, 4 * S, 4 * S); });
      if (t.inv > 0 && (t.inv > 1.5 || Math.floor(t.inv * 8) % 2)) put(x, y, () => look.shield(g, S, this.t));
      if (t.boost > 0 && t.moving && Math.random() < dt * 25) this.puff('smoke', t.x - DIRS[t.dir][0] * 2, t.y - DIRS[t.dir][1] * 2, 1, { size: 0.5, life: 0.35 });
      if (t.kind === 'player' || t.hp > 1) tags.push([t, x, y]);
    }
    for (const b of w.bullets) { const [x, y] = at(b), [dx, dy] = DIRS[b.dir]; put(x, y, () => look.bullet(g, S, b, dx, dy, tint(b))); }
    g.drawImage(this.top, 0, 0);
    for (const p of this.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; const drag = Math.exp(-dt * 3.5); p.vx *= drag; p.vy *= drag; const q = p.t / p.life; if (q < 1) { g.save(); look.part(g, S, p, q); g.restore(); } }
    this.parts = this.parts.filter((p) => p.t < p.life);
    if (this.frost > 0) { this.frost -= dt; g.fillStyle = `rgba(170,225,255,${this.frost * 0.7})`; g.fillRect(-S, -S, (W + 2) * S, (H + 2) * S); }

    const out = this.g, k = pixel ? this.up : 1; out.setTransform(1, 0, 0, 1, 0, 0); if (pixel) { out.imageSmoothingEnabled = false; out.drawImage(this.low, 0, 0, this.el.width, this.el.height); }
    look.overlay?.(out, this.el.width, this.el.height, k); this.tags(out, tags, k, S * k);
  }
  tags(g, list, k, u) { // 名字和装甲格：画在最终画布上，任何画风都清晰
    const s = Math.round(u * 1.25); g.font = this.look.tag.replace('{s}', s); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = u * 0.32;
    for (const [t, x0, y0] of list) {
      const x = x0 * k, up = t.y > 5, y = y0 * k + (up ? -3.1 : 3.3) * u, light = this.look.light; g.strokeStyle = light ? 'rgba(250,247,238,.92)' : 'rgba(6,6,12,.85)';
      if (t.name) { const w = g.measureText(t.name).width / 2 + u * 0.3, tx = Math.max(w, Math.min(this.el.width - w, x)); g.strokeText(t.name, tx, y); g.fillStyle = light ? '#2b2b38' : '#ffffff'; g.fillText(t.name, tx, y); }
      const extra = t.hp - 1; for (let i = 0; i < extra; i++) { g.fillStyle = light ? '#2f5fd0' : '#8fe3ff'; const w = u * 0.8, px = x + (i - (extra - 1) / 2) * w * 1.3 - w / 2, py = y0 * k + (up ? 2.3 : -2.7) * u; g.fillRect(px, py, w, u * 0.4); }
    }
  }
}
export function swatch(id, hex = COLORS[2]) { // 画风按钮上的小样：两块砖和一辆坦克
  const look = LOOKS[id], S = look.cell || 12, w = { grid: new Uint8Array(W * H) }; for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { w.grid[y * W + x] = 1; w.grid[y * W + x + 12] = y < 4 ? 2 : 4; }
  const c = canvas(16 * S, 8 * S), g = c.getContext('2d'); look.floor(g, S, w); look.walls(g, S, w, [0, 0, 16, 8]); look.bush(g, S, w); g.translate(8 * S, 4.5 * S); look.shadow?.(g, S); look.tank(g, S, { hex, kind: 'player', star: 0, phase: 0 }); return c;
}
