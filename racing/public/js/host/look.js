// 画质：调色曲线、环境反射、路面颗粒、车影、夜景泛光
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { canvasTex, seeded } from './geo.js';

// 调色直接写进材质着色器，不需要额外的全屏处理：高光柔和收拢，暗部略沉，颜色稍浓
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure; float p = max( color.r, max( color.g, color.b ) );
  if ( p > .76 ) { float n = 1. - .0576 / ( p - .52 ); color = mix( color * n / p, vec3( n ), 1. - 1. / ( .15 * ( p - n ) + 1. ) ); }
  color = mix( color, color * color * ( 3. - 2. * color ), .2 );
  return max( mix( vec3( dot( color, vec3( .2126, .7152, .0722 ) ) ), color, 1.1 ), 0. ); }`);

// 在赛道上空拍一张周围的实景，作为车漆、玻璃和路面的反射；每条赛道只拍一次
export function surroundings(renderer, scene, T) {
  const p = T.at(T.length * 0.12), pm = new THREE.PMREMGenerator(renderer), fog = scene.fog; scene.fog = null;
  const rt = pm.fromScene(scene, 0, 0.3, 1000, { position: new THREE.Vector3(p.x, p.y + 5, p.z) }); scene.fog = fog; pm.dispose(); return rt;
}

let grain; // 路面颗粒的法线贴图，各赛道共用
export function roadGrain() {
  if (grain) return grain; const S = 512, h = new Float32Array(S * S), R = seeded(7), at = (a, b) => h[((b + S) % S) * S + ((a + S) % S)];
  for (let k = 0; k < 26000; k++) { const x = (R() * S) | 0, y = (R() * S) | 0, a = R(), r = 1 + ((R() * 2) | 0); for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) h[((y + j + S) % S) * S + ((x + i + S) % S)] = a; }
  grain = canvasTex(S, S, (g) => { const im = g.createImageData(S, S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) im.data.set([128 + (at(x - 1, y) - at(x + 1, y)) * 70, 128 + (at(x, y - 1) - at(x, y + 1)) * 70, 255, 255], (y * S + x) * 4); g.putImageData(im, 0, 0); }, { data: true });
  grain.repeat.set(5, 5); return grain;
}

// 流畅档的车影：把车身沿阳光方向压平到路面，每辆车只多一次绘制
const P = new THREE.Matrix4();
export function flatShadow(body, shape, L, opacity) {
  const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: '#05060c', transparent: true, opacity, depthFunc: THREE.LessDepth, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 1;
  return { mesh: m, update(x, y, z, p) {
    const s = p.slope || 0, a = -s * p.tx, c = -s * p.tz, k = 1 / (a * L.x + L.y + c * L.z), d = a * x + y + c * z + 0.14, X = L.x * k, Y = L.y * k, Z = L.z * k;
    P.set(1 - X * a, -X, -X * c, X * d, -Y * a, 1 - Y, -Y * c, Y * d, -Z * a, -Z, 1 - Z * c, Z * d, 0, 0, 0, 1); body.updateWorldMatrix(true, false); m.matrix.multiplyMatrices(P, body.matrixWorld); m.matrixWorldNeedsUpdate = true;
  } };
}

// 夜景泛光：所有分屏画完后，对整张画面统一做一次，开销与分屏数量无关。
// 夜景先画到自己的抗锯齿缓冲，只展开一次，省掉在画布上来回读写。取样限制在各自的格子里，光不会漏到别人的画面
export function makeGlow(renderer) {
  const V = (value) => ({ value }), quad = new FullScreenQuad(), blank = new THREE.Scene(), eye = new THREE.Camera(), size = new THREE.Vector2(); let rt = null, mips = [], W = 0, H = 0;
  const make = (body, extra) => new THREE.ShaderMaterial({ uniforms: { t: V(null), px: V(new THREE.Vector2()), grid: V(new THREE.Vector2(1, 1)), k: V(1), lo: V(0.72), s: V(null) }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D t;uniform vec2 px,grid;uniform float k,lo;vec3 S(vec2 o){vec2 c=floor(u*grid);return texture2D(t,clamp(u+o*px,c/grid+px,(c+1.)/grid-px)).rgb;}\n${body}`, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const box = 'vec3 c=(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.25;';
  const tent = 'vec3 c=S(vec2(0))*4.+(S(vec2(1,0))+S(vec2(-1,0))+S(vec2(0,1))+S(vec2(0,-1)))*2.+S(vec2(1,1))+S(vec2(-1,1))+S(vec2(1,-1))+S(vec2(-1,-1));c/=16.;';
  const bright = make(`void main(){${box}float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*c*smoothstep(lo,1.,l),1.);}`), down = make(`void main(){${box}gl_FragColor=vec4(c,1.);}`),
    up = make(`void main(){${tent}gl_FragColor=vec4(c,1.);}`, { blending: THREE.AdditiveBlending, transparent: true }),
    out = make(`uniform sampler2D s;void main(){vec3 a=texture2D(s,u).rgb,c=S(vec2(0));c=sqrt(c)*k*smoothstep(0.,.12,sqrt(max(c.r,max(c.g,c.b))));gl_FragColor=vec4(1.-(1.-a)*(1.-min(c,1.)),1.);}`);
  function resize() { renderer.getDrawingBufferSize(size); if (size.x === W && size.y === H) return; api.free(); W = size.x; H = size.y; rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', resolveDepthBuffer: false }); rt.isXRRenderTarget = true; /* 让 three 按最终画面的方式输出颜色 */ rt.scissorTest = true; mips = [4, 8, 16, 32].map((d) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(W / d)), Math.max(1, Math.round(H / d)), { type: THREE.HalfFloatType, depthBuffer: false })); }
  const pass = (m, tex, w, h, cols, rows, to) => { const q = m.uniforms; q.t.value = tex; q.px.value.set(1 / w, 1 / h); q.grid.value.set(cols, rows); quad.material = m; renderer.setRenderTarget(to); quad.render(renderer); };
  const api = {
    // 画一个分屏；这里先不合并抗锯齿缓冲（samples = 0 让 three 跳过），等全部画完后在 render() 里合并一次
    view(scene, cam, x, y, w, h) { resize(); const p = renderer.getPixelRatio(); rt.viewport.set(x, y, w, h).multiplyScalar(p).round(); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt); rt.samples = 0; renderer.render(scene, cam); rt.samples = 4; },
    render(cols, rows, k, lo) {
      const auto = renderer.autoClear; renderer.setScissorTest(false); renderer.autoClear = false;
      // 合并也受裁剪区限制：必须先关掉裁剪，否则只有最后一个分屏会更新，其余停在旧画面
      rt.scissorTest = false; renderer.setRenderTarget(rt); renderer.render(blank, eye); rt.scissorTest = true;
      bright.uniforms.lo.value = lo; pass(bright, rt.texture, W, H, cols, rows, mips[0]); for (let i = 1; i < mips.length; i++) pass(down, mips[i - 1].texture, mips[i - 1].width, mips[i - 1].height, cols, rows, mips[i]);
      for (let i = mips.length - 1; i > 0; i--) pass(up, mips[i].texture, mips[i].width, mips[i].height, cols, rows, mips[i - 1]);
      const css = renderer.getSize(size); renderer.setRenderTarget(null); renderer.setViewport(0, 0, css.x, css.y); out.uniforms.k.value = k; out.uniforms.s.value = rt.texture; pass(out, mips[0].texture, mips[0].width, mips[0].height, cols, rows, null);
      renderer.setScissorTest(true); renderer.autoClear = auto;
    },
    free() { rt?.dispose(); mips.forEach((m) => m.dispose()); rt = null; mips = []; W = H = 0; },
  };
  return api;
}
