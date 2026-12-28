// 碰撞用的刚体。开着的车是平面刚体（位置、速度、绕竖轴的转动）；被撞飞的车、路障和翻滚中的车是三维刚体 o.rb。
// 坐标与别处一致：前进 (sin yaw, 0, cos yaw)。开着的车 o.w 向右为正，所以绕 +y 的角速度是 -o.w。
import { wrap } from './track.js';
const { abs, min, max, sin, cos, sqrt, hypot, sign } = Math, GRAV = 13, P = {}, Q = {};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const turn = (q, x, y, z, o) => { const [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o; };
const back = (q, x, y, z, o) => { K[0] = -q[0]; K[1] = -q[1]; K[2] = -q[2]; K[3] = q[3]; return turn(K, x, y, z, o); };
const K = [0, 0, 0, 1], A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], F = [0, 0, 0], U = [0, 0, 0], R = [0, 0, 0];

// 把一个物体变成三维刚体。size: { m 质量, hw 半宽, hl 半长, H 高, cz 中心前后偏移 }
export function launch(o, size, pitch = 0, roll = 0) {
  const { m, hw, hl, H, cz = 0 } = size, com = H * 0.36, w = hw * 0.92, t = hw * 0.7, wz = hl * 0.62;
  // 接触点（相对质心）：四个轮子、车头车尾的上下角、车顶四角。最后一位 1 表示轮子
  const pts = [[w, -com, wz, 1], [-w, -com, wz, 1], [w, -com, -wz, 1], [-w, -com, -wz, 1]]; for (const s of [1, -1]) for (const e of [1, -1]) pts.push([s * w, H * 0.2 - com, e * hl, 0], [s * hw, H * 0.55 - com, e * hl * 0.96, 0], [s * t, H - com, e * hl * (e > 0 ? 0.22 : 0.62), 0]);
  if (size.body) { // 小物件：箱子八个角、圆桶上下两圈、路锥的方底座加尖顶
    pts.length = 0; const top = H - com; if (size.body === 'round') for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, x = cos(a) * hw, z = sin(a) * hw; pts.push([x, -com, z, 0], [x, top, z, 0]); } else { for (const x of [-hw, hw]) for (const z of [-hl, hl]) { pts.push([x, -com, z, 0]); if (size.body === 'box') pts.push([x, top, z, 0]); } if (size.body === 'cone') pts.push([0, top, 0, 0]); }
  }
  const k = 12 / m, L = hl * 2, W = hw * 2, q = [0, sin(o.yaw / 2), 0, cos(o.yaw / 2)], spin = o.spec ? -(o.w || 0) : 0;
  if (pitch || roll) { const a = sin(pitch / 2), b = sin(roll / 2), c = cos(pitch / 2), d = cos(roll / 2), r = [a * d, a * b * -1, c * b, c * d], [x, y, z, s] = q; q[0] = s * r[0] + x * r[3] + y * r[2] - z * r[1]; q[1] = s * r[1] - x * r[2] + y * r[3] + z * r[0]; q[2] = s * r[2] + x * r[1] - y * r[0] + z * r[3]; q[3] = s * r[3] - x * r[0] - y * r[1] - z * r[2]; }
  o.rb = { m, hw, hl, H, cz, com, pts, q, pq: q.slice(), v: [o.vx || 0, o.vy || 0, o.vz || 0], w: [0, spin, 0], ii: [k / (H * H + L * L), k / (W * W + L * L), k / (H * H + W * W)], p: [0, 0, 0], calm: 0, hit: 0, light: size.body ? size.light ?? 0.022 : 0 };
  turn(q, 0, com, cz, A); o.rb.p[0] = o.x + A[0]; o.rb.p[1] = o.y + A[1] + 0.02; o.rb.p[2] = o.z + A[2]; return o.rb;
}
// 由质心推回车的原点、朝向和速度，其余代码（画面、电脑车手、名次）照旧读这些
function sync(o) { const b = o.rb; turn(b.q, 0, b.com, b.cz, A); o.x = b.p[0] - A[0]; o.y = b.p[1] - A[1]; o.z = b.p[2] - A[2]; o.vx = b.v[0]; o.vy = b.v[1]; o.vz = b.v[2]; turn(b.q, 0, 0, 1, A); if (hypot(A[0], A[2]) > 0.2) o.yaw = Math.atan2(A[0], A[2]); }
export const shift = (o, dx, dz) => { o.x += dx; o.z += dz; if (o.rb) { o.rb.p[0] += dx; o.rb.p[2] += dz; } };

// ---- 冲量：r 是接触点相对质心的位置，平面刚体忽略高度 ----
export function velAt(o, rx, ry, rz, out) { const b = o.rb; if (b) { const [x, y, z] = b.w; out[0] = b.v[0] + y * rz - z * ry; out[1] = b.v[1] + z * rx - x * rz; out[2] = b.v[2] + x * ry - y * rx; } else { const s = o.spec ? -(o.w || 0) : 0; out[0] = (o.vx || 0) + s * rz; out[1] = 0; out[2] = (o.vz || 0) - s * rx; } return out; }
function spinBy(b, tx, ty, tz, out) { back(b.q, tx, ty, tz, B); return turn(b.q, B[0] * b.ii[0], B[1] * b.ii[1], B[2] * b.ii[2], out); }
export function soft(o, m, iz, rx, ry, rz, x, y, z) { const b = o.rb; if (b) { spinBy(b, ry * z - rz * y, rz * x - rx * z, rx * y - ry * x, C); return 1 / b.m + (C[1] * rz - C[2] * ry) * x + (C[2] * rx - C[0] * rz) * y + (C[0] * ry - C[1] * rx) * z; } const t = rz * x - rx * z; return 1 / m + (t * t) / iz; }
export function push(o, m, iz, rx, ry, rz, x, y, z) { const b = o.rb; if (b) { b.v[0] += x / b.m; b.v[1] += y / b.m; b.v[2] += z / b.m; spinBy(b, ry * z - rz * y, rz * x - rx * z, rx * y - ry * x, C); b.w[0] += C[0]; b.w[1] += C[1]; b.w[2] += C[2]; o.vx = b.v[0]; o.vz = b.v[2]; b.calm = 0; } else { o.vx += x / m; o.vz += z / m; if (o.spec) o.w -= (rz * x - rx * z) / iz; } }

// 一个接触点：法向 n，弹性 e，摩擦 mu；轮子沿滚动方向的摩擦小得多
function contact(b, rx, ry, rz, nx, ny, nz, pen, dt, e, mu, wheel) {
  const [wx, wy, wz] = b.w; let x = b.v[0] + wy * rz - wz * ry, y = b.v[1] + wz * rx - wx * rz, z = b.v[2] + wx * ry - wy * rx; const vn = x * nx + y * ny + z * nz, bias = min(2.4, max(0, pen - 0.015) * 0.14 / dt); if (vn >= bias) return 0;
  const o = W, calm = b.calm; o.rb = b; const Kn = soft(o, 0, 0, rx, ry, rz, nx, ny, nz), J = (bias - vn * (vn < -1.6 ? 1 + e : 1)) / Kn; push(o, 0, 0, rx, ry, rz, nx * J, ny * J, nz * J);
  velAt(o, rx, ry, rz, F); const n2 = F[0] * nx + F[1] * ny + F[2] * nz; x = F[0] - nx * n2; y = F[1] - ny * n2; z = F[2] - nz * n2;
  if (wheel) { turn(b.q, 0, 0, 1, U); const f = x * U[0] + y * U[1] + z * U[2], keep = 0.72; x -= U[0] * f * keep; y -= U[1] * f * keep; z -= U[2] * f * keep; }
  const v = sqrt(x * x + y * y + z * z); if (v > 1e-4) { x /= v; y /= v; z /= v; const Jt = min(mu * J, v / soft(o, 0, 0, rx, ry, rz, x, y, z)); push(o, 0, 0, rx, ry, rz, -x * Jt, -y * Jt, -z * Jt); } b.calm = calm; return -vn; // 只有外力才算惊动它
}
const W = { rb: null, vx: 0, vz: 0 };

// 轻的小物件（b.light）受空气阻力大，滚几下就停。
// 推进一步。返回这一步里车身（不是轮子）最重的一次撞地速度，用来放火花和声音
export function fly(o, T, dt) {
  const b = o.rb; b.pq[0] = b.q[0]; b.pq[1] = b.q[1]; b.pq[2] = b.q[2]; b.pq[3] = b.q[3]; if (b.calm > 0.5) { b.v[0] = b.v[1] = b.v[2] = b.w[0] = b.w[1] = b.w[2] = 0; o.vx = o.vz = 0; return 0; }
  b.v[1] -= GRAV * dt; const lt = b.light, air = 1 - dt * (lt ? 0.05 + lt * hypot(...b.v) : 0.05), damp = 1 - dt * (lt ? 1.4 : 0.35); for (let i = 0; i < 3; i++) { b.v[i] *= air; b.w[i] = clamp(b.w[i] * damp, -9, 9); b.p[i] += b.v[i] * dt; }
  const [x, y, z, w] = b.q, [p, q, r] = b.w, h = dt / 2; b.q[0] += h * (p * w + q * z - r * y); b.q[1] += h * (q * w + r * x - p * z); b.q[2] += h * (r * w + p * y - q * x); b.q[3] += h * (-p * x - q * y - r * z); const l = 1 / hypot(...b.q); for (let i = 0; i < 4; i++) b.q[i] *= l;
  T.locate(b.p[0], b.p[2], o.s, Q); o.s = Q.s; T.at(o.s, P); const { slope: sl, bank: bk } = P, gx = -(sl * P.tx - bk * P.nx), gz = -(sl * P.tz - bk * P.nz), gl = 1 / hypot(gx, 1, gz); let bang = 0, touch = 0; const mark = (v, a, c, d, nx, ny, nz) => { if (v <= bang) return; bang = v; const m = b.at || (b.at = [0, 0, 0, 0, 0, 0]); m[0] = a; m[1] = c + b.com; m[2] = d + b.cz; back(b.q, nx, ny, nz, B); m[3] = B[0]; m[4] = B[1]; m[5] = B[2]; }; // 记下最重的一次磕在车身哪里、朝哪个方向
  for (let n = 0; n < 2; n++) for (const [a, c, d, wheel] of b.pts) {
    turn(b.q, a, c, d, R); const [rx, ry, rz] = R, ex = b.p[0] + rx - P.x, ez = b.p[2] + rz - P.z, side = ex * P.nx + ez * P.nz, g = P.y + (ex * P.tx + ez * P.tz) * sl - side * bk, pen = (g - b.p[1] - ry) * gl;
    if (pen > 0) { touch++; const v = contact(b, rx, ry, rz, gx * gl, gl, gz * gl, pen, dt, lt ? 0.3 : wheel ? 0.12 : 0.22, lt ? 0.75 : wheel ? 0.72 : 0.5, wheel); if (!wheel) mark(v, a, c, d, gx * gl, gl, gz * gl); }
    const over = abs(side) - T.edge; if (over > 0) { const s = -sign(side), v = contact(b, rx, ry, rz, P.nx * s, 0, P.nz * s, over, dt, 0.24, 0.28, 0); mark(v, a, c, d, P.nx * s, 0, P.nz * s); }
  }
  if (touch && hypot(...b.v) < 0.35 && hypot(...b.w) < 0.3) b.calm += dt; else b.calm = 0;
  sync(o); T.locate(o.x, o.z, o.s, Q); o.s = wrap(Q.s, T.length); o.d = Q.d; return bang;
}

// ---- 俯视轮廓：有朝向的长方形。翻滚中的车按实际姿态投影 ----
export function outline(o, hw, hl, H, cz, out) {
  const s = sin(o.yaw), c = cos(o.yaw), b = o.rb; out.s = s; out.c = c; if (!b) { out.x = o.x + s * cz; out.z = o.z + c * cz; out.hw = hw; out.hl = hl; out.y0 = o.y; out.y1 = o.y + H; return out; }
  turn(b.q, 1, 0, 0, A); turn(b.q, 0, 1, 0, B); turn(b.q, 0, 0, 1, C); const h = H / 2, k = h - b.com; const on = (v, x, z) => abs(v[0] * x + v[2] * z), up = hw * abs(A[1]) + h * abs(B[1]) + hl * abs(C[1]);
  out.x = b.p[0] + B[0] * k; out.z = b.p[2] + B[2] * k; out.hl = hl * on(C, s, c) + hw * on(A, s, c) + h * on(B, s, c); out.hw = hl * on(C, c, -s) + hw * on(A, c, -s) + h * on(B, c, -s); out.y0 = b.p[1] + B[1] * k - up; out.y1 = out.y0 + 2 * up; return out;
}
// 两个长方形的分离轴检测。重叠时填好 hit：法线（a 指向 b）、深度、接触点
export function overlap(a, b, hit) {
  const dx = b.x - a.x, dz = b.z - a.z; let best = 1e9; if (dx * dx + dz * dz > (a.hl + a.hw + b.hl + b.hw) ** 2) return false;
  for (let i = 0; i < 4; i++) { const q = i < 2 ? a : b, x = i % 2 ? q.c : q.s, z = i % 2 ? -q.s : q.c, d = dx * x + dz * z, ra = abs(a.s * x + a.c * z) * a.hl + abs(a.c * x - a.s * z) * a.hw, rb = abs(b.s * x + b.c * z) * b.hl + abs(b.c * x - b.s * z) * b.hw, pen = ra + rb - abs(d); if (pen <= 0) return false; if (pen < best - 1e-6) { best = pen; const k = d < 0 ? -1 : 1; hit.x = x * k; hit.z = z * k; } }
  hit.pen = best; let n = 0, X = 0, Z = 0; for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < 4; i++) { const u = i & 1 ? 1 : -1, v = i & 2 ? 1 : -1, x = p.x + p.s * p.hl * u + p.c * p.hw * v, z = p.z + p.c * p.hl * u - p.s * p.hw * v, ex = x - q.x, ez = z - q.z; if (abs(ex * q.s + ez * q.c) <= q.hl + 0.03 && abs(ex * q.c - ez * q.s) <= q.hw + 0.03) { X += x; Z += z; n++; } }
  if (n) { hit.px = X / n; hit.pz = Z / n; } else { hit.px = (a.x + b.x) / 2; hit.pz = (a.z + b.z) / 2; } return true;
}
