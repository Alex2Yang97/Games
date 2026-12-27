// 电脑端和手机端共用：玩家配色、队伍、模式、场地与按键位
export const COLORS = ['#ffd23f', '#3ddc97', '#ff8ac6', '#5cc8ff', '#ff8f3f', '#b79bff', '#f4f4ee', '#a7e34b'];
export const COLOR_NAMES = ['黄', '绿', '粉', '蓝', '橙', '紫', '白', '青柠'];
export const TEAMS = [{ name: '红队', hex: '#e5383b' }, { name: '蓝队', hex: '#2563eb' }];
export const MODES = [
  { id: 'team', name: '红蓝对抗', desc: '两队对踢，电脑守门，打平就踢金球' },
  { id: 'ffa', name: '各守一门', desc: '每人一座球门：进球加分，丢球扣分' },
  { id: 'cup', name: '并肩杯赛', desc: '所有人同队，连赢四场电脑球队夺冠' },
];
export const FIELDS = [{ id: 'grass', name: '公园草地' }, { id: 'rain', name: '雨夜球场' }, { id: 'roof', name: '城市天台' }, { id: 'sand', name: '海边沙滩' }];
// 并肩杯赛：n 个真人时两边各上几人、对手多强。真人越多，高手队友越少，反而越难赢，所以：三人以上每边再添两名电脑；人再多就让对手弱一点、少上几个；
// 每输一次，同一个对手再弱一档。人数不能随便减：四人时电脑踢两个前锋，比五人还难防
export function cupPlan(n, size, level, lost = 0) { const us = Math.max(size, n, n > 2 ? Math.min(8, n + 2) : 0); return { us, them: n >= 7 ? 5 : n === 6 ? 6 : us, level: Math.max(-1, level - 0.1 * Math.min(4, Math.max(0, n - 2)) - 0.3 * lost) }; }
export const SHOOT = 1, PASS = 2, SPRINT = 4;
