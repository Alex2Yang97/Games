// The board and cards, shared by the server and the browser. Every name is [English, 中文].
const GROUPS = [ // house price, colour
  [50, '#8d5a34'], [50, '#58b9e8'], [100, '#dc4c9a'], [100, '#f08a24'], [150, '#e0342c'], [150, '#f2c512'], [200, '#2a9d55'], [200, '#2b4fc7'],
];
const RENT = 4; // every rent below is multiplied by this
const city = (g, name, abbr, price, rent) => ({ type: 'city', g, name, abbr, price, rent: rent.map((r) => r * RENT) });
const airport = (name, abbr) => ({ type: 'air', name, abbr, price: 200, rent: [25, 50, 100, 200].map((r) => r * RENT) }) /* by airports owned */;
const util = (name, abbr, icon) => ({ type: 'util', name, abbr, price: 150, icon, rent: [4, 10].map((r) => r * RENT) }) /* times the dice, by utilities owned */;
const other = (type, name, abbr, more) => ({ type, name, abbr, ...more });
const chance = () => other('chance', ['Chance', '机会'], ['?', '机会']);
const fate = () => other('fate', ['Fate', '命运'], ['!', '命运']);
const SPACES = [
  other('start', ['Start', '起点'], ['GO', '起点']),
  city(0, ['Cairo', '开罗'], ['CAI', '开罗'], 60, [2, 10, 30, 90, 160, 250]), fate(),
  city(0, ['Nairobi', '内罗毕'], ['NBO', '内罗'], 60, [4, 20, 60, 180, 320, 450]),
  other('tax', ['Income tax', '所得税'], ['TAX', '税'], { amount: 200 }),
  airport(['South Airport', '南机场'], ['S', '南']),
  city(1, ['Hanoi', '河内'], ['HAN', '河内'], 100, [6, 30, 90, 270, 400, 550]), chance(),
  city(1, ['Bangkok', '曼谷'], ['BKK', '曼谷'], 100, [6, 30, 90, 270, 400, 550]),
  city(1, ['Mumbai', '孟买'], ['BOM', '孟买'], 120, [8, 40, 100, 300, 450, 600]),
  other('jail', ['Jail', '监狱'], ['JAIL', '监狱']),
  city(2, ['Lisbon', '里斯本'], ['LIS', '里斯'], 140, [10, 50, 150, 450, 625, 750]),
  util(['Power Company', '电力公司'], ['PWR', '电力'], 'power'),
  city(2, ['Athens', '雅典'], ['ATH', '雅典'], 140, [10, 50, 150, 450, 625, 750]),
  city(2, ['Istanbul', '伊斯坦布尔'], ['IST', '伊斯'], 160, [12, 60, 180, 500, 700, 900]),
  airport(['West Airport', '西机场'], ['W', '西']),
  city(3, ['Mexico City', '墨西哥城'], ['MEX', '墨城'], 180, [14, 70, 200, 550, 750, 950]), fate(),
  city(3, ['Rio', '里约'], ['RIO', '里约'], 180, [14, 70, 200, 550, 750, 950]),
  city(3, ['Buenos Aires', '布宜诺斯'], ['BUE', '布宜'], 200, [16, 80, 220, 600, 800, 1000]),
  other('park', ['Free Parking', '免费停车'], ['PARK', '停车']),
  city(4, ['Toronto', '多伦多'], ['YYZ', '多伦'], 220, [18, 90, 250, 700, 875, 1050]), chance(),
  city(4, ['Chicago', '芝加哥'], ['CHI', '芝城'], 220, [18, 90, 250, 700, 875, 1050]),
  city(4, ['San Francisco', '旧金山'], ['SFO', '旧金'], 240, [20, 100, 300, 750, 925, 1100]),
  airport(['North Airport', '北机场'], ['N', '北']),
  city(5, ['Seoul', '首尔'], ['SEL', '首尔'], 260, [22, 110, 330, 800, 975, 1150]),
  city(5, ['Osaka', '大阪'], ['OSA', '大阪'], 260, [22, 110, 330, 800, 975, 1150]),
  util(['Water Company', '自来水公司'], ['H2O', '水务'], 'water'),
  city(5, ['Singapore', '新加坡'], ['SIN', '新加'], 280, [24, 120, 360, 850, 1025, 1200]),
  other('gojail', ['Go to Jail', '入狱'], ['GO TO JAIL', '入狱']),
  city(6, ['Rome', '罗马'], ['ROM', '罗马'], 300, [26, 130, 390, 900, 1100, 1275]),
  city(6, ['Paris', '巴黎'], ['PAR', '巴黎'], 300, [26, 130, 390, 900, 1100, 1275]), fate(),
  city(6, ['London', '伦敦'], ['LON', '伦敦'], 320, [28, 150, 450, 1000, 1200, 1400]),
  airport(['East Airport', '东机场'], ['E', '东']), chance(),
  city(7, ['Shanghai', '上海'], ['SHA', '上海'], 350, [35, 175, 500, 1100, 1300, 1500]),
  other('tax', ['Luxury tax', '奢侈税'], ['TAX', '税'], { amount: 100 }),
  city(7, ['New York', '纽约'], ['NYC', '纽约'], 400, [50, 200, 600, 1400, 1700, 2000]),
];
const c = (en, zh, does) => ({ text: [en, zh], ...does });
const CARDS = {
  chance: [
    c('Fly home. Go to Start.', '搭机回家，前进到起点。', { go: 0 }),
    c('A film shoot needs you in San Francisco.', '旧金山有部电影等你去拍，前往旧金山。', { go: 24 }),
    c('Custard tarts are calling. Go to Lisbon.', '想吃蛋挞了，前往里斯本。', { go: 11 }),
    c('New Year on Times Square. Go to New York.', '去时代广场跨年，前往纽约。', { go: 39 }),
    c('Cheap ticket! Go to South Airport.', '抢到特价机票，前往南机场。', { go: 5 }),
    c('Missed your flight. Go to the next airport and pay double rent if it is owned.', '误机了，前往下一个机场；若有主人，付双倍租金。', { near: 'air' }),
    c('Gate change. Go to the next airport and pay double rent if it is owned.', '登机口变更，前往下一个机场；若有主人，付双倍租金。', { near: 'air' }),
    c('Phone at 1%. Go to the next utility and pay 40 times the dice if it is owned.', '手机只剩 1% 电量，前往下一个公用事业；若有主人，付骰子点数的 40 倍。', { near: 'util' }),
    c('Your travel video went viral. Collect $150.', '旅行视频爆红，收入 $150。', { cash: 150 }),
    c('Airline compensation. Collect $50.', '航班延误赔偿，收入 $50。', { cash: 50 }),
    c('Speeding fine. Pay $15.', '超速罚款，支付 $15。', { cash: -15 }),
    c('You left your passport behind. Go back 3 spaces.', '护照忘带了，后退 3 格。', { back: 3 }),
    c('Customs found your sausages. Go to jail.', '行李里的香肠被海关查到，进监狱。', { jail: 1 }),
    c('A good lawyer. Keep this card to leave jail for free.', '金牌律师：保留此卡，可免费出狱。', { free: 1 }),
    c('Renovation season. Pay $25 per house and $100 per hotel.', '装修旺季：每栋房子付 $25，每座酒店付 $100。', { repair: [25, 100] }),
    c('Dinner is on you. Pay every player $50.', '这顿你请客，付给每位玩家 $50。', { each: -50 }),
  ],
  fate: [
    c('Lucky wind. Go to Start.', '一路顺风，前进到起点。', { go: 0 }),
    c('The bank made a mistake in your favour. Collect $200.', '银行算错账，你多得 $200。', { cash: 200 }),
    c('Stomach ache abroad. Pay the doctor $50.', '水土不服，付医药费 $50。', { cash: -50 }),
    c('You sold your old camera. Collect $50.', '卖掉旧相机，收入 $50。', { cash: 50 }),
    c('A friend at the embassy. Keep this card to leave jail for free.', '大使馆有熟人：保留此卡，可免费出狱。', { free: 1 }),
    c('Wrong place, wrong time. Go to jail.', '运气太差，进监狱。', { jail: 1 }),
    c('Your holiday fund pays out. Collect $100.', '旅行基金到期，收入 $100。', { cash: 100 }),
    c('Tax refund. Collect $20.', '退税，收入 $20。', { cash: 20 }),
    c('It is your birthday! Collect $10 from every player.', '生日快乐！向每位玩家收 $10。', { each: 10 }),
    c('Travel insurance pays out. Collect $100.', '旅行保险理赔，收入 $100。', { cash: 100 }),
    c('Hospital bill. Pay $100.', '住院费，支付 $100。', { cash: -100 }),
    c('Language school. Pay $50.', '语言学校学费，支付 $50。', { cash: -50 }),
    c('You guided a tour. Collect $25.', '客串导游，收入 $25。', { cash: 25 }),
    c('Street repairs. Pay $40 per house and $115 per hotel.', '街道维修：每栋房子付 $40，每座酒店付 $115。', { repair: [40, 115] }),
    c('Second prize in a photo contest. Collect $10.', '摄影比赛二等奖，收入 $10。', { cash: 10 }),
    c('A distant aunt remembers you. Collect $100.', '远房姑妈留给你 $100。', { cash: 100 }),
  ],
};
const groupOf = (pos) => { // every space that belongs together with this one
  const s = SPACES[pos];
  return SPACES.flatMap((x, i) => (x.price && x.type === s.type && x.g === s.g ? [i] : []));
};
// Items: at most one is used per turn. `on` says what has to be picked: a number, a space or a player.
const ITEMS = {
  remote: { on: 'steps', name: ['Remote dice', '遥控骰子'], about: ['Choose how far to move, 1 to 6, instead of rolling.', '不掷骰子，自己选择前进 1 到 6 格。'] },
  block: { on: 'space', name: ['Roadblock', '路障'], about: ['Put it on any space. The next player to reach it by dice, you included, has to stop there.', '放在任意格子上，下一个掷骰经过的人（包括你）必须停在那里。'] },
  shield: { on: null, name: ['Free stay', '免租券'], about: ['The next rent you owe is free, however high.', '下一次需要付的租金全免，多贵都行。'] },
  wreck: { on: 'space', name: ['Wrecking ball', '拆迁锤'], about: ["Knock down one house in a rival's city.", '拆掉对手城市里的一栋房子。'] },
  slow: { on: 'player', name: ['Banana skin', '香蕉皮'], about: ['A rival rolls only one die on their next move.', '让一位对手下次移动时只能掷一颗骰子。'] },
  boost: { on: 'space', name: ['Festival', '城市庆典'], about: ['One of your properties charges double rent for 3 rounds.', '你的一处地产接下来 3 回合租金翻倍。'] },
};
const MAX_ITEMS = 4;
// World events: a new one every third round. `lasts` is in rounds; 0 happens at once.
const EVENTS = {
  boom: { lasts: 2, name: ['Tourist boom', '旅游热潮'], about: ['Rent is doubled in {set}.', '{set}租金翻倍。'] },
  strike: { lasts: 2, name: ['Airport strike', '机场罢工'], about: ['Airports charge no rent.', '机场不收租金。'] },
  sale: { lasts: 2, name: ['Building sale', '建材大减价'], about: ['Houses cost half price.', '建房费用减半。'] },
  cheap: { lasts: 2, name: ['Property fair', '房产博览会'], about: ['Unowned properties are 20% cheaper.', '无主地产八折出售。'] },
  bonus: { lasts: 0, name: ['World holiday', '全球假日'], about: ['Everyone receives $100.', '每人获得 $100。'] },
  gifts: { lasts: 0, name: ['Mystery parcels', '神秘包裹'], about: ['Everyone receives an item.', '每人获得一件道具。'] },
  wealth: { lasts: 0, name: ['Wealth tax', '富人税'], about: ['The player with the most cash pays 10% of it.', '现金最多的人缴纳其中的 10%。'] },
};
const START_PAY = 200, BAIL = 50, FLIGHT = 50;
const unmortgageCost = (pos) => Math.ceil(SPACES[pos].price * 0.55);
if (typeof module !== 'undefined') module.exports = { GROUPS, SPACES, CARDS, groupOf, ITEMS, MAX_ITEMS, EVENTS, START_PAY, BAIL, FLIGHT, unmortgageCost };
