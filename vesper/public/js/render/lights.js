// 灯光图：把附近所有路灯、招牌、车灯俯视画进一张贴图，任何材质只需采样一次。
// 几百盏灯的开销和一盏差不多。
import * as THREE from 'three';
import { G, raw } from './gfx.js';
const MAX = 3000, SPAN = 320, SZ = 512;
export class Lights {
  constructor(gfx) {
    this.g = gfx; this.rt = new THREE.WebGLRenderTarget(SZ, SZ, { type: THREE.HalfFloatType, depthBuffer: false }); G.uLampMap.value = this.rt.texture; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n) => new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.P = at(4)); g.setAttribute('aL', this.L = at(3)); g.setAttribute('aD', this.D = at(3));
    const m = new THREE.ShaderMaterial({ uniforms: { uR: G.uLampRect }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 aP; attribute vec3 aL, aD; uniform vec4 uR; varying vec2 q; varying vec4 c; varying float t; void main() { q = position.xy; t = aD.z; vec2 w = t > .5 ? aP.xz + aD.xy * ( q.y * .5 + .5 ) * aP.w + vec2( - aD.y, aD.x ) * q.x * aP.w * .55 : aP.xz + q * aP.w; c = vec4( aL, aP.y ); gl_Position = vec4( ( w - uR.xy ) * uR.z * 2., 0., 1. ); }',
      fragmentShader: 'varying vec2 q; varying vec4 c; varying float t; void main() { float a; if ( t > .5 ) { float u = q.y * .5 + .5, w = ( .13 + u * .85 ), s = 1. - smoothstep( w * .35, w, abs( q.x ) ); a = s * smoothstep( 0., .07, u ) * pow( 1. - u, 1.6 ) * 1.5; } else { float d = dot( q, q ); a = max( 0., 1. - d ); a = a * a * ( .16 + 1.15 / ( 1. + d * 15. ) ); } vec3 l = c.rgb * a; gl_FragColor = vec4( l, ( l.r + l.g + l.b ) * c.a ); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.n = this.ns = 0;
  }
  begin() { this.n = 0; } endStatic() { this.ns = this.n; this.full = true; } reset() { this.n = this.ns; }
  add(x, y, z, r, cr, cg, cb) { const i = this.n; if (i >= MAX) return; this.n++; this.P.array.set([x, y, z, r], i * 4); const L = this.L.array, D = this.D.array; L[i * 3] = cr; L[i * 3 + 1] = cg; L[i * 3 + 2] = cb; D[i * 3 + 2] = 0; }
  cone(x, y, z, dx, dz, len, cr, cg, cb) { const i = this.n; if (i >= MAX) return; this.n++; const P = this.P.array, L = this.L.array, D = this.D.array; P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 2] = z; P[i * 4 + 3] = len; L[i * 3] = cr; L[i * 3 + 1] = cg; L[i * 3 + 2] = cb; D[i * 3] = dx; D[i * 3 + 1] = dz; D[i * 3 + 2] = 1; }
  render(cx, cz) {
    const px = SPAN / SZ; G.uLampRect.value.set(Math.round(cx / px) * px, Math.round(cz / px) * px, 1 / SPAN, 1); const from = this.full ? 0 : this.ns; for (const a of [this.P, this.L, this.D]) { a.clearUpdateRanges(); a.addUpdateRange(from * a.itemSize, Math.max(1, this.n - from) * a.itemSize); a.needsUpdate = true; } this.full = false;
    this.mesh.geometry.instanceCount = this.n; const r = this.g.r; r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(null);
  }
}
