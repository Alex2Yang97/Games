// 名牌摆放：默认在头顶；要是会盖住别的球员或别人的名牌，就挪到脚下或身侧。坐标都是屏幕像素，y 向下
const cross = (a, b) => Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2)) * Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));
// men：[{ x, top, foot, tag, human }]，x 是身体中线，top、foot 是头顶和脚底；tag 为真才有名牌。w、h 是名牌大小，spot 记着上次放哪儿
export function placeTags(men, w, h, spot, W = 1e9, H = 1e9) {
  const body = men.map((m) => m && { x: m.x, y: (m.top + m.foot) / 2, w: (m.foot - m.top) * 0.5, h: m.foot - m.top }), done = [];
  return men.map((m, i) => {
    if (!m?.tag) return null; const b = body[i], at = [[m.x, m.top - h * 0.75], [m.x, m.foot + h * 0.85], [m.x + b.w * 0.9 + w / 2, b.y], [m.x - b.w * 0.9 - w / 2, b.y]]; let best = 0, low = 1e9, box;
    at.forEach(([x, y], k) => { const q = { x, y, w, h }; let c = [0, 0.12, 0.2, 0.2][k] - (spot[i] === k ? 0.1 : 0); /* 差不多就别挪，免得来回跳 */ body.forEach((o, j) => { if (o) c += (cross(q, o) / (o.w * o.h)) * (j === i ? 3 : men[j].human ? 2 : 0.8); }); for (const o of done) c += (cross(q, o) / (w * h)) * 1.5; if (x < w / 2 || x > W - w / 2 || y < h / 2 || y > H - h / 2) c += 1; if (c < low) { low = c; best = k; box = q; } });
    spot[i] = best; done.push(box); return box;
  });
}
