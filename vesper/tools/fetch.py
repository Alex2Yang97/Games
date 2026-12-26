"""python fetch.py [mh|surf|scan|all]：把烘焙要用的公开素材下载到 tools/.assets（或 $VESPER_ASSETS）。

全部是 CC0（公有领域）素材：MakeHuman 的人体、衣服和头发，Poly Haven 的照片材质和扫描模型。
只有重新烘焙时才需要；游戏本身不联网。
"""
import concurrent.futures as cf
import io
import json
import os
import subprocess
import sys
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('VESPER_ASSETS') or os.path.join(HERE, '.assets')
PACKS = {'system': 'makehuman_system_assets', **{k: k for k in ('bodyparts05', 'shirts01', 'pants01', 'dress01', 'hats01', 'suits01', 'glasses01', 'shoes01')}}

# 地面和墙面，顺序就是 tex.js 里的层号：(素材名, 每边重复几次)
SURF = [('asphalt_04', 1), ('concrete_pavement_03', 1), ('sparse_grass', 2), ('rock_face_03', 1), ('coast_sand_04', 2), ('park_dirt', 1), ('brick_wall_10', 1),
        ('plastered_wall_03', 1), ('tarred_gravel', 2), ('clay_roof_tiles_02', 2), ('worn_corrugated_iron', 2), ('cobblestone_pavement', 1), ('bark_brown_02', 1), ('weathered_brown_planks', 1)]
SCAN = ['fire_hydrant', 'metal_trash_can', 'modular_street_seating', 'planter_box_02', 'namaqualand_boulder_04', 'Barrel_01', 'trashbag', 'concrete_road_barrier', 'utility_box_01', 'utility_box_02', 'cardboard_box_01', 'Sofa_01', 'modern_coffee_table_01',
        'painted_wooden_nightstand', 'potted_plant_02', 'metal_office_desk', 'vintage_cabinet_01', 'shrub_04', 'fir_sapling', 'calathea_orbifolia_01', 'outdoor_table_chair_set_01', 'wooden_crate_02', 'old_tyre']


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-fetch'}), timeout=120) as r:
        return r.read()


def put(path, url):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        b = get(url)
        with open(path + '.part', 'wb') as f:
            f.write(b)
        os.replace(path + '.part', path)


def surf(name):
    f = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
    for k, key in (('col', 'Diffuse'), ('nor', 'nor_gl'), ('rough', 'Rough'), ('disp', 'Displacement'), ('ao', 'AO')):
        if key in f:
            put(os.path.join(ROOT, 'ph', name, k + '.jpg'), f[key]['1k']['jpg']['url'])


def scan(name):
    g = json.loads(get(f'https://api.polyhaven.com/files/{name}'))['gltf']['1k']['gltf']
    base = os.path.join(ROOT, 'ph', name)
    put(os.path.join(base, 'model.gltf'), g['url'])
    for k, v in g['include'].items():
        p = os.path.normpath(os.path.join(base, k))
        if p.startswith(base + os.sep):
            put(p, v['url'])


def pack(k):
    out = os.path.join(ROOT, 'packs', k)
    if not os.path.isdir(out):
        n = PACKS[k]
        z = zipfile.ZipFile(io.BytesIO(get(f'https://files2.makehumancommunity.org/asset_packs/{n}/{n}_cc0.zip')))
        z.extractall(out + '.part')  # zipfile 会去掉越界路径
        os.replace(out + '.part', out)


def base(_):
    out = os.path.join(ROOT, 'makehuman')
    if not os.path.isdir(out):
        subprocess.run(['git', 'clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/makehumancommunity/makehuman', out], check=True)
        subprocess.run(['git', '-C', out, 'sparse-checkout', 'set', 'makehuman/data'], check=True)
        os.symlink(os.path.join('makehuman', 'data'), os.path.join(out, 'data'))


if __name__ == '__main__':
    k = sys.argv[1] if len(sys.argv) > 1 else 'all'
    only = sys.argv[2:]
    jobs = [(surf, n) for n, _ in SURF] * (k in ('surf', 'all')) + [(scan, n) for n in SCAN] * (k in ('scan', 'all')) + ([(base, 'makehuman')] + [(pack, n) for n in PACKS]) * (k in ('mh', 'all'))
    jobs = [j for j in jobs if not only or j[1] in only]
    bad = 0
    with cf.ThreadPoolExecutor(10) as ex:
        for f, (_, n) in [(ex.submit(fn, n), (fn, n)) for fn, n in jobs]:
            try:
                f.result()
                print('有了', n, flush=True)
            except Exception as e:
                bad += 1
                print('失败', n, e, flush=True)
    sys.exit(bad > 0)
