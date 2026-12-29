import { initGlass, setParams, setWallpaper, lumAt } from './glass.js';
import { initRouter, push, depth, h, icon } from './ui.js';
import { ensureDefaults, kvGet } from './store.js';
import { get } from './db.js';
import Persona from './views/persona.js';
import { ChatTab } from './views/chat.js';
import Masks from './views/masks.js';
import { WorldbookList, SettingsHome, MaskEdit, GlassTuner, BackupView } from './views/settings.js';
import { CharEdit } from './views/character.js';
import { startLetters } from './views/letters.js';
import { h as hh, sheet } from './ui.js';
import { blobUrl } from './db.js';

const TABS = [
  { id: 'persona', label: '人设', view: Persona, icon: 'user' },
  { id: 'world', label: '世界', view: { ...WorldbookList, title: '世界', sub: 'world book' }, icon: 'book' },
  { id: 'chat', label: '聊天', view: ChatTab, icon: 'chat' },
  { id: 'masks', label: '面具', view: Masks, icon: 'mask' },
  { id: 'settings', label: '设置', view: SettingsHome, icon: 'gear' },
];
const START = 2;

const VERSION = 'v46';
async function boot() {
  const splash = runSplash();
  const upd = watchUpdates(splash);
  splash.set(8, '点亮玻璃');
  initGlass(document.getElementById('bgc'), document.getElementById('glc'));
  splash.set(18, '打开本机数据'); await ensureDefaults(); startLetters(); import('./auto.js').then(m => m.startAuto()).catch(() => {});
  splash.set(30, '读取设置'); setParams(await kvGet('glass', {}));
  splash.set(42, '铺壁纸'); const wp = await kvGet('wallpaper'); if (wp) { const b = await get('blobs', wp); if (b) await setWallpaper(b.url || b.blob); }
  splash.set(55, '加载字体'); try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]); } catch {}
  splash.set(68, '准备界面');
  initRouter(document.getElementById('root'), openDrawer);
  { const B = (await kvGet('beauty')) || {}; const st = await import('./views/settings.js'); if (B.look) st.applyLook(B.look); st.applyStyles(B); if (B.icon) st.applyIconSize(B.icon);
    import('./sound.js').then(m => m.loadSound()).catch(() => {});
    if (B.lock || B.pin) lockScreen(B); }
  { const ui = await import('./ui.js'); ui.setLumSource(lumAt);
    new MutationObserver(ui.scheduleAdapt).observe(document.body, { childList: true, subtree: true });
    addEventListener('scroll', ui.scheduleAdapt, true); addEventListener('eve-bg', ui.scheduleAdapt); addEventListener('resize', ui.scheduleAdapt); }
  splash.set(82, '摆好桌面'); buildDock();
  splash.set(92, '打开聊天'); go(START);
  await upd.settle();
  splash.done();
}

// real update progress: the service worker precaches every file of a new version and reports each one;
// shown on the splash while it is up, otherwise as a small glass pill at the top
function watchUpdates(splash) {
  let busy = false, finish = null; const settled = new Promise(r => { finish = r; });
  let pill = null;
  const showPill = (txt, pct) => {
    if (!pill) { pill = h('div.upd-pill.glass', {}, h('span'), h('i', {}, h('b'))); document.body.append(pill); requestAnimationFrame(() => pill.classList.add('show')); }
    pill.firstChild.textContent = txt; pill.querySelector('b').style.width = pct + '%';
  };
  const hidePill = () => { if (!pill) return; const p = pill; pill = null; setTimeout(() => { p.classList.remove('show'); setTimeout(() => p.remove(), 400); }, 1400); };
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.addEventListener('message', e => {
      const d = e.data || {};
      if (d.type === 'upd') {
        busy = d.done < d.total; const pct = Math.round(d.done / Math.max(1, d.total) * 100);
        if (splash.alive()) splash.update(pct, `更新到 ${d.v} · ${d.done}/${d.total}`); else showPill(`正在更新 ${d.v} · ${pct}%`, pct);
        if (!busy) { if (!splash.alive()) showPill(`已更新到 ${d.v}`, 100), hidePill(); finish(); }
      } else if (d.type === 'ready') { busy = false; finish(); }
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(r => r.update()).then(() => { setTimeout(() => { if (!busy) finish(); }, 600); }).catch(() => finish());
  } else finish();
  return { settle: () => Promise.race([settled, new Promise(r => setTimeout(r, 9000))]) };
}

let activeTab = START, dockApi;

// left drawer (layout after the user's ref IMG_2683): you · current character card + all chats · part list · footer bar
async function openDrawer() {
  const st = await import('./store.js');
  const m = await kvGet('mask', {});
  const meAv = hh('div.dw-me-av'); const u = m.avatar ? await blobUrl(m.avatar) : ''; if (u) meAv.style.backgroundImage = `url(${u})`; else meAv.textContent = (m.name || '我').slice(0, 1);
  const cs = await st.chars(); const cur = await st.activeChar();
  const mask = hh('div.mask');
  const later = fn => () => { close(); setTimeout(fn, 200); };
  const rb = (ic, label, fn) => hh('button.dw-rb', { 'aria-label': label, onclick: later(fn) }, icon(ic, 20));
  const when = t => { if (!t) return ''; const d = new Date(t), n = new Date(); const hm = d.toTimeString().slice(0, 5);
    if (d.toDateString() === n.toDateString()) return hm; const y = new Date(n - 864e5); if (d.toDateString() === y.toDateString()) return 'Yesterday ' + hm;
    return (d.getMonth() + 1) + '/' + d.getDate(); };
  const rows = await Promise.all(cs.map(async c => {
    const ms = (await st.messages(c.id)).filter(x => x.kind !== 'sys'); const last = ms[ms.length - 1];
    const av = hh('div.dw-av'); const au = await st.avatarUrl(c); if (au) av.style.backgroundImage = `url(${au})`; else av.textContent = (c.name || '·').slice(0, 1);
    const prev = last ? (last.kind === 'ticket' ? '[转账]' : String(last.content).split(/\s*\/\/\s*/)[0].replace(/\n/g, ' ')) : '';
    return hh('button.dw-row' + (cur && cur.id === c.id ? '.on' : ''), { onclick: later(async () => { await st.setActive(c.id); go(2); }) },
      av, hh('div.dw-t', {}, hh('div.dw-l1', {}, hh('b', {}, c.name || '未命名'), hh('time', {}, when(last?.at))), prev ? hh('span', {}, prev) : null));
  }));
  const coverU = cur ? (cur.cover ? await blobUrl(cur.cover) : await st.avatarUrl(cur)) : '';
  const cover = hh('div.dw-cover', {}, hh('span.dw-pill', {}, '当前'), hh('b', {}, cur?.enName || cur?.name || 'eve'), cur ? hh('small', {}, cur.subtitle || cur.name) : null);
  if (coverU) cover.style.backgroundImage = `linear-gradient(180deg,rgba(0,0,0,0) 30%,rgba(0,0,0,.55)),url(${coverU})`;
  const part = (ic, t, fn) => hh('button.dw-part', { onclick: later(fn) }, hh('span.dw-pi', {}, icon(ic, 20)), t);
  const d = hh('aside.drawer.glass', {},
    hh('div.dw-head', {}, meAv, hh('div.dw-who', {}, hh('b', {}, m.name || '还没有名字'), m.cap2 ? hh('small', {}, m.cap2) : null),
      rb('image', '美化', () => push(GlassTuner)), rb('box', '备份与存储', () => push(BackupView))),
    hh('div.dw-scroll', {},
      hh('div.dw-card', {}, cover, ...rows),
      hh('div.dw-lab', {}, hh('span', {}, '· PART'), hh('span', {}, String(cs.length))),
      hh('div.dw-card.dw-parts', {}, part('plus', '新建角色', () => push(CharEdit, {})))),
    hh('div.dw-foot', {}, hh('span', {}, '· eve'), hh('i', {}, 'always here')));
  const wrap = hh('div.drawer-wrap', {}, mask, d);
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  function close() { wrap.classList.remove('show'); setTimeout(() => wrap.remove(), 420); }
  mask.onclick = close;
  let x0 = null; d.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  d.addEventListener('touchend', e => { if (x0 != null && e.changedTouches[0].clientX - x0 < -50) close(); x0 = null; });
}
export function go(i) { activeTab = i; push(TABS[i].view, {}, { root: true }); dockApi && dockApi.set(i); }
window.__eveGo = (id) => go(TABS.findIndex(t => t.id === id));

function buildDock() {
  const BEND = 14; // px the bar's ends dip below its middle
  const dock = h('nav.dock.glass', { id: 'dock', 'data-bend': BEND }, h('span.sel'));
  const tabs = TABS.map((t, i) => {
    const b = t.id === 'chat' ? h('button.mid', { 'aria-label': t.label }, h('span.dav')) : h('button', { 'aria-label': t.label }, icon(t.icon, 24));
    dock.append(b); return b;
  });
  // center tab shows who you're talking to
  const dav = dock.querySelector('.dav');
  const paintAv = async () => {
    const { activeChar, avatarUrl } = await import('./store.js');
    const c = await activeChar(); const u = c ? await avatarUrl(c) : '';
    dav.style.backgroundImage = u ? `url(${u})` : ''; dav.textContent = u ? '' : (c?.name || 'e').slice(0, 1);
  };
  paintAv(); document.addEventListener('route', paintAv);
  // custom dock icons from 美化 (kv appIcons 'dock:<tab>')
  const paintIc = async () => { const map = (await kvGet('appIcons', {})) || {};
    for (const [i, t] of TABS.entries()) { if (t.id === 'chat') continue; const id = map['dock:' + t.id];
      const u = id ? await blobUrl(id).catch(() => '') : ''; tabs[i].replaceChildren(u ? h('span.dock-ic', { style: { backgroundImage: `url(${u})` } }) : icon(t.icon, 24)); } };
  paintIc(); window.__evePaintDock = paintIc; document.addEventListener('route', paintIc);
  tabs.forEach((b, i) => { const t = (i + .5) / tabs.length * 2 - 1; b.style.setProperty('--dy', (BEND * t * t).toFixed(1) + 'px'); });
  const cap = h('div.cap.glass.off');
  document.body.append(dock, cap);
  const sel = dock.querySelector('.sel');
  let active = START, x = 0, vx = 0, target = 0, lift = 0, liftT = 0, liftV = 0, stretch = 0, dragging = false, lastPX = 0, lastT = 0, landTimer = null, downAt = 0, moved = 0;
  const geo = () => { const d = dock.getBoundingClientRect(); const pad = 4, slot = (d.width - pad * 2) / tabs.length; return { d, pad, slot, centers: tabs.map((_, i) => d.left + pad + slot * (i + .5)) }; };
  const nearest = px => { const g = geo(); let b = 0, bd = 1e9; g.centers.forEach((c, i) => { const dd = Math.abs(c - px); if (dd < bd) { bd = dd; b = i; } }); return b; };
  const mark = i => tabs.forEach((t, k) => t.classList.toggle('on', k === i));
  dockApi = { set(i) { active = i; mark(i); const g = geo(); if (!dragging) { target = g.centers[i]; if (!x) x = target; } } };
  addEventListener('resize', () => { const g = geo(); x = target = g.centers[active]; });
  dock.addEventListener('pointerdown', e => {
    const g = geo(); clearTimeout(landTimer); dragging = true; downAt = performance.now(); moved = 0;
    lastPX = e.clientX; lastT = downAt; const i = nearest(e.clientX);
    target = i === active ? e.clientX : g.centers[i]; liftT = 1; dock.setPointerCapture(e.pointerId);
  });
  dock.addEventListener('pointermove', e => {
    if (!dragging) return; const now = performance.now(), dt = Math.max(1, now - lastT); const g = geo();
    moved += Math.abs(e.clientX - lastPX);
    target = Math.min(Math.max(e.clientX, g.d.left + g.slot * .5), g.d.right - g.slot * .5);
    const v = (e.clientX - lastPX) / dt * 1000; lastPX = e.clientX; lastT = now;
    stretch += (Math.min(.15, Math.abs(v) / 800 * .15) - stretch) * .35;
  });
  const up = () => {
    if (!dragging) return; dragging = false;
    const i = nearest(target); target = geo().centers[i];
    if (i !== activeTab) go(i); else { mark(i); }
    const held = performance.now() - downAt; landTimer = setTimeout(() => { liftT = 0; }, Math.max(0, 120 - held) + 160);
  };
  dock.addEventListener('pointerup', up); dock.addEventListener('pointercancel', up);
  // backgrounding mid-press never sends pointerup: drop the lifted capsule back into place
  const settle = () => { dragging = false; liftT = 0; lift = 0; liftV = 0; stretch = 0; vx = 0; target = x = geo().centers[active]; };
  document.addEventListener('visibilitychange', settle); addEventListener('pageshow', settle); addEventListener('blur', settle);
  document.addEventListener('route', e => dock.classList.toggle('away', e.detail.depth > 1));
  let prev = performance.now();
  (function step(now) {
    const dt = Math.min(.033, (now - prev) / 1000); prev = now;
    const k = dragging ? 520 : 260, c = dragging ? 44 : 26;
    vx += (k * (target - x) - c * vx) * dt; x += vx * dt;
    const kl = liftT ? 900 : 700, cl = liftT ? 48 : 46; liftV += (kl * (liftT - lift) - cl * liftV) * dt; lift += liftV * dt;
    if (!dragging) stretch += (Math.min(.15, Math.abs(vx) / 800 * .15) - stretch) * .25;
    const g = geo(), u = Math.max(0, Math.min(1.15, lift));
    const restW = g.slot, restH = 62 - 8;
    const w = (restW + 18 * u) * (1 + stretch * u);
    const hh = (restH + (62 + 14 - restH) * u) * (1 - 1.4 * stretch * u);
    sel.style.width = restW + 'px'; const tt = Math.max(-1, Math.min(1, (x - g.d.left - g.d.width / 2) / (g.d.width / 2))); const dy = BEND * tt * tt; const ang = Math.atan(2 * BEND * tt / (g.d.width / 2));
    sel.style.transform = `translate(${x - g.d.left - 4 - restW / 2}px,${dy}px) rotate(${ang}rad)`; sel.style.opacity = u > .25 ? 0 : 1;
    const away = dock.classList.contains('away') || dock.classList.contains('hid');
    if (u > .02 && !away) { cap.classList.remove('off'); cap.style.width = w + 'px'; cap.style.height = hh + 'px'; cap.style.transform = `translate(${x - w / 2}px,${g.d.top + 35 + dy - hh / 2}px) rotate(${ang}rad)`; cap.dataset.rot = ang.toFixed(4); }
    else cap.classList.add('off');
    tabs.forEach((t, i) => t.classList.toggle('mag', u > .4 && Math.abs(g.centers[i] - x) < g.slot * .5));
    requestAnimationFrame(step);
  })(prev);
}

function runSplash() {
  const el = document.getElementById('splash');
  if (localStorage.getItem('eveSplash') === 'dark') el.classList.add('dark');
  const cv = el.querySelector('canvas'), cx = cv.getContext('2d');
  const pct = el.querySelector('.sp-pct'), bar = el.querySelector('.sp-line i');
  let p = 0, target = 0, ready = false, raf, alive = true, upd = null; const t0 = performance.now();
  const label = el.querySelector('.sp-bar span');
  kvGet('splashName', '').then(n => { if (n) el.querySelector('.sp-name').textContent = n; }).catch(() => {});
  requestAnimationFrame(() => el.classList.add('in'));
  // 记忆星图: paper + grain, a star-chart dial with annotations, and an ink butterfly that gathers from scattered dust as loading rises
  const DPR = Math.min(devicePixelRatio, 2);
  const grain = document.createElement('canvas'); grain.width = grain.height = 180;
  { const g = grain.getContext('2d'), d = g.createImageData(180, 180); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 9; } g.putImageData(d, 0, 0); }
  let grainPat = null;
  // ink butterfly: two wing ellipses per side (outline dense, interior sparse), a body line and antennae
  const N = 1100, P = [];
  const WING = [[.95, -.6, 1.05, .72, -.55], [.62, .5, .62, .48, .55]];
  const dot = (x, y) => P.push({ x, y, sx: Math.random(), sy: Math.random(), d: Math.random(), s: Math.random() < .12 ? 1.6 : .9, bit: Math.random() < .5 });
  for (let i = 0; i < N - 90; i++) {
    const [cx0, cy0, rx, ry, rot] = WING[Math.random() < .6 ? 0 : 1], side = i % 2 ? 1 : -1, a = Math.random() * Math.PI * 2;
    const k = Math.random() < .55 ? .96 + Math.random() * .06 : Math.sqrt(Math.random()) * .92;
    const ex = Math.cos(a) * rx * k, ey = Math.sin(a) * ry * k;
    dot(side * (cx0 + ex * Math.cos(rot) - ey * Math.sin(rot)), cy0 + ex * Math.sin(rot) + ey * Math.cos(rot));
  }
  for (let i = 0; i < 50; i++) dot((Math.random() - .5) * .06, -.75 + i / 50 * 1.6);
  for (let i = 0; i < 40; i++) { const u = (i % 20) / 20, sd = i < 20 ? 1 : -1; dot(sd * (.05 + u * .45), -.8 - u * .7 + u * u * .25); }
  const LAB = [['记忆', 'MEMORY', -2.2], ['心声', 'INNER VOICE', -1.85], ['世界', 'WORLD', -.95], ['面具', 'MASK', 1.0], ['日记', 'DIARY', 2.15], ['梦境', 'DREAM', 2.5]];
  const ease = v => v < .5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
  let gather = 0;
  function draw(now) {
    const W = innerWidth, H = innerHeight;
    if (cv.width !== W * DPR) { cv.width = W * DPR; cv.height = H * DPR; grainPat = null; }
    cx.setTransform(DPR, 0, 0, DPR, 0, 0); cx.clearRect(0, 0, W, H);
    const t = (now - t0) / 1000, R = Math.min(W * .36, H * .21), ox = W / 2, oy = H * .42;
    const ink = a => `rgba(20,20,24,${a})`;
    // axes
    cx.lineWidth = .6; cx.strokeStyle = ink(.12);
    cx.beginPath(); cx.moveTo(ox, oy - R * 1.9); cx.lineTo(ox, oy + R * 1.7); cx.moveTo(ox - R * 1.35, oy); cx.lineTo(ox + R * 1.35, oy); cx.stroke();
    // dial: outer ring, compass ticks, inner dashed orbit, a slow arc
    cx.strokeStyle = ink(.16); cx.beginPath(); cx.arc(ox, oy, R, 0, Math.PI * 2); cx.stroke();
    cx.setLineDash([2, 4]); cx.strokeStyle = ink(.14); cx.beginPath(); cx.arc(ox, oy, R * .64, 0, Math.PI * 2); cx.stroke(); cx.setLineDash([]);
    for (let i = 0; i < 144; i++) {
      const a = i / 144 * Math.PI * 2 - Math.PI / 2, l = i % 36 === 0 ? 12 : i % 6 === 0 ? 6 : 3, lit = i / 144 <= p / 100;
      cx.strokeStyle = ink(lit ? .5 : .12); cx.beginPath(); cx.moveTo(ox + Math.cos(a) * R, oy + Math.sin(a) * R); cx.lineTo(ox + Math.cos(a) * (R + l), oy + Math.sin(a) * (R + l)); cx.stroke();
    }
    cx.strokeStyle = ink(.32); cx.lineWidth = 1; cx.beginPath(); cx.arc(ox, oy, R * 1.12, -Math.PI / 2 + t * .25, -Math.PI / 2 + t * .25 + .9); cx.stroke(); cx.lineWidth = .6;
    // compass needle swings toward north and settles as loading completes
    const na = Math.sin(t * 1.3) * .5 * (1 - p / 100) + Math.PI * 1.5;
    cx.strokeStyle = ink(.45); cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(na) * R * .92, oy + Math.sin(na) * R * .92); cx.stroke();
    cx.fillStyle = ink(.8); cx.beginPath(); cx.arc(ox + Math.cos(na) * R * .92, oy + Math.sin(na) * R * .92, 2, 0, 7); cx.fill();
    // moons on the axis
    cx.fillStyle = ink(.85); cx.beginPath(); cx.arc(ox, oy - R * 1.5, 5, 0, 7); cx.fill();
    cx.strokeStyle = ink(.5); cx.beginPath(); cx.arc(ox, oy + R * 1.38, 5, 0, 7); cx.stroke();
    // annotations: leader line + serif CN + small caps EN, fading in one by one
    LAB.forEach(([cn, en, a], i) => {
      const al = Math.max(0, Math.min(1, (t - .25 - i * .16) / .6)); if (!al) return;
      const x1 = ox + Math.cos(a) * R * 1.02, y1 = oy + Math.sin(a) * R * 1.02, x2 = ox + Math.cos(a) * R * 1.14, y2 = oy + Math.sin(a) * R * 1.14, right = Math.cos(a) >= 0;
      cx.globalAlpha = al; cx.strokeStyle = ink(.35); cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.lineTo(x2 + (right ? 14 : -14), y2); cx.stroke();
      cx.fillStyle = ink(.85); cx.beginPath(); cx.arc(x1, y1, 1.6, 0, 7); cx.fill();
      cx.textAlign = right ? 'left' : 'right'; const tx = x2 + (right ? 18 : -18);
      cx.font = '500 12px EveSerif, serif'; cx.fillStyle = ink(.82); cx.fillText(cn, tx, y2 + 1);
      cx.font = '9px York, serif'; cx.fillStyle = ink(.5); cx.fillText(en, tx, y2 + 13); cx.globalAlpha = 1;
    });
    // header
    cx.textAlign = 'center'; cx.font = '9px York, serif'; cx.fillStyle = ink(.6); cx.fillText('M E M O R Y   A T L A S', ox, oy - R * 1.95 - 16);
    cx.font = '500 11px EveSerif, serif'; cx.fillStyle = ink(.5); cx.fillText('记 忆 星 图', ox, oy - R * 1.95);
    // butterfly: scattered binary dust gathers into wings; wings breathe once whole
    gather += ((ready ? 1 : Math.min(.55, p / 160 + t / 12)) - gather) * .035; const gE = ease(gather), flap = .78 + .22 * Math.cos(t * 2.4) * gE;
    const S = R * .42;
    for (const q of P) {
      const lag = Math.max(0, Math.min(1, gE * 1.25 - q.d * .25));
      const tx = ox + q.x * S * flap, ty = oy + q.y * S;
      const fx = q.sx * W + Math.sin(t * .7 + q.d * 9) * 12, fy = q.sy * H + Math.cos(t * .6 + q.d * 7) * 12;
      const x = fx + (tx - fx) * lag, y = fy + (ty - fy) * lag;
      if (lag < .6) { cx.globalAlpha = .08 + .25 * lag; cx.fillStyle = ink(1); cx.font = '6px ui-monospace, monospace'; cx.fillText(q.bit ? '1' : '0', x, y); }
      else { cx.globalAlpha = .35 + .5 * lag; cx.fillStyle = ink(1); cx.fillRect(x, y, q.s, q.s); }
    }
    cx.globalAlpha = 1;
    // möbius loop under the dial
    cx.strokeStyle = ink(.4); cx.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2, d = 1 + Math.sin(a) ** 2; const x = ox + 11 * Math.cos(a) / d, y = oy + R * 1.62 + 11 * Math.sin(a) * Math.cos(a) / d; i ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.stroke();
    // paper grain
    if (!grainPat) grainPat = cx.createPattern(grain, 'repeat');
    cx.fillStyle = grainPat; cx.fillRect(0, 0, W, H);
    const goal = ready ? 100 : target;
    p += (goal - p) * .14;
    pct.textContent = Math.round(p) + '%'; bar.style.width = p + '%';
    raf = requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return { alive: () => alive, set(v, txt) { target = Math.max(target, v); if (txt && !upd) label.textContent = '// ' + txt; },
    update(pct, txt) { upd = true; target = Math.max(target, pct); label.textContent = '// ' + txt; },
    done() {
    const wait = Math.max(0, 900 - (performance.now() - t0)); if (!upd) label.textContent = '// ready · ' + VERSION;
    // stays after loading; any tap enters (no prompt shown)
    setTimeout(() => { ready = true; setTimeout(() => { pct.textContent = '100%'; bar.style.width = '100%'; el.classList.add('done');
      const enter = () => { el.removeEventListener('pointerdown', enter); el.classList.add('out'); setTimeout(() => { alive = false; cancelAnimationFrame(raf); el.remove(); }, 800); };
      el.addEventListener('pointerdown', enter); }, 450); }, wait);
  } };
}

// 锁屏 (after lover): wallpaper, date, time, one line; four-digit code if set; swipe up / tap to open
async function lockScreen(B) {
  const wp = await kvGet('lockWallpaper'); const u = wp ? await blobUrl(wp) : '';
  const now = () => new Date();
  const t = h('b'), d = h('small'); const tick = () => { const n = now(); t.textContent = n.toTimeString().slice(0, 5); d.textContent = `${n.getMonth() + 1}月${n.getDate()}日 周${'日一二三四五六'[n.getDay()]}`; }; tick(); const iv = setInterval(tick, 10000);
  const el = h('div.lock', { style: u ? { backgroundImage: `url(${u})` } : {} }, h('div.lock-top', {}, d, t, B.lockLine ? h('span', {}, B.lockLine) : null));
  let code = ''; const dots = h('div.lock-dots', {}, ...[0, 1, 2, 3].map(() => h('i')));
  const unlock = () => { clearInterval(iv); el.classList.add('out'); setTimeout(() => el.remove(), 500); };
  if (B.pin) {
    const pad = h('div.lock-pad', {}, ...[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map(k => k === '' ? h('span') : h('button.glass', { onclick: () => {
      if (k === '⌫') code = code.slice(0, -1); else if (code.length < 4) code += k;
      [...dots.children].forEach((x, i) => x.classList.toggle('on', i < code.length));
      if (code.length === 4) { if (code === B.pin) unlock(); else { dots.classList.add('shake'); try { navigator.vibrate?.(30); } catch {} setTimeout(() => { code = ''; dots.classList.remove('shake'); [...dots.children].forEach(x => x.classList.remove('on')); }, 420); } }
    } }, String(k))));
    el.append(h('div.lock-in', {}, dots, pad));
  } else {
    el.append(h('div.lock-hint', {}, h('i')));
    let y0 = null; el.addEventListener('pointerdown', e => { y0 = e.clientY; }); el.addEventListener('pointerup', e => { if (y0 != null && (y0 - e.clientY > 40 || Math.abs(y0 - e.clientY) < 6)) unlock(); y0 = null; });
  }
  document.body.append(el);
}

boot().catch(e => { console.error(e); document.body.append(h('div.toast.show', {}, '启动失败：' + e.message)); });
