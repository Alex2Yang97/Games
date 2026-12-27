// 街景倒影：以玩家为中心，每帧只画立方体的一个面，六帧拼成一张周围街道的环境图；新旧两张之间慢慢过渡。
// 透明通道里存的是距离，取样时据此修正视差，车开到哪、橱窗在哪，照出来的东西都对得上位置。
import * as THREE from 'three';
import { G } from './gfx.js';

export const PROBE_LAYER = 2;
export class Probe {
  constructor(gfx) {
    this.g = gfx; this.size = 512; this.make(); this.step = 0; this.n = 0; this.cur = 0; this.cc = new THREE.CubeCamera(0.4, 4200, this.t[0]); this.cc.children.forEach((c) => c.layers.set(PROBE_LAYER)); this.cc.coordinateSystem = gfx.r.coordinateSystem; this.cc.updateCoordinateSystem(); this.at = [0, 1, 2].map(() => new THREE.Vector3(0, -999, 0));
  }
  make() { this.t?.forEach((t) => t.dispose()); this.t = [0, 1, 2].map(() => new THREE.WebGLCubeRenderTarget(this.size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })); G.uPbOn.value = 0; this.n = 0; this.step = 0; }
  // 必须排在主画面之后：阴影图由主画面那次更新，这里直接沿用
  update(at, quality) {
    if (quality === 0) { G.uPbOn.value = 0; this.n = 0; this.step = 0; return; } const sz = quality === 2 ? 512 : 256; if (sz !== this.size) { this.size = sz; this.make(); }
    const jump = this.n && this.at[this.cur].distanceToSquared(at) > 3600; if (jump) { this.step = 0; this.n = 0; G.uPbOn.value = 0; } // 换了地方：先别用旧的
    for (let i = this.n ? 1 : 6; i > 0; i--) this.face(at);
  }
  face(at) {
    const r = this.g.r, sc = this.g.scene, k = (this.cur + 1) % 3, t = this.t[k]; if (!this.step) { this.at[k].copy(at); this.cc.position.copy(at); this.cc.updateMatrixWorld(true); }
    const auto = sc.matrixWorldAutoUpdate; sc.matrixWorldAutoUpdate = false; t.texture.generateMipmaps = this.step === 5; G.uPbW.value = 1; r.setRenderTarget(t, this.step); r.render(sc, this.cc.children[this.step]); r.setRenderTarget(null); G.uPbW.value = 0; sc.matrixWorldAutoUpdate = auto;
    if (++this.step === 6) { const old = this.n ? this.cur : k; this.step = 0; this.cur = k; this.n++; G.uPbA.value = this.t[old].texture; G.uPbB.value = this.t[k].texture; G.uPbPA.value.copy(this.at[old]); G.uPbPB.value.copy(this.at[k]); G.uPbOn.value = 1; }
    G.uPbK.value = this.step ? this.step / 6 : 0;
  }
}
