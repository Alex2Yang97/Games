// 晨屿：隔着海峡的第二座岛。日升城、露湾镇、赤烬山、红岩滩、苇荡和晨风赛道。这里只有地形和路网，铺楼种树仍由 world.js 完成。
import { noise, fbm, ridged, clamp, lerp, smooth } from './rng.js';

export const IX = 4180, XS = 2200; // 岛心的 x；x 超过 XS 的都算晨屿这一侧
export const EMBER = { x: IX + 150, z: -980, r: 680, rim: 118, lava: 62 };
const box = (u, z, u0, u1, z0, z1, f) => smooth(u0, u0 + f, u) * (1 - smooth(u1 - f, u1, u)) * smooth(z0, z0 + f, z) * (1 - smooth(z1 - f, z1, z));
export const sunMask = (x, z) => box(x - IX, z, 610, 1420, 10, 940, 110);
export const townMask = (x, z) => box(x - IX, z, -1530, -740, -370, 390, 100);
export const redMask = (x, z) => { const u = x - IX, w = 90 * noise(x / 190 + 5, z / 190); return smooth(560, 760, u + w) * (1 - smooth(-190, -70, z + w * 0.6)); };
export const marshMask = (x, z) => { const u = x - IX, w = 80 * noise(x / 160, z / 160 + 40); return box(u + w, z + w, -1330, -480, 600, 1480, 140); };
export const farmMask = (x, z) => box(x - IX, z, 230, 960, 900, 1500, 60);
const CONE = (r) => 345 * Math.pow(1 - r / EMBER.r, 1.75);
const pineMask = (x, z) => box(x - IX, z, -1500, -420, -1420, -330, 200);
export function inland2(x, z) {
  const u = x - IX, r = Math.hypot(u, z), a = Math.atan2(z, u), c = Math.cos(a), s = Math.sin(a);
  const d = 1690 + 95 * noise(c * 2.3 + 60, s * 2.3 + 20) + 40 * noise(c * 6.5 + 80, s * 6.5 + 70) + 13 * noise(x / 55, z / 55) - r;
  const islet = (X, Z, R) => R - Math.hypot(x - X, z - Z) + 15 * noise(x / 34, z / 34); // 海峡里的几座小岛
  return Math.max(d, islet(2130, 240, 62), islet(2235, 420, 88), islet(2190, 640, 50), islet(IX + 420, 1880, 70));
}
export function height2(x, z, d) {
  const u = x - IX; let h = 0.2 + 3.6 * smooth(0, 70, d) + 0.8 * smooth(60, 200, d);
  h += (fbm(x / 400, z / 400, 3) * 0.5 + 0.5) * 9 * smooth(80, 420, d);
  const pn = pineMask(x, z); if (pn > 0) h += pn * (22 + 46 * ridged(x / 520 + 8, z / 520, 4)) * smooth(40, 320, d);
  const red = redMask(x, z); if (red > 0) { /* 红岩滩：沙地上立着一层层的平顶山 */ const n = fbm(x / 300 + 12, z / 300 + 5, 3) + 0.05 * noise(x / 24, z / 24), g = 11 + 3.5 * noise(x / 70, z / 70) + 1.2 * noise(x / 17, z / 17) + 40 * smooth(0.1, 0.17, n) + 34 * smooth(0.27, 0.33, n) + 22 * smooth(0.44, 0.49, n); h = lerp(h, g, red * smooth(30, 190, d)); }
  const q = Math.hypot(x - EMBER.x, z - EMBER.z); if (q < EMBER.r) { /* 赤烬山：火山锥、冲沟和火山口 */
    const cone = CONE, a = Math.atan2(z - EMBER.z, x - EMBER.x), gully = noise(Math.cos(a) * 9 + 50, Math.sin(a) * 9) * smooth(0, 160, q - EMBER.rim) * (1 - smooth(430, 660, q));
    h += q > EMBER.rim ? cone(q) + gully * 13 : lerp(cone(EMBER.rim) - 52, cone(EMBER.rim), smooth(EMBER.lava, EMBER.rim - 6, q)); }
  const m = marshMask(x, z); if (m > 0) h = lerp(h, 0.2 + 2.1 * noise(x / 62, z / 62) + 1.1 * noise(x / 23 + 9, z / 23), m * smooth(40, 160, d));
  const sun = sunMask(x, z); if (sun > 0) h = lerp(h, 5.6 + 5 * smooth(700, 100, z) + 1.2 * noise(x / 220, z / 220), sun * smooth(0, 90, d));
  const tw = townMask(x, z); if (tw > 0) h = lerp(h, 6.4 + 3 * smooth(-1450, -800, u) + 1.4 * noise(x / 200, z / 200), tw * smooth(0, 80, d));
  const tr = box(u, z, -760, 60, 120, 760, 90); if (tr > 0) h = lerp(h, 8.6 + 2.6 * noise(x / 240 + 3, z / 240), tr);
  return h;
}

const warpS = (x, z) => [x + 16 * Math.sin(z / 260 + 1.3), z + 13 * Math.sin(x / 240)], warpT = (x, z) => [x + 24 * noise(x / 210 + 3, z / 210), z + 24 * noise(x / 210, z / 210 + 17)];
export const TRACK = [[-60, 300], [-52, 430], [-66, 570], [-150, 668], [-300, 650], [-372, 540], [-480, 520], [-560, 610], [-668, 560], [-680, 400], [-590, 290], [-450, 330], [-370, 250], [-220, 190], [-110, 205]].map(([u, z]) => [u + IX, z]);
export function isleNetwork({ nodes, edges, node, edge, curve, warped, key }, east) { // east 是暮湾环岛公路上接大桥的路口
  const first = edges.length, X = (l) => l.map(([u, z]) => [u + IX, z]), S = new Map(), T = new Map(), n = (u, z, zone) => node(u + IX, z, zone), cur = (a, b, type, mid, name, zone = 'link') => curve(a, b, type, X(mid), { name, zone });
  // 日升城
  const sx = [730, 840, 950, 1065, 1180, 1290], sz = [120, 230, 340, 460, 580, 700, 820], tx = [-1420, -1310, -1200, -1090, -970, -850], tz = [-260, -150, -50, 60, 170, 280];
  const grid = (M, xs, zs, fn, type, zone, nm, skip) => {
    for (const z of zs) for (const u of xs) { const [a, b] = fn(u + IX, z); M.set(key(u, z), node(a, b, zone)); }
    const link = (u0, z0, u1, z1, h) => { if (skip.has([u0, z0, u1, z1].join())) return; const a = M.get(key(u0, z0)), b = M.get(key(u1, z1)); edge(a, b, type(h, h ? z0 : u0), warped(a, b, [u0 + IX, z0], [u1 + IX, z1], fn), { zone, name: nm + (h ? zs.indexOf(z0) : 10 + xs.indexOf(u0)) }); };
    for (const z of zs) for (let i = 1; i < xs.length; i++) link(xs[i - 1], z, xs[i], z, true); for (const u of xs) for (let i = 1; i < zs.length; i++) link(u, zs[i - 1], u, zs[i], false);
  };
  grid(S, sx, sz, warpS, (h, v) => ((h ? [120, 460, 820] : [730, 1065]).includes(v) ? 'avenue' : 'street'), 'city', 110, new Set(['840,580,950,580', '1180,230,1290,230']));
  grid(T, tx, tz, warpT, (h, v) => ((h ? v === -50 : v === -1090) ? 'avenue' : h && v !== 170 ? 'street' : v === -1310 || v === 170 ? 'alley' : 'street'), 'city', 140, new Set(['-1420,-260,-1310,-260', '-970,170,-850,170', '-970,-260,-970,-150']));
  // 环岛公路
  const ring = []; for (let k = 0; k <= 40; k++) { const a = k * Math.PI / 20, c = Math.cos(a), s = Math.sin(a); let R = 1880; while (R > 900 && inland2(IX + c * R, s * R) < 108 + 20 * Math.sin(k * 2.1)) R -= 4; ring.push([c * R, s * R]); }
  const J = {}; for (const [k, i] of Object.entries({ s: 10, sw: 15, w: 20, bridge: 22, nw: 26, n: 30, ne: 34, e: 38 })) J[k] = n(ring[i][0], ring[i][1], 'ring');
  const seg = (a, b, i, j) => cur(a, b, 'highway', ring.slice(i + 1, j), 160, 'ring'); seg(J.s, J.sw, 10, 15); seg(J.sw, J.w, 15, 20); seg(J.w, J.bridge, 20, 22); seg(J.bridge, J.nw, 22, 26); seg(J.nw, J.n, 26, 30); seg(J.n, J.ne, 30, 34); seg(J.ne, J.e, 34, 38);
  // 朝阳滩：城东的海滨大道
  const shore = (z) => { let u = 1880; while (u > 900 && inland2(u + IX, z) < 92) u -= 3; return u; }, B = sz.map((z) => n(shore(z), z, 'beach')); for (let i = 1; i < B.length; i++) { const zm = (sz[i - 1] + sz[i]) / 2; cur(B[i - 1], B[i], 'avenue', [[shore(zm), zm]], 189, 'beach'); }
  sz.forEach((z, i) => cur(S.get(key(1290, z)), B[i], z === 460 ? 'avenue' : 'street', [], 110 + i, 'beach'));
  cur(J.e, B[0], 'highway', [ring[39]], 160, 'ring'); cur(B[6], J.s, 'highway', ring.slice(5, 10), 160, 'ring');
  // 横贯全岛的大路和支路
  const c1 = n(-250, -80, 'plain'), c2 = n(270, 20, 'plain'), g = n(205, 430, 'plain'), f = n(-900, -700, 'pine'), d1 = n(1090, -620, 'red'), rim = n(211, -854, 'peak'), farm = n(215, 770, 'plain');
  cur(T.get(key(-850, 60)), c1, 'country', [[-700, 30], [-460, -50]], 161); cur(c1, c2, 'country', [[0, -50]], 161); cur(c2, S.get(key(730, 120)), 'country', [[500, 70]], 161);
  cur(T.get(key(-1420, -50)), J.w, 'avenue', [], 142); cur(c2, g, 'country', [[262, 230]], 162); cur(g, farm, 'country', [[180, 600]], 162); cur(farm, J.s, 'country', [[190, 1000], [70, 1260]], 162); cur(farm, S.get(key(730, 700)), 'country', [[460, 800], [630, 730]], 163);
  cur(T.get(key(-1090, 280)), J.sw, 'country', [[-1050, 480], [-960, 740], [-1010, 960]], 164); cur(T.get(key(-1090, -260)), f, 'country', [[-1100, -430], [-960, -540]], 165); cur(f, J.nw, 'country', [[-830, -860], [-900, -1060]], 165); cur(f, c1, 'country', [[-700, -600], [-560, -420], [-400, -230]], 165);
  cur(S.get(key(950, 120)), d1, 'country', [[960, -90], [1110, -260], [1010, -440]], 166); cur(d1, J.ne, 'country', [[1180, -800], [1060, -960], [1030, -1130]], 166); cur(d1, J.e, 'dirt', [[1220, -590], [1330, -610], [1400, -500]], 167);
  { const p = [], a0 = 2.1, turns = 1.1; for (let i = 0; i <= 26; i++) { /* 坡度处处一样，所以越往上绕得越紧 */ const t = i / 26, a = a0 - t * turns * Math.PI * 2, r = EMBER.r * (1 - Math.pow((9 + (CONE(150) - 9) * t) / 345, 1 / 1.75)); p.push([150 + Math.cos(a) * r, -980 + Math.sin(a) * r]); } cur(c1, rim, 'country', [[-245, -240], ...p], 168, 'peak'); }
  // 晨风赛道：一条闭合的曲线，切成两段
  { const P = TRACK, L = P.length, o = []; for (let i = 0; i < L; i++) { const a = P[(i + L - 1) % L], b = P[i], c = P[(i + 1) % L], d = P[(i + 2) % L], m = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 7); for (let k = 0; k < m; k++) { const t = k / m, t2 = t * t, t3 = t2 * t; o.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); } }
    const at = (q) => o.findIndex((r) => r[0] === P[q][0] && r[1] === P[q][1]), i = at(1), j = at(9), ta = node(...P[1], 'track'), tb = node(...P[9], 'track'); edge(ta, tb, 'track', o.slice(i, j + 1), { zone: 'track', name: 170 }); edge(tb, ta, 'track', [...o.slice(j), ...o.slice(0, i + 1)], { zone: 'track', name: 170 }); curve(ta, g, 'country', [[IX + 70, 436]], { zone: 'track', name: 171 }); }
  // 晨昏大桥
  { const a = nodes[east], b = nodes[J.bridge], m = Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 7), p = []; for (let i = 0; i <= m; i++) p.push([lerp(a.x, b.x, i / m), lerp(a.z, b.z, i / m)]); edge(east, J.bridge, 'highway', p, { bridge: 30, name: 184, zone: 'bridge' }); }
  for (let i = first; i < edges.length; i++) edges[i].isle = true;
  return { S, T, J, B, c1, c2, g, f, d1, rim, farm };
}
export const zone2 = (e, x, z) => { // 晨屿的地块类型
  const u = x - IX; if (e.zone === 'beach') return 'beach'; if (e.zone === 'city') { if (u < 0) return Math.hypot(u + 1130, z - 20) < 215 ? 'old' : 'low'; const c = Math.hypot(u - 1040, z - 420); return c < 215 ? 'core' : c < 350 ? 'mid' : 'mid2'; }
  return null;
};
export const wild = (x, z) => ({ red: redMask(x, z), marsh: marshMask(x, z), farm: farmMask(x, z), pine: pineMask(x, z) });
