// 车内：玻璃后面用光线求交画出座椅、仪表台、方向盘和车手，不占面数。
// 坐标是车身坐标：前 +z，左 +x，地面 y=0，单位米。
const f = (v) => { const s = String(+(+v).toFixed(4)); return /[.e]/.test(s) ? s : s + '.'; };
// room：[半宽, 地板, 窗台, 车顶, 前, 后]；head：驾驶员头的位置 [x, y, z]；bench：后排座椅；cage：防滚架
export const CAB = {
  balance: { room: [0.7, 0.28, 0.8, 1.14, 0.62, -1.0], head: [0.34, 1.0, -0.26] },
  speed: { room: [0.56, 0.26, 0.8, 1.07, 1.5, -0.2], head: [0.27, 0.93, 0.42] },
  grip: { room: [0.66, 0.3, 1.02, 1.26, 1.1, -1.1], head: [0.33, 1.09, -0.06] },
  muscle: { room: [0.66, 0.24, 0.88, 1.22, 0.86, -1.35], head: [0.32, 1.04, -0.18], bench: -0.95 },
  rally: { room: [0.68, 0.3, 0.985, 1.41, 0.86, -1.78], head: [0.32, 1.17, -0.2], cage: 1 },
  hyper: { room: [0.66, 0.28, 0.76, 1.07, 1.02, -0.52], head: [0.33, 0.93, -0.02] },
  sedan: { room: [0.74, 0.3, 0.92, 1.3, 1.12, -1.75], head: [0.36, 1.1, -0.12], bench: -0.98 },
  estate: { room: [0.76, 0.32, 1.02, 1.37, 1.0, -2.1], head: [0.38, 1.17, -0.1], bench: -1.02 },
  van: { room: [0.68, 0.3, 0.9, 1.4, 0.92, -2.1], head: [0.36, 1.17, 0.02] },
  truck: { room: [1.12, 1.2, 1.8, 2.62, 3.74, 2.34], head: [0.62, 2.24, 2.86] },
};
const v3 = (a) => `vec3(${a.map(f).join()})`;
/** 某车型的 GLSL：cabin(o,d,…) 透过玻璃看到的颜色 */
export function cabinCode(shape, { traffic = false, glow = 'uLight' } = {}) {
  const C = CAB[shape], [W, F, B, R, Z, K] = C.room, [hx, hy, hz] = C.head, suit = traffic ? 'mix(vec3(.05,.06,.08),vec3(.16,.13,.11),step(.5,fract(cSeed*7.3)))' : 'mix(vec3(.02),cPaint,.35)', skin = traffic ? 'mix(vec3(.42,.27,.19),vec3(.16,.09,.06),step(.6,fract(cSeed*3.7)))' : 'cPaint*.8+.02';
  return `float gmx(float a,float b){float h=max(.035-abs(a-b),0.);return max(a,b)+h*h*7.14;}
float sideD(float z,float y){return max(${f(B)}-y,y-${f(R)});}
float cSee=0.;struct Hit{float t;vec3 n;vec3 c;};
void hBox(inout Hit h,vec3 o,vec3 d,vec3 c,vec3 s,float k,vec3 col){o-=c;o.z+=o.y*k;d.z+=d.y*k;vec3 m=1./d,n=m*o,q=abs(m)*s,a=-n-q,b=-n+q;float tn=max(max(a.x,a.y),a.z),tf=min(min(b.x,b.y),b.z);if(tn<tf&&tn>0.&&tn<h.t){vec3 p=(o+d*tn)/s;h.t=tn;h.n=normalize(p*p*p*p*p*vec3(1.));h.c=col*(.72+.28*smoothstep(.0,.25,1.-max(min(max(abs(p.x),abs(p.y)),max(abs(p.z),abs(p.y))),min(abs(p.x),abs(p.z)))));}}
void hEll(inout Hit h,vec3 o,vec3 d,vec3 c,vec3 r,vec3 col){vec3 q=(o-c)/r,e=d/r;float a=dot(e,e),b=dot(q,e),k=b*b-a*(dot(q,q)-1.);if(k<0.)return;float t=(-b-sqrt(k))/a;if(t>0.&&t<h.t){h.t=t;h.n=normalize((q+e*t)/r);h.c=col;}}
void hCap(inout Hit h,vec3 o,vec3 d,vec3 a,vec3 b,float r,vec3 col){vec3 ba=b-a,oa=o-a;float bb=dot(ba,ba),bd=dot(ba,d),bo=dot(ba,oa),A=bb-bd*bd,H=bb*dot(d,oa)-bo*bd,C=bb*dot(oa,oa)-bo*bo-r*r*bb,k=H*H-A*C;if(k<0.)return;float t=(-H-sqrt(k))/A,y=bo+t*bd;if(y<0.||y>bb||t<=0.||t>h.t)return;h.t=t;h.n=(oa+t*d-ba*y/bb)/r;h.c=col;}
// 返回透过玻璃看到的光：o 玻璃上的点，d 视线（车身坐标），dw 视线（世界坐标），L 太阳方向（车身坐标），sun 已算阴影的阳光，amb 天光
vec3 cabin(vec3 o,vec3 d,vec3 dw,vec3 L,vec3 sun,vec3 amb,vec3 cPaint,float cSeed){
 d+=vec3(1e-5);vec3 lo=vec3(${f(-W)},${f(F)},${f(K)}),hi=vec3(${f(W)},${f(R)},${f(Z)}),m=1./d,t2=max((lo-o)*m,(hi-o)*m);float t=min(t2.x,min(t2.y,t2.z));vec3 p=o+d*t;Hit h;h.t=t;
 float see=0.;if(t==t2.y){h.n=vec3(0.,-sign(d.y),0.);h.c=d.y>0.?vec3(.16,.155,.15):vec3(.014);}
 else if(t==t2.x){h.n=vec3(-sign(d.x),0.,0.);h.c=mix(vec3(.022),vec3(.07,.068,.065),smoothstep(${f(B - 0.16)},${f(B - 0.14)},p.y)*.5);see=smoothstep(.004,-.004,sideD(p.z,p.y));}
 else{h.n=vec3(0.,0.,-sign(d.z));h.c=vec3(.02);see=${shape === 'truck' ? 'step(0.,d.z)*' : ''}smoothstep(${f(B + 0.01)},${f(B + 0.03)},p.y)*smoothstep(${f(R - 0.03)},${f(R - 0.06)},p.y);}
 vec3 glo=vec3(0.);float shy=0.;vec3 seat=${traffic ? 'mix(vec3(.028),vec3(.12,.09,.06),step(.7,fract(cSeed*5.1)))' : 'vec3(.022)'},su=${suit};
 hBox(h,o,d,vec3(0.,${f(B - 0.13)},${f(Z - 0.18)}),vec3(${f(W - 0.01)},.14,.24),0.,vec3(.018));
 hBox(h,o,d,vec3(${f(hx)},${f(B - 0.01)},${f(hz + 0.68)}),vec3(.17,.05,.09),0.,vec3(.012));
 {float tb=h.t;hBox(h,o,d,vec3(0.,${f(B + 0.005)},${f(hz + 0.6)}),vec3(.135,.075,.012),-.25,vec3(.004));if(h.t<tb&&h.n.z<-.5){vec3 e=o+d*h.t;vec2 q=vec2(-e.x/.135,(e.y-${f(B + 0.005)})/.075);float k=step(max(abs(q.x),abs(q.y)),.92),road=smoothstep(.10,.05,abs(q.x-.35*sin(q.y*2.2+1.)));glo=k*(mix(vec3(.010,.030,.050),vec3(.10,.42,.75),road*.8)+.25*step(.86,fract(q.y*3.))*step(q.x,-.45));shy=.3;}
 tb=h.t;hBox(h,o,d,vec3(${f(hx)},${f(B + 0.012)},${f(hz + 0.63)}),vec3(.155,.052,.03),0.,vec3(.006));if(h.t<tb&&h.n.z<-.5){vec3 e=o+d*h.t;vec2 q=vec2(e.x-${f(hx)},e.y-${f(B + 0.012)});float r=min(length(q-vec2(.075,0.)),length(q+vec2(.075,0.)));glo=vec3(.75,.80,.85)*smoothstep(.005,.002,abs(r-.040))+vec3(.9,.10,.04)*smoothstep(.006,.003,abs(q.y-.5*(abs(q.x)-.075)))*step(r,.034);shy=.3;}}
 hBox(h,o,d,vec3(0.,${f(B - 0.42)},${f(hz + 0.25)}),vec3(.09,.12,.42),0.,vec3(.020));
 for(float s=-1.;s<2.;s+=2.){vec3 c=vec3(s*${f(hx)},${f(hy)},${f(hz)});hBox(h,o,d,c+vec3(0.,-.47,-.18),vec3(.225,.28,.06),.30,seat);hEll(h,o,d,c+vec3(0.,-.22,-.255),vec3(.225,.19,.075),seat*1.2);hEll(h,o,d,c+vec3(0.,.02,-.27),vec3(${traffic ? '.13,.095,.055' : '.16,.15,.06'}),seat*${traffic ? '1.1' : '1.6'});hBox(h,o,d,c+vec3(0.,-.76,.14),vec3(.24,.09,.27),0.,seat);}
${C.bench ? ` hBox(h,o,d,vec3(0.,${f(hy - 0.4)},${f(C.bench - 0.3)}),vec3(${f(W - 0.1)},.33,.08),.3,seat);` : ''}
${C.cage ? ` for(float s=-1.;s<2.;s+=2.){hCap(h,o,d,vec3(s*.60,.35,-.52),vec3(s*.50,1.34,-.55),.022,vec3(.34,.35,.36));hCap(h,o,d,vec3(s*.50,1.34,-.55),vec3(s*.50,.8,-1.7),.02,vec3(.34,.35,.36));hCap(h,o,d,vec3(s*.50,1.35,-.55),vec3(s*.50,1.33,.3),.02,vec3(.34,.35,.36));hCap(h,o,d,vec3(s*.5,1.3,-.55),vec3(-s*.55,.5,-.55),.02,vec3(.34,.35,.36));}hCap(h,o,d,vec3(-.5,1.35,-.55),vec3(.5,1.35,-.55),.022,vec3(.34,.35,.36));` : ''}
 {vec3 c=vec3(${f(hx)},${f(hy)},${f(hz)});float tb=h.t;hEll(h,o,d,c,${traffic ? 'vec3(.085,.12,.105)' : 'vec3(.125,.135,.15)'},${skin});${traffic ? 'hEll(h,o,d,c+vec3(0.,.035,-.022),vec3(.092,.105,.105),vec3(.02,.015,.012));' : `if(h.t<tb){vec3 e=o+d*h.t-c;float s=abs(e.x);h.c=mix(vec3(.50,.50,.48),cPaint,min(1.,smoothstep(.030,.033,s)*smoothstep(.062,.059,s)+smoothstep(-.030,-.034,e.y+e.z*.25)));h.c=mix(h.c,vec3(.012),min(1.,smoothstep(-.074,-.078,e.y)+smoothstep(.006,.003,abs(abs(e.y-.012+e.z*.05)-.052))*step(-.02,e.z)));shy=.5;tb=h.t;}
 if(h.t==tb&&shy>.4){vec3 e=o+d*h.t-c;float v=smoothstep(.050,.046,abs(e.y-.012+e.z*.05))*smoothstep(-.012,-.004,e.z);h.c=mix(h.c,vec3(.006),v);shy=mix(.5,1.6,v);}`}
 tb=h.t;hEll(h,o,d,c+vec3(0.,-.40,-.05),vec3(.205,.28,.13),su);${traffic ? '' : 'if(h.t<tb){shy=0.;vec3 e=o+d*h.t-c;float s=abs(abs(e.x)-.085-(e.y+.3)*.12);h.c=mix(h.c,mix(vec3(.42,.012,.010),vec3(.45),step(.9,fract(e.y*9.))),smoothstep(.024,.021,s)*step(e.y,-.13));h.c=mix(h.c,vec3(.5),smoothstep(.045,.042,length(e-vec3(0.,-.42,.08))));}'}vec3 w=c+vec3(0.,-.27,.47);for(float s=-1.;s<2.;s+=2.)hCap(h,o,d,c+vec3(s*.18,-.24,-.02),w+vec3(s*.16,.04,.0),.05,su);${traffic ? '' : 'for(float s=-1.;s<2.;s+=2.){float t1=h.t;hEll(h,o,d,w+vec3(s*.165,.05,.0),vec3(.045,.055,.05),mix(vec3(.02),cPaint,.7));if(h.t<t1)shy=0.;}'}
 vec3 wn=normalize(vec3(0.,.42,-1.));float tw=dot(w-o,wn)/dot(d,wn);if(tw>0.&&tw<h.t){vec3 q=o+d*tw-w;float r=length(q);if(abs(r-.175)<.016||r<.05||(abs(q.y+.01)<.014&&r<.17)){h.t=tw;h.n=wn;h.c=vec3(.015);see=0.;}}}
 if(h.t<t)see=0.;p=o+d*h.t;
 if(t==t2.x&&h.t==t){float a=smoothstep(.02,.012,abs(p.y-${f(B - 0.22)}))*step(${f(hz - 0.35)},p.z)*step(p.z,${f(hz + 0.35)});h.c=mix(h.c,mix(vec3(.05),cPaint*.6,.5),a);}
 // 阳光能不能从车窗照到这里：往太阳走，看从哪面出去
 vec3 q=1./(L+vec3(1e-5)),e=max((lo-p)*q,(hi-p)*q);float te=min(e.x,min(e.y,e.z));vec3 x=p+L*te;float lit=te==e.y?0.:te==e.x?smoothstep(.02,-.02,sideD(x.z,x.y)):smoothstep(${f(B - 0.01)},${f(B + 0.04)},x.y);
 float open=.16+.34*smoothstep(${f(B - 0.45)},${f(B + 0.1)},p.y);
 vec3 c=h.c*(amb*open*(.6+.4*h.n.y)+sun*.3183*lit*max(dot(h.n,L),0.)*.7);
 c+=vec3(.02,.05,.07)*smoothstep(.3,0.,length(p-vec3(${f(hx)},${f(B - 0.05)},${f(hz + 0.6)})))*${glow};
 if(h.t<t){c+=glo*(.35+1.1*${glow});if(shy>0.){vec3 rf=reflect(d,h.n);c+=(amb*.55*(.5+.5*rf.y)+sun*lit*pow(max(dot(rf,L),0.),90.)*3.)*shy*(.10+.9*pow(1.-max(dot(-d,h.n),0.),4.));}}
 cSee=see;return c*(1.-see);}
`;
}
// 顶点里准备好视线和太阳的车身坐标；inst：实例化的车流
export const cabinVert = (inst) => `{mat4 cm=${inst ? 'modelMatrix*instanceMatrix' : 'modelMatrix'};mat3 cr=transpose(mat3(cm));vE=cr*(cameraPosition-cm[3].xyz);vL=cr*uSunDir;}`;
// 放在光照算完之后：这时 directLight.color 是乘过阴影的阳光
export const cabinLight = (paint, seed) => `if(gls>.01){vec3 vv=normalize(vViewPosition);float cdn=max(dot(vv,normal),0.),fr=.04+.96*pow(1.-cdn,5.);vec3 dw=normalize(vW-cameraPosition),sunL=vec3(0.);
#if NUM_DIR_LIGHTS>0
sunL=directLight.color;
#endif
vec3 amb=getIBLIrradiance(normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz))*.3183*ambientVis;
float far=length(vW-cameraPosition);vec3 cc=far<38.?cabin(vO,normalize(vO-vE),dw,vL,sunL,amb+lmpE*.25,${paint},${seed}):amb*.02;if(cSee>.01)cc+=prMix(dw,1.5)*.55*cSee;
totalEmissiveRadiance+=cc*gls*(1.-fr)*vec3(.70,.74,.73);}`;
