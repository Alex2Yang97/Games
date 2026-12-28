// 整车结构变形：每辆撞坏的车有一个 4×3×8 的节点笼子。撞击把一块平面（墙、地面）或一个钝头（别的车）推进笼子，
// 节点之间的连杆把力传开；拉伸或压缩超过屈服点的连杆永久变形。车头车尾软，座舱硬。
// 结果写进一张三维纹理，顶点着色器查表，所以车身、玻璃、灯具一起变形，每辆车只多几次取样。
import * as THREE from 'three';
const NX = 4, NY = 3, NZ = 8, N = NX * NY * NZ, SLOTS = 48, W = NX * SLOTS, at = (x, y, z) => x + NX * (y + NY * z), { abs, min, max, hypot } = Math, half = THREE.DataUtils.toHalfFloat, ONE = half(1);
const data = new Uint16Array(W * NY * NZ * 4), tex = new THREE.Data3DTexture(data, W, NY, NZ); tex.type = THREE.HalfFloatType; tex.format = THREE.RGBAFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
export const uCr = { value: tex };
// 连杆：相邻、面对角，再加跨一格的抗弯杆
const LINK = []; for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) for (const [a, b, c, k] of [[1, 0, 0, 1], [0, 1, 0, 1], [0, 0, 1, 1], [1, 1, 0, 0.6], [-1, 1, 0, 0.6], [0, 1, 1, 0.6], [0, -1, 1, 0.6], [1, 0, 1, 0.6], [-1, 0, 1, 0.6], [0, 0, 2, 0.35], [2, 0, 0, 0.35]]) { const X = x + a, Y = y + b, Z = z + c; if (X >= 0 && X < NX && Y >= 0 && Y < NY && Z < NZ) LINK.push(at(x, y, z), at(X, Y, Z), k); }
const M = LINK.length / 3, w = new Float32Array(N), cap = new Float32Array(N);
for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = at(x, y, z), side = x === 0 || x === NX - 1, cab = z >= 2 && z <= 5; w[i] = cab ? (y === 2 ? 0.3 : side ? 0.45 : 0) : z === 1 || z === 6 ? 0.75 : 1; cap[i] = cab ? (y === 2 ? 0.3 : 0.26) : { 0: 0.62, 1: 0.32, 6: 0.42, 7: 0.78 }[z]; }
const slots = new Map(), free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i); let dirty = false;
/** 尺寸：[半宽, 底, 顶, 车尾 z, 车头 z]。着色器里用同一组数 */
export const box = (g) => [g.hw, g.y0 ?? 0.16, g.y1 ?? 1.3, g.cz - g.hl, g.cz + g.hl];
function make(o, B) {
  let slot = free.pop(); if (slot === undefined) { const [k, s] = slots.entries().next().value; slots.delete(k); slot = s.slot; } // 用完了就收回最早的
  const p0 = new Float32Array(N * 3), len0 = new Float32Array(M); for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const i = at(x, y, z) * 3; p0[i] = (x / (NX - 1) * 2 - 1) * B[0]; p0[i + 1] = B[1] + (y / (NY - 1)) * (B[2] - B[1]); p0[i + 2] = B[3] + (z / (NZ - 1)) * (B[4] - B[3]); }
  for (let j = 0; j < M; j++) { const a = LINK[j * 3] * 3, b = LINK[j * 3 + 1] * 3; len0[j] = hypot(p0[a] - p0[b], p0[a + 1] - p0[b + 1], p0[a + 2] - p0[b + 2]); }
  const s = { slot, B, p0, p: p0.slice(), len0, len: len0.slice(), out: new Float32Array(N * 4), seen: 0, job: [] }; slots.set(o, s); return s;
}
const drop = (o, s) => { slots.delete(o); free.push(s.slot); };
// 一次撞击拆成几帧压进去：b = [x, y, z, nx, ny, nz, 速度, 宽]
function start(s, b, k) {
  let depth = min(0.78, max(0, b[6] - 4) * 0.0175 * k); if (depth < 0.012) return; const R = b[7] ? 9 : 0.95, l = hypot(b[3], b[4], b[5]) || 1, n = [b[3] / l, b[4] / l, b[5] / l]; let s0 = 1e9; const wt = new Float32Array(N);
  for (let i = 0; i < N; i++) { const x = s.p[i * 3], y = s.p[i * 3 + 1], z = s.p[i * 3 + 2], dx = x - b[0], dy = (y - b[1]) * 1.1, dz = z - b[2], along = dx * n[0] + dy * n[1] + dz * n[2], lat = max(0, dx * dx + dy * dy + dz * dz - along * along), r = 1 - lat / (R * R); wt[i] = r <= 0 ? 0 : min(1, r * 1.7) * (0.72 + 0.4 * abs(Math.sin(i * 12.9 + s.seen * 4.1))); if (wt[i] > 0.3) s0 = min(s0, x * n[0] + y * n[1] + z * n[2]); }
  let area = 0; for (let i = 0; i < N; i++) if (wt[i] > 0.3 && s.p[i * 3] * n[0] + s.p[i * 3 + 1] * n[1] + s.p[i * 3 + 2] * n[2] < s0 + 0.22) area++; depth = min(0.85, depth * (1 + 0.9 * max(0, 1 - area / 9))); // 受力面越小，压得越深
  if (s0 < 1e8) s.job.push({ n, wt, s0, depth, t: 0 });
}
function relax(s, dt) {
  const p = s.p, J = s.job[0], steps = 2; if (J) J.t = min(1, J.t + dt / 0.09);
  for (let q = 0; q < steps; q++) {
    if (J) { const d = J.depth * (1 - (1 - J.t) ** 2), [a, b, c] = J.n; for (let i = 0; i < N; i++) { const k = J.wt[i]; if (!k || !w[i]) continue; const over = J.s0 + d * k - (p[i * 3] * a + p[i * 3 + 1] * b + p[i * 3 + 2] * c); if (over > 0) { const m = over * min(1, 0.45 + w[i] * 0.55); p[i * 3] += a * m; p[i * 3 + 1] += b * m; p[i * 3 + 2] += c * m; } } }
    for (let j = 0; j < M; j++) {
      const a = LINK[j * 3], b = LINK[j * 3 + 1], wa = w[a], wb = w[b], sum = wa + wb; if (!sum) continue; const A = a * 3, B = b * 3, x = p[B] - p[A], y = p[B + 1] - p[A + 1], z = p[B + 2] - p[A + 2], l = hypot(x, y, z) || 1e-5, L0 = s.len0[j];
      let e = l - s.len[j]; const yield_ = 0.03 * L0; if (abs(e) > yield_) { s.len[j] = min(L0 * 1.12, max(L0 * 0.3, s.len[j] + (e - Math.sign(e) * yield_) * 0.55)); e = l - s.len[j]; } // 屈服
      const f = (e / l) * LINK[j * 3 + 2] * 0.5 / sum; p[A] += x * f * wa; p[A + 1] += y * f * wa; p[A + 2] += z * f * wa; p[B] -= x * f * wb; p[B + 1] -= y * f * wb; p[B + 2] -= z * f * wb;
    }
    for (let i = 0; i < N; i++) { const x = p[i * 3] - s.p0[i * 3], y = p[i * 3 + 1] - s.p0[i * 3 + 1], z = p[i * 3 + 2] - s.p0[i * 3 + 2], l = hypot(x, y, z); if (l > cap[i]) { const k = cap[i] / l; p[i * 3] = s.p0[i * 3] + x * k; p[i * 3 + 1] = s.p0[i * 3 + 1] + y * k; p[i * 3 + 2] = s.p0[i * 3 + 2] + z * k; } }
  }
  if (J && J.t >= 1) { s.job.shift(); s.tail = 0.12; } else if (!J) s.tail -= dt;
}
function write(s) {
  const st = new Float32Array(N), n = new Float32Array(N); for (let j = 0; j < M; j++) if (LINK[j * 3 + 2] === 1) { const e = abs(s.len[j] - s.len0[j]) / s.len0[j]; for (const i of [LINK[j * 3], LINK[j * 3 + 1]]) { st[i] += e; n[i]++; } }
  for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const i = at(x, y, z), o = i * 4, u = s.p[i * 3] - s.p0[i * 3], t = s.p[i * 3 + 2] - s.p0[i * 3 + 2]; let v = s.p[i * 3 + 1] - s.p0[i * 3 + 1];
    if (y === 1 && (z >= 6 || z <= 1)) v += (z >= 6 ? max(0, -t) : max(0, t)) * (z === 6 || z === 1 ? 0.55 : 0.12) * (x === 0 || x === NX - 1 ? 0.5 : 1); // 引擎盖、后盖被压短就拱起来
    s.out[o] = u; s.out[o + 1] = v; s.out[o + 2] = t; s.out[o + 3] = min(1, (st[i] / n[i]) * 3.2 + hypot(u, v, t) * 0.9);
    const d = (s.slot * NX + x + W * (y + NY * z)) * 4; for (let k = 0; k < 4; k++) data[d + k] = half(s.out[o + k]);
  } dirty = true;
}
/** 每帧对每辆车调用一次；返回槽位号，没有变形时返回 -1 */
export function crush(o, dims, dt, soft = 1) {
  let s = slots.get(o); if (!o.blowN) { if (s) drop(o, s); return -1; } if (!s || s.log !== o.blows) { if (s) drop(o, s); s = make(o, dims); s.log = o.blows; write(s); }
  while (s.seen < o.blowN) { const back = o.blowN - s.seen, b = o.blows[o.blows.length - back]; s.seen++; if (b) start(s, b, soft); }
  if (dt > 0 && (s.job.length || s.tail > 0)) { relax(s, Math.min(dt, 0.034)); write(s); } return s.slot;
}
/** 车身某一点现在移动了多少（给车轮、排气口用） */
export function shiftAt(o, x, y, z, out) {
  const s = slots.get(o); out[0] = out[1] = out[2] = 0; if (!s) return out; const B = s.B, c = (v) => max(0, min(1, v)), X = c((x + B[0]) / (2 * B[0])) * (NX - 1), Y = c((y - B[1]) / (B[2] - B[1])) * (NY - 1), Z = c((z - B[3]) / (B[4] - B[3])) * (NZ - 1), i = min(NX - 2, X | 0), j = min(NY - 2, Y | 0), k = min(NZ - 2, Z | 0);
  for (let q = 0; q < 8; q++) { const a = q & 1, b = (q >> 1) & 1, d = q >> 2, m = (a ? X - i : 1 - X + i) * (b ? Y - j : 1 - Y + j) * (d ? Z - k : 1 - Z + k), e = at(i + a, j + b, k + d) * 4; for (let r = 0; r < 3; r++) out[r] += s.out[e + r] * m; } return out;
}
export const flush = () => { if (dirty) { tex.needsUpdate = true; dirty = false; } };
export const clear = () => { for (const [o, s] of [...slots]) drop(o, s); };
const f = (v) => v.toFixed(3);
/** 着色器：crU(位置, 槽位) 返回位移和受损程度；crN 按变形后的曲面改法线 */
export const crushCode = (B) => `uniform highp sampler3D uCr;
vec4 crU(vec3 p,float s){vec3 g=p+vec3(.05*sin(p.z*7.+p.y*3.),.04*sin(p.z*5.+p.x*6.),.07*sin(p.x*6.+p.y*5.)),q=clamp((g-vec3(${f(-B[0])},${f(B[1])},${f(B[3])}))/vec3(${f(2 * B[0])},${f(B[2] - B[1])},${f(B[4] - B[3])}),0.,1.);
vec4 u=texture(uCr,vec3((s*${NX}.+.5+q.x*${NX - 1}.)/${W}.,(.5+q.y*${NY - 1}.)/${NY}.,(.5+q.z*${NZ - 1}.)/${NZ}.));float k=u.w*u.w;u.xyz+=k*vec3(.012*sin(p.z*23.+p.y*9.),.020*sin(p.z*29.+2.*sin(p.x*4.)),.012*sin(p.x*17.+p.y*21.));return u;}
vec3 crN(vec3 n,vec3 p,float s){vec3 a=crU(p,s).xyz;const float h=.045;vec3 g=vec3(dot(crU(p+vec3(h,0.,0.),s).xyz-a,n),dot(crU(p+vec3(0.,h,0.),s).xyz-a,n),dot(crU(p+vec3(0.,0.,h),s).xyz-a,n))/h;return normalize(n-g);}
`;
