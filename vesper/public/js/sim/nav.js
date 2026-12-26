// 车道、信号灯和寻路。
import { ROAD, sampleEdge } from './world.js';
import { clamp } from './rng.js';

export class Nav {
  constructor(w) { this.w = w; this.time = 0; for (const e of w.edges) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < e.n; i++) { a = Math.min(a, e.x[i]); b = Math.max(b, e.x[i]); c = Math.min(c, e.z[i]); d = Math.max(d, e.z[i]); } e.bb = [a, b, c, d]; } }
  // dir=1 从 a 到 b；车靠右行驶，lane 0 最靠中线
  laneOffset(e, lane) { const T = ROAD[e.type]; return 0.25 + (Math.min(lane, T.lanes - 1) + 0.5) * T.laneW; }
  lanePoint(e, dir, lane, s, out) { // s 是沿行驶方向走过的距离
    const p = sampleEdge(e, dir > 0 ? s : e.len - s, out), l = this.laneOffset(e, lane) * dir; const x = p.x - p.dz * l, z = p.z + p.dx * l; out.x = x; out.z = z; out.dx = p.dx * dir; out.dz = p.dz * dir; out.slope *= dir; return out;
  }
  endNode(e, dir) { return this.w.nodes[dir > 0 ? e.b : e.a]; }
  trims(e, dir) { return dir > 0 ? [e.trimA, e.trimB] : [e.trimB, e.trimA]; }
  // 绿 0、黄 1、红 2。按路口编号错开周期
  light(node, phase) { if (!node.signal) return 0; const T = 26, t = (this.time + node.id * 7.3) % T, a = phase ? t - T / 2 : t, u = a < 0 ? a + T : a; return u < 9.5 ? 0 : u < 11.6 ? 1 : 2; }
  exits(node, from) { return node.edges.filter((r) => r.e !== from); }
  refAt(node, e) { return node.edges.find((r) => r.e === e); }
  nearest(x, z, filter) { // 最近的道路位置
    let best = null, bd = 1e18;
    for (const e of this.w.edges) { const q = e.bb, ex = x < q[0] ? q[0] - x : x > q[1] ? x - q[1] : 0, ez = z < q[2] ? q[2] - z : z > q[3] ? z - q[3] : 0; if (ex * ex + ez * ez >= bd || filter && !filter(e)) continue; /* 整条路都比已找到的远 */ for (let i = 0; i < e.n; i += 2) { const d = (e.x[i] - x) ** 2 + (e.z[i] - z) ** 2; if (d < bd) { bd = d; best = { e, i }; } } }
    if (!best) return null; const e = best.e; let r = null, rd = 1e18;
    for (let i = Math.max(0, best.i - 2); i < Math.min(e.n - 1, best.i + 2); i++) { const dx = e.x[i + 1] - e.x[i], dz = e.z[i + 1] - e.z[i], t = clamp(((x - e.x[i]) * dx + (z - e.z[i]) * dz) / (dx * dx + dz * dz), 0, 1), d = (x - e.x[i] - dx * t) ** 2 + (z - e.z[i] - dz * t) ** 2; if (d < rd) { rd = d; r = e.s[i] + (e.s[i + 1] - e.s[i]) * t; } }
    return { e, s: r, d: Math.sqrt(rd) };
  }
  // A*：返回 [{e, dir}] 和起终点在边上的位置
  route(from, to) {
    const A = from.s !== undefined ? from : this.nearest(from.x, from.z), B = to.s !== undefined ? to : this.nearest(to.x, to.z), { nodes, edges } = this.w;
    if (!A || !B) return null;
    if (A.e === B.e) return { A, B, path: [{ e: A.e, dir: B.s >= A.s ? 1 : -1 }] };
    const n = nodes.length, G = new Float64Array(n).fill(1e18), came = new Array(n), open = [], done = new Uint8Array(n), bx = sampleEdge(B.e, B.s, {}), cost = (e) => e.len / ROAD[e.type].speed;
    const hN = (i) => Math.hypot(nodes[i].x - bx.x, nodes[i].z - bx.z) / 25, push = (i, g, c) => { if (g < G[i]) { G[i] = g; came[i] = c; open.push([g + hN(i), i]); } };
    const v = ROAD[A.e.type].speed; push(A.e.a, A.s / v, { e: A.e, dir: -1, p: -1 }); push(A.e.b, (A.e.len - A.s) / v, { e: A.e, dir: 1, p: -1 });
    let end = -1, best = 1e18, bdir = 1; const w = ROAD[B.e.type].speed;
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i; const [f, i] = open[k]; open[k] = open[open.length - 1]; open.pop(); if (done[i]) continue; if (f >= best) break; done[i] = 1;
      if (i === B.e.a && G[i] + B.s / w < best) { best = G[i] + B.s / w; end = i; bdir = 1; } if (i === B.e.b && G[i] + (B.e.len - B.s) / w < best) { best = G[i] + (B.e.len - B.s) / w; end = i; bdir = -1; }
      for (const r of nodes[i].edges) { const e = edges[r.e]; push(r.out ? e.b : e.a, G[i] + cost(e), { e, dir: r.out ? 1 : -1, p: i }); }
    }
    if (end < 0) return null; const path = [{ e: B.e, dir: bdir }]; for (let i = end; i >= 0;) { const c = came[i]; path.unshift({ e: c.e, dir: c.dir }); i = c.p; }
    return { A, B, path };
  }
  polyline(r, step = 10) { // 导航线
    const o = []; if (!r) return o; const p = {};
    r.path.forEach(({ e, dir }, i) => { let a = dir > 0 ? 0 : e.len, b = dir > 0 ? e.len : 0; if (i === 0) a = r.A.s; if (i === r.path.length - 1) b = r.B.s; const n = Math.max(1, Math.round(Math.abs(b - a) / step)); for (let k = i ? 1 : 0; k <= n; k++) { sampleEdge(e, a + (b - a) * k / n, p); o.push([p.x, p.z, p.y]); } });
    return o;
  }
}
