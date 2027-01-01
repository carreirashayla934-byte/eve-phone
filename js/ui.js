// Small UI kit: element builder, icons, toast, sheet, confirm, view stack router.
export function h(tag, attrs = {}, ...kids) {
  const [t, ...cls] = tag.split('.');
  const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') { try { el[k] = v; } catch { el.setAttribute(k, v); } }
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(9)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const P = {
  music: '<path d="M9 17.5V6.2l10-2v11.3"/><circle cx="6.6" cy="17.6" r="2.4"/><circle cx="16.6" cy="15.6" r="2.4"/>',
  back: '<path d="M15 4.5L7.5 12 15 19.5"/>', chev: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  reply: '<path d="M9.5 7 4.5 12l5 5"/><path d="M5 12h9a5.5 5.5 0 0 1 5.5 5.5V19"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  menu: '<path d="M4 7h16M4 12h11M4 17h16"/>', close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
  image: '<rect x="3" y="5" width="15.5" height="14" rx="3"/><circle cx="8.5" cy="10" r="1.6"/><path d="M3.5 17l4.5-4 3.5 3 2.5-2 4 3.5"/>',
  tune: '<path d="M3.5 7h7M15.5 7h3M3.5 12h2M10.5 12h8M3.5 17h9M17.5 17h1"/><circle cx="13" cy="7" r="2.2"/><circle cx="8" cy="12" r="2.2"/><circle cx="15" cy="17" r="2.2"/>',
  user: '<circle cx="11" cy="8.5" r="3.6"/><path d="M4 20c1.2-3.8 3.8-5.6 7-5.6s5.8 1.8 7 5.6"/>',
  doc: '<path d="M5.5 4h8.5l4 4v12h-12.5z"/><path d="M14 4v4h4M8.5 12h6M8.5 15.5h4"/>',
  book: '<path d="M11 7c-2-1.6-4.6-2.1-7-1.6v12.8c2.4-.5 5 0 7 1.6 2-1.6 4.6-2.1 7-1.6V5.4c-2.4-.5-5 0-7 1.6z"/><path d="M11 7v12.8"/>',
  spark: '<path d="M11 4l1.7 5 5 1.7-5 1.7L11 17.4l-1.7-5-5-1.7 5-1.7z"/>',
  mask: '<path stroke="currentColor" d="M12 12.2c-2.6 0-5 2.6-5 4.9 0 1.6 1.2 2.4 2.6 2.1 1-.2 1.6-.6 2.4-.6s1.4.4 2.4.6c1.4.3 2.6-.5 2.6-2.1 0-2.3-2.4-4.9-5-4.9z"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="9.6" cy="7.2" rx="1.5" ry="2"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="14.4" cy="7.2" rx="1.5" ry="2"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="5.6" cy="10.8" rx="1.4" ry="1.8" transform="rotate(-24 5.6 10.8)"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="18.4" cy="10.8" rx="1.4" ry="1.8" transform="rotate(24 18.4 10.8)"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  chat: '<path d="M3.5 7A2.5 2.5 0 0 1 6 4.5h10A2.5 2.5 0 0 1 18.5 7v7A2.5 2.5 0 0 1 16 16.5H9.5l-4 3v-3h0A2 2 0 0 1 3.5 14.5z"/><path d="M7.5 9h7M7.5 12h4.5"/><circle cx="14.6" cy="12" r=".5"/>',
  orbit: '<circle cx="11" cy="12" r="7.5"/><path d="M14.5 8.5l-7 7"/>',
  gear: '<circle cx="11" cy="12" r="2.8"/><path d="M11 3.5v2.2M11 18.3v2.2M2.5 12h2.2M17.3 12h2.2M5 6l1.6 1.6M15.4 16.4L17 18M5 18l1.6-1.6M15.4 7.6L17 6"/>',
  send: '<path d="M4.5 11.5L19.5 4.5 13 19.5l-2.3-6.2z"/><path d="M10.7 13.3l3.8-3.8"/>',
  wave: '<path d="M3 10.5v3M7 7v10M11 4v16M15 8v8M19 10.5v3"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  trash: '<path d="M4.5 7h14M9.5 7V4.5h4V7M6.5 7l1 13h8l1-13"/><path d="M10 11v5M13 11v5"/>',
  edit: '<path d="M4 20h4L18.5 9.5l-4-4L4 16z"/><path d="M12.5 7.5l4 4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  diary: '<path d="M5.5 3.5h10A1.5 1.5 0 0 1 17 5v15.5H7A1.5 1.5 0 0 1 5.5 19z"/><path d="M5.5 17.5h11.5M9 8h5"/>',
  heart: '<path d="M11 19.5s-7-4.3-7-9.8a4 4 0 0 1 7-2.6 4 4 0 0 1 7 2.6c0 5.5-7 9.8-7 9.8z"/>',
  regex: '<path d="M7.5 4c-2 2-3 5-3 8s1 6 3 8M15.5 4c2 2 3 5 3 8s-1 6-3 8"/><path d="M9.5 9l4 6M13.5 9l-4 6"/>',
  box: '<path d="M3.5 8l7.5-4 7.5 4v8L11 20l-7.5-4z"/><path d="M3.5 8L11 12l7.5-4M11 12v8"/>',
  phone: '<path d="M5.5 3.5h3l1.5 4.5-2 1.5a12 12 0 0 0 6 6l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 3.5 5.5a2 2 0 0 1 2-2z"/>',
  tool: '<path d="M14 6.5a4 4 0 0 0-5 5L3.5 17v3h3L12 14.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  more: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  refresh: '<path d="M19 11a8 8 0 1 0-2.3 5.7M19 5v6h-6"/>',
  pen: '<path d="M14.5 4l5 5-11 11H3.5v-5z"/>',
  mail: '<rect x="2.5" y="5.5" width="16" height="13" rx="2.5"/><path d="M3.5 7.5l7 5.5 7-5.5"/>',
};
// eve duotone line set (user-approved 2026-12-29): ink = currentColor, accent = same colour at 42%
const DI = {
  music: '<path stroke="currentColor" d="M9 17.5V6.2l10-2v11.3"/><circle stroke="currentColor" cx="6.6" cy="17.6" r="2.4"/><circle stroke="currentColor" cx="16.6" cy="15.6" r="2.4"/><path stroke="currentColor" stroke-opacity=".42" d="M9 9.6l10-2"/>',
  cal: '<rect stroke="currentColor" x="4" y="5.5" width="16" height="14.5" rx="3.5"/><path stroke="currentColor" d="M8.5 3.5v4M15.5 3.5v4"/><path stroke="currentColor" stroke-opacity=".42" d="M4.3 10h15.4M8.5 14h1.5M12 14h1.5M15.5 14h0M8.5 17h1.5"/>',
  mask: '<path stroke="currentColor" d="M12 12.2c-2.6 0-5 2.6-5 4.9 0 1.6 1.2 2.4 2.6 2.1 1-.2 1.6-.6 2.4-.6s1.4.4 2.4.6c1.4.3 2.6-.5 2.6-2.1 0-2.3-2.4-4.9-5-4.9z"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="9.6" cy="7.2" rx="1.5" ry="2"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="14.4" cy="7.2" rx="1.5" ry="2"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="5.6" cy="10.8" rx="1.4" ry="1.8" transform="rotate(-24 5.6 10.8)"/><ellipse stroke="currentColor" stroke-opacity=".42" cx="18.4" cy="10.8" rx="1.4" ry="1.8" transform="rotate(24 18.4 10.8)"/>',
  book: '<path stroke="currentColor" d="M12 7.3C10.2 5.9 7.6 5.3 4.5 5.6v12.3c3.1-.3 5.7.3 7.5 1.7 1.8-1.4 4.4-2 7.5-1.7V5.6c-3.1-.3-5.7.3-7.5 1.7z"/><path stroke="currentColor" stroke-opacity=".42" d="M12 7.3v12.3"/><path stroke="currentColor" stroke-opacity=".42" d="M7.2 10.2h2.3M14.5 10.2h2.3M7.2 13.4h2.3"/>',
  chat: '<path stroke="currentColor" stroke-opacity=".42" d="M10.4 5.6A6.6 6.6 0 0 1 20.4 11c0 1.2-.3 2.3-.9 3.3l.7 2.5-2.4-.7"/><path stroke="currentColor" d="M9.6 8a5.4 5.4 0 1 1-2.8 10l-2.4.7.7-2.3A5.4 5.4 0 0 1 9.6 8z"/><path stroke="currentColor" d="M7.9 13.4h.01M11.3 13.4h.01"/>',
  user: '<rect stroke="currentColor" x="4" y="3.5" width="16" height="15" rx="4"/><circle stroke="currentColor" stroke-opacity=".42" cx="12" cy="9.5" r="2.6"/><path stroke="currentColor" stroke-opacity=".42" d="M7.8 15.6c.9-1.6 2.4-2.4 4.2-2.4s3.3.8 4.2 2.4"/><path stroke="currentColor" d="M10 18.5l2 2 2-2"/>',
  spark: '<rect stroke="currentColor" stroke-opacity=".42" x="7.5" y="3.5" width="12" height="14" rx="3.5" transform="rotate(8 13.5 10.5)"/><rect stroke="currentColor" x="4.5" y="6.5" width="12" height="14" rx="3.5"/><path stroke="currentColor" d="M10.5 10.3c.3 1.5.9 2.1 2.4 2.4-1.5.3-2.1.9-2.4 2.4-.3-1.5-.9-2.1-2.4-2.4 1.5-.3 2.1-.9 2.4-2.4z"/>',
  diary: '<rect stroke="currentColor" x="5" y="3.5" width="14" height="17" rx="3.5"/><path stroke="currentColor" stroke-opacity=".42" d="M9 3.8v16.4"/><path stroke="currentColor" d="M12.5 8.5h3M12.5 11.5h2"/>',
  orbit: '<path stroke="currentColor" stroke-opacity=".42" d="M16.8 5.6A7.6 7.6 0 1 0 6 17.4l-1.3 3 3.4-1.1A7.6 7.6 0 0 0 19.6 12"/><path stroke="currentColor" d="M8.8 12.5h.01M12.2 12.5h.01"/><circle stroke="currentColor" cx="19" cy="5.5" r="1.9"/>',
  gear: '<path stroke="currentColor" d="M4.5 8h8.5"/><circle stroke="currentColor" stroke-opacity=".42" cx="17" cy="8" r="2.6"/><path stroke="currentColor" stroke-opacity=".42" d="M11 16h8.5"/><circle stroke="currentColor" cx="7" cy="16" r="2.6"/>',
  tune: '<path stroke="currentColor" d="M4.5 8h8.5"/><circle stroke="currentColor" stroke-opacity=".42" cx="17" cy="8" r="2.6"/><path stroke="currentColor" stroke-opacity=".42" d="M11 16h8.5"/><circle stroke="currentColor" cx="7" cy="16" r="2.6"/>',
  heart: '<path stroke="currentColor" d="M11 20s-6.5-4-6.5-9a3.7 3.7 0 0 1 6.5-2.4A3.7 3.7 0 0 1 17.5 11c0 5-6.5 9-6.5 9z"/><circle stroke="currentColor" stroke-opacity=".42" cx="18.6" cy="5.2" r="1.7"/><path stroke="currentColor" stroke-opacity=".42" d="M15.2 3.6h.01"/>',
  search: '<circle stroke="currentColor" cx="10.5" cy="10.5" r="6.3"/><path stroke="currentColor" d="M15.2 15.2l4.6 4.6"/><path stroke="currentColor" stroke-opacity=".42" d="M8 9.3h5M8 12h3"/>',
  reply: '<path stroke="currentColor" stroke-opacity=".42" d="M12 4a8 8 0 1 1-4.2 14.8l-3.3.9.9-3.1A8 8 0 0 1 12 4z"/><path stroke="currentColor" d="M10.6 9.2 8.2 11.6l2.4 2.4"/><path stroke="currentColor" d="M8.5 11.6h3.8a2.6 2.6 0 0 1 2.6 2.6v.4"/>',
  refresh: '<path stroke="currentColor" d="M19.4 12a7.4 7.4 0 1 1-2.3-5.4"/><path stroke="currentColor" d="M18 3.6l-.6 3.4-3.4-.5"/><path stroke="currentColor" stroke-opacity=".42" d="M9 12a3 3 0 0 0 3 3"/>',
  mail: '<rect stroke="currentColor" x="3.5" y="6" width="17" height="12.5" rx="3.5"/><path stroke="currentColor" stroke-opacity=".42" d="M3.5 10h17"/><path stroke="currentColor" d="M14.5 14.5h2.5"/>',
  pin: '<path stroke="currentColor" d="M12 20s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z"/><circle stroke="currentColor" stroke-opacity=".42" cx="12" cy="10" r="2.2"/>',
  image: '<path stroke="currentColor" stroke-opacity=".42" d="M7.5 4.5H17a3.5 3.5 0 0 1 3.5 3.5v8"/><rect stroke="currentColor" x="3.5" y="7.5" width="14" height="12.5" rx="3.5"/><path stroke="currentColor" d="M4.2 17.4 8 13.8l2.7 2.4 2.2-1.8 4 3.4"/><circle stroke="currentColor" stroke-opacity=".42" cx="13.3" cy="11" r="1.2"/>',
  emoji: '<path stroke="currentColor" stroke-opacity=".42" d="M7 4.5h10A3.5 3.5 0 0 1 20.5 8v6a3.5 3.5 0 0 1-3.5 3.5h-2.6L12 20l-2.4-2.5H7A3.5 3.5 0 0 1 3.5 14V8A3.5 3.5 0 0 1 7 4.5z"/><path stroke="currentColor" d="M8.6 11.4a4 4 0 0 0 6.8 0"/>',
  send: '<path fill="currentColor" stroke="currentColor" d="M21.2 3.2 2.8 11.2l5.6 2.4z"/><path fill="currentColor" stroke="currentColor" d="M21.2 3.2 10.6 14.4l7.6 4.4z"/><path fill="currentColor" stroke="currentColor" d="M10.6 14.4v6.2l3.4-4.2z"/>',
  grid: '<rect stroke="currentColor" x="4" y="4" width="7" height="7" rx="2.2"/><rect stroke="currentColor" stroke-opacity=".42" x="13" y="4" width="7" height="7" rx="2.2"/><rect stroke="currentColor" stroke-opacity=".42" x="4" y="13" width="7" height="7" rx="2.2"/><path stroke="currentColor" d="M16.5 13.5v6M13.5 16.5h6"/>',
};
// little "+" sparkle each larger icon carries (top-right), as in the reference set
const ACCENT = '<path class="acc" d="M20.5 2.6v3.4M18.8 4.3h3.4"/>';
const NO_ACCENT = new Set(['reply', 'search', 'back', 'chev', 'plus', 'close', 'check', 'up', 'down', 'more', 'menu']);
let defsReady = false;
function ensureDefs() {
  if (defsReady) return; defsReady = true;
  const d = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  d.setAttribute('width', '0'); d.setAttribute('height', '0'); d.setAttribute('aria-hidden', 'true'); d.style.position = 'absolute';
  d.innerHTML = '<defs><linearGradient id="icg" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><stop offset="0" stop-color="#0c0c0e"/><stop offset="1" stop-color="#8a8a92"/></linearGradient>'
    + '<linearGradient id="icgw" gradientUnits="userSpaceOnUse" x1="3" y1="3" x2="21" y2="21"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9b9c1"/></linearGradient></defs>';
  document.body.prepend(d);
}

import GI from './glass-icons.js';
let giN = 0;
// colour themes for glass icons: back shape gradient (b1→b2) + frosted front (f1→f2)
export const ICON_TINTS = {
  silver: ['月银', '#c9ccd3', '#6e727c', '#ffffffcc', '#e6e8ecaa'],
  graphite: ['石墨', '#575757', '#151515', '#E3E3E599', '#BBBBC099'],
  mist: ['雾蓝', '#9fb4cc', '#3f5670', '#f1f5fa cc'.replace(' ', ''), '#cfd9e5aa'],
  rose: ['烟粉', '#d9b3b8', '#7d4f57', '#fbf2f3cc', '#ead3d6aa'],
  moss: ['苔绿', '#a9b8a0', '#4b5a44', '#f3f6f1cc', '#d5ddd0aa'],
  amber: ['琥珀', '#d8bf94', '#7a5a2c', '#fbf6edcc', '#ebdcc2aa'],
};
export function setIconTint(k, custom) {
  const t = ICON_TINTS[k] || (custom ? ['', custom, shade(custom, -.55), '#ffffffcc', '#eeeeeeaa'] : ICON_TINTS.silver);
  const r = document.documentElement.style;
  r.setProperty('--nc-gradient-1-color-1', t[1]); r.setProperty('--nc-gradient-1-color-2', t[2]);
  r.setProperty('--nc-gradient-2-color-1', t[3]); r.setProperty('--nc-gradient-2-color-2', t[4]);
}
function shade(hex, f) { const n = parseInt(hex.slice(1, 7), 16); const c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)); return '#' + c.map(v => v.toString(16).padStart(2, '0')).join(''); }
const LINE_ONLY = new Set(['reply', 'search', 'back', 'chev', 'plus', 'close', 'check', 'up', 'down', 'more', 'menu', 'send']);
export function icon(name, size = 22) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('width', size); s.setAttribute('height', size);
  if (DI[name] && localStorage.getItem('eveIconStyle') !== 'glass') { s.setAttribute('class', 'i di'); s.innerHTML = DI[name]; return s; }
  if (GI[name] && !LINE_ONLY.has(name)) { s.setAttribute('class', 'i gi'); s.innerHTML = GI[name]; return s; }
  ensureDefs();
  s.innerHTML = (P[name] || '') + (size >= 20 && !NO_ACCENT.has(name) ? ACCENT : ''); return s;
}

export function toast(msg, ms = 2200) {
  const t = h('div.toast', {}, msg); document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

// bottom sheet; content: Node; returns {close}
// in-app banner: a glass card drops from the top; tap opens the chat, swipe up or wait to dismiss
let bannerEl = null;
export function banner({ avatar = '', name = '', text = '', onTap } = {}) {
  bannerEl && bannerEl.kill();
  const t = h('p', {}, text);
  const el = h('div.banner.glass', {}, avatar ? h('span.bn-av', { style: { backgroundImage: `url(${avatar})` } }) : h('span.bn-av'), h('div.bn-x', {}, h('b', {}, name), t));
  let dead = false, tm = 0, y0 = null;
  const kill = () => { if (dead) return; dead = true; clearTimeout(tm); el.classList.remove('show'); setTimeout(() => el.remove(), 380); if (bannerEl === api) bannerEl = null; };
  const arm = () => { clearTimeout(tm); tm = setTimeout(kill, 5000); };
  el.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => { if (y0 != null && y0 - e.changedTouches[0].clientY > 20) kill(); y0 = null; });
  el.onclick = () => { kill(); onTap && onTap(); };
  document.body.append(el); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show'))); arm();
  window.eveBeep?.('receive');
  const api = { kill, alive: () => !dead, set: v => { t.textContent = v; arm(); } };
  bannerEl = api; return api;
}
export function sheet(title, content, { actions } = {}) {
  const mask = h('div.mask');
  const box = h('div.sheet.glass', {}, h('div.grab'), title ? h('div.sheet-h', {}, h('b', {}, title)) : null, h('div.sheet-b', {}, content), actions ? h('div.sheet-a', {}, actions) : null);
  const wrap = h('div.sheet-wrap', {}, mask, box);
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('show')); window.eveBeep?.('sheetOpen');
  const close = () => { window.eveBeep?.('sheetClose'); wrap.classList.remove('show'); setTimeout(() => wrap.remove(), 320); };
  mask.onclick = close;
  let y0 = null; box.querySelector('.grab').addEventListener('pointerdown', e => { y0 = e.clientY; });
  addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 60) close(); y0 = null; }, { once: false });
  return { close, box };
}
export function confirmBox(text, okText = '确定', danger = false) {
  return new Promise(res => {
    const s = sheet(null, h('p.confirm-t', {}, text), {
      actions: [h('button.btn.ghost', { onclick: () => { s.close(); res(false); } }, '取消'),
        h('button.btn' + (danger ? '.danger' : '.dark'), { onclick: () => { s.close(); res(true); } }, okText)],
    });
  });
}

// form helpers
export function field(label, input, hint) { return h('label.field', {}, h('span.fl', {}, label), input, null); }
export const input = (v = '', ph = '', type = 'text') => h('input.in', { value: v, placeholder: ph, type });
export const area = (v = '', ph = '', rows = 4) => h('textarea.in', { placeholder: ph, rows, value: v });
export function toggle(on, onchange) {
  const t = h('button.tg' + (on ? '.on' : ''), { type: 'button', role: 'switch' }, h('i'));
  t.onclick = (e) => { e.preventDefault(); e.stopPropagation(); t.classList.toggle('on'); onchange && onchange(t.classList.contains('on')); };
  return t;
}
// iOS Safari only fires `change` reliably when the input is in the document
export function pickFile(accept) {
  return new Promise(res => {
    const i = h('input', { type: 'file', accept, style: { position: 'fixed', left: '-9999px', opacity: '0' } });
    document.body.append(i);
    let done = false;
    const finish = (f) => { if (done) return; done = true; res(f); setTimeout(() => i.remove(), 1000); };
    i.addEventListener('change', () => finish(i.files[0] || null));
    i.addEventListener('cancel', () => finish(null));
    i.click();
  });
}
export const pickImage = () => pickFile('image/*');
export function pickImages(max = 9) {
  return new Promise(res => {
    const i = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { position: 'fixed', left: '-9999px', opacity: '0' } });
    document.body.append(i); let done = false;
    const finish = f => { if (done) return; done = true; res(f); setTimeout(() => i.remove(), 1000); };
    i.addEventListener('change', () => finish([...i.files].slice(0, max))); i.addEventListener('cancel', () => finish([])); i.click();
  });
}
export async function shrinkImage(file, max = 640) {
  const im = new Image(); im.src = URL.createObjectURL(file);
  await new Promise((ok, bad) => { if (im.complete && im.naturalWidth) ok(); im.onload = ok; im.onerror = () => bad(new Error('图片读取失败，换一张试试')); });
  const s = Math.min(1, max / Math.max(im.width, im.height));
  const c = h('canvas', { width: Math.round(im.width * s), height: Math.round(im.height * s) });
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .88));
}

// ---- view stack ----
// A view is {title, render(el, params) -> optional cleanup, header?:false}
const stack = [];
let root, openDrawer = null;
export function initRouter(el, drawer) { root = el; openDrawer = drawer; }
export function current() { return stack[stack.length - 1]; }
export function push(view, params = {}, { replace = false, root: isRoot = false } = {}) {
  const page = h('section.view' + (isRoot ? '.root-view' : '') + (view.cls ? '.' + view.cls : ''), { 'data-v': view.id || '' });
  const head = view.header === false ? null : h('header.vh', {},
    isRoot ? h('button.vh-back.glass', { 'aria-label': '菜单', onclick: () => openDrawer && openDrawer() }, icon('menu'))
      : h('button.vh-back.glass', { 'aria-label': '返回', onclick: () => pop() }, icon('back')),
    h('div.vh-t', {}, h('b', {}, view.title || ''), view.sub ? h('small', {}, view.sub) : null),
    h('div.vh-r'));
  const body = h('div.vb');
  if (head) page.append(head);
  page.append(body);
  if (isRoot) { while (stack.length) { const s = stack.pop(); s.cleanup && s.cleanup(); s.el.remove(); } }
  const prev = current();
  root.append(page);
  const entry = { view, el: page, body, head, params };
  stack.push(entry);
  entry.cleanup = view.render(body, params, { head, page, entry });
  if (prev && !isRoot) {
    page.classList.add('enter');
    requestAnimationFrame(() => requestAnimationFrame(() => { page.classList.remove('enter'); prev.el.classList.add('under'); }));
    setTimeout(() => { prev.el.classList.add('hidden'); }, 380);
    if (replace) { stack.splice(stack.length - 2, 1); prev.cleanup && prev.cleanup(); setTimeout(() => prev.el.remove(), 400); }
  }
  enableEdgeSwipe(page);
  document.dispatchEvent(new CustomEvent('route', { detail: { depth: stack.length } }));
  return entry;
}
export function pop() {
  if (stack.length < 2) return;
  const top = stack.pop(); const prev = current();
  prev.el.classList.remove('hidden');
  requestAnimationFrame(() => { prev.el.classList.remove('under'); top.el.classList.add('leave'); });
  setTimeout(() => { top.cleanup && top.cleanup(); top.el.remove(); }, 360);
  prev.view.onResume && prev.view.onResume(prev.body, prev.params, prev);
  document.dispatchEvent(new CustomEvent('route', { detail: { depth: stack.length } }));
}
export const depth = () => stack.length;
function enableEdgeSwipe(page) {
  let sx = null, sy = 0, dx = 0;
  page.addEventListener('touchstart', e => { const t = e.touches[0]; if (t.clientX < 24 && stack.length > 1) { sx = t.clientX; sy = t.clientY; dx = 0; page.style.transition = 'none'; } }, { passive: true });
  page.addEventListener('touchmove', e => { if (sx == null) return; const t = e.touches[0]; dx = Math.max(0, t.clientX - sx); if (Math.abs(t.clientY - sy) > 60 && dx < 20) { sx = null; page.style.transform = ''; return; } page.style.transform = `translateX(${dx}px)`; }, { passive: true });
  page.addEventListener('touchend', () => { if (sx == null) return; page.style.transition = ''; page.style.transform = ''; if (dx > innerWidth * .3) pop(); sx = null; });
}

// adaptive ink: each icon picks dark or white gradient from the wallpaper luminance behind it
let lumFn = null, adaptT = 0;
export function setLumSource(fn) { lumFn = fn; scheduleAdapt(); }
export function scheduleAdapt() { clearTimeout(adaptT); adaptT = setTimeout(adaptIcons, 90); }
function adaptIcons() {
  if (!lumFn) return;
  // every page: its text follows the wallpaper behind it (average over the visible page)
  for (const v of document.querySelectorAll('.view .vb')) {
    const r = v.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    let l = 0, n = 0; for (let y = 1; y <= 5; y++) for (let x = 1; x <= 3; x++) { l += lumFn(r.left + r.width * x / 4, Math.max(0, r.top) + (Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) * y / 6); n++; }
    const dark = l / n < 0.48; v.classList.toggle('ink-light', dark); v.classList.toggle('ink-dark', !dark);
  }
  for (const e of document.querySelectorAll('.glass:not(.dock):not(.drawer):not(.sheet), .section-t, .vh-t, .fd .lb, .empty, .stat, .ph-name, .mf-cap, .memcats, .mf-nav')) {
    const r = e.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    const dark = lumFn(r.left + r.width / 2, r.top + Math.min(r.height / 2, 40)) < 0.48;
    e.classList.toggle('ink-light', dark); e.classList.toggle('ink-dark', !dark);
  }
  for (const s of document.querySelectorAll('svg.i')) {
    if (s.closest('.btn.dark,.send,.m.me,.tg,.toast')) { s.classList.remove('on-dark'); continue; }
    const r = s.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    s.classList.toggle('on-dark', lumFn(r.left + r.width / 2, r.top + r.height / 2) < 0.48);
  }
}
