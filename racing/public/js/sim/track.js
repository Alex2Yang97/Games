// 把控制点变成等距采样的闭合赛道。坐标约定：前进 (sin yaw, cos yaw)，右侧 = (-fz, fx)，d > 0 在右边。
export const TOP = 42; // 平路极速（米/秒）
export const TURN = [2.25, 1.1]; // 转向速度：起步时每秒 2.25 弧度，极速时少 1.1
export const SHOULDER = 4; // 路肩宽度，再往外就是护栏
export const wrap = (v, L) => { v %= L; return v < 0 ? v + L : v; };
export const gap = (a, b, L) => { let d = (a - b) % L; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; return d; };

const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// 弯角半径小于路肩宽度时路面会打折，这里把过急的弯慢慢磨圆
function soften(pts, maxK) {
  const n = pts.length, hot = new Uint8Array(n), next = pts.map((p) => [...p]);
  for (let round = 0; round < 6000; round++) {
    let bad = false; hot.fill(0);
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 4) % n], b = pts[i], c = pts[(i + 4) % n];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
      if (Math.abs(ux * vz - uz * vx) / (lu * lv) / ((lu + lv) / 2) > maxK) { bad = true; for (let w = -16; w <= 16; w++) hot[(i + w + n) % n] = 1; }
    }
    if (!bad) return;
    for (let i = 0; i < n; i++) if (hot[i]) { const a = pts[(i + n - 3) % n], c = pts[(i + 3) % n]; for (let k = 0; k < 2; k++) next[i][k] = pts[i][k] * 0.5 + (a[k] + c[k]) * 0.25; } else { next[i][0] = pts[i][0]; next[i][1] = pts[i][1]; }
    for (let i = 0; i < n; i++) { pts[i][0] = next[i][0]; pts[i][1] = next[i][1]; }
  }
}

// 用“直道 / 弯道”描述赛道：['s', 长度]、['r', 角度, 半径]、['l', 角度, 半径]。两段长度写 null 的直道由程序求解，使首尾闭合。
function turtle(def) {
  const flip = def.mirrored ? -1 : 1, free = []; let yaw = Math.PI / 2, x = 0, z = 0;
  const walk = (lens, out) => {
    yaw = Math.PI / 2; x = z = 0; let k = 0;
    const put = () => out?.push([x * flip, z, 0]);
    for (const [t, a, r] of def.path) {
      if (t === 's') { const len = a ?? lens[k]; if (a === null) { free[k] = [Math.sin(yaw), Math.cos(yaw)]; k++; } const n = Math.max(1, Math.ceil(len)); for (let i = 0; i < n; i++) { put(); x += Math.sin(yaw) * len / n; z += Math.cos(yaw) * len / n; } }
      else { const dir = t === 'r' ? -1 : 1, rad = (a * Math.PI) / 180, n = Math.ceil(rad * r); for (let i = 0; i < n; i++) { put(); yaw += dir * rad / n / 2; x += Math.sin(yaw) * rad * r / n; z += Math.cos(yaw) * rad * r / n; yaw += dir * rad / n / 2; } }
    }
  };
  walk([0, 0]); const [a, b] = free, det = a[0] * b[1] - a[1] * b[0], lens = [(-x * b[1] + z * b[0]) / det, (-a[0] * z + a[1] * x) / det], out = [];
  if (!(lens[0] > 0 && lens[1] > 0)) throw new Error(`${def.id} 无法闭合：${lens}`);
  walk(lens, out);
  for (let n = 0; n < 60; n++) { const q = out.map((p) => [...p]); for (let i = 0; i < out.length; i++) for (let k = 0; k < 2; k++) out[i][k] = q[i][k] * 0.5 + (q[(i + 1) % q.length][k] + q[(i + q.length - 1) % q.length][k]) * 0.25; }
  return def.scale ? out.map((p) => [p[0] * def.scale, p[1] * def.scale, 0]) : out;
}
// 高度剖面 [[u, y], ...]，首尾相接、平滑过渡
function profile(pts, u) { const n = pts.length; for (let i = 0; i < n; i++) { const [a, p] = pts[i], b = i + 1 < n ? pts[i + 1][0] : pts[0][0] + 1, q = pts[(i + 1) % n][1], v = u < pts[0][0] ? u + 1 : u; if (v >= a && v <= b) { const t = (v - a) / (b - a || 1); return p + (q - p) * t * t * (3 - 2 * t); } } return 0; }

export function buildTrack(def) {
  const P = def.points || [], n = P.length, raw = def.path ? turtle(def) : [], K = def.scale || 1;
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n];
    for (let j = 0; j < 60; j++) raw.push([0, 1, 2].map((k) => cr(a[k] || 0, b[k] || 0, c[k] || 0, d[k] || 0, j / 60) * (k < 2 ? K : 0.8)));
  }
  soften(raw, 1 / 21);
  const cum = [0];
  for (let i = 0; i < raw.length; i++) { const p = raw[i], q = raw[(i + 1) % raw.length]; cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const L = cum[raw.length], N = Math.round(L / 2), step = L / N;
  const mk = () => new Float64Array(N);
  const x = mk(), y = mk(), z = mk(), tx = mk(), tz = mk(), k = mk();
  for (let i = 0, j = 0; i < N; i++) {
    const s = i * step; while (cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j]), p = raw[j], q = raw[(j + 1) % raw.length];
    x[i] = p[0] + (q[0] - p[0]) * t; z[i] = p[1] + (q[1] - p[1]) * t; y[i] = p[2] + (q[2] - p[2]) * t;
  }
  if (def.y) for (let i = 0; i < N; i++) y[i] = profile(def.y, i / N);
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N, dx = x[b] - x[a], dz = z[b] - z[a], h = Math.hypot(dx, dz); tx[i] = dx / h; tz[i] = dz / h; }
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; k[i] = (tz[a] * tx[b] - tx[a] * tz[b]) / (2 * step) * -1; } // k > 0：右弯

  const T = { def, name: def.name, length: L, N, step, half: def.half, x, y, z, tx, tz, k };
  // s 处的中心线：位置、切线、右法线
  T.at = (s, o = {}) => {
    const f = wrap(s, L) / step, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
    o.x = x[i] + (x[j] - x[i]) * t; o.y = y[i] + (y[j] - y[i]) * t; o.z = z[i] + (z[j] - z[i]) * t;
    let ax = tx[i] + (tx[j] - tx[i]) * t, az = tz[i] + (tz[j] - tz[i]) * t; const h = Math.hypot(ax, az); ax /= h; az /= h;
    o.tx = ax; o.tz = az; o.nx = -az; o.nz = ax; o.k = k[i] + (k[j] - k[i]) * t; o.slope = (y[j] - y[i]) / step;
    return o;
  };
  // 从上次的位置附近找最近的一段，返回 s 和横向偏移 d。只查附近，所以抄不了近路。
  T.locate = (px, pz, hint, o = {}) => {
    const c = Math.floor(wrap(hint, L) / step); let best = Infinity;
    for (let w = -7; w <= 7; w++) {
      const i = (c + w + N) % N, j = (i + 1) % N, ex = x[j] - x[i], ez = z[j] - z[i];
      const t = Math.max(0, Math.min(1, ((px - x[i]) * ex + (pz - z[i]) * ez) / (ex * ex + ez * ez)));
      const rx = px - x[i] - ex * t, rz = pz - z[i] - ez * t, d2 = rx * rx + rz * rz;
      if (d2 < best) { best = d2; o.s = wrap((i + t) * step, L); o.d = Math.sqrt(d2) * (rx * -ez + rz * ex >= 0 ? 1 : -1); }
    }
    return o;
  };
  // 赛道与自己相交的地方：高度接近是平交路口，否则是立交
  T.crossings = []; T.over = new Uint8Array(N);
  for (let i = 0; i < N; i++) for (let j = i + 20; j < N; j++) {
    if (N - j + i < 20 || Math.abs(x[i] - x[j]) + Math.abs(z[i] - z[j]) > 8) continue;
    const a = (i + 1) % N, b = (j + 1) % N, rx = x[a] - x[i], rz = z[a] - z[i], sx = x[b] - x[j], sz = z[b] - z[j], det = rx * sz - rz * sx; if (Math.abs(det) < 1e-9) continue;
    const t = ((x[j] - x[i]) * sz - (z[j] - z[i]) * sx) / det, u = ((x[j] - x[i]) * rz - (z[j] - z[i]) * rx) / det;
    if (t >= 0 && t < 1 && u >= 0 && u < 1) T.crossings.push({ a: (i + t) * step, b: (j + u) * step, x: x[i] + rx * t, z: z[i] + rz * t, level: Math.abs(y[i] - y[j]) < 1.5, up: y[i] > y[j] ? 0 : 1, y: Math.max(y[i], y[j]) });
  }
  for (const [u0, u1] of def.bridge || []) for (let i = 0; i < N; i++) { const u = i / N; if (u0 < u1 ? u >= u0 && u <= u1 : u >= u0 || u <= u1) T.over[i] = 1; }
  T.level = T.crossings.filter((c) => c.level);
  T.inCrossing = (s, r) => T.level.some((c) => Math.abs(gap(s, c.a, L)) < r || Math.abs(gap(s, c.b, L)) < r);
  const list = (key, f) => (def[key] || []).map(f);
  const S = (u) => wrap(u * L, L), D = (d) => d * T.half;
  T.boxes = list('boxes', (u) => [-0.66, -0.22, 0.22, 0.66].map((d) => ({ s: S(u), d: D(d) }))).flat();
  T.pads = list('pads', ([u, d]) => ({ s: S(u), d: D(d), hw: 2, len: 6 }));
  T.ramps = list('ramps', ([u, d, hw, h = 1.5]) => ({ s: S(u), d: D(d), hw: hw * T.half, len: 9, h }));
  T.patches = list('patches', ([kind, u, len, d, hw]) => ({ kind, s: S(u), len, d: D(d), hw: hw * T.half }));
  T.hazards = list('hazards', (h, i) => ({ ...h, i, s: S(h.u), d: D(h.d || 0), amp: D(h.amp || 0), r: h.r || 1.6 }));
  let line = null; Object.defineProperty(T, 'line', { get: () => (line ??= racingLine(T)) }); // 只有比赛才用得到，缩略图不算
  return T;
}

// 赛车线：在路宽内找曲率最小的走法（外-内-外），再推算每一点的最高过弯速度和刹车点
function racingLine(T) {
  const { N, x, z, tx, tz, step } = T, lim = T.half - 1.5, d = new Float64Array(N), k = new Float64Array(N), v = new Float64Array(N);
  const px = (i) => x[i] - tz[i] * d[i], pz = (i) => z[i] + tx[i] * d[i];
  let M = 0, id = []; // 由粗到细：先移动整条线，再修细节
  for (const h of [16, 8, 4, 2]) {
    M = Math.round(N / h); const next = Array.from({ length: M }, (_, i) => Math.round((i * N) / M) % N); id = next;
    for (let n = 0; n < 500; n++) for (let i = 0; i < M; i++) { const a = id[(i + M - 2) % M], b = id[(i + M - 1) % M], q = id[i], c = id[(i + 1) % M], e = id[(i + 2) % M], gx = (4 * (px(b) + px(c)) - px(a) - px(e)) / 6 - px(q), gz = (4 * (pz(b) + pz(c)) - pz(a) - pz(e)) / 6 - pz(q); d[q] = Math.max(-lim, Math.min(lim, d[q] + gx * -tz[q] + gz * tx[q])); }
    for (let i = 0; i < M; i++) { const a = id[i], b = i + 1 < M ? id[i + 1] : N, e = d[b % N]; for (let m = a + 1; m < b; m++) d[m] = d[a] + ((e - d[a]) * (m - a)) / (b - a); }
  }
  for (let n = 0; n < 6; n++) { const o = d.slice(); for (let i = 0; i < N; i++) d[i] = o[i] / 2 + (o[(i + 1) % N] + o[(i + N - 1) % N]) / 4; }
  for (let i = 0; i < N; i++) { const a = (i + N - 3) % N, b = (i + 3) % N, ux = px(i) - px(a), uz = pz(i) - pz(a), wx = px(b) - px(i), wz = pz(b) - pz(i), lu = Math.hypot(ux, uz), lw = Math.hypot(wx, wz); k[i] = -(uz * wx - ux * wz) / (lu * lw) / ((lu + lw) / 2); v[i] = Math.min(TOP * 1.4, (TURN[0] * 0.94) / (Math.abs(k[i]) + TURN[1] / TOP)); }
  for (let n = N * 2; n-- > 0;) { const i = n % N, j = (i + 1) % N; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * 26 * step)); }
  const mix = (a, s) => { const f = wrap(s, T.length) / step, i = Math.floor(f) % N, t = f - Math.floor(f); return a[i] + (a[(i + 1) % N] - a[i]) * t; };
  return { d, k, v, off: (s) => mix(d, s), bend: (s) => mix(k, s), pace: (s) => mix(v, s) };
}

// 障碍物的位置只由时间决定，画面和碰撞用同一个函数，永远对得上
export function hazardAt(h, t, o = {}) {
  const a = (t / h.period + h.i * 0.37) % 1;
  o.d = h.d; o.y = 0;
  if (h.type === 'roller') o.d = h.d + Math.sin(a * Math.PI * 2) * h.amp;
  else if (h.type === 'gate') o.d = Math.tanh(Math.sin(a * Math.PI * 2) * 3) * h.amp;
  else if (h.type === 'stomper') o.y = a < 0.55 ? 5.5 : a < 0.6 ? 5.5 * (1 - ((a - 0.55) / 0.05) ** 2) : a < 0.75 ? 0 : 5.5 * ((a - 0.75) / 0.25);
  return o;
}
