// 把所有画面部件装在一起，按固定顺序更新。
import * as THREE from 'three';
import { Gfx, G } from './gfx.js';
import { buildTextures, loadRooms } from './tex.js';
import { Probe } from './probe.js';
import { Sky } from './sky.js';
import { Terrain } from './terrain.js';
import { buildRoads } from './roads.js';
import { City } from './city.js';
import { Lights } from './lights.js';
import { Rooms, ROOM_MODELS } from './rooms.js';
import { Trees, Shrubs, loadLeaves } from './nature.js';
import { Props, PROP_MODELS, FIT_MODELS, loadScans } from './props.js';
import { LIFE_MODELS } from './life.js';
import { loadModels } from './models.js';
import { CAR_MODELS } from './cars.js';
import { PEOPLE_MODELS, loadSkins } from './people.js';
import { seaState, wave, shoal } from '../sim/waves.js';

export class Stage {
  constructor(canvas) { this.gfx = new Gfx(canvas); this.scene = this.gfx.scene; this.cam = this.gfx.cam; }
  async build(w, ground, step) {
    const g = this.gfx, models = loadModels([...CAR_MODELS, ...PEOPLE_MODELS, ...PROP_MODELS, ...ROOM_MODELS, ...LIFE_MODELS, ...FIT_MODELS]); await step(0.3); const tex = Promise.all([buildTextures(g.r), loadRooms(g.r), loadLeaves(), loadScans(g.r)]); this.lights = new Lights(g); this.probe = new Probe(g); this.sky = new Sky(g); await step(0.38);
    await tex; this.terrain = new Terrain(g, w); await step(0.5); buildRoads(g, w); await step(0.58); this.city = new City(g, w); await step(0.7); this.trees = new Trees(g, w); this.shrubs = new Shrubs(g, this.terrain); await step(0.78); this.models = await models; this.models.skins = await loadSkins(g.r); this.city.setFit(FIT_MODELS.map((k) => this.models[k])); this.props = new Props(g, w, ground, this.models); this.rooms = new Rooms(g, w); this.w = w; this.ground = ground; this.lampAt = { x: 1e9, z: 0 };
    this.sky.apply(); this.sky.clouds.all(); this.sky.updateEnv(true);
  }
  // 灯光图里不会动的灯：走远了或街区变了才重新收集
  staticLamps(x, z) { if (!this.city.lampsDirty && Math.hypot(x - this.lampAt.x, z - this.lampAt.z) < 30) return; this.city.lampsDirty = false; this.lampAt = { x, z }; const L = this.lights; L.begin(); this.props.lamps(L, x, z); for (const c of this.city.chunks.values()) if (c.lamps) for (let i = 0; i < c.lamps.length; i += 7) { const a = c.lamps; if (Math.abs(a[i] - x) < 190 && Math.abs(a[i + 2] - z) < 190) L.add(a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4], a[i + 5], a[i + 6]); } L.endStatic(); }
  prepare(dt, focus, nav, time) { // 画面更新，不含角色和车
    const c = this.cam.position, k = this.sea = G.uSea.value = seaState(G.uRain.value, this.sky.w.fog); G.uWt.value = time; const bed = this.ground.terrain(c.x, c.z); G.uUnder.value = bed < 0 && c.y < wave(c.x, c.z, time, k * shoal(bed)) ? 1 : 0; this.gfx.under = G.uUnder.value; this.city.update(focus.x, focus.z, this.gfx.quality ? 300 : 200); this.trees.update(focus.x, focus.z); this.props.update(dt, focus.x, focus.z, nav, this.ground, time); this.staticLamps(focus.x, focus.z); this.lights.reset(); this.props.uH.value = this.gfx.H * this.gfx.scale;
  }
  finish(dt, focus) {
    const g = this.gfx, cam = this.cam; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const sun = this.sky.update(dt, cam); this.terrain.update(cam, g.quality); this.terrain.around(focus.x, focus.z); this.shrubs.update(g.quality); _f.set(0, 0, -1).applyQuaternion(cam.quaternion); this.lights.render(focus.x + _f.x * 70, focus.z + _f.z * 70); g.shadows(focus, this.sky.lightDir); g.render(sun); if (!G.uUnder.value) this.probe.update(_p.set(focus.x, focus.y + 1.2, focus.z), g.quality);
  }
}
const _f = new THREE.Vector3(), _p = new THREE.Vector3();
