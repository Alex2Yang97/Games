// 车漆里的别的车：车漆和玻璃的像素沿反射方向和附近几辆车求交（车身盒 + 座舱盒，带车轮、车窗、前后灯），每帧实时算。
// 静止的赛道由 probe.js 负责；这里只补会动的车。每个分屏各用一份离镜头最近的名单。
import * as THREE from 'three';
import { G } from './shade.js';
export const NCAR = 6;
const v4 = () => ({ value: Array.from({ length: NCAR }, () => new THREE.Vector4()) });
Object.assign(G, { uTc: v4(), uTp: v4(), uTs: v4(), uTn: { value: 0 }, uTk: { value: 1 } });
export const RAYS = `
uniform vec4 uTc[${NCAR}],uTp[${NCAR}],uTs[${NCAR}];uniform int uTn;uniform float uTk;
bool rBox(vec3 o,vec3 d,vec3 h,inout float t,out vec3 n){vec3 m=1./d,k=abs(m)*h,a=-m*o-k,b=-m*o+k;float tn=max(max(a.x,a.y),a.z),tf=min(min(b.x,b.y),b.z);if(tn>tf||tn<.02||tn>t)return false;t=tn;n=-sign(d)*step(a.yzx,a.xyz)*step(a.zxy,a.xyz);return true;}
// 座舱：六个斜面围成的凸体（前后挡风和侧窗都内倾，厢式车几乎直立）
bool rCab(vec3 p,vec3 e,vec4 s,inout float t,out vec3 n){float H=s.z,v=smoothstep(1.55,1.95,H),a=mix(.42,.12,v),b=mix(1.05,.18,v),c=mix(.75,.06,v),zf=mix(.30,.62,v)*s.y,zr=mix(.66,.94,v)*s.y,w=.88*s.x,u=p.y-.55*H,tn=-1e3,tf=t,q,g;n=vec3(0.);
#define PL(N,D) g=dot(N,e);q=(D-dot(N,vec3(p.x,u,p.z)))/g;if(g<0.){if(q>tn){tn=q;n=N;}}else tf=min(tf,q);
PL(vec3(1.,a,0.),w)PL(vec3(-1.,a,0.),w)PL(vec3(0.,b,1.),zf)PL(vec3(0.,c,-1.),zr)PL(vec3(0.,1.,0.),.45*H)PL(vec3(0.,-1.,0.),.02)
if(tn>tf||tn<.02||tn>t)return false;t=tn;n=normalize(n);return true;}
vec4 carRay(vec3 o,vec3 d){float best=45.;vec4 r=vec4(0.);
for(int i=0;i<${NCAR};i++){if(i>=uTn)break;vec4 c=uTc[i],s=uTs[i];vec3 q=o-c.xyz;float b=dot(q,d),R=s.y+.6;if(b>R||dot(q,q)-b*b>R*R)continue;
float sn=sin(c.w),cs=cos(c.w);vec3 p=vec3(q.x*cs-q.z*sn,q.y,q.x*sn+q.z*cs),e=vec3(d.x*cs-d.z*sn,d.y,d.x*sn+d.z*cs)+vec3(1e-5);if(abs(p.x)<s.x+.22&&abs(p.z)<s.y+.35&&p.y<s.z+.25)continue;
vec3 n,n2;float t=best,H=s.z;bool hit=rBox(p-vec3(0.,.17*H+.28*H,0.),e,vec3(s.x,.29*H,s.y),t,n),cab=rCab(p,e,s,t,n2);if(!hit&&!cab)continue;if(cab)n=n2;best=t;
vec3 h=p+e*t,col=uTp[i].rgb,em=vec3(0.);float ax=abs(h.x)/s.x,gl=0.,sf=.05+.02*t,al=1.;if(cab){if(!hit)al=smoothstep(0.,sf,.45*H-(h.y-.55*H)+step(.95,n.y));}else{vec3 g=vec3(s.x,.29*H,s.y)-abs(h-vec3(0.,.45*H,0.));float mn=min(g.x,min(g.y,g.z)),mx=max(g.x,max(g.y,g.z)),md=g.x+g.y+g.z-mn-mx;al=smoothstep(0.,sf*1.6,md);}
if(cab){float y=(h.y-.55*H)/(.45*H);gl=step(n.y,.95)*smoothstep(.06,.10,y)*smoothstep(.93,.89,y);if(abs(n.x)>.6)gl*=smoothstep(.025,.04,abs(h.z+.18*s.y));col=mix(col,vec3(.01),gl);}
else{vec3 k=(h-vec3(0.,.45*H,0.))/vec3(s.x,.29*H,s.y);k*=k*k*k*k;n=normalize(n+k*vec3(.55,.8,.55));}
if(cab){}else if(abs(h.z)>s.y-.01){float ly=(h.y-.50*H)/(.055*H),lz=(ax-.76)/.15,lb=exp(-ly*ly),lx=exp(-lz*lz);if(n.z>0.)em=vec3(1.,.95,.85)*lb*lx*uTp[i].w*4.5;else em=vec3(1.,.03,.015)*lb*max(lx,.25)*(.25+uTp[i].w*1.6+s.w*9.);col*=mix(.06,1.,smoothstep(.26*H,.30*H,h.y));}
else if(ax>.99){float wz=abs(abs(h.z)-s.y*.62),wr=length(vec2(wz,h.y-.33));col=mix(col,vec3(.012),smoothstep(.46,.38,wr));col=mix(col,vec3(.16),smoothstep(.26,.18,wr));col*=mix(.1,1.,smoothstep(.17*H,.22*H,h.y));}
vec3 nw=vec3(n.x*cs+n.z*sn,n.y,-n.x*sn+n.z*cs),rw=reflect(d,nw);int k=prK>.5?1:0;vec3 li=prOne(k,nw,5.5)*.85+uSunCol*max(dot(nw,uSunDir),0.)*.28*uTk;
r=vec4(col*li+prOne(k,rw,3.)*(gl>.5?.35:.10)+em,al*(1.-smoothstep(26.,45.,t)));}
return r;}
`;
/** 接在环境光之后：反射方向上有别的车，就用它替换环境 */
export const TRACE = `if(coat>.25&&uTn>0&&dot(vViewPosition,vViewPosition)<784.){vec3 rn=normal;
#ifdef USE_CLEARCOAT
rn=clearcoatNormal;
#endif
vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,rn),viewMatrix);vec4 cr=carRay(vW,rw);if(cr.a>0.){radiance=mix(radiance,cr.rgb*mix(ownVis,1.,.3),cr.a);
#ifdef USE_CLEARCOAT
clearcoatRadiance=mix(clearcoatRadiance,cr.rgb,cr.a);
#endif
}}`;
/** list：[{x,y,z,yaw,col,hw,hl,H,lit,brake}]；P 镜头位置 */
export function aimRays(list, P, sun) {
  for (const o of list) o.far = (o.x - P.x) ** 2 + (o.z - P.z) ** 2; list.sort((a, b) => a.far - b.far); let n = 0;
  for (const o of list) { if (n >= NCAR || o.far > 3600) break; G.uTc.value[n].set(o.x, o.y, o.z, o.yaw); G.uTp.value[n].set(o.col.r, o.col.g, o.col.b, o.lit); G.uTs.value[n].set(o.hw, o.hl, o.H, o.brake); n++; }
  G.uTn.value = n; G.uTk.value = sun;
}
