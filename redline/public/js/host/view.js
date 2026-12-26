// 分屏渲染：所有分屏画进同一张 HDR 缓冲再统一做后期；分辨率会随显卡余量自动调整
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { carKit, makeCar, trafficKit } from './cars.js';
import { setAniso } from './assets.js';
import { G } from './shade.js';
import { makePost } from './post.js';
import { makeFx } from './fx.js';
import { gap } from '../sim/track.js';
import { DT, MAX_COPS } from '../sim/race.js';
import { SPECS } from '../sim/car.js';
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
    const mine = ++token; kit ??= await carKit(); await kit.need(race.cars.map((c) => c.specId)); if (mine !== token) return false; unload();
    const world = await buildWorld(renderer, track); if (mine !== token) { world.dispose(); return false; }
    const scene = new THREE.Scene(); scene.add(world.root); scene.environment = world.sky.env; scene.environmentIntensity = world.P.env;
    const wrapCar = (c) => { const m = makeCar(kit, c, world); m.root.traverse((o) => { if (o.material) { o.material.envMap = world.sky.env; o.material.envMapIntensity = world.P.env * 1.25; } }); scene.add(m.root); return m; };
    const fake = (i) => ({ cop: true, mode: 'chase', specId: 0, spec: SPECS[0], down: 0, color: 0, i, s: 0, vf: 0, gx: 0, gy: 0, delta: 0, hold: 0, in: {} });
    const cars = race.cars.map(wrapCar), spare = Array.from({ length: race.police ? MAX_COPS : 0 }, (_, i) => wrapCar(fake(100 + i))), blocks = Array.from({ length: race.police ? 5 : 0 }, (_, i) => wrapCar(fake(200 + i)));
    const traffic = trafficKit(world); for (const k in traffic.kinds) { const m = traffic.kinds[k].material; m.envMap = world.sky.env; m.envMapIntensity = world.P.env * 1.15; }
    const fx = makeFx(scene, world), labels = race.racers.map((c) => { const l = fx.label(c); l.visible = false; scene.add(l); return l; });
    stage = { scene, world, cars, spare, blocks, traffic, fx, labels, track, race, cams: new Map() };
    scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false; castShadows(); const c = new THREE.PerspectiveCamera(60, 1, 0.3, 3000); track.at(0, at); c.position.set(at.x, at.y + 3, at.z); c.updateMatrixWorld(); for (const m of [...cars, ...spare, ...blocks]) m.root.visible = true; await renderer.compileAsync(scene, c); return mine === token;
  }
  function castShadows() { stage.world.focus(null); if (!stage.world.sun.castShadow) return; for (const c of [...stage.cars, ...stage.spare, ...stage.blocks]) c.root.visible = false; const up = new THREE.PerspectiveCamera(1, 1, 0.1, 1); up.position.y = 5000; up.lookAt(0, 9000, 1); up.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.render(stage.scene, up); }
  function quality(v) { fine = v; scale = cap = 1; floor = 16.7; tries = 0; resize(); }
  function unload() { if (!stage) return; const s = stage; stage = null; [...s.cars, ...s.spare, ...s.blocks].forEach((c) => c.dispose()); s.fx.dispose(); s.world.dispose(); renderer.renderLists.dispose(); }

  // ---- 镜头 ----
  const at = {}, look = new THREE.Vector3(), loc = {}, q0 = new THREE.Matrix4();
  const newCam = (yaw, y) => ({ cam: new THREE.PerspectiveCamera(62, 1, 0.25, 4500), yaw, y, dist: 5.6, fov: 60, shake: 0, roll: 0, pitch: 0, prev: new THREE.Matrix4(), fresh: true });
  function chase(k, c, p, g, dt, aspect) {
    // 镜头方向介于车头和行进方向之间，漂移时能看到车身侧面
    const vyaw = c.vf > 6 ? Math.atan2(c.vx, c.vz) : p.yaw, target = p.yaw + ang(vyaw - p.yaw) * 0.62; if (c.jump) { k.yaw = p.yaw; k.y = p.y; k.fresh = true; }
    k.yaw += ang(target - k.yaw) * damp(9, dt); k.y += (p.y - k.y) * damp(c.air > 0.1 ? 8 : 22, dt); k.pitch += (g.rise - k.pitch) * damp(6, dt);
    const sp = Math.min(1.25, Math.abs(c.vf) / 72), nos = c.burn || 0, narrow = clamp((1.25 - aspect) * 1.2, 0, 1); const bike = c.spec.bike ? 1 : 0; k.dist += (5.15 - bike * 1.05 + (c.specId === 5 ? 0.55 : 0) + sp * 0.85 + nos * 0.55 - clamp(c.gx * 0.02, -0.35, 0.3) * -1 + narrow * 0.9 - k.dist) * damp(4.5, dt); k.fov += (54 + sp * 17 + nos * 9 + narrow * 7 - k.fov) * damp(5, dt); k.shake *= Math.exp(-6.5 * dt); k.roll += (clamp(c.gy * (bike ? -0.0075 : -0.0022), bike ? -0.13 : -0.05, bike ? 0.13 : 0.05) - k.roll) * damp(4, dt);
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw), j = k.shake + sp * sp * 0.012 + nos * 0.014, R = () => (Math.random() - 0.5) * 2 * j, hgt = 1.55 + narrow * 0.25 + (c.specId === 5 ? 0.4 : 0); let x = p.x - fx * k.dist, z = p.z - fz * k.dist;
    stage.track.locate(x, z, c.s, loc); const lim = stage.track.edge - 0.35; if (Math.abs(loc.d) > lim) { stage.track.at(loc.s, at); const o = Math.abs(loc.d) - lim, s = Math.sign(loc.d); x -= at.nx * o * s; z -= at.nz * o * s; }
    k.cam.position.set(x + R(), k.y + hgt - k.dist * k.pitch * 0.9 + R(), z + R()); k.cam.up.set(0, 1, 0); k.cam.lookAt(look.set(p.x + fx * 6, k.y + 0.98 + k.pitch * 5, p.z + fz * 6)); k.cam.rotateZ(k.roll); k.cam.fov = k.fov; k.cam.aspect = aspect; k.cam.updateProjectionMatrix(); k.cam.updateMatrixWorld(); return k;
  }
  const free = newCam(0, 0), tvc = newCam(0, 0);
  function orbit(t, u) { const T = stage.track, k = free, a = T.at(u * T.length, at), low = T.tunnel[a.i ?? T.idx(u * T.length)] ? 2.4 : 3.2 + 3.4 * (0.5 + 0.5 * Math.sin(t * 0.5)); k.cam.position.set(a.x + a.nx * Math.sin(t * 0.3) * 4, a.y + low, a.z + a.nz * Math.sin(t * 0.3) * 4); T.at(u * T.length + 38, at); k.cam.lookAt(look.set(at.x, at.y + 1.6, at.z)); k.cam.fov = 62; return k; }
  // 大厅与结算：低机位跟车，每隔几秒换一个角度
  let cut = -1; function tv(t, p, c) { const k = tvc, n = Math.floor(t / 7), u = (t % 7) / 7, [a, d, hh, f] = [[0.55, 5.4, 0.75, 44], [2.55, 6.2, 1.1, 46], [-0.75, 7.5, 1.7, 40], [3.5, 5.6, 0.62, 52], [-1.9, 6.4, 1.3, 42]][n % 5], y = p.yaw + a + (u - 0.5) * 0.45; if (n !== cut) { cut = n; k.fresh = true; } let x = p.x + Math.sin(y) * d, z = p.z + Math.cos(y) * d; stage.track.locate(x, z, c.s, loc); const lim = stage.track.edge - 0.3; stage.track.at(loc.s, at); if (Math.abs(loc.d) > lim) { const o = Math.abs(loc.d) - lim, s = Math.sign(loc.d); x -= at.nx * o * s; z -= at.nz * o * s; } k.cam.position.set(x, Math.max(at.y + 0.35, p.y + hh), z); const [ox, oz] = api.offset || [0, 0]; k.cam.lookAt(look.set(p.x, p.y + 0.62, p.z)); k.cam.fov = f; if (api.offset) k.cam.setViewOffset(1, 1, ox, oz, 1, 1); else if (k.cam.view) k.cam.clearViewOffset(); return k; }

  const poses = [], ground = (c, yaw, o) => { const f = stage.track.at(c.s, at), sx = Math.sin(yaw), cz = Math.cos(yaw), rf = f.slope * (sx * f.tx + cz * f.tz) - f.bank * (sx * f.nx + cz * f.nz), rl = f.slope * (cz * f.tx - sx * f.tz) - f.bank * (cz * f.nx - sx * f.nz); o.rise = rf; o.pitch = -Math.atan(rf); o.roll = Math.atan(rl); o.y = f.y - (c.d ?? 0) * f.bank; return o; };
  const tp = {}, tg = {}, flashC = new THREE.Color(), sunV = new THREE.Vector4();
  const mix = (o, k, a, out) => { out.x = o.px + (o.x - o.px) * a; out.y = o.py + (o.y - o.py) * a; out.z = o.pz + (o.z - o.pz) * a; out.yaw = o.pyaw + ang(o.yaw - o.pyaw) * a; return out; };
  // views: 车的序号数组；mode: 'race' | 'fly' | 'tv'
  function draw({ t, dt, alpha, views, mode, fly = 0, focus = 0 }) {
    if (!stage || document.hidden) return; const t0 = performance.now(), query = gpuBegin(), { scene, world, cars, spare, blocks, traffic, fx, labels, race } = stage; renderer.info.reset(); G.uTime.value = t % 3600; fx.begin(dt);
    while (cars.length < race.cars.length) { const c = race.cars[cars.length], m = spare.pop(); if (!m) break; m.c = c; m.rebind(c); cars.push(m); }
    race.cars.forEach((c, i) => { const m = cars[i]; if (!m) return; const p = (poses[i] ??= { g: {} }); m.off = c.out; if (c.out) return; mix(c, 0, alpha, p); ground(c, p.yaw, p.g); m.update(p, dt, p.g); fx.car(c, p, p.g, dt, m, race); });
    let nb = 0; for (const o of race.props) { mix(o, 0, alpha, tp); if (o.kind === 'police') { const m = blocks[nb++]; if (!m) continue; ground(o, tp.yaw, tg); Object.assign(m.c, { s: o.s, vf: 0, in: {}, mode: o.hit ? 'wreck' : 'chase' }); m.off = false; m.update(tp, dt, tg); m.pos = { x: tp.x, y: tp.y, z: tp.z }; fx.shade(tp, tg, 1.15, 2.25, 0.62, 0); } else fx.prop(o, tp); } for (; nb < blocks.length; nb++) blocks[nb].off = true; for (const m of spare) m.root.visible = false;
    traffic.update(race.traffic, (o) => { mix(o, 0, alpha, tp); ground(o, tp.yaw, tg); tp.pitch = tg.pitch; tp.roll = tg.roll; const T = o.kind === 'truck'; fx.shade(tp, tg, T ? 1.2 : 0.95, o.hl, T ? 1.6 : 0.7, world.P.lampK ? 1 : world.P.wet ? 0.35 : 0, o.braking > 0 ? 1 : 0.25, 0); return tp; });
    fx.end(dt, race);
    const n = mode === 'race' ? views.length : 1, [cols, rows] = layout(n), cw = W / cols, ch = H / rows, cells = []; post.begin();
    for (let i = 0; i < n; i++) {
      const x0 = Math.round((i % cols) * cw), x1 = Math.round((i % cols + 1) * cw), r = Math.floor(i / cols), y0 = Math.round(H - (r + 1) * ch), y1 = Math.round(H - r * ch), w = x1 - x0, h = y1 - y0; let k, own = -1, c = null;
      if (mode === 'race') { own = views[i]; c = race.cars[own]; const p = poses[own]; k = stage.cams.get(own); if (!k) stage.cams.set(own, (k = newCam(p.yaw, p.y))); chase(k, c, p, p.g, dt || 1e-4, w / h); }
      else { k = mode === 'fly' ? orbit(t, fly) : tv(t, poses[focus], race.cars[focus]); k.cam.aspect = w / h; k.cam.updateProjectionMatrix(); k.cam.updateMatrixWorld(); if (mode === 'tv') c = race.cars[focus]; }
      const cam = k.cam, P = cam.position, near = Math.max(1, h / 520);
      [...cars, ...blocks].forEach((m, j) => { const q = j < cars.length ? poses[j] : m.pos; m.root.visible = !m.off && !!q; if (m.off || !q) return; const d = Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z); if (j !== own && d < (mode === 'race' ? 2.3 : j === focus ? 0 : 4.2)) m.root.visible = false; m.lod(d < 13 * near ? 0 : d < 42 * near ? 1 : 2); });
      labels.forEach((l, j) => { const q = poses[j], cj = race.cars[j]; l.visible = mode === 'race' && j !== own && !cj.out; if (!l.visible) return; const d = Math.hypot(q.x - P.x, q.z - P.z), s = Math.min(1, d / 26) * (1 + d / 90); if (d < 6 || d > 190) { l.visible = false; return; } l.position.set(q.x, q.y + 1.75 + s * 0.35, q.z); l.scale.set(2.6 * s, 0.65 * s, 1); l.updateMatrix(); l.updateMatrixWorld(true); });
      // 这个分屏自己的车灯、最近的警灯
      if (c && world.P.beam) { const p = mode === 'race' ? poses[own] : poses[focus]; G.uBeam.value.set(p.x + Math.sin(p.yaw) * 1.9, p.y + 0.62, p.z + Math.cos(p.yaw) * 1.9, 0); G.uBeamDir.value.set(Math.sin(p.yaw), p.g.rise - 0.035, Math.cos(p.yaw)).normalize(); G.uBeamK.value = world.P.beam * 1.5; } else G.uBeamK.value = 0;
      let bd = 75, bq = null; race.cars.forEach((o, j) => { if (!o.cop || o.out || o.mode === 'wreck') return; const q = poses[j], d = Math.hypot(q.x - P.x, q.z - P.z); if (d < bd) { bd = d; bq = q; } }); blocks.forEach((m) => { if (m.off || m.c.mode === 'wreck') return; const d = Math.hypot(m.pos.x - P.x, m.pos.z - P.z); if (d < bd) { bd = d; bq = m.pos; } });
      if (bq) { const s = (t * 2.6) % 1, red = s < 0.42 && (s * 9.5) % 1 > 0.35, s2 = (s + 0.5) % 1, blue = s2 < 0.42 && (s2 * 9.5) % 1 > 0.35; G.uFlash.value.set(bq.x, bq.y + 1.5, bq.z, (red || blue ? 1 : 0) * (world.P.lampK ? 9 : world.P.sun.k > 3 ? 14 : 7)); G.uFlashC.value.copy(red ? flashC.setRGB(1, 0.06, 0.04) : flashC.setRGB(0.05, 0.16, 1)); } else G.uFlash.value.w = 0;
      world.sky.dome.visible = true; world.focus(cam, n > 4 ? 0.68 : n > 2 ? 0.84 : 1); fx.view(k, dt, h);
      const cell = { x: x0, y: y0, w, h, cam, reproj: k.re ??= new THREE.Matrix4(), sun: k.sun ??= new THREE.Vector3(), blur: 0, boost: (c?.burn || 0) * 0.85 * (mode === 'race' ? 1 : 0), hit: c && mode === 'race' ? clamp(c.arrest * 0.9 + (c.hold > 0 ? 0.55 : 0), 0, 0.8) : 0 };
      q0.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (k.fresh) { k.prev.copy(q0); k.fresh = false; } cell.reproj.copy(q0).invert().premultiply(k.prev); k.prev.copy(q0); cell.blur = dt > 0 ? Math.min(1.4, 0.0095 / dt) : 0;
      const sd = world.sky.dir; sunV.set(P.x + sd.x * 1000, P.y + sd.y * 1000, P.z + sd.z * 1000, 1).applyMatrix4(q0); const on = sunV.w > 0; cell.sun.set(sunV.x / sunV.w * 0.5 + 0.5, sunV.y / sunV.w * 0.5 + 0.5, on ? clamp(1.6 - Math.max(Math.abs(sunV.x / sunV.w), Math.abs(sunV.y / sunV.w)), 0, 1) : 0);
      post.view(scene, cam, cell); cells.push(cell);
    }
    post.finish(cells, world.P.look, { ao: fine ? 1.1 : 0, blur: 1 }); gpuEnd(query); stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles; stats.cpu += (performance.now() - t0 - stats.cpu) * 0.05;
  }
  const kick = (i, v) => { const k = stage?.cams.get(i); if (k) k.shake = Math.max(k.shake, v); };
  function event(e) { if (!stage) return; stage.fx.event(e, stage.race); if (e.type === 'crash') { kick(e.car, Math.min(0.32, e.power * 0.016)); if (e.other >= 0) kick(e.other, Math.min(0.32, e.power * 0.016)); } else if (e.type === 'wall') kick(e.car, Math.min(0.26, e.power * 0.014)); else if (e.type === 'land') kick(e.car, Math.min(0.2, e.power * 0.02)); else if (e.type === 'smash') kick(e.car, 0.09); else if (e.type === 'spill') kick(e.car, 0.34); }
  return Object.assign(api, { load, unload, draw, event, pace, quality, stats, renderer, scene: () => stage });
}
