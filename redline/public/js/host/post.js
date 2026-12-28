// 后期：所有分屏画进同一张 HDR 缓冲，再整屏处理一次，开销只跟像素数有关，不随玩家数翻倍。
// 色彩金字塔 → 半分辨率的湿路反射与环境遮蔽 → 合成（动态模糊、日光束、泛光、调色）
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G } from './shade.js';
const V = (value) => ({ value });
export function makePost(renderer) {
  const quad = new FullScreenQuad(), blank = new THREE.Scene(), eye = new THREE.Camera(), size = new THREE.Vector2(); let rt = null, aux = null, aux2 = null, mips = [], W = 0, H = 0;
  const mat = (body, u = {}, extra = {}) => new THREE.ShaderMaterial({ uniforms: { t: V(null), px: V(new THREE.Vector2()), cell: V(new THREE.Vector4(0, 0, 1, 1)), ...u }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform vec4 cell;\n${body}`, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  // cell：当前分屏在整张图里的 uv 范围，取样夹在里面，邻居的光不会漏过来
  const S = 'vec4 S(vec2 p){return texture2D(t,clamp(p,cell.xy+px*.5,cell.zw-px*.5));}';
  const down0 = mat(`uniform sampler2D dp;${S}void main(){vec2 p=mix(cell.xy,cell.zw,u);vec3 c=vec3(0);for(int i=0;i<4;i++){vec2 o=vec2(float(i%2)*2.-1.,float(i/2)*2.-1.);vec3 q=min(S(p+o*px).rgb,vec3(40.));c+=q/(1.+max(q.r,max(q.g,q.b))*.12);}c*=.25;float sky=step(.99999,texture2D(dp,p).r);gl_FragColor=vec4(c/(1.-min(max(c.r,max(c.g,c.b))*.12,.9)),sky);}`, { dp: V(null) });
  const down = mat(`${S}void main(){vec2 p=mix(cell.xy,cell.zw,u);gl_FragColor=(S(p+px*vec2(-1,-1))+S(p+px*vec2(1,-1))+S(p+px*vec2(-1,1))+S(p+px*vec2(1,1)))*.25;}`);
  const up = mat(`${S}uniform float k;void main(){vec2 p=mix(cell.xy,cell.zw,u);vec4 c=S(p)*4.+(S(p+px*vec2(1,0))+S(p-px*vec2(1,0))+S(p+px*vec2(0,1))+S(p-px*vec2(0,1)))*2.+S(p+px)+S(p-px)+S(p+px*vec2(1,-1))+S(p+px*vec2(-1,1));gl_FragColor=vec4(c.rgb/16.*k,0.);}`, { k: V(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, transparent: true });
  // 半分辨率：普通像素算环境遮蔽（存 a），湿路面沿反射方向在深度图里步进（rgb 为颜色×权重，a 为权重）
  const auxM = mat(`uniform sampler2D dp,sc,nz,m1,m2;uniform mat4 P,Pi,Vm,Vi;uniform float time,ssr,aoK,rain;uniform vec3 cam;
vec3 at(vec2 q){vec2 g=(floor(mix(cell.xy,cell.zw,q)/px)+.5)*px;float z=-P[3][2]/(texture2D(dp,g).r*2.-1.+P[2][2]);vec2 n=(g-cell.xy)/(cell.zw-cell.xy)*2.-1.;return vec3(-z*(n+P[2].xy)/vec2(P[0][0],P[1][1]),z);} // 位置要按取到的那个像素中心还原，否则斜着看的路面会出现横纹
float zAt(vec2 q){return -P[3][2]/(texture2D(dp,(floor(mix(cell.xy,cell.zw,q)/px)+.5)*px).r*2.-1.+P[2][2]);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec4 M(sampler2D s,vec2 q){return texture2D(s,clamp(mix(cell.xy,cell.zw,q),cell.xy+px*4.,cell.zw-px*4.));}
void main(){vec2 g=mix(cell.xy,cell.zw,u);float mask=texture2D(sc,g).a,d=texture2D(dp,g).r;if(d>.99999){gl_FragColor=vec4(0,0,0,-1);return;}
 vec3 p=at(u);float n0=ign(gl_FragCoord.xy);
 if(mask>.47&&mask<.985&&ssr>0.){float wet=clamp((1.-mask)*2.,0.,1.);vec3 w=(Vi*vec4(p,1.)).xyz,v=normalize(w-cam);
  vec2 rp=texture2D(nz,w.xz*.31+time*vec2(.01,.013)).rg+texture2D(nz,w.zx*.83-time*.02).rg-1.;float rg=mix(.055,.012,smoothstep(.55,1.,wet))+rain*.012;vec3 nw=normalize(vec3(rp.x*rg,1.,rp.y*rg));nw=normalize(nw-v*(n0-.5)*mix(.10,.02,wet)*vec3(1.,0.,1.));
  vec3 r=normalize(mat3(Vm)*reflect(v,nw));float F=.035+.965*pow(1.-clamp(dot(-v,nw),0.,1.),4.);float st=.35+.9*n0,wt=0.;vec3 col=vec3(0.);vec2 hq=vec2(0.);float tt=0.;vec4 cp=P*vec4(p,1.),cr=P*vec4(r,0.);
  for(int i=0;i<22;i++){tt+=st;st*=1.27;vec4 c=cp+cr*tt;if(c.w<=0.)break;vec2 s=c.xy/c.w*.5+.5;if(s.x<0.||s.x>1.||s.y<0.||s.y>1.)break;float qz=p.z+r.z*tt,dz=zAt(s)-qz;if(dz>0.&&dz<st*1.6+.3){float a=tt-st/1.27,b=tt;for(int j=0;j<4;j++){float m=(a+b)*.5;vec4 e=cp+cr*m;vec2 k=e.xy/e.w*.5+.5;if(zAt(k)>p.z+r.z*m)b=m;else a=m;hq=k;}wt=1.;break;}hq=s;}
  if(wt<.5&&hq.y>.55){float z=texture2D(dp,mix(cell.xy,cell.zw,hq)).r;wt=z>.99999?.85:0.;}
  if(wt>0.){float blur=clamp(tt*.035,0.,1.)*(1.2-wet);col=mix(M(m1,hq).rgb,M(m2,hq).rgb,blur);vec2 e=smoothstep(vec2(0.),vec2(.08,.05),hq)*smoothstep(vec2(0.),vec2(.08,.05),1.-hq);wt*=e.x*e.y;}
  wt*=clamp(F*ssr*wet,0.,.92);col*=3.2/max(3.2,max(col.r,max(col.g,col.b)));gl_FragColor=vec4(col*wt,wt);return;}
 float ao=1.;if(aoK>0.&&p.z>-90.&&abs(mask-.25)>.02){vec3 dx=dFdx(p),dy=dFdy(p),n=normalize(cross(dx,dy));float R=1.1,r=clamp(R*P[1][1]*.5/-p.z,.004,.16),oc=0.;float a0=n0*6.2832;for(int i=0;i<8;i++){float f=(float(i)+.5)/8.;float an=a0+f*14.;vec2 o=vec2(cos(an)*P[0][0]/P[1][1],sin(an))*r*sqrt(f);vec3 q=at(clamp(u+o,.002,.998))-p;float l=dot(q,q);oc+=max(0.,dot(q,n)-.02*-p.z*.12-.025)/(l+.12)*step(l,R*R*3.);}ao=clamp(1.-oc*aoK*.2,.25,1.);ao=mix(ao,1.,smoothstep(50.,90.,-p.z));}
 gl_FragColor=vec4(0.,0.,0.,-ao);}`, { dp: V(null), sc: V(null), nz: G.uNoise, m1: V(null), m2: V(null), P: V(new THREE.Matrix4()), Pi: V(new THREE.Matrix4()), Vm: V(new THREE.Matrix4()), Vi: V(new THREE.Matrix4()), time: G.uTime, ssr: V(1), aoK: V(1), rain: V(0), cam: V(new THREE.Vector3()) });
  // 降噪：交错噪声每 3×3 个点恰好均匀分布，同类的点九点平均后，倒影和遮蔽里看不到网纹
  const calm = mat(`${S}void main(){vec2 p=mix(cell.xy,cell.zw,u);vec4 c=S(p),s=vec4(0.);float n=0.;for(int i=0;i<9;i++){vec4 v=S(p+px*vec2(float(i%3)-1.,float(i/3)-1.));float k=step(0.,c.a)==step(0.,v.a)?1.:0.;s+=v*k;n+=k;}gl_FragColor=s/n;}`);
  const out = mat(`uniform sampler2D dp,ax,bl,m1;uniform mat4 Re;uniform vec2 apx,view;uniform vec3 sun,lift,gain,shaftC;uniform float useA,blur,bloom,expo,sat,shaft,time,boost,hit,contrast,aspect;
vec4 S(vec2 q){return texture2D(t,clamp(mix(cell.xy,cell.zw,q),cell.xy+px*.5,cell.zw-px*.5));}
vec4 A(vec2 q){return texture2D(ax,clamp(mix(cell.xy,cell.zw,q),cell.xy+apx,cell.zw-apx));}
// 半分辨率结果：a<0 表示环境遮蔽（取负），a>=0 表示反射权重；两种不能混着插值，所以逐点取
vec3 use(vec4 c,vec4 a){float k=step(.47,c.a);return a.a<0.?c.rgb*-a.a:c.rgb*(1.-a.a*k)+a.rgb*k;}
vec3 U(vec4 c,vec2 k){if(useA<.5)return c.rgb;return use(c,A(k));}
vec3 lit(vec2 q,vec4 c){if(useA<.5)return c.rgb;return (use(c,A(q+view*vec2(.6,.2)))+use(c,A(q+view*vec2(-.2,.6)))+use(c,A(q+view*vec2(-.6,-.2)))+use(c,A(q+view*vec2(.2,-.6))))*.25;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 film(vec3 x){x=max(x,0.);vec3 a=x*(2.51*x+.03),b=x*(2.43*x+.59)+.14;return clamp(a/b,0.,1.);}
void main(){vec2 q=u;float n=ign(gl_FragCoord.xy+5.588238*mod(floor(time*60.),64.));vec4 c0=S(q);float car=step(c0.a,.4);vec3 c=lit(q,c0);
 if(blur>0.&&car<.5){float d=texture2D(dp,mix(cell.xy,cell.zw,q)).r;vec4 h=Re*vec4(vec3(q,d)*2.-1.,1.);vec2 v=(q-(h.xy/h.w*.5+.5))*blur;float l=length(v*vec2(aspect,1.));v*=min(1.,.034/max(l,1e-5));if(l>.0012){float w=1.;for(int i=1;i<8;i++){float f=(float(i)-.5+n)/8.-.5;vec2 k=q+v*f;vec4 s=S(k);float g=step(.4,s.a);c+=U(s,k)*g;w+=g;}c/=w;}}
 if(boost>0.){vec2 r=(q-vec2(.5,.52));float l=dot(r,r);float bk=smoothstep(.02,.22,l)*boost;if(car<.5&&bk>.01){vec3 a=vec3(0);float w=0.;for(int i=0;i<6;i++){vec2 k=q-r*(float(i)+n)*.024*bk;vec4 s=S(k);float g=step(.4,s.a);a+=U(s,k)*g;w+=g;}if(w>0.)c=mix(c,a/w,min(.85,bk*1.3));}}
 vec4 b=texture2D(bl,clamp(mix(cell.xy,cell.zw,q),cell.xy+px*2.,cell.zw-px*2.));c+=b.rgb*bloom;
 if(shaft>0.&&sun.z>0.){vec2 r=(sun.xy-q)*vec2(.9);float s=0.;for(int i=0;i<10;i++){s+=texture2D(m1,clamp(mix(cell.xy,cell.zw,q+r*(float(i)+n)/10.),cell.xy+px*4.,cell.zw-px*4.)).a*(1.-float(i)*.07);}vec2 e=(sun.xy-q)*vec2(aspect,1.);c+=shaftC*shaft*s*.1*exp(-dot(e,e)*3.2)*sun.z;}
 c*=expo;float vg=dot(u-.5,u-.5);c*=1.-vg*.62;c=c*gain;c=film(c*.92);float L=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(L),c,sat);c=c+lift*(1.-c)*(1.-c);c=mix(c,c*c*(3.-2.*c),contrast);
 c=mix(c,vec3(.75,.05,.02),hit*smoothstep(.08,.5,vg)*.75);c=pow(max(c,0.),vec3(1./2.2));c+=(ign(gl_FragCoord.xy+fract(time)*61.)-.5)*.010;gl_FragColor=vec4(c,1.);}`,
    { dp: V(null), ax: V(null), bl: V(null), m1: V(null), Re: V(new THREE.Matrix4()), apx: V(new THREE.Vector2()), view: V(new THREE.Vector2()), useA: V(1), sun: V(new THREE.Vector3()), lift: V(new THREE.Vector3()), gain: V(new THREE.Vector3(1, 1, 1)), shaftC: V(new THREE.Color()), blur: V(0), bloom: V(0.05), expo: V(1), sat: V(1), shaft: V(0), time: G.uTime, boost: V(0), hit: V(0), contrast: V(0.3), aspect: V(1) });
  function resize() {
    renderer.getDrawingBufferSize(size); if (size.x === W && size.y === H) return; free(); W = size.x; H = size.y;
    rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType, depthBuffer: true, resolveDepthBuffer: true, stencilBuffer: false }); rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; rt.scissorTest = true;
    const mk = (d) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(W / d)), Math.max(1, Math.round(H / d)), { type: THREE.HalfFloatType, depthBuffer: false }); aux = mk(2); aux2 = mk(2); for (const a of [aux, aux2]) a.texture.minFilter = a.texture.magFilter = THREE.NearestFilter; mips = [2, 4, 8, 16, 32, 64].map(mk); for (const m of [aux, aux2, ...mips]) m.scissorTest = true;
  }
  function free() { rt?.depthTexture?.dispose(); rt?.dispose(); aux?.dispose(); aux2?.dispose(); mips.forEach((m) => m.dispose()); rt = aux = aux2 = null; mips = []; W = H = 0; }
  const pass = (m, to, src, cells) => { quad.material = m; if (src) { m.uniforms.t.value = src.texture; m.uniforms.px.value.set(1 / src.width, 1 / src.height); } for (const v of cells) { m.uniforms.cell.value.copy(v.uv); const w = to ? to.width : W, h = to ? to.height : H, x0 = Math.round(v.uv.x * w), y0 = Math.round(v.uv.y * h), x1 = Math.round(v.uv.z * w), y1 = Math.round(v.uv.w * h); if (to) { to.viewport.set(x0, y0, x1 - x0, y1 - y0); to.scissor.copy(to.viewport); renderer.setRenderTarget(to); } else { const p = renderer.getPixelRatio(); renderer.setRenderTarget(null); renderer.setViewport(x0 / p, y0 / p, (x1 - x0) / p, (y1 - y0) / p); renderer.setScissor(x0 / p, y0 / p, (x1 - x0) / p, (y1 - y0) / p); } v.each?.(m); quad.render(renderer); } };
  return {
    begin: resize, free,
    view(scene, cam, v) { const p = renderer.getPixelRatio(), x0 = Math.round(v.x * p), y0 = Math.round(v.y * p), x1 = Math.round((v.x + v.w) * p), y1 = Math.round((v.y + v.h) * p); v.uv ??= new THREE.Vector4(); v.uv.set(x0 / W, y0 / H, x1 / W, y1 / H); rt.viewport.set(x0, y0, x1 - x0, y1 - y0); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt); const ms = rt.samples; rt.samples = 0; renderer.render(scene, cam); rt.samples = ms; },
    /** cells: [{uv, cam, prev, sun, boost, hit}]；look: 当前赛道的调色 */
    finish(cells, look, q) {
      const auto = renderer.autoClear; renderer.autoClear = false;
      // 合并抗锯齿缓冲时必须先关掉裁剪，否则只有最后一个分屏会更新
      rt.scissorTest = false; rt.viewport.set(0, 0, W, H); renderer.setScissorTest(false); renderer.setRenderTarget(rt); renderer.render(blank, eye); rt.scissorTest = true; renderer.setScissorTest(true);
      down0.uniforms.dp.value = rt.depthTexture; pass(down0, mips[0], rt, cells); for (let i = 1; i < mips.length; i++) pass(down, mips[i], mips[i - 1], cells);
      const a = auxM.uniforms; a.dp.value = rt.depthTexture; a.sc.value = rt.texture; a.m1.value = mips[0].texture; a.m2.value = mips[2].texture; a.ssr.value = look.ssr ?? 0; a.aoK.value = q.ao; a.rain.value = look.rain || 0;
      const need = q.ao > 0 || a.ssr.value > 0; // 没有倒影也不算遮蔽时，这一遍和合成里的取样都省掉
      if (need) pass(auxM, aux, rt, cells.map((v) => ({ uv: v.uv, each: () => { a.P.value.copy(v.cam.projectionMatrix); a.Pi.value.copy(v.cam.projectionMatrixInverse); a.Vm.value.copy(v.cam.matrixWorldInverse); a.Vi.value.copy(v.cam.matrixWorld); a.cam.value.setFromMatrixPosition(v.cam.matrixWorld); } })));
      if (q.ao > 0 || a.ssr.value > 0) pass(calm, aux2, aux, cells); const ax = q.ao > 0 || a.ssr.value > 0 ? aux2 : aux;
      for (let i = mips.length - 1; i > 1; i--) { up.uniforms.k.value = [0, 0, 0.9, 0.85, 0.8, 0.75][i]; pass(up, mips[i - 1], mips[i], cells); }
      const o = out.uniforms; o.dp.value = rt.depthTexture; o.ax.value = ax.texture; o.useA.value = need ? 1 : 0; o.bl.value = mips[1].texture; o.m1.value = mips[1].texture; o.apx.value.set(1 / aux.width, 1 / aux.height); o.bloom.value = look.bloom ?? 0.05; o.expo.value = look.expo ?? 1; o.sat.value = look.sat ?? 1; o.contrast.value = look.contrast ?? 0.3; o.lift.value.set(...(look.lift || [0, 0, 0])); o.gain.value.set(...(look.gain || [1, 1, 1])); o.shaft.value = look.shaft || 0; o.shaftC.value.copy(G.uFogS.value);
      pass(out, null, rt, cells.map((v) => ({ uv: v.uv, each: () => { const w = (v.uv.z - v.uv.x) * W, h = (v.uv.w - v.uv.y) * H; o.view.value.set(2 / w, 2 / h); o.Re.value.copy(v.reproj); o.sun.value.copy(v.sun); o.blur.value = v.blur * q.blur; o.boost.value = v.boost; o.hit.value = v.hit; o.aspect.value = w / h; } })));
      renderer.autoClear = auto;
    },
  };
}
