// 暮湾圈：岛上的人在手机上发帖，你干了什么，大家都看得见。
import { rng } from './rng.js';

export const FOLK = ['云塔楼上的猫', '盐港老陈', '月牙滩冲浪社', '夜班司机阿豪', '枫丘种花的', '旧城茶餐厅', '灯塔守望者', '不睡觉的小林', '码头长跑团', '修车的阿芳', '海边写生', '巡湾日报', '卖鱼丸的', '爱拍照的安安'];
export const POSTS = {
  idle: ['今天的云像刚揭锅的包子。', '谁家的狗又把我的早餐叼走了？', '枫丘的路又堵了，走海边吧。', '旧城那家面馆，汤头还是老味道。', '晚上看到海豚了！真的！', '有没有人一起去天文台看星星？', '台风季要到了，窗户都关好。', '摩天轮排队要四十分钟，值。', '今天的鸽子格外嚣张。', '听说沉船里还有东西没捞上来。'],
  boom: ['刚才那声巨响是什么？？玻璃都在抖。', '街口着火了，大家绕路！', '又炸了一辆。保险公司要哭了。'], wanted: ['警车排成一排往这边开，谁惹事了？', '直升机在我家楼顶上转，还让不让人睡觉。', '那个人一个人遛着半个警局跑。'], clear: ['居然让那个人跑了，服了。', '警察找了一圈，空着手回去的。'], robbed: ['便利店又被抢了，店员没事就好。', '刚买完烟出来，后脚店就被抢了。'], pane: ['有辆车直接开进了店里，我手里的咖啡都没洒。'],
  chute: ['有人从天上飘下来了！伞是橙色的！', '楼顶有人跳伞，帅。'], padhit: ['落地正中靶心，全场鼓掌。'], plane: ['一架水上飞机从桥底下钻过去了……', '那架黄飞机又来了，低得能看见铆钉。'], stunt: ['刚才那个漂移，我替他捏了把汗。', '那辆车擦着我过去的，镜子还在。'], thrown: ['摩托车倒了人飞了，拍拍土又骑走了。'], chest: ['有人从海里捞了一箱金币上来！'], caught: ['码头那人今天钓到的鱼比我儿子还大。'], relit: ['灯亮了！整条街都亮了！我妈哭了。', '好多年没看到这条街亮着了。'], lantern: ['有人又找回来一盏老灯笼。'], pet: ['今天有个陌生人蹲下来摸了我家狗五分钟，好人。'], vault: ['运钞车的门开了，满街都是钱，我没捡，真没捡。'], deed: ['街角那家店换老板了，听说是老岑家的。'], photo: ['这张拍得真好，哪儿拍的？'], swim: ['有人潜到沉船那儿去了，胆子真大。'], mug: ['旧城有人拿枪抢钱，晚上别走小路。'] };
const FAN = { boom: 6, wanted: 14, clear: 30, robbed: 8, pane: 12, chute: 14, padhit: 40, plane: 20, stunt: 10, thrown: 9, chest: 35, caught: 12, relit: 90, lantern: 25, pet: 15, vault: 30, deed: 25, photo: 45, swim: 20, mug: -5 }, STEPS = [[150, 300], [300, 800], [800, 2000], [2000, 5000], [5000, 12000]];
export class Social {
  constructor(G) { this.G = G; this.R = rng(77); this.feed = []; this.fans = 12; this.last = {}; this.paid = 0; this.idle = 5; this.fresh = 0; for (let i = 0; i < 3; i++) this.post('idle'); this.fresh = 0; }
  post(k, me) { const R = this.R, L = POSTS[k]; let i = Math.floor(R() * L.length); if (this.feed.some((f) => f.k === k && f.i === i)) i = (i + 1) % L.length; this.feed.unshift({ k, i, w: Math.floor(R() * FOLK.length), h: this.G.hour, likes: 3 + Math.floor(R() * R() * (30 + this.fans * 0.4)), me: !!me }); if (this.feed.length > 24) this.feed.pop(); this.fresh++; }
  on(t, o) { // 从游戏事件里挑出值得发帖的
    const G = this.G; let k = null; switch (t) { case 'boom': case 'robbed': case 'chest': case 'relit': case 'lantern': case 'pet': case 'chute': case 'padhit': case 'vault': case 'deed': case 'clear': case 'thrown': case 'mug': case 'photo': k = t; break; case 'stars': if (o.n >= 3) k = 'wanted'; break; case 'pane': if (o.car) k = 'pane'; break; case 'caught': if (o.best) k = 'caught'; break; case 'chain': if (o.pay > 60) k = 'stunt'; break; }
    if (k) this.hit(k);
  }
  hit(k) { const G = this.G; if (G.time - (this.last[k] ?? -99) < (k === 'boom' ? 40 : 14)) return; this.last[k] = G.time; this.gain(FAN[k] || 5); this.later = { k, t: 2 + this.R() * 3 }; if (k === 'photo') { this.post(k, true); this.later = null; } }
  gain(n) { this.fans = Math.max(0, Math.round(this.fans + n * (0.7 + this.R() * 0.6))); while (this.paid < STEPS.length && this.fans >= STEPS[this.paid][0]) { const [f, c] = STEPS[this.paid++]; this.G.earn(c); this.G.emit('fans', { n: f, pay: c }); } }
  update(dt) { const G = this.G, m = G.me; if (this.later && (this.later.t -= dt) < 0) { this.post(this.later.k, true); this.later = null; G.emit('post', this.feed[0]); } if ((this.idle -= dt) < 0) { this.idle = 60 + this.R() * 70; this.post('idle'); } if (m.car?.kind === 'plane' && m.car.speed > 30 && m.car.alt < 25 && m.car.alt > 3 && G.g.terrain(m.x, m.z) < 60 && G.g.terrain(m.x, m.z) > 2) this.hit('plane'); if (m.under && m.y < -12) this.hit('swim'); }
  dump() { return { fans: this.fans, paid: this.paid }; }
  load(d) { if (!d) return; this.fans = +d.fans || 12; this.paid = +d.paid || 0; }
}
