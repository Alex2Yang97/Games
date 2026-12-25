// 矿石表。r 半径，m 质量（越大拖得越慢），v 矿值，color 主色
export const ORES = {
  sand: { name: '萤砂', r: 1.0, m: 0.3, v: 1, color: '#d8ff7a' },
  prism: { name: '棱晶', r: 1.4, m: 1, v: 3, color: '#6fd3ff' },
  ember: { name: '火瓤石', r: 1.9, m: 2.4, v: 7, color: '#ff7a4a' },
  core: { name: '星核', r: 3.1, m: 9, v: 20, color: '#ffe08a' },
  bubble: { name: '浮泡石', r: 1.6, m: 0.05, v: 4, color: '#ffb3f0' }, // 会带着拖船跑得更快
  geode: { name: '盲盒岩', r: 1.7, m: 1.5, v: 0, color: '#b7a6c9' }, // 矿值 1–12，入坞才揭晓
  boom: { name: '雷果', r: 1.5, m: 0.8, v: 0, color: '#ff3b6b' }, // 钩住就点燃引信
  comet: { name: '彗星', r: 2.0, m: 1.6, v: 15, color: '#e9fbff' },
};
