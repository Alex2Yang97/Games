// 城市：体块常驻，细节按 128 米街区在后台流式生成。
import * as THREE from 'three';
import { lit, raw, G } from './gfx.js';
import { Emit, emitMass, MAT } from './build.js';
import { HALF, SIZE, WIDE } from '../sim/world.js';

const CH = 128, NC = SIZE / CH, NX = WIDE / CH; // 编号 = 列 × NC + 行
const H1 = ['暮湾茶室', 'NOON & SALT', '老周面馆', 'KITE RECORDS', '潮汐书店', 'BLUE HERON', '一号照相', 'PAPER MOON', '海风药房', 'ORCHARD ST.', '灯笼酒馆', 'SEVEN KNOTS', '阿梨水果', 'LOW TIDE BAR', '南来杂货', 'COPPER POT', '夜航咖啡', 'VELVET HOUR', '金鳞海鲜', 'STATIC FM', '小满裁缝', 'HARBOR DELI', '云上理发', 'LUCKY FERRY', '折纸鞋店', 'OCTO ARCADE', '三更粥铺', 'SUNDIAL', '白鹭洗衣', 'GLASSWORKS', '归帆旅店', 'NIGHT MARKET'];
const V1 = ['茶餐室', '夜航船', '面馆', '灯笼巷', '当铺', '海味', '药房', '桌球室', '照相馆', '旅店', '唱片行', '粥铺', '裁缝铺', '电玩城', '跌打', '麻辣烫', '冰室', '书局', '钟表行', '花店', '烧腊', '理发厅', '杂货铺', '小酒馆', '糖水', '牙科', '五金行', '鱼蛋', '卡拉厅', '渔具', '点心', '修表'];
export function signAtlas() {
  const S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, S, S); c.textAlign = 'center'; c.textBaseline = 'middle';
  const pal = [['#ffefd2', '#7a1f1a'], ['#ff5c7a', '#160a12'], ['#59e4ff', '#071420'], ['#ffc14d', '#2a1406'], ['#f7f7ee', '#174a48'], ['#b98aff', '#120a20'], ['#7dffb0', '#06180f'], ['#1a1a1a', '#ffd35e'], ['#ffffff', '#22408a'], ['#c02a20', '#fff1d8']];
  H1.forEach((t, i) => { const x = (i % 4) * 512, y = S - 128 - Math.floor(i / 4) * 128, [f, b] = pal[(i * 7) % 10]; c.fillStyle = b; c.fillRect(x, y, 512, 128); c.strokeStyle = f; c.globalAlpha = 0.6; c.lineWidth = 5; c.strokeRect(x + 10, y + 10, 492, 108); c.globalAlpha = 1; c.fillStyle = f; const zh = /[\u4e00-\u9fff]/.test(t); c.font = zh ? '900 76px "PingFang SC","Microsoft YaHei",sans-serif' : `${i % 3 ? 800 : 700} 62px ${i % 3 ? '"Avenir Next","Segoe UI",sans-serif' : 'Georgia,serif'}`; c.fillText(t, x + 256, y + 68, 460); });
  V1.forEach((t, i) => { const x = (i % 16) * 128, y = 512 - (i >> 4) * 512, [f, b] = pal[(i * 3 + 1) % 10]; c.fillStyle = b; c.fillRect(x, y, 128, 512); c.strokeStyle = f; c.lineWidth = 5; c.strokeRect(x + 9, y + 9, 110, 494); c.fillStyle = f; const n = t.length, s = Math.min(104, 440 / n); c.font = `900 ${s}px "PingFang SC","Microsoft YaHei",sans-serif`; [...t].forEach((q, k) => c.fillText(q, x + 64, y + 256 + (k - (n - 1) / 2) * s * 1.12)); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}
const FC = /* glsl */`
float st = floor( vG.x + .5 ), sd = vG.y, dist = length( vWPos - cameraPosition ); vec3 base = vCol * vCol; base = mix( vec3( dot( base, vec3( .3, .55, .15 ) ) ), base, .72 ) * .82; vec3 wn = inverseTransformDirection( normalize( vNormal ), viewMatrix ), vd = normalize( vWPos - cameraPosition ); vec4 ns = texture2D( uNoise, vec2( vF.x + vWPos.y * .3, vWPos.y ) * .021 + sd ); fR = .88; fM = 0.; fD = vec2( 0. ); vec3 col = base;
if ( st >= 20. ) {
  if ( st == 20. ) { col = alb( 8., vWPos.xz * .14 ).rgb * ( .7 + .6 * texture2D( uNoise, vWPos.xz * .02 ).r ) * base * 3.2; fR = .95; float pd = smoothstep( .55, .62, texture2D( uNoise, vWPos.xz * .03 ).g ); fR = mix( fR, .08, pd * uWet ); col *= 1. - .4 * uWet; }
  else if ( st == 21. ) { col = base * alb( 7., vF.xy * .2 ).rgb; fR = .7; }
  else if ( st == 22. ) { fM = .75; fR = .42 + .25 * ns.r; col = base * ( .8 + .3 * ns.g ); }
  else if ( st == 23. ) { vec3 s = texture2D( tSign, vF.xy ).rgb; s *= s; float fl = sd > .93 ? step( .25, fract( sin( floor( uTime * 9. ) * 12.7 + sd * 90. ) * 437. ) ) : 1.; col = s * .6; totalEmissiveRadiance += s * vG.w * fl * mix( .25, 1.5, max( uNight, uWet * .4 ) ); fR = .3; }
  else if ( st == 24. ) { col = base * alb( 7., vF.xy * .25 ).rgb * ( .8 + .3 * ns.r ); }
  else if ( st == 25. ) { col = base * .25; fR = .08; }
  else if ( st == 26. ) { col = base * alb( 9., vF.xy * .16 ).rgb * 1.2; fD = ( nor( 9., vF.xy * .16 ).rg - .5 ) * 1.4; fR = .75; }
  else if ( st == 27. ) { col = mix( base, vec3( .75, .72, .66 ), step( .5, fract( vF.x * 1.6 ) ) * step( .35, fract( sd * 7. ) ) ) * .9; fR = .95; totalEmissiveRadiance += col * vec3( 1., .7, .42 ) * uNight * .1; }
  else if ( st == 28. ) { col = base * ( .7 + .5 * texture2D( uNoise, vF.xy * vec2( .9, .08 ) ).b ); fR = .7; }
  else if ( st == 29. ) { vec3 l = alb( 2., ( vWPos.xz + vWPos.y ) * .7 ).rgb; col = l * 1.3 * ( .5 + .7 * clamp( vF.y, 0., 1. ) ); fD = ( nor( 2., ( vWPos.xz + vWPos.y ) * .7 ).rg - .5 ) * 2.; }
  else if ( st == 30. ) { totalEmissiveRadiance += base * vG.w * mix( .12, 2.6, max( uNight, uWet * .35 ) ); }
  else if ( st == 31. ) { col = base * .5; fR = .04; }
  else if ( st == 33. ) { vec2 q = vF.xy; if ( sd < .3 ) { float pw = .16, row = floor( q.y / pw ), jx = q.x + row * .73, pl = floor( jx / 1.4 ); vec2 f = vec2( fract( jx / 1.4 ), fract( q.y / pw ) ); float h = fract( sin( dot( vec2( pl, row ), vec2( 12.9, 78.2 ) ) ) * 437.5 ); col = mix( vec3( .19, .1, .05 ), vec3( .3, .17, .085 ), h ) * ( .72 + .5 * texture2D( uNoise, vec2( q.x * .35 + h * 7., q.y * 3.4 ) ).b ); float g = max( smoothstep( .05, .0, min( f.y, 1. - f.y ) ), smoothstep( .004, .0, min( f.x, 1. - f.x ) ) ); col *= 1. - .6 * g * ( 1. - smoothstep( .02, .08, fwidth( q.y ) ) ); fR = .3 + .2 * h; }
    else if ( sd < .6 ) { vec2 g = q / .4, f = abs( fract( g ) - .5 ); float ck = mod( floor( g.x ) + floor( g.y ), 2. ); col = mix( vec3( .5, .49, .46 ), vec3( .2, .22, .22 ), ck ) * ( .85 + .25 * texture2D( uNoise, q * .3 ).r ); col *= 1. - .4 * smoothstep( .485, .497, max( f.x, f.y ) ); fR = .16; }
    else { vec2 g = q / .6, f = abs( fract( g ) - .5 ); float n = texture2D( uNoise, q * 2.3 ).g; col = vec3( .12, .1, .09 ) * ( .7 + .7 * n ); { vec2 c = q / .034, i = floor( c ); float h = fract( sin( dot( i, vec2( 127.1, 311.7 ) ) ) * 43758.5 ), h2 = fract( h * 91.7 ); vec2 o = fract( c ) - .5 - ( vec2( h2, fract( h * 37.3 ) ) - .5 ) * .5; float far = smoothstep( .3, 1.2, fwidth( c.x ) + fwidth( c.y ) ); col += mix( step( .55, h ) * smoothstep( .3 * h2 + .1, .05, length( o ) ) * ( .1 + .2 * h2 ), .03, far ); } col *= 1. - .5 * smoothstep( .485, .496, max( f.x, f.y ) ); fR = .22; } }
  else if ( st == 34. ) { vec2 q = vF.xy; col = base * ( .9 + .16 * texture2D( uNoise, q * .23 ).r ); fR = .85; if ( sd > .3 && sd < .6 ) { vec2 bq = vec2( q.x / .22 + .5 * mod( floor( q.y / .075 ), 2. ), q.y / .075 ), f = min( fract( bq ), 1. - fract( bq ) ) * vec2( .22, .075 ); float j = smoothstep( .008, .003, min( f.x, f.y ) ) * ( 1. - smoothstep( .01, .04, fwidth( q.y ) ) ); col *= ( 1. - .5 * j ) * ( .82 + .36 * fract( sin( dot( floor( bq ), vec2( 12.9, 78.2 ) ) ) * 437.5 ) ); } if ( sd > .6 && q.y < 1.15 ) { col = mix( col, vec3( .13, .065, .033 ), .85 ); col *= 1. - .35 * smoothstep( .012, .0, abs( fract( q.x / .5 ) - .5 ) * .5 - .235 + .0 ) * 0. - .3 * step( .47, abs( fract( q.x / .5 ) - .5 ) ); fR = .5; } if ( sd > .6 && abs( q.y - 1.17 ) < .025 ) col = vec3( .1, .05, .025 ); }
  else if ( st == 35. ) { totalEmissiveRadiance += base * vG.w; }
  else { col = base * alb( 10., vF.xy * .09 ).rgb; fD = ( nor( 10., vF.xy * .09 ).rg - .5 ) * 1.2; fR = .5; fM = .25; }
} else {
  vec2 duy = vec2( fwidth( vF.x ), fwidth( vF.y ) ); float fh = vG.z, gh = vG.w, u = vF.x, y = vF.y, W = vF.z, Ht = vF.w; if ( gh > 50. ) { bool hs = gh > 150.; gh -= hs ? 200. : 100.; float f0 = hs ? 32. : 68., f1 = hs ? 38. : 78.; if ( dist < f1 && fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( .0671, .00584 ) ) ) ) > smoothstep( f0, f1, dist ) ) discard; } vec3 wt = normalize( vec3( wn.z, 0., - wn.x ) ); if ( st == 8. ) { st = 0.; base *= 1.1; }
  float mw = st == 0. ? 1.5 : st == 1. ? 2.4 : st == 2. ? 2.6 : st == 3. ? 3.4 : st == 4. ? 2.4 : st == 5. ? 3. : 3.6; float n = max( 1., floor( W / mw ) ); mw = W / n; bool gf = y < gh; float top = step( floor( ( Ht - gh ) / fh ) * fh + gh, y );
  vec2 c = vec2( u / mw, ( y - gh ) / fh ), sz = vec2( mw, fh ); vec4 r = st == 0. ? vec4( .03, .97, .2, .985 ) : st == 1. ? vec4( .26, .74, .22, .84 ) : st == 2. ? vec4( .26, .74, .25, .82 ) : st == 3. ? vec4( .1, .9, .06, .8 ) : st == 4. ? vec4( .2, .8, .24, .82 ) : st == 5. ? vec4( .27, .73, .3, .78 ) : vec4( .012, .988, .3, .86 );
  // 墙面材质
  if ( st == 2. || st == 4. && sd < .5 ) { vec2 q = vec2( u, y ) * vec2( .5, .52 ); col = base * alb( 6., q ).rgb * 1.05; fD = ( nor( 6., q ).rg - .5 ) * .9; } else if ( st == 6. ) { col = base * alb( 10., vec2( u, y ) * .11 ).rgb; fD = ( nor( 10., vec2( u, y ) * .11 ).rg - .5 ) * 1.4; fR = .55; fM = .2; }
  else if ( st == 5. ) { float b = fract( y * 4.4 ), bf = 1. - smoothstep( .12, .45, duy.y * 4.4 ); col = base * ( 1. - .13 * bf * ( 1. - smoothstep( 0., .16, b ) ) ) * ( .9 + .16 * ns.g ); fD.y = - ( 1. - smoothstep( 0., .2, b ) ) * .35 * bf; } else { vec2 q = vec2( u, y ) * .13; col = base * alb( 7., q ).rgb; fD = ( nor( 7., q ).rg - .5 ) * .35;
    if ( st == 1. || gf && st == 4. ) { float bh = gf ? .62 : .46, rw = floor( y / bh ); vec2 bq = vec2( u / ( bh * 2.1 ) + .5 * mod( rw, 2. ), y / bh ), bf = fract( bq ), be = min( bf, 1. - bf ) * vec2( bh * 2.1, bh ); float jf = 1. - smoothstep( .012, .05, duy.y ), jw = gf ? .02 : .009, j = ( 1. - smoothstep( jw * .5, jw + duy.y, min( be.x, be.y ) ) ) * jf; col *= ( 1. - .42 * j ) * ( 1. + ( .12 * fract( sin( dot( floor( bq ), vec2( 12.9, 78.2 ) ) ) * 437.5 ) - .06 ) * jf ); fD += ( be.y < be.x ? vec2( 0., bf.y > .5 ? 1. : -1. ) : vec2( bf.x > .5 ? 1. : -1., 0. ) ) * ( 1. - smoothstep( jw, jw * 3. + duy.y, min( be.x, be.y ) ) ) * .35 * jf; } }
  col *= 1. - .3 * smoothstep( .5, .85, ns.r ) * smoothstep( .3, .8, texture2D( uNoise, vec2( u * .21, y * .012 ) + sd ).g ); col *= .72 + .28 * smoothstep( 0., 1.6, y ); // 雨痕和墙根污渍
  if ( gf ) { mw = max( 2.6, W / max( 1., floor( W / ( W > 24. ? 4.2 : 3.4 ) ) ) ); c = vec2( u / mw, y / gh ); r = vec4( .05, .95, .1, .74 ); sz = vec2( mw, gh ); fh = gh; }
  bool has = st != 6. && st != 9. && top < .5 && y > ( gh > 0. ? .0 : .3 ); if ( st == 6. ) { c = vec2( u / 3., ( y - Ht + 2.2 ) / 1.6 ); has = c.y > 0. && c.y < 1. && sd > .35; r = vec4( .04, .96, .1, .9 ); sz = vec2( 3., 1.6 ); }
  if ( has ) {
    vec2 id = floor( c ), f = c - id, w = max( vec2( duy.x, duy.y ) / sz, vec2( 1e-4 ) ); float px = max( w.x, w.y ), blur = smoothstep( .28, .75, px ), pm = px * sz.x;
    vec2 h = fract( sin( vec2( dot( id + sd * 91., vec2( 127.1, 311.7 ) ), dot( id + sd * 57., vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); bool flat0 = st == 0. && ! gf, door = gf && h.y > .55; if ( door ) r.z = .004;
    float win = smoothstep( r.x - w.x, r.x + w.x, f.x ) * smoothstep( r.y + w.x, r.y - w.x, f.x ) * smoothstep( r.z - w.y, r.z + w.y, f.y ) * smoothstep( r.w + w.y, r.w - w.y, f.y ), cover = ( r.y - r.x ) * ( r.w - r.z ); win = mix( win, cover, blur );
    /* 窗洞有深度：视线落到洞底的位置、侧壁、以及太阳照进来的阴影 */
    vec2 lo2 = r.xz * sz, hi2 = r.yw * sz, pw = f * sz; float dep = ( flat0 ? .06 : gf ? .24 : st == 6. ? .08 : .19 ) * ( 1. - blur ), rz = max( .1, - dot( vd, wn ) ); vec2 rxy = vec2( dot( vd, wt ), vd.y ) / rz, hp = pw + rxy * dep, ov = max( lo2 - hp, hp - hi2 ); float rev = smoothstep( - .5 * pm - 1e-4, .5 * pm + 1e-4, max( ov.x, ov.y ) ) * ( 1. - blur ), soff = ov.y > ov.x ? ( rxy.y > 0. ? .42 : 1.12 ) : .74; hp = clamp( hp, lo2, hi2 );
    vec3 sl = vec3( dot( uSunDir, wt ), uSunDir.y, dot( uSunDir, wn ) ); float ins = 1.; if ( sl.z > .02 ) { vec2 so = hp + sl.xy / max( sl.z, .08 ) * dep, se = min( so - lo2, hi2 - so ); ins = smoothstep( - .012 - pm, .012 + pm, min( se.x, se.y ) ); } ins = mix( .5, 1., mix( ins, .75, blur ) );
    vec2 g = ( hp - lo2 ) / ( hi2 - lo2 );
    if ( ! gf && ! flat0 && st != 6. ) { /* 窗台、过梁、窗套 */ float nb = 1. - blur, ax = max( lo2.x - pw.x, pw.x - hi2.x ), sb = lo2.y - pw.y, lt = pw.y - hi2.y; vec3 tc = mix( base * 1.22, vec3( .56, .54, .5 ), st == 2. || st == 4. ? .75 : .3 );
      float sill = step( ax, .1 ) * step( 0., sb ) * ( 1. - smoothstep( .09, .09 + pm, sb ) ), under = step( ax, .1 ) * step( .09, sb ) * ( 1. - smoothstep( .09, .26, sb ) ), lh = st == 3. ? .0 : st == 5. ? .1 : .17, lin2 = step( ax, st == 1. ? .12 : .06 ) * step( 0., lt ) * ( 1. - smoothstep( lh, lh + pm + .001, lt ) ), jam = st == 1. || st == 5. ? step( 0., ax ) * ( 1. - smoothstep( .1, .1 + pm, ax ) ) * step( sb, 0. ) * step( lt, 0. ) : 0.;
      col = mix( col, tc * ( .92 + .16 * ns.g ), max( max( sill, lin2 ), jam ) * nb ); col *= 1. - .4 * under * nb; col *= 1. - .3 * nb * lin2 * smoothstep( lh * .8, lh, lt ); if ( sill > 0. ) { fD.y += .5 * nb * smoothstep( .03, .0, sb ); } }
    float occ = gf ? ( h.x < .8 ? 1. : 0. ) : step( h.x, st == 0. || st == 7. ? .42 : .36 ), avg = gf ? .8 : .38; vec3 warm = mix( vec3( 1., .62, .3 ), vec3( .82, .9, 1. ), st == 0. || st == 7. ? step( .45, h.y ) : step( .88, h.y ) );
    vec3 inside = vec3( .02 ), glow = vec3( 0. );
    if ( blur < .99 && dist < 260. ) { // 室内视差：把视线和一个虚拟房间求交
      vec3 rd = vec3( dot( vd, wt ), vd.y, max( .06, - dot( vd, wn ) ) ), p0 = vec3( hp, 0. ); vec2 rs = sz; float dp = gf ? 5. : 3.6 + h.y * 1.5; vec2 tt = ( mix( vec2( 0. ), rs, step( 0., rd.xy ) ) - p0.xy ) / ( abs( rd.xy ) + 1e-4 ) * sign( rd.xy ); float tz = dp / rd.z, t = min( min( tt.x, tt.y ), tz ); vec3 q = p0 + rd * t; vec3 pal = mix( vec3( .55, .46, .36 ), vec3( .4, .47, .5 ), h.y ) * ( .6 + .5 * h.x );
      vec3 rm = pal; float li = .8; if ( t == tz ) { rm = pal * ( .9 + .2 * step( .5, fract( q.x * .7 + h.x ) ) ); vec2 pq = abs( q.xy - vec2( rs.x * ( .3 + .4 * h.y ), rs.y * .58 ) ); if ( pq.x < .42 && pq.y < .3 ) rm = mix( vec3( .1, .2, .3 ), vec3( .6, .3, .15 ), h.x ); if ( gf ) { float ry = q.y / .46, rw = floor( ry ), fy = fract( ry ), qx = q.x / .15 + rw * 3.3, ih = fract( sin( floor( qx ) * 12.9 + rw * 78.2 + h.x * 40. ) * 4375.5 ); vec3 it = mix( mix( vec3( .55, .17, .1 ), vec3( .8, .62, .34 ), fract( ih * 7. ) ), vec3( .16, .36, .4 ), step( .62, fract( ih * 13. ) ) ); rm = q.y < 2.3 && q.y > .1 ? ( fy < .07 ? pal * 1.2 : fy < .3 + .55 * ih && fract( qx ) > .1 && ih > .14 ? it * ( .8 + .4 * fract( qx ) ) : pal * .3 ) : pal * .95; } } else if ( t == tt.y ) { if ( rd.y > 0. ) { rm = vec3( .8 ); vec2 lq = abs( vec2( q.x - rs.x * .5, mod( q.z, 2.4 ) - 1.2 ) ); if ( lq.x < .5 && lq.y < .16 ) li = 5.; } else rm = mix( vec3( .2, .12, .07 ), pal * .4, step( .5, h.y ) ); } else rm *= .82;
      float tm = 1.7 / rd.z; vec3 m = p0 + rd * tm; if ( tm < t ) { float fy = .45 + .75 * fract( sin( floor( m.x * 1.1 + h.x * 9. ) * 91.7 + h.y * 30. ) * 437.5 ); if ( m.y < fy && m.x > .1 && m.x < rs.x - .1 ) { rm = mix( vec3( .1, .07, .05 ), vec3( .3, .16, .1 ), fract( fy * 9. ) ); li = .6; } }
      float dim = 1. - .55 * clamp( q.z / dp, 0., 1. ); inside = rm * .05 * ( 1.2 - uNight ) * dim; glow = rm * warm * li * dim;
      if ( ! gf && st != 0. ) { float cu = h.x * 3.7 - floor( h.x * 3.7 ); float cl = cu < .4 ? step( abs( g.x - .5 ), .5 - cu * .55 ) : cu < .62 ? step( g.y, 1. - ( cu - .4 ) * 3. ) : 1.; if ( cl < .5 ) { vec3 cc = mix( vec3( .62, .56, .46 ), vec3( .36, .2, .16 ), step( .6, h.y ) ) * ( .85 + .15 * sin( g.x * 60. ) ); inside = cc * .28 * ( 1.1 - uNight ); glow = cc * warm * .55; } }
    }
    float ff = max( blur, smoothstep( 170., 260., dist ) ); vec3 far = warm * .5; inside = mix( inside, vec3( .018, .022, .026 ), ff ); glow = mix( glow, far, ff ); float lo = mix( occ, avg, smoothstep( .5, 1.1, px ) );
    vec2 gm = g * ( hi2 - lo2 ), wh = hi2 - lo2, e = min( gm, wh - gm ); float fw = gf ? .06 : .055, aa = .008 + pm, fr = 1. - smoothstep( fw, fw + aa, min( e.x, e.y ) ), kick = 0., hnd = 0.; float ty = floor( fract( sd * 13.7 ) * 4. );
    #define BAR( d, k ) fr = max( fr, 1. - smoothstep( k, k + aa, abs( d ) ) )
    if ( ! gf && ! flat0 && st != 6. ) { if ( wh.x > 1.05 || ty == 0. ) BAR( gm.x - wh.x * .5, .03 ); if ( ty == 1. ) BAR( gm.y - wh.y * .52, .032 ); else if ( ty == 2. ) { BAR( gm.y - wh.y * .333, .016 ); BAR( gm.y - wh.y * .667, .016 ); } else if ( ty == 3. ) BAR( gm.y - wh.y * .74, .028 ); }
    if ( gf ) { float tr = min( 2.35, wh.y * .78 ), dx = abs( gm.x - wh.x * .5 ), dw = min( .58, wh.x * .24 ); BAR( gm.y - tr, .035 ); if ( door ) { BAR( dx - dw, .04 ); if ( dx < dw && gm.y < tr ) { fr = max( fr, 1. - smoothstep( .1, .1 + aa, min( min( dw - dx, tr - gm.y ), gm.y - .12 ) ) ); hnd = step( abs( gm.x - wh.x * .5 - dw + .15 ), .018 ) * step( abs( gm.y - 1.08 ), .26 ); } else kick = 1. - smoothstep( .42, .42 + aa, gm.y ); } else { BAR( gm.x - wh.x * .333, .025 ); BAR( gm.x - wh.x * .667, .025 ); } }
    fr *= 1. - blur; kick *= 1. - blur;
    vec3 wc = inside; float fk = fract( sd * 29.3 ); vec3 fc = st == 0. ? vec3( .1 ) : gf ? ( fk < .35 ? vec3( .035 ) : fk < .55 ? vec3( .02, .06, .055 ) : fk < .75 ? vec3( .13, .06, .03 ) : vec3( .3 ) ) : st == 5. || st == 1. ? ( fk < .7 ? vec3( .55 ) : vec3( .04, .05, .05 ) ) : fk < .4 ? vec3( .05 ) : fk < .7 ? vec3( .5, .48, .44 ) : vec3( .05, .11, .1 ); { float ed = min( e.x, e.y ); fc *= 1. - .35 * smoothstep( fw * .6, fw, ed ) * step( ed, fw + .01 ); } if ( st == 0. && ! gf ) { wc = mix( base * .85, inside, .25 ); } wc *= .55 + .45 * smoothstep( 0., .3, 1. - g.y ) ;
    if ( st == 0. && ! gf ) { float sp = 1. - smoothstep( r.z, r.z + .02, f.y ); wc = mix( wc, base * .5, sp * ( 1. - blur ) ); }
    wc = mix( wc, fc * 1.3, kick ); wc = mix( wc, vec3( .5 ), hnd ); fr = max( fr, kick ); vec3 rc = ( gf ? base * .9 : mix( base, vec3( .5 ), .25 ) ) * soff; vec3 wcol = mix( mix( wc, fc, fr ) * ins, rc * mix( ins, 1., .4 ), rev ); fr = max( fr, rev );
    col = mix( col, wcol, win ); fR = mix( fR, mix( .05 + .05 * h.x, .5, fr ), win ); fM = mix( fM, st == 0. && ! gf ? .82 : 0., win * ( 1. - fr ) ); fD = mix( fD, st == 0. ? ( h - .5 ) * .028 : ( h - .5 ) * .012, win ); fD *= 1. - blur;
    totalEmissiveRadiance += glow * lo * win * ( 1. - fr ) * ( gf ? .62 : .5 ) * smoothstep( .15, .85, max( uNight, uWet * .35 ) ) + ( gf ? glow * lo * win * ( 1. - fr ) * .09 : vec3( 0. ) );
    col *= 1. - .5 * win * ( 1. - fr ) * smoothstep( .1, .0, ( 1. - g.y ) * ( r.w - r.z ) ) * ( 1. - blur );
  } else if ( top > .5 && st == 0. ) { col = base * .5; fM = .5; fR = .4; }
  if ( y > 0. ) { float e = max( abs( vWPos.x - uLampRect.x ), abs( vWPos.z - uLampRect.y ) ) * uLampRect.z; totalEmissiveRadiance += col * vec3( 1., .62, .32 ) * .16 * uLampK * smoothstep( 9., 0., y ) * smoothstep( .36, .5, e ); }
}
col *= 1. - .22 * uWet;
diffuseColor.rgb = col;`;
export class City {
  constructor(gfx, w) {
    this.g = gfx; this.w = w; this.chunks = new Map(); this.sign = { value: signAtlas() };
    this.mat = lit({ roughness: 1, metalness: 1 }, {
      u: { tSign: this.sign }, vp: 'attribute vec4 aF, aG; attribute vec4 aC; varying vec4 vF; varying vec4 vG; varying vec3 vCol;', vb: 'vF = aF; vG = aG; vCol = aC.rgb;', fp: 'varying vec4 vF; varying vec4 vG; varying vec3 vCol; uniform sampler2D tSign; float fR, fM; vec2 fD;', fc: FC,
      fr: 'roughnessFactor = fR; metalnessFactor = fM;', fn: 'vec3 tw = abs( wn.y ) > .7 ? vec3( 1., 0., 0. ) : normalize( vec3( wn.z, 0., - wn.x ) ), bw = cross( wn, tw ); normal = normalize( ( viewMatrix * vec4( normalize( wn + tw * fD.x + bw * fD.y ), 0. ) ).xyz );',
    });
    const cells = new Map(); this.cells = cells; for (const b of w.buildings) { const k = this.key(b.x, b.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); }
    const big = new Map(), rf = new Emit(); for (const b of w.buildings) { const k = Math.floor((b.x + HALF) / 256) * 100 + Math.floor((b.z + HALF) / 256); if (!big.has(k)) big.set(k, new Emit()); emitMass(big.get(k), b, rf); }
    this.mass = [...big.values()].map((E) => { const m = new THREE.Mesh(this.geo(E.out()), this.mat); m.castShadow = m.receiveShadow = true; m.layers.enable(1); m.matrixAutoUpdate = false; gfx.scene.add(m); return m; });
    if (rf.n) { const m = this.shut = new THREE.Mesh(this.geo(rf.out()), this.mat); m.receiveShadow = true; m.layers.enable(1); m.matrixAutoUpdate = false; m.frustumCulled = false; gfx.scene.add(m); }
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); this.ready = []; this.worker.onmessage = ({ data }) => this.ready.push(data); this.lampsDirty = true; this.last = '';
  }
  key(x, z) { return Math.floor((x + HALF) / CH) * NC + Math.floor((z + HALF) / CH); }
  geo(o) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o.P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(o.N, 4, true)); g.setAttribute('aF', new THREE.BufferAttribute(o.F, 4)); g.setAttribute('aG', new THREE.BufferAttribute(o.G, 4)); g.setAttribute('aC', new THREE.BufferAttribute(o.C, 4, true)); g.setIndex(new THREE.BufferAttribute(o.I, 1)); g.computeBoundingSphere(); return g; }
  update(x, z, R = 300) {
    // 每帧最多上传一个街区，避免一次塞太多造成卡顿
    const r = this.ready.shift(); if (r) { const c = this.chunks.get(r.key); if (c) { const m = c.mesh = new THREE.Mesh(this.geo(r.o), this.mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; for (const a of Object.values(m.geometry.attributes)) a.onUpload(drop); c.lamps = r.L; this.g.scene.add(m); this.lampsDirty = true; } }
    const cx = Math.floor((x + HALF) / CH), cz = Math.floor((z + HALF) / CH), k = cx * NC + cz; if (k === this.last) return; this.last = k; const n = Math.ceil(R / CH), want = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const a = cx + i, b = cz + j, q = a * NC + b; if (a < 0 || b < 0 || a >= NX || b >= NC || !this.cells.has(q)) continue; const d = Math.hypot(i, j); if (d <= n + 0.2 && !this.chunks.has(q)) want.push([d, q]); }
    want.sort((a, b) => a[0] - b[0]); for (const [, q] of want) { this.chunks.set(q, {}); this.worker.postMessage({ key: q, list: this.cells.get(q) }); }
    for (const [q, c] of this.chunks) { const a = Math.floor(q / NC), b = q % NC; if (Math.hypot(a - cx, b - cz) > n + 1.5) { if (c.mesh) { this.g.scene.remove(c.mesh); c.mesh.geometry.dispose(); } this.chunks.delete(q); this.lampsDirty = true; } }
  }
}
function drop() { this.array = null; }
