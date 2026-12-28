import { initGlass, setParams, setWallpaper } from './glass.js';
import { initRouter, push, depth, h, icon } from './ui.js';
import { ensureDefaults, kvGet } from './store.js';
import { get } from './db.js';
import Home from './views/home.js';
import Chats from './views/chats.js';
import Moments from './views/moments.js';
import Me from './views/me.js';

const TABS = [
  { id: 'home', label: '主页', view: Home, icon: 'spark' },
  { id: 'chats', label: '对话', view: Chats, icon: 'chat' },
  { id: 'moments', label: '动态', view: Moments, icon: 'orbit' },
  { id: 'me', label: '我', view: Me, icon: 'user' },
];

async function boot() {
  const splash = runSplash();
  initGlass(document.getElementById('bgc'), document.getElementById('glc'));
  await ensureDefaults();
  setParams(await kvGet('glass', {}));
  const wp = await kvGet('wallpaper'); if (wp) { const b = await get('blobs', wp); if (b) await setWallpaper(b.blob); }
  initRouter(document.getElementById('root'));
  buildDock();
  go(0);
  splash.done();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
}

let activeTab = 0, dockApi;
export function go(i) { activeTab = i; push(TABS[i].view, {}, { root: true }); dockApi && dockApi.set(i); }
window.__eveGo = (id) => go(TABS.findIndex(t => t.id === id));

function buildDock() {
  const dock = h('nav.dock.glass', { id: 'dock' }, h('span.sel'));
  const tabs = TABS.map((t, i) => { const b = h('button', {}, icon(t.icon, 22), t.label); dock.append(b); return b; });
  const cap = h('div.cap.glass.off');
  document.body.append(dock, cap);
  const sel = dock.querySelector('.sel');
  let active = 0, x = 0, vx = 0, target = 0, lift = 0, liftT = 0, liftV = 0, stretch = 0, dragging = false, lastPX = 0, lastT = 0, landTimer = null, downAt = 0, moved = 0;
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
  document.addEventListener('route', e => dock.classList.toggle('away', e.detail.depth > 1));
  let prev = performance.now();
  (function step(now) {
    const dt = Math.min(.033, (now - prev) / 1000); prev = now;
    const k = dragging ? 520 : 260, c = dragging ? 44 : 26;
    vx += (k * (target - x) - c * vx) * dt; x += vx * dt;
    const kl = liftT ? 900 : 700, cl = liftT ? 48 : 46; liftV += (kl * (liftT - lift) - cl * liftV) * dt; lift += liftV * dt;
    if (!dragging) stretch += (Math.min(.15, Math.abs(vx) / 800 * .15) - stretch) * .25;
    const g = geo(), u = Math.max(0, Math.min(1.15, lift));
    const restW = g.slot, restH = g.d.height - 8;
    const w = (restW + 18 * u) * (1 + stretch * u);
    const hh = (restH + (g.d.height + 14 - restH) * u) * (1 - 1.4 * stretch * u);
    sel.style.width = restW + 'px'; sel.style.transform = `translateX(${x - g.d.left - 4 - restW / 2}px)`; sel.style.opacity = u > .25 ? 0 : 1;
    const away = dock.classList.contains('away');
    if (u > .02 && !away) { cap.classList.remove('off'); cap.style.width = w + 'px'; cap.style.height = hh + 'px'; cap.style.transform = `translate(${x - w / 2}px,${g.d.top + g.d.height / 2 - hh / 2}px)`; }
    else cap.classList.add('off');
    tabs.forEach((t, i) => t.classList.toggle('mag', u > .4 && Math.abs(g.centers[i] - x) < g.slot * .5));
    requestAnimationFrame(step);
  })(prev);
}

function runSplash() {
  const el = document.getElementById('splash');
  const cv = el.querySelector('canvas'), cx = cv.getContext('2d');
  const pct = el.querySelector('.sp-pct'), bar = el.querySelector('.sp-line i');
  let p = 0, ready = false, raf; const t0 = performance.now();
  kvGet('splashName', '').then(n => { if (n) el.querySelector('.sp-name').textContent = n; }).catch(() => {});
  requestAnimationFrame(() => el.classList.add('in'));
  function draw(now) {
    const dpr = Math.min(devicePixelRatio, 2), W = innerWidth, H = innerHeight;
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    const t = (now - t0) / 1000, R = Math.min(W, H) * .34, ox = W / 2, oy = H / 2 - 8;
    cx.strokeStyle = 'rgba(0,0,0,.10)'; cx.lineWidth = 1;
    cx.beginPath(); cx.arc(ox, oy, R, 0, Math.PI * 2); cx.stroke();
    for (let i = 0; i < 120; i++) {
      const a = i / 120 * Math.PI * 2 + t * .08; const l = i % 10 === 0 ? 10 : 4;
      const lit = i / 120 <= p / 100;
      cx.strokeStyle = lit ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.10)';
      cx.beginPath(); cx.moveTo(ox + Math.cos(a) * R, oy + Math.sin(a) * R); cx.lineTo(ox + Math.cos(a) * (R + l), oy + Math.sin(a) * (R + l)); cx.stroke();
    }
    cx.beginPath(); cx.arc(ox, oy, R * .62, -Math.PI / 2 + t * .3, -Math.PI / 2 + t * .3 + Math.PI * 1.2); cx.strokeStyle = 'rgba(0,0,0,.06)'; cx.stroke();
    const sx = ox + Math.cos(t * .6) * R, sy = oy + Math.sin(t * .6) * R;
    cx.save(); cx.translate(sx, sy); cx.fillStyle = '#1c1c1e'; cx.globalAlpha = .7; cx.beginPath();
    for (let i = 0; i < 8; i++) { const rr = i % 2 ? 1.4 : 6, an = i * Math.PI / 4; cx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } cx.fill(); cx.restore();
    const goal = ready ? 100 : Math.min(92, (now - t0) / 18);
    p += (goal - p) * (ready ? .18 : .06);
    pct.textContent = Math.round(p) + '%'; bar.style.width = p + '%';
    raf = requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return { done() {
    const wait = Math.max(0, 1400 - (performance.now() - t0));
    setTimeout(() => { ready = true; setTimeout(() => { pct.textContent = '100%'; bar.style.width = '100%'; el.classList.add('out'); setTimeout(() => { cancelAnimationFrame(raf); el.remove(); }, 800); }, 450); }, wait);
  } };
}

boot().catch(e => { console.error(e); document.body.append(h('div.toast.show', {}, '启动失败：' + e.message)); });
