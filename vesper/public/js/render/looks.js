// 肤色、头发和衣服的搭配（线性颜色）
const lin = (h) => { const v = parseInt(h.slice(1), 16), f = (c) => ((c / 255) ** 2.2); return [f(v >> 16), f((v >> 8) & 255), f(v & 255)]; };
const SK = ['#f0c8a8', '#dba680', '#b97f58', '#8a5a3c', '#5f3d2a', '#e8b690'].map(lin), HR = ['#1a1412', '#2e1f18', '#5a3a22', '#8f6a3c', '#b8b2aa', '#7a2e1c', '#33475c'].map(lin), TP = ['#c94f3d', '#2f5d73', '#e6dfcf', '#d8a03a', '#4f6b4a', '#26282d', '#8f7bb0', '#5b8fa0', '#b86a7c', '#8a8d90', '#1f3b5a', '#ded6c4'].map(lin), PT = ['#22262e', '#34435c', '#5a4a3c', '#7d776a', '#1b1b1d', '#4b5a48', '#9a8a70'].map(lin), SH = ['#1a1a1a', '#e2ded6', '#5a3622', '#8f2f26'].map(lin);
const AC = ['#e6dfcf', '#26282d', '#c94f3d', '#2f5d73', '#d8a03a', '#ded6c4'].map(lin), WH = lin('#dedad0');
// m 是造型文件名；颜色依次是皮肤、头发、上衣、裤子、鞋、配色（内搭、腰带、帽子）
const M = { m1: { stub: 0 }, m2: { stub: 1 }, m3: { stub: 0 }, m4: { stub: 1 }, f1: {}, f2: {}, f3: {}, f4: {} }, SUIT = ['#1f2632', '#2b2b2e', '#3c3a36', '#26313a'].map(lin), LE = ['#1a1a1a', '#3a2418', '#241812'].map(lin);
export function makeLook(r, kind) {
  if (kind === 'cop') return { m: 'cop', c: [r.pick(SK), r.pick(HR), lin('#1d3a44'), lin('#15202a'), lin('#111111'), WH], male: 1, stub: r.chance(0.5) ? 1 : 0 }; if (kind === 'player') return { m: 'player', c: [lin('#d6a07a'), lin('#1b1614'), lin('#7a5140'), lin('#46505e'), lin('#e6e0d4'), WH], male: 1, stub: 1 }; if (kind === 'gang') return { m: 'gang', c: [r.pick(SK), r.pick(HR), lin('#5b5178'), lin('#17171b'), lin('#e2ded6'), WH], male: 1, stub: 1 };
  const male = r.chance(0.5) ? 1 : 0, m = r.pick(male ? ['m1', 'm1', 'm2', 'm2', 'm3', 'm4'] : ['f1', 'f1', 'f2', 'f3', 'f4']), c = [r.pick(SK), r.pick(HR), r.pick(TP), r.pick(PT), r.pick(SH), r.pick(AC)]; if (m === 'm3') { c[2] = c[3] = r.pick(SUIT); c[4] = r.pick(LE); c[5] = WH; } else if (m === 'm2' || m === 'f4' || m === 'f3') c[4] = r.pick(LE);
  return { m, c, male, stub: male ? M[m].stub : 0 };
}
