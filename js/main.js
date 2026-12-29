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

const VERSION = 'v51';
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
  // Sweet Nothings: night, a silver crescent over a star chart, planets on their orbit,
  // a stave of notes and stars that fills as loading goes, then a dagger draws the words across the moon and swallows cross
  const DPR = Math.min(devicePixelRatio, 2);
  const grain = document.createElement('canvas'); grain.width = grain.height = 160;
  { const g = grain.getContext('2d'), d = g.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 14; } g.putImageData(d, 0, 0); }
  let grainPat = null, readyT = 0;
  const SPECK = Array.from({ length: 520 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), s: Math.random() }));
  const DUST = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random(), p: Math.random() * 6 }));
  const PLAN = [[-2.5, .07], [-2.1, .05], [-1.75, .085], [-1.2, .06], [-.75, .075], [-.35, .05], [.05, .09], [.45, .06], [.85, .075], [1.25, .05], [1.7, .08], [2.15, .06], [2.6, .07]];
  const clamp = v => Math.max(0, Math.min(1, v)), eo = v => 1 - Math.pow(1 - clamp(v), 3);
  function swallow(x, y, sc, rot, flap) {
    cx.save(); cx.translate(x, y); cx.rotate(rot); cx.scale(sc, sc); cx.beginPath();
    const w = 10 * flap;
    cx.moveTo(14, 0); cx.quadraticCurveTo(8, -2, 2, -1.5);
    cx.quadraticCurveTo(-4, -w * 1.6, -14, -w * 2.2); cx.quadraticCurveTo(-6, -w * .6, -3, -1);
    cx.lineTo(-10, -2); cx.lineTo(-18, -6); cx.lineTo(-11, 0); cx.lineTo(-18, 6); cx.lineTo(-10, 2);
    cx.lineTo(-3, 1); cx.quadraticCurveTo(-6, w * .5, -12, w * 1.4); cx.quadraticCurveTo(-3, w * .9, 2, 1.5);
    cx.quadraticCurveTo(8, 2, 14, 0); cx.fill(); cx.restore();
  }
  function dagger(x0, y, L, k) {
    // k: 0..1 how far it has slid in; drawn pointing right
    const x = x0 - L * (1 - eo(k)) * 1.1; cx.save(); cx.translate(x, y);
    const silver = cx.createLinearGradient(0, -8, 0, 8); silver.addColorStop(0, '#fdfdfe'); silver.addColorStop(.45, '#b9b9c0'); silver.addColorStop(.55, '#76767e'); silver.addColorStop(1, '#d6d6dc');
    cx.fillStyle = silver; cx.strokeStyle = 'rgba(255,255,255,.55)'; cx.lineWidth = .6;
    const g0 = L * .26; // guard position
    cx.beginPath(); cx.moveTo(g0, -7); cx.quadraticCurveTo(L * .7, -5, L, 0); cx.quadraticCurveTo(L * .7, 5, g0, 7); cx.closePath(); cx.fill();
    cx.beginPath(); cx.moveTo(g0 + 2, 0); cx.lineTo(L * .97, 0); cx.strokeStyle = 'rgba(255,255,255,.8)'; cx.stroke();
    cx.fillStyle = silver; cx.beginPath(); cx.ellipse(g0, 0, 4, 20, 0, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = 'rgba(230,230,236,.85)'; cx.lineWidth = 1.2;
    for (const sd of [-1, 1]) { cx.beginPath(); cx.moveTo(g0, sd * 18); cx.bezierCurveTo(g0 - 14, sd * 30, g0 + 16, sd * 40, g0 + 5, sd * 29); cx.stroke(); cx.beginPath(); cx.arc(g0 + 5, sd * 28, 2.8, 0, 7); cx.fillStyle = '#e9e9ee'; cx.fill(); }
    const gr = cx.createLinearGradient(0, -5, 0, 5); gr.addColorStop(0, '#8a8a92'); gr.addColorStop(.5, '#2a2a2e'); gr.addColorStop(1, '#6c6c74');
    cx.fillStyle = gr; cx.beginPath(); cx.roundRect ? cx.roundRect(L * .06, -6, g0 - L * .06 - 3, 12, 5) : cx.rect(L * .06, -6, g0 - L * .06 - 3, 12); cx.fill();
    cx.strokeStyle = 'rgba(220,220,228,.7)'; cx.lineWidth = .8;
    for (let i = 1; i < 6; i++) { const xx = L * .06 + (g0 - L * .06) * i / 6; cx.beginPath(); cx.moveTo(xx, -6); cx.lineTo(xx - 3, 6); cx.stroke(); }
    cx.fillStyle = silver; cx.beginPath(); cx.arc(L * .045, 0, 8, 0, 7); cx.fill(); cx.beginPath(); cx.arc(L * .01, 0, 2.6, 0, 7); cx.fill();
    cx.restore();
  }
  function draw(now) {
    const W = innerWidth, H = innerHeight;
    if (cv.width !== W * DPR) { cv.width = W * DPR; cv.height = H * DPR; grainPat = null; }
    cx.setTransform(DPR, 0, 0, DPR, 0, 0); cx.clearRect(0, 0, W, H);
    const t = (now - t0) / 1000; if (ready && !readyT) readyT = t; const rt = readyT ? t - readyT : 0;
    const ox = W / 2, oy = H * .4, R = Math.min(W * .36, H * .2);
    // drifting dust
    for (const d of DUST) { cx.globalAlpha = (.15 + .35 * d.s) * (.6 + .4 * Math.sin(t * 1.3 + d.p)); cx.fillStyle = '#fff'; cx.fillRect(d.x * W, (d.y * H - t * 4 * d.s + H) % H, d.s < .85 ? .8 : 1.6, d.s < .85 ? .8 : 1.6); }
    cx.globalAlpha = 1;
    // star chart: radial lines and rings draw outward
    const c1 = eo(t / 1.4);
    cx.strokeStyle = 'rgba(255,255,255,.12)'; cx.lineWidth = .6;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; cx.beginPath(); cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(a) * R * 1.55 * c1, oy + Math.sin(a) * R * 1.55 * c1); cx.stroke(); }
    for (const k of [.35, .62, .9]) { cx.beginPath(); cx.arc(ox, oy, R * k, 0, Math.PI * 2 * c1); cx.stroke(); }
    cx.setLineDash([1.5, 4]); cx.beginPath(); cx.arc(ox, oy, R * 1.32, 0, Math.PI * 2 * c1); cx.stroke(); cx.setLineDash([]);
    cx.beginPath(); cx.moveTo(ox, oy - R * 1.9 * c1); cx.lineTo(ox, oy + R * 1.9 * c1); cx.strokeStyle = 'rgba(255,255,255,.18)'; cx.stroke();
    // crescent: outer disc minus an offset disc, silver with grain specks
    const m = eo((t - .5) / 1.6);
    if (m > 0) {
      cx.save(); cx.globalAlpha = m;
      cx.beginPath(); cx.arc(ox, oy, R, 0, Math.PI * 2); cx.clip(); cx.beginPath(); cx.rect(ox - R, oy - R, R * 2, R * 2); cx.arc(ox + R * .42, oy - R * .12, R * .9, 0, Math.PI * 2); cx.clip('evenodd');
      const sg = cx.createLinearGradient(ox - R, oy - R, ox + R * .3, oy + R); sg.addColorStop(0, '#f7f7f9'); sg.addColorStop(.45, '#a9a9b0'); sg.addColorStop(.7, '#e4e4e8'); sg.addColorStop(1, '#6f6f76');
      cx.fillStyle = sg; cx.fillRect(ox - R, oy - R, R * 2, R * 2);
      for (const q of SPECK) { const rr = R * (.55 + .45 * Math.sqrt(q.r)); cx.globalAlpha = m * (.25 + .5 * q.s); cx.fillStyle = q.s > .5 ? '#fff' : '#55555c'; cx.fillRect(ox + Math.cos(q.a) * rr, oy + Math.sin(q.a) * rr, q.s > .9 ? 1.6 : .9, q.s > .9 ? 1.6 : .9); }
      cx.restore();
      // a soft glow at the rim
      cx.save(); cx.globalAlpha = .25 * m; cx.shadowColor = '#fff'; cx.shadowBlur = 24; cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 1;
      cx.beginPath(); cx.arc(ox, oy, R, Math.PI * .35, Math.PI * 1.75); cx.stroke(); cx.restore();
    }
    // planets on their orbit, appearing one by one
    PLAN.forEach(([a, r], i) => {
      const k = eo((t - 1.2 - i * .12) / .5); if (!k) return;
      const aa = a + t * .015, x = ox + Math.cos(aa) * R * 1.32, y = oy + Math.sin(aa) * R * 1.32, rad = R * r * k;
      const pg = cx.createRadialGradient(x - rad * .35, y - rad * .35, rad * .1, x, y, rad); pg.addColorStop(0, '#ffffff'); pg.addColorStop(.6, '#9d9da4'); pg.addColorStop(1, '#3c3c42');
      cx.fillStyle = pg; cx.beginPath(); cx.arc(x, y, rad, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(255,255,255,.14)'; cx.beginPath(); cx.moveTo(ox + Math.cos(aa) * R * 1.02, oy + Math.sin(aa) * R * 1.02); cx.lineTo(x - Math.cos(aa) * rad, y - Math.sin(aa) * rad); cx.stroke();
    });
    // the stave: dotted wave, solid where loading has reached, notes and stars light up as it passes
    const sy = H * .78, sx0 = W * .1, sx1 = W * .9, wav = x => sy + Math.sin((x - sx0) / (sx1 - sx0) * Math.PI * 2.2 + .6) * 12;
    cx.fillStyle = 'rgba(255,255,255,.35)'; for (let x = sx0; x <= sx1; x += 5) cx.fillRect(x, wav(x) - 9, 1, 1);
    const px = sx0 + (sx1 - sx0) * (p / 100);
    cx.strokeStyle = 'rgba(255,255,255,.85)'; cx.lineWidth = 1; cx.beginPath(); for (let x = sx0; x <= px; x += 2) x === sx0 ? cx.moveTo(x, wav(x)) : cx.lineTo(x, wav(x)); cx.stroke();
    const GL = [['♪', .12], ['★', .22], ['♫', .34], ['★', .45], ['♭', .55], ['♩', .66], ['★', .76], ['♬', .88]];
    cx.textAlign = 'center';
    for (const [g, f] of GL) { const x = sx0 + (sx1 - sx0) * f, on = px >= x; cx.globalAlpha = on ? .95 : .22; cx.fillStyle = '#fff'; cx.font = (g === '★' ? '9px' : '17px') + ' serif'; cx.fillText(g, x, wav(x) - (g === '★' ? 2 : 4) + (on ? 0 : 3)); }
    cx.globalAlpha = 1;
    // when everything is loaded: the dagger slides across the moon and writes the words; swallows cross
    if (readyT) {
      const k = clamp(rt / 1.3);
      dagger(W * .06, oy + R * .05, W * .88, k);
      const wk = eo((rt - .5) / 1.6);
      if (wk > 0) {
        cx.save(); cx.beginPath(); cx.rect(0, 0, W * .08 + W * .86 * wk, H); cx.clip();
        cx.font = `${Math.round(W * .15)}px Italianno, serif`; cx.textAlign = 'center'; cx.fillStyle = '#f4f4f6';
        cx.shadowColor = 'rgba(0,0,0,.95)'; cx.shadowBlur = 10; cx.lineWidth = 2.2; cx.strokeStyle = 'rgba(20,20,24,.55)'; cx.strokeText('Sweet Nothings', ox, oy + R * .05 + W * .035); cx.fillText('Sweet Nothings', ox, oy + R * .05 + W * .035); cx.restore();
      }
      cx.fillStyle = '#f2f2f4';
      [[0, 1.7], [.35, 1.3], [.7, 1.0]].forEach(([d, sc], i) => {
        const u = (rt - .8 - d) / 2.6; if (u < 0 || u > 1.2) return;
        const x = -40 + (W + 80) * u, y = oy - R * (1.25 - i * .35) - Math.sin(u * Math.PI) * 40 + i * 30;
        swallow(x, y, sc, -.18 + Math.cos(u * 6) * .08, .5 + .5 * Math.abs(Math.sin(t * 9 + i)));
      });
    }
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
