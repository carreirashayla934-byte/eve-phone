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
  back: '<path d="M15 5l-7 7 7 7"/>', chev: '<path d="M9 5l7 7-7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>',
  tune: '<path d="M5 6h9M18 6h1M5 12h3M12 12h7M5 18h11M20 18h-1"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1.2-3.6 3.8-5.4 7-5.4s5.8 1.8 7 5.4"/>',
  doc: '<path d="M6 4h9l3 3v13H6z"/><path d="M9 11h6M9 15h4"/>',
  book: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>',
  spark: '<path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z"/>',
  mask: '<path d="M5 9c0-3 3-5 7-5s7 2 7 5c0 5-3.5 9-7 11-3.5-2-7-6-7-11z"/><path d="M9 10.5h.01M15 10.5h.01"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4 3v-3a2 2 0 0 1-2-2z"/>',
  orbit: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  send: '<path d="M14.5 21.7a.5.5 0 0 0 .9 0l6.5-19a.5.5 0 0 0-.6-.6l-19 6.5a.5.5 0 0 0 0 .9l7.9 3.2a2 2 0 0 1 1.1 1.1z"/>',
  wave: '<path d="M2 10v3M6 6v11M10 3v18M14 8v7M18 5v13M22 10v3"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  diary: '<path d="M6 3.5h10.5A1.5 1.5 0 0 1 18 5v15.5H7.5A1.5 1.5 0 0 1 6 19z"/><path d="M6 17.5h12M9.5 7.5h5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  regex: '<path d="M8 4c-2 2-3 5-3 8s1 6 3 8M16 4c2 2 3 5 3 8s-1 6-3 8"/><path d="M10 9l4 6M14 9l-4 6"/>',
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  phone: '<path d="M6 3.5h3l1.5 4.5-2 1.5a12 12 0 0 0 6 6l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5.5a2 2 0 0 1 2-2z"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0-5 5L4 17v3h3l5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
  pen: '<path d="M15 4l5 5-11 11H4v-5z"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
};
export function icon(name, size = 22) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.innerHTML = P[name] || ''; return s;
}

export function toast(msg, ms = 2200) {
  const t = h('div.toast', {}, msg); document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

// bottom sheet; content: Node; returns {close}
export function sheet(title, content, { actions } = {}) {
  const mask = h('div.mask');
  const box = h('div.sheet.glass', {}, h('div.grab'), title ? h('div.sheet-h', {}, h('b', {}, title)) : null, h('div.sheet-b', {}, content), actions ? h('div.sheet-a', {}, actions) : null);
  const wrap = h('div.sheet-wrap', {}, mask, box);
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  const close = () => { wrap.classList.remove('show'); setTimeout(() => wrap.remove(), 320); };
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
export function field(label, input, hint) { return h('label.field', {}, h('span.fl', {}, label), input, hint ? h('span.fh', {}, hint) : null); }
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
