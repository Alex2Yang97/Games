// 电脑端和手机端共用的配色与车型
export const COLORS = [
  { name: '赤焰', hex: '#e0231c', ink: '#fff' }, { name: '海蓝', hex: '#1f6bff', ink: '#fff' }, { name: '琥珀', hex: '#ffb000', ink: '#101216' }, { name: '酸绿', hex: '#4fd12b', ink: '#101216' },
  { name: '熔橙', hex: '#ff6a13', ink: '#101216' }, { name: '电紫', hex: '#8a3ffc', ink: '#fff' }, { name: '冰白', hex: '#e8edf2', ink: '#101216' }, { name: '品红', hex: '#ff2e88', ink: '#fff' },
];
// 顺序就是网络消息里的编号，只能往后加。bars：起步、极速、过弯、抗撞
export const CARS = [
  { id: 'balance', name: '均衡跑车', tip: '各项平均，最容易上手', bars: [3, 4, 4, 3] }, { id: 'speed', name: '极速跑车', tip: '尾速最高，弯里要小心', bars: [2, 5, 3, 3] }, { id: 'grip', name: '操控跑车', tip: '起步和过弯快，直道稍慢', bars: [4, 3, 5, 3] },
  { id: 'muscle', name: '肌肉车', tip: '起步猛、爱甩尾，漂移攒氮气更快', bars: [5, 4, 2, 4] }, { id: 'rally', name: '拉力车', tip: '雨天不打滑，漂移最好控制', bars: [4, 2, 4, 3] }, { id: 'offroad', name: '越野车', tip: '最重最耐撞，撞警车最狠，爆胎恢复快', bars: [3, 2, 2, 5] },
  { id: 'sport', name: '超级摩托', tip: '车身窄，能从车缝里钻；撞重了会摔车', bars: [5, 5, 3, 1], bike: true }, { id: 'cruiser', name: '巡航摩托', tip: '比超级摩托稳，不容易摔，尾速低一些', bars: [4, 3, 3, 2], bike: true },
];
