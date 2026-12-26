// 分屏渲染：一个 WebGL 画布，按玩家数切成若干视口；分辨率会随帧率自动调整
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { makeCar } from './cars.js';
import { bake, dress, G } from './surface.js';
import { surroundings, makeGlow } from './look.js';
import { makeFx } from './fx.js';
import { DT } from '../sim/race.js';

export const layout = (n) => (n <= 1 ? [1, 1] : n === 2 ? [2, 1] : n <= 4 ? [2, 2] : n <= 6 ? [3, 2] : [4, 2]);
const damp = (k, dt) => 1 - Math.exp(-k * dt), ang = (a) => a - Math.round(a / 6.283185) * 6.283185;

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.setScissorTest(true); renderer.info.autoReset = false;
  renderer.toneMapping = THREE.CustomToneMapping; const glow = makeGlow(renderer);
  const api = {}; let stage = null, W = 1, H = 1, scale = 1, cap = 1, fine = false, lean = false; // fine：精致档；lean：显卡吃紧，已自动退回流畅档，直到玩家重新选择
  const base = () => Math.min(devicePixelRatio || 1, 2, Math.sqrt(6.5e6 / Math.max(1, W * H)));
  function resize() { W = Math.max(16, innerWidth); H = Math.max(16, innerHeight); renderer.setPixelRatio(base() * scale); renderer.setSize(W, H, false); }
  addEventListener('resize', resize); resize();

  // 帧率监测：掉帧就降一点分辨率，稳定后再小心地升回来
  // 如果降了分辨率也没变快，说明是显示器/系统在限帧（省电模式、30Hz 屏等），就恢复清晰度并接受这个帧率。
  const win = new Float32Array(50); let wi = 0, good = 0, raisedAt = -1e9, floor = 16.7, tries = 0, before = 0, from = 1, was = false; const stats = { fps: 60, worst: 0, scale: 1, calls: 0, cpu: 0 };
  // 显卡真实耗时（浏览器支持时）：只有真的是显卡忙不过来，降分辨率才有意义
  const gl = renderer.getContext(), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'), waiting = []; let gpu = -1;
  function gpuBegin() { if (!tq || waiting.length > 4) return null; const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); return q; }
  function gpuEnd(q) { if (q) { gl.endQuery(tq.TIME_ELAPSED_EXT); waiting.push(q); } while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) { const w = waiting.shift(); if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(w, gl.QUERY_RESULT) / 1e6; gpu = gpu < 0 ? ms : gpu + (ms - gpu) * 0.1; stats.gpu = gpu; } gl.deleteQuery(w); } }
  function pace(ms, now) {
    win[wi++] = ms; if (wi < win.length) return; wi = 0; const s = [...win].sort((a, b) => a - b), med = s[25], avg = win.reduce((a, b) => a + b) / win.length;
    stats.fps = 1000 / avg; stats.worst = s[48]; stats.scale = scale; stats.lean = lean;
    if (avg > floor * 1.12 && med > floor * 1.05 && avg < 120 && (gpu < 0 || gpu > 9)) {
      good = 0; if (now - raisedAt < 4000) cap = scale * 0.95; if (!tries) { before = med; from = scale; was = lean; }
      if (tries >= 2 && med > before * 0.93) { floor = Math.max(avg, med); scale = from; tries = 0; resize(); if (lean !== was) { lean = was; apply(); } return; } // 没变快：是外部限帧，画质全部还原
      if (fine && !lean && scale < 0.75) { lean = true; tries++; apply(); return; }
      const n = Math.max(0.55, scale * 0.82); tries++; if (n !== scale) { scale = n; resize(); }
    }
    else if (avg < floor * 0.8 && floor > 16.7) { floor = Math.max(16.7, avg); tries = 0; }
    else if ((tries = 0, ++good > 10) && scale < Math.min(1, cap) - 0.02) { good = 0; raisedAt = now; scale = Math.min(cap, scale * 1.1); resize(); }
  }

  function load(track, race) {
    unload();
    const scene = new THREE.Scene(), world = buildWorld(track), th = world.theme; scene.fog = new THREE.Fog(th.fog, th.near, th.far); scene.add(world.group);
    renderer.toneMappingExposure = th.expo || 1.12; renderer.shadowMap.needsUpdate = true; const unbake = bake(renderer, world, track), night = !!th.night; world.group.traverse((o) => { for (const m of [o.material].flat()) if (m) { dress(m, { night }); if (m.userData.road) o.renderOrder ||= 1; } if (o.userData.ground) o.renderOrder = 2; if (o.userData.water) o.renderOrder = 3; });
    const air = surroundings(renderer, scene, track), env = air.texture; scene.environment = env; scene.environmentIntensity = th.night ? 0.8 : 0.42;
    const cars = race.cars.map((c) => { const m = makeCar(c, env, world); scene.add(m.group); return m; }), fx = makeFx(scene, world);
    for (const o of scene.children) if (o !== world.group) o.traverse((q) => { for (const m of [q.material].flat()) if (m) dress(m, { night }); });
    stage = { unbake, air, scene, world, cars, fx, track, race, cams: new Map(), L: {} };
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; apply(); renderer.compile(scene, new THREE.PerspectiveCamera());
  }
  const rich = () => fine && !lean;
  function apply() { if (!stage) return; stage.cars.forEach((c) => c.cast(rich())); stage.world.cast(rich()); stale = true; }
  // 影子单独更新一次：此时所有东西都可见，不受各分屏“远处不画”的影响。镜头朝天，除影子外几乎不画别的
  let stale = false; const up = new THREE.PerspectiveCamera(1, 1, 0.1, 1); up.position.y = 900; up.lookAt(0, 2000, 1);
  function castShadows() { stale = false; stage.world.focus(null); for (const c of stage.cars) { c.group.visible = true; c.detail(5000); } renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = true; renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.render(stage.scene, up); }
  function quality(v) { fine = v; lean = false; apply(); }
  function unload() { if (!stage) return; stage.scene.traverse((o) => { if (o.isPoints || o.isMesh) { o.geometry?.dispose(); } }); stage.world.dispose(); stage.air.dispose(); stage.unbake(); stage.cars.forEach((c) => c.dispose()); stage = null; renderer.renderLists.dispose(); }

  const at = {}, look = new THREE.Vector3();
  function chase(id, c, p, dt, aspect) {
    let k = stage.cams.get(id); if (!k) { k = { cam: new THREE.PerspectiveCamera(65, 1, 0.3, 1000), yaw: p.yaw, y: p.y, dist: 7.4, fov: 64, shake: 0, lead: 0, side: 0, push: 0, vf: 0 }; stage.cams.set(id, k); }
    // 镜头跟随介于车头朝向和行进方向之间，漂移时能看到车身侧滑
    const vyaw = c.vf > 6 ? Math.atan2(c.vx, c.vz) : p.yaw, target = p.yaw + ang(vyaw - p.yaw) * (c.drift ? 0.55 : 0.25);
    k.yaw += ang(target - k.yaw) * damp(c.spin > 0 ? 2.5 : 7.5, dt); k.y += (p.y - k.y) * damp(c.air ? 7 : 14, dt);
    const T = stage.track; T.at(c.s + 9 + Math.max(0, c.vf) * 0.4, at); const ahead = c.vf > 8 && c.spin <= 0 ? Math.max(-0.5, Math.min(0.5, ang(Math.atan2(at.tx, at.tz) - p.yaw))) : 0; k.lead += (ahead * 0.2 - k.lead) * damp(3.2, dt); // 提前往弯心看
    k.side += (c.drift * 0.7 - k.side) * damp(4, dt); const acc = dt > 0 ? Math.max(-45, Math.min(45, (c.vf - k.vf) / dt)) : 0; k.vf = c.vf; k.push += (acc * 0.016 - k.push) * damp(6, dt); // 漂移时让出弯内视野；加速往后仰，刹车往前冲
    if (dt > 0 && !c.air && c.vf > 12 && (c.kerb || c.road === 'off')) k.shake = Math.max(k.shake, c.kerb ? 0.07 : 0.11);
    const sp = Math.min(1.35, Math.abs(c.vf) / 42), narrow = aspect < 1.05 ? 1 : 0; k.dist += (6.6 + sp * 1.3 + (c.boost > 0 ? 0.9 : 0) + narrow * 0.6 + k.push - k.dist) * damp(4, dt); k.fov += (59 + sp * sp * 13 + (c.boost > 0 ? 10 : 0) + c.tow * 4 + narrow * 6 - k.fov) * damp(5, dt); k.shake *= Math.exp(-6 * dt);
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw), lx = Math.sin(k.yaw + k.lead), lz = Math.cos(k.yaw + k.lead), sx = (Math.random() - 0.5) * k.shake, sy = (Math.random() - 0.5) * k.shake;
    k.cam.position.set(p.x - fx * k.dist + sx + fz * k.side, k.y + 3.05 + sy, p.z - fz * k.dist + sx - fx * k.side); k.cam.lookAt(look.set(p.x + lx * 7, k.y + 1.2, p.z + lz * 7)); k.cam.fov = k.fov; k.cam.aspect = aspect; k.cam.updateProjectionMatrix(); return k.cam;
  }
  const free = new THREE.PerspectiveCamera(50, 1, 0.5, 1400);
  function orbit(t, u) { // 开场航拍与大厅背景：沿赛道飞行
    const T = stage.track, a = T.at(u * T.length, at), h = 15 + Math.sin(t * 0.4) * 3, d = Math.sin(t * 0.23) * 5; free.position.set(a.x + a.nx * d, a.y + h, a.z + a.nz * d); T.at(u * T.length + 46, at); free.lookAt(look.set(at.x, at.y + 3, at.z)); return free;
  }
  let tvYaw = 0;
  function tv(t, p) { tvYaw = t * 0.16; free.position.set(p.x + Math.sin(tvYaw) * 8.5, p.y + 4.6 + Math.sin(t * 0.3) * 1.5, p.z + Math.cos(tvYaw) * 8.5); free.lookAt(look.set(p.x, p.y + 1, p.z)); return free; }

  const poses = [];
  // views: 车的序号数组；mode: 'race' | 'fly' | 'tv'
  function draw({ t, dt, alpha, views, mode, fly = 0, focus = 0 }) {
    if (!stage) return; const t0 = performance.now(), query = gpuBegin(), { scene, world, cars, fx, track, race } = stage; renderer.info.reset();
    race.cars.forEach((c, i) => { const p = (poses[i] ??= {}); p.x = c.px + (c.x - c.px) * alpha; p.y = c.py + (c.y - c.py) * alpha; p.z = c.pz + (c.z - c.pz) * alpha; p.yaw = c.pyaw + ang(c.yaw - c.pyaw) * alpha; track.at(c.s, at); const gy = race.ground(c.s, c.d, at.y); cars[i].update(c, p.x, p.y, p.z, p.yaw, dt, t, gy, at); if (dt > 0 && race.phase !== 'countdown') fx.trail(c, p.x, p.y, p.z, p.yaw, dt); });
    fx.objects(race, 1 - alpha, track); fx.update(dt); G.gTime.value = t; world.update(t, Math.max(0, race.t - DT * (1 - alpha)), race);
    const n = mode === 'race' ? views.length : 1, [cols, rows] = layout(n), cw = W / cols, ch = H / rows, pr = renderer.getPixelRatio();
    fx.mat.uniforms.h.value = ch * pr; if (world.group.userData.snow) world.group.userData.snow.uniforms.h.value = ch * pr;
    scene.updateMatrixWorld(); // 全场位置每帧只算一次，不必每个分屏各算一遍
    const night = world.theme.night && api.bloom !== 0; if (rich() || stale) castShadows();
    for (let i = 0; i < n; i++) {
      const x0 = Math.round((i % cols) * cw), x1 = Math.round((i % cols + 1) * cw), r = Math.floor(i / cols), y0 = Math.round(H - (r + 1) * ch), y1 = Math.round(H - r * ch), w = x1 - x0, h = y1 - y0; let cam, own = -1;
      if (mode === 'race') { own = views[i]; cam = chase(own, race.cars[own], poses[own], dt, w / h); } else { cam = api.eye ? (free.position.set(...api.eye.slice(0, 3)), free.lookAt(look.set(...api.eye.slice(3))), free) : mode === 'fly' ? orbit(t, fly) : tv(t, poses[focus]); cam.aspect = w / h; cam.updateProjectionMatrix(); }
      for (let j = 0; j < cars.length; j++) { const q = poses[j], d = (q.x - cam.position.x) ** 2 + (q.y + 1.5 - cam.position.y) ** 2 + (q.z - cam.position.z) ** 2, k = Math.min(1, Math.sqrt(d) / 17); cars[j].label.visible = mode === 'race' && j !== own && d > 110; cars[j].label.scale.set(4.4 * k, 1.1 * k, 1); if (cars[j].label.visible) cars[j].label.updateMatrixWorld(); cars[j].group.visible = mode !== 'race' || j === own || d > 20; cars[j].detail(d); } // 贴着镜头的后车不挡视线
      fx.rush(own < 0 ? null : race.cars[own]); world.focus(cam); if (night) glow.view(scene, cam, x0, y0, w, h); else { renderer.setViewport(x0, y0, w, h); renderer.setScissor(x0, y0, w, h); renderer.render(scene, cam); }
    }
    if (night) glow.render(cols, rows, api.bloom ?? world.theme.glow, world.theme.floor || 0.78);
    gpuEnd(query); stats.calls = renderer.info.render.calls; stats.cpu += (performance.now() - t0 - stats.cpu) * 0.05;
  }
  function event(e) { if (!stage) return; stage.fx.event(e); const kick = (i, v) => { const k = stage.cams.get(i); if (k) k.shake = Math.max(k.shake, v); }; if (e.type === 'hit') kick(e.car, 0.9); else if (e.type === 'wall') kick(e.car, Math.min(0.7, e.power * 0.04)); else if (e.type === 'land') kick(e.car, Math.min(0.4, e.power * 0.03)); else if (e.type === 'boom') for (const [i] of stage.cams) { const c = stage.race.cars[i]; if (Math.hypot(c.x - e.x, c.z - e.z) < 26) kick(i, 0.6); } }
  return Object.assign(api, { load, unload, draw, event, pace, quality, stats, renderer });
}
