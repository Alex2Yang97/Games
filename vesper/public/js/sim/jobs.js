// 支线：住在两座岛上的人托你办的十件事。写法和主线一样（步骤类型见 story.js），另外多了几种玩法：
// fish 钓鱼，tail 跟车，snap 拍照，pad 跳伞落进圈里。need 是要先做完的主线。
import { IX, EMBER } from './isle.js';

export function jobs(G, races) {
  const S = G.w.spots, T = (x, z) => G.g.terrain(x, z), R = (x, z) => G.road(x, z), D = (k) => { const b = G.w.buildings[S[k][0]]; return { ...b.door, h: b.rot }; }, near = (k) => { const d = D(k); return R(d.x, d.z); };
  const curb = (x, z) => { const p = R(x, z), l = p.e.half + 1.6, a = p.cx - p.dz * l * p.side, b = p.cz + p.dx * l * p.side; return { x: a, z: b, y: G.g.height(a, b, p.y + 1), h: Math.atan2(p.cx - a, p.cz - b) }; }; // 路边，脸朝马路
  const talk = (at, who, say, x) => ({ scene: { at, cast: { [who]: [-0.95, 0] }, me: [0.75, 0], ...x }, say }), diner = D('diner'), hosp = D('hospital'), lh = S.lighthouse, wreck = { x: -1770, z: 1330 };
  const old = G.w.rooms.filter((q) => q.t === 'house').sort((a, b) => Math.hypot(a.x + 1096, a.z - 222) - Math.hypot(b.x + 1096, b.z - 222))[0], box = old.loot.find((l) => l.k === 'wardrobe');
  const sea = curb(-230, 1530), nei = curb(-600, 700), port = curb(1000, 560), reed = curb(IX - 890, 980), rim = curb(IX + 211, -854), mesa = curb(IX + 1150, -700), farm = curb(IX + 560, 1100), strip = curb(-1290, -250), g0 = races[5].pts[0], pit = { x: g0.x + Math.cos(g0.h) * 9, z: g0.z - Math.sin(g0.h) * 9, h: g0.h - Math.PI / 2 }; pit.y = G.g.height(pit.x, pit.z, g0.y + 1.5);
  const beach = { x: -420, z: 1400 }, sand = { ...beach, y: T(beach.x, beach.z), h: 0 }, camp = { x: mesa.x + 70, z: mesa.z - 60 }, rock = (a, r) => ({ x: EMBER.x + Math.sin(a) * (EMBER.lava + r), z: EMBER.z + Math.cos(a) * (EMBER.lava + r) }), lamp = (x, z) => { const p = curb(x, z); return { x: p.x, z: p.z, lamp: 1 }; };
  return [
    { id: 'j1', title: '夜鱼', who: '海叔', at: sea, need: 's2', pay: 900, steps: [
      talk(sea, '海叔', [['海叔', '莫姨的鱼汤，用的鱼一直是我钓的。'], ['海叔', '这两天手抖，竿子都握不稳。', { f: 'sad' }], ['岑舟', '钓几条？', { f: 'smile' }], ['海叔', '三条。靴子不算。', { f: 'smile' }]], { mood: 'home', hour: 19 }),
      { fish: 3, cp: 1, text: '面朝海边，钓三条鱼' }, { go: near('diner'), time: 170, text: '趁鱼还新鲜，送到面馆' },
      talk(diner, '莫姨', [['莫姨', '海叔让你送的？他人呢？'], ['岑舟', '说手抖。'], ['莫姨', '……他手抖，是每年快到那天的时候。', { f: 'sad' }], ['莫姨', '给他留一碗。你送，他肯吃。', { f: 'warm' }]], { mood: 'home' })] },
    { id: 'j2', title: '衣柜里的相册', who: '老街坊', at: nei, need: 's4', pay: 1500, steps: [
      talk(nei, '老街坊', [['老街坊', '我那套老房子，去年抵给鲸帮了。', { f: 'sad' }], ['老街坊', '房子不要了。可老伴的相册，还在卧室衣柜里。', { f: 'sad' }], ['岑舟', '现在谁住着？'], ['老街坊', '不认识。等他们睡了再去，别吓着人家。', { f: 'warm' }]], { mood: 'sad', hour: 23.4 }),
      { act: { x: box.x, z: box.z, y: old.y }, cp: 1, key: '拿走相册', text: '蹲下撬开门锁，从卧室衣柜里找到相册' }, { go: R(nei.x, nei.z), text: '把相册带给老街坊' },
      talk(nei, '老街坊', [['老街坊', '这张是归灯节。她嫌我把她拍胖了。', { f: 'smile' }], ['岑舟', '后面那个举灯笼的，是我爸？'], ['老街坊', '是他。这张你拿着，我记得住她的样子。', { f: 'warm' }]], { mood: 'sad' })] },
    { id: 'j3', title: '尾灯', who: '白鹭', at: port, need: 's6', pay: 2200, steps: [
      talk(port, '白鹭', [['白鹭', '港务处有人一直在给鲸帮开后门。'], ['白鹭', '今晚收账人要去见他。我只差一张照片。'], ['岑舟', '跟着他的车，别跟太紧。'], ['白鹭', '也别跟丢。电台可没钱给你报销油费。', { f: 'smile' }]], { mood: 'tense', hour: 20.6 }),
      { tail: 'adagio', from: R(1130, 640), to: R(-240, 700), cp: 1, text: '开车跟住黑色轿车，保持距离' }, { snap: 1, cast: ['收账人', '灰西装'], text: '按 P 打开手机拍照，把两个人都拍下来' }, { go: R(port.x, port.z), text: '把照片带给白鹭' },
      talk(port, '白鹭', [['白鹭', '脸拍得真清楚。明早六点，全岛都会认识他。', { f: 'smile' }], ['岑舟', '你不怕？'], ['白鹭', '怕了十年，怕够了。', { f: 'warm' }]], { mood: 'light' })] },
    { id: 'j4', title: '晚潮号的钟', who: '小满', at: { ...hosp, x: hosp.x + Math.sin(hosp.h) * 5, z: hosp.z + Math.cos(hosp.h) * 5 }, need: 's8', pay: 3000, steps: [
      talk(hosp, '小满', [['小满', '我妈说，船沉之前，船上的钟一直在响。', { f: 'sad' }], ['小满', '她就是顺着钟声，游到你爸船边的。', { f: 'sad' }], ['小满', '那口钟还在海底。我想让它再响一次。'], ['岑舟', '在哪儿？'], ['小满', '灯塔西边。码头那儿有小艇。', { f: 'warm' }]], { mood: 'sad', hour: 15.5 }),
      { go: R(lh.x, lh.z), text: '去灯塔，找一艘小艇' }, { grab: { x: wreck.x + 6, z: wreck.z + 4, deep: 1 }, cp: 1, text: '潜到沉船边，取回船钟' }, { go: near('hospital'), text: '把船钟带回医院' },
      talk(hosp, '小满', [['小满', '……比我想的小。', { f: 'warm' }], ['岑舟', '敲一下？'], ['小满', '挂在急诊门口。每救回来一个人，就敲一下。', { f: 'warm' }], ['小满', '你爸那晚，该敲二十三下。', { f: 'warm' }]], { mood: 'home' })] },
    { id: 'j5', title: '天上掉蛋糕', who: '阿柴', at: strip, need: 's5', pay: 2000, steps: [
      talk(strip, '阿柴', [['阿柴', '小满今天生日，人在月牙滩。', { f: 'smile' }], ['阿柴', '我订了蛋糕。路上堵得要命。'], ['岑舟', '所以？'], ['阿柴', '所以我借了架直升机。你会跳伞吧？', { f: 'smile' }], ['岑舟', '……蛋糕会吗？', { f: 'smile' }]], { mood: 'light', hour: 16.2 }),
      { take: 'heron', cp: 1, p: { x: S.airstrip.x + 14, z: S.airstrip.z + 60, h: 2.6, y: T(S.airstrip.x + 14, S.airstrip.z + 60) }, text: '登上旧机场的直升机' }, { pad: { ...beach, r: 30 }, text: '飞到月牙滩上空跳伞，落进圈里' },
      talk(sand, '小满', [['小满', '你……从天上下来的？', { f: 'smile' }], ['岑舟', '外卖。请给五星。', { f: 'smile' }], ['小满', '奶油都歪了。', { f: 'smile' }], ['小满', '是我收过最好的蛋糕。替我谢谢阿柴。', { f: 'warm' }]], { mood: 'light' })] },
    { id: 'j6', title: '苇荡里的灯', who: '苇伯', at: reed, pay: 1500, steps: [
      talk(reed, '苇伯', [['苇伯', '你走路的样子，像一个人。'], ['苇伯', '那年我的灯坏了三年，是他从对岸过来修的。只收了我一条鱼。', { f: 'warm' }], ['岑舟', '……他是我爸。', { f: 'sad' }], ['苇伯', '怪不得。灯又灭了。我爬不动梯子了，你来？', { f: 'warm' }]], { mood: 'sad', hour: 18.6 }),
      { act: lamp(IX - 1000, 930), cp: 1, key: '点灯', text: '点亮苇荡的第一盏灯' }, { act: lamp(IX - 1120, 820), key: '点灯', text: '点亮第二盏灯' }, { act: lamp(IX - 860, 760), key: '点灯', text: '点亮最后一盏灯' }, { go: R(reed.x, reed.z), text: '回去找苇伯' },
      talk(reed, '苇伯', [['苇伯', '亮了。水鸟晚上也认得路了。', { f: 'smile' }], ['苇伯', '你爸说过，灯不用很亮，在那儿就行。', { f: 'warm' }], ['岑舟', '他也这么跟我说。', { f: 'warm' }], ['苇伯', '拿条鱼走。规矩不能坏。', { f: 'smile' }]], { mood: 'home' })] },
    { id: 'j7', title: '烫手的石头', who: '林砚', at: rim, pay: 2400, steps: [
      talk(rim, '林砚', [['林砚', '别站那儿，鞋底会化。'], ['岑舟', '你就住在火山口上？', { f: 'smile' }], ['林砚', '山在升温。我要三块新石头，才能让镇上的人相信。'], ['林砚', '拿到就走。它们凉得很快。']], { mood: 'tense', hour: 10 }),
      { grab: rock(5.5, 100), cp: 1, text: '在火山口边上找第一块石头' }, { grab: rock(0.2, 75), text: '找第二块石头' }, { grab: rock(0.75, 105), text: '找第三块石头' }, { go: R(IX - 1130, 30), time: 260, cp: 1, text: '趁石头没凉，送到露湾镇', talk: [['林砚', '镇口有人等你。路上弯多，别学石头往下滚。']] },
      { say: [['林砚', '数据收到了。镇上答应装警报器了。'], ['林砚', '你可能刚救了三千个人。也可能只是搬了三块石头。'], ['岑舟', '我希望是后一种。']] }] },
    { id: 'j8', title: '最后一圈', who: '阿飞', at: pit, pay: 3000, steps: [
      talk(pit, '阿飞', [['阿飞', '我排第一排了六年，下个月封路，赛道就拆了。', { f: 'sad' }], ['岑舟', '你不跑最后一场？'], ['阿飞', '手腕断了。', { f: 'sad' }], ['阿飞', '替我跑。只能是第一。别的名次我自己也会拿。', { f: 'smile' }]], { mood: 'light', hour: 14 }),
      { race: 5, top: 1, cp: 1, text: '拿下第一名' },
      talk(pit, '阿飞', [['阿飞', '出弯那一下，你比我早了半秒给油。'], ['岑舟', '你在数？', { f: 'smile' }], ['阿飞', '我数了六年。', { f: 'smile' }], ['阿飞', '赛道不拆了。刚才看台上，坐着镇长。', { f: 'smile' }]], { mood: 'home' })] },
    { id: 'j9', title: '红岩滩的货', who: '罗姐', at: mesa, pay: 3500, steps: [
      talk(mesa, '罗姐', [['罗姐', '我开了二十年货车，头一回让人把车抢了。', { f: 'mad' }], ['岑舟', '车上是什么？'], ['罗姐', '日升城医院的发电机。他们以为是酒。', { f: 'mad' }], ['罗姐', '人在前面扎营。车还给我，酒我请。', { f: 'smile' }]], { mood: 'tense', hour: 17.4 }),
      { fight: camp, n: 6, guns: [1, 2, 3], near: 70, cp: 1, text: '去红岩滩的营地，打退劫车的人' }, { take: 'cube', p: R(camp.x, camp.z), color: '#c9632f', cp: 1, text: '开走罗姐的货车' }, { go: R(IX + 950, 330), car: 'cube', minHp: 25, hunters: 2, text: '把发电机送到日升城', talk: [['罗姐', '后面有车？别管，那台车比他们结实。']] },
      { say: [['罗姐', '医院来电话了，灯一盏都没灭。'], ['岑舟', '酒呢？'], ['罗姐', '开车的人不喝酒。请你喝汽水。']] }] },
    { id: 'j10', title: '早班药', who: '阿禾', at: farm, pay: 1800, steps: [
      talk(farm, '阿禾', [['阿禾', '五户人家，药都得在早饭前送到。'], ['阿禾', '我的车昨晚趴窝了，偏偏今天轮到最远的那几家。', { f: 'sad' }], ['岑舟', '我以前送面，汤都没洒过。', { f: 'smile' }], ['阿禾', '药比汤要紧。也比汤苦。', { f: 'smile' }]], { mood: 'light', hour: 6.1 }),
      { drops: [[IX + 730, 700], [IX + 1290, 460], [IX + 1100, 120], [IX + 220, 430], [IX - 220, -240]], time: 420, cp: 1, text: '把药送到五户人家', talk: [['阿禾', '先去日升城那几家，再往山上走。']] },
      { say: [['阿禾', '五家都打电话来了，说今天的人比药先到。'], ['阿禾', '山上那位奶奶问，明天还是你来吗？'], ['岑舟', '……告诉她，路过就来。']] }] },
  ];
}
