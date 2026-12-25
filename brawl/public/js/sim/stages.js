// 场地：主平台是实心的，其余是可以从下面跳上去、按下落穿的薄平台。y 向上为正，主平台顶面 y = 0
const base = (half, over) => ({ half, solid: { x0: -half, x1: half, y: 0, h: 3.2 }, blast: { x: half + 11.5, top: 15.5, bottom: -11 }, ...over });
export const STAGES = [
  base(13, { id: 'temple', name: '天空神殿', hint: '三块浮石，攻守均衡', soft: [{ x: -7, y: 3.3, w: 5.4 }, { x: 7, y: 3.3, w: 5.4 }, { x: 0, y: 6.5, w: 5.4 }] }),
  base(12, { id: 'forge', name: '熔岩锻炉', hint: '吊台会移动，注意脚下', soft: [{ x: 0, y: 3.4, w: 5.2, mx: 6.4, sp: 0.55 }, { x: -8, y: 5.4, w: 4, my: 1.7, sp: 0.8 }, { x: 8, y: 5.4, w: 4, my: -1.7, sp: 0.8 }] }),
  base(14, { id: 'neon', name: '霓虹天台', hint: '高低错落，适合远程', soft: [{ x: -9, y: 3, w: 6 }, { x: -2.2, y: 5.8, w: 4.6 }, { x: 6.5, y: 3.6, w: 7 }, { x: 10, y: 7, w: 4 }] }),
  base(13, { id: 'sakura', name: '樱花古寺', hint: '宽阔的屋檐，适合近战', soft: [{ x: 0, y: 3.5, w: 9 }, { x: -9.6, y: 5.6, w: 4 }, { x: 9.6, y: 5.6, w: 4 }] }),
];
