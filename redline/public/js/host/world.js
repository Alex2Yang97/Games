// 把一条赛道变成场景：路面、护栏、地形、植被、天空，以及按分屏裁剪用的分块
import * as THREE from 'three';
import { tex, mesh } from './assets.js';
import { G, dress, std, white } from './shade.js';
import { Bag, sweep, M4, hash, fbm, lerp, clamp, smooth } from './geo.js';
import { PLACES } from './places.js';
import { makeSky } from './sky.js';
import { buildCity } from './city.js';
import { buildHarbor } from './harbor.js';
import { trackside } from './trackside.js';
import { racingLine, lineSpeed } from '../sim/line.js';
const CH = 40; // 每块的采样数（约 80 米）

export async function buildWorld(renderer, T, onStep = () => {}) {
  T.line ??= racingLine(T); T.limit ??= lineSpeed(T); const P = PLACES[T.def.place], root = new THREE.Group(), kill = [], far = []; root.matrixAutoUpdate = false;
  const N = T.N, chunks = Math.ceil(N / CH), rnd = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(4711 + T.id.length * 97 + (T.def.mirrored ? 5 : 0));
  const x0 = Math.min(...T.x), x1 = Math.max(...T.x), z0 = Math.min(...T.z), z1 = Math.max(...T.z), y0 = Math.min(...T.y);
  G.uFogC.value.setRGB(...P.fog.color); G.uFogS.value.setRGB(...P.fog.sun); G.uFogP.value.set(P.fog.density, P.fog.falloff, y0 + P.fog.base, P.fog.max); G.uWet.value = P.wet; G.uLampK.value = P.lampK; G.uLamp.value = white; G.uBeamK.value = 0;
  const sky = await makeSky(renderer, P); G.uSunDir.value.copy(sky.dir); G.uSunCol.value.setRGB(...P.sun.color).multiplyScalar(P.sun.k); root.add(sky.dome); onStep(0.2);
  const add = (m, { dist = 0, cast = false, recv = true, order = 0 } = {}) => { m.castShadow = cast; m.receiveShadow = recv; m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = order; root.add(m); if (dist) far.push([m, dist]); return m; };
  const W = { T, P, root, add, kill, far, rnd, lamps: [], shade: [], heads: [], std, dress, chunks, CH };

  // ---- 离路最近的点：建表后可以查任意位置到路边的距离、路面高度 ----
  const near = new Map(), CELL = 60; for (let i = 0; i < N; i += 3) { const k = Math.floor(T.x[i] / CELL) + ',' + Math.floor(T.z[i] / CELL); if (!near.has(k)) near.set(k, []); near.get(k).push(i); }
  W.probe = (x, z, o = {}) => { // 返回 dist（到路肩外沿）、side、yr（附近路面高度的加权平均）、s
    let best = 1e12, bi = 0, wy = 0, ws = 0; const a = Math.floor(x / CELL), b = Math.floor(z / CELL); let found = false;
    for (let R = 1; R <= 14 && !found; R = R < 3 ? R + 1 : R * 2) for (let p = -R; p <= R; p++) for (let q = -R; q <= R; q++) { const L = near.get(a + p + ',' + (b + q)); if (!L) continue; found = true; }
    const scan = (i) => { const dx = x - T.x[i], dz = z - T.z[i], d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } const w = 1 / (d * d + 60); wy += T.y[i] * w; ws += w; };
    for (let R = 1; ; R++) { const L = []; for (let p = -R; p <= R; p++) for (let q = -R; q <= R; q++) { const c = near.get(a + p + ',' + (b + q)); if (c) L.push(...c); } if (L.length) { L.forEach(scan); if (Math.sqrt(best) < R * CELL || R > 3) break; } if (R > 3) { for (let i = 0; i < N; i += 9) scan(i); break; } }
    let d = Math.sqrt(best), side = 1, bs = 0; for (let w = -4; w <= 4; w++) { const i = (bi + w + N) % N, j = (i + 1) % N, ex = T.x[j] - T.x[i], ez = T.z[j] - T.z[i], t = clamp(((x - T.x[i]) * ex + (z - T.z[i]) * ez) / (ex * ex + ez * ez), 0, 1), rx = x - T.x[i] - ex * t, rz = z - T.z[i] - ez * t, r = Math.hypot(rx, rz); if (r <= d + 1e-6) { d = r; side = rx * -ez + rz * ex >= 0 ? 1 : -1; bs = i + t; } }
    o.d = d; o.dist = d - T.edge; o.side = side; o.yr = wy / ws; o.i = Math.floor(bs) % N; o.s = bs * T.step; return o;
  };

  await road(W); onStep(0.35);
  if (P.ground === 'concrete') { if (T.def.place === 'city') await buildCity(W); else await buildHarbor(W); } else { await land(W); await plants(W); }
  onStep(0.8); barriers(W); trackside(W); finishLine(W); if (P.sea !== undefined) sea(W);
  bakeLamps(W, x0, x1, z0, z1);

  const sun = new THREE.DirectionalLight(new THREE.Color(...P.sun.color), P.sun.k), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2 + 60; sun.position.set(cx, y0, cz).addScaledVector(sky.dir, 900); sun.target.position.set(cx, y0, cz); root.add(sun, sun.target);
  if (P.shadow) { sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 50, far: 2200 }); sun.shadow.bias = -0.0009; sun.shadow.normalBias = 1.1; sun.shadow.radius = 1.6; }
  sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  W.sky = sky; W.sun = sun;
  // 每个分屏画之前：太远的小东西不画
  const c = new THREE.Vector3(); W.focus = (cam, k = 1) => { /* k：分屏越多，路边小东西看得越近 */ for (const [m, d] of far) { if (!m.userData.c) { const b = m.isInstancedMesh ? (m.computeBoundingSphere(), m.boundingSphere) : (m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere)); m.userData.c = b.center.clone(); m.userData.r = b.radius; } m.visible = !cam || c.copy(m.userData.c).distanceTo(cam.position) - m.userData.r < (d < 480 ? d * k : d); } };
  W.dispose = () => { sky.dispose(); sun.shadow.map?.dispose(); root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); for (const m of [o.material, o.customDepthMaterial].flat()) m?.dispose?.(); }); kill.forEach((t) => t.dispose()); };
  return W;
}

// ---- 路面 ----
async function road(W) {
  const { T, P, add } = W, [c, n, cc, cn] = await Promise.all([tex('asphalt_02_c', { srgb: true }), tex('asphalt_02_n'), tex('concrete_wall_008_c', { srgb: true }), tex('concrete_wall_008_n')]);
  const two = T.lanes.some(([, d]) => d < 0), lanes = [...new Set(T.lanes.map(([d]) => d))].sort((a, b) => a - b), seams = lanes.slice(1).map((d, i) => (d + lanes[i]) / 2), city = P.ground === 'concrete', half = T.half.toFixed(2);
  const f = (v) => `(${v.toFixed(3)})`, line = (d, w) => `line(R.x,${f(d)},${f(w)})`, dash = (p, l) => `step(fract(R.y/${f(p)}),${f(l / p)})`;
  const marks = [line(-T.half + 0.35, 0.075), line(T.half - 0.35, 0.075)], yellow = []; for (const d of seams) if (two && Math.abs(d) < 0.2) yellow.push(line(d - 0.16, 0.06), line(d + 0.16, 0.06)); else marks.push(`${line(d, 0.07)}*${dash(city ? 9 : 12, city ? 3 : 4)}`);
  const mat = std({ map: c, roughness: 0.92, envMapIntensity: 1 }, {
    key: 'road', vis: true, lampY: 0, lampSpec: 0.0, uniforms: { nmap: { value: n }, cmap: { value: cc } }, head: `uniform sampler2D nmap,cmap;varying vec2 vR,vRub;float wetV=0.;float line(float x,float c,float w){float a=fwidth(x)*.75;return 1.-smoothstep(w-a*.5,w+a,abs(x-c));}`, vhead: 'attribute vec2 rub;varying vec2 vR,vRub;', vend: 'vR=uv;vRub=rub;',
    color: `vec2 R=vR;vec2 wq=vW.xz;vec4 N1=texture2D(uNoise,wq*.0131),N2=texture2D(uNoise,wq*.071);
vec3 A=texture2D(map,wq*.21).rgb,B=texture2D(map,wq.yx*.057+.37).rgb;vec3 base=mix(A,B,.35+.3*N1.r)*${city ? 'vec3(.62,.64,.70)' : 'vec3(.80,.79,.78)'};
float edge=abs(R.x)-${half};float lane=1.;
${lanes.map((d) => `{float t=abs(abs(R.x-${f(d)})-.82);lane-=.20*(1.-smoothstep(.12,.5,t))*(.6+.8*N1.g);}`).join('')}
base*=lane*(.80+.42*N1.r);{float rx=(abs(R.x-vRub.x)-.78)/.36;base*=1.-exp(-rx*rx)*(.13+.42*vRub.y)*(.45+.75*N1.g);} // 赛车线上磨出来的胶印，刹车区更深
float patchV=step(.63,texture2D(uNoise,vec2(R.x*.012+3.,floor(R.y/23.)*.137)).g)*step(abs(R.x-3.*sin(floor(R.y/23.)*7.)),1.7);base=mix(base,base*.72,patchV);
float crack=1.-smoothstep(.0,.018,abs(N2.g-.5+(N1.b-.5)*.2));base*=1.-.35*crack*step(.52,N1.g);
vec3 K=texture2D(cmap,vec2(R.y,R.x)*.23).rgb*${city ? '.75' : '1.'};float sh=smoothstep(-.02,.06,edge);base=mix(base,${city ? 'K*vec3(.72,.74,.78)' : 'mix(base*1.12,K*vec3(.80,.70,.58),.45)'},sh);
float wear=smoothstep(.30,.62,N2.r*.65+N1.b*.35+.12);float wm=clamp(${marks.join('+')},0.,1.)*mix(.55,1.,wear)*(1.-sh);base=mix(base,vec3(.68,.68,.66),wm*.9);
${yellow.length ? `float ym=clamp(${yellow.join('+')},0.,1.)*mix(.6,1.,wear);base=mix(base,vec3(.70,.40,.05),ym*.9);` : ''}
diffuseColor.rgb=base;
if(uWet>0.){float pud=smoothstep(.44,.66,N1.r*.62+N2.g*.38+(abs(R.x)/${half})*.10-lane*.06);wetV=uWet*mix(.42,1.,pud)*ambientDry(vW);diffuseColor.rgb*=mix(1.,.42,wetV);}`,
    rough: 'float tr=texture2D(nmap,vW.xz*.21).b;roughnessFactor=mix(.62+tr*.4,.07,wetV);',
    normal: 'vec3 tn=texture2D(nmap,vW.xz*.21).xyz*2.-1.;normal=normalize(normal+mat3(viewMatrix)*vec3(tn.x,0.,-tn.y)*mix(.55,.05,wetV));',
    mask: '1.-.5*wetV',
  });
  const old = mat.onBeforeCompile; mat.onBeforeCompile = (s) => { old(s); s.fragmentShader = s.fragmentShader.replace('float wetV=0.;', 'float wetV=0.;float ambientDry(vec3 w){return smoothstep(.12,.6,texture2D(uLamp,(w.xz-uRect.xy)*uRect.zw).a);}'); };
  const H = T.half, E = T.edge + 0.05, cols = [-E, -H, -H / 2, 0, H / 2, H, E], o = {};
  for (let k = 0; k < W.chunks; k++) { const b = new Bag(['rub']), i0 = k * CH, i1 = Math.min(T.N, i0 + CH); let prev = -1; for (let i = i0; i <= i1; i++) { T.at(i * T.step, o); { let a = 0; for (let w = -6; w <= 6; w++) a += clamp((T.limit[(i + w + T.N) % T.N] - T.limit[(i + w + 1 + T.N) % T.N]) * 1.6, 0, 1); b.ex.rub = [T.line.d[i % T.N], a / 13]; } const sl = -o.slope, nl = Math.hypot(sl, 1), base = b.count; for (const d of cols) b.v(o.x + o.nx * d, o.y - d * o.bank, o.z + o.nz * d, (o.tx * sl + o.nx * o.bank) / nl, 1 / nl, (o.tz * sl + o.nz * o.bank) / nl, d, i * T.step); if (prev >= 0) for (let q = 0; q + 1 < cols.length; q++) b.quad(prev + q, prev + q + 1, base + q + 1, base + q); prev = base; } add(new THREE.Mesh(b.build(), mat), { order: 1 }); }
}
function finishLine(W) { // 终点：棋盘格与龙门架
  const { T, add } = W, o = T.at(0), c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d'); for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) { const v = (i + j) % 2 ? 215 - Math.random() * 40 : 18; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i, j, 1, 1); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; W.kill.push(t);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(T.half * 2, T.half / 4).rotateX(-Math.PI / 2), std({ map: t, roughness: 0.7, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, { key: 'fin', vis: true })); m.position.set(o.x, o.y + 0.015, o.z); m.rotation.y = Math.atan2(o.tx, o.tz); add(m, { order: 2, dist: 200 });
  const b = new Bag(), yaw = Math.atan2(o.tx, o.tz), E = T.edge + 0.5, at = (d, y, f = 0) => [o.x + o.nx * d + o.tx * f, o.y + y, o.z + o.nz * d + o.tz * f]; for (const q of [-E, E]) for (const f of [-0.35, 0.35]) b.tube(at(q, 0, f), at(q, 7.4, f), 0.09, 0.09, 6); for (const y of [6, 7.4]) for (const f of [-0.35, 0.35]) b.tube(at(-E, y, f), at(E, y, f), 0.07, 0.07, 6); for (let d = -E, k = 0; d < E - 0.5; d += 1.2, k++) for (const f of [-0.35, 0.35]) b.tube(at(d, k % 2 ? 7.4 : 6, f), at(Math.min(E, d + 1.2), k % 2 ? 6 : 7.4, f), 0.03, 0.03, 4); add(new THREE.Mesh(b.build(), std({ color: '#3a3d42', metalness: 0.7, roughness: 0.45 }, { key: 'truss' })), { cast: true, dist: 600 });
  const s = document.createElement('canvas'); s.width = 1024; s.height = 96; const q = s.getContext('2d'); q.fillStyle = '#0b0d10'; q.fillRect(0, 0, 1024, 96); q.fillStyle = '#ff3b1f'; q.fillRect(0, 86, 1024, 10); q.font = 'italic 900 66px "Avenir Next Condensed","Arial Narrow",sans-serif'; q.fillStyle = '#fff'; q.textBaseline = 'middle'; q.fillText('REDLINE', 40, 46); q.textAlign = 'right'; q.font = '800 46px "PingFang SC","Noto Sans SC",sans-serif'; q.fillText('起点 / 终点', 984, 46); const st = new THREE.CanvasTexture(s); st.colorSpace = THREE.SRGBColorSpace; W.kill.push(st);
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(E * 2 - 1, (E * 2 - 1) * 96 / 1024), std({ map: st, emissiveMap: st, emissive: '#ffffff', emissiveIntensity: W.P.lampK ? 1.6 : 0.35, roughness: 0.5, side: THREE.DoubleSide }, { key: 'sign' })); sg.position.set(o.x - o.tx * 0.45, o.y + 6.7, o.z - o.tz * 0.45); sg.rotation.y = yaw + Math.PI; add(sg, { dist: 700 });
}

// ---- 护栏：波形梁 / 混凝土隔离墩 / 桥栏 ----
function barriers(W) {
  const { T, P, add } = W, E = T.edge + 0.02, metal = std({ color: '#9aa0a4', metalness: 0.85, roughness: 0.42 }, { key: 'rail', vis: true, color: 'float q=texture2D(uNoise,vW.xz*.11+vW.y*.3).r;diffuseColor.rgb*=.62+.5*q;', rough: 'roughnessFactor+=q*.22-.05;' }), post = std({ color: '#5d6063', metalness: 0.6, roughness: 0.6 }, { key: 'post', vis: true });
  const conc = W.conc || concrete(); const rail = [[0, 0.42], [0.05, 0.46], [0.0, 0.52], [0.0, 0.56], [0.05, 0.6], [0.0, 0.66], [0, 0.74]], jersey = [[0, 0], [0.02, 0.1], [0.2, 0.34], [0.27, 0.86], [0.45, 0.86], [0.5, 0.0]], para = [[0, 0], [0.05, 0.95], [0.4, 0.95], [0.45, -1.3]];
  const kind = (i, side) => (T.tunnel[i] ? 'none' : T.bridge[i] ? 'parapet' : P.barrier[side > 0 ? 1 : 0]);
  for (let k = 0; k < W.chunks; k++) for (const side of [-1, 1]) {
    const i0 = k * CH, i1 = Math.min(T.N, i0 + CH), bags = { rail: new Bag(), conc: new Bag(), post: new Bag() }; let a = i0;
    while (a < i1) { const t = kind(a, side); let b = a; while (b < i1 && kind(b, side) === t) b++; const put = (bag, pr) => { const q = pr.map(([d, h]) => [side * (E + d), h]); if (side < 0) q.reverse(); sweep(bag, T, a, b, q, { stride: 2, uvs: 0.35, flip: false }); }; if (t === 'rail') { put(bags.rail, rail); const o = {}; for (let i = a; i < b; i += 2) { T.at(i * T.step, o); const d = side * (E + 0.16); bags.post.box(o.x + o.nx * d, o.y - d * o.bank - 0.4, o.z + o.nz * d, 0.12, 1.12, 0.16, Math.atan2(o.tx, o.tz)); } } else if (t === 'jersey') put(bags.conc, jersey); else if (t === 'parapet') put(bags.conc, para); a = b; }
    if (bags.rail.count) { metal.side = THREE.DoubleSide; add(new THREE.Mesh(bags.rail.build(), metal), { cast: true, dist: 700 }); } if (bags.post.count) add(new THREE.Mesh(bags.post.build(), post), { dist: 170 }); if (bags.conc.count) add(new THREE.Mesh(bags.conc.build(), conc), { cast: true, dist: 900 });
  }
}
let concM = null;
export function concrete(tint = '#8f9196') { const m = std({ color: tint, roughness: 0.86 }, { key: 'conc', vis: true, uniforms: { cmap: { value: null }, cn: { value: null } }, head: 'uniform sampler2D cmap,cn;', color: `vec3 an=abs(inverseTransformDirection(normalize(vNormal),viewMatrix));vec2 cq=an.y>.7?vW.xz:(an.x>an.z?vW.zy:vW.xy);vec3 cc=texture2D(cmap,cq*.21).rgb;float dirt=texture2D(uNoise,cq*vec2(.13,.05)).r;diffuseColor.rgb*=cc*1.35*(.62+.6*dirt);`, normal: 'vec2 cb=texture2D(cn,cq*.21).xy*2.-1.;normal=normalize(normal+vec3(cb,0.)*.35);' }); const old = m.onBeforeCompile; m.onBeforeCompile = (s) => { old(s); s.uniforms.cmap = { value: concM?.[0] || null }; s.uniforms.cn = { value: concM?.[1] || null }; }; return m; }
export const loadConcrete = async () => { concM ??= await Promise.all([tex('concrete_wall_008_c', { srgb: true }), tex('concrete_wall_008_n')]); };

// ---- 自然地形 ----
const TERRAIN = {
  coast(W, x, z, q) { const e = Math.max(0, q.dist), n = fbm(x * 0.011, z * 0.011), f = fbm(x * 0.05 + 7, z * 0.05, 3); if (q.side < 0) { const drop = q.yr + 7; return q.yr - smooth(1.5 + n * 5, 20 + n * 34, e) * drop - e * 0.03 + (f - 0.5) * smooth(2, 12, e) * 7; } const rise = smooth(1.5, 16, e) * (3 + 15 * smooth(0.4, 0.68, n)) + smooth(10, 190, e) * (26 + 55 * n) + (f - 0.5) * smooth(2, 20, e) * 5; return q.yr + rise; },
  alpine(W, x, z, q) { const e = Math.max(0, q.dist), n = fbm(x * 0.008 + 3, z * 0.008), f = fbm(x * 0.045, z * 0.045, 3), up = q.side > 0 ? 1 : -1, tilt = clamp((fbm(x * 0.004 + 9, z * 0.004 + 2, 2) - 0.5) * 5 + up * 0.35, -1, 1); return q.yr + smooth(1, 26, e) * (tilt > 0 ? tilt * 11 : tilt * 8) + smooth(20, 240, e) * (n * 70 - 12) + smooth(160, 460, e) * 120 * n + (f - 0.5) * smooth(1.5, 14, e) * 4.5 - smooth(0, 2, e) * 0.25; },
  canyon(W, x, z, q) { const e = Math.max(0, q.dist), n = fbm(x * 0.0052 + 4, z * 0.0052 + 1), f = fbm(x * 0.03, z * 0.03, 3); let m = smooth(0.47, 0.66, n + (q.side > 0 ? 0.02 : -0.02)) * smooth(9, 60, e); const st = m * 4, k = Math.floor(st), t = st - k; m = (k + smooth(0.0, 0.42, t)) / 4; const wall = smooth(0.52, 0.62, fbm(x * 0.012 + 31, z * 0.012, 3)) * smooth(2.5, 9, e) * (1 - smooth(22, 48, e)); return q.yr - smooth(0, 3, e) * 0.35 + m * (58 + 34 * f) + wall * (6 + 9 * f) + (f - 0.5) * smooth(3, 18, e) * 5 + smooth(250, 600, e) * 26 * n; },
};
async function land(W) {
  const { T, P, add } = W, H = (W.H = (x, z, q) => TERRAIN[T.def.place](W, x, z, q)), kind = P.ground, set = { grass: ['leafy_grass', 'cliff_side', 'forrest_ground_01'], forest: ['forrest_ground_01', 'rock_face_03', 'leafy_grass'], sand: ['red_sand', 'cliff_side', 'red_sand'] }[kind];
  const [a, an, r, rn, b] = await Promise.all([tex(set[0] + '_c', { srgb: true }), tex(set[0] + '_n'), tex(set[1] + '_c', { srgb: true }), tex(set[1] + '_n'), tex(set[2] + '_c', { srgb: true })]);
  const tone = { grass: ['vec3(1.25,1.12,.62)', 'vec3(.80,.80,.78)', 'vec3(1.1,.95,.7)'], forest: ['vec3(.72,.68,.56)', 'vec3(.55,.57,.55)', 'vec3(.46,.56,.30)'], sand: ['vec3(1.02,.78,.60)', 'vec3(1.12,.74,.54)', 'vec3(.95,.66,.46)'] }[kind];
  const mat = std({ map: a, roughness: 1 }, { key: 'land' + kind, vis: true, uniforms: { an: { value: an }, rc: { value: r }, rn: { value: rn }, bc: { value: b } }, head: 'uniform sampler2D an,rc,rn,bc;float rockV=0.;vec3 tri(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z;}',
    color: `vec3 gN=inverseTransformDirection(normalize(vNormal),viewMatrix);vec3 tw=pow(abs(gN),vec3(5.));tw/=tw.x+tw.y+tw.z;vec4 M1=texture2D(uNoise,vW.xz*.0043),M2=texture2D(uNoise,vW.xz*.031);
rockV=smoothstep(${kind === 'forest' ? '.80,.66' : '.86,.72'},gN.y+(M2.r-.5)*.22);vec3 ga=mix(texture2D(map,vW.xz*.24).rgb,texture2D(map,vW.zx*.043).rgb,.45)*${tone[0]},gb=mix(texture2D(bc,vW.xz*.20+.5).rgb,texture2D(bc,vW.zx*.05).rgb,.4)*${tone[2]};
vec3 gc=mix(ga,gb,smoothstep(.42,.6,M1.g*.6+M2.g*.4));const vec3 LU=vec3(.3,.59,.11);vec3 rk=tri(rc,vW*.075,tw)*(.35+dot(tri(rc,vW*.23+.3,tw),LU)*2.3)*(.45+dot(tri(rc,vW*.017+.6,tw),LU)*2.)*${tone[1]};${kind === 'sand' ? 'float band=texture2D(uNoise,vec2(vW.y*.045+M1.r*.35,.3)).r;rk*=mix(vec3(.62,.46,.40),vec3(1.25,1.02,.86),smoothstep(.3,.7,band));' : ''}
diffuseColor.rgb=mix(gc,rk,rockV)*(.72+.56*M1.r);${P.wet ? 'diffuseColor.rgb*=.78;' : ''}`,
    normal: 'vec3 gt=texture2D(an,vW.xz*.24).xyz*2.-1.;vec3 rt3=(texture2D(rn,vW.zy*.075).xyz+texture2D(rn,vW.zy*.23+.3).xyz-1.)*tw.x+(texture2D(rn,vW.xy*.075).xyz+texture2D(rn,vW.xy*.23+.3).xyz-1.)*tw.z+(texture2D(rn,vW.xz*.075).xyz*2.-1.)*tw.y;vec3 bump=mix(vec3(gt.x,0.,-gt.y),vec3(rt3.x*(tw.z+tw.y),rt3.y*(1.-tw.y),rt3.x*tw.x-rt3.y*tw.y),rockV);normal=normalize(normal+mat3(viewMatrix)*bump*mix(.55,.9,rockV));', rough: `roughnessFactor=mix(.95,.82,rockV)${P.wet ? '*.86' : ''};` }); W.landM = mat;
  // 路旁条带：跟着路走，近处足够细
  const cols = [0, 1.2, 3, 5.5, 9, 14, 21, 30, 40], o = {}, q = {}, lay = { 1: [], '-1': [] }; const HH = (x, z, i) => { W.probe(x, z, q); return q.dist < 0.3 ? T.y[i] - 0.05 : H(x, z, q); };
  for (let k = 0; k < W.chunks; k++) for (const side of [-1, 1]) {
    const i0 = k * CH, i1 = Math.min(T.N, i0 + CH), rows = [], b2 = new Bag(); for (let i = i0 - 2; i <= i1 + 2; i += 2) { const s = i * T.step; T.at(s, o); rows.push(cols.map((e) => { const d = side * (T.edge + e), x = o.x + o.nx * d, z = o.z + o.nz * d, yb = o.y - side * T.edge * o.bank; if (e === 0) return [x, yb - 0.03, z]; W.probe(x, z, q); const cap = T.tunnel[((i % T.N) + T.N) % T.N] ? 1 : 0; return [x, lerp(yb - 0.03, H(x, z, q), smooth(0, 4, e)) + cap * smooth(1, 9, e) * 15, z]; })); }
    for (let r1 = 1; r1 < rows.length - 1; r1++) lay[side][((i0 - 2 + r1 * 2) % T.N) >> 1] = rows[r1].map((p) => p[1]); const nr = rows.length; for (let r1 = 1; r1 < nr - 1; r1++) for (let c1 = 0; c1 < cols.length; c1++) { const p = rows[r1][c1], u = rows[r1 + 1][c1], d = rows[r1 - 1][c1], l = rows[r1][Math.max(0, c1 - 1)], g = rows[r1][Math.min(cols.length - 1, c1 + 1)], ax = u[0] - d[0], ay = u[1] - d[1], az = u[2] - d[2], bx = g[0] - l[0], by = g[1] - l[1], bz = g[2] - l[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) || 1; b2.v(p[0], p[1] - (c1 === cols.length - 1 ? 1.2 : 0), p[2], nx / L, ny / L, nz / L, 0, 0); }
    const w = cols.length; for (let r1 = 0; r1 < nr - 3; r1++) for (let c1 = 0; c1 + 1 < w; c1++) { const A = r1 * w + c1; if (side > 0) b2.quad(A, A + 1, A + w + 1, A + w); else b2.quad(A, A + w, A + w + 1, A + 1); } add(new THREE.Mesh(b2.build(), mat), { order: 3, cast: true });
  }
  // 大地形网格，路边压低，藏在条带下面
  const pad = 520, x0 = Math.min(...T.x) - pad, z0 = Math.min(...T.z) - pad, X = Math.max(...T.x) + pad - x0, Z = Math.max(...T.z) + pad - z0, cs = 11, nx = Math.ceil(X / cs), nz = Math.ceil(Z / cs), hs = new Float32Array((nx + 1) * (nz + 1)), low = new Uint8Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * cs, z = z0 + j * cs; W.probe(x, z, q); let y = H(x, z, q); const near2 = 1 - smooth(24, 36, q.dist); y -= near2 * (2.5 + (q.dist < 2 ? 3 : 0)); if (T.tunnel[q.i] && q.dist < 40) y += 14 * smooth(6, 20, q.dist) * near2; low[j * (nx + 1) + i] = q.dist < -T.edge * 0 && q.dist < 8 ? 1 : 0; hs[j * (nx + 1) + i] = y; }
  const TL = 24, at = (i, j) => hs[clamp(j, 0, nz) * (nx + 1) + clamp(i, 0, nx)]; for (let tj = 0; tj < nz; tj += TL) for (let ti = 0; ti < nx; ti += TL) { const b3 = new Bag(), ie = Math.min(nx, ti + TL), je = Math.min(nz, tj + TL), w = ie - ti + 1; for (let j = tj; j <= je; j++) for (let i = ti; i <= ie; i++) { const dx = (at(i - 1, j) - at(i + 1, j)) / (2 * cs), dz = (at(i, j - 1) - at(i, j + 1)) / (2 * cs), l = Math.hypot(dx, 1, dz); b3.v(x0 + i * cs, at(i, j), z0 + j * cs, dx / l, 1 / l, dz / l); } for (let j = 0; j < je - tj; j++) for (let i = 0; i < ie - ti; i++) { const A = j * w + i; if (low[(tj + j) * (nx + 1) + ti + i] && low[(tj + j + 1) * (nx + 1) + ti + i + 1]) continue; b3.quad(A, A + w, A + w + 1, A + 1); } if (b3.i.length) add(new THREE.Mesh(b3.build(), mat), { order: 4, cast: true }); }
  // 摆放植被要用网格的实际高度，不能用公式高度，否则会悬空或埋进土里
  W.heightAt = (x, z) => { W.probe(x, z, q); const e = q.dist; if (e < 37) { const L = lay[q.side], R = L.length, f = q.s / T.step / 2, r = Math.floor(f), u = f - r, A = L[r % R], B = L[(r + 1) % R]; let c = 0; while (c < cols.length - 2 && cols[c + 1] < e) c++; const v = clamp((e - cols[c]) / (cols[c + 1] - cols[c]), 0, 1); if (A && B) return lerp(lerp(A[c], A[c + 1], v), lerp(B[c], B[c + 1], v), u); } const fx = clamp((x - x0) / cs, 0, nx - 1e-3), fz = clamp((z - z0) / cs, 0, nz - 1e-3), i = Math.floor(fx), j = Math.floor(fz); return lerp(lerp(at(i, j), at(i + 1, j), fx - i), lerp(at(i, j + 1), at(i + 1, j + 1), fx - i), fz - j); };
  tunnels(W, mat);
}
// 山体隧道：拱形内壁、灯带、洞口
export function tunnels(W, capMat) {
  const { T, add } = W, E = T.edge + 0.3, runs = []; for (let i = 0; i < T.N; i++) if (T.tunnel[i] && !T.tunnel[(i + T.N - 1) % T.N]) { let j = i; while (T.tunnel[(j + 1) % T.N] && j - i < T.N) j++; runs.push([i, j]); } if (!runs.length) return; W.tunnelRuns = runs;
  const inner = [], n = 14; for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI; inner.push([-Math.cos(a) * E, k === 0 || k === n ? 0 : 1.6 + Math.sin(a) * 5.4]); } const wall = concrete('#8a8a86'), strip = std({ color: '#111', emissive: new THREE.Color(1, 0.72, 0.4), emissiveIntensity: 9 }, { key: 'strip' });
  for (const [a, b] of runs) { const o = {};
    for (let i = a; i < b; i += 40) { const e = Math.min(b, i + 40), g = new Bag(), l = new Bag(); sweep(g, T, i, e, inner, { stride: 2, uvs: 1, flip: true }); add(new THREE.Mesh(g.build(), wall), { cast: true }); for (let j = i; j < e; j += 5) { T.at(j * T.step, o); for (const s of [-1, 1]) { const d = s * E * 0.62, x = o.x + o.nx * d, z = o.z + o.nz * d; l.box(x, o.y + 5.55 - d * o.bank, z, 0.28, 0.09, 3.4, Math.atan2(o.tx, o.tz), { bottom: true }); } W.lamps.push({ x: o.x, y: o.y + 5.4, z: o.z, r: 21, c: [1, 0.72, 0.42], k: 0.42 }); } add(new THREE.Mesh(l.build(), strip), { dist: 500 }); }
    for (let i = a; i <= b; i += 3) { T.at(i * T.step, o); W.shade.push({ x: o.x, z: o.z, r: E + 4, k: 0.985 }); }
    // 洞口与顶部覆土
    const cap = new Bag(), C = [[-E - 9, 8.6], [-E - 4, 9.6], [-E * 0.5, 10.2], [0, 10.6], [E * 0.5, 10.2], [E + 4, 9.6], [E + 9, 8.6]]; sweep(cap, T, a, b, C, { stride: 2 }); if (capMat) add(new THREE.Mesh(cap.build(), capMat), { cast: true });
    for (const [i, f] of [[a, -1], [b, 1]]) { T.at(i * T.step, o); const g = new Bag(), Q = (d, h, z = 0) => [o.x + o.nx * d + o.tx * (f * 0.8 + z), o.y + h - d * o.bank, o.z + o.nz * d + o.tz * (f * 0.8 + z)], top = 11.4, X = E + 9; const F = (p, q, r, s) => (f < 0 ? g.face(p, q, r, s) : g.face(q, p, s, r)); for (let k = 0; k < n; k++) { const [d0, h0] = inner[k], [d1, h1] = inner[k + 1]; F(Q(d1, h1), Q(d0, h0), Q(d0, top), Q(d1, top)); g.face(Q(d0, h0), Q(d1, h1), Q(d1, h1, -f * 1.2), Q(d0, h0, -f * 1.2)); g.face(Q(d1, h1), Q(d0, h0), Q(d0, h0, -f * 1.2), Q(d1, h1, -f * 1.2)); } for (const s of [-1, 1]) F(s > 0 ? Q(X, -2) : Q(-E, -2), s > 0 ? Q(E, -2) : Q(-X, -2), s > 0 ? Q(E, top) : Q(-X, top), s > 0 ? Q(X, top) : Q(-E, top)); F(Q(X, top), Q(-X, top), Q(-X, top + 0.9), Q(X, top + 0.9)); add(new THREE.Mesh(g.build(), concrete('#9b9892')), { cast: true }); }
  }
}

// ---- 植被：实拍树的四向贴片，加上灌木与岩石 ----
async function plants(W) {
  const { T, P, add, rnd } = W, sunny = P.sun.k > 3;
  const scatter = (n, lo, hi, make, pow = 1.7, cell = 130) => { const by = new Map(), o = {}, q = {}; for (let k = 0; k < n; k++) { const i = Math.floor(rnd() * T.N), side = rnd() < 0.5 ? -1 : 1, e = lo + Math.pow(rnd(), pow) * (hi - lo); T.at(i * T.step, o); const d = side * (T.edge + e), x = o.x + o.nx * d + (rnd() - 0.5) * 3, z = o.z + o.nz * d + (rnd() - 0.5) * 3; W.probe(x, z, q); if (q.dist < lo * 0.8) continue; if (T.tunnel[q.i] && q.dist < 6) continue; const y = W.heightAt(x, z), sl = Math.hypot(W.heightAt(x + 1.5, z) - y, W.heightAt(x, z + 1.5) - y) / 1.5; const r = make(x, y, z, sl, q.dist, q); if (!r) continue; const key = r.type + '|' + Math.floor(x / cell) + ',' + Math.floor(z / cell); if (!by.has(key)) by.set(key, []); by.get(key).push(r.m); } return by; };
  if (P.trees) {
    const [lo, hi] = P.trees.size, fir = T.def.place === 'alpine', info = { fir_sapling_medium_a: 8.91, fir_sapling_medium_b: 7.83, island_tree_02: 6.03, tree_small_02: 5.94 }, mats = {};
    for (const id of P.trees.list) mats[id] = await impostor(id, info[id], sunny);
    const by = scatter(P.trees.n, P.trees.min, P.trees.max, (x, y, z, sl, e) => { if (sl > 1.15 || (P.sea !== undefined && y < 3)) return null; const c = fbm(x * 0.02 + 40, z * 0.02, 3); if (c < (fir ? 0.4 : 0.47) && e > 8) return null; const s = lerp(lo, hi, rnd()) * (e < 7 ? 0.72 : 1), type = P.trees.list[rnd() < 0.55 ? 0 : 1]; W.shade.push({ x, z, r: s * info[type] * 0.33, k: fir ? 0.4 : 0.32 }); return { type, m: M4(x, y - 0.25, z, rnd() * 6.28, s) }; }, fir ? 1.25 : 1.5);
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); for (const [k, list] of by) { const id = k.split('|')[0], { mat, depth } = mats[id], m = new THREE.InstancedMesh(quad, mat, list.length); list.forEach((q, i) => m.setMatrixAt(i, q)); m.customDepthMaterial = depth; m.computeBoundingSphere(); const w = info[id] * hi; m.boundingSphere.radius += w; add(m, { cast: true, order: 5, dist: fir ? 420 : 900 }); }
  }
  const [s2, s2c, s2n, s3, s3c, s3n, bo, boc, bon, rf, rfc, rfn] = await Promise.all([mesh('shrub_02'), tex('shrub_02_c', { srgb: true, repeat: false }), tex('shrub_02_n', { repeat: false }), mesh('shrub_03'), tex('shrub_03_c', { srgb: true, repeat: false }), tex('shrub_03_n', { repeat: false }), mesh('namaqualand_boulder_02'), tex('namaqualand_boulder_02_c', { srgb: true }), tex('namaqualand_boulder_02_n'), mesh('rock_face_01'), tex('rock_face_01_c', { srgb: true }), tex('rock_face_01_n')]);
  const center = (lod) => (g) => { const h = g[lod].clone(); h.computeBoundingBox(); const b = h.boundingBox; h.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); h.computeBoundingSphere(); return h; };
  const dry = P.shrubs.dry, leaf = (c, n, tint) => std({ map: c, color: tint, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.95 }, { key: 'leaf', vis: false, uniforms: { an: { value: n } }, normal: 'normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),.55));', emit: sunny ? 'totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*.05;' : '' });
  const kinds = {}; for (const [k, v] of Object.entries(s2)) if (k !== 'meta') kinds['b' + k.slice(-1)] = [center(1)(v), leaf(s2c, s2n, dry ? '#d9b98a' : '#c8d49a'), 150]; for (const [k, v] of Object.entries(s3)) if (k !== 'meta') kinds['s' + k.slice(-1)] = [center(1)(v), leaf(s3c, s3n, dry ? '#d8b27a' : '#b9cf8c'), 95];
  const put = (by, table, cast) => { for (const [k, list] of by) { const [g, mat, dist] = table[k.split('|')[0]], m = new THREE.InstancedMesh(g, mat, list.length); list.forEach((q, i) => m.setMatrixAt(i, q)); m.computeBoundingSphere(); add(m, { cast, dist, order: 2 }); } };
  put(scatter(P.shrubs.n, 0.9, 42, (x, y, z, sl, e) => { if (sl > 0.95 || (P.sea !== undefined && y < 2)) return null; const big = rnd() < (e < 2.5 ? 0.12 : 0.5); return { type: (big ? 'b' : 's') + 'abcd'[big ? Math.floor(rnd() * 3) : Math.floor(rnd() * 2)], m: M4(x, y - 0.05, z, rnd() * 6.28, big ? 0.8 + rnd() * 1.0 : 1.8 + rnd() * 2) }; }, 1.9, 190), kinds, false);
  await tufts(W, scatter);
  const stone = (c, n, tint) => std({ map: c, color: tint, roughness: 0.95 }, { key: 'stone', vis: true, uniforms: { an: { value: n } }, head: 'uniform sampler2D an;', color: 'diffuseColor.rgb*=.75+.5*texture2D(uNoise,vW.xz*.09).r;', normal: 'vec3 bt=texture2D(an,vMapUv).xyz*2.-1.;normal=normalize(normal+vec3(bt.xy,0.)*.7);' }), red = P.rocks.red;
  const rocks = { rock: [center(0)(bo.boulder_02), stone(boc, bon, red ? '#e08a5a' : '#b9b5ad'), 420], face: [center(0)(rf.rock_face_01), stone(rfc, rfn, red ? '#f0905c' : '#a8a49c'), 700] };
  put(scatter(P.rocks.n, 2.2, 60, (x, y, z, sl, e) => { if (sl > 1.05) return null; const f = sl > 0.45 && e > 4 && rnd() < 0.5, s = f ? 1 + rnd() * 1.5 : (0.35 + rnd() * rnd() * (e > 8 ? 2.8 : 1.1)) * (1 - sl * 0.4); if (rocks[f ? 'face' : 'rock'][0].boundingSphere.radius * s > e - 0.3) return null; /* 大石头不能伸到护栏里面 */ return { type: f ? 'face' : 'rock', m: M4(x, y - s * (f ? 0.5 + sl * 2 : 0.18 + sl * 0.9), /* 顺坡埋进去，外侧才不会悬空 */ z, rnd() * 6.28, s, s * (0.8 + rnd() * 0.5), s) }; }, 1.6), rocks, true);
}
// 路边草丛：现画的草叶贴图，十字交叉的面片，随风轻摆
async function tufts(W, scatter) {
  const { P, add, rnd } = W, g = P.grass; if (!g) return; const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'), col = (t, k) => { const a = g.lo, b = g.hi; return `rgb(${[0, 1, 2].map((q) => Math.round((a[q] + (b[q] - a[q]) * t) * k)).join()})`; }; x.fillStyle = col(0.5, 0.9).replace('rgb', 'rgba').replace(')', ',0.004)'); x.fillRect(0, 0, 512, 256); x.lineCap = 'round';
  for (let i = 0; i < 190; i++) { const u = rnd(), v = rnd(), X = 256 + (u + v - 1) * 215, h = (90 + rnd() * 150) * (1 - Math.abs(u + v - 1) * 0.55), lean = (rnd() - 0.5) * 110 + (u + v - 1) * 70, k = 0.62 + rnd() * 0.6, gr = x.createLinearGradient(0, 256, 0, 256 - h); gr.addColorStop(0, col(0, k * 0.55)); gr.addColorStop(0.5, col(0.5, k)); gr.addColorStop(1, col(1, k)); x.fillStyle = gr; const w = 2.5 + rnd() * 2.5; x.beginPath(); x.moveTo(X - w, 258); x.quadraticCurveTo(X + lean * 0.25 - w * 0.6, 256 - h * 0.6, X + lean, 256 - h); x.quadraticCurveTo(X + lean * 0.25 + w * 0.6, 256 - h * 0.6, X + w, 258); x.fill(); if (g.seed && rnd() < 0.25) { x.beginPath(); x.ellipse(X + lean, 256 - h, 3.5, 11, lean * 0.006, 0, 7); x.fill(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; W.kill.push(t); const b = new Bag(); for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI + 0.2, sx = Math.cos(a) * 0.62, sz = Math.sin(a) * 0.62; const o = b.count; b.v(-sx, 0, -sz, 0, 1, 0, 0, 0); b.v(sx, 0, sz, 0, 1, 0, 1, 0); b.v(sx, 0.62, sz, 0, 1, 0, 1, 1); b.v(-sx, 0.62, -sz, 0, 1, 0, 0, 1); b.quad(o, o + 1, o + 2, o + 3); }
  const m = std({ map: t, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.8 }, { key: 'tuft', vis: true, vert: 'vec3 tc=instanceMatrix[3].xyz;transformed.xz+=vec2(sin(uTime*1.7+tc.x*.35+tc.z*.2),cos(uTime*1.3+tc.z*.4))*.05*uv.y*uv.y;', color: 'float ta=(diffuseColor.a-.42)/.3+.5;if(ta<.08)discard;diffuseColor.a=clamp(ta,0.,1.);diffuseColor.rgb*=(.55+.6*vMapUv.y)*(.75+.5*texture2D(uNoise,vW.xz*.03).r);', normal: 'normal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));', emit: P.sun.k > 3 ? 'totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*.018*vMapUv.y*(1.+3.*pow(max(dot(normalize(vW-cameraPosition),uSunDir),0.),3.));' : '' }); m.alphaToCoverage = true;
  const by = scatter(g.n, 0.35, 26, (X, y, z, sl, e) => { if (sl > 1 || (P.sea !== undefined && y < 2)) return null; const c2 = fbm(X * 0.045 + 90, z * 0.045, 3); if (c2 < (g.cover ?? 0.42) && rnd() > 0.12) return null; const s = g.s * (0.6 + rnd() * 0.8); return { type: 't', m: M4(X, y - 0.06, z, rnd() * 6.28, s * (0.9 + rnd() * 0.4), s) }; }, 2.1, 100); const geo = b.build();
  for (const list of by.values()) { const q = new THREE.InstancedMesh(geo, m, list.length); list.forEach((M, i) => q.setMatrixAt(i, M)); q.computeBoundingSphere(); add(q, { dist: 78, order: 5 }); }
}
async function impostor(id, w, sunny) {
  const [c, n] = await Promise.all([tex(id + '_c', { srgb: true, repeat: false }), tex(id + '_n', { repeat: false })]);
  const vert = (dir) => `{vec3 iC=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;vec3 iX=instanceMatrix[0].xyz;float th=atan(-iX.z,iX.x);vec3 to=${dir};float ph=atan(to.x,to.z);float a=ph-th;transformed=vec3(cos(a)*position.x,position.y,-sin(a)*position.x)*${w.toFixed(3)};vQ=vec2(position.x+.5,position.y);float f=a/1.5707963+8.;vC=vec2(mod(floor(f),4.),mod(floor(f)+1.,4.));vM=fract(f);vRt=vec3(cos(ph),0.,-sin(ph));vTo=vec3(sin(ph),0.,cos(ph));vTone=fract(iC.x*.37+iC.z*.71);}`;
  const vhead = 'varying vec2 vQ;varying vec3 vRt,vTo;varying float vM,vTone;flat varying vec2 vC;', pick = 'float pk=smoothstep(.44,.56,vM)>fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))?vC.y:vC.x;vec2 tq=vec2((pk+clamp(vQ.x,.006,.994))*.25,vQ.y);vec2 gx=dFdx(vQ)*vec2(.25,1.),gy=dFdy(vQ)*vec2(.25,1.);vec4 tn=textureGrad(tnm,tq,gx,gy);';
  const mat = dress(new THREE.MeshStandardMaterial({ map: c, roughness: 1, metalness: 0, envMapIntensity: 0.9 }), { key: 'tree' + w, uniforms: { tnm: { value: n } }, vhead, vert: vert('cameraPosition-iC'), head: 'uniform sampler2D tnm;' + vhead,
    color: `${pick}float ta=(tn.b-.40)/.22+.5;if(ta<.06)discard;diffuseColor=vec4(textureGrad(map,tq,gx,gy).rgb/clamp(tn.b*1.05,.4,1.)*mix(vec3(.82,.88,.8),vec3(1.18,1.1,1.),vTone)*(.62+.45*vQ.y),clamp(ta,0.,1.));`,
    normal: 'vec2 tv=tn.xy*2.-1.;vec3 nn=vec3(tv,sqrt(max(.05,1.-dot(tv,tv))));vec3 puff=normalize(vec3((vQ.x-.5)*2.2,(vQ.y-.35)*1.6,.75));nn=normalize(mix(puff,nn,.55));normal=normalize(mat3(viewMatrix)*(vRt*nn.x+vec3(0.,1.,0.)*nn.y+vTo*nn.z));',
    emit: sunny ? '{vec3 vd=normalize(cameraPosition-vW);float bk=pow(max(dot(-vd,uSunDir),0.),3.);totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.1,1.,.45)*uSunCol*(.03+.16*bk)*smoothstep(.0,.5,vQ.y);}' : '', end: 'float keepA=diffuseColor.a;' });
  mat.alphaToCoverage = true; mat.side = THREE.DoubleSide;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); depth.onBeforeCompile = (s) => { s.uniforms.tnm = { value: n }; s.uniforms.uSunDir = G.uSunDir; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;' + vhead).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert('uSunDir')); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tnm;' + vhead).replace('#include <map_fragment>', pick + 'if(tn.b<.45)discard;'); }; depth.customProgramCacheKey = () => 'treeD' + w;
  return { mat, depth };
}

// ---- 海面 ----
function sea(W) {
  const { T, P, add } = W, m = std({ color: '#0a2c33', roughness: 0.09, metalness: 0 }, { key: 'sea', normal: `float dz=length(vW-cameraPosition);mat2 m1=mat2(.8,.6,-.6,.8);vec2 p1=vW.xz*vec2(1.,1.7);vec2 a=texture2D(uNoise,p1*.019+uTime*vec2(.006,.003)).rg+texture2D(uNoise,m1*p1*.031-uTime*vec2(.008,.004)).rg-1.;vec2 b=texture2D(uNoise,m1*p1*.083+uTime*.017).rg+texture2D(uNoise,p1*.171-uTime*.024).rg-1.;vec2 e1=texture2D(uNoise,p1*.41+uTime*.05).rg+texture2D(uNoise,m1*p1*.77-uTime*.06).rg-1.;vec2 wv=a*.055+b*.085*smoothstep(900.,60.,dz)+e1*.075*smoothstep(260.,15.,dz);normal=normalize(mat3(viewMatrix)*vec3(wv.x,1.,wv.y));`, rough: 'roughnessFactor=mix(.09,.34,smoothstep(40.,900.,length(vW-cameraPosition)));' });
  const g = new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2), o = new THREE.Mesh(g, m); o.position.set((Math.min(...T.x) + Math.max(...T.x)) / 2, P.sea, (Math.min(...T.z) + Math.max(...T.z)) / 2); add(o, { order: 6, recv: false });
}

// ---- 路灯光照图：rgb 为灯光（开方存储），a 为天空可见度 ----
function bakeLamps(W, x0, x1, z0, z1) {
  const S = 1024, pad = 60, w = x1 - x0 + pad * 2, d = z1 - z0 + pad * 2, k = S / Math.max(w, d), c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'lighter';
  for (const l of W.lamps) { const x = (l.x - x0 + pad) * k, y = (l.z - z0 + pad) * k, r = l.r * k, gr = g.createRadialGradient(x, y, 0, x, y, r); for (let i = 0; i <= 8; i++) { const t = i / 8, f = l.k * (1 - t * t) ** 2; gr.addColorStop(t, `rgb(${l.c.map((v) => Math.round(255 * v * f)).join()})`); } g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const L = g.getImageData(0, 0, S, S).data; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.globalCompositeOperation = 'multiply'; for (const l of W.shade) { const x = (l.x - x0 + pad) * k, y = (l.z - z0 + pad) * k, r = l.r * k, v = Math.round(255 * (1 - l.k)), gr = g.createRadialGradient(x, y, r * (l.k > 0.9 ? 0.75 : 0), x, y, r); gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const A = g.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { for (let q = 0; q < 3; q++) out[i * 4 + q] = Math.sqrt(L[i * 4 + q] / 255) * 255; out[i * 4 + 3] = A[i * 4]; }
  const t = new THREE.DataTexture(out, S, S); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; W.kill.push(t); G.uLamp.value = t; G.uRect.value.set(x0 - pad, z0 - pad, k / S, k / S);
}
