"""python3 -I strides.py <存放 .fbx 的文件夹>：从真人动作捕捉里提取跑姿，写成 public/js/host/strides.js。只需要 numpy。
数据来自卡内基梅隆大学动作捕捉库 http://mocap.cs.cmu.edu（资助：NSF EIA-0196217），FBX 版见 https://huggingface.co/datasets/gbionics/cmu-fbx 。
可以免费使用、修改和再分发，但不能单独出售这些动作数据，换了格式也不行。原始文件不随项目分发。"""
import glob
import json
import os
import struct
import sys
import zlib

import numpy as np

deg = np.degrees
WHO = ['16', '128', '35', '09', '102', '127']  # 步子够多、够干净的六个人


# ---- 二进制 FBX：只取骨架层级、静止变换与动画曲线 ----
def parse(path):
    b=open(path,'rb').read(); ver=struct.unpack_from('<I',b,23)[0]; big=ver>=7500; H=25 if big else 13
    def node(p):
        if big: end,n,_,ln=struct.unpack_from('<QQQB',b,p); 
        else: end,n,_,ln=struct.unpack_from('<IIIB',b,p)
        if end==0: return None,p+H
        name=b[p+H:p+H+ln].decode(); q=p+H+ln; props=[]
        for _ in range(n):
            t=chr(b[q]); q+=1
            if t in 'YCIFDL':
                f={'Y':'<h','C':'<?','I':'<i','F':'<f','D':'<d','L':'<q'}[t]; props.append(struct.unpack_from(f,b,q)[0]); q+=struct.calcsize(f)
            elif t in 'fdlib':
                cnt,enc,cl=struct.unpack_from('<III',b,q); q+=12; raw=b[q:q+cl]; q+=cl
                if enc: raw=zlib.decompress(raw)
                props.append(np.frombuffer(raw,{'f':'<f4','d':'<f8','l':'<i8','i':'<i4','b':'?'}[t],cnt))
            elif t in 'SR':
                l=struct.unpack_from('<I',b,q)[0]; q+=4; props.append(b[q:q+l]); q+=l
            else: raise ValueError(t)
        kids=[]
        while q<end:
            k,q=node(q)
            if k is None: break
            kids.append(k)
        return (name,props,kids),end
    p=27; out=[]
    while p<len(b):
        k,p=node(p)
        if k is None: break
        out.append(k)
    return out
def eul(x,y,z): # XYZ 顺序：R = Rz Ry Rx（度，可为数组）
    x,y,z=[np.radians(np.asarray(a,float)) for a in (x,y,z)]; cx,sx,cy,sy,cz,sz=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z)
    return np.stack([np.stack([cy*cz,sx*sy*cz-cx*sz,cx*sy*cz+sx*sz],-1),np.stack([cy*sz,sx*sy*sz+cx*cz,cx*sy*sz-sx*cz],-1),np.stack([-sy,sx*cy,cx*cy],-1)],-2)
SEC=46186158000
def load(path,fps=120):
    T=parse(path); kid=lambda n,k:[c for c in n[2] if c[0]==k]; objs=[n for n in T if n[0]=='Objects'][0]; con=[n for n in T if n[0]=='Connections'][0]
    M={};curve={}
    for o in objs[2]:
        if o[0]=='Model':
            pr={p[1][0].decode():p[1][4:] for q in kid(o,'Properties70') for p in q[2]}; M[o[1][0]]=dict(name=o[1][1].split(b'\0')[0].decode(),type=o[1][2].decode(),pr=pr,parent=None,an={})
        if o[0]=='AnimationCurve': curve[o[1][0]]=(kid(o,'KeyTime')[0][1][0]/SEC,kid(o,'KeyValueFloat')[0][1][0])
    acn={}; 
    for c in con[2]:
        k,a,b_=c[1][0],c[1][1],c[1][2]
        if k==b'OO' and a in M and b_ in M: M[a]['parent']=b_
        if k==b'OP' and a in curve: acn.setdefault(b_,{})[c[1][3].decode()[-1]]=a
    for c in con[2]:
        if c[1][0]==b'OP' and c[1][1] in acn and c[1][2] in M: M[c[1][2]]['an'][c[1][3].decode()]=acn[c[1][1]]
    t0=min(t[0] for t,_ in curve.values()); t1=max(t[-1] for t,_ in curve.values()); t=np.arange(t0,t1+1e-6,1/fps); W={}
    def world(i):
        if i in W: return W[i]
        m=M[i]; g=lambda k,d:np.array([float(x) for x in m['pr'].get(k,d)[:3]]); tr=[np.full(len(t),v) for v in g('Lcl Translation',[0,0,0])]; ro=[np.full(len(t),v) for v in g('Lcl Rotation',[0,0,0])]; sc=g('Lcl Scaling',[1,1,1])
        for k,arr in (('Lcl Translation',tr),('Lcl Rotation',ro)):
            for ax,c in m['an'].get(k,{}).items(): ct,cv=curve[c]; arr['XYZ'.index(ax)]=np.interp(t,ct,cv)
        R=eul(*g('PreRotation',[0,0,0]))@eul(*ro)
        P=np.stack(tr,-1); R=R*sc[None,None,:]
        if m['parent'] is not None: pR,pP=world(m['parent']); P=pP+np.einsum('nij,nj->ni',pR,P); R=pR@R
        W[i]=(R,P); return W[i]
    J={}
    for i,m in M.items(): R,P=world(i); J[m['name']]=(R,P)
    return t-t0,J,{m['name']:(M[m['parent']]['name'] if m['parent'] else None) for m in M.values()}


# ---- 找步子 ----
def smooth(x,n): k=np.hanning(n+2)[1:-1]; k/=k.sum(); p=n//2; return np.stack([np.convolve(np.pad(c,(p,n-1-p),'edge'),k,'valid') for c in x.reshape(len(x),-1).T],-1).reshape(x.shape)
def clip(id):
    t,J,_=load(f'{D}/{id}.fbx'); g=lambda n:J[n][1]
    leg=np.median(np.linalg.norm(g('rShin')-g('rThigh'),axis=1)+np.linalg.norm(g('rFoot')-g('rShin'),axis=1)); k=.837/leg # 换算成游戏球员的腿长
    P={n:smooth(p*k,7) for n,(R,p) in J.items() if n in ('hip','abdomen','chest','neck','head','rCollar','rShldr','rForeArm','rHand','rThigh','rShin','rFoot','lCollar','lShldr','lForeArm','lHand','lThigh','lShin','lFoot','rMid1','lMid1')}
    return t,P,J
def vel(p,fps=120): return np.gradient(p,1/fps,axis=0)
def strikes(P,s): # 触地：脚踝低且相对地面几乎不动
    f=P[s+'Foot']; v=np.linalg.norm(vel(f),axis=1); h=f[:,1]-np.percentile(np.minimum(P['lFoot'][:,1],P['rFoot'][:,1]),3); c=np.linalg.norm(vel(P['hip'])[:,[0,2]],axis=1); on=(v<np.maximum(.35*smooth(c,61),.35))&(h<.14)
    # 去掉过短的碎段
    on=smooth(on.astype(float),7)>.5; return [i for i in range(1,len(on)) if on[i] and not on[i-1]],on


# ---- 换算成游戏骨架的动作通道 ----
def unit(v): return v/np.linalg.norm(v,axis=-1,keepdims=True)
def channels(P,sm,vel):
    """把关节位置换算成游戏骨架的动作通道（度），全部相对行进方向"""
    n=len(P['hip']); h=sm(vel(P['hip'])[:,[0,2]],61); hd=unit(h); f=np.stack([hd[:,0],np.zeros(n),hd[:,1]],-1); up=np.tile([0.,1,0],(n,1)); left=np.cross(up,f)
    loc=lambda v:np.stack([(v*left).sum(1),v[:,1],(v*f).sum(1)],-1)   # x 左 y 上 z 前
    L=lambda a,b:loc(P[b]-P[a])
    yaw=lambda v:deg(np.arctan2(-v[:,2],v[:,0])); roll=lambda v:deg(np.arctan2(v[:,1],np.hypot(v[:,0],v[:,2])))
    pel=L('rThigh','lThigh'); sh=L('rShldr','lShldr'); C={}
    C['hy'],C['hr']=yaw(pel),roll(pel); C['sy'],C['sr']=yaw(sh)-C['hy'],roll(sh)-C['hr']
    mid=(P['lThigh']+P['rThigh'])/2; tr=loc(P['neck']-mid); C['lean']=deg(np.arctan2(tr[:,2],tr[:,1])); C['side']=deg(np.arctan2(tr[:,0],tr[:,1]))
    hd2=loc(P['head']-P['neck']); C['hy_']=mid[:,1]; x=unit(sh); y=unit(tr-(tr*x).sum(1,keepdims=True)*x); z=np.cross(x,y); B=np.stack([x,y,z],1) # 胸口坐标
    for s,g in (('l',1),('r',-1)):
        u=np.einsum('nij,nj->ni',B,unit(L(s+'Shldr',s+'ForeArm'))); w=np.einsum('nij,nj->ni',B,unit(L(s+'ForeArm',s+'Hand')))
        a=np.arcsin(np.clip(u[:,2],-1,1)); b=np.arctan2(u[:,0],-u[:,1]); C[s+'a']=deg(a); C[s+'b']=deg(b)*g
        cb,sb=np.cos(-b),np.sin(-b); w=np.stack([cb*w[:,0]-sb*w[:,1],sb*w[:,0]+cb*w[:,1],w[:,2]],-1); ca,sa=np.cos(a),np.sin(a); w=np.stack([w[:,0],ca*w[:,1]-sa*w[:,2],sa*w[:,1]+ca*w[:,2]],-1)
        C[s+'e']=deg(np.arccos(np.clip(-w[:,1],-1,1))); C[s+'t']=deg(np.arctan2(-w[:,0],w[:,2]))*g
        th,sk=L(s+'Thigh',s+'Shin'),L(s+'Shin',s+'Foot'); C[s+'th']=deg(np.arctan2(th[:,2],-th[:,1])); C[s+'kn']=C[s+'th']-deg(np.arctan2(sk[:,2],-sk[:,1])); C[s+'m']=deg(np.arctan2(th[:,0],-th[:,1]))*g
        C[s+'fw']=L(s+'Thigh',s+'Foot')[:,2]
    C['v']=np.linalg.norm(h,axis=1); C['turn']=deg(np.unwrap(np.arctan2(hd[:,0],hd[:,1]))); return C


def cycles(sub):
    """一个人的所有稳定步子。膝盖伸得最直的两个时刻就是离地与落地"""
    out = []
    for p in sorted(glob.glob(f'{D}/{sub}_*.fbx')):
        t, P, _ = clip(os.path.basename(p)[:-4]); C = channels(P, smooth, vel); ax = np.arange(len(t))
        for s, o in (('l', 'r'), ('r', 'l')):
            kn = C[s + 'kn']; st, _on = strikes(P, s); ev = []
            for a in st:
                if ev and a - ev[-1][2] < 45: continue
                lo = max(0, a - 16); land = lo + int(np.argmin(kn[lo:a + 3])); top = a + int(np.argmax(kn[a:a + 24])); tail = kn[top:top + 36]; ev.append((land, top + int(np.argmin(tail)) if len(tail) > 4 else 0, a))
            for (a, off, _), (b, _, _) in zip(ev, ev[1:]):
                if not a < off < b: continue
                T = (b - a) / 120; v = C['v'][a:b]; duty = (off - a) / (b - a)
                if not .42 < T < .95 or v.mean() < 2.5 or np.ptp(v) > 2.2 or np.ptp(C['turn'][a:b]) > 25 or not .18 < duty < .55: continue
                ph = np.linspace(a, b, 64, endpoint=False); g = 1 if s == 'l' else -1; f = lambda k: np.interp(ph, ax, C[k]); row = {k: f(k) * g for k in ('hy', 'hr', 'sy', 'sr')}; row['lean'] = f('lean'); row['py'] = f('hy_') * 100
                for k in 'abet': row[k] = f(s + k)
                u = np.linspace(off, b, 9); row['th'], row['kn'] = np.interp(u, ax, C[s + 'th']), np.interp(u, ax, kn); row.update(v=v.mean(), duty=duty, T=T); out.append(row)
    return out


if __name__ == '__main__':
    D = sys.argv[1]; r1 = lambda x: round(float(x), 1) + 0.0; rows = []
    for sub in WHO:
        R = cycles(sub); med = {k: np.median([r[k] for r in R], 0) for k in ('kn', 'a')}; far = [sum(np.abs(r[k] - med[k]).mean() for k in med) for r in R]; R = [R[i] for i in np.argsort(far)[:max(4, int(len(R) * .5))]]  # 去掉离群的步子
        A = lambda k: np.mean([r[k] for r in R], 0); o = {'v': r1(A('v'))}
        for k in ('hy', 'hr', 'sy', 'sr', 'lean', 'py', 'a', 'b', 'e', 't'):
            x = A(k); F = np.fft.rfft(x) / len(x); o[k] = [0 if k in ('hy', 'hr', 'sy', 'sr', 'py') else r1(x.mean())] + [r1(v) for n in range(1, 5) for v in (2 * F[n].real, -2 * F[n].imag)]
        th, kn = A('th'), A('kn'); zero = kn[-1] - 17; o['th'] = [r1(x - zero / 2) for x in th]; o['kn'] = [r1(x - zero) for x in kn]  # 标记点推算的膝盖有固定偏差，按落地时屈膝 17 度对齐
        rows.append(o); print(sub, len(R), '步 速度', o['v'], '着地 %.2f 步频 %.2f' % (A('duty'), 1 / A('T')), '偏差', r1(zero), '大腿', o['th'], '膝', o['kn'], '手臂', o['a'][0], o['e'][0], file=sys.stderr)
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/js/host/strides.js'), 'w') as f:
        f.write('// 真人跑姿：六个人各自的平均步态，由 tools/strides.py 从卡内基梅隆大学动作捕捉库（mocap.cs.cmu.edu，资助 NSF EIA-0196217）提取。可随游戏使用，但不能单独出售这份数据\n// 从同侧脚落地起算一个周期。hy hr 骨盆转动与侧倾 · sy sr 肩相对骨盆 · lean 前倾 · py 重心起伏（厘米）· a b e t 手臂前摆、外展、屈肘、内旋：[平均, cos1, sin1, cos2, sin2 …]（度）；th kn 摆动腿从离地到落地的大腿角与屈膝\n')
        f.write('export const STRIDES = [\n' + ',\n'.join('  { ' + ', '.join(f'{k}: {json.dumps(v)}' for k, v in o.items()) + ' }' for o in rows) + ',\n];\n')
