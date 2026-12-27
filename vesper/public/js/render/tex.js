// 贴图：地面和墙面的照片材质（tools/surf.py 整理，Poly Haven，CC0），以及现画的噪声。
import * as THREE from 'three';
import { G, Pass } from './gfx.js';
export const T = { ASPHALT: 0, PAVING: 1, GRASS: 2, ROCK: 3, SAND: 4, DIRT: 5, BRICK: 6, PLASTER: 7, ROOF: 8, TILE: 9, METAL: 10, COBBLE: 11, BARK: 12, WOOD: 13, BRICK_RED: 14, BRICK_YELLOW: 15, BRICK_MIX: 16, BRICK_LONG: 17, SANDSTONE: 18, GRANITE: 19, CONCRETE: 20, FACADE: 21, STUCCO: 22, SIDING: 23, SLAB: 24, PARQUET: 25, MARBLE: 26, LITTER: 27, MEADOW: 28, CRACK: 29, GRAVEL: 30 };
const NOISE = /* glsl */`
float h2( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 h22( vec2 p ) { return vec2( h2( p ), h2( p + 71.7 ) ); }
float vn( vec2 p, float per ) { vec2 i = floor( p ), f = fract( p ); f = f * f * f * ( f * ( f * 6. - 15. ) + 10. ); return mix( mix( h2( mod( i, per ) ), h2( mod( i + vec2( 1., 0. ), per ) ), f.x ), mix( h2( mod( i + vec2( 0., 1. ), per ) ), h2( mod( i + 1., per ) ), f.x ), f.y ); }
float fb( vec2 uv, float per, int o ) { float s = 0., a = .5, n = 0.; for ( int i = 0; i < o; i ++ ) { s += a * vn( uv * per + float( i ) * 13.7 * 0., per ); n += a; a *= .5; per *= 2.; } return s / n; }
vec3 vor( vec2 uv, float per ) { vec2 p = uv * per, i = floor( p ), f = fract( p ); float d1 = 9., d2 = 9., id = 0.; for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { vec2 g = vec2( x, y ), o = h22( mod( i + g, per ) ); float d = length( g + o - f ); if ( d < d1 ) { d2 = d1; d1 = d; id = h2( mod( i + g, per ) + 5. ); } else if ( d < d2 ) d2 = d; } return vec3( d1, d2, id ); }
`;
const get = async (f) => { const r = await fetch(`textures/${f}.webp`); if (!r.ok) throw new Error(`缺少贴图 ${f}`); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
// 每层两张图：_a 左半是颜色、右半是第四个通道；_b 四格各是一个通道。边解码边传给显卡，拼成两组贴图数组
let busy = 0; const wait = []; // 同时最多解码 6 张，省内存
const turn = async (f) => { if (busy >= 6) await new Promise((ok) => wait.push(ok)); else busy++; try { return await f(); } finally { const n = wait.shift(); if (n) n(); else busy--; } };
export async function loadLayers(r, names, W, H, wrap, solo) { // solo：只有颜色 _a 和深度 _d
  const n = names.length, small = (navigator.deviceMemory || 8) < 8 ? 2 : 1, w = W / small, h = H / small, ani = Math.min(wrap ? 8 : 4, r.capabilities.getMaxAnisotropy()), ws = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(w, h, n, { depth: n, depthBuffer: false, generateMipmaps: false }); Object.assign(t.texture, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: ws, wrapT: ws, anisotropy: ani }); return t; }, A = mk(), B = solo ? null : mk(), u = { tS: { value: null }, tD: { value: null } };
  const pa = new Pass('uniform sampler2D tS; void main() { vec2 q = vec2( vUv.x * .5, vUv.y ); gl_FragColor = vec4( texture2D( tS, q ).rgb, texture2D( tS, q + vec2( .5, 0. ) ).r ); }', u), pb = new Pass('uniform sampler2D tS; void main() { vec2 q = vUv * .5; gl_FragColor = vec4( texture2D( tS, q ).r, texture2D( tS, q + vec2( .5, 0. ) ).r, texture2D( tS, q + vec2( 0., .5 ) ).r, texture2D( tS, q + .5 ).r ); }', u);
  if (solo) { // 颜色和深度各一个文件
    const pc = new Pass('uniform sampler2D tS, tD; void main() { gl_FragColor = vec4( texture2D( tS, vUv ).rgb, texture2D( tD, vUv ).r ); }', u), up = (im) => { const x = new THREE.Texture(im); x.flipY = false; x.generateMipmaps = false; x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; return x; };
    await Promise.all(names.map((k, i) => turn(async () => { const [a, b] = await Promise.all([get(k + '_a'), get(k + '_d')]), x = up(a), y = up(b); u.tS.value = x; u.tD.value = y; const old = r.getRenderTarget(); pc.render(r, A, i); r.setRenderTarget(old); x.dispose(); y.dispose(); a.close(); b.close(); })));
  } else await Promise.all(names.flatMap((k, i) => [[A, pa, 'a'], [B, pb, 'b']].map(([t, p, s]) => turn(async () => { const im = await get(k + '_' + s), x = new THREE.Texture(im); x.flipY = false; x.generateMipmaps = false; x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; u.tS.value = x; const old = r.getRenderTarget(); p.render(r, t, i); r.setRenderTarget(old); x.dispose(); im.close(); }))));
  const gl = r.getContext(); for (const t of solo ? [A] : [A, B]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(t.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } r.resetState(); return [A.texture, B?.texture];
}
export async function buildTextures(r) { // 噪声现画，材质读照片
  const N = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  new Pass(NOISE + 'void main() { gl_FragColor = vec4( fb( vUv, 5., 7 ), fb( vUv.yx + .31, 9., 6 ), fb( vUv + .67, 17., 5 ), vor( vUv, 12. ).x ); }').render(r, N); r.setRenderTarget(null); G.uNoise.value = N.texture;
  [G.uAlb.value, G.uNor.value] = await loadLayers(r, Object.values(T).map((i) => 's_' + i), 1024, 1024, true);
}
// 窗户后面的房间（tools/rooms.py 渲染）：店面每间两层，后一层是贴着橱窗的陈列；楼上每间一层
export const SHOPS = 16, FLATS = 15;
export const roomNames = [Array.from({ length: SHOPS * 2 }, (_, i) => `r_${i >> 1}${i & 1 ? 'f' : 'b'}`), Array.from({ length: FLATS }, (_, i) => `h_${i}`)];
export const ROOMS = { tRm: { value: null }, tFl: { value: null } };
export async function loadRooms(r) { const [a, b] = await Promise.all([loadLayers(r, roomNames[0], 2048, 896, false, true), loadLayers(r, roomNames[1], 1024, 896, false, true)]); ROOMS.tRm.value = a[0]; ROOMS.tFl.value = b[0]; }
