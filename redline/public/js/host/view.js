// 分屏渲染：所有分屏画进同一张 HDR 缓冲再统一做后期；分辨率会随显卡余量自动调整
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { carKit, makeCar, trafficKit, PAINTS } from './cars.js';
import { setAniso } from './assets.js';
import { G } from './shade.js';
import { bakeProbes } from './probe.js';
import { aimRays } from './rays.js';
import { makePost } from './post.js';
import { makeFx } from './fx.js';
import { debris } from './debris.js';
import { clear as clearCrush, flush as flushCrush } from './crush.js';
import { guideLine } from './trackside.js';
import { gap } from '../sim/track.js';
import { DT, MAX_COPS, SIZE, sizeOf } from '../sim/race.js';
import { COLORS } from '../shared.js';
import { hold, SPECS } from '../sim/car.js';
export const CAMS = ['近', '远', '车头'];
export const layout = (n) => (n <= 1 ? [1, 1] : n === 2 ? [2, 1] : n <= 4 ? [2, 2] : n <= 6 ? [3, 2] : [4, 2]);
const damp = (k, dt) => 1 - Math.exp(-k * dt), ang = (a) => a - Math.round(a / 6.283185) * 6.283185, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0, 1);
  const post = makePost(renderer), api = {}; let stage = null, W = 1, H = 1, scale = 1, cap = 1, fine = false, token = 0, kit = null;
  const base = () => Math.min(devicePixelRatio || 1, 2, Math.sqrt((fine ? 3.3e6 : 2e6) / Math.max(1, W * H)));
  function resize() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(base() * scale); renderer.setSize(W, H, false); }
  addEventListener('resize', resize); resize();

  // 帧率监测：掉帧就降一点分辨率，稳定后再小心地升回来；降了也没变快说明是系统在限帧，就把清晰度还原
  const win = new Float32Array(50); let wi = 0, good = 0, raisedAt = -1e9, floor = 16.7, tries = 0, before = 0, from = 1; const stats = { fps: 60, worst: 0, scale: 1, calls: 0, cpu: 0 };
  const gl = renderer.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'), waiting = []; let gpu = -1;
  function gpuBegin() { if (!tq || waiting.length > 4) return null; const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); return q; }
  function gpuEnd(q) { if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); waiting.push(q); } while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) { const w = waiting.shift(); if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(w, gl.QUERY_RESULT) / 1e6; gpu = gpu < 0 ? ms : gpu + (ms - gpu) * 0.1; stats.gpu = gpu; } gl.deleteQuery(w); } }
  function pace(ms, now) {
    win[wi++] = ms; if (wi < win.length) return; wi = 0; const s = [...win].sort((a, b) => a - b), med = s[25], avg = win.reduce((a, b) => a + b) / win.length;
    stats.fps = 1000 / avg; stats.worst = s[48]; stats.scale = scale;
    if (avg > floor * 1.12 && med > floor * 1.05 && avg < 120 && (gpu < 0 || gpu > 9)) {
      good = 0; if (now - raisedAt < 4000) cap = scale * 0.95; if (!tries) { before = med; from = scale; }
      if (tries >= 2 && med > before * 0.93) { floor = Math.max(avg, med); scale = from; tries = 0; resize(); return; }
      const n = Math.max(0.5, scale * 0.82); tries++; if (n !== scale) { scale = n; resize(); }
    } else if (avg < floor * 0.8 && floor > 16.7) { floor = Math.max(16.7, avg); tries = 0; }
    else if ((tries = 0, ++good > 10) && scale < Math.min(1, cap) - 0.02) { good = 0; raisedAt = now; scale = Math.min(cap, scale * 1.1); resize(); }
  }

  // 载入赛道是异步的；期间如果又换了赛道，旧的结果直接丢弃
  async function load(track, race) {
    const mine = ++token; kit ??= await carKit(); await kit.need([0, ...race.cars.map((c) => c.specId)]); if (mine !== token) return false; unload();
    const world = await buildWorld(renderer, track); if (mine !== token) { world.dispose(); return false; }
    const scene = new THREE.Scene(); scene.add(world.root); scene.environment = world.sky.env; scene.environmentIntensity = world.P.env;
    const wrapCar = (c) => { const m = makeCar(kit, c, world); m.root.traverse((o) => { if (o.material) { o.material.envMap = world.sky.env; o.material.envMapIntensity = world.P.env * 1.25; } }); scene.add(m.root); return m; };
    const fake = (i) => ({ cop: true, mode: 'chase', specId: 0, spec: SPECS[0], down: 0, color: 0, i, s: 0, vf: 0, gx: 0, gy: 0, delta: 0, hold: 0, in: {} });
    const cars = race.cars.map(wrapCar), spare = Array.from({ length: race.police ? MAX_COPS : 0 }, (_, i) => wrapCar(fake(100 + i))), blocks = Array.from({ length: race.police ? 5 : 0 }, (_, i) => wrapCar(fake(200 + i)));
    const traffic = await trafficKit(world); if (mine !== token) { world.dispose(); return false; } for (const { material: m } of traffic.list) { m.envMap = world.sky.env; m.envMapIntensity = world.P.env * 1.15; }
    const fx = makeFx(scene, world), labels = race.racers.map((c) => { const l = fx.label(c); l.visible = false; scene.add(l); return l; });
    const junk = debris(scene, world, race, fx.shade); for (const { material: m } of junk.meshes) { m.envMap = world.sky.env; m.envMapIntensity = world.P.env; }
    const guide = guideLine(world); scene.add(guide.mesh); stage = { scene, world, cars, spare, blocks, traffic, fx, junk, labels, track, race, cams: new Map(), guide, ghosts: new Map(), wrapCar };
    scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false; castShadows(); fx.sunMap(world.sun); const probes = await bakeProbes(renderer, scene, world, () => mine === token); if (!probes) return false; stage.probes = probes; const c = new THREE.PerspectiveCamera(60, 1, 0.3, 3000); track.at(0, at); c.position.set(at.x, at.y + 3, at.z); c.updateMatrixWorld(); for (const m of [...cars, ...spare, ...blocks]) m.root.visible = true; await warm(scene, c); return mine === token;
  }
  function castShadows() { stage.world.focus(null); if (!stage.world.sun.castShadow) return; for (const c of [...stage.cars, ...stage.spare, ...stage.blocks]) c.root.visible = false; const up = new THREE.PerspectiveCamera(1, 1, 0.1, 1); up.position.y = 5000; up.lookAt(0, 9000, 1); up.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.render(stage.scene, up); }
  function quality(v) { fine = v; scale = cap = 1; floor = 16.7; tries = 0; resize(); }
  function unload() { if (!stage) return; const s = stage; stage = null; clearCrush(); [...s.cars, ...s.spare, ...s.blocks].forEach((c) => c.dispose()); s.guide.mesh.geometry.dispose(); s.guide.mesh.material.dispose(); for (const g of s.ghosts.values()) g.m.dispose(); s.fx.dispose(); s.junk.dispose(); s.probes?.dispose(); s.world.dispose(); renderer.renderLists.dispose(); }

  // ---- 镜头 ----
  const at = {}, look = new THREE.Vector3(), loc = {}, q0 = new THREE.Matrix4();
  const newCam = (yaw, y) => ({ cam: new THREE.PerspectiveCamera(62, 1, 0.25, 4500), yaw, y, dist: 5.6, fov: 60, shake: 0, roll: 0, pitch: 0, prev: new THREE.Matrix4(), fresh: true });
  // 幽灵车：按本圈已用时间在记录里取位置。rec 每 0.1 秒 4 个数 [x, y, z, yaw]
  // 预编译要在中间缓冲的设置下进行：直接对屏幕编译出来的是另一套程序，真正画的时候还得重来
  const dummy = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }); function warm(scene, cam) { const old = renderer.getRenderTarget(); renderer.setRenderTarget(dummy); const p = renderer.compileAsync(scene, cam); renderer.setRenderTarget(old); return p; }
  const warmCam = new THREE.PerspectiveCamera(60, 1, 0.3, 3000), ghostKey = (i, spec) => i + ':' + spec;
  function ghostCar(i, spec, color) { const key = ghostKey(i, spec), had = stage.ghosts.get(key); if (had) return had; const c = { cop: false, mode: 'race', specId: spec, spec: SPECS[spec], down: 0, color, name: '', i: 90 + i, s: stage.race.cars[i].s, vf: 0, gx: 0, gy: 0, delta: 0, hold: 0, burn: 0, in: {} }, m = makeCar(kit, c, stage.world, true); m.root.traverse((o) => { if (o.material) { o.material.envMap = stage.world.sky.env; o.material.envMapIntensity = 0.6; } }); m.root.visible = false; stage.scene.add(m.root); const g = { i, m, rec: null, p: { g: {} } }; stage.ghosts.set(key, g); return g; }
  // 布置赛道时先把要用到的车型建好并编译，比赛中只换记录，不会卡一下
  async function warmGhosts(list) { if (!stage) return; const s = stage, made = list.map(([i, spec, color]) => ghostCar(i, spec, color)); for (const g of made) g.m.root.visible = true; s.scene.updateMatrixWorld(true); try { await warm(s.scene, warmCam); } finally { for (const g of made) g.m.root.visible = false; } }
  function setGhost(i, data) { if (!stage) return; for (const g of stage.ghosts.values()) if (g.i === i) { g.rec = null; g.m.root.visible = false; } if (data?.rec?.length >= 12) ghostCar(i, data.spec, data.color).rec = data.rec; }
  function ghostAt(G0, c, alpha, dt) { const r = G0.rec, n = r.length / 4, t = (stage.race.t - c.lapAt - (1 - alpha) * DT) * 10, a = Math.floor(t), f = t - a, p = G0.p, gc = G0.m.c; if (stage.race.phase !== 'race' || c.lap < 0 || c.done !== null || a < 0 || a + 1 >= n) return null; const j = a * 4; p.x = r[j] + (r[j + 4] - r[j]) * f; p.y = r[j + 1] + (r[j + 5] - r[j + 1]) * f; p.z = r[j + 2] + (r[j + 6] - r[j + 2]) * f; p.yaw = r[j + 3] + ang(r[j + 7] - r[j + 3]) * f; let near = 1e9; const T = stage.track; if (Math.hypot(T.at(gc.s, at).x - p.x, at.z - p.z) > 25) { for (let i = 0; i < T.N; i += 4) { const d = (T.x[i] - p.x) ** 2 + (T.z[i] - p.z) ** 2; if (d < near) { near = d; gc.s = i * T.step; } } } T.locate(p.x, p.z, gc.s, loc); gc.s = loc.s; gc.d = loc.d; gc.vf = Math.hypot(r[j + 4] - r[j], r[j + 6] - r[j + 2]) * 10; ground(gc, p.yaw, p.g); G0.m.update(p, dt, p.g); return p; }
  // 跟车机位的高度：从车的侧面轮廓反推，保证视线越过车顶还能看到车前 reach 米处的路面。再高的车也不挡路
  const tops = new Map(), riseOf = (c, m, dist, reach) => { let q = tops.get(c.specId); if (!q) { const P = m.body.geometry.attributes.position; q = new Float32Array(26); for (let i = 0; i < P.count; i++) { if (Math.abs(P.getX(i)) > 0.8) continue; const k = clamp(Math.round((P.getZ(i) + 2.6) * 5), 0, 25); q[k] = Math.max(q[k], P.getY(i)); } tops.set(c.specId, q); } let y = 0; for (let k = 0; k < 26; k++) y = Math.max(y, q[k] * (reach + dist) / (reach - (k / 5 - 2.6))); return y; };
  // 车头视角的机位（车身坐标）：量出引擎盖中段的实际高度，再抬高一点，低头也看不到车壳里面
  const hoods = new Map(), hoodOf = (c, m) => { let q = hoods.get(c.specId); if (q) return q; const P = m.body.geometry.attributes.position, bike = c.spec.bike, z = bike ? 0.72 : 1.22; let y = 0.6; for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < 0.55 && P.getZ(i) > z - 0.25 && P.getZ(i) < z + 0.7) y = Math.max(y, P.getY(i)); hoods.set(c.specId, (q = [Math.min(y, 1.35) + (bike ? 0.12 : 0.3), z])); return q; };
  const hv = new THREE.Vector3(), hq = new THREE.Matrix4();
  function chase(k, c, p, g, dt, aspect, m) {
    const back = !!c.in.back && c.done === null; if (k.back !== back || k.was !== k.mode) { k.back = back; k.was = k.mode; k.fresh = true; }
    // 镜头方向介于车头和行进方向之间，漂移时能看到车身侧面
    const flip = !!c.rb, vyaw = !flip && c.vf > 6 ? Math.atan2(c.vx, c.vz) : p.yaw, target = flip ? k.yaw + dt * 0.05 : p.yaw + ang(vyaw - p.yaw) * 0.62; if (c.jump) { k.yaw = p.yaw; k.y = p.y; k.fresh = true; }
    // 原地画圈、手刹掉头时镜头不跟着车打转，等动作做完再绕到车后
    k.lazy = c.whirl ? Math.min(c.whirl === 1 ? 0.9 : 2.6, k.lazy ?? 9) : Math.min(9, (k.lazy ?? 9) + dt * 9); k.yaw += ang(target - k.yaw) * damp(k.lazy, dt); k.y += (p.y - k.y) * damp(c.air > 0.1 ? 8 : 22, dt); k.pitch += (g.rise - k.pitch) * damp(6, dt);
    const sp = Math.min(1.25, Math.abs(c.vf) / 72), nos = c.burn || 0, narrow = clamp((1.25 - aspect) * 1.2, 0, 1); const bike = c.spec.bike ? 1 : 0; k.dist += (5.15 - bike * 1.05 + (c.specId === 5 ? 0.55 : 0) + sp * 0.85 + nos * 0.55 - clamp(c.gx * 0.02, -0.35, 0.3) * -1 + narrow * 0.9 + (flip ? 2.6 : 0) - k.dist) * damp(4.5, dt); k.fov += (54 + sp * 17 + nos * 9 + narrow * 7 - k.fov) * damp(5, dt); k.shake *= Math.exp(-6.5 * dt); k.roll += (clamp(c.gy * (bike ? -0.0075 : -0.0022), bike ? -0.13 : -0.05, bike ? 0.13 : 0.05) - k.roll) * damp(4, dt);
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw), j = k.shake + sp * sp * 0.012 + nos * 0.014 + (c.rough || 0) * Math.min(1, sp * 2) * 0.016, R = () => (Math.random() - 0.5) * 2 * j, hgt = k.hgt = bike ? 1.72 + narrow * 0.25 : riseOf(c, m, k.dist, 17) + narrow * 0.15 + (flip ? 0.6 : 0);
    if (k.mode === 2 && !back && !(c.down > 0)) { // 车头视角：跟着车身的俯仰和侧倾走，摩托只保留一部分压弯角度
      const [y, zf] = hoodOf(c, m); hq.copy(m.body.matrixWorld); k.cam.position.set(0, y, zf).applyMatrix4(hq); if (bike) k.cam.position.y = Math.max(k.cam.position.y, p.y + 0.8); hv.setFromMatrixColumn(hq, 1); k.cam.up.set(0, 1, 0).lerp(hv, bike ? 0.3 : 0.75).normalize(); hv.setFromMatrixColumn(hq, 2); const steer = clamp(ang(vyaw - p.yaw) * 0.35, -0.25, 0.25), cs = Math.cos(steer), sn = Math.sin(steer), dx = hv.x * cs + hv.z * sn, dz = hv.z * cs - hv.x * sn; k.cam.position.x += R() * 0.5; k.cam.position.y += R() * 0.5; k.cam.lookAt(look.set(k.cam.position.x + dx * 10, k.cam.position.y + hv.y * 10 - 0.55, k.cam.position.z + dz * 10)); k.cam.fov = k.fov + 7; k.cam.aspect = aspect; k.cam.updateProjectionMatrix(); k.cam.updateMatrixWorld(); return k;
    }
    const far = k.mode === 1 ? 1 : 0, dd = (k.dist + far * 1.9) * (back ? -1.05 : 1), up2 = far * 0.6; let x = p.x - fx * dd, z = p.z - fz * dd;
    stage.track.locate(x, z, c.s, loc); const lim = stage.track.edge - 0.35; if (Math.abs(loc.d) > lim) { stage.track.at(loc.s, at); const o = Math.abs(loc.d) - lim, s = Math.sign(loc.d); x -= at.nx * o * s; z -= at.nz * o * s; }
    const ds = back ? -1 : 1; k.cam.position.set(x + R(), k.y + hgt + up2 - dd * k.pitch * 0.9 + R(), z + R()); k.cam.up.set(0, 1, 0); k.cam.lookAt(look.set(p.x + fx * 6 * ds, k.y + 0.98 + (hgt - 1.6) * 0.3 + k.pitch * 5 * ds, p.z + fz * 6 * ds)); k.cam.rotateZ(k.roll * ds); k.cam.fov = k.fov; k.cam.aspect = aspect; k.cam.updateProjectionMatrix(); k.cam.updateMatrixWorld(); return k;
  }
  const free = newCam(0, 0), tvc = newCam(0, 0);
  function orbit(t, u) { const T = stage.track, k = free, a = T.at(u * T.length, at), low = T.tunnel[a.i ?? T.idx(u * T.length)] ? 2.4 : 3.2 + 3.4 * (0.5 + 0.5 * Math.sin(t * 0.5)); k.cam.position.set(a.x + a.nx * Math.sin(t * 0.3) * 4, a.y + low, a.z + a.nz * Math.sin(t * 0.3) * 4); T.at(u * T.length + 38, at); k.cam.lookAt(look.set(at.x, at.y + 1.6, at.z)); k.cam.fov = 62; return k; }
  // 大厅与结算：低机位跟车，每隔几秒换一个角度
  let cut = -1; function tv(t, p, c) { const k = tvc, n = Math.floor(t / 7), u = (t % 7) / 7, [a, d, hh, f] = [[0.55, 5.4, 0.75, 44], [2.55, 6.2, 1.1, 46], [-0.75, 7.5, 1.7, 40], [3.5, 5.6, 0.62, 52], [-1.9, 6.4, 1.3, 42]][n % 5], y = p.yaw + a + (u - 0.5) * 0.45; if (n !== cut) { cut = n; k.fresh = true; } let x = p.x + Math.sin(y) * d, z = p.z + Math.cos(y) * d; stage.track.locate(x, z, c.s, loc); const lim = stage.track.edge - 0.3; stage.track.at(loc.s, at); if (Math.abs(loc.d) > lim) { const o = Math.abs(loc.d) - lim, s = Math.sign(loc.d); x -= at.nx * o * s; z -= at.nz * o * s; } k.cam.position.set(x, Math.max(at.y + 0.35, p.y + hh), z); const [ox, oz] = api.offset || [0, 0]; k.cam.lookAt(look.set(p.x, p.y + 0.62, p.z)); k.cam.fov = f; if (api.offset) k.cam.setViewOffset(1, 1, ox, oz, 1, 1); else if (k.cam.view) k.cam.clearViewOffset(); return k; }

  const poses = [], ground = (c, yaw, o) => { const f = stage.track.at(c.s, at), sx = Math.sin(yaw), cz = Math.cos(yaw), rf = f.slope * (sx * f.tx + cz * f.tz) - f.bank * (sx * f.nx + cz * f.nz), rl = f.slope * (cz * f.tx - sx * f.tz) - f.bank * (cz * f.nx - sx * f.nz); o.rise = rf; o.pitch = -Math.atan(rf); o.roll = Math.atan(rl); o.y = f.y - (c.d ?? 0) * f.bank; return o; };
  const tp = {}, tg = {}, flashC = new THREE.Color(), sunV = new THREE.Vector4();
  const mix = (o, k, a, out) => { out.x = o.px + (o.x - o.px) * a; out.y = o.py + (o.y - o.py) * a; out.z = o.pz + (o.z - o.pz) * a; out.yaw = o.pyaw + ang(o.yaw - o.pyaw) * a; const b = o.rb; if (b) { const q = (out.quat ??= [0, 0, 0, 1]), s = b.q[0] * b.pq[0] + b.q[1] * b.pq[1] + b.q[2] * b.pq[2] + b.q[3] * b.pq[3] < 0 ? -1 : 1; let l = 0; for (let i = 0; i < 4; i++) { q[i] = b.pq[i] * (1 - a) * s + b.q[i] * a; l += q[i] * q[i]; } l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) q[i] *= l; out.q = q; } else out.q = null; return out; };
  const flow = [], hues = new Map(), hue = (h) => { let c = hues.get(h); if (!c) hues.set(h, (c = new THREE.Color(h))); return c; };
  // views: 车的序号数组；mode: 'race' | 'fly' | 'tv'
  function draw({ t, dt, alpha, views, mode, fly = 0, focus = 0 }) {
    if (!stage || document.hidden) return; const t0 = performance.now(), query = gpuBegin(), { scene, world, cars, spare, blocks, traffic, fx, labels, race } = stage; renderer.info.reset(); G.uTime.value = t % 3600; fx.begin(dt);
    while (cars.length < race.cars.length) { const c = race.cars[cars.length], m = spare.pop(); if (!m) break; m.c = c; m.rebind(c); cars.push(m); }
    race.cars.forEach((c, i) => { const m = cars[i]; if (!m) return; const p = (poses[i] ??= { g: {} }); m.off = c.out; if (c.out) return; mix(c, 0, alpha, p); ground(c, p.yaw, p.g); stage.junk.car(c, m, dt); m.crush(dt); m.update(p, dt, p.g); fx.car(c, p, p.g, dt, m, race); });
    let nb = 0; for (const o of race.props) { mix(o, 0, alpha, tp); if (o.kind === 'police') { const m = blocks[nb++]; if (!m) continue; ground(o, tp.yaw, tg); Object.assign(m.c, { s: o.s, vf: 0, in: {}, mode: o.hit ? 'wreck' : 'chase', blows: o.blows, blowN: o.blowN || 0 }); m.off = false; m.crush(dt); m.update(tp, dt, tg); m.pos = { x: tp.x, y: tp.y, z: tp.z }; fx.shade(tp, tg, 0.98, 2.12, 1.2, 0, 0.25, 0, 1); } else fx.prop(o, tp); } for (; nb < blocks.length; nb++) blocks[nb].off = true; for (const m of spare) m.root.visible = false;
    const dark = world.P.lampK > 0 || world.P.wet > 0 ? 1 : 0; flow.length = 0; race.cars.forEach((c, i) => { const p = poses[i]; if (c.out || !p) return; const Z = sizeOf(c); flow.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, col: hue(c.cop ? '#8a8d92' : COLORS[c.color]?.hex || '#888'), hw: Z.hw, hl: Z.hl, H: Z.H, lit: dark, brake: c.in.brake ? 1 : 0 }); });
    traffic.update(race.traffic, (o) => { mix(o, 0, alpha, tp); ground(o, tp.yaw, tg); tp.pitch = tg.pitch; tp.roll = tg.roll; const T = o.kind === 'truck', Z = SIZE[o.kind]; flow.push({ x: tp.x, y: tp.y, z: tp.z, yaw: tp.yaw, col: hue(PAINTS[o.paint]), hw: Z.hw, hl: Z.hl, H: Z.H, lit: dark, brake: o.braking > 0 ? 1 : 0 }); fx.shade(tp, tg, T ? 1.2 : 0.95, o.hl, Z.H, world.P.lampK ? 1 : world.P.wet ? 0.35 : 0, o.braking > 0 ? 1 : 0.25, 0, T ? 0 : 1); return tp; }, dt); flushCrush();
    stage.world.bend(race.bends); stage.junk.draw(dt, alpha, mode === 'race' ? views.map((j) => race.cars[j]) : [race.cars[focus] || race.cars[0]], mix);
    fx.end(dt, race);
    const n = mode === 'race' ? views.length : 1, [cols, rows] = layout(n), cw = W / cols, ch = H / rows, cells = []; post.begin();
    for (let i = 0; i < n; i++) {
      const x0 = Math.round((i % cols) * cw), x1 = Math.round((i % cols + 1) * cw), r = Math.floor(i / cols), y0 = Math.round(H - (r + 1) * ch), y1 = Math.round(H - r * ch), w = x1 - x0, h = y1 - y0; let k, own = -1, c = null;
      if (mode === 'race') { own = views[i]; c = race.cars[own]; const p = poses[own]; k = stage.cams.get(own); if (!k) stage.cams.set(own, (k = newCam(p.yaw, p.y))); k.mode = api.camOf?.(c.id) || 0; chase(k, c, p, p.g, dt || 1e-4, w / h, cars[own]); }
      else { k = mode === 'fly' ? orbit(t, fly) : tv(t, poses[focus], race.cars[focus]); k.cam.aspect = w / h; k.cam.updateProjectionMatrix(); k.cam.updateMatrixWorld(); if (mode === 'tv') c = race.cars[focus]; }
      const cam = k.cam, P = cam.position, near = Math.min(1.6, (h * renderer.getPixelRatio()) / 1000); // 细节级别按这一格真正有多少像素来定
      [...cars, ...blocks].forEach((m, j) => { const q = j < cars.length ? poses[j] : m.pos; m.root.visible = !m.off && !!q; m.u.uSelf.value = j === own ? 1 : 0; if (m.off || !q) return; const d = Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z); if (j !== own && d < (mode === 'race' ? 2.3 : j === focus ? 0 : 4.2)) m.root.visible = false; m.lod(d < 5.2 * near ? 0 : d < 22 * near ? 1 : 2); });
      if (mode === 'race' && k.mode !== 2) { const q = poses[own]; G.uView.value.set(q.x, q.y + 0.7, q.z, 1.75); } else G.uView.value.w = 0;
      // 刹车提示线与幽灵车只属于这一格
      const gu = stage.guide; gu.mesh.visible = mode === 'race' && api.line > 0 && c.done === null && !c.in.back; if (gu.mesh.visible) { const U = gu.u; U.uS.value = c.s; U.uV.value = Math.max(0, c.vf); U.uMode.value = api.line; U.uK.value = Math.sqrt(c.spec.grip * (race.mu + (1 - race.mu) * c.spec.wet) * hold(c.spec, c.vf)) * 1.02; }
      for (const G0 of stage.ghosts.values()) { if (!G0.rec) continue; const q = G0.i === own && mode === 'race' ? ghostAt(G0, c, alpha, dt) : null, d = q ? Math.hypot(q.x - P.x, q.z - P.z) : 0; G0.m.root.visible = !!q && d > 3; if (q) G0.m.lod(d < 9 * near ? 0 : 1); }
      labels.forEach((l, j) => { const q = poses[j], cj = race.cars[j]; l.visible = mode === 'race' && j !== own && !cj.out; if (!l.visible) return; const d = Math.hypot(q.x - P.x, q.z - P.z), s = Math.min(1, d / 26) * (1 + d / 90); if (d < 6 || d > 190) { l.visible = false; return; } l.position.set(q.x, q.y + 1.75 + s * 0.35, q.z); l.scale.set(2.6 * s, 0.65 * s, 1); l.updateMatrix(); l.updateMatrixWorld(true); });
      aimRays(flow, P, world.P.sun.k > 0 ? 1 : 0);
      // 这个分屏自己的车灯、最近的警灯
      if (c && world.P.beam) { const p = mode === 'race' ? poses[own] : poses[focus]; G.uBeam.value.set(p.x + Math.sin(p.yaw) * 1.9, p.y + 0.62, p.z + Math.cos(p.yaw) * 1.9, 0); G.uBeamDir.value.set(Math.sin(p.yaw), p.g.rise - 0.035, Math.cos(p.yaw)).normalize(); G.uBeamK.value = world.P.beam * 1.5; } else G.uBeamK.value = 0;
      let bd = 75, bq = null; race.cars.forEach((o, j) => { if (!o.cop || o.out || o.mode === 'wreck') return; const q = poses[j], d = Math.hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; bq = q; } }); blocks.forEach((m) => { if (m.off || m.c.mode === 'wreck') return; const d = Math.hypot(m.pos.x - P.x, m.pos.z - P.z); if (d < bd) { bd = d; bq = m.pos; } });
      if (bq) { const s = (t * 2.6) % 1, red = s < 0.42 && (s * 9.5) % 1 > 0.35, s2 = (s + 0.5) % 1, blue = s2 < 0.42 && (s2 * 9.5) % 1 > 0.35; G.uFlash.value.set(bq.x, bq.y + 1.5, bq.z, (red || blue ? 1 : 0) * (world.P.lampK ? 9 : world.P.sun.k > 3 ? 14 : 7)); G.uFlashC.value.copy(red ? flashC.setRGB(1, 0.06, 0.04) : flashC.setRGB(0.05, 0.16, 1)); } else G.uFlash.value.w = 0;
      world.sky.dome.visible = true; world.focus(cam, n > 4 ? 0.68 : n > 2 ? 0.84 : 1); fx.view(k, dt, h); traffic.view(i, cam, (h * renderer.getPixelRatio()) / 1000);
      const cell = { x: x0, y: y0, w, h, cam, reproj: k.re ??= new THREE.Matrix4(), sun: k.sun ??= new THREE.Vector3(), blur: 0, boost: (c?.burn || 0) * 0.85 * (mode === 'race' ? 1 : 0), hit: c && mode === 'race' ? clamp(c.arrest * 0.9 + (c.hold > 0 ? 0.55 : 0), 0, 0.8) : 0 };
      q0.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (k.fresh) { k.prev.copy(q0); k.fresh = false; } cell.reproj.copy(q0).invert().premultiply(k.prev); k.prev.copy(q0); cell.blur = dt > 0 ? Math.min(1.4, 0.0095 / dt) : 0;
      const sd = world.sky.dir; sunV.set(P.x + sd.x * 1000, P.y + sd.y * 1000, P.z + sd.z * 1000, 1).applyMatrix4(q0); const on = sunV.w > 0; cell.sun.set(sunV.x / sunV.w * 0.5 + 0.5, sunV.y / sunV.w * 0.5 + 0.5, on ? clamp(1.6 - Math.max(Math.abs(sunV.x / sunV.w), Math.abs(sunV.y / sunV.w)), 0, 1) : 0);
      post.view(scene, cam, cell); cells.push(cell);
    }
    post.finish(cells, world.P.look, { ao: fine ? 1.1 : 0, blur: 1 }); gpuEnd(query); stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles; stats.cpu += (performance.now() - t0 - stats.cpu) * 0.05;
  }
  const kick = (i, v) => { const k = stage?.cams.get(i); if (k) k.shake = Math.max(k.shake, v); };
  function event(e) { if (!stage) return; stage.fx.event(e, stage.race); stage.junk.event(e); if (e.type === 'crash') { if (e.car >= 0) kick(e.car, Math.min(0.32, e.power * 0.016)); if (e.other >= 0) kick(e.other, Math.min(0.32, e.power * 0.016)); } else if (e.type === 'wall') kick(e.car, Math.min(0.26, e.power * 0.014)); else if (e.type === 'land') kick(e.car, Math.min(0.2, e.power * 0.02)); else if (e.type === 'smash' && e.car >= 0) kick(e.car, e.kind && !['crate', 'barrel', 'bin'].includes(e.kind) ? 0.03 : 0.09); else if (e.type === 'spill') kick(e.car, 0.34); else if (e.type === 'wreck') kick(e.car, 0.42); else if (e.type === 'slam' && e.car >= 0) kick(e.car, Math.min(0.22, e.power * 0.03)); }
  return Object.assign(api, { line: 1, setGhost, warmGhosts, load, unload, draw, event, pace, quality, stats, renderer, scene: () => stage });
}
