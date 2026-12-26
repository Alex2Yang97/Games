// 手机：暮湾圈、联系人、店铺、鱼获，还有拍照。
import { FOLK, POSTS } from '../sim/social.js';
import { TRADE, FISH } from '../sim/free.js';
import { area } from './map.js';
import { L } from './i18n.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 6) * 10).padStart(2, '0')}`, cash = (n) => '$' + Math.round(n).toLocaleString('en-US');
const APPS = [['feed', '暮湾圈', '#59c3b8', '◉'], ['call', '联系人', '#6fbf73', '☏'], ['shops', '置业', '#ffb648', '⌂'], ['fish', '鱼获', '#5aa9e6', '∝'], ['photo', '拍照', '#ff8a6a', '◎'], ['map', '地图', '#b59bff', '⌖']];
const PEOPLE = [['car', '阿柴', '送车过来', '$100'], ['soup', '莫姨', '送碗面来，回满体力', '$45'], ['cool', '白鹭', '找人压下通缉', '每颗星 $400'], ['cab', '夜班司机阿豪', '载你去地图上的目的地', '按路程收费']];
export class Phone {
  constructor(G) { this.G = G; this.app = null; this.say = ''; }
  html() {
    const G = this.G, a = this.app, F = G.free, top = `<header><b>${hhmm(G.hour)}</b><span>${cash(G.money)}</span></header>`, back = `<button class="back" data-app="">‹ ${L(APPS.find((q) => q[0] === a)?.[1] || '返回')}</button>`; let b = '';
    if (!a) b = `<div class="apps">${APPS.map(([k, n, c, i]) => `<button data-app="${k}"><i style="background:${c}">${i}</i>${L(n)}${k === 'feed' && G.social.fresh ? `<u>${Math.min(99, G.social.fresh)}</u>` : ''}</button>`).join('')}</div><p class="tip">${esc(L('按 P 或 Esc 收起手机'))}</p>`;
    else if (a === 'feed') { G.social.fresh = 0; b = `${back}<p class="fans">${esc(L('你的关注者 {n}', { n: G.social.fans.toLocaleString('en-US') }))}</p><ul class="feed">${G.social.feed.map((p) => `<li class="${p.me ? 'me' : ''}"><i style="background:hsl(${p.w * 47 % 360} 45% 52%)">${esc(L(FOLK[p.w]).slice(0, 1))}</i><div><b>${esc(L(FOLK[p.w]))}</b><small>${hhmm(p.h)}</small><p>${esc(L(POSTS[p.k][p.i]))}</p><small>♥ ${p.likes}</small></div></li>`).join('')}</ul>`; }
    else if (a === 'call') b = `${back}${this.say ? `<p class="say">${esc(L(this.say))}</p>` : ''}<ul>${PEOPLE.map(([k, n, d, c]) => `<li><div><b>${L(n)}</b><small>${esc(L(d))}</small></div><button data-ask="${k}">${/^\$/.test(c) ? c : L(c)}</button></li>`).join('')}</ul>`;
    else if (a === 'shops') { const own = F.props.filter((p) => F.own.has(p.id)), rest = F.props.filter((p) => !F.own.has(p.id)).sort((x, y) => x.price - y.price); b = `${back}<div class="till"><div><small>${L('待取的收入')}</small><b>${cash(Math.floor(F.bank))}</b><small>${esc(L('每天 ${n}', { n: F.income.toLocaleString('en-US') }))}</small></div><button data-draw="1" ${F.bank >= 1 ? '' : 'disabled'}>${L('取出')}</button></div><ul>${[...own, ...rest].map((p) => `<li><div><b>${L(TRADE[p.t])}</b><small>${esc(L(area(G, p.q.x, p.q.z, p.q.y)))}　${esc(p.pay ? L('每天 ${n}', { n: p.pay.toLocaleString('en-US') }) : L('可以休息和存档'))}</small></div><span><button class="pin" data-pin="${p.id}" aria-label="${L('在地图上标出')}">⌖</button>${F.own.has(p.id) ? `<em>${L('你的')}</em>` : `<button data-deed="${p.id}" ${G.money < p.price ? 'disabled' : ''}>${cash(p.price)}</button>`}</span></li>`).join('')}</ul>`; }
    else if (a === 'fish') b = `${back}<p class="fans">${esc(L('站在水边，面朝大海就能下竿'))}</p><ul>${FISH.filter((f) => f[5]).map((f) => `<li><div><b>${F.catch[f[0]] ? L(f[0]) : '？？？'}</b><small>${esc(L(f[1] >= 10 ? '深水' : f[6] ? '夜里才有' : f[1] >= 5 ? '近海' : '岸边'))}</small></div><em>${F.catch[f[0]] ? F.catch[f[0]] + ' kg' : ''}</em></li>`).join('')}</ul>`;
    return `<div class="handset">${top}<div class="scr">${b}</div></div>`;
  }
  click(D) { // 返回 'photo' / 'map' / 'close' 时由外面切换画面
    const G = this.G, F = G.free; if (D.app !== undefined) { if (D.app === 'photo' || D.app === 'map') return D.app; this.app = D.app || null; this.say = ''; } else if (D.ask) { const t = F.ask(D.ask); if (D.ask === 'cab' && t === '到了，慢走。') { G.emit('say', { lines: [['夜班司机阿豪', t]] }); return 'close'; } this.say = t; } else if (D.deed) F.buy(+D.deed); else if (D.draw) F.draw(); else if (D.pin) { const q = F.props.find((p) => p.id === +D.pin).q; G.waypoint = { x: q.x, z: q.z, y: q.y }; G.lineT = 0; return 'close'; } return null;
  }
}
export const FILTERS = [['原色', 'none'], ['胶片', 'sepia(.28) contrast(1.08) saturate(1.2)'], ['霓虹', 'saturate(1.55) contrast(1.1)'], ['冷调', 'hue-rotate(-14deg) saturate(.85) brightness(1.06)'], ['黑白', 'grayscale(1) contrast(1.18)']];
