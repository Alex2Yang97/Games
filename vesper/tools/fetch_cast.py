"""python fetch_cast.py [people|cars|all] [名字…]：下载人物和车辆的原始模型到 tools/.assets（或 $VESPER_ASSETS）。

人物：Microsoft Rocketbox（MIT）。车辆：Sketchfab 作者以 CC BY 4.0 发布、收录在 Objaverse 里的模型。都要署名，见 CREDITS.md。
只有重新烘焙时才需要；游戏本身不联网。
"""
import concurrent.futures as cf
import io
import json
import os
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from fetch import ROOT, get, put

# 固定在做模型时用的那个版本
SHA = '0943055db6ec570bcef9f2c8b41c9e5467c808f9'
RB = f'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{SHA}/'
OBJ = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/'
CARS = {'adagio': '000-013/95f32d0d23bf4db48b1b28843385685f', 'swallow': '000-033/28f4c220763242cf9cd41206f703953c', 'rhino': '000-058/80fa8ee8cb34490390bccd54659d90b3',
        'cab': '000-101/bf29aca039c447ab913608e3f6818875', 'wasp': '000-136/0897a975845647919728095d117a6255'}  # patrol 和 cab 用同一个


def people():
    """要用到的人物文件：(仓库里的路径, 存到哪, 字节数)"""
    from cast import CAST, DONOR
    need = {c[0] for c in CAST.values()} | set(DONOR.values())
    tree = [x for x in json.loads(get(f'https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/{SHA}?recursive=1'))['tree'] if x['type'] == 'blob']
    have = {x['path'] for x in tree}
    for x in tree:
        p = x['path'].split('/')
        if p[:2] != ['Assets', 'Avatars'] or len(p) < 6 or p[3] not in need or p[4] not in ('Export', 'Textures'):
            continue
        if any(k in p[5] for k in ('gun', 'pistol', 'wrinkle', '.mat', '.shader')) or p[2] == 'Professions' and p[3].startswith('Female_Party'):
            continue
        if p[4] == 'Export':  # 只要带表情的那一份，没有才用普通的
            f = '/'.join(p[:5] + [p[3] + '_facial.fbx'])
            if x['path'] != (f if f in have else '/'.join(p[:5] + [p[3] + '.fbx'])):
                continue
        yield p[3], x['path'], os.path.join(ROOT, 'cast', p[3], os.path.basename(p[5]).replace('.tga', '.png' if 'opacity' in p[5] else '.jpg')), x['size']


def one(path, out, size):
    if os.path.exists(out):
        return
    b = get(RB + urllib.parse.quote(path))
    if len(b) != size:
        raise OSError(f'只收到 {len(b)} / {size} 字节')
    if not path.endswith('.fbx'):  # tga 很大，边下边转
        from PIL import Image
        m, o = Image.open(io.BytesIO(b)), io.BytesIO()
        m.save(o, 'PNG', compress_level=2) if out.endswith('.png') else m.convert('RGB').save(o, 'JPEG', quality=96, subsampling=0)
        b = o.getvalue()
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out + '.part', 'wb') as f:
        f.write(b)
    os.replace(out + '.part', out)


if __name__ == '__main__':
    k, only = sys.argv[1] if len(sys.argv) > 1 else 'all', sys.argv[2:]
    jobs = [(os.path.basename(p), one, (p, o, n)) for who, p, o, n in (people() if k in ('people', 'all') else ()) if not only or who in only]
    jobs += [(n, put, (os.path.join(ROOT, 'cars', u.split('/')[1][:6] + '.glb'), OBJ + u + '.glb')) for n, u in CARS.items() if k in ('cars', 'all') and (not only or n in only)]
    bad = 0
    with cf.ThreadPoolExecutor(10) as ex:
        for n, f in [(n, ex.submit(fn, *a)) for n, fn, a in jobs]:
            try:
                f.result()
            except Exception as e:
                bad += 1
                print('失败', n, e, flush=True)
    print(f'{len(jobs) - bad} / {len(jobs)} 个文件就绪')
    sys.exit(bad > 0)
