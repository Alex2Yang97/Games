// 画面总控：场景、球、镜头、脚下光圈、名字、粒子与进球回放
import * as THREE from 'three';
import { makeStadium } from './stadium.js';
import { People } from './people.js';
import { loadBodies } from './body.js';
import { HEAD } from './motion.js';
import { canvasTex } from './geo.js';
import { loadTextures } from './sky.js';
import { loadCrowd } from './crowd.js';
import { makePost } from './post.js';
import { placeTags } from './tags.js';
import { STRIDE } from '../sim/match.js';
import { R, G } from '../sim/ball.js';
import { clampIn } from '../sim/pitch.js';
import { COLORS } from '../shared.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - Math.round(a / 6.283185) * 6.283185;
function ballSkin() { // 12 块黑五边形、20 块白六边形，按方向直接算出来
  const f = (1 + Math.sqrt(5)) / 2, pent = [], hex = [], nor = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  for (const a of [-1, 1]) for (const b of [-f, f]) pent.push([0, a, b], [a, b, 0], [b, 0, a]); for (const a of [-1, 1]) { for (const b of [-1, 1]) { for (const c of [-1, 1]) hex.push([a, b, c]); hex.push([0, a / f, b * f], [a / f, b * f, 0], [a * f, 0, b / f]); } }
  const P = pent.map(nor), H = hex.map(nor);
  return canvasTex(512, 256, (g, w, h) => {
    const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = (y / h) * Math.PI, u = (x / w) * Math.PI * 2, d = [-Math.cos(u) * Math.sin(t), Math.cos(t), Math.sin(u) * Math.sin(t)]; let a = -9, b = -9, isP = false; for (const [L, o] of [[P, -0.006], [H, 0]]) for (const v of L) { const s = v[0] * d[0] + v[1] * d[1] + v[2] * d[2] + o; if (s > a) { b = a; a = s; isP = L === P; } else if (s > b) b = s; }
      const seam = a - b < 0.012, c = seam ? 70 : isP ? 24 : 246, i = (y * w + x) * 4; im.data.set([c, c, seam || !isP ? c : 30, 255], i);
    } g.putImageData(im, 0, 0);
  });
}

const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
export class View {
  static async load() { [View.models, View.tex, View.crowd] = await Promise.all([loadBodies(), loadTextures(), loadCrowd()]); View.crowd.face = View.models.face; }
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; this.post = makePost(r); this.over = new THREE.Scene(); // 名牌在后期之后画，不受调色影响
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(27, 1.6, 0.4, 900); this.W = this.H = 1; this.scale = 1; this.cap = 1; this.look = new THREE.Vector3(); this.D = 60; this.shake = 0; this.fresh = true; this.times = []; this.good = 0; this.fps = 60;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(R, 28, 20), new THREE.MeshStandardMaterial({ map: ballSkin(), roughness: 0.38 })); this.ball.castShadow = true; this.scene.add(this.ball); this.last = new THREE.Vector3(); this.#marks(); this.#dust(); this.#streak(); this.labels = [];
  }
  resize(w, h) { if (w) { this.W = w; this.H = h; } const base = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / Math.max(1, this.W * this.H))); this.r.setPixelRatio(base); this.r.setSize(this.W, this.H, false); this.r.domElement.style.width = this.W + 'px'; this.r.domElement.style.height = this.H + 'px'; this.cam.aspect = this.W / this.H; this.cam.updateProjectionMatrix(); }
  setMatch(w) {
    const key = JSON.stringify([w.field, w.mode === 'ffa', w.pitch.ring]); if (key !== this.key) { this.stadium?.dispose(); this.stadium = makeStadium(this.scene, this.r, w.pitch, w.field, View.tex, View.crowd); this.key = key; this.fresh = true; }
    this.people?.dispose(); this.w = w; this.people = new People(this.scene, w.men, w.mode, View.models); this.people.bodies.u.uWet.value = this.stadium.wet; this.#warm(); this.stadium.wipe(); this.mix = w.snap(); this.names(); this.#owners(); this.trail.length = 0; this.times = []; this.calm = performance.now() + 1500; this.ring.count = w.men.length;
  }
  // 换场后先朝四个方向各画一帧：材质、贴图都提前送进显卡，切近景时不卡
  #warm() {
    const c = this.cam; this.people.bodies.warm(); this.r.compile(this.scene, c); c.fov = 60; c.updateProjectionMatrix(); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; c.position.set(0, 1.5, 0); c.lookAt(Math.sin(a) * 9, 2.5, Math.cos(a) * 9); c.updateMatrixWorld(); this.stadium.aim(c, this.lite); this.post.render(this.scene, c, this.stadium.look, this.over, 0.01, 5, this.lite); }
  }
  dress() { this.people.dress(this.w.mode); this.names(); this.#owners(); } // 有人中途加入或离开
  #owners() { for (const g of this.w.goals) this.stadium.tint(g.side, this.w.mode === 'ffa' ? COLORS[this.w.men.find((m) => m.team === g.side && !m.gk).color] : null); }
  names() {
    for (const l of this.labels) if (l) { this.over.remove(l); l.material.map.dispose(); l.material.dispose(); }
    this.labels = this.w.men.map((m) => {
      if (m.bot) return null; const t = canvasTex(512, 128, (g) => { g.font = '800 62px "PingFang SC","Microsoft YaHei",system-ui,sans-serif'; const w = Math.min(470, g.measureText(m.name).width) + 44, x = 256 - w / 2; g.fillStyle = 'rgba(12,16,22,.78)'; g.beginPath(); g.roundRect(x, 14, w, 86, 24); g.fill(); g.fillStyle = COLORS[m.color]; g.beginPath(); g.moveTo(240, 102); g.lineTo(272, 102); g.lineTo(256, 122); g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.name, 256, 58, 470); });
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.center.set(0.5, 0); s.renderOrder = 9; this.over.add(s); return s;
    });
  }

  // ---- 脚下的光圈：自己的颜色、朝向箭头、蓄力条、体力 ----
  #marks() {
    const N = 24, g = new THREE.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2); this.tone = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); this.info = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.info.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tone', this.tone); g.setAttribute('info', this.info);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, vertexShader: 'attribute vec3 tone; attribute vec4 info; varying vec3 c; varying vec4 f; varying vec2 p; void main(){ c = tone; f = info; p = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 c; varying vec4 f; varying vec2 p; // f：蓄力、体力、是否真人、是否持球
        void main(){ float r = length(p), a = atan(p.y, p.x), w = fwidth(r) * 1.2; float ring = smoothstep(.5 - w, .5, r) * (1.0 - smoothstep(.58, .58 + w, r)); vec3 col = c; float al = ring * .95 * step(.5, f.z);
        float t = p.x - .64, arrow = step(0.0, t) * smoothstep(w, -w, abs(p.y) - (.2 - t * .8)) * step(t, .25); al = max(al, arrow * step(.5, f.z));
        float u = a / 6.283185 + .5; if (f.x >= 0.0) { float bar = smoothstep(.72 - w, .72, r) * (1.0 - smoothstep(.9, .9 + w, r)); if (bar > .01) { float k = f.x / 1.3; col = u < k ? (f.x > 1.0 ? vec3(1.0, .22, .16) : mix(vec3(1.0, .85, .25), vec3(.35, .95, .4), smoothstep(.45, .95, f.x))) : vec3(.05); al = bar * (u < k ? 1.0 : .45); if (abs(u - 1.0 / 1.3) < .008) { col = vec3(1.0); al = bar; } } }
        else if (f.y < .98 && f.z > .5) { float bar = smoothstep(.66 - w, .66, r) * (1.0 - smoothstep(.71, .71 + w, r)); if (bar > .01 && arrow < .1) { col = u < f.y ? vec3(1.0) : vec3(0.0); al = bar * (u < f.y ? .75 : .3); } }
        if (al < .01) discard; gl_FragColor = vec4(col, al); }` });
    this.ring = new THREE.InstancedMesh(g, m, N); this.ring.frustumCulled = false; this.ring.renderOrder = 1; this.scene.add(this.ring);
    this.land = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })); this.land.renderOrder = 1; this.scene.add(this.land);
  }
  // ---- 粒子：草屑、水花、沙尘、彩纸 ----
  #dust() {
    const N = this.N = 420; this.bits = Array.from({ length: N }, () => ({ life: 0 })); this.bi = 0; const m = this.puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshBasicMaterial(), N); m.frustumCulled = false; for (let i = 0; i < N; i++) { m.setColorAt(i, new THREE.Color(1, 1, 1)); m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); } this.scene.add(m);
    const f = new THREE.PlaneGeometry(1, 1, 1, 4), a = f.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, a.getY(i) ** 2 * 0.9); f.computeVertexNormals(); const c = this.paper = new THREE.InstancedMesh(f, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.55 }), N); c.frustumCulled = false; for (let i = 0; i < N; i++) { c.setColorAt(i, new THREE.Color(1, 1, 1)); c.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); } this.scene.add(c); // 彩纸：微微卷起的小纸片
  }
  spray(x, y, z, n, v, cols, o = {}) { const c = new THREE.Color(); for (let i = 0; i < n; i++) { const k = this.bi++ % this.N, a = Math.random() * 6.28, s = v * (0.3 + Math.random() * 0.7); Object.assign(this.bits[k], { x, y, z, vx: Math.cos(a) * s * (o.flat ?? 0.6) + (o.dx || 0), vy: s * (0.5 + Math.random() * 0.7) * (o.up ?? 1), vz: Math.sin(a) * s * (o.flat ?? 0.6) + (o.dz || 0), life: (o.life || 0.6) * (0.6 + Math.random() * 0.6), size: (o.size || 0.07) * (0.6 + Math.random() * 0.8), drag: o.drag || 1.2, g: o.g ?? 9.8, spin: Math.random() * 14 - 7, paper: !!o.paper, form: o.form || { grass: [0.28, 1.15, 0.12], rain: [0.42, 0.6, 0.42], roof: [0.5, 0.5, 0.3], sand: [0.45, 0.45, 0.45] }[this.w.field] }); (o.paper ? this.puff : this.paper).setMatrixAt(k, NONE); (o.paper ? this.paper : this.puff).setColorAt(k, c.set(cols[Math.floor(Math.random() * cols.length)])); } this.puff.instanceColor.needsUpdate = this.paper.instanceColor.needsUpdate = true; }
  #puffs(dt) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(); let any = false;
    this.bits.forEach((b, i) => { if (b.life <= 0) { if (b.dead) return; b.dead = true; this.puff.setMatrixAt(i, M.makeScale(0, 0, 0)); this.paper.setMatrixAt(i, M); any = true; return; } any = true; b.dead = false; b.life -= dt; const f = Math.exp(-b.drag * dt); b.vx *= f; b.vz *= f; b.vy = b.vy * f - b.g * dt; b.x += b.vx * dt; b.y = Math.max(0.02, b.y + b.vy * dt); b.z += b.vz * dt; if (b.paper && b.y > 0.03) { b.x += Math.sin(b.life * 5 + i) * 0.5 * dt; b.z += Math.cos(b.life * 4 + i * 2) * 0.5 * dt; } /* 彩纸飘着打转 */ const far = Math.hypot(b.x - this.cam.position.x, b.y - this.cam.position.y, b.z - this.cam.position.z), k = b.size * Math.min(1, Math.max(0, b.life) * 5) * clamp((far - 1.5) / 3, 0, 1) * (b.paper ? clamp(far / 16, 0.4, 1) : 1); (b.paper ? this.paper : this.puff).setMatrixAt(i, M.compose(p.set(b.x, b.y, b.z), q.setFromEuler(e.set(b.life * b.spin, b.life * b.spin * 0.7, 0.4)), s.set(b.form[0] * k, b.form[1] * k, b.form[2] * k))); }); if (any) this.puff.instanceMatrix.needsUpdate = this.paper.instanceMatrix.needsUpdate = true;
  }
  // ---- 快球的拖尾 ----
  #streak() { this.trail = []; const n = 16, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(n * 2), 1)); const idx = []; for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); this.tail = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float a; varying float v; void main(){ v = a; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float v; void main(){ gl_FragColor = vec4(1.0, 1.0, 0.95, v); }' })); this.tail.frustumCulled = false; this.scene.add(this.tail); }
  #tails(p, v) {
    const t = this.trail, n = 16; t.unshift({ p: p.clone(), k: clamp((v - 13) / 12, 0, 1) }); if (t.length > n) t.pop(); const pos = this.tail.geometry.attributes.position, al = this.tail.geometry.attributes.a, d = new THREE.Vector3(), side = new THREE.Vector3(), eye = new THREE.Vector3();
    for (let i = 0; i < n; i++) { const a = t[Math.min(i, t.length - 1)], b = t[Math.min(i + 1, t.length - 1)], f = 1 - i / (n - 1); d.subVectors(a.p, b.p); eye.subVectors(this.cam.position, a.p); side.crossVectors(d, eye).normalize().multiplyScalar(R * 0.85 * f); if (!Number.isFinite(side.x)) side.set(0, 0, 0); pos.setXYZ(i * 2, a.p.x + side.x, a.p.y + side.y, a.p.z + side.z); pos.setXYZ(i * 2 + 1, a.p.x - side.x, a.p.y - side.y, a.p.z - side.z); al.setX(i * 2, f * a.k * 0.42); al.setX(i * 2 + 1, f * a.k * 0.42); } pos.needsUpdate = al.needsUpdate = true;
  }

  event(e) { // 比赛事件带来的特效
    const f = this.w.field, chips = { grass: ['#4c8f38', '#6ab04f', '#6b5434'], rain: ['#bcd6ee', '#8fb4d8', '#3f7a4c'], roof: ['#c8c4bd'], sand: ['#ecd3a0', '#d9b97c'] }[f], soft = f === 'sand' ? 2 : 1;
    if (e.t === 'kick' && e.z < 0.5) this.spray(e.x, 0.05, e.y, clamp(e.v * 0.35, 2, 9) * soft, 1.5 + e.v * 0.08, chips); if (e.t === 'bounce') this.spray(e.x, 0.03, e.y, clamp(e.v, 2, 7) * soft, 1.2 + e.v * 0.15, chips, { size: 0.055 }); if (e.t === 'kick' && e.v > 15 && e.z < 0.5) this.stadium.scar(e.x, e.y, Math.random() * 3, 0.28, 0.12, 0.8); if (e.t === 'slide') this.sliding = e.id;
    if (e.t === 'post') this.shake = Math.max(this.shake, 0.12); if (e.t === 'bump' || e.t === 'foul') { this.spray(e.x, 0.9, e.y, 7, 2.2, ['#ffffff', '#ffe9a8'], { size: 0.09, life: 0.35 }); this.shake = Math.max(this.shake, 0.1); }
    if (e.t === 'goal' || (e.t === 'end' && e.winner >= 0)) { const cols = this.w.mode === 'ffa' ? (e.side >= 0 ? [COLORS[this.w.men.find((m) => m.team === e.side)?.color] || '#fff', '#ffffff'] : ['#ffffff']) : [['#ff4d4d', '#ffffff', '#ffd23f'], ['#4d86ff', '#ffffff', '#ffd23f']][e.t === 'end' ? e.winner : e.side]; if (e.t === 'goal') for (const s of [-2.6, 2.6]) { const g = this.w.goals[e.on]; this.spray(g.x + g.tx * s, 0.6, g.y + g.ty * s, 110, 9, cols, { paper: true, form: [0.62, 1.25, 1], life: 2.6, size: 0.14, g: 4, drag: 1.7, up: 1.4, flat: 0.45 }); } this.stadium.cheer('goal', this.w.mode === 'ffa' ? -1 : e.t === 'end' ? e.winner : e.side); this.shake = Math.max(this.shake, 0.16); }
    if (e.t === 'save' || e.t === 'post') this.stadium.cheer('chance'); if (e.t === 'whistle' || e.t === 'golden') this.stadium.cheer('clap');
  }

  // a、b：前后两个快照，k：插值；replay 有值时用回放镜头
  draw(a, b, k, dt, replay = null) {
    const s = this.mix, w = this.w, men = w.men; const leap = Math.hypot(b[0] - a[0], b[1] - a[1]) > 1.5; for (let i = 0; i < 3; i++) s[i] = leap ? b[i] : a[i] + (b[i] - a[i]) * k; const qa = new THREE.Quaternion(-a[3], -a[5], -a[4], a[6]), qb = new THREE.Quaternion(-b[3], -b[5], -b[4], b[6]); this.ball.quaternion.slerpQuaternions(qa, qb, k); // 规则用的是左手系，转到画面要翻一下
    for (let m = 0; m < men.length; m++) { const o = 7 + m * STRIDE, jump = Math.hypot(b[o] - a[o], b[o + 1] - a[o + 1]) > 0.6; /* 重新站位是瞬移，中间不插值 */ for (let i = 0; i < STRIDE; i++) s[o + i] = jump ? b[o + i] : i === 2 ? a[o + 2] + wrap(b[o + 2] - a[o + 2]) * k : i === 5 || i === 9 || (i === 6 && b[o + 5] !== a[o + 5]) || (i === 8 && (a[o + 8] < 0 || b[o + 8] < 0)) ? b[o + i] : a[o + i] + (b[o + i] - a[o + i]) * k; }
    const p = this.ball.position.set(s[0], s[2], s[1]), step = Math.max(dt, 1e-3), v = p.clone().sub(this.last).divideScalar(step), speed = v.length(); this.last.copy(p); if (speed > 60) { this.trail.length = 0; v.set(0, 0, 0); } this.tail.visible = !replay; if (dt > 0) this.#tails(p, speed > 60 ? 0 : speed);
    if (replay !== this.wasFilm) { this.wasFilm = replay; this.people.reset(); } const star = !replay && this.#star(w); this.closeup = !!star; const fill = this.people.bodies.u.uFill; fill.value += ((star ? 1.1 : replay ? 0.45 : 0) - fill.value) * Math.min(1, star || replay ? 1 : dt * 4); this.people.update(s, dt, !replay, w, this.cam, this.H * this.r.getPixelRatio() * this.scale); this.#ground(s, v, !!replay, dt); this.#puffs(dt); this.stadium.update(dt, { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z }); replay ? this.#film(replay, p, dt) : star ? this.#hero(star, dt) : this.#follow(s, p, dt); this.#tags(s, !!replay || !!star, dt); this.stadium.focus(star ? star.r.hip : null); this.stadium.aim(this.cam, this.lite, !!star); this.r.info.reset(); this.post.render(this.scene, this.cam, this.stadium.look, this.over, this.lite ? 0 : replay ? 0.005 : star ? 0.008 : 0, this.cam.position.distanceTo(star ? star.head : p), this.lite, this.scale);
  }
  #ground(s, v, replay, dt) {
    const M = new THREE.Matrix4(), c = new THREE.Color(), men = this.w.men, q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    men.forEach((m, i) => { const o = 7 + i * STRIDE, on = !replay && !this.closeup && s[o + 9] < 0.5 && (!m.bot || s[o + 8] >= 0); c.set(COLORS[m.color] || '#ffffff'); this.tone.setXYZ(i, c.r, c.g, c.b); this.info.setXYZW(i, s[o + 8], m.stam, m.bot ? 0 : 1, this.w.owner === m ? 1 : 0); this.ring.setMatrixAt(i, on ? M.compose(pos.set(s[o], 0.015, s[o + 1]), q.setFromAxisAngle(up, -s[o + 2]), one) : M.makeScale(0, 0, 0)); });
    this.ring.instanceMatrix.needsUpdate = this.tone.needsUpdate = this.info.needsUpdate = true; if (dt > 0) men.forEach((m, i) => { const o = 7 + i * STRIDE; if (Math.round(s[o + 5]) !== 4 || Math.random() > dt * 60) return; if (!replay && Math.hypot(s[o + 3], s[o + 4]) > 1.5) this.stadium.scar(s[o] + Math.cos(s[o + 2]) * 0.3, s[o + 1] + Math.sin(s[o + 2]) * 0.3, Math.atan2(s[o + 4], s[o + 3]), 0.7, 0.42, 0.3); this.event({ t: 'bounce', v: 3, x: s[o] + Math.cos(s[o + 2]) * 0.5, y: s[o + 1] + Math.sin(s[o + 2]) * 0.5 }); });
    const air = !replay && s[2] > 1 && !this.w.holder; this.land.visible = air; if (air) { const T = (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * G * (s[2] - R)))) / G; const at = { x: s[0] + v.x * T * 0.93, y: s[1] + v.z * T * 0.93 }; clampIn(this.w.pitch, at, 0.3); this.land.position.set(at.x, 0.02, at.y); this.land.material.opacity = clamp((s[2] - 1) * 0.8, 0, 0.85); this.land.scale.setScalar(1 + s[2] * 0.25); }
  }
  #tags(s, replay, dt) {
    const tag = clamp(this.H * 0.05, 30, 62), px = (2 * Math.tan((this.cam.fov * Math.PI) / 360)) / this.H, v = new THREE.Vector3(), at = (x, y, z) => { v.set(x, y, z).project(this.cam); return [(v.x * 0.5 + 0.5) * this.W, (0.5 - v.y * 0.5) * this.H]; };
    const men = this.w.men.map((m, i) => { const o = 7 + i * STRIDE; if (replay || s[o + 9] > 0.5) return null; const [x, foot] = at(s[o], 0, s[o + 1]), top = at(s[o], 1.85, s[o + 1])[1]; return { x, top, foot, tag: !!this.labels[i], human: !m.bot && !m.gk }; }); this.spot ||= [];
    const boxes = placeTags(men, tag * 1.9, tag * 0.75, this.spot, this.W, this.H);
    this.labels.forEach((l, i) => { if (!l) return; const o = 7 + i * STRIDE, b = boxes[i]; l.visible = !!b; if (!b) { l.off = null; return; } l.position.set(s[o], 1.85, s[o + 1]); const h = l.position.distanceTo(this.cam.position) * px * tag, to = [b.x - men[i].x, b.y - men[i].top], k = 1 - Math.exp(-dt * 9), far = l.off && l.spot !== this.spot[i]; if (!l.off || l.spot === undefined) l.fade = 1; else if (far) { l.spot = this.spot[i]; l.fade = 0; } /* 换位置时原地淡入，不从自己身上滑过去 */ l.off = l.off && !far ? l.off.map((q, n) => q + (to[n] - q) * k) : to; l.spot = this.spot[i]; l.fade = Math.min(1, l.fade + dt * 6); l.material.opacity = l.fade; l.scale.set(h * 4, h, 1); l.center.set(0.5 - l.off[0] / (tag * 4), 0.5 + l.off[1] / tag); });
  }

  // ---- 镜头：始终把球和所有真人都框进来，人聚拢时自动推近 ----
  #follow(s, ball, dt) {
    const w = this.w, P = w.pitch, L = this.fresh ? (this.lead = { x: 0, z: 0 }) : this.lead, kl = w.practice || this.wide ? 0 : 1 - Math.exp(-dt * 1.8), vel = (k) => (dt > 0 && L['p' + k] !== undefined && Math.abs(ball[k] - L['p' + k]) < 2 ? (ball[k] - L['p' + k]) / dt : 0); L.x += (clamp(vel('x') * 0.3, -3, 3) - L.x) * kl; L.z += (clamp(vel('z') * 0.15, -1.2, 1.2) - L.z) * kl; L.px = ball.x; L.pz = ball.z; /* 球往哪边去，镜头就先往哪边让一点 */ const pts = [[ball.x, 0, ball.z, 1.6]], near = (x, z, a, b, m) => { const dx = x - ball.x, dz = z - ball.z, k = clamp((b - Math.hypot(dx, dz)) / (b - a), 0, 1); if (k > 0) pts.push([ball.x + dx * k, 0, ball.z + dz * k, m]); }; /* 球附近的电脑球员和球门按远近渐渐进入取景范围，不会一下子跳进来 */ w.men.forEach((m, i) => { const o = 7 + i * STRIDE; if (s[o + 9] > 0.5) return; if (m.bot) return near(s[o], s[o + 1], 6, 10, 1.3); pts.push([s[o], 0, s[o + 1], 2]); }); if (this.wide || w.practice) for (const [x, y] of P.ring) pts.push([x, 0, y, 0.2]);
    const g = w.phase === 'play' ? w.ahead({ team: w.owner?.team ?? -1 }) : null; if (g) near(g.x, g.y, 15, 21, 1.4);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, , z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const el = w.practice || this.wide ? 0.68 : 0.5 + 0.18 * clamp((this.D - 31) / 17, 0, 1) /* 推近时压低，像场边的转播机位；拉远时抬高，看得清站位 */, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el)), up = new THREE.Vector3(0, Math.cos(el), -Math.sin(el)), t = new THREE.Vector3((x0 + x1) / 2 + L.x, 0.4, (z0 + z1) / 2 + L.z), th = Math.tan((this.cam.fov * Math.PI) / 360), tw = th * this.cam.aspect; let D = 21 + P.hx * 0.5;
    for (const [x, y, z, r] of pts) { const q = new THREE.Vector3(x, y, z).sub(t), f = q.dot(dir); D = Math.max(D, (Math.abs(q.x) + r) / (tw * 0.95) + f, (Math.abs(q.dot(up)) + r) / (th * 0.9) + f); }
    // 镜头当成有重量的摄像机：临界阻尼的弹簧，起步和停下都是渐渐的
    const V = this.pan ||= { x: 0, z: 0, d: 0 }, spring = (x, to, v, k) => { const f = Math.exp(-k * dt), o = x - to, u = (V[v] + k * o) * dt; V[v] = (V[v] - k * u) * f; return to + (o + u) * f; };
    if (this.fresh) { this.fresh = false; V.x = V.z = V.d = 0; this.look.copy(t); this.D = D; } else { this.look.set(spring(this.look.x, t.x, 'x', 3.8), 0.4, spring(this.look.z, t.z, 'z', 3.8)); this.D = spring(this.D, D, 'd', D > this.D ? 5.5 : 2.2); }
    { let m = this.D; const q = new THREE.Vector3(); const keep = (x, y, z, r) => { q.set(x, y, z).sub(this.look); const f = q.dot(dir); m = Math.max(m, (Math.abs(q.x) + r) / tw + f, (Math.abs(q.dot(up)) + r) / th + f); }; keep(ball.x, Math.min(ball.y, 4), ball.z, 0.5); w.men.forEach((k, i) => { const o = 7 + i * STRIDE; if (!k.bot && s[o + 9] <= 0.5) keep(s[o], 0, s[o + 1], 1); }); if (m > this.D) { this.D = m; V.d = Math.max(0, V.d); } } // 再快也不把球和真人甩出画面
    this.shake *= Math.exp(-dt * 7); const n = () => (Math.random() - 0.5) * this.shake * 2;
    if (this.cam.fov !== 27) { this.cam.fov = 27; this.cam.updateProjectionMatrix(); } this.cam.position.copy(this.look).addScaledVector(dir, this.D); this.cam.position.x += n(); this.cam.position.y += n(); this.cam.lookAt(this.look); this.cam.updateMatrixWorld();
  }
  // 进球一秒后切到进球者的特写，正好拍下他的庆祝
  #star(w) {
    const g = w.lastGoal; if (w.phase !== 'goal' || !g?.by || g.own || w.practice) { this.starOn = null; return null; } if (this.starOn !== g) { this.starOn = g; this.starT = w.t; this.starCut = false; }
    if (w.t - this.starT < 1) return null; const i = w.men.indexOf(g.by), r = this.people.rigs[i]; return r && !w.men[i].off ? { r, m: g.by, head: r.p[HEAD] } : null;
  }
  #hero({ r, head }, dt) {
    const S = this.w.pitch, first = !this.starCut; let a = this.starA; if (first) { // 挑一个看得到脸、没人挡、也不贴着围板的角度
      const men = this.people.rigs, g = this.starT % 2 > 1 ? 1 : -1; let best = 9; for (const t of [0.5, -0.5, 0.15, 0.95, -0.95, 1.4, -1.4]) { const b = r.yaw + t * g, sx = Math.sin(b), sz = Math.cos(b), x = r.hip.x + sx * 4.6, z = r.hip.z + sz * 4.6; let c = Math.abs(t) * 0.5 + Math.hypot(x - clamp(x, -S.hx + 0.5, S.hx - 0.5), z - clamp(z, -S.hy + 0.5, S.hy - 0.5)) * 0.7; men.forEach((q, i) => { if (q === r || this.w.men[i].off) return; const dx = q.root.x - r.hip.x, dz = q.root.z - r.hip.z, al = dx * sx + dz * sz; if (al > 0.2 && al < 5 && Math.abs(dx * sz - dz * sx) < 0.75) c += 0.9; }); if (c < best) { best = c; a = b; } } }
    else { const off = Math.atan2(Math.sin(r.yaw - a), Math.cos(r.yaw - a)); if (Math.abs(off) > 0.95) a += Math.sign(off) * Math.min(Math.abs(off) - 0.95, dt * 1.9); } /* 转过身去了，镜头也绕到前面 */
    const at = new THREE.Vector3(r.hip.x + Math.sin(a) * 4.6, 1.35, r.hip.z + Math.cos(a) * 4.6); this.starA = a; at.x = clamp(at.x, -S.hx + 0.5, S.hx - 0.5); at.z = clamp(at.z, -S.hy + 0.5, S.hy - 0.5);
    const d2 = Math.hypot(at.x - r.hip.x, at.z - r.hip.z); if (first && d2 < 2.4) { this.starA = a + Math.PI * 0.75; at.set(clamp(r.hip.x + Math.sin(this.starA) * 4.6, -S.hx + 0.5, S.hx - 0.5), 1.35, clamp(r.hip.z + Math.cos(this.starA) * 4.6, -S.hy + 0.5, S.hy - 0.5)); } // 贴着围板就换一边拍
    const look = new THREE.Vector3(r.hip.x, r.hip.y * 0.45 + head.y * 0.45, r.hip.z); if (first) { this.starCut = true; this.cam.position.copy(at); this.look.copy(look); } else { this.cam.position.lerp(at, 1 - Math.exp(-dt * 5)); this.look.lerp(look, 1 - Math.exp(-dt * 10)); }
    const d = this.cam.position.distanceTo(this.look); this.cam.fov = clamp((2 * Math.atan(1.05 / Math.max(1, d)) * 180) / Math.PI, 18, 46); this.cam.updateProjectionMatrix(); this.cam.lookAt(this.look); this.cam.updateMatrixWorld(); this.fresh = true;
  }
  #film(r, ball, dt) { // 回放：门后低机位或场边跟拍
    const g = r.goal, S = this.w.pitch, first = this.shotCam !== r; if (first) { this.shotCam = r; this.look.copy(ball); } this.look.lerp(ball, 1 - Math.exp(-dt * 11)); const at = new THREE.Vector3(), back = r.cut % 3;
    if (back === 0) at.set(g.x + g.nx * 5.5 + g.tx * (g.w + 3.4) * r.flip, 1.9, g.y + g.ny * 5.5 + g.ty * (g.w + 3.4) * r.flip); else if (back === 1) at.set(g.x - g.nx * 3.7 + g.tx * r.flip * 1.7, 2.9, g.y - g.ny * 3.7 + g.ty * r.flip * 1.7); else at.set(this.look.x * 0.75 + g.x * 0.1, 2.7, Math.min(S.hy + 1, this.look.z + 8.5));
    if (first) this.cam.position.copy(at); this.cam.position.lerp(at, 1 - Math.exp(-dt * 4)); const d = this.cam.position.distanceTo(this.look), fov = clamp(150 / Math.max(3, d) + 14, 20, 48); this.cam.fov = first ? fov : this.cam.fov + (fov - this.cam.fov) * (1 - Math.exp(-dt * 5)); this.cam.updateProjectionMatrix(); this.cam.lookAt(this.look.x, Math.max(0.7, this.look.y * 0.8), this.look.z); this.cam.updateMatrixWorld(); this.fresh = true;
  }
  // 掉帧就降一点分辨率，稳定后再慢慢升回来；降了没变快说明瓶颈不在像素，恢复清晰度，改为精简画面（少一半观众，关掉草叶、遮蔽与景深）。可能只是别的程序抢了一阵显卡：流畅半分钟就试着恢复，恢复后又慢就退回去，下次等更久
  pace(ms, now) {
    if (ms > 250 || now < this.calm) { this.times.length = 0; return; } this.times.push(ms); const mean = (l) => { const s = [...l].sort((a, b) => a - b).slice(0, Math.floor(l.length * 0.92)); return s.reduce((a, b) => a + b, 0) / s.length; }, tail = this.times.slice(-12); if (this.times.length < 45) { if (tail.length < 12 || mean(tail) < (this.floor || 17) * 1.25) return; this.times = tail; } /* 最近 12 帧明显变慢就马上反应，不等凑满 45 帧 */ const avg = mean(this.times), med = [...this.times].sort((a, b) => a - b)[this.times.length >> 1]; /* 偶尔卡一下不算，持续慢才算 */ this.times = []; this.fps = 1000 / avg;
    const slow = avg > (this.floor || 17) * 1.08; if (slow) { this.good = this.rest = 0; if (this.lite === false && now - this.probed < 6000) { this.probed = -1e9; this.wait = Math.min(480e3, this.wait * 2); this.lite = true; return; } if (now - (this.raised || -1e9) < 5000) { this.cap = this.scale * 0.95; this.wait = Math.min(480e3, (this.wait || 30e3) * 2); } this.tries = (this.tries || 0) + 1; if (this.tries === 1) { this.before = med; this.from = this.scale; } else if (this.tries > 2 && med > this.before * 0.93) { if (this.lite) this.floor = avg; this.lite = true; this.scale = this.from; this.tries = 0; return; } if (this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.84); } else this.lite = true; }
    else { this.tries = 0; if (this.floor && avg < this.floor * 0.8) this.floor = 0; if (avg > (this.floor || 17) * 1.03) this.good = 0; /* 刚好够用就别再往上加 */ if (++this.good > 9 && this.scale < Math.min(1, this.cap) - 0.02) { this.good = 0; this.raised = now; this.scale = Math.min(this.cap, this.scale * 1.1); }
      if (avg > 18 || (!this.lite && this.cap >= 1)) this.rest = 0; else if (!this.rest) this.rest = now; else if (now - this.rest > (this.wait ||= 30e3)) { this.rest = 0; if (this.cap < 1) this.cap = Math.min(1, this.cap * 1.12); else { this.lite = false; this.probed = now; } } }
  }
}
