// 长相和穿着：挑一个头、一身衣服，再决定要不要给布料和头发换色（线性颜色）。身上的皮肤会自动配成脸的肤色
import { HEADS } from './roster.js';
export const lin = (h) => { const v = parseInt(h.slice(1), 16), f = (c) => ((c / 255) ** 2.2); return [f(v >> 16), f((v >> 8) & 255), f(v & 255)]; };
const list = (s) => s.split(' '), TP = ['#a8463a', '#2f5d73', '#ddd6c6', '#c2913c', '#4f6b4a', '#2c2f36', '#7a6c94', '#5b8fa0', '#a8606f', '#7f8286', '#1f3b5a', '#cfc6b2', '#6a4a35', '#8fa58a'].map(lin), PT = ['#22262e', '#34435c', '#5a4a3c', '#7d776a', '#1b1b1d', '#4b5a48', '#8f8068'].map(lin), HR = ['#2e1f18', '#4a3020', '#6e5030', '#94928e', '#4e2516'].map(lin);
// 路人的头和衣服；重复的更常见
const H1 = list('bm1 bm2 bm2 bm3 bm4 bm5 bm5 bm6 bm7 deli doc ma01 ma02 ma03 ma04 ma04 ma05 ma06 ma07 ma07 ma08 ma09 ma09 ma10 ma10 ma11 ma12 ma12 ma13 ma14 ma16 ma17 ma20 pm6 pm7 run wood wood'), H0 = list('bf1 bf1 bf2 bf3 bf3 bf4 fa01 fa02 fa03 fa03 fa04 fa05 fa05 fa07 fa08 fa09 fa11 fa11 fa12 fa13 fa14 fa15 fa17 fp1 fp2 fp2 gym gym');
const B1 = list('bm1 bm2 bm3 bm4 bm5 bm6 bm7 deli deli wood wood gard ma01 ma01 ma02 ma02 ma03 ma04 ma05 ma06 ma06 ma07 ma07 ma08 ma08 ma09 ma09 ma10 ma11 ma11 ma12 ma13 ma14 ma14 ma16 ma16 ma17 ma20 ma20 run'), B0 = list('bf1 bf2 bf3 bf4 fa01 fa01 fa02 fa03 fa04 fa05 fa05 fa07 fa08 fa08 fa09 fa11 fa12 fa13 fa14 fa14 fa15 fa17 fa17 fp1 fp2 gym');
// 上衣是一整块布的才换色，西装、拼色和印花保持原样
const DYE = new Set(list('deli wood gard ma01 ma02 ma06 ma08 ma09 ma10 ma11 ma14 ma16 ma18 ma20 run fa01 fa03 fa08 fa14 fa15 fa17 fp1 gym')), JEAN = new Set(list('ma02 ma04 ma06 ma07 ma08 ma09 ma10 ma11 ma13 ma14 ma17 ma20 fa03 fa08 fa09 fa13 fa14 gym')), BALD = new Set(list('bm4 bm7 cf1 fa04 fa13 fp1 fa17 fa01 ma18 wood')), OWN = list('cm3 cm5 cf1 doc medic nurse'), SEX = Object.fromEntries(HEADS.map((h) => [h[0], h[2]]));
const make = (hd, m, o) => ({ hd, m, male: SEX[hd], tone: null, hair: null, top: null, pant: null, shoe: null, stub: 0, ...o });
export function makeLook(r, kind) {
  if (kind === 'player') return playerLook('ma04', 0, 1);
  const shade = (a, b) => { const v = a + r() * (b - a); return [v, v * (0.97 + r() * 0.05), v * (0.95 + r() * 0.09)]; };
  if (kind === 'cop') { const k = r(), m = k < 0.45 ? 'pm3' : k < 0.75 ? 'pm6' : 'pm7'; return make(m === 'pm3' ? 'pm3' : r.pick(['pm6', 'pm7', 'bm5', 'ma08', 'ma11', 'bm6', 'ma07', 'bm2']), m, { tone: shade(0.8, 1.02) }); }
  if (kind === 'gang') { const m = r.pick(list('ma04 ma12 ma17 ma18 ma20 ma20 ma09 ma10')), hd = m === 'ma18' ? m : r.pick(list('ma04 ma07 ma12 ma17 deli pm7 ma09 bm4 ma20 wood')); return make(hd, m, { tone: shade(0.85, 1), top: DYE.has(m) ? lin(r.pick(['#4b4268', '#2b2733', '#5b5178', '#1d1d22'])) : null, pant: JEAN.has(m) ? lin('#1b1b20') : null }); }
  if (r.chance(0.04)) { const m = r.pick(OWN); return make(m === 'nurse' || m === 'medic' ? r.pick(['fa11', 'bf4', 'fa07', 'gym']) : m, m, { tone: shade(0.9, 1.03) }); }
  const male = r.chance(0.5) ? 1 : 0, hd = r.pick(male ? H1 : H0), m = r.pick(male ? B1 : B0), o = { tone: shade(0.82, 1.05) };
  if (DYE.has(m) && r.chance(0.6)) o.top = r.pick(TP); if (JEAN.has(m) && r.chance(0.45)) o.pant = r.pick(PT); if (!BALD.has(hd) && r.chance(0.18)) o.hair = r.pick(HR); return make(hd, m, o);
}
// 主角：脸始终是同一张，只换衣服、头发颜色和胡茬
export const playerLook = (m, hair, stub, top, pant) => make('ma10', m, { cast: 1, tone: [0.92, 1, 1.3], hair: hair ? lin(hair) : null, top: top ? lin(top) : null, pant: pant ? lin(pant) : null, stub: stub ? 1 : 0 });
// 剧情人物有固定的长相：头、衣服、头发色、上衣色、裤子色
const C = { '莫姨': ['fa02', 'fa09', '#7d7872', '#4d7a78', '#3a3f48'], '阿柴': ['ma07', 'cm5', 0, '#c07a26'], '白鹭': ['bf4', 'bf4', '#8f8d8b'], '老鲸': ['bm7', 'bm7', 0, 0, '#8f8674'], '海叔': ['ma05', 'ma05', '#a8a39a'], '小满': ['gym', 'fa12', 0], '老街坊': ['ma14', 'ma13', '#8d8a84'], '苇伯': ['ma03', 'gard', 0], '林砚': ['fa05', 'fa05', 0], '阿飞': ['ma17', 'ma17', 0], '罗姐': ['fa11', 'fa07', 0], '阿禾': ['fa03', 'fa14', 0, '#b98a35'], '灰西装': ['bm3', 'bm3', 0], '收账人': ['ma12', 'ma12', 0] };
export const castLook = (n) => { const q = C[n], f = (h) => (h ? lin(h) : null); return q && make(q[0], q[1], { cast: 1, hair: f(q[2]), top: f(q[3]), pant: f(q[4]) }); };
