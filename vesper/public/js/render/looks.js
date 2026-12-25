// 肤色、头发和衣服的搭配（线性颜色）
const lin = (h) => { const v = parseInt(h.slice(1), 16), f = (c) => ((c / 255) ** 2.2); return [f(v >> 16), f((v >> 8) & 255), f(v & 255)]; };
const SK = ['#f0c8a8', '#dba680', '#b97f58', '#8a5a3c', '#5f3d2a', '#e8b690'].map(lin), HR = ['#1a1412', '#2e1f18', '#5a3a22', '#8f6a3c', '#b8b2aa', '#7a2e1c', '#33475c'].map(lin), TP = ['#c94f3d', '#2f5d73', '#e6dfcf', '#d8a03a', '#4f6b4a', '#26282d', '#8f7bb0', '#5b8fa0', '#b86a7c', '#8a8d90', '#1f3b5a', '#ded6c4'].map(lin), PT = ['#22262e', '#34435c', '#5a4a3c', '#7d776a', '#1b1b1d', '#4b5a48', '#9a8a70'].map(lin), SH = ['#1a1a1a', '#e2ded6', '#5a3622', '#8f2f26'].map(lin);
export function makeLook(r, kind) {
  if (kind === 'cop') return { c: [r.pick(SK), r.pick(HR), lin('#1d3a44'), lin('#15202a'), lin('#111111')], hair: 2, extra: 2, male: r.chance(0.6) ? 1 : 0 }; if (kind === 'player') return { c: [lin('#d6a07a'), lin('#1b1614'), lin('#a8442f'), lin('#2a3444'), lin('#e6e0d4')], hair: 0, extra: 0, male: 1 }; if (kind === 'gang') return { c: [r.pick(SK), r.pick(HR), lin('#4a3a78'), lin('#17171b'), lin('#e2ded6')], hair: 3, extra: 0, male: 1 };
  const male = r.chance(0.5) ? 1 : 0; return { c: [r.pick(SK), r.pick(HR), r.pick(TP), r.pick(PT), r.pick(SH)], hair: male ? r.pick([0, 0, 0, 2, 3]) : r.pick([1, 1, 1, 0, 2]), extra: !male && r.chance(0.3) ? 1 : 0, male };
}
