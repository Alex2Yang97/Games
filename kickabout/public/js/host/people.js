// 球员：长相、球衣、背号与姓名，按远近选细节。姿势由 motion.js 从快照推出来，回放同样重现
import * as THREE from 'three';
import { canvasTex } from './geo.js';
import { Bodies, NX, STYLE, FACE } from './body.js';
import { Rig } from './motion.js';
import { STRIDE, ACTS, ACT_TIME } from '../sim/match.js';
import { BOARD, depth } from '../sim/pitch.js';
import { COLORS } from '../shared.js';

const SKIN = ['#e8b695', '#d9a07a', '#c4895f', '#a56c45', '#7d4c30', '#573423', '#e3ac86'], HAIR = ['#17110d', '#241712', '#3a2416', '#5b3a20', '#8a6d48', '#55291a', '#1b1a1d'];
const KITS = [{ top: '#c4141f', low: '#f2f0ec', sock: '#c4141f', trim: '#ffffff', ink: 0.95, pat: 1 }, { top: '#1f4fbe', low: '#111d3d', sock: '#1f4fbe', trim: '#e9f0ff', ink: 0.95, pat: 3 }], GK = [{ top: '#e9a90f', low: '#1c1c1f', sock: '#e9a90f', trim: '#1c1c1f', ink: 0.03, pat: 3 }, { top: '#18925f', low: '#0f2a20', sock: '#18925f', trim: '#d8ffe9', ink: 0.95, pat: 3 }];
const hash = (s) => { let h = 7; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
const dark = (hex) => { const c = new THREE.Color(hex); return 0.3 * c.r + 0.6 * c.g + 0.1 * c.b < 0.32; };

export class People {
  constructor(scene, men, mode, models) {
    this.men = men; this.models = models; this.bodies = new Bodies(scene, models, Math.max(24, men.length)); this.rigs = []; this.time = 0;
    this.nums = canvasTex(512, 512, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#fff'; g.font = '900 112px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 16; i++) g.fillText(String(i + 1), (i % 4) * 128 + 64, (i >> 2) * 128 + 70, 112); }); this.bodies.u.uNum.value = this.nums; this.dress(mode);
  }
  dress(mode) { // 队服与长相；有人接管电脑球员时重新调用
    const B = this.bodies, C = (h) => new THREE.Color(h), { joints, parent } = this.models.body.meta;
    this.names?.dispose(); this.names = canvasTex(1024, 2048, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 2048); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 66px "Arial Black", "PingFang SC", "Microsoft YaHei", sans-serif'; this.men.forEach((m, i) => { if (m.gk) return; g.setTransform(2.4, 0, 0, 1, 512, i * 85.3333 + 45); g.fillText(String(m.name).toUpperCase().slice(0, 14), 0, 0, 410); }); g.setTransform(1, 0, 0, 1, 0, 0); /* 贴到背上时横向会压窄，这里先拉宽 */ }); B.u.uName.value = this.names;
    this.men.forEach((m, i) => {
      const own = COLORS[m.color], h = hash(m.id), mate = mode === 'ffa' && m.gk ? COLORS[this.men.find((q) => q.team === m.team && !q.gk).color] : own, ink = dark(mate || '#fff') ? 0.95 : 0.03;
      const kit = m.gk ? (mode === 'ffa' ? { top: '#202329', low: mate, sock: mate, trim: mate, ink: 0.9, pat: 0 } : GK[m.team]) : mode === 'ffa' ? { top: own, low: '#161b26', sock: own, trim: '#161b26', ink, pat: 2 } : KITS[m.team];
      const face = h % 8, girl = face > 5, scale = girl ? 0.93 + ((h >>> 9) % 50) / 1000 : 0.965 + ((h >>> 9) % 80) / 1000, old = this.rigs[i]; if (!old || old.key !== m.id) { const r = new Rig(joints, parent, m.gk ? 1.045 : scale, (h % 997) / 100); r.key = m.id; r.kind = m.gk ? 'keeper' : girl ? 'bodyf' : 'body'; r.head = 'h' + (m.gk ? face % 6 : face); this.rigs[i] = r; }
      const boot = m.gk ? '#eceff2' : mode === 'ffa' ? '#f4f4f0' : own, sk = (h >>> 4) % 7, dk = sk > 2 && sk < 6, skin = SKIN[sk]; this.rigs[i].tex = girl && !m.gk ? (dk ? 5 : 4) : (dk ? 2 : 0) + ((h >>> 21) & 1); // 脸部贴图：浅肤男、深肤男各两张，女各一张
      B.color(i, 0, C(skin), girl && !m.gk ? 0 : 1); B.color(i, 1, C(HAIR[(h >>> 13) % (face === 1 || (h >>> 4) % 7 > 2 ? 3 : 7)]), girl ? 0 : this.models[this.rigs[i].head].meta.beard ? 2 : ((h >>> 17) % 4) / 4) /* 2：蓄胡子，画在皮肤上 */; B.color(i, 2, C(kit.top), kit.pat); B.color(i, 3, C(kit.low), m.num - 1); B.color(i, 4, C(kit.sock), 0); B.color(i, 5, C(boot), 0); B.color(i, 6, C(kit.trim), kit.ink); B.color(i, 7, C(m.gk ? '#f3f3f0' : '#eeeeee'), STYLE[this.rigs[i].head] || 0);
    });
  }
  reset() { for (const r of this.rigs) { r.fresh = true; r.away = null; } }
  #board(r, pitch, x, z, dt) { // 手脚或身子要伸进围板时，整个人平滑地往场内让一点；看的是上一帧的姿势
    const a = (r.away ||= { x: 0, z: 0 }); let nx = 0, nz = 0; if (!r.fresh) for (const e of pitch.edges) { if (depth(e, x, z) > 1.5) continue; let bad = 0; for (const p of r.p) { if (p.y > BOARD + 0.05) continue; const d = depth(e, p.x, p.z) - (a.x * e.nx + a.z * e.ny) - 0.07; if (d < -bad && !(e.goal && Math.abs((p.x - e.goal.x) * e.goal.tx + (p.z - e.goal.y) * e.goal.ty) < e.goal.w + 0.1)) bad = -d; } bad = Math.min(bad, 0.6); nx += e.nx * bad; nz += e.ny * bad; }
    const k = 1 - Math.exp(-dt * (Math.hypot(nx, nz) > Math.hypot(a.x, a.z) ? 22 : 5)); a.x += (nx - a.x) * k; a.z += (nz - a.z) * k; return a;
  }
  // s：插值后的快照；live 为假时是回放
  update(s, dt, live, w, cam, H) {
    const B = this.bodies, ball = { x: s[0], y: s[2], z: s[1] }, px = H / (2 * Math.tan((cam.fov * Math.PI) / 360)); this.time += dt; if (dt > 0) { const l = this.last || [0, 0, 0]; this.speed = Math.min(40, Math.hypot(s[0] - l[0], s[1] - l[1], s[2] - l[2]) / dt); this.last = [s[0], s[1], s[2]]; } B.begin(); let hi = 0; const by = live && w.phase === 'goal' && w.lastGoal?.by, bo = by ? 7 + by.i * STRIDE : 0, sharp = by ? Math.hypot(cam.position.x - s[bo], cam.position.y - 1, cam.position.z - s[bo + 1]) * 2.2 : 1e9; // 特写时比这更远的人已经虚化，用低精度模型看不出来
    this.men.forEach((m, i) => {
      const o = 7 + i * STRIDE, r = this.rigs[i]; if (s[o + 9] > 0.5) { r.fresh = true; return; } const act = Math.round(s[o + 5]), A = ACTS[act], over = w.phase === 'goal' || w.phase === 'done', won = over && (w.phase === 'done' ? w.winner : w.scorer) === m.team;
      // 贴身的对手在哪一侧、贴得多紧
      let duel = null; if (!m.gk && !over) this.men.forEach((q, j) => { if (q.team === m.team || s[7 + j * STRIDE + 9] > 0.5) return; const p = 7 + j * STRIDE, dx = s[p] - s[o], dz = s[p + 1] - s[o + 1], d = Math.hypot(dx, dz); if (d > 1.25 || (duel && duel.d < d)) return; const yaw = Math.PI / 2 - s[o + 2], b = Math.hypot(ball.x - s[o], ball.z - s[o + 1]); duel = { d, side: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (d || 1), w: Math.min(1, (1.25 - d) / 0.45) * Math.max(0, Math.min(1, (4 - b) / 2)) }; });
      const shot = live && w.phase === 'play' && w.shot?.by === m ? w.t - w.shot.t : 0, grief = shot > 0.7 && shot < 2.4 && !w.ball.goal && w.owner !== m && Math.hypot(s[o + 3], s[o + 4]) < 4.5 ? 1 : 0;
      const away = this.#board(r, w.pitch, s[o], s[o + 1], dt); r.update(dt, { duel, grief, cheer: live && won && !m.gk ? 1 : 0, speed: this.speed, x: s[o] + away.x, z: s[o + 1] + away.z, yaw: Math.PI / 2 - s[o + 2], vx: s[o + 3], vz: s[o + 4], act, at: s[o + 6], left: (ACT_TIME[A] || 0) - s[o + 6], phase: s[o + 7], chg: s[o + 8], lift: s[o + 10], hx: s[o + 12], hz: s[o + 13], side: s[o + 11] || 1, ball, owner: live ? w.owner === m : Math.hypot(ball.x - s[o], ball.z - s[o + 1]) < 1, gk: m.gk, calling: live && m.callT > 0, tired: live ? 1 - Math.min(1, m.stam * 1.6) : 0.2, sad: live && over && !won && !m.gk, time: this.time });
      const d = Math.hypot(cam.position.x - s[o], cam.position.y - 1, cam.position.z - s[o + 1]); if ((!live || w.phase === 'goal') && d < 1.7) return; /* 挡在镜头前的人不画 */ const tall = (1.8 * px) / d, lod = d > sharp ? 2 : tall > 430 && hi < 4 && d < sharp * 0.6 ? 0 : tall > 42 ? 1 : 2; if (!lod) hi++;
      for (let b = 0; b < NX; b++) B.bone(i, b, r.matrix(b)); const v = Math.hypot(s[o + 3], s[o + 4]); B.color(i, 8, { r: Math.min(1.3, 0.12 + v * 0.13), g: this.time, b: r.tex }, i); B.color(i, 5, null, r.blink); const x = r.face; B.color(i, FACE, { r: x.open, g: x.smile, b: x.brow }, x.gaze); B.color(i, 4, null, live ? Math.min(1, m.dist / 900 + (1 - m.stam) * 0.35) : 0.5); B.put(i, r.kind, lod); B.put(i, r.head, lod);
    }); B.end();
  }
  dispose() { this.bodies.dispose(); this.nums.dispose(); this.names.dispose(); }
}
