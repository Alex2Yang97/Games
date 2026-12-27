// 把“直道 / 弯道”描述变成等距采样的闭合公路。坐标约定：前进 (sin yaw, cos yaw)，右侧 = (-fz, fx)，d > 0 在右边。
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const wrap = (v, L) => { v %= L; return v < 0 ? v + L : v; };
export const gap = (a, b, L) => { let d = (a - b) % L; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; return d; };
const STEP = 2;

// ['s', 长度]、['r', 角度, 半径]、['l', 角度, 半径]。两段长度写 null 的直道由程序求解，使首尾闭合。
function turtle(def) {
  const flip = def.mirrored ? -1 : 1, free = []; let yaw, x, z;
  const walk = (lens, out) => {
    yaw = Math.PI / 2; x = z = 0; let k = 0; const put = () => out?.push([x * flip, z]);
    for (const [t, a, r] of def.path) {
      if (t === 's') { const len = a ?? lens[k]; if (a === null) { free[k] = [Math.sin(yaw), Math.cos(yaw)]; k++; } const n = Math.max(1, Math.ceil(len)); for (let i = 0; i < n; i++) { put(); x += Math.sin(yaw) * len / n; z += Math.cos(yaw) * len / n; } }
      else { const dir = t === 'r' ? -1 : 1, rad = (a * Math.PI) / 180, n = Math.ceil(rad * r); for (let i = 0; i < n; i++) { put(); yaw += dir * rad / n / 2; x += Math.sin(yaw) * rad * r / n; z += Math.cos(yaw) * rad * r / n; yaw += dir * rad / n / 2; } }
    }
  };
  walk([0, 0]); const [a, b] = free, det = a[0] * b[1] - a[1] * b[0], lens = [(-x * b[1] + z * b[0]) / det, (-a[0] * z + a[1] * x) / det], out = [];
  if (!(lens[0] > 0 && lens[1] > 0)) throw new Error(`${def.id} 无法闭合：${lens.map((v) => v.toFixed(0))}`);
  walk(lens, out);
  return ease(out, def);
}
// 控制点描述：Catmull-Rom 曲线穿过每个点
function spline(def) {
  const P = def.points, n = P.length, f = def.mirrored ? -1 : 1, out = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < n; i++) { const [a, b, c, d] = [P[(i + n - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]], m = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1])); for (let j = 0; j < m; j++) out.push([cr(a[0], b[0], c[0], d[0], j / m) * f, cr(a[1], b[1], c[1], d[1], j / m)]); }
  return ease(out, def);
}
// 缓和曲线：弯道入口曲率渐变，开起来不会“突然折一下”
function ease(out, def) {
  let cur = out; for (let n = 0; n < (def.ease ?? 160); n++) { const q = cur, m = q.length; cur = new Array(m); for (let i = 0; i < m; i++) { const p = q[i], u = q[i ? i - 1 : m - 1], v = q[i + 1 < m ? i + 1 : 0]; cur[i] = [p[0] * 0.5 + (u[0] + v[0]) * 0.25, p[1] * 0.5 + (u[1] + v[1]) * 0.25]; } }
  return cur;
}
function profile(pts, u) { const n = pts.length; for (let i = 0; i < n; i++) { const [a, p] = pts[i], b = i + 1 < n ? pts[i + 1][0] : pts[0][0] + 1, q = pts[(i + 1) % n][1], v = u < pts[0][0] ? u + 1 : u; if (v >= a && v <= b) { const t = (v - a) / (b - a || 1); return p + (q - p) * t * t * (3 - 2 * t); } } return 0; }
const blur = (a, r, times = 2) => { const n = a.length; for (let q = 0; q < times; q++) { const s = Float64Array.from(a); let sum = 0; for (let i = -r; i <= r; i++) sum += s[(i + n) % n]; for (let i = 0; i < n; i++) { a[i] = sum / (2 * r + 1); sum += s[(i + r + 1) % n] - s[(i - r + n) % n]; } } return a; };

export function buildTrack(def) {
  const raw = def.points ? spline(def) : turtle(def), m = raw.length, cum = [0];
  for (let i = 0; i < m; i++) { const p = raw[i], q = raw[(i + 1) % m]; cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const L = cum[m], N = Math.round(L / STEP), step = L / N, mk = () => new Float64Array(N);
  const x = mk(), y = mk(), z = mk(), tx = mk(), tz = mk(), k = mk(), bank = mk();
  for (let i = 0, j = 0; i < N; i++) { const s = i * step; while (cum[j + 1] < s) j++; const t = (s - cum[j]) / (cum[j + 1] - cum[j]), p = raw[j], q = raw[(j + 1) % m]; x[i] = p[0] + (q[0] - p[0]) * t; z[i] = p[1] + (q[1] - p[1]) * t; }
  if (def.y) { for (let i = 0; i < N; i++) y[i] = profile(def.y, i / N); blur(y, 8); }
  // crest：短促的坡顶 [位置, 高, 上坡长, 下坡长]。全速冲过去四个轮子会离地
  for (const [u, h, up, down] of def.crest || []) for (let i = 0; i < N; i++) { const e = gap(i * step, u * L, L), q = e < 0 ? -e / up : e / down; if (q < 1) y[i] += h * (0.5 + 0.5 * Math.cos(q * Math.PI)); }
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N, dx = x[b] - x[a], dz = z[b] - z[a], h = Math.hypot(dx, dz); tx[i] = dx / h; tz[i] = dz / h; }
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; k[i] = (tx[a] * tz[b] - tz[a] * tx[b]) / (2 * step); } // k > 0：右弯
  blur(k, 2, 1); for (let i = 0; i < N; i++) bank[i] = Math.max(-1, Math.min(1, k[i] * 60)) * (def.bank ?? 0.06); blur(bank, 12);
  // 城市和港湾是平地：弯道绕低的那一侧路边抬起来，否则内侧会沉到地面下面，路肩和白线全被盖住
  if (def.flat) for (let i = 0; i < N; i++) y[i] += Math.abs(bank[i]) * ((def.half ?? 8) + (def.shoulder ?? 2.6) + 0.5);
  const vert = mk(), vw = Math.max(1, Math.round(6 / step)); for (let i = 0; i < N; i++) { const a = y[(i + vw) % N], b = y[(i - vw + N) % N]; vert[i] = (a + b - 2 * y[i]) / (vw * step) ** 2; } blur(vert, 3); // 竖直方向的弯曲：坡顶为负，坡底为正

  const half = def.half ?? 8, edge = half + (def.shoulder ?? 2.6), T = { def, id: def.id, name: def.name, length: L, N, step, half, edge, x, y, z, tx, tz, k, bank, vert };
  T.at = (s, o = {}) => {
    const f = wrap(s, L) / step, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
    o.x = x[i] + (x[j] - x[i]) * t; o.y = y[i] + (y[j] - y[i]) * t; o.z = z[i] + (z[j] - z[i]) * t;
    let ax = tx[i] + (tx[j] - tx[i]) * t, az = tz[i] + (tz[j] - tz[i]) * t; const h = Math.hypot(ax, az); ax /= h; az /= h;
    o.tx = ax; o.tz = az; o.nx = -az; o.nz = ax; o.k = k[i] + (k[j] - k[i]) * t; o.bank = bank[i] + (bank[j] - bank[i]) * t; o.slope = (y[j] - y[i]) / step; o.vert = vert[i] + (vert[j] - vert[i]) * t; return o;
  };
  // 从上次的位置附近找最近的一段，返回 s 和横向偏移 d
  T.locate = (px, pz, hint, o = {}) => {
    const c = Math.floor(wrap(hint, L) / step); let best = Infinity;
    for (let w = -6; w <= 6; w++) {
      const i = (c + w + N) % N, j = (i + 1) % N, ex = x[j] - x[i], ez = z[j] - z[i], t = Math.max(0, Math.min(1, ((px - x[i]) * ex + (pz - z[i]) * ez) / (ex * ex + ez * ez)));
      const rx = px - x[i] - ex * t, rz = pz - z[i] - ez * t, d2 = rx * rx + rz * rz;
      if (d2 < best) { best = d2; o.s = wrap((i + t) * step, L); o.d = Math.sqrt(d2) * (rx * -ez + rz * ex >= 0 ? 1 : -1); }
    }
    return o;
  };
  // 过弯限速表：先按侧向抓地算每点极限，再倒推刹车点
  T.speedLimit = (lat, brake) => { const v = new Float64Array(N); for (let i = 0; i < N; i++) v[i] = Math.min(110, Math.sqrt(lat / Math.max(1e-5, Math.abs(k[i])))); for (let r = 0; r < 2; r++) for (let i = N - 1; i >= 0; i--) { const n = v[(i + 1) % N]; v[i] = Math.min(v[i], Math.sqrt(n * n + 2 * brake * step)); } return v; };
  // 立体交叉：桥面、隧道、车道、特殊段
  const seg = (list) => { const a = new Uint8Array(N); for (const [u0, u1, v = 1] of list || []) for (let i = 0; i < N; i++) { const u = i / N; if (u0 < u1 ? u >= u0 && u <= u1 : u >= u0 || u <= u1) a[i] = v; } return a; };
  T.bridge = seg(def.bridge); T.tunnel = seg(def.tunnel); T.idx = (s) => Math.floor(wrap(s, L) / step) % N; T.soft = (s) => { const i = T.idx(s); return !!def.rail && !T.tunnel[i] && !T.bridge[i]; }; // 这一段是会被撞弯的钢护栏
  T.lanes = def.lanes; // [[d, 方向], ...]
  return T;
}
