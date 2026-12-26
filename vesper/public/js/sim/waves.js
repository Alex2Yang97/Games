// 海浪：模拟和画面用同一条公式，船、人和看到的浪永远对得上。
import { clamp } from './rng.js';
// 每列浪：方向、波长、浪高
const L = [[0.86, 0.51, 41, 0.36], [0.35, 0.94, 25, 0.23], [0.99, -0.14, 15.5, 0.13], [-0.42, 0.91, 9.3, 0.075], [0.7, -0.71, 5.6, 0.042], [0.1, 1, 3.4, 0.022]].map(([x, z, l, a]) => { const d = Math.hypot(x, z), k = 6.2832 / l; return { kx: x / d * k, kz: z / d * k, w: Math.sqrt(9.81 * k) * 0.86, a }; });
export const seaState = (rain, fog = 1) => 0.62 + 1.25 * rain + 0.1 * Math.min(3, fog - 1); // 风浪大小跟天气走
export const shoal = (bed) => clamp(-bed / 7, 0, 1); // 水越浅浪越小
// 返回水面高度；斜率写进 out[0]、out[1]
export function wave(x, z, t, k, out) { let h = 0, sx = 0, sz = 0; for (const q of L) { const p = q.kx * x + q.kz * z - q.w * t, e = Math.exp(Math.sin(p) - 1), a = q.a * k * 2; h += a * (e - 0.466); const d = a * e * Math.cos(p); sx += d * q.kx; sz += d * q.kz; } if (out) { out[0] = sx; out[1] = sz; } return h; }
export const sea = { t: 0, k: 0.62 }; // 当前时间和风浪，由 Game 每步写入
export function seaAt(g, x, z, out) { const b = g.terrain(x, z); if (b >= 0) { if (out) out[0] = out[1] = 0; return 0; } return wave(x, z, sea.t, sea.k * shoal(b), out); }
const f = (v) => (Number.isInteger(v) ? v + '.' : v.toFixed(5));
export const WAVE_GLSL = `const vec4 WV[ 6 ] = vec4[ 6 ]( ${L.map((q) => `vec4( ${f(q.kx)}, ${f(q.kz)}, ${f(q.w)}, ${f(q.a)} )`).join(', ')} );
vec3 seaWave( vec2 p, float t, float k, float cut ) { vec3 r = vec3( 0. ); for ( int i = 0; i < 6; i ++ ) { vec4 q = WV[ i ]; float fade = 1. - smoothstep( .25, .8, length( q.xy ) * cut * .32 ); if ( fade <= 0. ) continue; float h = dot( q.xy, p ) - q.z * t, e = exp( sin( h ) - 1. ), a = q.w * k * 2. * fade; r.x += a * ( e - .466 ); r.yz += a * e * cos( h ) * q.xy; } return r; }`;
