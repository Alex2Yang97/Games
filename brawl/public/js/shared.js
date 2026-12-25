// 电脑端和手机端共用：玩家配色与技能图标
export const COLORS = [
  { name: '赤红', hex: '#ff4b3e', ink: '#fff' }, { name: '钴蓝', hex: '#3d8bff', ink: '#fff' }, { name: '明黄', hex: '#ffcb2e', ink: '#1a1622' }, { name: '翠绿', hex: '#35c96a', ink: '#0d1f14' },
  { name: '橙', hex: '#ff8c2b', ink: '#1a1622' }, { name: '紫', hex: '#a566ff', ink: '#fff' }, { name: '青', hex: '#27d5e0', ink: '#0c1e22' }, { name: '粉', hex: '#ff7ab8', ink: '#1a1622' },
];
const svg = (b) => `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`, F = 'fill="currentColor" stroke="none"';
export const ICONS = {
  atk: svg(`<path d="M39 6 19 26l5 5L43 10z" ${F}/><path d="M12 25l12 12M17 31l-9 9"/>`),
  jump: svg('<path d="M24 38V11M12 22l12-12 12 12M13 42h22"/>'),
  def: svg(`<path d="M24 5l16 6v12c0 10-7 17-16 21C15 40 8 33 8 23V11z"/><path d="M24 12v25c-6-3-10-8-10-15v-7z" ${F} opacity=".55"/>`),
  blaze: [svg(`<path d="M10 40C30 38 40 26 38 6c-4 14-14 22-30 24 6-1 9 3 2 10z" ${F}/>`), svg(`<path d="M24 3c3 8 11 12 11 24a11 11 0 0 1-22 0c0-5 3-8 5-11 1 3 2 4 4 5 2-6 0-11 2-18z" ${F}/><path d="M14 44h20"/>`), svg(`<path d="M4 30c8-16 16-2 22-12 3-6 9-9 18-8l-7 6 6 5c-8 0-9 3-12 8-6 9-14 1-21 9 1-5 0-8-6-8z" ${F}/><circle cx="36" cy="14" r="1.8" fill="#1a1622" stroke="none"/>`)],
  frost: [svg(`<path d="M44 9 22 15l6 6zM42 24 14 24l8 7zM38 39 16 33l12-3z" ${F}/>`), svg('<path d="M24 4v40M7 14l34 20M41 14 7 34M24 12l-5-5M24 12l5-5M24 36l-5 5M24 36l5 5"/>'), svg('<path d="M24 24c4-5 11-2 10 4s-10 9-17 5S8 19 15 13s20-6 25 3M8 41c8 4 20 4 28-2"/><path d="M24 24h.1" stroke-width="6"/>')],
  shade: [svg(`<path d="M24 3l5 16 16 5-16 5-5 16-5-16-16-5 16-5z" ${F}/><circle cx="24" cy="24" r="4" fill="#1a1622" stroke="none"/>`), svg(`<path d="M8 40 38 8l-6 22-9-4z" ${F}/><path d="M5 22h10M4 31h7"/>`), svg(`<path d="M28 3 9 27h12l-3 18 21-26H26z" ${F}/>`)],
  golem: [svg(`<path d="M14 12l14-5 13 9 1 14-12 11-17-3-6-13z" ${F}/><path d="M22 16l6 8-4 9" stroke="#1a1622"/>`), svg('<path d="M24 5v20M15 17l9 9 9-9M6 34h9l4 7 5-10 5 10 4-7h9"/>'), svg(`<path d="M3 43l7-22 6 14 8-31 8 31 6-14 7 22z" ${F}/>`)],
  mecha: [svg(`<path d="M43 5c-11 0-19 5-25 15l10 10C38 24 43 16 43 5z" ${F}/><path d="M17 22l-9 3M26 31l-3 9M14 34 6 42"/>`), svg(`<path d="M24 4l9 13v12H15V17z" ${F}/><path d="M18 35v5M24 35v9M30 35v5"/>`), svg(`<path d="M19 4h10v28H19z" ${F}/><path d="M8 40c4-6 28-6 32 0M12 8v14M36 8v14"/>`)],
  panda: [svg(`<path d="M22 13h14c5 0 8 4 8 9v6c0 5-3 9-8 9H22c-4 0-6-3-6-7V20c0-4 2-7 6-7z" ${F}/><path d="M4 18h7M3 25h8M4 32h7"/>`), svg('<path d="M8 36C8 14 38 8 40 30M32 24l8 7 5-9"/><circle cx="9" cy="39" r="3"/>'), svg(`<ellipse cx="24" cy="31" rx="11" ry="9" ${F}/><circle cx="10" cy="20" r="4.6" ${F}/><circle cx="19" cy="12" r="4.8" ${F}/><circle cx="30" cy="12" r="4.8" ${F}/><circle cx="39" cy="20" r="4.6" ${F}/>`)],
  gale: [svg('<path d="M5 24h36M31 14l11 10-11 10M5 24l6-6M5 24l6 6M13 24l6-6M13 24l6 6"/>'), svg('<path d="M7 9h34M11 17h28M15 25h20M19 33h12M22 41h5"/>'), svg('<path d="M10 4v24M5 22l5 8 5-8M24 10v28M19 32l5 8 5-8M38 4v24M33 22l5 8 5-8"/>')],
  raven: [svg('<rect x="3" y="19" width="15" height="10" rx="5"/><rect x="15" y="19" width="15" height="10" rx="5"/><path d="M30 24h6M36 14c8 2 8 18 0 20"/>'), svg(`<path d="M10 44 34 8" /><path d="M35 6C22 2 9 8 5 20c8-6 16-7 26-3z" ${F}/>`), svg(`<circle cx="24" cy="24" r="8" ${F}/><path d="M24 7c11 0 18 8 17 18M24 41C13 41 6 33 7 23M38 36c-3 4-7 6-11 7M10 12c3-4 7-6 11-7"/>`)],
};
