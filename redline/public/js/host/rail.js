// 钢护栏被撞弯：物理给出每处凹陷的位置和深度，这里只改附近那几块网格的顶点（波形梁、立柱、反光片）
import { gap, sag, sagK, span } from '../sim/race.js';
import { hash } from './geo.js';
export function bender(W) {
  const { T } = W, parts = []; // {mesh, sd, kind, base, norm}
  W.bendable = (mesh, sd, kind) => { parts.push({ mesh, sd, kind }); return mesh; };
  const p = {}, seen = new Map(), key = (b) => b.sd * 1e6 + b.s;
  function redo(q, list) {
    const P = q.mesh.geometry.attributes.position, N = q.mesh.geometry.attributes.normal, H = q.mesh.geometry.attributes.hurt; q.base ??= P.array.slice(); q.norm ??= N.array.slice(); const B = q.base, M = q.norm; let lo = 1e9, hi = -1;
    for (let i = 0; i < P.count; i++) {
      const j = i * 3, x = B[j], y = B[j + 1], z = B[j + 2]; let g = 0, k = 0, f = null, u = 0;
      for (const b of list) { const a = (x - b.x) * b.tx + (z - b.z) * b.tz; if (Math.abs(a) > b.w || Math.abs((x - b.x) * b.nx + (z - b.z) * b.nz) > 1.5) continue; const v = sag(b.dep, a); if (v > g) { g = v; k = sagK(b.dep, a); f = b; u = a; } }
      if (!f) continue; const h = y - f.y - f.slope * u, col = Math.round((f.s + u) / T.step * 2), core = Math.exp(-((u / (0.9 + f.dep * 2)) ** 2)), crease = (hash(col + f.sd) - 0.5) * (0.35 + core); // 每一列往外多一点或少一点，越靠近撞击点折得越厉害
      const out = q.kind === 'post' ? g * Math.min(1.1, Math.max(0, h / 0.6)) : g * (1 + crease * 0.5 + (h - 0.58) * (1.2 + crease * 2.4)), sx = f.nx * f.sd, sz = f.nz * f.sd;
      P.array[j] = x + sx * out; P.array[j + 1] = y - g * (q.kind === 'post' ? 0.06 : 0.24 + core * 0.3 + crease * 0.35); P.array[j + 2] = z + sz * out;
      const n = M[j] * sx + M[j + 2] * sz, kk = k + crease * g * 1.6; let a = M[j] - f.tx * kk * n, c = M[j + 2] - f.tz * kk * n, e = M[j + 1] - g * 0.9 * n; const l = Math.hypot(a, e, c) || 1; N.array[j] = a / l; N.array[j + 1] = e / l; N.array[j + 2] = c / l; if (H) H.array[i] = Math.min(1, g * 1.5 + core * 0.7); lo = Math.min(lo, i); hi = Math.max(hi, i);
    }
    if (hi < 0) return; for (const A of H ? [P, N, H] : [P, N]) { const n = A.itemSize; A.clearUpdateRanges(); A.addUpdateRange(lo * n, (hi - lo + 1) * n); A.needsUpdate = true; }
  }
  /** 每帧调用：只有凹陷变深的那一刻才动网格 */
  W.bend = (bends) => {
    let hot = null; for (const b of bends) if (b.dep > 0.02 && !(seen.get(key(b))?.dep >= b.dep)) { T.at(b.s, p); const d = b.sd * T.edge; const q = { s: b.s, sd: b.sd, dep: b.dep, w: span(b.dep), x: p.x + p.nx * d, y: p.y - d * p.bank, z: p.z + p.nz * d, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz, slope: p.slope }; seen.set(key(b), q); (hot ??= []).push(q); }
    if (!hot) return; for (const q of parts) { const c = q.mesh.geometry.boundingSphere, near = (b) => (!q.sd || b.sd === q.sd) && Math.hypot(b.x - c.center.x, b.z - c.center.z) < c.radius + b.w; if (hot.some(near)) redo(q, [...seen.values()].filter(near)); }
  };
}
