"""python fetch.py [mh|surf|scan|plant|room|car|all]：把烘焙要用的公开素材下载到 tools/.assets（或 $VESPER_ASSETS）。

MakeHuman 的人体、衣服和头发，Poly Haven 的照片材质和扫描模型，都是 CC0（公有领域）；Khronos 的 Car Concept 是 CC-BY 4.0，要署名（见 CREDITS.md）。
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
        ('plastered_wall_03', 1), ('tarred_gravel', 2), ('clay_roof_tiles_02', 2), ('worn_corrugated_iron', 2), ('cobblestone_pavement', 1), ('bark_brown_02', 1), ('weathered_brown_planks', 1),
        ('red_brick_03', 2), ('yellow_brick', 1), ('brick_wall_02', 1), ('factory_brick', 1), ('white_sandstone_bricks_03', 1), ('granite_tile_03', 1), ('concrete_wall_008', 1), ('rectangular_facade_tiles', 1),
        ('painted_plaster_wall', 1), ('exterior_wall_cladding_03', 1), ('concrete_slab_wall', 1), ('wood_floor', 1), ('marble_01', 1),
        ('forest_leaves_02', 1), ('leafy_grass', 1), ('asphalt_02', 1), ('grass_path_3', 1)]
SCAN = ['fire_hydrant', 'metal_trash_can', 'modular_street_seating', 'planter_box_02', 'namaqualand_boulder_04', 'Barrel_01', 'trashbag', 'concrete_road_barrier', 'utility_box_01', 'utility_box_02', 'cardboard_box_01', 'Sofa_01', 'modern_coffee_table_01',
        'painted_wooden_nightstand', 'potted_plant_02', 'metal_office_desk', 'vintage_cabinet_01', 'shrub_04', 'fir_sapling', 'calathea_orbifolia_01', 'outdoor_table_chair_set_01', 'wooden_crate_02', 'old_tyre', 'exterior_aircon_unit', 'power_box_01', 'industrial_wall_sconce', 'security_camera_01']

# 整棵的树（trees.py）、草和野花（leaf.py）：叶片的透明图要另外下载
PLANT = 'jacaranda_tree tree_small_02 island_tree_01 fir_sapling_medium fir_tree_01 grass_medium_01 grass_medium_02 grass_bermuda_01 dandelion_01 celandine_01 periwinkle_plant shrub_01 shrub_03 nettle_plant weed_plant_02'.split()

# 橱窗和窗户后面的房间（rooms.py 拿它们布景再渲染成图）
ROOM = """ArmChair_01 BarberShopChair_01 Camera_01 CashRegister_01 Chandelier_02 CheeseBox_01 ClassicConsole_01 CoffeeCart_01 CoffeeTable_01 GothicBed_01 GothicCabinet_01 GreenChair_01 Ottoman_01 Shelf_01
Television_01 Ukulele_01 WoodenChair_01 WoodenTable_01 WoodenTable_02 WoodenTable_03 all_purpose_cleaner american_football anthurium_botany_01 antique_ceramic_vase_01 bananas bar_chair_round_01 baseball_01 bleach_bottle
book_encyclopedia_set_01 boombox brass_pot_01 brass_vase_01 brass_vase_03 carrot_cake cassette_player ceramic_vase_01 ceramic_vase_02 ceramic_vase_03 ceramic_vase_04 chinese_armchair chinese_cabinet chinese_chandelier
chinese_commode chinese_console_table chinese_screen_panels chinese_sofa chinese_stool chinese_tea_table classic_laptop cleaner_tin_01 coffee_table_round_01 concrete_cat_statue croissant desk_lamp_arm_01
dining_chair_02 dining_table drain_cleaner drawer_cabinet Drill_01 electric_stove fancy_picture_frame_01 fancy_picture_frame_02 fern_02 folding_wooden_stool food_apple_01 food_avocado_01 food_kiwi_01 food_lime_01 food_lychee_01
food_pears_asian_01 food_pomegranate_01 football gamepad gaming_console hamburger_buns hand_truck hanging_industrial_lamp hanging_picture_frame_01 hanging_picture_frame_02 hanging_picture_frame_03 industrial_pipe_lamp
industrial_storage_cart jug_01 ladder_sectioned_01 lantern_chandelier_01 lemon long_life_food marble_bust_01 metal_stool_01 metal_tool_chest metal_toolbox mid_century_lounge_chair modern_arm_chair_01 modern_ceiling_lamp_01
modern_coffee_table_01 modern_coffee_table_02 modern_wooden_cabinet mounted_fluorescent_lights multi_cleaner_5_litre multi_cleaner_bottle office_notepads oil_tin ornate_mirror_01 pachira_aquatica_01 painted_wooden_cabinet
painted_wooden_cabinet_02 painted_wooden_chair_01 painted_wooden_shelves painted_wooden_table plastic_crate_01 plastic_crate_02 plastic_monobloc_chair_01 pot_enamel_01 potted_plant_01 potted_plant_02 potted_plant_04
portable_cassette_player round_wooden_table_01 round_wooden_table_02 rubber_boots rubber_duck_toy russian_food_cans_01 side_table_01 side_table_tall_01 Sofa_01 sofa_02 sofa_03 spray_paint_bottles standing_chalkboard_01
standing_picture_frame_01 stationery_supplies steel_frame_shelves_01 steel_frame_shelves_02 steel_frame_shelves_03 strawberry_chocolate_cake sweet_potato tea_set_01 television_02 throw_pillows_01 tool_cart treasure_chest
vintage_cabinet_01 vintage_electric_kettle vintage_grandfather_clock_01 vintage_microwave vintage_suitcase vintage_telephone_wall_clock vintage_video_camera wall_clock watering_can_metal_01 wicker_basket_01 wicker_basket_02
wine_barrel_01 wine_bottles_01 wooden_barrels_01 wooden_bookshelf_worn wooden_bowl_01 wooden_crate_01 wooden_crate_02 wooden_display_shelves_01 wooden_lantern_01 wooden_picnic_table wooden_stool_01 wooden_table_02 worn_metal_rack
yellow_onion metal_office_desk planter_pot_clay""".split()
# 房间里的地面和墙
DECO = 'wood_floor herringbone_parquet marble_01 floor_tiles_06 floor_tiles_02 laminate_floor_02 diagonal_parquet grey_tiles concrete_floor_02 dirty_carpet beige_wall_001 painted_plaster_wall white_plaster_02 brick_wall_10 square_tiled_wall'.split()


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


def plant(name):
    scan(name)
    for k, v in json.loads(get(f'https://api.polyhaven.com/files/{name}')).items():
        if k.lower().endswith('alpha'):  # 存成 alpha_<材质名>.png
            put(os.path.join(ROOT, 'ph', name, f"alpha_{(name + '_' + k[:-6]).rstrip('_')}.png"), v['1k']['png']['url'])


def car(_):
    u = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/'
    put(os.path.join(ROOT, 'carconcept', 'c.glb'), u + 'glTF-Binary/CarConcept.glb')
    put(os.path.join(ROOT, 'carconcept', 'LICENSE.md'), u + 'LICENSE.md')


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
    jobs = [(surf, n) for n, _ in SURF] * (k in ('surf', 'all')) + [(scan, n) for n in SCAN] * (k in ('scan', 'all')) + [(plant, n) for n in PLANT] * (k in ('plant', 'all')) + ([(scan, n) for n in ROOM] + [(surf, n) for n in DECO]) * (k in ('room', 'all')) + ([(base, 'makehuman')] + [(pack, n) for n in PACKS]) * (k in ('mh', 'all')) + [(car, 'carconcept')] * (k in ('car', 'all'))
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
