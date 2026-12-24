const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('tycoon:' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('tycoon:' + k, JSON.stringify(v)); } catch {} },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, calm ? Math.min(ms, 300) : ms));
const usd = (n) => '$' + n.toLocaleString('en-US');
const COLORS = ['#c2410c', '#be185d', '#3f8f1f', '#1d5fb8', '#5b3a9e', '#7a4a21', '#a21caf', '#475569', '#0f7d8a', '#b38600']; // one per character
const col = (p) => COLORS[p.avatar % 10];
const face = (p) => `<span class="av" style="--c:${col(p)}">${avatar(p.avatar)}</span>`;
const place = (i) => tr(SPACES[i].name);
const tint = (i) => { const s = SPACES[i]; return s.type === 'city' ? GROUPS[s.g][1] : s.type === 'air' ? '#1c2340' : '#7b8296'; };
const pill = (i) => `<span class="pill" style="--g:${tint(i)}">${esc(place(i))}</span>`;
const priceNow = (i) => SPACES[i].price * (S.event?.k === 'cheap' ? 0.8 : 1), houseNow = (i) => GROUPS[SPACES[i].g][0] / (S.event?.k === 'sale' ? 2 : 1);
const list = (a) => a.join(lang === 'zh' ? '、' : ', ');
const eventAbout = (k, g) => tr(EVENTS[k].about).replace('{set}', () => list(SPACES.flatMap((s, i) => (s.type === 'city' && s.g === g ? [place(i)] : []))));
const X = '<svg viewBox="0 0 24 24" width="22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';

let S = null, me = null, code = null, es = null, heard = 0, lan = location.origin, busy = false;
const P = (id) => S.players.find((p) => p.id === id) || { name: '?', avatar: 0, cash: 0 };
const self = () => (me ? S?.players.find((p) => p.id === me.id) : null);
const isHost = () => !!self() && S.hostId === me.id;
const inGame = () => S?.phase === 'play' && self() && !self().out;
const ownsOf = (id) => Object.keys(S.props).map(Number).filter((i) => S.props[i].owner === id).sort((a, b) => a - b);
const setOwned = (i) => groupOf(i).every((k) => S.props[k]?.owner === S.props[i]?.owner);
const setBuilt = (i) => groupOf(i).some((k) => S.props[k]?.houses);

function toast(html) { const e = $('#toast'); e.innerHTML = html; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2600); }
async function send(type, data = {}) {
  if (busy) return null;
  busy = true;
  try {
    const r = await fetch('/api/act', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, t: code, id: me?.id, key: me?.key, step: S?.step, ...data }) });
    const j = await r.json();
    if (!r.ok) { toast(t(j.error, j.v)); return null; }
    return j;
  } catch { toast(t('e.net')); return null; } finally { busy = false; }
}

// ---- pictures ----
function scenery() { // a harbour town that grew from every city on the board
  const block = (x, w, h, a, b) => `<path d="M${x} 300v-${h}h${w}v${h}z" fill="${a}"/><path d="M${x + w * 0.62} 300v-${h}h${w * 0.38}v${h}z" fill="${b}"/>${Array.from({ length: Math.floor(h / 24) }, (_, k) => `<path d="M${x + w * 0.14} ${312 - h + k * 24}h${w * 0.14}v9h-${w * 0.14}zM${x + w * 0.38} ${312 - h + k * 24}h${w * 0.14}v9h-${w * 0.14}z" fill="#fff3c4"/>`).join('')}`;
  const cloud = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 30a16 16 0 0 1 8-30 24 24 0 0 1 44-4 19 19 0 0 1 30 14 11 11 0 0 1-2 20z" fill="#fff"/>`;
  return `<svg viewBox="0 0 600 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="sk" x2="0" y2="1"><stop stop-color="#5fc0ec"/><stop offset="1" stop-color="#d6f3fb"/></linearGradient><linearGradient id="se" x2="0" y2="1"><stop stop-color="#2f8fd0"/><stop offset="1" stop-color="#1a5fa6"/></linearGradient></defs>
  <path d="M0 0h600v400H0z" fill="url(#sk)"/><circle cx="470" cy="110" r="44" fill="#fff0a8"/>${cloud(50, 90, 1)}${cloud(330, 60, 0.7)}${cloud(500, 170, 0.8)}
  <path d="M0 300 80 214l60 52 70-88 96 122z" fill="#9ad0dc"/><path d="M330 300l110-104 70 60 40-32 50 46v30z" fill="#9ad0dc"/>
  <path d="M30 300l62-74 62 74z" fill="#eec067"/><path d="M92 226l62 74h-44z" fill="#cf9740"/>
  ${block(168, 42, 92, '#e98a5b', '#c96a3d')}${block(214, 36, 140, '#f3d9a4', '#d6b574')}
  <path d="M262 300h70v-16h-70zM268 284v-24h58v24zM274 260v-20h46v20zM280 240v-18h34v18z" fill="#f6efe0"/><path d="M252 286q45-4 45-16 0 12 45 16zM258 262q39-3 39-16 0 13 39 16zM264 242q33-3 33-16 0 13 33 16zM272 224q25-3 25-30 0 27 25 30z" fill="#d13a2c"/>
  ${block(352, 34, 172, '#6f93c4', '#4f72a5')}${block(390, 44, 116, '#f2b8a0', '#d28f74')}
  <path d="M464 300q14-52 17-134h6q3 82 17 134h-11q-9-24-18 0z" fill="#8a5a44"/><path d="M470 254h28v6h-28zM476 212h16v5h-16z" fill="#6f4433"/>
  ${block(520, 50, 84, '#8fc7a4', '#6aa783')}
  <path d="M0 298h600v102H0z" fill="url(#se)"/><path d="M60 330h60M180 360h80M330 326h50M430 366h90M520 334h44M20 380h50" stroke="#8ccbf0" stroke-width="4" stroke-linecap="round"/>
  <path d="M286 338h84l-14 20h-58z" fill="#d92d25"/><path d="M324 334v-50q32 18 34 50zM318 334v-40q-20 14-24 40z" fill="#fffdf5"/>
  <g transform="translate(120 74) rotate(-8)"><path d="M0 12q50-14 96-4l16-18h10l-6 26q-60 16-112 6-10-4-4-10z" fill="#fffdf5"/><path d="M44 14l26 26h12L70 10z" fill="#d92d25"/><path d="M14 8h60" stroke="#5a7fa5" stroke-width="3" stroke-dasharray="4 5"/></g></svg>`;
}
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (n) => `<svg viewBox="0 0 60 60" role="img" aria-label="${n}"><rect x="2" y="5" width="56" height="54" rx="13" fill="#b9b3a0"/><rect x="2" y="2" width="56" height="53" rx="13" fill="#fffdf5"/>${PIPS[n].map((k) => `<circle cx="${15 + (k % 3) * 15}" cy="${14 + Math.floor(k / 3) * 14.5}" r="${n === 1 ? 7 : 5}" fill="${n === 1 || n === 4 ? '#d92d25' : '#1c2340'}"/>`).join('')}</svg>`;
const fillIcon = (d, c = 'currentColor') => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${c}" d="${d}"/></svg>`;
const PIC = {
  air: fillIcon('M21 15.500v-2l-7.500-5V3.500a1.500 1.500 0 0 0-3 0v5L3 13.500v2l7.500-2.300v4.800L8.500 19.500V21l3.500-1 3.500 1v-1.500l-2-1.500v-4.800z', '#1c2340'), power: fillIcon('M13.500 1 4 14h6.500L9 23l10-13.500h-6.500z', '#e0a100'), water: fillIcon('M12 2c4 5.500 7 8.700 7 12.500a7 7 0 0 1-14 0C5 10.700 8 7.500 12 2z', '#2b7fc7'),
  chance: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.500 8a4.500 4.500 0 1 1 6.500 4c-1.500.8-2 1.500-2 3" fill="none" stroke="#e0342c" stroke-width="3.600" stroke-linecap="round"/><circle cx="12" cy="20" r="2.200" fill="#e0342c"/></svg>`,
  fate: fillIcon('M12 1.500l3 6.800 7.400.7-5.600 4.900 1.700 7.300L12 17.300l-6.500 3.900 1.700-7.300L1.600 9l7.400-.7z', '#2b7fc7'), tax: fillIcon('M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2zM8 7v2h8V7zm0 5v2h8v-2z', '#5a5f78'),
  start: fillIcon('M2 12 11 3v5.500h11v7H11V21z', '#d92d25'), jail: fillIcon('M3 3h18v18H3zM6 6v12h2V6zm5 0v12h2V6zm5 0v12h2V6z', '#1c2340'), park: fillIcon('M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm4 4v12h3v-4h2a4 4 0 0 0 0-8zm3 2.700h2a1.300 1.300 0 0 1 0 2.600h-2z', '#2a7d55'), gojail: fillIcon('M12 2a6 6 0 0 1 6 6h2v3H4V8h2a6 6 0 0 1 6-6zM6 12h12v2a6 6 0 0 1-12 0zM3 23q1-5 5-5h8q4 0 5 5z', '#2b4fc7'),
};
const ITEM_PIC = {
  remote: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="8" width="14" height="14" rx="3.500" fill="#e0342c"/><path d="M12 8h.500a3.500 3.500 0 0 1 3.500 3.500v7a3.500 3.500 0 0 1-3.500 3.500H12z" fill="#b3231d"/><g fill="#fff"><circle cx="6" cy="12" r="1.500"/><circle cx="9" cy="15" r="1.500"/><circle cx="12" cy="18" r="1.500"/></g><path d="M17 7a4 4 0 0 1 0 0M15 5a6 6 0 0 1 4 4M16 1.500a9 9 0 0 1 6.500 6.500" fill="none" stroke="#1c2340" stroke-width="2" stroke-linecap="round"/></svg>',
  block: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12v9M19 12v9" stroke="#5a5f78" stroke-width="2.500"/><rect x="1" y="6" width="22" height="9" rx="2" fill="#fff"/><path d="M4 6h5l-4 9H1V13zM13 6h5l-4 9H9zM22 6h1v5l-2 4h-3z" fill="#e0342c"/><rect x="1" y="6" width="22" height="9" rx="2" fill="none" stroke="#1c2340" stroke-width="1.400"/><circle cx="5" cy="4" r="2" fill="#ffc928"/><circle cx="19" cy="4" r="2" fill="#ffc928"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h20v4a2 2 0 0 0 0 4v4H2v-4a2 2 0 0 0 0-4z" fill="#2a9d55"/><path d="M15 6h7v4a2 2 0 0 0 0 4v4h-7z" fill="#1d7a43"/><path d="M15 7v10" stroke="#fff" stroke-dasharray="1.500 1.500"/><path d="M5 12l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/></svg>',
  wreck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 22V3l14-1" fill="none" stroke="#f08a24" stroke-width="3" stroke-linejoin="round"/><path d="M16 2v8" stroke="#1c2340" stroke-width="1.600"/><circle cx="16" cy="15" r="6" fill="#3d4663"/><path d="M16 9a6 6 0 0 1 0 12z" fill="#262d47"/></svg>',
  slow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4q1 9-9 13 1 3 4 2 5-2 6-6 2 6 8 7 2-1 1-3-7-3-8-13z" fill="#ffd43b"/><path d="M12 4q1 9 1 9 2 6 8 7 2-1 1-3-7-3-8-13z" fill="#e6b100"/><path d="M11 2h3v3h-3z" fill="#6b4226"/></svg>',
  boost: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l2.800 7.200L22 11l-7.200 2.800L12 21l-2.800-7.200L2 11l7.200-2.800z" fill="#ffb400" stroke="#b35c00" stroke-width="1"/><circle cx="20" cy="4" r="2" fill="#e0342c"/><circle cx="4" cy="19" r="2" fill="#2b7fc7"/><circle cx="20" cy="20" r="1.600" fill="#2a9d55"/></svg>',
};
const picOf = (s) => (s.type === 'util' ? PIC[s.icon] : PIC[s.type] || '');

// ---- start screen ----
const FACES = ['狐狸', '熊猫', '青蛙', '鲨鱼', '猫', '熊', '兔子', '机器人', '外星人', '老虎'];
let mode = 'create', myFace = Math.floor(Math.random() * 10);
const langBtn = () => `<button type="button" class="btn lang" data-lang>${lang === 'zh' ? 'English' : '中文'}</button>`;
function screen(name) { for (const k of ['home', 'lobby', 'game']) $('#' + k).hidden = k !== name; }
function home() {
  screen('home');
  const join = mode === 'join', last = store.get('last'), keep = $('#f-name')?.value ?? store.get('name') ?? '';
  $('#home').innerHTML = `<div id="poster">${scenery()}${langBtn()}<h1>${t('title')}</h1><p>${t('tagline')}</p></div>
  <form>${last && store.get('seat:' + last) ? `<button type="button" class="btn wide" data-resume style="margin-bottom:14px">${t('resume', { code: last })}</button>` : ''}<div class="seg"><button type="button" data-mode="create" aria-pressed="${!join}">${t('create')}</button><button type="button" data-mode="join" aria-pressed="${join}">${t('join')}</button></div>
  ${join ? `<label>${t('code')}<input id="f-code" class="code" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(code || '')}" required></label><div id="known"></div>` : ''}
  <label>${t('name')}<input id="f-name" maxlength="14" autocomplete="off" value="${esc(keep)}" required></label>
  <label id="facelabel">${t('face')}</label><div class="cast" role="group" aria-labelledby="facelabel">${CAST.map((a, i) => `<button type="button" data-face="${i}" aria-label="${lang === 'zh' ? FACES[i] : a.n}" aria-pressed="${i === myFace}">${avatar(i)}</button>`).join('')}</div>
  <button class="btn go wide">${t(join ? 'doJoin' : 'doCreate')}</button>
  ${join ? `<button type="button" class="btn wide" data-watch style="margin-top:10px">${t('watch')}</button><p class="quiet">${t('watchHint')}</p>` : ''}</form>`;
  if (join) lookup();
}
function lookup() { // let someone with a new phone take their own seat back
  const c = $('#f-code')?.value.trim().toUpperCase();
  if (!c || c.length !== 4) return;
  const peek = new EventSource(`/api/stream?t=${encodeURIComponent(c)}`);
  peek.onerror = () => { peek.close(); toast(t('e.nogame')); };
  peek.onmessage = (e) => {
    peek.close();
    const s = JSON.parse(e.data), free = s.players.filter((p) => !p.bot && !s.online.includes(p.id));
    if ($('#known')) $('#known').innerHTML = free.length ? `<p class="quiet">${t('returning')}</p><div class="row">${free.map((p) => `<button type="button" class="btn row" data-claim="${esc(p.id)}">${face(p)}${esc(p.name)}</button>`).join('')}</div>` : '';
  };
}
function sit(r) { if (!r) return; code = r.code; me = { id: r.id, key: r.key }; store.set('seat:' + code, me); Sound.play('chips'); enter(); }
$('#home').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mode) { mode = b.dataset.mode; home(); }
  if ('resume' in b.dataset) { code = store.get('last'); me = store.get('seat:' + code); return enter(); }
  if (b.dataset.face) { myFace = +b.dataset.face; $$('[data-face]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }
  const c = $('#f-code')?.value.trim().toUpperCase();
  if (b.dataset.claim) sit(await send('claim', { t: c, pid: b.dataset.claim }));
  if ('watch' in b.dataset) { if (c.length !== 4) return toast(t('needCode')); code = c; me = null; enter(); }
});
$('#home').addEventListener('input', (e) => { if (e.target.id === 'f-code' && e.target.value.length === 4) lookup(); });
$('#home').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#f-name').value.trim();
  store.set('name', name);
  sit(await send(mode, { t: $('#f-code')?.value.trim().toUpperCase(), name, avatar: myFace }));
});

// ---- connection ----
let picking = null; // { item, list } while choosing a space for an item
let queue = [], playingBack = false, seen = 0;
function enter() {
  picking = null;
  if (me) store.set('last', code);
  history.replaceState(null, '', '?t=' + code);
  S = null; queue = []; seen = 0; heard = Date.now();
  connect();
}
function connect() {
  es?.close();
  es = new EventSource(`/api/stream?${new URLSearchParams({ t: code, ...(me || {}) })}`);
  const mineEs = es;
  const alive = () => { heard = Date.now(); $('#offline').hidden = true; };
  es.addEventListener('beat', alive);
  es.onmessage = (e) => { if (es !== mineEs) return; alive(); const s = JSON.parse(e.data); s.got = performance.now(); queue.push(s); playback(); };
  es.onerror = async () => { // a closed stream means the server refused: the room is gone
    if (es !== mineEs || es.readyState !== EventSource.CLOSED) { $('#offline').textContent = t('reconnect'); $('#offline').hidden = false; return; }
    if (!S) { toast(t('e.nogame')); store.set('last', null); quit(); } else setTimeout(() => es === mineEs && connect(), 2000);
  };
}
function quit() { es?.close(); es = null; S = null; code = null; me = null; queue = []; $('#sheet').close(); $('#offline').hidden = true; history.replaceState(null, '', location.pathname); mode = 'create'; home(); }
setInterval(() => { if (es && Date.now() - heard > 25000) { heard = Date.now(); connect(); } }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && es && Date.now() - heard > 12000) connect(); });

// Each update carries the finished position plus the events that led there. Play those, then show it.
async function playback() {
  if (playingBack) return;
  playingBack = true;
  try {
    while (queue.length) {
      const next = queue.shift(), first = !S || S.code !== next.code, fresh = first ? [] : next.log.filter((e) => e.n > seen);
      if (!first && next.phase === 'play' && S.phase === 'play') {
        $('#tray').inert = fresh.some((e) => e.k === 'move' || e.k === 'roll');
        const old = Object.fromEntries(S.players.map((p) => [p.id, p.cash]));
        for (const e of fresh) if (code) await show(e, next, queue.length > 4 || document.hidden);
        if (!code) return;
        changes = Object.fromEntries(next.players.map((p) => [p.id, p.cash - (old[p.id] ?? p.cash)]));
      } else changes = {};
      seen = next.log.at(-1)?.n ?? 0;
      const was = S?.phase; S = next;
      if (S.phase === 'over' && me) store.set('last', null);
      if (self() === undefined && me) { me = null; if (S.phase === 'lobby') { quit(); return; } }
      if (was !== 'play' && S.phase === 'play') { spots = {}; $('#sheet').close(); }
      render();
      if (was === 'play' && S.phase === 'over') { Sound.play(S.winner === me?.id ? 'win' : 'lose'); openSheet('results'); }
      $('#tray').inert = false;
    }
  } finally { playingBack = false; }
}
let spots = {}, changes = {}, headline = '';
const say = (e) => { // one line of the running log, already escaped
  const who = (id) => (S.players.find((p) => p.id === id) || { name: '?' }).name;
  return t('l.' + e.k, { p: e.p && who(e.p), q: e.q && who(e.q), a: e.a, b: e.b, amt: e.amt !== undefined && usd(e.amt), pos: e.pos !== undefined && place(e.pos), card: e.k === 'card' && tr(CARDS[e.deck][e.i].text), say: e.k === 'say' && tr(TEXT['s' + e.i]),
    item: e.item && tr(ITEMS[e.item].name), on: e.k === 'use' ? (e.q ? ' → ' + who(e.q) : e.pos !== undefined ? ' → ' + place(e.pos) : '') : '', event: e.e && tr(EVENTS[e.e].name), about: e.e && eventAbout(e.e, e.g) });
};
const SOUNDS = { buy: 'chips', sold: 'chips', rent: 'chip', tax: 'chip', paid: 'chip', gave: 'chip', bail: 'chip', pass: 'chips', got: 'chips', jackpot: 'cascade', jail: 'lose', freed: 'win', usecard: 'card', house: 'check', hotel: 'win', sell: 'undo', mort: 'undo', bust: 'lose', bid: 'chip', trade: 'chips', offer: 'pop', owe: 'nudge', say: 'pop', item: 'card', use: 'card', shielded: 'win', blocked: 'fold', flight: 'fold', event: 'turn', ended: 'cascade' };
const dice = (e) => die(e.a) + (e.b ? die(e.b) : '');
function popCard(colour, title, text, ms) {
  const el = $('#card'); el.style.setProperty('--k', colour);
  el.innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`;
  el.hidden = true; void el.offsetWidth; el.hidden = false; clearTimeout(show.t); show.t = setTimeout(() => { el.hidden = true; }, ms);
}
async function show(e, next, hurry) {
  if (e.k === 'say') { toast(say(e)); Sound.play('pop'); return; }
  if (!['bid', 'offer', 'withdraw', 'move'].includes(e.k)) { headline = say(e); news(); }
  if (e.k === 'turn') { $$('.tok').forEach((x) => x.classList.toggle('up', x.dataset.p === e.p)); if (e.p === me?.id) Sound.play('turn'); return; }
  if (e.k === 'offer' ? e.q === me?.id : true) Sound.play(SOUNDS[e.k]);
  if (hurry) { if (e.k === 'move') spots[e.p] = e.pos; if (e.k === 'jail') spots[e.p] = 10; if (e.k === 'roll' || e.k === 'slowroll') $('#dice').innerHTML = dice(e); return; }
  if (e.k === 'roll' || e.k === 'slowroll') {
    $('#card').hidden = true; $('#dice').classList.add('rolling');
    for (let i = 0; i < 7; i++) { const any = () => 1 + Math.floor(Math.random() * 6); $('#dice').innerHTML = dice({ a: any(), b: e.b && any() }); if (i % 2) Sound.play('check'); await sleep(80); }
    $('#dice').classList.remove('rolling'); $('#dice').innerHTML = dice(e);
    await sleep(350);
  } else if (e.k === 'move') {
    const d = Math.sign(e.steps), n = Math.abs(e.steps), fast = n > 12;
    for (let i = 1; i <= n; i++) { spots[e.p] = (e.from + d * i + 40) % 40; tokens(next); if (!fast || i % 3 === 0) Sound.play('chip'); await sleep(fast ? 60 : 165); }
    $('#card').hidden = true; headline = say(e); news(); await sleep(200);
  } else if (e.k === 'jail') { spots[e.p] = 10; tokens(next); await sleep(500); }
  else if (e.k === 'card') {
    popCard(e.deck === 'chance' ? '#e0342c' : '#2b7fc7', tr(SPACES[e.deck === 'chance' ? 7 : 2].name), tr(CARDS[e.deck][e.i].text), 4200); Sound.play('card');
    await sleep(1900);
  } else if (e.k === 'event') { popCard('#2a9d55', tr(EVENTS[e.e].name), eventAbout(e.e, e.g), 5000); await sleep(2500); }
}

// ---- board ----
const edge = (i) => (i % 10 === 0 ? 'corner' : 'bltr'[Math.floor(i / 10)]);
const rowCol = (i) => (i <= 10 ? [11, 11 - i] : i <= 20 ? [21 - i, 1] : i <= 30 ? [1, i - 19] : [i - 29, 11]);
const mid = (n) => (n === 1 ? 0.75 : n === 11 ? 11.25 : n) / 12 * 100; // centre of a row or column, in %
let boardLang = '';
function drawBoard() {
  if (boardLang === lang) return;
  boardLang = lang;
  $('#scene').innerHTML ||= worldMap();
  $('#cells').innerHTML = SPACES.map((s, i) => {
    const [r, c] = rowCol(i);
    const name = s.type === 'city' || s.type === 'air' || i % 10 === 0 ? `<span class="abbr">${esc(tr(s.abbr))}</span>` : '';
    return `<button class="cell ${edge(i)} is-${s.type}" data-pos="${i}" style="grid-area:${r}/${c};--g:${s.type === 'city' ? tint(i) : '#fff'}" aria-label="${esc(place(i))}">${s.type === 'city' ? '<span class="band"></span>' : ''}${s.type === 'city' ? landmark(i) : picOf(s)}${name}<span class="full">${esc(place(i))}</span>${s.price ? `<span class="pr">${usd(s.price)}</span>` : ''}<span class="own"></span><span class="fx"></span></button>`;
  }).join('');
}
function board() {
  drawBoard();
  $$('.cell').forEach((el, i) => {
    const o = S.props[i];
    el.classList.toggle('owned', !!o); el.classList.toggle('mort', !!o?.mort);
    el.classList.toggle('hit', S.auction ? S.auction.pos === i : S.stage === 'buy' && P(S.turn).pos === i);
    el.classList.toggle('can', !!picking?.list.includes(i)); el.classList.toggle('cannot', !!picking && !picking.list.includes(i));
    el.style.setProperty('--o', o ? col(P(o.owner)) : 'transparent');
    $('.fx', el).innerHTML = (S.blocks.includes(i) ? ITEM_PIC.block : '') + (S.boosts[i] >= S.round ? ITEM_PIC.boost : '');
    const b = $('.band', el);
    if (b) b.innerHTML = o?.houses === 5 ? '<i class="hs ho"></i>' : '<i class="hs"></i>'.repeat(o?.houses || 0);
  });
  const spot = P(S.turn).pos;
  $('#pins').innerHTML = mapPins((i) => ({ owner: S.props[i] && col(P(S.props[i].owner)), houses: S.props[i]?.houses, here: (S.auction?.pos ?? spot) === i }), tint);
  if (S.dice) $('#dice').innerHTML = dice({ a: S.dice[0], b: S.dice[1] }); else $('#dice').innerHTML = die(6) + die(6);
  for (const p of S.players) spots[p.id] = p.pos;
  tokens(S);
}
function tokens(s) {
  const box = $('#tokens'), live = s.players.filter((p) => !p.out);
  $$('.tok', box).forEach((x) => { if (!live.some((p) => p.id === x.dataset.p)) x.remove(); });
  for (const p of live) {
    let el = $$('.tok', box).find((x) => x.dataset.p === p.id);
    if (!el) { el = document.createElement('div'); el.className = 'tok'; el.dataset.p = p.id; el.style.setProperty('--c', col(p)); el.innerHTML = avatar(p.avatar); box.append(el); }
    const at = spots[p.id] ?? p.pos, here = live.filter((q) => (spots[q.id] ?? q.pos) === at), k = here.indexOf(p), n = here.length;
    const [r, c] = rowCol(at), a = (k / n) * 2 * Math.PI, d = n > 1 ? 2.1 : 0;
    el.style.left = mid(c) + Math.cos(a) * d + '%'; el.style.top = mid(r) + Math.sin(a) * d + '%';
    el.classList.toggle('up', p.id === s.turn);
  }
}
function news() { const pot = S.settings.jackpot && S.pot ? `<small>${t('potIs', { amt: usd(S.pot) })}</small>` : ''; $('#news').innerHTML = (headline || t('tapBoard')) + pot; }

// ---- people and actions ----
function people() {
  const up = S.auction ? null : S.debts[0]?.from ?? S.turn;
  $('#people').innerHTML = S.players.map((p) => {
    const d = changes[p.id], note = p.out ? t('broke') : p.auto ? t('autopilot') : !p.bot && !S.online.includes(p.id) ? t('offline') : p.jail ? place(10) : p.slow ? t('slowOn') : p.shield ? t('shieldOn') : '';
    return `<button class="pc ${p.id === up && S.phase === 'play' ? 'up' : ''} ${p.out ? 'out' : ''}" data-player="${esc(p.id)}">${face(p)}<span><b>${esc(p.name)}${p.id === me?.id ? ` (${t('you')})` : ''}</b><i>${usd(p.cash)}</i>${note ? `<small>${note}</small>` : ''}</span>${d ? `<em class="${d < 0 ? 'minus' : ''}">${d > 0 ? '+' : '−'}${usd(Math.abs(d))}</em>` : ''}</button>`;
  }).join('');
  changes = {};
  const ev = S.event, left = ev && ev.until - S.round;
  $('#event').hidden = !ev;
  if (ev) $('#event').innerHTML = `<b>${esc(tr(EVENTS[ev.k].name))}</b><span>${esc(eventAbout(ev.k, ev.g))}</span><small>${left > 0 ? t('roundsLeft', { n: left }) : t('lastRound')}</small>`;
  const upEl = $('#people .up'), box = $('#people');
  if (upEl) box.scrollLeft = upEl.offsetLeft - box.offsetLeft - 60;
}
const btn = (act, label, cls = '', off = false, hint = '') => `<button class="btn ${cls}" data-act="${act}" ${off ? 'disabled' : ''}>${label}${hint ? `<small>${t(hint)}</small>` : ''}</button>`;
function goods(x) {
  return [x.cash ? `<span class="pill plain">${usd(x.cash)}</span>` : '', ...x.props.map(pill), x.cards ? `<span class="pill plain">${t('jailCards', { n: x.cards })}</span>` : ''].join('') || t('nothing');
}
const offerHtml = (o) => {
  const mine = o.from === me.id;
  return `<div class="offer"><strong>${mine ? t('offerTo', { p: P(o.to).name }) : t('offerFrom', { p: P(o.from).name })}</strong><div class="swap"><div><b>${t('youGive')}</b>${goods(mine ? o.give : o.get)}</div><div><b>${t('youGet')}</b>${goods(mine ? o.get : o.give)}</div></div>
  <div class="acts">${mine ? btn('no:' + o.id, t('withdraw')) : btn('yes:' + o.id, t('accept'), 'go', !!S.auction, 'h.accept') + btn('no:' + o.id, t('refuse'), '', false, 'h.refuse')}</div></div>`;
};
function tray() {
  const p = self(), a = S.auction, d = S.debts[0], up = P(S.turn), note = (k, v) => `<p class="quiet">${t(k, v)}</p>`;
  if (picking && (S.turn !== p?.id || !p.items.includes(picking.item))) picking = null;
  const fly = p && S.turn === p.id && S.canFly ? btn('fly', t('flyTo', { amt: usd(FLIGHT) }), '', p.cash < FLIGHT, 'h.fly') : '';
  const tools = `<div class="acts three">${btn('assets', t('assets'), '', false, 'h.assets')}${btn('trade', t('trade'), '', false, 'h.trade')}${S.settings.items && p ? btn('items', t('itemsN', { n: p.items.length }), '', false, 'h.items') : ''}</div>`;
  let h = '';
  if (S.phase === 'over') h = `<h2>${t('over', { p: P(S.winner).name })}</h2><div class="acts">${btn('results', t('results'))}${isHost() ? btn('again', t('again2'), 'go') : ''}${btn('exit', t('home'))}</div>`;
  else if (picking) h = `<h2>${t('pickSpace', { item: tr(ITEMS[picking.item].name) })}</h2><p class="quiet">${esc(tr(ITEMS[picking.item].about))}</p>${btn('cancel', t('cancel'))}`;
  else if (a) {
    const left = Math.max(0, a.left - (performance.now() - S.got)), out = !p || !a.in.includes(p.id), lead = a.leader === p?.id, base = a.bid || 0;
    h = `<h2>${t('auctionOf', { pos: place(a.pos) })}</h2><p>${a.leader ? t('leads', { p: P(a.leader).name, amt: usd(a.bid) }) : t('noBids')}</p><div class="clock"><i style="animation-duration:${left}ms"></i></div>${note('h.auction')}`;
    h += out ? (p && !p.out ? note('passed') : '') : lead ? note('leading') : `<div class="acts three">${[10, 50, 100].map((n) => btn('bid:' + (base + n), t('bidIt', { amt: usd(base + n) }), 'go', p.cash < base + n)).join('')}</div>${btn('pass', t('pass'), '', false, 'h.pass')}`;
  } else if (!p || p.out) h = `<h2>${t('turnOf', { p: up.name })}</h2>${note(p ? 'outNote' : 'spectating')}`;
  else if (p.auto) h = `<h2>${t('autoNote')}</h2><div class="acts">${btn('back', t('imBack'), 'go')}</div>`;
  else if (d) h = d.from === p.id ? `<h2>${t('owes', { amt: usd(d.amount), have: usd(p.cash) })}</h2>${note('h.debt')}${tools}${btn('bankrupt', t('giveUp'), 'go', false, 'h.giveup')}` : `<h2>${t('waitDebt', { p: P(d.from).name, amt: usd(d.amount) })}</h2>${tools}`;
  else if (S.turn !== p.id) h = `<h2>${t('turnOf', { p: up.name })}</h2>${note('h.wait')}${tools}`;
  else if (S.stage === 'buy') {
    const cost = priceNow(p.pos), no = p.cash < cost, au = S.settings.auction;
    h = `<h2>${esc(place(p.pos))}</h2>${no ? `<p>${t('short', { amt: usd(cost - p.cash) })}</p>` : ''}<div class="acts">${btn('buy', t('buyFor', { amt: usd(cost) }), 'go', no, 'h.buy')}${btn('decline', t(au ? 'toAuction' : 'skip'), '', false, au ? 'h.decline' : 'h.skip')}</div>${tools}`;
  } else if (S.stage === 'roll' && p.jail) h = `<h2>${t('inJail', { n: p.jail })}</h2>${note('h.jail')}<div class="acts">${btn('roll', t('rollJail'), 'go', false, 'h.rolljail')}${btn('bail', t('bail', { amt: usd(BAIL) }), '', p.cash < BAIL, 'h.bail')}${p.cards.length ? btn('usecard', t('useCard'), '', false, 'h.usecard') : ''}</div>${tools}`;
  else if (S.stage === 'roll') h = `<h2>${t('yourTurn')}</h2>${btn('roll', t(S.again ? 'again' : 'roll'), 'go wide', false, p.slow ? 'h.slow' : S.again ? 'h.again' : 'h.roll')}${fly}${tools}`;
  else h = `<h2>${t('yourTurn')}</h2>${btn('end', t('endTurn'), 'go wide', false, 'h.end')}${fly}${tools}`;
  const offers = p && !p.out && !picking ? S.trades.filter((x) => x.to === p.id || x.from === p.id) : [];
  $('#tray').innerHTML = offers.map(offerHtml).join('') + h;
}
$('#tray').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const [a, v] = b.dataset.act.split(':');
  if (a === 'cancel') { picking = null; return render(); }
  if (a === 'exit') return S.phase === 'over' ? quit() : openSheet('exit');
  if (['assets', 'trade', 'results', 'items', 'fly'].includes(a)) return a === 'assets' ? openSheet('assets', me.id) : openSheet(a === 'trade' ? 'who' : a);
  if (a === 'bankrupt' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = t('sure'); return; }
  const go = { yes: ['answer', { trade: +v, yes: true }], no: ['answer', { trade: +v, yes: false }], bid: ['bid', { amount: +v }], bail: ['jail', { how: 'pay' }], usecard: ['jail', { how: 'card' }], back: ['auto', { pid: me?.id, on: false }] }[a] || [a];
  send(...go);
});
const feedHtml = () => S.log.filter((e) => !['turn', 'bid', 'roll', 'offer'].includes(e.k)).reverse().map((e) => `<li>${say(e)}</li>`).join('');

// ---- lobby ----
function lobby() {
  screen('lobby');
  const url = `${lan}/?t=${S.code}`, h = isHost(), seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-set="${k}" data-v="${v}" aria-pressed="${S.settings[k] === v}" ${h ? '' : 'disabled'}>${l}</button>`).join('')}</div>`;
  const yn = [[true, t('on')], [false, t('off')]], hostName = P(S.hostId).name;
  $('#lobby').innerHTML = `<div class="head"><h1>${t('title')}</h1>${langBtn().replace(' lang', '')}</div>
  <div class="ticket">${qrSvg(url, t('invite'))}<div><span>${t('code')}</span><b>${esc(S.code)}</b><p class="quiet">${t('inviteHint', { url })}</p><button class="btn" data-copy="${esc(url)}">${t('copy')}</button></div></div>
  <h2>${t('players')} ${S.players.length}/8</h2><ul class="plist">${S.players.map((p) => `<li>${face(p)}<span>${esc(p.name)}<small>${[p.id === me?.id && t('you'), p.id === S.hostId && t('host'), p.bot ? t('bot') : !S.online.includes(p.id) && t('offline')].filter(Boolean).join(' · ')}</small></span>${h && p.id !== me.id ? `<button data-kick="${esc(p.id)}" aria-label="${t('remove')} ${esc(p.name)}" style="width:44px">${X}</button>` : ''}</li>`).join('')}</ul>
  ${h && S.players.length < 8 ? `<button class="btn wide" data-do="bot" style="margin-top:8px">${t('addBot')}<small>${t('h.bot')}</small></button>` : ''}
  <h2>${t('rules')}</h2>${[['cash', 'cash', 'h.cash', [1000, 1500, 2000, 3000].map((n) => [n, usd(n)])], ['length', 'rounds', 'h.length', [0, 15, 30, 50].map((n) => [n, n ? t('nRounds', { n }) : t('toEnd')])], ['useItems', 'items', 'h.itemsrule', yn], ['useEvents', 'events', 'h.eventsrule', yn], ['auction', 'auction', 'h.auctionrule', yn], ['jackpot', 'jackpot', 'h.jackpot', yn]].map(([k, set, hint, opts]) => `<div class="opt ${opts === yn ? 'yn' : ''}"><div><b>${t(k)}</b><p class="quiet">${t(hint)}</p></div>${seg(set, opts)}</div>`).join('')}
  ${h ? `<button class="btn go wide" data-do="start" ${S.players.length < 2 ? 'disabled' : ''} style="margin-top:14px">${t('start')}</button>${S.players.length < 2 ? `<p class="quiet">${t('needTwo')}</p>` : ''}` : `<p><strong>${t('waitHost', { p: hostName })}</strong></p>${me && !S.online.includes(S.hostId) ? `<button class="btn" data-do="host">${t('takeHost')}</button>` : ''}`}
  <p><button class="btn" data-leave>${t('leave')}</button></p>`;
}
$('#lobby').addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.set) send('settings', { settings: { [d.set]: JSON.parse(d.v) } });
  if (d.kick) send('kick', { pid: d.kick });
  if (d.do) send(d.do, { pid: me?.id });
  if ('leave' in d) { if (me) { await send('kick', { pid: me.id }); store.set('last', null); } if (code) quit(); }
});

// ---- sheets ----
let sheet = null, draft = null; // sheet = [name, argument]
function openSheet(name, arg) { sheet = [name, arg]; drawSheet(); if (!$('#sheet').open) $('#sheet').showModal(); $('#sheet').scrollTop = 0; }
const mini = (act, pos, label, ok) => (ok ? `<button class="btn" data-prop="${act}" data-pos="${pos}">${label}</button>` : '');
function propActions(i) { // what I can do with my own property right now
  const o = S.props[i], s = SPACES[i];
  if (!inGame() || o?.owner !== me.id || S.auction) return '';
  const g = groupOf(i), turn = S.turn === me.id && !S.debts.length && ['roll', 'end'].includes(S.stage), cash = self().cash, city = s.type === 'city', cost = city && houseNow(i), back = city && GROUPS[s.g][0] / 2;
  const canBuild = city && turn && setOwned(i) && o.houses < 5 && cash >= cost && !g.some((k) => S.props[k].mort || S.props[k].houses < o.houses);
  const canSell = city && o.houses && !g.some((k) => S.props[k].houses > o.houses);
  return mini('build', i, t('build', { amt: usd(cost || 0) }), canBuild) + mini('sell', i, t('sell', { amt: usd(back || 0) }), canSell) + mini('mortgage', i, t('mortgage', { amt: usd(s.price / 2) }), !o.mort && !setBuilt(i)) + mini('unmortgage', i, t('unmortgage', { amt: usd(unmortgageCost(i)) }), o.mort && cash >= unmortgageCost(i) && !S.debts.some((d) => d.from === me.id));
}
function whyNot(i) { // the reason a house cannot go here, for the owner
  const o = S.props[i], g = groupOf(i);
  if (SPACES[i].type !== 'city' || o?.owner !== me?.id || !inGame()) return '';
  const k = !setOwned(i) ? 'e.set' : g.some((x) => S.props[x].mort) ? 'e.mortset' : o.houses === 5 ? 'e.maxed' : S.turn !== me.id ? 'e.turn' : g.some((x) => S.props[x].houses < o.houses) ? 'e.even' : self().cash < houseNow(i) ? 'e.cash' : '';
  return k ? `<small class="why">${t('build', { amt: usd(houseNow(i)) })}: ${t(k)}</small>` : '';
}
function deed(i) {
  const s = SPACES[i], o = S.props?.[i], line = (l, v, now) => `<dt class="${now ? 'now' : ''}">${l}</dt><dd class="${now ? 'now' : ''}">${v}</dd>`, dark = s.type === 'city' && [1, 3, 5].includes(s.g);
  const top = `${s.type === 'city' ? `<div class="postcard" style="--g:${tint(i)}">${landmark(i)}</div>` : ''}<div class="deedtop ${s.type === 'city' ? 'low' : ''}" style="--g:${s.price ? tint(i) : '#1c2340'}${dark ? ';--gt:#1c2340' : ''}">${esc(place(i))}</div>`;
  const block = S.blocks?.includes(i) ? `<p><strong>${t('blockHere')}</strong> ${esc(tr(ITEMS.block.about))}</p>` : '';
  if (!s.price) return `${top}<p>${t('d_' + s.type, { amt: usd(s.amount || START_PAY) })}</p>${block}`;
  const have = o ? groupOf(i).filter((k) => S.props[k]?.owner === o.owner).length : 0;
  let rows = line(t('price'), usd(o ? s.price : priceNow(i))) + line(t('owner'), o ? esc(P(o.owner).name) + (o.mort ? ` (${t('mortgaged')})` : '') : t('unowned'));
  if (o && S.rents[i] !== undefined) rows += line(t('rentNow'), usd(S.rents[i]), true);
  const on = (x) => o && !o.mort && x;
  if (s.type === 'city') rows += line(t('rent'), usd(s.rent[0]), on(!o?.houses && !setOwned(i))) + line(t('rentSet'), usd(s.rent[0] * 2), on(!o?.houses && setOwned(i))) + [1, 2, 3, 4, 5].map((n) => line(n === 5 ? t('hotel') : n === 1 ? t('houses1') : t('houses', { n }), usd(s.rent[n]), on(o?.houses === n))).join('') + line(t('houseCost'), usd(GROUPS[s.g][0]));
  else if (s.type === 'air') rows += [1, 2, 3, 4].map((n) => line(n === 1 ? t('air1') : t('airN', { n }), usd(25 * 2 ** (n - 1)), on(have === n))).join('');
  const act = propActions(i);
  return `${top}<dl>${rows}</dl>${S.boosts[i] >= S.round ? `<p><strong>${t('festival', { n: S.boosts[i] })}</strong></p>` : ''}${block}${s.type === 'util' ? `<p>${t('util1')}<br>${t('util2')}</p>` : ''}${act ? `<div class="row" style="margin-top:14px">${act}</div>${whyNot(i)}<p class="quiet">${city0(i)}${t('h.mortgage')}</p>` : ''}`;
}
const city0 = (i) => (SPACES[i].type === 'city' ? `${t('h.build')} ${t('h.sell')} ` : '');
const choice = (attr, label, hint, cls = '') => `<button class="btn choice ${cls}" ${attr}>${label}<small>${hint}</small></button>`;
const SHEETS = {
  deed,
  assets(id) {
    const p = P(id), mineToo = id === me?.id, list = ownsOf(id), h = isHost() && !mineToo && !p.bot && !p.out && S.phase === 'play';
    return `<h2>${mineToo ? t('assets') : t('assetsOf', { p: p.name })}</h2><dl><dt>${t('cashWord')}</dt><dd>${usd(p.cash)}</dd><dt>${t('worth')}</dt><dd>${usd(p.worth)}</dd>${p.cards.length ? `<dt>${t('jailCard')}</dt><dd>${p.cards.length}</dd>` : ''}</dl>
    ${mineToo && list.length && inGame() ? `<p class="quiet">${t('h.build')} ${t('h.sell')} ${t('h.mortgage')}</p>` : ''}
    ${list.length ? list.map((i) => { const o = S.props[i]; return `<div class="prop"><button class="link row" data-deed="${i}">${pill(i)}<span>${o.mort ? t('mortgaged') : o.houses === 5 ? t('hotel') : o.houses === 1 ? t('houses1') : o.houses ? t('houses', { n: o.houses }) : ''}</span></button><div class="row">${propActions(i)}</div>${whyNot(i)}</div>`; }).join('') : `<p class="quiet">${t('noProps')}</p>`}
    ${!mineToo && inGame() && !p.out ? `<button class="btn go wide" data-tradewith="${esc(id)}" style="margin-top:14px">${t('tradeWith', { p: p.name })}</button>` : ''}
    ${h ? `<div class="row" style="margin-top:10px">${p.auto ? '' : `<button class="btn" data-send="auto" data-pid="${esc(id)}" data-on="1">${t('setAuto')}</button>`}<button class="btn" data-send="host" data-pid="${esc(id)}">${t('makeHost')}</button></div>` : ''}`;
  },
  who: () => `<h2>${t('tradeWho')}</h2><div class="menu">${S.players.filter((p) => !p.out && p.id !== me.id).map((p) => `<button class="btn row" data-tradewith="${esc(p.id)}">${face(p)}<span>${esc(p.name)} · ${usd(p.cash)}</span></button>`).join('')}</div>`,
  trade() {
    const half = (k, id) => {
      const p = P(id), d = draft[k], list = ownsOf(id);
      return `<h3>${t(k === 'give' ? 'youGive' : 'youGet')}</h3><label for="cash-${k}" style="margin:0">${t('cashWord')} (${usd(p.cash)})</label><input id="cash-${k}" data-cash="${k}" inputmode="numeric" placeholder="0" value="${d.cash || ''}">
      <div style="margin-top:8px">${list.map((i) => `<button class="pick" data-pick="${k}" data-pos="${i}" aria-pressed="${d.props.includes(i)}" ${setBuilt(i) ? 'disabled' : ''}>${pill(i)}${S.props[i].mort ? `<small>${t('mortgaged')}</small>` : ''}</button>`).join('') || `<p class="quiet">${t('noProps')}</p>`}${p.cards.length ? `<button class="pick" data-pickcard="${k}" data-max="${p.cards.length}" aria-pressed="${d.cards > 0}">${t('jailCards', { n: d.cards || p.cards.length })}</button>` : ''}</div>`;
    };
    return `<h2>${t('tradeWith', { p: P(draft.to).name })}</h2><p class="quiet">${t('h.tradehow')}</p>${half('give', me.id)}${half('get', draft.to)}<button class="btn go wide" data-offer style="margin-top:16px">${t('sendOffer')}</button>`;
  },
  menu: () => `<h2>${t('menu')}</h2><div class="menu"><button class="btn" data-lang>${lang === 'zh' ? 'English' : '中文'}</button><button class="btn" data-sound>${t('sound')}: ${t(Sound.on ? 'on' : 'off')}</button><button class="btn" data-open="log">${t('log')}</button><button class="btn" data-open="howto">${t('howto')}</button>
    ${inGame() && !self().auto ? `<button class="btn" data-send="auto" data-pid="${esc(me.id)}" data-on="1">${t('goAuto')}</button>` : ''}${me && !isHost() && !S.online.includes(S.hostId) ? `<button class="btn" data-send="host" data-pid="${esc(me.id)}">${t('takeHost')}</button>` : ''}${inGame() ? `<button class="btn" data-open="exit">${t('exit')}</button>` : ''}</div>`,
  log: () => `<h2>${t('log')}</h2><ol class="feed">${feedHtml()}</ol>`,
  howto: () => `<h2>${t('howto')}</h2>${[1, 2, 3, 4, 5, 6, 7].map((n) => `<p>${t('how' + n)}</p>`).join('')}<h3>${t('items')}</h3>${Object.keys(ITEMS).map((k) => `<div class="itemrow">${ITEM_PIC[k]}<span><b>${esc(tr(ITEMS[k].name))}</b>${esc(tr(ITEMS[k].about))}</span></div>`).join('')}<h3>${t('useEvents')}</h3>${Object.keys(EVENTS).map((k) => `<p><strong>${esc(tr(EVENTS[k].name))}</strong> ${esc(tr(EVENTS[k].about).replace('{set}', lang === 'zh' ? '某一组同色城市' : 'one colour set'))}</p>`).join('')}`,
  items() {
    const p = self(), turn = S.turn === p.id && !S.debts.length && ['roll', 'end'].includes(S.stage), used = S.usedItem === S.turnNo;
    return `<h2>${t('items')}</h2><p class="quiet">${t('itemRule')}</p>${!turn && p.items.length ? `<p><strong>${t('notNow')}</strong></p>` : used ? `<p><strong>${t('oneItem')}</strong></p>` : ''}${p.items.map((k) => {
      const why = k === 'remote' && turn && (S.stage !== 'roll' || p.jail) ? t('e.remote') : k === 'shield' && p.shield ? t('e.shield') : ITEMS[k].on && k !== 'remote' && !targetsFor(k).length ? t('noTarget') : '';
      return `<div class="itemrow">${ITEM_PIC[k]}<span><b>${esc(tr(ITEMS[k].name))}</b>${esc(tr(ITEMS[k].about))}${why ? `<small class="why">${why}</small>` : ''}</span><button class="btn go" data-use="${k}" ${!turn || used || why ? 'disabled' : ''}>${t('useIt')}</button></div>`;
    }).join('') || `<p>${t('noItems')}</p>`}`;
  },
  target(k) {
    const p = self();
    return `<h2>${esc(tr(ITEMS[k].name))}</h2><p class="quiet">${esc(tr(ITEMS[k].about))}</p><h3>${t(k === 'remote' ? 'pickSteps' : 'pickPlayer')}</h3><div class="menu">${targetsFor(k).map((x) => { if (k !== 'remote') return `<button class="btn row" data-target="${esc(x)}">${face(P(x))}<span>${esc(P(x).name)}</span></button>`; const at = (p.pos + x) % 40, o = S.props[at]; return `<button class="btn row" data-target="${x}"><strong>${x}</strong>${pill(at)}<small>${o ? esc(P(o.owner).name) : SPACES[at].price ? usd(priceNow(at)) : ''}</small></button>`; }).join('')}</div>`;
  },
  fly: () => `<h2>${t('flyTitle')}</h2><p class="quiet">${t('h.fly')}</p><div class="menu">${[5, 15, 25, 35].filter((i) => i !== self().pos).map((i) => `<button class="btn row" data-fly="${i}">${pill(i)}<small>${S.props[i] ? esc(P(S.props[i].owner).name) + ' · ' + t('rent') + ' ' + usd(S.rents[i]) : t('unowned') + ' ' + usd(priceNow(i))}</small></button>`).join('')}</div>`,
  exit: () => `<h2>${t('exitTitle')}</h2><div class="menu">${S.phase === 'play' && inGame() ? choice('data-leave="pause"', t('exitPause'), t('h.pause')) + choice('data-leave="resign"', t('exitResign'), t('h.resign')) : choice('data-leave="home"', t('home'), t('exitWatch'))}${S.phase === 'play' && isHost() ? choice('data-leave="finish"', t('exitEnd'), t('h.finish'), 'go') : S.phase === 'play' && me ? `<p class="quiet">${t('onlyHost', { p: P(S.hostId).name })}</p>` : ''}</div>`,
  say: () => `<h2>${t('say')}</h2><div class="says">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<button class="btn" data-say="${i}">${t('s' + i)}</button>`).join('')}</div>`,
  invite() { const url = `${lan}/?t=${S.code}`; return `<h2>${t('invite')}</h2><div class="qr">${qrSvg(url, t('invite'))}</div><p style="overflow-wrap:anywhere">${t('inviteHint', { url })}</p><p>${t('code')}: <strong>${esc(S.code)}</strong></p><button class="btn" data-copy="${esc(url)}">${t('copy')}</button>`; },
  results: () => `<h2>${t('over', { p: P(S.winner).name })}</h2><ul class="plist">${(S.ranks || []).map((id, i) => { const p = P(id); return `<li>${face(p)}<span>${i + 1}. ${esc(p.name)}</span><strong>${p.out ? t('broke') : usd(p.worth)}</strong></li>`; }).join('')}</ul>${isHost() ? `<button class="btn go wide" data-send="again" style="margin-top:14px">${t('again2')}</button>` : ''}<button class="btn wide" data-leave="home" style="margin-top:10px">${t('home')}</button>`,
};
function targetsFor(k) { // the server checks these again
  const all = SPACES.map((_, i) => i), o = S.props;
  return { remote: [1, 2, 3, 4, 5, 6], block: all.filter((i) => i % 10 && !S.blocks.includes(i)), wreck: all.filter((i) => o[i]?.houses && o[i].owner !== me.id && groupOf(i).every((x) => o[x].houses <= o[i].houses)), boost: all.filter((i) => o[i]?.owner === me.id && !o[i].mort && !(S.boosts[i] >= S.round)), slow: S.players.filter((q) => !q.out && q.id !== me.id && !q.slow).map((q) => q.id) }[k] || [];
}
function drawSheet() { $('#sheet').innerHTML = `<div><button class="x" data-close aria-label="${t('close')}" style="color:${sheet[0] === 'deed' && !(SPACES[sheet[1]].type === 'city' && [1, 3, 5].includes(SPACES[sheet[1]].g)) ? '#fff' : 'inherit'}">${X}</button>${SHEETS[sheet[0]](sheet[1])}</div>`; }
$('#sheet').addEventListener('close', () => { sheet = null; });
$('#sheet').addEventListener('input', (e) => { const k = e.target.dataset.cash; if (k) draft[k].cash = parseInt(e.target.value.replace(/\D/g, ''), 10) || 0; });
$('#sheet').addEventListener('click', async (e) => {
  if (e.target === $('#sheet')) return $('#sheet').close();
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if ('close' in d) $('#sheet').close();
  if (d.open) openSheet(d.open);
  if (d.deed) openSheet('deed', +d.deed);
  if (d.prop) send(d.prop, { pos: +d.pos });
  if (d.tradewith) { const none = () => ({ cash: 0, props: [], cards: 0 }); draft = { to: d.tradewith, give: none(), get: none() }; openSheet('trade'); }
  if (d.pick) { const x = draft[d.pick], i = +d.pos; x.props = x.props.includes(i) ? x.props.filter((k) => k !== i) : [...x.props, i]; b.setAttribute('aria-pressed', x.props.includes(i)); }
  if (d.pickcard) { const x = draft[d.pickcard]; x.cards = x.cards >= +d.max ? 0 : x.cards + 1; b.setAttribute('aria-pressed', x.cards > 0); b.innerHTML = t('jailCards', { n: x.cards || d.max }); }
  if ('offer' in d && await send('offer', draft)) $('#sheet').close();
  if (d.say && await send('say', { i: +d.say })) $('#sheet').close();
  if (d.send && await send(d.send, { pid: d.pid, on: !!d.on })) $('#sheet').close();
  if ('sound' in d) { Sound.toggle(); drawSheet(); }
  if (d.use) {
    if (ITEMS[d.use].on === 'space') { picking = { item: d.use, list: targetsFor(d.use) }; $('#sheet').close(); render(); $('#boardwrap').scrollIntoView({ block: 'nearest' }); } else if (ITEMS[d.use].on) openSheet('target', d.use);
    else if (await send('item', { item: d.use })) $('#sheet').close();
  }
  if (d.target && await send('item', { item: sheet[1], target: sheet[1] === 'remote' ? +d.target : d.target })) $('#sheet').close();
  if (d.fly && await send('fly', { pos: +d.fly })) $('#sheet').close();
  if (d.leave === 'home') return quit();
  if (d.leave && d.leave !== 'pause' && !d.sure) { d.sure = 1; b.firstChild.textContent = t('sure'); return; }
  if (d.leave === 'pause') { await send('auto', { pid: me.id, on: true }); quit(); }
  if (d.leave === 'resign' && await send('resign', { pid: me.id })) { store.set('last', null); quit(); }
  if (d.leave === 'finish' && await send('finish')) $('#sheet').close();
});
$('#cells').addEventListener('click', (e) => { const c = e.target.closest('[data-pos]'); if (!c) return; const pos = +c.dataset.pos; if (!picking) return openSheet('deed', pos); if (picking.list.includes(pos)) { const item = picking.item; picking = null; send('item', { item, target: pos }).then((ok) => ok || render()); } });
$('#people').addEventListener('click', (e) => { const c = e.target.closest('[data-player]'); if (c) openSheet('assets', c.dataset.player); });
$('#tools').addEventListener('click', (e) => { const c = e.target.closest('[data-tool]'); if (c) openSheet(c.dataset.tool); });
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copy]'), l = e.target.closest('[data-lang]');
  if (c) { // clipboard access needs https on phones, so fall back to a hidden field
    let ok = false;
    try { await navigator.clipboard.writeText(c.dataset.copy); ok = true; } catch {
      const f = document.createElement('textarea'); f.value = c.dataset.copy; c.after(f); f.select(); ok = document.execCommand('copy'); f.remove();
    }
    toast(ok ? t('copied') : esc(c.dataset.copy));
  }
  if (l) { setLang(lang === 'zh' ? 'en' : 'zh'); try { localStorage.setItem('lang', lang); } catch {} if (S) render(); else home(); }
});

function render() {
  if (S.phase === 'lobby') { if ($('#sheet').open) $('#sheet').close(); return lobby(); }
  screen('game');
  $('#roundno').textContent = S.settings.rounds ? t('roundOf', { n: S.round, m: S.settings.rounds }) : t('round', { n: S.round });
  $('#tools').innerHTML = [['say', ICONS.say], ['invite', ICONS.invite], ['howto', icon('M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 17.500v.1M12 2.500a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19z')], ['menu', ICONS.table]].filter(([k]) => k !== 'say' || me).map(([k, i]) => `<button data-tool="${k}" aria-label="${t(k)}" title="${t(k)}">${i}</button>`).join('') + `<button class="exit" data-tool="exit">${t('exit')}</button>`;
  const last = S.log.findLast((e) => !['bid', 'offer', 'withdraw', 'say'].includes(e.k)); headline = last ? say(last) : '';
  board(); news(); people(); tray(); $('#feed').innerHTML = feedHtml();
  if (sheet && $('#sheet').open && ['deed', 'assets', 'menu', 'log', 'items'].includes(sheet[0])) drawSheet();
}

fetch('/api/info').then((r) => r.json()).then((i) => { if (['localhost', '127.0.0.1'].includes(location.hostname)) lan = i.lan; if (S?.phase === 'lobby') render(); }).catch(() => {});
{
  const c = new URLSearchParams(location.search).get('t')?.toUpperCase();
  if (c && /^[A-Z]{4}$/.test(c)) { code = c; me = store.get('seat:' + c); if (me) enter(); else { mode = 'join'; home(); } } else home();
}
