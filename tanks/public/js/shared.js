// 电脑端和手机端共用：玩家配色、画风与模式清单
// 双数是暖色、单数是冷色：红蓝对抗时红队用暖色，蓝队用冷色
export const COLORS = ['#f2483b', '#3b82f6', '#fbbf24', '#22c55e', '#fb7a24', '#8b5cf6', '#f472b6', '#22c7d6'];
export const COLOR_NAMES = ['红', '蓝', '黄', '绿', '橙', '紫', '粉', '青'];
export const TEAMS = [{ name: '红队', hex: '#f2483b' }, { name: '蓝队', hex: '#3b82f6' }];
export const STYLES = [
  { id: 'retro', name: '复古像素', desc: '8 位机与显像管' },
  { id: 'modern', name: '现代写实', desc: '光影、硝烟与履带印' },
  { id: 'neon', name: '霓虹夜战', desc: '发光线条与电子乐' },
  { id: 'paper', name: '手绘草稿', desc: '蜡笔画在作业本上' },
];
export const MODES = [
  { id: 'coop', name: '守卫基地', desc: '一起守住基地，打完 6 关' },
  { id: 'ffa', name: '自由混战', desc: '各自为战，击毁最多者胜' },
  { id: 'team', name: '红蓝对抗', desc: '打掉对方的基地就赢' },
];
export const ITEM_ICON = { // 24×24
  star: '<path d="M12 2l3 7 7.5.6-5.7 4.9 1.8 7.3L12 17.8 5.4 21.8l1.8-7.3L1.5 9.6 9 9z"/>',
  armor: '<path d="M12 2l9 3v7c0 5-4 8.5-9 10-5-1.5-9-5-9-10V5z"/>',
  shield: '<path fill-rule="evenodd" d="M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zm0 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14z"/><circle cx="12" cy="12" r="3.5"/>',
  speed: '<path d="M3 4l9 8-9 8zM12 4l9 8-9 8z"/>',
  freeze: '<path d="M11 1h2v7l5-4 1.3 1.5L14.5 11H23v2h-8.5l4.8 5.5L18 20l-5-4v7h-2v-7l-5 4-1.3-1.5L9.5 13H1v-2h8.5L4.7 5.5 6 4l5 4z"/>',
  bomb: '<circle cx="10.5" cy="14.5" r="8"/><path d="M14 5l3-3 2 2 3-1-1 3 1.5 2-3 .5-3 2z"/>',
  shovel: '<path d="M4 22V11l8-7 8 7v11h-5v-7H9v7z"/>',
  life: '<path d="M12 21S2 14.5 2 8.2C2 4.5 4.8 3 7 3c2.5 0 4 1.5 5 3 1-1.5 2.5-3 5-3 2.2 0 5 1.5 5 5.2C22 14.5 12 21 12 21z"/>',
};
