// 场馆总装：天空、灯光、草皮、LED 围板、球门网，再按场地接上看台、天台或海滩
import * as THREE from 'three';
import { Fans } from './fans.js';
import { canvasTex, seeded } from './geo.js';
import { makeSky } from './sky.js';
import { makeTurf } from './turf.js';
import { makeArena } from './arena.js';
import { rooftop, beach } from './places.js';
import { noiseTex } from './body.js';
import { BOARD } from '../sim/pitch.js';

// ground 是地面往上反的光：反照率 × 地面照度，人的背光面、下巴和袖口底下靠它照亮
// 亮度按真实比例给（HDR），曝光与调色在 look 里，由 post.js 映射到屏幕。lights：[方向, 颜色, 强度, 是否投影]
export const LOOKS = {
  grass: { sky: { map: 'sky_day', gain: [1.1, 1.12, 1.15], sunU: 0.595, disc: [1, 0.95, 0.85], low: [0.62, 0.68, 0.76], ground: [0.16, 0.29, 0.07] }, env: 0.62, lights: [[[-0.62, 0.95, 0.42], [1, 0.93, 0.8], 6.2, 1]],
    a: '#466030', out: '#3b5229', line: '#f3f6ee', rough: 0.82, led: 1.05, board: ['#0b3d2a', '#f4f6f2'], look: { expo: 0.84, bloom: 0.04, sat: 1.04, contrast: 0.3, lift: [0.004, 0.006, 0.01], gain: [1.02, 1, 0.97], vig: 0.38 }, fog: ['#a9bccd', 0.0055] },
  rain: { sky: { map: 'sky_dusk', gain: [0.03, 0.036, 0.062], sunU: 0.608, low: [0.03, 0.036, 0.055], ground: [0.07, 0.17, 0.045], night: 0.2 }, env: 0.4, lights: [[[-0.9, 0.86, -0.5], [0.9, 0.96, 1], 3.6, 1], [[0.92, 0.9, 0.52], [0.95, 0.98, 1], 2.6, 1], [[0.94, 0.86, -0.56], [0.9, 0.95, 1], 1.9, 1], [[-0.92, 0.9, 0.58], [0.95, 0.98, 1], 1.7, 1]], /* 四角探照灯都投影，每人脚下散开四道影子 */
    a: '#3b5a2d', out: '#324c27', line: '#eef4ee', rough: 0.8, led: 1.9, board: ['#060b1c', '#7fd6ff'], look: { expo: 0.7, bloom: 0.07, sat: 0.95, contrast: 0.62, lift: [0.003, 0.006, 0.014], gain: [1.01, 0.985, 1.02], vig: 0.5 }, fog: ['#3b4c66', 0.0085] },
  roof: { sky: { map: 'sky_sunset', gain: [0.5, 0.46, 0.52], sunU: 0.5999, disc: [1, 0.6, 0.32], low: [0.5, 0.3, 0.25], ground: [0.08, 0.19, 0.22] }, env: 0.95, lights: [[[-0.62, 0.62, -0.72], [1, 0.62, 0.36], 5.2, 1], [[0.6, 1.0, 0.75], [1, 0.86, 0.68], 1.9, 1]],
    a: '#1c6f78', out: '#4d5159', line: '#f7f1e4', zone: '#c9622c', rough: 0.78, led: 1.5, board: ['#14162a', '#ffcf5a'], look: { expo: 0.77, bloom: 0.06, sat: 1.06, contrast: 0.5, lift: [0.007, 0.004, 0.014], gain: [1.04, 0.99, 0.98], vig: 0.5 }, fog: ['#c2836c', 0.0032] },
  sand: { sky: { map: 'sky_day', gain: [1.1, 1.14, 1.2], sunU: 0.595, disc: [1, 0.95, 0.85], low: [0.68, 0.74, 0.8], ground: [1.3, 0.95, 0.42] }, env: 0.6, lights: [[[0.66, 0.9, 0.34], [1, 0.9, 0.74], 6.2, 1]],
    a: '#c9a972', out: '#c9a972', line: '#1f5fb8', rough: 0.95, led: 1.0, board: ['#0f6fae', '#ffffff'], look: { expo: 0.56, bloom: 0.04, sat: 1.05, contrast: 0.42, lift: [0.006, 0.005, 0.004], gain: [1.03, 1, 0.96], vig: 0.35 }, fog: ['#c9d6de', 0.0016] },
};
const TALK = ['踢野球', 'KICKABOUT', '传一脚呗', 'NO OFFSIDE', '输了请客', 'ONE MORE GAME', '别光带球', 'PASS IT'];

export function makeStadium(scene, renderer, pitch, field, tex, crowd) {
  const K = LOOKS[field], root = new THREE.Group(), rnd = seeded(77), junk = [], own = (o) => { junk.push(o); return o; }, night = field === 'rain'; scene.add(root);
  const add = (geo, m, cast = false, take = true) => { const o = new THREE.Mesh(own(geo), m); o.castShadow = cast; o.receiveShadow = take; root.add(o); return o; }, std = (o) => own(new THREE.MeshStandardMaterial({ roughness: 0.85, ...o }));
  const inst = (geo, m, list, cast = true) => { const o = new THREE.InstancedMesh(own(geo), m, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(); list.forEach((v, i) => { M.compose(new THREE.Vector3(v.x, v.y || 0, v.z), q.setFromEuler(e.set(0, v.r || 0, 0)), Array.isArray(v.s) ? new THREE.Vector3(...v.s) : new THREE.Vector3().setScalar(v.s || 1)); o.setMatrixAt(i, M); if (v.c) o.setColorAt(i, c.set(v.c)); }); o.castShadow = cast; o.receiveShadow = true; o.computeBoundingSphere(); root.add(o); junk.push(o); return o; };
  let thin = false; const clock = { value: 0 }, fans = own(new Fans(crowd.joints)), uniforms = { uFace: { value: crowd.face }, uFans: { value: fans.tex }, uFold: { value: 1 }, uBall: { value: new THREE.Vector3(0, 0.5, pitch.cy) } }; Object.defineProperty(uniforms, 'fans', { value: fans });

  // ---- 天空与灯光 ----
  const glints = night ? [...Array(12)].map((_, i) => { const a = (i / 12) * 6.283; return [Math.cos(a) * 30, 17, Math.sin(a) * 22, 7, 1.6, 9]; }) : field === 'roof' ? [[-20, 9, -10, 3, 1, 9], [20, 9, -10, 3, 1, 9], [20, 9, 14, 3, 1, 9], [-20, 9, 14, 3, 1, 9]] : [];
  const sky = own(makeSky(renderer, K.sky, tex[K.sky.map], field === 'roof' ? [-0.62, 0.14, -0.72] : K.lights[0][0], glints)); root.add(sky.dome); scene.environment = sky.env; scene.environmentIntensity = K.env; scene.fog = new THREE.FogExp2(K.fog[0], K.fog[1]); /* 看台要有空气感；草地自己不吃雾，俯视比赛才不发灰 */
  const suns = K.lights.map(([d, c, k, cast]) => { const l = new THREE.DirectionalLight(new THREE.Color(...c), k); l.position.set(...d).normalize().multiplyScalar(48); l.position.z += pitch.cy; l.target.position.set(0, 0, pitch.cy); if (cast) { l.castShadow = true; const S = Math.hypot(pitch.hx, (pitch.hy - pitch.ly) / 2) + 1.5; l.userData.S = S; l.userData.d = new THREE.Vector3(...d).normalize(); Object.assign(l.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 5, far: 100 }); l.shadow.mapSize.setScalar(K.lights.length > 1 ? 2048 : 3072); l.shadow.bias = -0.0003; l.shadow.normalBias = 0.03; l.shadow.radius = night ? 2.2 : field === 'roof' ? 3 : 1.8; } root.add(l, l.target); return l; });

  const turf = makeTurf(root, pitch, field, K, clock); junk.push(...turf.kill);

  // ---- 围板与护网：靠镜头一侧用玻璃，不挡球。LED 屏每隔几秒推过一条 ----
  const strip = own(canvasTex(4096, 112, (g) => { TALK.forEach((t, i) => { const x = i * 512, [c0, c1] = i % 2 ? [K.board[1], K.board[0]] : K.board; g.fillStyle = c0; g.fillRect(x, 0, 512, 112); g.fillStyle = c1; g.font = '900 70px "Arial Black","PingFang SC","Microsoft YaHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 256, 60, 440); }); })); strip.wrapS = THREE.RepeatWrapping; strip.anisotropy = 16;
  const adMat = own(new THREE.MeshBasicMaterial({ map: strip })); adMat.color.setScalar(K.led); adMat.onBeforeCompile = (s) => { s.uniforms.clock = clock; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float clock;').replace('#include <map_fragment>', 'float ad = clock / 7., ak = floor(ad) + smoothstep(.86, 1., fract(ad)); vec2 au = vec2((vMapUv.x + ak) / 8., vMapUv.y); vec4 at = textureGrad(map, au, dFdx(vMapUv) * vec2(.125, 1.), dFdy(vMapUv) * vec2(.125, 1.)); vec2 lp = vMapUv * vec2(512., 112.), lw = fwidth(lp); float dots = mix(1., .72 + .5 * smoothstep(.5, .2, length(fract(lp) - .5)), smoothstep(.9, .3, max(lw.x, lw.y))); diffuseColor.rgb *= at.rgb * dots * .92 + .008;'); };
  const glass = std({ color: '#cfe6ee', transparent: true, opacity: 0.1, roughness: 0.04, depthWrite: false }), rail = std({ color: night ? '#9aa6b5' : '#d9dde0', roughness: 0.35, metalness: 0.7 }), shell = std({ color: '#15181d', roughness: 0.6 });
  const mesh = own(canvasTex(128, 128, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 128); g.moveTo(128, 0); g.lineTo(0, 128); g.stroke(); }, { repeat: [1, 1] })), netMat = own(new THREE.MeshBasicMaterial({ map: mesh, color: field === 'roof' ? '#4b5260' : night ? '#66707c' : '#dfe5e8', transparent: true, opacity: field === 'roof' ? 0.75 : 0.3, depthWrite: false, side: THREE.DoubleSide }));
  let run = 0; const poles = [], T = field === 'roof' ? 4.2 : 3.4;
  for (const e of pitch.edges) {
    const near = e.ny < -0.3, ang = -Math.atan2(e.ty, e.tx), gaps = e.goal ? [[0, e.len / 2 - e.goal.w], [e.len / 2 + e.goal.w, e.len]] : [[0, e.len]];
    for (const [a, b] of gaps) {
      const L = b - a, m = (a + b) / 2, x = e.ax + e.tx * m - e.nx * 0.06, z = e.ay + e.ty * m - e.ny * 0.06;
      if (near) { const p = add(new THREE.BoxGeometry(L, BOARD, 0.03), glass, false, false); p.position.set(x, BOARD / 2, z); p.rotation.y = ang; p.renderOrder = 3; }
      else { const g = new THREE.PlaneGeometry(L, BOARD - 0.04), uv = g.attributes.uv; for (let j = 0; j < 4; j++) uv.setX(j, run + (uv.getX(j) * L) / 5); run += L / 5; const p = add(g, adMat, false, false); p.position.set(e.ax + e.tx * m, BOARD / 2, e.ay + e.ty * m); p.rotation.y = Math.atan2(e.nx, e.ny); const back = add(new THREE.BoxGeometry(L, BOARD, 0.12), shell, true); back.position.set(x - e.nx * 0.05, BOARD / 2, z - e.ny * 0.05); back.rotation.y = ang; }
      const top = add(new THREE.BoxGeometry(L, 0.045, near ? 0.045 : 0.16), near ? rail : shell, true); top.position.set(x - (near ? 0 : e.nx * 0.03), BOARD, z - (near ? 0 : e.ny * 0.03)); top.rotation.y = ang;
      if (near) for (let i = 0, n = Math.max(1, Math.round(L / 2.4)); i <= n; i++) { const p = add(new THREE.BoxGeometry(0.04, BOARD, 0.05), rail, true), t = a + (L * i) / n; p.position.set(e.ax + e.tx * t - e.nx * 0.06, BOARD / 2, e.ay + e.ty * t - e.ny * 0.06); p.rotation.y = ang; }
    }
    if (!near) { const g = new THREE.PlaneGeometry(e.len, T - BOARD), uv = g.attributes.uv, q = field === 'roof' ? 9 : 7; for (let j = 0; j < 4; j++) uv.setXY(j, uv.getX(j) * e.len * q, uv.getY(j) * (T - BOARD) * q); const p = add(g, netMat, false, false); p.position.set((e.ax + e.bx) / 2 - e.nx * 0.1, (T + BOARD) / 2, (e.ay + e.by) / 2 - e.ny * 0.1); p.rotation.y = Math.atan2(e.nx, e.ny); p.renderOrder = 2; const n = Math.max(1, Math.round(e.len / 6)); for (let i = 0; i <= n; i++) if (!e.goal || Math.abs(i / n - 0.5) * e.len > e.goal.w) poles.push({ x: e.ax + (e.tx * e.len * i) / n - e.nx * 0.14, z: e.ay + (e.ty * e.len * i) / n - e.ny * 0.14 }); if (field === 'roof') { const t = add(new THREE.BoxGeometry(e.len, 0.05, 0.05), rail, true); t.position.set(p.position.x, T, p.position.z); t.rotation.y = ang; } }
  }
  inst(new THREE.CylinderGeometry(0.028, 0.028, T, 8).translate(0, T / 2, 0), field === 'roof' ? std({ color: '#3b404b', roughness: 0.5, metalness: 0.5 }) : rail, poles);

  // ---- 球门与会动的球网 ----
  const nets = pitch.goals.map((g) => makeNet(g)); for (const n of nets) root.add(n.lines);
  const tints = [];
  for (const g of pitch.goals) {
    const white = std({ color: '#f6f7f7', roughness: 0.28 }), a0 = Math.atan2(g.nx, g.ny), box = new THREE.CircleGeometry(4.6, 40, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(a0 + Math.PI), area = add(box, std({ transparent: true, opacity: 0.27, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); area.position.set(g.x, 0.006, g.y); area.visible = false;
    tints.push((hex) => { white.color.set(hex || '#f6f7f7'); area.visible = !!hex; if (hex) area.material.color.set(hex); }); // 各守一门：球门和禁区染成主人的颜色
    const at = (t, n) => [g.x + g.tx * t + g.nx * n, g.y + g.ty * t + g.ny * n], pipe = (a, ha, b, hb, r, m = white) => { const A = new THREE.Vector3(a[0], ha, a[1]), B = new THREE.Vector3(b[0], hb, b[1]), l = A.distanceTo(B), o = add(new THREE.CapsuleGeometry(r, l, 6, 18), m, true); o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); };
    for (const s of [-1, 1]) { pipe(at(g.w * s, 0), 0, at(g.w * s, 0), g.h, 0.06); pipe(at(g.w * s, 0), g.h, at(g.w * s, -g.d), g.h, 0.025, rail); pipe(at(g.w * s, -g.d), g.h, at(g.w * s, -g.d), 0, 0.025, rail); pipe(at(g.w * s, 0), 0.03, at(g.w * s, -g.d), 0.03, 0.025, rail); } pipe(at(-g.w, 0), g.h, at(g.w, 0), g.h, 0.06); pipe(at(-g.w, -g.d), 0.03, at(g.w, -g.d), 0.03, 0.025, rail); pipe(at(-g.w, -g.d), g.h, at(g.w, -g.d), g.h, 0.025, rail);
  }
  function makeNet(g) {
    const step = 0.15, nx = Math.round((g.w * 2) / step), nh = Math.round(g.h / step), nd = Math.round(g.d / step), pts = [], idx = [], key = new Map();
    const V = (t, h, n) => { const k = `${t.toFixed(2)},${h.toFixed(2)},${n.toFixed(2)}`; if (!key.has(k)) { key.set(k, pts.length); pts.push([g.x + g.tx * t + g.nx * n, h, g.y + g.ty * t + g.ny * n, Math.abs(Math.abs(t) - g.w) < 0.01 && n > -0.01 ? 1 : 0]); } return key.get(k); };
    const sheet = (a, b, f) => { for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { if (i < a) idx.push(f(i, j), f(i + 1, j)); if (j < b) idx.push(f(i, j), f(i, j + 1)); } }, tt = (i) => -g.w + (i / nx) * g.w * 2, hh = (j) => (j / nh) * g.h, dd = (k) => -(k / nd) * g.d;
    sheet(nx, nh, (i, j) => V(tt(i), hh(j), -g.d)); sheet(nx, nd, (i, k) => V(tt(i), g.h, dd(k))); for (const s of [-1, 1]) sheet(nd, nh, (k, j) => V(g.w * s, hh(j), dd(k)));
    const rest = new Float32Array(pts.flatMap((p) => p.slice(0, 3))), pos = rest.slice(), vel = new Float32Array(rest.length), fix = pts.map((p) => p[3] || p[1] < 0.01), geo = own(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); geo.setIndex(idx);
    const links = pts.map(() => []); for (let i = 0; i < idx.length; i += 2) { links[idx[i]].push(idx[i + 1]); links[idx[i + 1]].push(idx[i]); }
    const lines = new THREE.LineSegments(geo, own(new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 }))); lines.frustumCulled = false; return { g, lines, pos, rest, vel, fix, links, awake: 0 };
  }
  function netStep(n, b, dt) { // 弹簧网：球顶到哪里哪里鼓起来，再慢慢荡回去
    const R = 0.3, inside = (b.x - n.g.x) * n.g.nx + (b.z - n.g.y) * n.g.ny < 0.2 && Math.hypot(b.x - n.g.x, b.z - n.g.y) < n.g.w + 2; if (inside) n.awake = 2; if ((n.awake -= dt) <= 0) return; const { pos, rest, vel, fix, links } = n, h = Math.min(dt, 1 / 40);
    for (let i = 0; i < fix.length; i++) {
      if (fix[i]) continue; const a = i * 3, L = links[i]; let ax = 0, ay = 0, az = 0; for (const j of L) { const c = j * 3; ax += pos[c] - rest[c]; ay += pos[c + 1] - rest[c + 1]; az += pos[c + 2] - rest[c + 2]; } const m = L.length, dx = pos[a] - rest[a], dy = pos[a + 1] - rest[a + 1], dz = pos[a + 2] - rest[a + 2], k = 420, s = 55, f = Math.exp(-5.5 * h);
      vel[a] = (vel[a] + (k * (ax / m - dx) - s * dx) * h) * f; vel[a + 1] = (vel[a + 1] + (k * (ay / m - dy) - s * dy) * h) * f; vel[a + 2] = (vel[a + 2] + (k * (az / m - dz) - s * dz) * h) * f; pos[a] += vel[a] * h; pos[a + 1] += vel[a + 1] * h; pos[a + 2] += vel[a + 2] * h;
      if (inside) { const X = pos[a] - b.x, Y = pos[a + 1] - b.y, Z = pos[a + 2] - b.z, d = Math.hypot(X, Y, Z); if (d < R && d > 1e-4) { const o = (R - d) / d, ox = rest[a] - n.g.x, oz = rest[a + 2] - n.g.y, dir = ox * -n.g.nx + oz * -n.g.ny > 0.05 ? 1 : 0; pos[a] += X * o * dir; pos[a + 1] += Y * o * dir * 0.6; pos[a + 2] += Z * o * dir; vel[a] += b.vx * 0.12 * dir; vel[a + 2] += b.vz * 0.12 * dir; vel[a + 1] += b.vy * 0.1 * dir; } }
    }
    n.lines.geometry.attributes.position.needsUpdate = true;
  }
  // ---- 场地周围 ----
  const noise = own(noiseTex()), X = { rnd, own, std, add, inst, tex, crowd, uniforms, night, clock, noise }; let arena = null;
  if (field === 'grass' || night) arena = makeArena(root, pitch, field, X); else if (field === 'roof') rooftop(root, pitch, X); else beach(root, pitch, X);
  if (night) { // 雨丝：灯光照亮的短线，越近越长
    const N = 2600, p = new Float32Array(N * 6), cy = pitch.cy, bx = pitch.hx * 2 + 22, bz = pitch.hy - pitch.ly + 34; for (let i = 0; i < N; i++) { const x = (rnd() - 0.5) * bx, y = rnd() * 17, z = (rnd() - 0.5) * bz + cy + 5; p.set([x, y, z, x, y, z], i * 6); } const g = own(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('end', new THREE.BufferAttribute(new Float32Array(N * 2).map((_, i) => i % 2), 1));
    const m = own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { clock }, vertexShader: 'uniform float clock; attribute float end; varying float a; void main(){ vec3 p = position; p.y = mod(p.y - clock * 15., 17.); p += end * vec3(-.03, .42, .01); a = 1. - end; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(.62, .7, .8, .03 + .2 * a); }' })), rain = new THREE.LineSegments(g, m); rain.frustumCulled = false; root.add(rain);
  }
  if (night) root.traverse((o) => { if (o.geometry?.attributes.iP) { o.material.envMap = sky.env; o.material.envMapIntensity = 2.6; } }); // 夜里草地的环境光压低了，看台单独补亮，脸才看得见
  return { look: K.look, wet: night ? 0.75 : 0, tint: (i, hex) => tints[i](hex), cheer: (kind, side) => fans.react(kind, side), scar: turf.scar, wipe: turf.reset,
    update(dt, ball) { clock.value += dt; uniforms.uBall.value.lerp(ball, 1 - Math.exp(-dt * 6)); fans.update(dt, Math.max(0, Math.min(1, 1.25 - Math.min(...nets.map((n) => Math.hypot(ball.x - n.g.x, ball.z - n.g.y))) / 11)), thin); for (const n of nets) netStep(n, ball, dt); },
    focus(p) { // 特写：影子贴图全用在主角周围几米，鼻影、领口影子才清楚；平时照整个场
      if (!p && !this.tight) return; this.tight = !!p; for (const l of suns) if (l.castShadow) { const c = l.shadow.camera, S = p ? 5.5 : l.userData.S, o = p || { x: 0, z: pitch.cy }; l.target.position.set(o.x, p ? 1 : 0, o.z); l.position.copy(l.userData.d).multiplyScalar(48).add(l.target.position); Object.assign(c, { left: -S, right: S, top: S, bottom: -S, near: p ? 34 : 5, far: p ? 60 : 100 }); c.updateProjectionMatrix(); l.shadow.bias = p ? -0.0002 : -0.0003; l.shadow.normalBias = p ? 0.006 : 0.03; } },
    aim(cam, lite, soft = false) { if (lite && !thin) { thin = true; root.traverse((o) => { if (o.geometry?.attributes.iP) o.geometry.instanceCount = Math.ceil(o.geometry.instanceCount / 2); }); } for (const l of suns.slice(2)) { l.shadow.autoUpdate = !lite; l.shadow.intensity = lite ? 0 : 1; } /* 显卡吃力时后两盏灯不投影；只改数值，不重新编译 */ uniforms.uFold.value = lite ? 0 : 1; turf.update(0.016, cam, lite, soft); if (arena) arena.near.visible = cam.position.z < arena.front + 1 && cam.position.y < 12; }, // 镜头定好以后：草叶跟过去，挡在镜头前的看台收起来
    dispose() { scene.remove(root); scene.environment = null; scene.fog = null; for (const j of junk) j.dispose?.(); for (const l of suns) l.shadow.map?.dispose(); } };
}
