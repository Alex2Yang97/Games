// 暮湾的地图：岛屿地形、路网、地块、树和街道设施。只产出数据，不碰画面。
import { rng, noise, fbm, ridged, clamp, lerp, smooth, hash2 } from './rng.js';
import { XS, IX, EMBER, inland2, height2, isleNetwork, zone2, wild, sunMask, townMask } from './isle.js';

// 地图宽 8192 米、高 4096 米：西半边是暮湾，东半边是晨屿。左上角在 (-HALF, -HALF)
export const SIZE = 4096, WIDE = 8192, HALF = 2048, CELL = 2, N = SIZE / CELL + 1, NX = WIDE / CELL + 1, EAST = WIDE - HALF;
export const CURB = 0.16;

// half 是车行道半宽，sw 是人行道（或路肩）宽
export const ROAD = {
  avenue: { half: 9.4, sw: 4.8, lanes: 2, laneW: 3.4, park: true, curb: true, speed: 15, code: 0 },
  street: { half: 6.2, sw: 3.6, lanes: 1, laneW: 3.5, park: true, curb: true, speed: 11, code: 1 },
  alley: { half: 4, sw: 2.6, lanes: 1, laneW: 3.4, park: false, curb: true, speed: 8, code: 2 },
  highway: { half: 9, sw: 1.4, lanes: 2, laneW: 3.7, park: false, curb: false, speed: 25, code: 3 },
  country: { half: 4.4, sw: 1.2, lanes: 1, laneW: 3.6, park: false, curb: false, speed: 16, code: 4 },
  dirt: { half: 3, sw: 0.8, lanes: 1, laneW: 2.8, park: false, curb: false, speed: 9, code: 5 },
  track: { half: 6.5, sw: 1.6, lanes: 1, laneW: 5, park: false, curb: false, speed: 24, code: 6 },
};
export const OCC = { FREE: 0, ROAD: 1, WALK: 2, BUILD: 3, HOLD: 4, PARK: 5, PAVE: 6, SAND: 7, FARM: 8, MARSH: 9, RED: 10, ASH: 11 };
export const TREE = { OAK: 0, PINE: 1, PALM: 2, CHERRY: 3 };

// ---- 海岸线与原始地形 ----
const BAY = { x0: 640, z0: 560, x1: 700, z1: 2300, r0: 265, r1: 430 };
function bayDist(x, z) {
  const dx = BAY.x1 - BAY.x0, dz = BAY.z1 - BAY.z0, t = clamp(((x - BAY.x0) * dx + (z - BAY.z0) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - BAY.x0 - dx * t, z - BAY.z0 - dz * t) - lerp(BAY.r0, BAY.r1, t);
}
export function inland(x, z) { // 离海岸多远：正数在陆地，负数在海里
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  const R = 1740 + 95 * noise(Math.cos(a) * 2.1 + 4, Math.sin(a) * 2.1 + 9) + 45 * noise(Math.cos(a) * 6 + 40, Math.sin(a) * 6) + (z < -600 ? 22 * noise(x / 60, z / 60) : 0);
  let d = Math.min(R - r, bayDist(x, z) + 9 * noise(x / 70, z / 70));
  const isle = 95 - Math.hypot(x + 1450, z - 1330) + 14 * noise(x / 30, z / 30); // 灯塔小岛
  return Math.max(d, isle, inland2(x, z));
}
const cityMask = (x, z) => smooth(-1120, -980, x) * (1 - smooth(395, 470, x)) * smooth(-190, -60, z) * (1 - smooth(1360, 1480, z));
const portMask = (x, z) => smooth(920, 980, x) * (1 - smooth(1540, 1660, x)) * smooth(300, 400, z) * (1 - smooth(1080, 1180, z));
export const urban = (x, z) => Math.max(cityMask(x, z), portMask(x, z)) > 0.5 || (z > 1240 && z < 1700 && x > -1000 && x < 330) || (x > XS && Math.max(sunMask(x, z), townMask(x, z)) > 0.5);
function baseHeight(x, z) {
  const d = inland(x, z);
  if (d < 0) return Math.max(-38, d * 0.075 - 0.6 + noise(x / 90, z / 90) * Math.min(1.5, -d * 0.02));
  if (x > XS - 200) return height2(x, z, d);
  let h = 0.2 + 3.6 * smooth(0, 70, d) + 0.8 * smooth(60, 200, d);
  h += (fbm(x / 420, z / 420, 3) * 0.5 + 0.5) * 7 * smooth(80, 420, d);
  const mx = (x + 60) / 1180, mz = (z + 1130) / 700, m = clamp(1 - Math.hypot(mx, mz), 0, 1); // 北岭
  if (m > 0) h += smooth(0, 0.75, m) * (150 + 230 * ridged((x * 0.8 - z * 0.6) / 640 + 3 + 0.5 * noise(x / 300, z / 300), (x * 0.6 + z * 0.8) / 640 + 0.5 * noise(x / 300 + 50, z / 300), 5)) * smooth(-10, 260, d);
  const e = clamp(1 - Math.hypot((x - 1180) / 620, (z + 330) / 460), 0, 1); // 枫丘
  h += smooth(0, 0.8, e) * 58 * (0.8 + 0.3 * noise(x / 210, z / 210)) * smooth(0, 200, d);
  const w = clamp(1 - Math.hypot((x + 1440) / 230, (z - 420) / 330), 0, 1); // 西岬
  h += smooth(0, 0.7, w) * 46 * (0.9 + 0.3 * noise(x / 70, z / 70)) * smooth(-4, 60, d);
  const c = cityMask(x, z);
  if (c > 0) h = lerp(h, 5.2 + 11 * smooth(700, -150, z) + 1.6 * noise(x / 260, z / 260), c * smooth(0, 90, d));
  const p = portMask(x, z); if (p > 0) h = lerp(h, 4.2, p * smooth(-5, 25, d));
  const air = smooth(-1500, -1420, x) * (1 - smooth(-1160, -1080, x)) * smooth(-1000, -900, z) * (1 - smooth(-130, -40, z));
  if (air > 0) h = lerp(h, 9, air * smooth(0, 60, d));
  return h;
}

// ---- 路网 ----
const warp = (x, z) => [x + 26 * Math.sin(z / 330 + 0.6) + 11 * Math.sin(z / 131 + x / 390), z + 21 * Math.sin(x / 290 + 1.1) + 9 * Math.cos(x / 117 + z / 420)];
const warpHill = (x, z) => [x + 48 * noise(x / 230 + 7, z / 230), z + 48 * noise(x / 230, z / 230 + 31)];

function resample(P, step) { // 折线按等距重取点
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const len = L[L.length - 1], n = Math.max(2, Math.round(len / step)), out = [];
  for (let k = 0, j = 0; k <= n; k++) { const s = len * k / n; while (j < L.length - 2 && L[j + 1] < s) j++; const t = (s - L[j]) / (L[j + 1] - L[j] || 1); out.push([lerp(P[j][0], P[j + 1][0], t), lerp(P[j][1], P[j + 1][1], t)]); }
  return out;
}
function spline(P, step = 7) { // 过控制点的平滑曲线
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i - 1] || [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], b = P[i], c = P[i + 1], d = P[i + 2] || [2 * c[0] - b[0], 2 * c[1] - b[1]];
    const n = Math.max(3, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 5));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; o.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3))); }
  }
  o.push(P[P.length - 1]);
  return resample(o, step);
}

function buildNetwork() {
  const nodes = [], edges = [];
  const node = (x, z, zone = '') => { nodes.push({ id: nodes.length, x, z, y: 0, zone, edges: [] }); return nodes.length - 1; };
  const edge = (a, b, type, pts, extra = {}) => {
    pts = pts || resample([[nodes[a].x, nodes[a].z], [nodes[b].x, nodes[b].z]], 7);
    const e = { id: edges.length, a, b, type, xz: pts, zone: '', name: 0, ...extra };
    edges.push(e); return e;
  };
  const curve = (a, b, type, mid, extra) => edge(a, b, type, spline([[nodes[a].x, nodes[a].z], ...mid, [nodes[b].x, nodes[b].z]]), extra);
  const warped = (a, b, A, B, fn) => { const n = Math.max(2, Math.round(Math.hypot(B[0] - A[0], B[1] - A[1]) / 7)), p = []; for (let i = 0; i <= n; i++) p.push(fn(lerp(A[0], B[0], i / n), lerp(A[1], B[1], i / n))); return p; };

  // 主城：老城在西边更密，市中心在东边
  const xs = [-960, -880, -800, -720, -640, -560, -440, -320, -200, -80, 40, 160, 280], zs = [-60, 60, 180, 300, 420, 540, 660, 780, 900, 1020, 1140, 1260];
  const sub = [120, 240, 360, 480, 600]; // 老城多出来的横巷
  const oldX = (x) => x <= -560, G = new Map(), key = (x, z) => x + ',' + z;
  const rows = [...zs, ...sub].sort((a, b) => a - b);
  const parkNode = (x, z) => x === -80 && z === 300; // 中央公园
  for (const z of rows) for (const x of xs) {
    if (sub.includes(z) && !oldX(x)) continue;
    if (parkNode(x, z)) continue;
    if (z > 720 && x < -560 && (x === -880 || x === -720)) continue; // 南边的街区大一些
    const [wx, wz] = warp(x, z); G.set(key(x, z), node(wx, wz, 'city'));
  }
  const cityEdge = (x0, z0, x1, z1) => {
    const a = G.get(key(x0, z0)), b = G.get(key(x1, z1)); if (a === undefined || b === undefined) return;
    const horiz = z0 === z1, old = Math.max(x0, x1) <= -560 && z0 < 720 && z0 >= 60 && z1 <= 660;
    let type = 'street';
    if (horiz ? [180, 540, 900, 1260].includes(z0) : [-440, -80, 280, -960].includes(x0)) type = 'avenue';
    else if (old && (horiz ? sub.includes(z0) : x0 !== -720)) type = 'alley';
    edge(a, b, type, warped(a, b, [x0, z0], [x1, z1], warp), { zone: 'city', name: horiz ? 1 + rows.indexOf(z0) : 40 + xs.indexOf(x0) });
  };
  for (const z of rows) { const l = xs.filter((x) => G.has(key(x, z))); for (let i = 1; i < l.length; i++) if (!(z === 300 && l[i - 1] === -200 && l[i] === 40)) cityEdge(l[i - 1], z, l[i], z); }
  for (const x of xs) { const l = rows.filter((z) => G.has(key(x, z))); for (let i = 1; i < l.length; i++) if (!(x === -80 && l[i - 1] === 180 && l[i] === 420)) cityEdge(x, l[i - 1], x, l[i]); }

  // 盐港
  const px = [1000, 1170, 1340, 1500], pz = [400, 570, 740, 910, 1060], P = new Map();
  for (const z of pz) for (const x of px) P.set(key(x, z), node(x + 8 * noise(z / 200, x / 200), z, 'port'));
  for (const z of pz) for (let i = 1; i < px.length; i++) edge(P.get(key(px[i - 1], z)), P.get(key(px[i], z)), z === 910 ? 'avenue' : 'street', null, { zone: 'port', name: 60 });
  for (const x of px) for (let i = 1; i < pz.length; i++) edge(P.get(key(x, pz[i - 1])), P.get(key(x, pz[i])), x === 1000 ? 'avenue' : 'street', null, { zone: 'port', name: 61 });

  // 枫丘住宅区：弯弯曲曲，还少几段
  const hx = [620, 770, 920, 1070, 1220, 1370], hz = [-660, -530, -400, -270, -140], H = new Map(), r = rng(77);
  for (const z of hz) for (const x of hx) { const w = warpHill(x, z); H.set(key(x, z), node(w[0], w[1], 'hill')); }
  const drop = new Set(['770,-530,920,-530', '1070,-400,1220,-400', '920,-270,920,-140', '1220,-660,1220,-530', '620,-400,770,-400', '1070,-660,1070,-530', '1220,-270,1370,-270', '770,-270,770,-140']);
  const hillEdge = (x0, z0, x1, z1) => { if (drop.has([x0, z0, x1, z1].join())) return; const a = H.get(key(x0, z0)), b = H.get(key(x1, z1)); edge(a, b, z0 === -140 && z1 === -140 ? 'avenue' : 'street', warped(a, b, [x0, z0], [x1, z1], warpHill), { zone: 'hill', name: 70 + r.int(12) }); };
  for (const z of hz) for (let i = 1; i < hx.length; i++) hillEdge(hx[i - 1], z, hx[i], z);
  for (const x of hx) for (let i = 1; i < hz.length; i++) hillEdge(x, hz[i - 1], x, hz[i]);

  const at = (g, x, z) => g.get(key(x, z)), XZ = (i) => [nodes[i].x, nodes[i].z];
  // 主城 ↔ 枫丘 ↔ 盐港
  curve(at(G, 280, -60), at(H, 620, -140), 'avenue', [[430, -92]], { name: 80, zone: 'link' });
  curve(at(G, 280, 180), at(H, 770, -140), 'country', [[400, 170], [560, 130], [720, 20]], { name: 81, zone: 'link' });
  curve(at(H, 1070, -140), at(P, 1000, 400), 'highway', [[1050, 20], [985, 160], [995, 300]], { name: 82, zone: 'link' });
  curve(at(H, 1370, -140), at(P, 1340, 400), 'country', [[1420, 20], [1370, 180], [1345, 300]], { name: 83, zone: 'link' });
  // 跨湾大桥
  { const a = at(G, 280, 900), b = at(P, 1000, 910), A = XZ(a), B = XZ(b); edge(a, b, 'highway', resample([A, B], 7), { bridge: 26, name: 84, zone: 'bridge' }); }

  // 环岛公路：沿海岸走
  const ring = [];
  for (let k = 0; k <= 34; k++) {
    const a = lerp(0.42, -Math.PI * 1.36, k / 34); let R = 1900; const c = Math.cos(a), s = Math.sin(a);
    while (R > 900 && inland(c * R, s * R) < 105 + 25 * Math.sin(k * 1.7)) R -= 4;
    ring.push([c * R, s * R]);
  }
  const jn = (i) => node(ring[i][0], ring[i][1], 'ring');
  const J = { east: jn(5), ne: jn(9), north: jn(15), nw: jn(20), west: jn(26) };
  const seg = (a, b, i, j, name) => curve(a, b, 'highway', ring.slice(i + 1, j), { zone: 'ring', name });
  curve(at(P, 1500, 910), J.east, 'highway', [[1600, 800], ...ring.slice(1, 5)], { zone: 'ring', name: 85 });
  seg(J.east, J.ne, 5, 9, 85); seg(J.ne, J.north, 9, 15, 86); seg(J.north, J.nw, 15, 20, 86); seg(J.nw, J.west, 20, 26, 87);
  // 南岸的海滨大道接到主城西南角
  const beachW = node(-1010, 1366, 'beach'), beachE = node(195, 1628, 'beach'), beachM = node(-430, 1590, 'beach');
  curve(J.west, beachW, 'highway', ring.slice(27, 34).filter((p) => p[0] < -1080 && p[1] < 1240), { zone: 'ring', name: 88 });
  const b1 = node(-690, 1515, 'beach'), b2 = node(-205, 1628, 'beach'), b3 = node(25, 1648, 'beach'), bz = { zone: 'beach', name: 89 };
  curve(beachW, b1, 'avenue', [[-850, 1448]], bz); curve(b1, beachM, 'avenue', [[-560, 1560]], bz); curve(beachM, b2, 'avenue', [[-320, 1612]], bz); curve(b2, b3, 'avenue', [], bz); curve(b3, beachE, 'avenue', [], bz);
  curve(at(G, -960, 1260), beachW, 'street', [], { zone: 'link', name: 40 }); curve(at(G, -640, 1260), b1, 'street', [[-645, 1390]], { zone: 'beach', name: 44 }); curve(at(G, -440, 1260), beachM, 'avenue', [[-442, 1420]], { zone: 'beach', name: 46 });
  curve(at(G, -200, 1260), b2, 'street', [[-212, 1440]], { zone: 'beach', name: 48 }); curve(at(G, 40, 1260), b3, 'street', [[34, 1450]], { zone: 'beach', name: 51 }); curve(at(G, 280, 1260), beachE, 'street', [[272, 1400], [235, 1540]], { zone: 'beach', name: 52 });
  // 西岬、机场
  const airN = node(-1190, -560, 'air'), cape = node(-1290, 470, 'cape');
  curve(at(G, -960, 180), J.west, 'country', [[-1090, 195]], { zone: 'link', name: 90 });
  curve(at(G, -960, 540), cape, 'country', [[-1100, 590], [-1200, 560]], { zone: 'cape', name: 91 });
  curve(cape, J.west, 'country', [[-1325, 380]], { zone: 'cape', name: 91 });
  curve(at(G, -960, -60), airN, 'country', [[-1040, -190], [-1130, -330], [-1185, -440]], { zone: 'link', name: 92 });
  curve(airN, J.nw, 'country', [[-1180, -700], [-1150, -860]], { zone: 'link', name: 92 });
  // 北岭盘山路：上天文台，再下到北海岸
  const obs = node(-150, -985, 'peak'), camp = node(-560, -690, 'peak');
  curve(at(G, -80, -60), obs, 'country', [[-70, -190], [60, -290], [180, -330], [120, -410], [-60, -420], [-210, -455], [-200, -545], [-40, -575], [130, -600], [170, -690], [30, -735], [-150, -745], [-235, -830], [-190, -915]], { zone: 'peak', name: 93 });
  curve(obs, J.north, 'country', [[-60, -1060], [60, -1075], [120, -1150], [20, -1230], [-120, -1260], [-190, -1340], [-100, -1420]], { zone: 'peak', name: 93 });
  curve(at(G, -640, -60), camp, 'country', [[-660, -200], [-560, -310], [-620, -430], [-500, -540]], { zone: 'peak', name: 94 });
  curve(camp, obs, 'dirt', [[-470, -790], [-390, -830], [-330, -930]], { zone: 'peak', name: 95 });
  curve(at(H, 620, -530), camp, 'dirt', [[470, -560], [350, -500], [300, -420], [230, -480], [280, -600], [250, -780], [60, -850], [-60, -830], [-300, -700], [-420, -640]].slice(0, 5).concat([[150, -505], [-10, -500], [-130, -520], [-290, -560], [-400, -640]]), { zone: 'peak', name: 95, skip: true });
  curve(at(H, 1370, -660), J.ne, 'country', [[1292, -790], [1195, -930], [1125, -1070]], { zone: 'link', name: 96 });
  curve(at(H, 920, -660), J.ne, 'country', [[960, -790], [1060, -880]], { zone: 'link', name: 97 });
  const isle = isleNetwork({ nodes, edges, node, edge, curve, warped, key }, J.east);
  return { nodes, edges: edges.filter((e) => !e.skip).map((e, i) => (e.id = i, e)), at: { G, P, H, key, J, obs, camp, cape, airN, beachW, beachM, beachE, isle } };
}

function finishEdges(net, h0) { // 算出路口形状和道路高度
  const { nodes, edges } = net;
  for (const e of edges) {
    const n = e.xz.length, s = new Float32Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(e.xz[i][0] - e.xz[i - 1][0], e.xz[i][1] - e.xz[i - 1][1]);
    e.n = n; e.s = s; e.len = s[n - 1]; e.x = Float32Array.from(e.xz, (p) => p[0]); e.z = Float32Array.from(e.xz, (p) => p[1]); e.y = new Float32Array(n); delete e.xz;
    Object.assign(e, { half: ROAD[e.type].half, sw: ROAD[e.type].sw, trimA: 0, trimB: 0 });
    nodes[e.a].edges.push({ e: e.id, out: true }); nodes[e.b].edges.push({ e: e.id, out: false });
  }
  const blur = (x, z, r) => { let t = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) t += h0(x + i * r, z + j * r); return t / 9; };
  for (const v of nodes) v.y = Math.max(3.4, blur(v.x, v.z, 16));
  nodes[net.at.obs].y = 198; nodes[net.at.camp].y = Math.min(nodes[net.at.camp].y, 118); nodes[net.at.isle.rim].y = 232;
  for (const v of nodes) { // 路口：相邻两条路的边线求交，决定每条路让出多少
    const L = v.edges.map((r) => { const e = edges[r.e], i = r.out ? Math.min(2, e.n - 1) : Math.max(0, e.n - 3), dx = e.x[i] - v.x, dz = e.z[i] - v.z, d = Math.hypot(dx, dz); r.dx = dx / d; r.dz = dz / d; r.ang = Math.atan2(r.dz, r.dx); r.trim = 0; return r; }).sort((a, b) => a.ang - b.ang); v.edges = L;
    const need = (a, b, ha, hb) => { // a 逆着角度增大的一侧与 b 的另一侧
      const c = a.dx * b.dz - a.dz * b.dx; if (Math.abs(c) < 0.18) return 0; // 接近直线
      const px = -a.dz * ha + b.dz * -hb, pz = a.dx * ha - b.dx * -hb; // (a边点) - (b边点)
      return Math.max(0, -(px * b.dz - pz * b.dx) / c);
    };
    for (let i = 0; i < L.length && L.length > 1; i++) {
      const a = L[i], b = L[(i + 1) % L.length], ea = edges[a.e], eb = edges[b.e];
      const g = (ha, hb) => [need(a, b, ha, hb), need({ dx: b.dx, dz: -b.dz }, { dx: a.dx, dz: -a.dz }, hb, ha)];
      let gap = b.ang - a.ang; if (gap <= 0) gap += Math.PI * 2; if (gap > Math.PI * 0.94) continue;
      const [ta, tb] = g(ea.half, eb.half), extra = ea.sw > 2 && eb.sw > 2 ? 3.4 : 2;
      a.trim = Math.max(a.trim, Math.min(38, ta + extra)); b.trim = Math.max(b.trim, Math.min(38, tb + extra));
    }
    for (const r of L) { const e = edges[r.e]; r.trim = Math.min(r.trim, e.len * 0.42); if (r.out) e.trimA = r.trim; else e.trimB = r.trim; }
    v.signal = L.length >= 3 && L.filter((r) => ['avenue', 'street'].includes(edges[r.e].type)).length >= 3 && v.zone !== 'hill';
    v.r = Math.max(...L.map((r) => r.trim + 1), ...L.map((r) => edges[r.e].half + edges[r.e].sw + 3));
  }
  for (const e of edges) {
    const A = nodes[e.a].y, B = nodes[e.b].y, n = e.n, y = e.y, sA = e.trimA + 1, sB = e.len - e.trimB - 1;
    if (e.bridge) { for (let i = 0; i < n; i++) { const t = clamp((e.s[i] - sA) / (sB - sA), 0, 1); y[i] = lerp(A, B, t) + e.bridge * Math.sin(Math.PI * t) ** 2 * (1 - 0.25 * Math.cos(Math.PI * 2 * t) ** 2) * 0.86; } continue; }
    for (let i = 0; i < n; i++) y[i] = Math.max(3.4, h0(e.x[i], e.z[i]));
    const passes = e.zone === 'city' ? 24 : 40, t = new Float32Array(n), g = Math.max(e.zone === 'peak' ? 0.13 : 0.09, Math.abs(A - B) / Math.max(1, sB - sA) * 1.12);
    const cone = () => { for (let i = 0; i < n; i++) { const a = Math.max(0, e.s[i] - sA) * g, b = Math.max(0, sB - e.s[i]) * g; y[i] = clamp(y[i], Math.max(A - a, B - b), Math.min(A + a, B + b)); } }; // 两端都够得着的高度范围
    cone();
    for (let p = 0; p < passes; p++) { t.set(y); for (let i = 1; i < n - 1; i++) y[i] = (t[i - 1] + 2 * t[i] + t[i + 1]) / 4; cone(); }
    if (e.isle) { /* 晨屿的山崖陡，路不能跟着爬：超过坡度的地方削下去，两边就成了路堑 */ for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] + g * (e.s[i] - e.s[i - 1])); for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] + g * (e.s[i + 1] - e.s[i])); }
  }
}
export function sampleEdge(e, s, out = {}) { // 路上某处的位置和前进方向
  s = clamp(s, 0, e.len); let i = clamp(Math.floor(s / e.len * (e.n - 1)), 0, e.n - 2);
  while (i > 0 && e.s[i] > s) i--; while (i < e.n - 2 && e.s[i + 1] < s) i++;
  const t = (s - e.s[i]) / (e.s[i + 1] - e.s[i]), l = e.s[i + 1] - e.s[i];
  out.x = lerp(e.x[i], e.x[i + 1], t); out.y = lerp(e.y[i], e.y[i + 1], t); out.z = lerp(e.z[i], e.z[i + 1], t);
  const p = Math.max(0, i - (t < 0.5 ? 1 : 0)), q = Math.min(e.n - 1, i + (t < 0.5 ? 1 : 2)), dx = e.x[q] - e.x[p], dz = e.z[q] - e.z[p], d = Math.hypot(dx, dz) || 1;
  out.dx = dx / d; out.dz = dz / d; out.slope = (e.y[i + 1] - e.y[i]) / l; return out;
}

// ---- 建筑体块：画面和碰撞共用 ----
export const STYLE = { GLASS: 0, STONE: 1, BRICK: 2, FLATS: 3, SHOP: 4, HOUSE: 5, SHED: 6, MODERN: 7, LANDMARK: 8, PLAIN: 9 };
export function masses(b) { // [中心x, 中心z, 宽, 深, 底, 顶]，相对建筑自身坐标
  const r = rng(b.seed), o = [], { w, d, h } = b;
  if (b.kind === 'spire') { // 暮塔：层层收分
    let y = 0; const tiers = [[1, 34], [0.86, 92], [0.72, 152], [0.56, 204], [0.38, 238], [0.2, 256]];
    for (const [k, t] of tiers) { o.push([0, 0, w * k, d * k, y, t]); y = t; } return o;
  }
  if (b.style === STYLE.HOUSE) { o.push([0, 0, w, d, 0, h]); if (r.chance(0.6)) { const gw = Math.min(5.5, w * 0.45); o.push([(r.chance(0.5) ? 1 : -1) * (w / 2 + gw / 2 - 0.1), d * 0.12, gw, d * 0.6, 0, 3]); } return o; }
  if (b.style === STYLE.SHED || h < 16) { o.push([0, 0, w, d, 0, h]); return o; }
  if (h < 45) {
    if (r.chance(0.35) && w > 18) { const k = r.range(0.45, 0.65), s = r.chance(0.5) ? 1 : -1; o.push([0, 0, w, d, 0, h * 0.55]); o.push([s * w * (1 - k) / 2, 0, w * k, d, h * 0.55, h]); }
    else if (r.chance(0.4)) { o.push([0, 0, w, d, 0, h - 6.6]); o.push([0, -d * 0.05, w * 0.84, d * 0.82, h - 6.6, h]); }
    else o.push([0, 0, w, d, 0, h]);
    return o;
  }
  const pod = r.range(9, 20); // 高楼：裙楼、塔身、收分、冠顶
  o.push([0, 0, w, d, 0, pod]);
  const kind = r.int(4), k = r.range(0.74, 0.9);
  if (kind === 0) o.push([0, 0, w * k, d * k, pod, h]);
  else if (kind === 1) { const m = lerp(pod, h, r.range(0.5, 0.7)); o.push([0, 0, w * k, d * k, pod, m]); o.push([0, 0, w * k * 0.76, d * k * 0.76, m, h]); }
  else if (kind === 2) { const m = lerp(pod, h, r.range(0.6, 0.82)); o.push([-w * k * 0.24, 0, w * k * 0.5, d * k, pod, h]); o.push([w * k * 0.24, 0, w * k * 0.5, d * k * 0.92, pod, m]); }
  else { o.push([0, 0, w * k, d * k * 0.7, pod, h * 0.93]); o.push([0, 0, w * k * 0.7, d * k, pod, h]); }
  if (h > 90 && r.chance(0.6)) { const t = o[o.length - 1]; o.push([t[0], t[1], t[2] * 0.5, t[3] * 0.5, h, h + r.range(5, 14)]); }
  return o;
}

const CRATE = 3629655437; // 暮湾原来铺集装箱时随机数走到的位置，固定下来，货堆才不会挪地方
export function generate(progress = () => {}) {
  const t0 = Date.now(), R0 = rng(20261); let R = R0;
  // 8 米网格算大地形，再双三次放大到 2 米
  const C = 8, M = SIZE / C + 1, MX = WIDE / C + 1, coarse = new Float32Array(MX * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < MX; i++) coarse[j * MX + i] = baseHeight(i * C - HALF, j * C - HALF);
  progress(0.25);
  const h0 = (x, z) => { const u = clamp((x + HALF) / C, 0, MX - 1.001), v = clamp((z + HALF) / C, 0, M - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * MX + i; return (coarse[k] * (1 - a) + coarse[k + 1] * a) * (1 - b) + (coarse[k + MX] * (1 - a) + coarse[k + MX + 1] * a) * b; };
  const net = buildNetwork(); finishEdges(net, h0);
  const { nodes, edges } = net;
  const H = new Float32Array(NX * N), cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  { // 可分离的 Catmull-Rom 放大
    const k = C / CELL, tmp = new Float32Array(M * NX);
    for (let j = 0; j < M; j++) for (let i = 0; i < NX; i++) { const q = Math.min(MX - 2, Math.floor(i / k)), t = i / k - q, o = j * MX; tmp[j * NX + i] = cr(coarse[o + Math.max(0, q - 1)], coarse[o + q], coarse[o + q + 1], coarse[o + Math.min(MX - 1, q + 2)], t); }
    for (let j = 0; j < N; j++) { const q = Math.min(M - 2, Math.floor(j / k)), t = j / k - q, a = Math.max(0, q - 1) * NX, b = q * NX, c = (q + 1) * NX, d = Math.min(M - 1, q + 2) * NX; for (let i = 0; i < NX; i++) H[j * NX + i] = cr(tmp[a + i], tmp[b + i], tmp[c + i], tmp[d + i], t); }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < NX; i++) { const h = H[j * NX + i]; if (h > 9) H[j * NX + i] = h + noise(i / 5.5, j / 5.5) * Math.min(1.1, (h - 9) * 0.03); } // 山上的小起伏
  progress(0.45);

  // ---- 把道路压进地形 ----
  const occ = new Uint8Array(NX * N), sumW = new Float32Array(NX * N), sumH = new Float32Array(NX * N), minE = new Float32Array(NX * N).fill(99);
  const FALL = 26;
  const fall = new Float32Array(NX * N).fill(FALL);
  const stamp = (x0, z0, y0, x1, z1, y1, half, sw, code, FALL = 26) => {
    const reach = half + sw + FALL, dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach + HALF) / CELL)), i1 = Math.min(NX - 1, Math.ceil((Math.max(x0, x1) + reach + HALF) / CELL)), j0 = Math.max(0, Math.floor((Math.min(z0, z1) - reach + HALF) / CELL)), j1 = Math.min(N - 1, Math.ceil((Math.max(z0, z1) + reach + HALF) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF, t = clamp(((x - x0) * dx + (z - z0) * dz) / l2, 0, 1), d = Math.hypot(x - x0 - dx * t, z - z0 - dz * t), e = d - half - sw - 0.6;
      if (e > FALL) continue;
      const k = j * NX + i, w = 1 / (0.35 + Math.max(0, e)) ** 3; sumW[k] += w; sumH[k] += w * (y0 + (y1 - y0) * t); if (e < minE[k]) { minE[k] = e; fall[k] = FALL; }
      if (d < half + 0.4) occ[k] = OCC.ROAD; else if (d < half + sw + 0.8 && occ[k] !== OCC.ROAD) occ[k] = code;
    }
  };
  for (const e of edges) for (let i = 1; i < e.n; i++) {
    if (e.bridge && (e.y[i] - h0(e.x[i], e.z[i]) > 2.2 || h0(e.x[i], e.z[i]) < 2)) continue;
    stamp(e.x[i - 1], e.z[i - 1], e.y[i - 1], e.x[i], e.z[i], e.y[i], e.half, e.sw, OCC.WALK, e.zone === 'peak' ? 52 : e.zone === 'ring' ? 38 : 26);
  }
  for (const v of nodes) stamp(v.x, v.z, v.y, v.x + 0.1, v.z, v.y, Math.max(4, v.r - 6), 1, OCC.WALK);
  for (let k = 0; k < NX * N; k++) if (sumW[k] > 0) H[k] = lerp(sumH[k] / sumW[k], H[k], smooth(0, fall[k], minE[k]));
  progress(0.6);

  const cell = (x, z) => clamp(Math.round((z + HALF) / CELL), 0, N - 1) * NX + clamp(Math.round((x + HALF) / CELL), 0, NX - 1);
  const height = (x, z) => { const u = clamp((x + HALF) / CELL, 0, NX - 1.001), v = clamp((z + HALF) / CELL, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + NX] * (1 - a) + H[k + NX + 1] * a) * b; };
  const eachIn = (x, z, rot, w, d, fn, m = 0.7) => { // 旋转矩形内的每个格子
    const c = Math.cos(rot), s = Math.sin(rot), R2 = Math.hypot(w, d) / 2 + CELL;
    for (let j = Math.max(0, Math.floor((z - R2 + HALF) / CELL)); j <= Math.min(N - 1, (z + R2 + HALF) / CELL); j++) for (let i = Math.max(0, Math.floor((x - R2 + HALF) / CELL)); i <= Math.min(NX - 1, (x + R2 + HALF) / CELL); i++) {
      const px = i * CELL - HALF - x, pz = j * CELL - HALF - z, u = px * c - pz * s, v = px * s + pz * c;
      if (Math.abs(u) <= w / 2 + m && Math.abs(v) <= d / 2 + m) if (fn(j * NX + i, u, v) === false) return false;
    }
    return true;
  };
  const isFree = (x, z, rot, w, d) => eachIn(x, z, rot, w, d, (k) => occ[k] === OCC.FREE && H[k] > 1.6, -1.3);
  const fill = (x, z, rot, w, d, code) => eachIn(x, z, rot, w, d, (k) => { if (occ[k] !== OCC.ROAD && occ[k] !== OCC.WALK) occ[k] = code; });
  const pad = (x, z, rot, w, d, y, fall) => eachIn(x, z, rot, w + fall * 2, d + fall * 2, (k, u, v) => { if (minE[k] < 0.5) return; const e = Math.max(Math.abs(u) - w / 2, Math.abs(v) - d / 2, 0); H[k] = lerp(y, H[k], smooth(0, fall, e)); });

  // ---- 预留地 ----
  const spots = {}, props = [], decor = [], prop = (t, x, z, rot = 0, y = height(x, z), extra) => { const p = { t, x, y, z, rot, ...extra }; props.push(p); return p; };
  const [pkx, pkz] = warp(-80, 300); spots.park = { x: pkx, z: pkz, w: 200, d: 200 };
  eachIn(pkx, pkz, 0, 270, 270, (k) => { if (occ[k] === OCC.FREE) occ[k] = OCC.PARK; });
  eachIn(pkx + 25, pkz + 20, 0.4, 84, 56, (k, u, v) => { const q = Math.hypot(u / 40, v / 26); if (q < 1.25) H[k] -= 2.6 * (1 - smooth(0.6, 1.25, q)); });
  spots.pond = { x: pkx + 25, z: pkz + 20, y: height(pkx + 72, pkz + 45) - 0.75, w: 84, d: 56, rot: 0.4 };
  const [twx, twz] = warp(100, 480); spots.tower = { x: twx, z: twz }; fill(twx, twz, 0, 78, 78, OCC.PAVE);
  spots.pier = { x: -250, z: 1560, len: 210, w: 26, y: 4.6 }; spots.wheel = { x: -250, z: 1590 };
  { let z = 1440; while (height(-250, z) > 1.2 && z < 1800) z += 4; spots.pier.z = z - 24; spots.wheel.z = z + 110; }
  spots.lighthouse = { x: -1450, z: 1330 };
  spots.airstrip = { x: -1330, z: -520, w: 34, d: 680 }; fill(-1330, -520, 0, 110, 740, OCC.HOLD); pad(-1330, -520, 0, 120, 740, 9, 30);
  const ob = nodes[net.at.obs]; spots.observatory = { x: ob.x - 52, z: ob.z - 34, y: ob.y }; fill(ob.x - 52, ob.z - 34, 0, 60, 60, OCC.PAVE); pad(ob.x - 52, ob.z - 34, 0, 58, 58, ob.y, 24);
  const cp = nodes[net.at.cape]; spots.cape = { x: cp.x - 40, z: cp.z + 30 };
  spots.dock = { x: 1250, z: 1160 };

  // ---- 沿街地块 ----
  const buildings = []; let P0 = {};
  const place = (e, s, side, w, d, set, make) => {
    const p = sampleEdge(e, s, P0), l = (e.half + e.sw + set + d / 2) * side, x = p.x - p.dz * l, z = p.z + p.dx * l, rot = Math.atan2(p.dz * side, -p.dx * side); // 本地 +Z 朝街
    // 正面方向：从地块指向马路
    const fx = p.dz * side, fz = -p.dx * side, ry = Math.atan2(fx, fz);
    if (!isFree(x, z, ry, w, d)) return null;
    let lo = 1e9, hi = -1e9; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const c = Math.cos(ry), q = Math.sin(ry), h = height(x + a * w / 2 * c + b * d / 2 * q, z - a * w / 2 * q + b * d / 2 * c); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (hi - lo > (e.zone === 'hill' ? 7 : 5)) return null;
    const y = e.curbY = p.y + (ROAD[e.type].curb ? CURB : 0.1);
    fill(x, z, ry, w, d, OCC.BUILD); if (hi - lo > 0.5 || e.zone === 'hill') pad(x, z, ry, w + 1, d + 1, y - 0.05, 7);
    const b = { id: buildings.length, x, z, y, rot: ry, w, d, seed: R.int(1e9), edge: e.id, s, side, ...make }; buildings.push(b); return b;
  };
  // 有特殊用途的店先占好位置
  const service = (type, X, Z, w, d, h, style) => {
    let best = null;
    for (const e of edges) { if (!ROAD[e.type].curb || !['city', 'port', 'hill', 'beach'].includes(e.zone) || e.type === 'alley') continue; for (let s = e.trimA + w / 2 + 6; s < e.len - e.trimB - w / 2 - 6; s += 9) { const p = sampleEdge(e, s, P0), q = Math.hypot(p.x - X, p.z - Z); if (!best || q < best.q) for (const side of [1, -1]) { const l = (e.half + e.sw + 1 + d / 2) * side; if (isFree(p.x - p.dz * l, p.z + p.dx * l, Math.atan2(p.dz * side, -p.dx * side), w, d)) { best = { q, e, s, side }; break; } } } }
    if (!best) return; const b = place(best.e, best.s, best.side, w, d, 1, { h, style, kind: type }); if (!b) return;
    const p = sampleEdge(best.e, best.s, P0), l = (best.e.half + best.e.sw * 0.5) * best.side; b.door = { x: p.x - p.dz * l, z: p.z + p.dx * l, y: p.y + CURB };
    (spots[type] ||= []).push(b.id); return b;
  };
  for (const [t, x, z, w, d, h, st] of [
    ['garage', -600, 480, 20, 16, 7, STYLE.SHED], ['garage', 1180, 640, 24, 18, 8, STYLE.SHED], ['garage', 900, -400, 20, 16, 7, STYLE.SHED], ['garage', 60, 960, 20, 16, 7, STYLE.SHED],
    ['arms', -760, 260, 14, 14, 8, STYLE.SHOP], ['arms', 200, 640, 16, 14, 9, STYLE.SHOP], ['arms', 1200, 820, 16, 14, 8, STYLE.SHOP],
    ['home', -700, 420, 14, 14, 13, STYLE.BRICK], ['hospital', -300, 700, 44, 30, 30, STYLE.MODERN], ['hospital', 1000, -260, 32, 24, 14, STYLE.MODERN],
    ['police', 60, 260, 40, 28, 24, STYLE.STONE], ['police', -900, 700, 30, 22, 15, STYLE.STONE], ['diner', -520, 1180, 16, 13, 6, STYLE.SHOP], ['club', -800, 560, 24, 20, 12, STYLE.PLAIN]]) service(t, x, z, w, d, h, st);
  buildings.push({ id: buildings.length, x: twx, z: twz, y: height(twx, twz) + 0.1, rot: 0.1, w: 46, d: 46, h: 256, seed: 5, style: STYLE.LANDMARK, kind: 'spire' }); fill(twx, twz, 0.1, 46, 46, OCC.BUILD);

  const zoneOf = (e, x, z) => {
    if (e.zone === 'port') return 'port'; if (e.zone === 'hill') return 'hill'; if (e.zone === 'beach') return 'beach';
    if (e.zone === 'city') { if (x < -520 && z > 40 && z < 700) return 'old'; const c = Math.hypot((x - 60) / 1.05, z - 500); if (c < 300) return 'core'; if (c < 560) return 'mid'; return x < -520 || z > 1050 ? 'low' : 'mid2'; }
    if (e.name === 80) return 'hill'; if (['ring', 'link', 'cape'].includes(e.zone) && e.half < 9.2 && hash2(Math.floor(x / 60), Math.floor(z / 60)) < 0.3) return 'rural'; return null;
  };
  const spec = { // 每个区的地块：[宽, 深, 高, 退线, 间隙]
    core: () => { const t = R(); return { w: R.range(28, 46), d: R.range(28, 40), h: t < 0.55 ? R.range(70, 150) : t < 0.8 ? R.range(150, 215) : R.range(26, 60), set: R.range(0.5, 5), gap: R.range(2, 8), style: R.pick([0, 0, 0, 7, 7, 1]) }; },
    mid: () => ({ w: R.range(20, 36), d: R.range(18, 30), h: R() < 0.25 ? R.range(55, 105) : R.range(20, 48), set: R.range(0, 3), gap: R.range(0, 5), style: R.pick([0, 1, 1, 2, 3, 3, 7]) }),
    mid2: () => ({ w: R.range(16, 32), d: R.range(15, 24), h: R() < 0.15 ? R.range(40, 70) : R.range(13, 32), set: R.range(0, 4), gap: R.range(0, 6), style: R.pick([1, 2, 2, 3, 3, 4, 7]) }),
    low: () => ({ w: R.range(13, 25), d: R.range(12, 19), h: R.range(7, 20), set: R.range(0, 5), gap: R.range(1, 8), style: R.pick([2, 2, 3, 4, 4, 1]) }),
    old: () => ({ w: R.range(8, 15), d: R.range(10, 16), h: R.range(8, 23), set: 0, gap: R() < 0.15 ? 2.5 : 0, style: R.pick([4, 4, 4, 2, 3, 2]) }),
    beach: () => ({ w: R.range(22, 40), d: R.range(16, 24), h: R() < 0.35 ? R.range(34, 72) : R.range(9, 24), set: R.range(4, 9), gap: R.range(5, 14), style: R.pick([3, 3, 7, 7, 4]) }),
    port: () => ({ w: R.range(28, 58), d: R.range(24, 40), h: R.range(8, 16), set: R.range(3, 8), gap: R.range(6, 16), style: R.pick([6, 6, 6, 2]) }),
    rural: () => ({ w: R.range(10, 17), d: R.range(9, 13), h: R() < 0.4 ? 6.2 : 3.6, set: R.range(9, 18), gap: R.range(30, 90), style: R() < 0.25 ? 6 : 5 }),
    hill: () => ({ w: R.range(10, 15), d: R.range(9, 12.5), h: R() < 0.55 ? R.range(5.8, 6.8) : 3.4, set: R.range(6, 10), gap: R.range(6, 13), style: 5 }),
  };
  const order = [...edges].sort((a, b) => (a.type === 'avenue' ? 0 : 1) - (b.type === 'avenue' ? 0 : 1) || a.id - b.id);
  const lots = (order, zoneOf) => { for (const e of order) for (const side of [1, -1]) {
    const old = (v, t) => (!e.isle && nodes[v].edges.some((r) => edges[r.e].isle) ? 0 : t); /* 大桥接进来的路口：老路两边的楼还按原来的长度排 */ let s = old(e.a, e.trimA) + e.sw + 1.5; const end = e.len - old(e.b, e.trimB) - e.sw - 1.5;
    while (s < end - 7) {
      const p = sampleEdge(e, s, P0), z = zoneOf(e, p.x, p.z); if (!z) { s += 12; continue; } if (e.name === 89 && side === 1 || e.name === 189 && side === -1) break;
      const q = spec[z](); let ok = null;
      for (const k of [1, 0.75, 0.55]) { const w = Math.min(q.w * k, end - s); if (w < 7) break; if ((ok = place(e, s + w / 2, side, w, q.d * (k < 1 ? 0.8 : 1), q.set, { h: k < 0.7 ? Math.min(q.h, 60) : q.h, style: q.style, zone: z }))) { s += w + q.gap; break; } }
      if (!ok) s += 4;
    }
  } };
  lots(order.filter((e) => !e.isle), zoneOf); const nBase = buildings.length;
  { /* 晨屿单独用一串随机数，这样改动它不会牵动暮湾 */ R = rng(51007); const X = (l) => l.map(([t, u, ...q]) => [t, u + IX, ...q]);
    for (const [t, x, z, w, d, h, st] of X([['garage', -1240, 170, 20, 16, 7, STYLE.SHED], ['garage', 860, 640, 22, 17, 7.5, STYLE.SHED], ['garage', 1230, 160, 20, 16, 7, STYLE.SHED], ['arms', -1040, -100, 14, 14, 8, STYLE.SHOP], ['arms', 1120, 520, 16, 14, 9, STYLE.SHOP], ['hospital', 800, 300, 36, 26, 24, STYLE.MODERN], ['hospital', -920, 220, 28, 20, 12, STYLE.MODERN], ['police', 1000, 640, 36, 26, 20, STYLE.STONE], ['police', -1250, 0, 26, 20, 11, STYLE.STONE], ['club', 1240, 580, 24, 20, 12, STYLE.PLAIN]])) service(t, x, z, w, d, h, st);
    lots(order.filter((e) => e.isle), (e, x, z) => zone2(e, x, z) || (['link', 'plain', 'beach'].includes(e.zone) && e.half < 9.2 && x > XS && hash2(Math.floor(x / 60), Math.floor(z / 60)) < 0.34 ? 'rural' : null)); R = R0; }
  progress(0.75);
  // 城区剩下的空地：院子铺装或草地
  for (let j = 0; j < N; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (occ[k]) continue; const x = i * CELL - HALF, z = j * CELL - HALF, h = H[k]; if (h < 2.6 && h > -3 && inland(x, z) < 70) occ[k] = OCC.SAND; else if (cityMask(x, z) > 0.5 && z < 1300 && x < 400) occ[k] = minE[k] < 7 || hash2(Math.floor(x / 34), Math.floor(z / 34)) < (x < -520 ? 0.93 : 0.8) ? OCC.PAVE : OCC.PARK; else if (portMask(x, z) > 0.5) occ[k] = OCC.PAVE; else if (x > XS && sunMask(x, z) > 0.5 && x < IX + 1370) occ[k] = minE[k] < 7 || hash2(Math.floor(x / 34), Math.floor(z / 34)) < 0.78 ? OCC.PAVE : OCC.PARK; else if (x > XS && townMask(x, z) > 0.5 && hash2(Math.floor(x / 30), Math.floor(z / 30)) < 0.45) occ[k] = OCC.PAVE; }

  for (let j = 0; j < N; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (occ[k] || minE[k] < 14) continue; const x = i * CELL - HALF, z = j * CELL - HALF, u = x * 0.96 + z * 0.28, v = z * 0.96 - x * 0.28, fu = Math.floor(u / 130), fv = Math.floor(v / 95); if ((x < -1000 || (x > 420 && x < XS && z > -90) || (x > XS && wild(x, z).farm > 0.5)) && H[k] < 24 && H[k] > 3.5 && inland(x, z) > 90 && (x > XS || hash2(fu, fv + 9) < 0.6) && u - fu * 130 > 6 && v - fv * 95 > 6) occ[k] = OCC.FARM; }

  // ---- 街道设施 ----
  for (const e of edges) { if (e.isle && R === R0) R = rng(51011);
    const T = ROAD[e.type], city = T.curb, a0 = e.trimA + 4, a1 = e.len - e.trimB - 4, at = (s, l) => { const p = sampleEdge(e, s, P0); return [p.x - p.dz * l, p.z + p.dx * l, Math.atan2(p.dz * Math.sign(l), -p.dx * Math.sign(l)), p.y]; };
    const step = city ? (e.type === 'alley' ? 22 : 30) : e.zone === 'bridge' ? 32 : e.type === 'highway' ? 46 : 0;
    if (step) { let k = e.id; for (let s = a0 + 4; s < a1; s += step / 2, k++) { const side = k % 2 ? 1 : -1; const [x, z, r, y] = at(s, (e.half + (city ? 0.55 : 0.7)) * side); prop(e.type === 'alley' ? 'lantern' : 'lamp', x, z, r, y + (city ? CURB : 0)); } }
    if (city && e.type !== 'alley') for (const side of [1, -1]) for (let s = a0 + 9 + R() * 6; s < a1 - 4; s += R.range(9, 20)) {
      const u = R(), z = e.zone; let l = (e.half + 1.1) * side, t = null, turn = 0;
      if (u < 0.52) { const [x, zz, , y] = at(s, l); if (z !== 'port') prop('tree', x, zz, R() * 6.28, y + CURB, { sp: z === 'beach' || p2(x, zz) ? TREE.PALM : R() < 0.16 ? TREE.CHERRY : TREE.OAK, k: R.range(0.55, 0.8), street: true }); continue; }
      else if (u < 0.6) t = 'hydrant'; else if (u < 0.7) t = 'bin'; else if (u < 0.78) { t = 'bench'; l = (e.half + 1) * side; } else if (u < 0.83) t = 'mailbox'; else if (u < 0.88 && z === 'city') { t = 'busstop'; l = (e.half + 1.5) * side; } else if (u < 0.93) t = 'planter'; else if (u < 0.96) { t = 'vending'; l = (e.half + e.sw - 0.5) * side; turn = 0; }
      if (t) { const [x, zz, r, y] = at(s, l); prop(t, x, zz, r + turn, y + CURB); }
    }
    if (T.curb && T.park) for (const side of [1, -1]) for (let s = a0 + 9; s < a1 - 9; s += 6.6) if (R() < (e.zone === 'hill' ? 0.13 : 0.4)) { const p = sampleEdge(e, s, P0), l = (e.half - 1.25) * side; decor.push({ t: 'car', x: p.x - p.dz * l, z: p.z + p.dx * l, y: p.y, h: Math.atan2(p.dx * side, p.dz * side), seed: R.int(1e6), zone: (e.isle ? zone2 : zoneOf)(e, p.x, p.z) }); }
    if (e.type === 'country' || e.type === 'highway') { // 弯道外侧的护栏
      for (let s = a0 + 6; s < a1 - 6; s += 4) for (const side of [1, -1]) { const [x, z, r, y] = at(s, (e.half + 0.9) * side); const [x2, z2] = at(s, (e.half + 9) * side); if (y - height(x2, z2) > 2.2 || (e.bridge && e.y)) prop('rail', x, z, r, Math.max(y, 0), { tilt: y > 0 ? -sampleEdge(e, s, P0).slope * Math.sign(side) : 0 }); } // tilt：顺着路的坡度斜过来，一段接一段不错开
    }
  }
  R = R0;
  function p2(x, z) { if (x > XS) return x > IX + 1150; return z > 1180 && noise(x / 90, z / 90) > -0.4; }
  for (const v of nodes) { // 信号灯和停车牌
    const L = v.edges; if (L.length < 3) continue;
    for (const r of L) { const e = edges[r.e]; if (!ROAD[e.type].curb) continue; const s = r.out ? e.trimA + 1.2 : e.len - e.trimB - 1.2, p = sampleEdge(e, s, P0), dir = r.out ? -1 : 1, l = (e.half + 0.6) * dir; if (v.signal) r.sig = prop('signal', p.x - p.dz * l, p.z + p.dx * l, Math.atan2(-p.dx * dir, -p.dz * dir), p.y + CURB, { node: v.id, ph: 0 }); }
    const base = Math.atan2(L[0].dz, L[0].dx); for (const r of L) { const d = Math.abs(Math.sin(Math.atan2(r.dz, r.dx) - base)); r.phase = d > 0.7 ? 1 : 0; if (r.sig) { r.sig.ph = r.phase; delete r.sig; } }
  }

  // ---- 树 ----
  const treeAt = (x, z, sp, k) => prop('tree', x, z, R() * 6.28, height(x, z) - 0.1, { sp, k });
  for (let i = 0; i < 150; i++) { const x = pkx + R.range(-118, 118), z = pkz + R.range(-118, 118), k = cell(x, z), pd = spots.pond; if (occ[k] === OCC.PARK && Math.hypot(x - pd.x, z - pd.z) > 50 && Math.abs(x - pkx) > 5 && Math.abs(z - pkz) > 5) treeAt(x, z, R() < 0.35 ? TREE.CHERRY : TREE.OAK, R.range(0.8, 1.25)); }
  for (let i = 0; i < 230000; i++) {
    const x = R.range(-HALF + 100, HALF - 100), z = R.range(-HALF + 100, HALF - 100), k = cell(x, z), h = H[k], o = occ[k];
    if (o === OCC.SAND) { if (z > 900 && h > 1.6 && R() < 0.5) treeAt(x, z, TREE.PALM, R.range(0.8, 1.15)); continue; }
    if (o === OCC.PARK) { if (R() < 0.3 && (Math.abs(x - pkx) > 125 || Math.abs(z - pkz) > 125)) treeAt(x, z, R() < 0.2 ? TREE.CHERRY : TREE.OAK, R.range(0.6, 1)); continue; }
    if (o !== OCC.FREE || h < 3 || minE[k] < 2.5) continue;
    const slope = Math.abs(H[k + 2] - H[k - 2]) + Math.abs(H[k + 2 * NX] - H[k - 2 * NX]); if (slope > 9) continue;
    const den = smooth(-0.12, 0.12, fbm(x / 210, z / 210, 3)) * (h > 22 ? 1 : 0.55); if (R() > den) continue;
    treeAt(x, z, h > 75 + 30 * noise(x / 80, z / 80) ? TREE.PINE : R() < 0.1 ? TREE.CHERRY : R() < 0.25 ? TREE.PINE : TREE.OAK, R.range(0.8, 1.4) * (h > 230 ? 0.7 : 1));
  }
  R = rng(CRATE); // 港口堆场：集装箱
  const crates = [];
  for (let i = 0; i < 900 && crates.length < 260; i++) { const x = R.range(960, 1560), z = R.range(380, 1130), rot = Math.PI / 2 * R.int(2); if (!eachIn(x, z, rot, 6.4, 13.4, (k) => occ[k] === OCC.PAVE && H[k] > 2)) continue; fill(x, z, rot, 5.6, 12.4, OCC.HOLD); const n = 1 + R.int(3), y = height(x, z); for (let s = 0; s < 2; s++) for (let q = 0; q < Math.max(1, n - (s ? R.int(2) : 0)); q++) { const o = (s - 0.5) * 2.7; crates.push({ x: x + Math.cos(rot) * o, z: z - Math.sin(rot) * o, y: y + q * 2.6, rot, c: R.int(6) }); } }
  // 风车
  const mills = []; for (let i = 0; i < 9; i++) { const x = -900 + i * 105 + R.range(-20, 20), z = -1010 + Math.sin(i * 1.3) * 60 - i * 12; mills.push({ x, z, y: height(x, z) - 1, rot: 0.5 }); }

  { // 晨屿的荒地：红岩滩寸草不生，苇荡只在土墩上长树，雾松林最密
    R = rng(51019); for (let i = 0; i < 165000; i++) {
      const x = R.range(IX - 1780, IX + 1780), z = R.range(-1840, 1840), k = cell(x, z), h = H[k], o = occ[k];
      if (o === OCC.SAND) { if (h > 1.6 && x > IX + 900 && R() < 0.5) treeAt(x, z, TREE.PALM, R.range(0.8, 1.2)); continue; }
      if (o === OCC.PARK) { if (R() < 0.3) treeAt(x, z, R() < 0.5 ? TREE.PALM : TREE.OAK, R.range(0.6, 1)); continue; }
      if (o !== OCC.FREE || h < 0.9 || minE[k] < 2.5) continue; const w = wild(x, z), q = Math.hypot(x - EMBER.x, z - EMBER.z); if (w.red > 0.35 && R() < 0.995 || q < 400 && R() < smooth(400, 250, q) || h < 3 && w.marsh < 0.4) continue;
      const slope = Math.abs(H[k + 2] - H[k - 2]) + Math.abs(H[k + 2 * NX] - H[k - 2 * NX]); if (slope > 9) continue;
      const den = w.marsh > 0.4 ? 0.1 : w.pine > 0.4 ? 1.15 * smooth(-0.32, 0.05, fbm(x / 150, z / 150, 3)) : smooth(-0.05, 0.16, fbm(x / 210, z / 210, 3)) * 0.42; if (R() > den) continue;
      const u = R(); treeAt(x, z, w.pine > 0.4 ? (u < 0.9 ? TREE.PINE : TREE.OAK) : w.marsh > 0.4 ? TREE.OAK : u < 0.12 ? TREE.CHERRY : u < 0.24 ? TREE.PINE : TREE.OAK, R.range(0.8, 1.4) * (w.marsh > 0.4 ? 0.65 : 1)); }
    { /* 赛道：起跑门架和看台 */ const e = edges.find((q) => q.zone === 'track'), p = sampleEdge(e, 44, P0), a = Math.atan2(p.dx, p.dz), G0 = { x: p.x, z: p.z, dx: p.dx, dz: p.dz }; prop('gantry', p.x, p.z, a, p.y); for (const d of [-14, 16, 46]) { const x = G0.x + G0.dx * d + G0.dz * 17, z = G0.z + G0.dz * d - G0.dx * 17; pad(x, z, a, 11, 28, p.y, 8); fill(x, z, a, 12, 29, OCC.HOLD); prop('stand', x, z, a + Math.PI / 2, p.y); } }
    for (let i = 0; i < 3400; i++) { const x = R.range(IX + 560, IX + 1640), z = R.range(-1420, -80), k = cell(x, z), h = H[k]; if (occ[k] !== OCC.FREE || minE[k] < 5 || h < 6 || wild(x, z).red < 0.5) continue; const sl = Math.abs(H[k + 2] - H[k - 2]) + Math.abs(H[k + 2 * NX] - H[k - 2 * NX]); if (sl > 5) continue; const u = R(); if (u < 0.16) { const q = R.range(0.35, 1) ** 2 * 2.7; prop('boulder', x, z, R() * 6.28, h - 0.22 * q, { k: q }); } else if (u < 0.42 && sl < 2.2) prop('cactus', x, z, R() * 6.28, h, { k: R.range(0.55, 1.25) }); }
    for (let i = 0; i < 26000; i++) { const x = R.range(IX - 1420, IX - 400), z = R.range(520, 1560), k = cell(x, z), h = H[k]; if (occ[k] !== OCC.FREE || h < -0.55 || h > 0.75 || minE[k] < 1.5 || wild(x, z).marsh < 0.45 || noise(x / 26, z / 26) < -0.05) continue; prop('reed', x, z, R() * 6.28, Math.max(h, -0.5), { k: R.range(0.8, 1.35) }); }
    for (let i = 0; i < 9; i++) { const x = IX + 330 + (i % 3) * 210 + R.range(-20, 20), z = 1010 + Math.floor(i / 3) * 165 + R.range(-20, 20); if (minE[cell(x, z)] > 12 && inland(x, z) > 60) mills.push({ x, z, y: height(x, z) - 1, rot: 0.9 }); }
    for (let j = 0; j < N; j++) for (let i = (XS + HALF) / CELL; i < NX; i++) { const k = j * NX + i; if (occ[k] !== OCC.FREE) continue; const x = i * CELL - HALF, z = j * CELL - HALF, h = H[k]; if (h < -3) continue; const q = Math.hypot(x - EMBER.x, z - EMBER.z); if (q < 520 + 60 * noise(x / 60, z / 60)) { occ[k] = OCC.ASH; continue; } const w = wild(x, z); if (w.red > 0.4) occ[k] = OCC.RED; else if (w.marsh > 0.45) occ[k] = OCC.MARSH; } }
  // 收集物：散落全岛的纸灯笼
  const lanterns = []; const spotsL = [[-150, -1010], [-1450, 1300], [-250, 1700], [1250, 1140], [-1330, -200], [pkx - 20, pkz + 50], [twx + 30, twz - 28], [-1290, 500], [920, -640], [-560, -720], [640, 1180], [1480, 420], [-1000, 1400], [40, -640], [1380, -520], [IX - 1130, 30], [IX + 1040, 430], [IX + 160, -835], [IX + 1100, -640], [IX - 890, -690], [IX - 980, 830], [IX - 300, 430], [IX + 1500, 470], [IX + 520, 1180], [2235, 420]];
  for (const [x, z] of spotsL) { let a = x, b = z, n = 0; while ((occ[cell(a, b)] === OCC.BUILD) && n++ < 40) { a += 3; b += 2; } lanterns.push({ x: a, z: b, y: height(a, b) }); }

  for (const e of edges) delete e.curbY;
  net.at = { obs: net.at.obs, camp: net.at.camp, cape: net.at.cape, airN: net.at.airN, beachM: net.at.beachM };
  progress(1);
  // 油桶：码头、修车铺、机场和帮派的院子，三五个一堆
  const barrels = [], BR = rng(977), heap = (x, z, n, r = 2.2) => { for (let i = 0, c = 0; i < 40 && c < n; i++) { const X = x + (BR() - 0.5) * r * 2, Z = z + (BR() - 0.5) * r * 2, k = cell(X, Z); if (occ[k] === OCC.BUILD || occ[k] === OCC.ROAD || occ[k] === OCC.WALK || H[k] < 1.6 || barrels.some((b) => Math.hypot(b.x - X, b.z - Z) < 0.68)) continue; barrels.push(prop('barrel', X, Z, BR() * 6, height(X, Z))); c++; } };
  for (const [x, z] of [[1110, 660], [1122, 648], [1235, 505], [1248, 520], [-1288, -470], [-1290, -440]]) heap(x, z, 4); for (let i = 0; i < crates.length; i += 11) heap(crates[i].x + 5, crates[i].z + 8, 3); for (const id of spots.garage || []) { const d = buildings[id].door; heap(d.x + 3, d.z + 3, 3, 4); }
  // 楼侧面和背面的杂物：配电箱、垃圾桶、垃圾袋；货场和修车铺再放些木箱和水泥墩。单独一串随机数，别的东西不受影响
  { const JR = rng(5519), taken = new Map(), ok = (x, z) => { for (const [a, b] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) { const o = occ[cell(x + a, z + b)]; if (o === OCC.ROAD || o === OCC.WALK || o === OCC.SAND) return false; } return H[cell(x, z)] > 1.4; };
    const put = (t, x, z, r) => { const i = Math.floor(x / 2.2), j = Math.floor(z / 2.2); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const q = taken.get((i + a) * 9001 + j + b); if (q && Math.hypot(q[0] - x, q[1] - z) < 2.1) return; } if (!ok(x, z)) return; taken.set(i * 9001 + j, [x, z]); prop(t, x, z, r, height(x, z)); };
    for (const b of buildings) { if (b.style === STYLE.SHED && b.kind || b.w < 7 || b.d < 7) continue; const c = Math.cos(b.rot), q = Math.sin(b.rot), town = b.h > 9, n = town ? 1 + JR.int(3) : JR.chance(0.4) ? 1 : 0;
      for (let i = 0; i < n; i++) { const f = JR.int(3), u = JR.range(-0.42, 0.42), o = JR(), t = town ? (o < 0.2 ? 'ubox' : o < 0.36 ? 'ubox2' : o < 0.62 ? 'trash' : 'bags') : o < 0.7 ? 'trash' : 'bags', g = 0.46, [lx, lz, r] = f === 0 ? [b.w / 2 + g, u * b.d, Math.PI / 2] : f === 1 ? [-b.w / 2 - g, u * b.d, -Math.PI / 2] : [u * b.w, -b.d / 2 - g, Math.PI]; put(t, b.x + lx * c + lz * q, b.z - lx * q + lz * c, b.rot + r); } }
    for (let i = 5; i < crates.length; i += 7) { const a = JR() * 6.28; put(JR.chance(0.55) ? 'cases' : 'barrier', crates[i].x + Math.cos(a) * 9, crates[i].z + Math.sin(a) * 9, JR() * 6.28); } for (const id of spots.garage || []) { const d = buildings[id].door; put('cases', d.x - 3.5, d.z + 3.5, JR() * 6.28); } }
  return { nBase, H, occ, nodes, edges, buildings, props, barrels, parked: decor, crates, mills, lanterns, spots, at: net.at, ms: Date.now() - t0 };
}
