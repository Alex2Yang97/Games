// 电脑端和手机端共用：玩家配色、标志与模式清单
// 双数是暖色、单数是冷色：红蓝对抗时红队用暖色，蓝队用冷色
export const COLORS = ['#ff5d5d', '#4da3ff', '#ffc53d', '#3ddc97', '#ff8f3f', '#a98bff', '#ff8ac6', '#3fd8e8'];
export const COLOR_NAMES = ['红', '蓝', '黄', '绿', '橙', '紫', '粉', '青'];
export const TEAMS = [{ name: '红队', hex: '#ff5d5d' }, { name: '蓝队', hex: '#4da3ff' }];
export const MODES = [
  { id: 'ffa', name: '各拖各的', desc: '各有船坞，矿值最高者胜' },
  { id: 'team', name: '红蓝拔河', desc: '两队两座船坞，抢着往家拖' },
  { id: 'coop', name: '合力赶工', desc: '一起凑够定额，提防噬矿虫' },
];
