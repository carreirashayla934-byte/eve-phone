import { initGlass, setParams, setWallpaper, lumAt, beforeFrame } from './glass.js';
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

const VERSION = 'v148';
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
  import('./music-float.js').then(m => m.initMusicFloat(async () => { const [{ push: ps }, M] = await Promise.all([import('./ui.js'), import('./views/music.js')]); ps(M.default); })).catch(() => {});
  setTimeout(() => import('./storage.js').then(x => x.upkeep()).catch(() => {}), 20000);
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
        if (!busy && !updating) { if (!splash.alive()) showPill(`已更新到 ${d.v}`, 100), hidePill(); finish(); }
      } else if (d.type === 'ready') {
        // the page came up on an older copy than the worker now holds: reopen on the new one before anyone can enter
        if (d.v && d.v !== VERSION && splash.alive() && sessionStorage.getItem('eveReloaded') !== '1') { updating = busy = true; sessionStorage.setItem('eveReloaded', '1'); splash.update(100, '更新好了 · 重新打开'); setTimeout(() => location.reload(), 300); return; }
        if (!updating) { busy = false; finish(); }
      }
    });
    // an update that is downloading holds the splash until every file is in, then the page reopens on the new version
    let updating = false;
    const hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtl || !updating || sessionStorage.getItem('eveReloaded') === '1') return;
      sessionStorage.setItem('eveReloaded', '1'); if (splash.alive()) splash.update(100, '更新好了 · 重新打开'); setTimeout(() => location.reload(), 300);
    });
    setTimeout(() => sessionStorage.removeItem('eveReloaded'), 15000);
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(async r => {
      try { navigator.serviceWorker.controller?.postMessage({ type: 'ver' }); } catch {}
      r.addEventListener('updatefound', () => { updating = busy = true; });
      await r.update().catch(() => {});
      const w = r.installing || r.waiting;
      if (w && hadCtl) { updating = busy = true; if (splash.alive()) splash.update(1, '发现新版本 · 准备更新');
        w.addEventListener('statechange', () => { if (w.state === 'redundant') { busy = false; finish(); } }); return; }
      setTimeout(() => { if (!busy) finish(); }, 400);
    }).catch(() => finish());
  } else finish();
  // a real update has no time cap (it reloads when done); a slow/offline check gives up after 9 s
  return { settle: () => Promise.race([settled, new Promise(r => setTimeout(() => { if (!busy) r(); }, 9000))]) };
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
  const cover = hh('div.dw-cover', {}, hh('span.dw-pill', {}, '当前'), hh('b', {}, cur?.enName || cur?.name || 'Starbound'), cur ? hh('small', {}, cur.subtitle || cur.name) : null);
  if (coverU) cover.style.backgroundImage = `linear-gradient(180deg,rgba(0,0,0,0) 30%,rgba(0,0,0,.55)),url(${coverU})`;
  const part = (ic, t, fn) => hh('button.dw-part', { onclick: later(fn) }, hh('span.dw-pi', {}, icon(ic, 20)), t);
  const d = hh('aside.drawer.glass', {},
    hh('div.dw-head', {}, meAv, hh('div.dw-who', {}, hh('b', {}, m.name || '还没有名字'), m.cap2 ? hh('small', {}, m.cap2) : null),
      rb('image', '美化', () => push(GlassTuner)), rb('box', '备份与存储', () => push(BackupView))),
    hh('div.dw-scroll', {},
      hh('div.dw-card', {}, cover, ...rows),
      hh('div.dw-lab', {}, hh('span', {}, '· PART'), hh('span', {}, String(cs.length))),
      hh('div.dw-card.dw-parts', {}, part('plus', '新建角色', () => push(CharEdit, {})))),
    hh('div.dw-foot', {}, hh('span', {}, '· Starbound'), hh('i', {}, 'always here')));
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
  // icons adapt to what's behind the dock: white over dark wallpaper / chat, ink over light (material untouched)
  const adapt = () => { const r = dock.getBoundingClientRect(); let l = 0; for (let k = 1; k <= 5; k++) l += lumAt(r.left + r.width * k / 6, r.top + r.height / 2); l /= 5;
    dock.classList.toggle('inv', document.body.classList.contains('chat-full') || l < .5); };
  setInterval(adapt, 700); adapt();
  let restF = 0, active = START, x = 0, vx = 0, target = 0, lift = 0, liftT = 0, liftV = 0, stretch = 0, dragging = false, lastPX = 0, lastT = 0, landTimer = null, downAt = 0, moved = 0;
  const geo = () => { const d = dock.getBoundingClientRect(); const pad = 4, slot = (d.width - pad * 2) / tabs.length; return { d, pad, slot, centers: tabs.map((_, i) => d.left + pad + slot * (i + .5)) }; };
  const nearest = px => { const g = geo(); let b = 0, bd = 1e9; g.centers.forEach((c, i) => { const dd = Math.abs(c - px); if (dd < bd) { bd = dd; b = i; } }); return b; };
  const mark = i => tabs.forEach((t, k) => t.classList.toggle('on', k === i));
  dockApi = { set(i) { restF = 0; active = i; mark(i); const g = geo(); if (!dragging) { target = g.centers[i]; if (!x) x = target; } } };
  addEventListener('resize', () => { const g = geo(); x = target = g.centers[active]; restF = 0; });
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
    stretch += (Math.min(.15, Math.abs(v) / 800 * .15) - stretch) * .12; // smoothed: raw finger speed is noisy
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
  document.addEventListener('route', e => { restF = 0; dock.classList.toggle('away', e.detail.depth > 1); });
  let prev = performance.now();
  function step(now) {
    const dt = Math.min(.033, (now - prev) / 1000); prev = now;
    // at rest nothing moves: stop rewriting styles every frame
    if (!dragging && !liftT && Math.abs(target - x) < .05 && Math.abs(vx) < .05 && Math.abs(lift) < .002 && stretch < .001) { if (restF++ > 2) return; } else restF = 0;
    const k = dragging ? 520 : 260, c = dragging ? 46 : 33; // critically damped: no bounce-back wobble
    vx += (k * (target - x) - c * vx) * dt; x += vx * dt;
    const kl = liftT ? 900 : 700, cl = liftT ? 60 : 53; liftV += (kl * (liftT - lift) - cl * liftV) * dt; lift += liftV * dt;
    if (!dragging) stretch += (Math.min(.15, Math.abs(vx) / 800 * .15) - stretch) * .25;
    const g = geo(), u = Math.max(0, Math.min(1.15, lift));
    const restW = g.slot, restH = 62 - 8;
    const w = (restW + 18 * u) * (1 + stretch * u);
    const hh = (restH + (62 + 14 - restH) * u) * (1 - 1.4 * stretch * u);
    const selW = restW; sel.style.width = selW + 'px'; const tt = Math.max(-1, Math.min(1, (x - g.d.left - g.d.width / 2) / (g.d.width / 2))); const dy = BEND * tt * tt; const ang = Math.atan(2 * BEND * tt / (g.d.width / 2));
    sel.style.transform = `translate(${x - g.d.left - 4 - selW / 2}px,${dy}px) rotate(${ang}rad)`; sel.style.opacity = u > .25 ? 0 : 1;
    const away = dock.classList.contains('away') || dock.classList.contains('hid');
    if (u > .02 && !away) { cap.classList.remove('off'); cap.style.width = w + 'px'; cap.style.height = hh + 'px'; cap.style.transform = `translate(${x - w / 2}px,${g.d.top + 35 + dy - hh / 2}px) rotate(${ang}rad)`; cap.dataset.rot = ang.toFixed(4); }
    else cap.classList.add('off');
    tabs.forEach((t, i) => t.classList.toggle('mag', u > .4 && Math.abs(g.centers[i] - x) < g.slot * .5));
  }
  beforeFrame(step);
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
  // Sweet Nothings — built from the user's own artwork (assets/splash): paper, the silver moon with its planets,
  // a hanging cage that sways, the stave as the loading line; once loaded the dagger crosses the moon and swallows fly in
  const DPR = Math.min(devicePixelRatio, 2);
  const IMG = {}; for (const k of ['ring', 'crescent', 'dagger', 'stave', 'cage', 'arrow', 'bird0', 'bird1', 'bird2', 'bird3', 'script', 'clock', 'hands', 'bfly-moon', 'bfly-stem', 'sky', 'band', 'bf0', 'bf1', 'bf2', 'bf3', 'bf4', 'bf5', 'bf6', 'bf7', 'bf8']) { const im = new Image(); im.src = `assets/splash/${k}.png`; IMG[k] = im; }
  const ok = im => im.complete && im.naturalWidth;
  let readyT = 0;
  // particles: the crescent gathers out of silver dust; the dagger leaves a trail of sparks
  let DUSTP = null, dustT = 0; const SPARKS = []; let BURST = null, burstT = 0;
  // on entering, the whole picture breaks into dust and blows apart
  function burst() {
    const W = innerWidth, H = innerHeight, img = cx.getImageData(0, 0, cv.width, cv.height).data, pts = [], st = 3;
    for (let y = 0; y < H; y += st) for (let x = 0; x < W; x += st) { const i = ((y * DPR | 0) * cv.width + (x * DPR | 0)) * 4, l = (img[i] + img[i + 1] + img[i + 2]) / 3;
      if (l < 228) pts.push({ x, y, c: l | 0, vx: (x - W / 2) / W * (2 + Math.random() * 5) + (Math.random() - .5) * 2, vy: (y - H * .45) / H * (2 + Math.random() * 5) - Math.random() * 2.5, d: Math.random() * .35 }); }
    BURST = pts; burstT = performance.now();
  }
  function sampleCrescent() {
    const im = IMG.crescent, c = document.createElement('canvas'); c.width = 225; c.height = 215; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 225, 215);
    const d = g.getImageData(0, 0, 225, 215).data, pts = [];
    for (let y = 0; y < 215; y += 2) for (let x = 0; x < 225; x += 2) { const a = d[(y * 225 + x) * 4 + 3]; if (a > 90 && Math.random() < .55) pts.push({ x: x * 4, y: y * 4, a0: Math.random() * Math.PI * 2, r0: .6 + Math.random() * .9, dl: Math.random() * .9, s: Math.random() }); }
    DUSTP = pts;
  }
  const BIRDS = [[247, 17, 99, 213], [61, 33, 78, 53], [10, 134, 98, 180], [208, 241, 73, 57]];
  const clamp = v => Math.max(0, Math.min(1, v)), eo = v => 1 - Math.pow(1 - clamp(v), 3);
  const put = (im, x, y, w, a = 1) => { if (!ok(im)) return 0; const h = w * im.naturalHeight / im.naturalWidth; cx.globalAlpha = a; cx.drawImage(im, x, y, w, h); cx.globalAlpha = 1; return h; };
  // butterflies cut from the user's material (assets/splash/bf0-8.png) drift across on curving paths, wings beating
  const FLY = Array.from({ length: 7 }, (_, i) => ({ d: 2.2 + i * 1.7, p: 9 + (i % 3) * 2.5, dur: 6 + (i % 4), im: i % 9, w: 18 + (i * 7) % 16, y0: .1 + ((i * .37) % .8), dir: i % 2 ? -1 : 1, wob: 1.5 + (i % 3) * .6, rise: .1 + (i % 4) * .06 }));
  // glitter: tiny four-point stars that flash on and off all over the page
  const GLIT = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random() * .95, s: 3 + Math.random() * 7, p: Math.random() * 10, f: 1.2 + Math.random() * 2.6, d: .4 + Math.random() * 3 }));
  const SPK = Array.from({ length: 14 }, (_, i) => ({ x: Math.random(), y: .05 + Math.random() * .75, s: 3 + Math.random() * 5, p: Math.random() * 6, d: 1 + i * .25 }));
  const RAIN = Array.from({ length: 28 }, () => ({ x: Math.random(), o: Math.random(), l: 14 + Math.random() * 30, v: .06 + Math.random() * .05 }));
  try { document.fonts.load('16px EveSerif', '我们还能以这样稀薄的羁绊联系多少日夜知道你了解很幸福运爱'); document.fonts.load('16px York'); } catch {}
  function spark(x, y, r, a) { cx.globalAlpha = a; cx.beginPath(); cx.moveTo(x, y - r); cx.quadraticCurveTo(x, y, x + r * .32, y); cx.quadraticCurveTo(x, y, x, y + r); cx.quadraticCurveTo(x, y, x - r * .32, y); cx.quadraticCurveTo(x, y, x, y - r); cx.fill(); cx.globalAlpha = 1; }
  // letters arrive one by one, the tracking easing from tight to open
  function words(str, x, y, { size = 12, font = 'York', track = .3, start = 0, per = .09, color = '#3a3a3e', vertical = false, align = 'left', alpha = 1 } = {}, t) {
    cx.font = `${size}px ${font}, serif`; cx.fillStyle = color; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const chars = [...str], step = (vertical ? size * 1.35 : 0), ws = chars.map(c => cx.measureText(c).width), total = ws.reduce((a, b) => a + b, 0) + size * track * (chars.length - 1);
    let pos = vertical ? y : (align === 'center' ? x - total / 2 : x);
    chars.forEach((c, i) => {
      const k = eo((t - start - i * per) / .7); if (k > 0) { cx.globalAlpha = k * alpha; const spread = (1 - k) * size * .5;
        if (vertical) cx.fillText(c, x, pos + spread); else cx.fillText(c, pos + ws[i] / 2 + spread, y); }
      pos += vertical ? step : ws[i] + size * track;
    });
    cx.globalAlpha = 1; cx.textBaseline = 'alphabetic';
  }
  function draw(now) {
    const W = innerWidth, H = innerHeight;
    if (cv.width !== W * DPR) { cv.width = W * DPR; cv.height = H * DPR; }
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx.globalCompositeOperation = 'source-over'; cx.fillStyle = '#f7f7f5'; cx.fillRect(0, 0, W, H);
    if (BURST) { const bt = (now - burstT) / 1000;
      for (const q of BURST) { const u = Math.max(0, bt - q.d), e = u * u * 60 + u * 40; const a = 1 - clamp(u / .9); if (a <= 0) continue;
        cx.globalAlpha = a; cx.fillStyle = `rgb(${q.c},${q.c},${q.c + 4})`; cx.fillRect(q.x + q.vx * e, q.y + q.vy * e, 2, 2); }
      cx.globalAlpha = 1; raf = requestAnimationFrame(draw); return; }
    // every artwork is a transparent cut-out
    const t = (now - t0) / 1000; if (ready && !readyT) readyT = Math.max(t, 3.4); const rt = readyT ? t - readyT : 0;
    // the whole composition sits a little lower on the page
    const OY = H * .035; cx.save(); cx.translate(0, OY);
    // ── a soft grey vignette so white light and glitter read on the pale paper (no beams: user)
    { const tt = (now - t0) / 1000, k = eo((tt - .4) / 2.5);
      const vg = cx.createRadialGradient(W * .5, H * .4 - OY, H * .12, W * .5, H * .45 - OY, H * .85); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(40,40,50,${.10 * k})`);
      cx.fillStyle = vg; cx.fillRect(0, -OY, W, H);
      }
    // fine silver rain and twinkling four-point stars, drawn here
    cx.strokeStyle = '#9c9ca4'; cx.lineWidth = .7;
    for (const r of RAIN) { const y = ((r.o + t * r.v) % 1.2 - .1) * H, a = .18 * eo((t - .5) / 2); cx.globalAlpha = a; cx.beginPath(); cx.moveTo(r.x * W, y); cx.lineTo(r.x * W - 1.5, y + r.l); cx.stroke(); }
    cx.globalAlpha = 1; cx.fillStyle = '#8e8e96';
    for (const q of SPK) { const a = eo((t - q.d) / 1) * (.35 + .4 * (.5 + .5 * Math.sin(t * 1.6 + q.p))); if (a > 0) spark(q.x * W, q.y * H, q.s * (.8 + .2 * Math.sin(t * 2 + q.p)), a); }
    // the hanging sky across the top, lowered in from above and drifting slowly
    if (ok(IMG.sky)) { const kw = W * 1.15, k = eo((t - 1) / 2.4); put(IMG.sky, -W * .075 + Math.sin(t * .25) * 6, -kw * .2 * (1 - k) - kw * .05, kw, .6 * k); }
    // moon: the ring with its planets fades in whole and keeps turning; the crescent stays upright
    const mw = Math.min(W * .94, H * .5), mx = W / 2 - mw / 2, my = H * .4 - mw * .498, ms = mw / 900;
    if (ok(IMG.ring)) { const k = eo((t - 1.6) / 2.4); if (k > 0) { const rx = mx + 447 * ms, ry = my + 448 * ms, sc = .86 + .14 * k;
      cx.save(); cx.translate(rx, ry); cx.rotate(t * .05 + (1 - k) * -.9); cx.scale(sc, sc); cx.translate(-rx, -ry); put(IMG.ring, mx, my, mw, k); cx.restore(); } }
    if (ok(IMG.crescent) && !DUSTP) { dustT = Math.max(0, t - 1); try { sampleCrescent(); } catch { DUSTP = []; } }
    if (DUSTP && DUSTP.length) { const ck = eo((t - dustT - 3.2) / 1.6);
      if (ck < 1) { cx.fillStyle = '#8a8a92';
        for (const q of DUSTP) { const u = eo((t - dustT - 1 - q.dl) / 2.2), tx = mx + q.x * ms, ty = my + q.y * ms;
          const sx = W / 2 + Math.cos(q.a0 + t * .3) * W * q.r0, sy = H * .4 + Math.sin(q.a0 + t * .3) * H * .5 * q.r0;
          const x = sx + (tx - sx) * u, y = sy + (ty - sy) * u; cx.globalAlpha = (.25 + .6 * u) * (1 - ck) * clamp((t - dustT - .2) / .8);
          const z = q.s > .9 ? 2.4 : 1.5; cx.fillRect(x - z / 2, y - z / 2, z, z); }
        cx.globalAlpha = 1; } }
    if (ok(IMG.crescent) && DUSTP) { const k = eo((t - dustT - 3) / 1.8); if (k > 0) { const ccx = mx + 447 * ms, ccy = my + 448 * ms, sc = (.94 + .06 * k) * (1 + Math.sin(t * .8) * .006);
      cx.save(); cx.translate(ccx, ccy); cx.scale(sc, sc); cx.translate(-ccx, -ccy); put(IMG.crescent, mx, my, mw, k); cx.restore(); } }
    // a ring of light draws itself once around the moon, starting from the bottom; then evenly spaced glints chase round it in turn
    { const T0 = 1.3, LAP = 2.4, kl = clamp((t - T0) / LAP), k = kl * kl * (3 - 2 * kl), settle = .45 + .55 * (1 - eo((t - T0 - LAP - 1.5) / 2)); if (t > T0) {
      const hx = W / 2, hy = H * .4, rx = Math.min(mw * .5, W * .47), ry = rx, a0 = Math.PI / 2, sweep = Math.PI * 2 * k, a = settle;
      cx.save(); cx.translate(hx, hy);
      const arc = (lw, col, blur, sc) => { cx.shadowColor = sc; cx.shadowBlur = blur; cx.strokeStyle = col; cx.lineWidth = lw; cx.beginPath(); cx.ellipse(0, 0, rx, ry, 0, a0, a0 + sweep); cx.stroke(); };
      arc(3.2, `rgba(150,150,160,${.35 * a})`, 8, 'rgba(30,30,40,.35)');
      arc(2.4, `rgba(255,255,255,${a})`, 16, 'rgba(255,255,255,1)');
      cx.shadowBlur = 0;
      if (k < 1) { // the drawing head: a bright star with a short tail
        const th = a0 + sweep;
        for (let q = 0; q < 18; q++) { const u = th - q * .035; cx.globalAlpha = (1 - q / 18) * .9; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(Math.cos(u) * rx, Math.sin(u) * ry, 3 - q * .14, 0, Math.PI * 2); cx.fill(); }
        cx.shadowColor = 'rgba(30,30,42,.7)'; cx.shadowBlur = 4; cx.fillStyle = '#fff'; spark(Math.cos(th) * rx, Math.sin(th) * ry, 14, 1); cx.shadowBlur = 0;
      }
      // 12 glints sit evenly on the ring; one lap every 4s lights them one after another, starting at the bottom
      const N = 12, lit = k >= 1 ? ((t - T0 - LAP) / 4 % 1) * N : -9;
      for (let i = 0; i < N; i++) { const th = a0 + i / N * Math.PI * 2; if (th - a0 > sweep + .01) continue;
        const dd = ((lit - i) % N + N) % N, f = k >= 1 ? Math.max(0, 1 - dd / 1.6) : 0, base = .35;
        const x = Math.cos(th) * rx, y = Math.sin(th) * ry, r = 3 + 7 * f;
        cx.shadowColor = 'rgba(30,30,42,.7)'; cx.shadowBlur = 3; cx.fillStyle = '#fff'; spark(x, y, r, base + (1 - base) * f); cx.shadowBlur = 0;
        if (f > .05) { cx.globalAlpha = f * .8; cx.fillRect(x - r * 2.2, y - .5, r * 4.4, 1); cx.fillRect(x - .5, y - r * 2.2, 1, r * 4.4); } }
      cx.restore(); cx.globalAlpha = 1; } }
    // butterflies: a hanging moon with butterflies top-right, a stem of them under the band; both sway
    if (ok(IMG['bfly-moon'])) { const k = eo((t - 2.2) / 2), h = H * .2, w = h * IMG['bfly-moon'].naturalWidth / IMG['bfly-moon'].naturalHeight;
      cx.save(); cx.translate(W * .88, H * .015 - OY); cx.rotate(Math.sin(t * .9) * .04); put(IMG['bfly-moon'], -w / 2, (1 - k) * -20, w, .9 * k); cx.restore(); }
    if (ok(IMG['bfly-stem'])) { const k = eo((t - 5) / 2), h = H * .085, w = h * IMG['bfly-stem'].naturalWidth / IMG['bfly-stem'].naturalHeight;
      cx.save(); cx.translate(W / 2, H * .955 - OY); cx.rotate(Math.sin(t * 1.1) * .06); put(IMG['bfly-stem'], -w / 2, -h, w, .85 * k); cx.restore(); }
    // the cage hangs from the top-left edge and sways
    if (ok(IMG.cage)) { const cw = W * .2, k = eo((t - 2.6) / 1.6), sw = Math.sin(t * 1.1) * .045 + (k < 1 && k > 0 ? Math.sin((t - 2.6) * 6) * .25 * (1 - k) : 0); cx.save(); cx.translate(W * .14, -OY - cw * .55 + cw * .55 * k); cx.rotate(sw); if (k > 0) put(IMG.cage, -cw / 2, 0, cw, .9 * k); cx.restore(); }
    // under the moon: the old letter strip as a faint backdrop, the clock on the right with its hands turning
    if (ok(IMG.script)) { const k = eo((t - 3.4) / 2.2), sw = W * .98, sh = sw * IMG.script.naturalHeight / IMG.script.naturalWidth; put(IMG.script, W * .01, H * .672 - sh / 2 + (1 - k) * 10, sw, .55 * k); }
    if (ok(IMG.clock)) { const k = eo((t - 4) / 2), cw = W * .27, chh = cw * 536 / 540, ccx = W * .75, ccy = H * .672, sc = cw / 540;
      if (k > 0) { cx.save(); cx.translate(ccx, ccy); cx.scale(.9 + .1 * k, .9 + .1 * k); put(IMG.clock, -270 * sc, -268 * sc, cw, .9 * k);
        if (ok(IMG.hands)) { cx.rotate(t * .12 + (1 - k) * -1.5); put(IMG.hands, -270 * sc, -268 * sc, cw, .9 * k); } cx.restore(); } }
    // stave = loading line: revealed left to right with progress
    const sw2 = W * .9, sx = W * .05, sy = H * .755;
    if (ok(IMG.stave)) { cx.save(); cx.beginPath(); cx.rect(sx, 0, sw2 * Math.max(.02, Math.min(p / 100, clamp((t - .6) / 4.4))), H); cx.clip(); put(IMG.stave, sx, sy, sw2, .9); cx.restore(); put(IMG.stave, sx, sy, sw2, .12 * eo((t - .3) / 1.5)); }
    // the black music band runs along the bottom like a reel, fading in from the edges
    if (ok(IMG.band)) { const bh = Math.min(42, H * .05), bw = bh * IMG.band.naturalWidth / IMG.band.naturalHeight, by = H * .83, off = (t * 22) % bw, k = eo((t - .8) / 2);
      cx.save(); cx.beginPath(); cx.rect(0, by - 4, W, bh + 8); cx.clip(); for (let x = -off; x < W; x += bw) put(IMG.band, x, by, bw, .92 * k); cx.restore();
      const fl = cx.createLinearGradient(0, 0, W, 0); fl.addColorStop(0, '#f7f7f5'); fl.addColorStop(.08, 'rgba(247,247,245,0)'); fl.addColorStop(.92, 'rgba(247,247,245,0)'); fl.addColorStop(1, '#f7f7f5'); cx.fillStyle = fl; cx.fillRect(0, by - 4, W, bh + 8); }
    // winged heart rests above the stave
    // words: small labels and a vertical line, typed in letter by letter
    words('Moon', W * .07, H * .4 - Math.min(W * .94, H * .5) * .36, { size: 11, track: .45, start: 3, color: '#55555c' }, t);
    words('Star', W * .74, H * .21, { size: 11, track: .45, start: 3.6, color: '#55555c' }, t);
    // two lines take turns: each types in, rests, then fades for the other
    { const LINES = ['：我们还能以这样稀薄的羁绊  联系多少日夜', '：知道你  了解你  很幸福  很幸运  很爱你'], P = 8, u = t - 4.6;
      if (u > 0) { const n = Math.floor(u / P), lt = u - n * P, fade = lt > P - 1.2 ? clamp((P - lt) / 1.2) : 1;
        words(LINES[n % 2], W / 2, H * .83 + Math.min(42, H * .05) + 15, { size: 11, font: 'EveSerif', track: .28, start: 0, per: .1, color: '#4a4a50', align: 'center', alpha: fade }, lt); } }
    if (readyT) {
      // the dagger slides in across the moon, its words revealed with it
      if (ok(IMG.dagger)) { const dw = W * .98, k = eo(rt / .55), dx = W * .01 - dw * (1 - k) * .6; cx.save(); cx.beginPath(); cx.rect(0, 0, dx + dw, H); cx.clip(); put(IMG.dagger, dx, H * .4 - dw * .128, dw, k); cx.restore();
        if (k < .995) for (let i = 0; i < 3; i++) SPARKS.push({ x: dx + dw * .97, y: H * .4 + (Math.random() - .5) * 10, vx: -(.4 + Math.random() * 1.4), vy: (Math.random() - .5) * .9, l: 1 }); }
      for (let i = SPARKS.length - 1; i >= 0; i--) { const q = SPARKS[i]; q.x += q.vx; q.y += q.vy; q.vy += .015; q.l -= .018; if (q.l <= 0) { SPARKS.splice(i, 1); continue; }
        cx.globalAlpha = q.l * .8; cx.fillStyle = '#6e6e76'; cx.fillRect(q.x, q.y, 1.8, 1.8); }
      cx.globalAlpha = 1;
      // a star of light flashes at the blade's tip as it lands, then glints again now and then
      { const tipx = W * .985, tipy = H * .4, f1 = rt > .35 ? Math.exp(-(rt - .6) * (rt - .6) * 7) : 0, cyc = (rt - 3) % 6, f2 = rt > 3 && cyc < 1 ? Math.sin(cyc * Math.PI) * .55 : 0, f = Math.max(f1, f2);
        if (f > .01) { cx.save(); cx.globalCompositeOperation = 'lighter'; const R = 120 * f + 20;
          const g = cx.createRadialGradient(tipx, tipy, 0, tipx, tipy, R); g.addColorStop(0, `rgba(255,255,255,${.95 * f})`); g.addColorStop(.25, `rgba(255,255,255,${.35 * f})`); g.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = g; cx.fillRect(tipx - R, tipy - R, R * 2, R * 2);
          cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = f;
          // a soft grey halo underneath so the white star reads on the pale paper
          const sh = cx.createRadialGradient(tipx, tipy, 0, tipx, tipy, R * .5); sh.addColorStop(0, `rgba(90,90,104,${.22 * f})`); sh.addColorStop(1, 'rgba(90,90,104,0)'); cx.fillStyle = sh; cx.fillRect(tipx - R, tipy - R, R * 2, R * 2);
          cx.shadowColor = 'rgba(40,40,52,.55)'; cx.shadowBlur = 6; cx.fillStyle = '#fff';
          const L = R * 1.4, Lv = R * .8; cx.beginPath(); cx.moveTo(tipx - L, tipy); cx.lineTo(tipx, tipy - 1.4); cx.lineTo(tipx + L, tipy); cx.lineTo(tipx, tipy + 1.4); cx.fill();
          cx.beginPath(); cx.moveTo(tipx, tipy - Lv); cx.lineTo(tipx + 1.4, tipy); cx.lineTo(tipx, tipy + Lv); cx.lineTo(tipx - 1.4, tipy); cx.fill();
          spark(tipx, tipy, 18 * f + 5, f); cx.shadowBlur = 0;
          cx.restore(); cx.globalAlpha = 1; } }
      // swallows: the arrow and roses stay still; the four birds circle it, wings beating
      if (ok(IMG.arrow)) { const k = eo((rt - 1.2) / 2.4), sc = W * .25 / 360, px = W * .26, py = H * .672, PX = 187, PY = 134;
        cx.save(); cx.translate(px, py); cx.scale(sc, sc); put(IMG.arrow, -PX, -PY, 360, .95 * k);
        BIRDS.forEach(([x0, y0, w, h], j) => { const im = IMG['bird' + j]; if (!ok(im)) return;
          const vx = x0 + w / 2 - PX, vy = y0 + h / 2 - PY, th = rt * .42 + (1 - k) * -1.6, far = 1 + (1 - k) * 1.2;
          cx.save(); cx.rotate(th); cx.translate(vx * far, vy * far + Math.sin(t * 2.2 + j * 1.7) * 4); cx.rotate(Math.sin(t * 1.6 + j) * .08);
          cx.scale(1, .82 + .18 * Math.abs(Math.sin(t * 5 + j * 1.3))); put(im, -w / 2, -h / 2, w, .95 * k); cx.restore(); });
        cx.restore(); }
    }
    // glitter + butterflies, in screen space
    { cx.restore(); cx.save();
      for (const g of GLIT) { if (t < g.d) continue; const tw = Math.pow(Math.max(0, Math.sin(t * g.f + g.p)), 4), a = tw * eo((t - g.d) / 1); if (a < .03) continue;
        const x = g.x * W, y = g.y * H, r = g.s * (.6 + .6 * tw);
        // grey rim so the white reads, then a white star, long hairline rays and a bright core
        cx.shadowColor = 'rgba(30,30,42,.75)'; cx.shadowBlur = 3; cx.fillStyle = '#fff'; spark(x, y, r * 2, a);
        cx.shadowBlur = 0; cx.globalAlpha = a * .55; cx.fillStyle = '#9a9aa6'; cx.fillRect(x - r * 3.2, y - .4, r * 6.4, .8); cx.fillRect(x - .4, y - r * 3.2, .8, r * 6.4);
        cx.globalAlpha = a; cx.fillStyle = '#fff'; cx.fillRect(x - r * 2.4, y - .5, r * 4.8, 1); cx.fillRect(x - .5, y - r * 2.4, 1, r * 4.8);
        const gl = cx.createRadialGradient(x, y, 0, x, y, r * 2.2); gl.addColorStop(0, `rgba(255,255,255,${a})`); gl.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gl; cx.globalAlpha = 1; cx.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4); }
      cx.globalAlpha = 1;
      for (const b of FLY) { if (t < b.d) continue; const u = ((t - b.d) % b.p) / b.dur; if (u > 1) continue; const im = IMG['bf' + b.im]; if (!ok(im)) continue;
        const x = b.dir > 0 ? -40 + (W + 80) * u : W + 40 - (W + 80) * u, y = H * b.y0 + Math.sin(u * Math.PI * b.wob) * H * .06 - u * H * b.rise;
        const flap = .3 + .7 * Math.abs(Math.cos(t * 7 + b.d * 3)), a = Math.min(1, u * 5, (1 - u) * 5) * .85, w = b.w, hh = w * im.naturalHeight / im.naturalWidth;
        cx.save(); cx.translate(x, y); cx.rotate(Math.sin(u * 8 + b.d) * .25 + (b.dir > 0 ? .15 : -.15)); cx.scale(b.dir * flap, 1);
        cx.globalAlpha = a; cx.drawImage(im, -w / 2, -hh / 2, w, hh);
        // a little silver glint trails each one
        cx.restore(); if (readyT && SPARKS.length < 300 && Math.random() < .25) SPARKS.push({ x, y, vx: -b.dir * (.2 + Math.random() * .4), vy: .2 + Math.random() * .3, l: .8 }); }
      cx.globalAlpha = 1; cx.restore(); cx.save(); }
    cx.restore();
    cx.globalCompositeOperation = 'source-over';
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
      const enter = () => { el.removeEventListener('pointerdown', enter); try { burst(); } catch {} setTimeout(() => el.classList.add('out'), 650); setTimeout(() => { alive = false; cancelAnimationFrame(raf); el.remove(); }, 1450); };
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
