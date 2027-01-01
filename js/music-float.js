// 全局悬浮播放器 — ported from the user's lover repo (js/music-float.js): a small record that expands into a mini player,
// drag anywhere, position + open state remembered, his avatar on it while listening together, hidden while the music app is on top.
import { player, toggle, next, prev } from './music.js';
import { kvGet, kvSet } from './db.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SV = d => `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">${d}</svg>`;
const I = {
  play: SV('<path d="M8 5.5v13l11-6.5z"/>'),
  pause: SV('<rect x="6.5" y="5" width="3.6" height="14" rx="1"/><rect x="13.9" y="5" width="3.6" height="14" rx="1"/>'),
  next: SV('<path d="M4.5 6v12l8.5-6zM13 6v12l8.5-6z"/>'),
  prev: SV('<path d="M19.5 6v12L11 12zM11 6v12l-8.5-6z"/>'),
  min: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 12h12"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 7l10 10M17 7 7 17"/></svg>',
  open: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5h5v5M19 5l-7 7M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/></svg>',
};

const musicOnTop = () => { const v = [...document.querySelectorAll('section.view:not(.hidden)')].pop(); return !!v && v.classList.contains('mu-view'); };
function stop() { player.audio.pause(); player.cur = null; kvSet('musicNow', null); kvSet('listenRoom', null); dispatchEvent(new CustomEvent('eve-music')); }

export async function initMusicFloat(openMusic) {
  const box = document.createElement('div'); box.className = 'pb-mf';
  box.innerHTML = `<button class="pb-mdisc" aria-label="展开播放器"></button>
    <div class="pb-mini" role="group">
      <div class="pb-mini__art"></div>
      <div class="pb-mini__txt"><div class="pb-mini__in"><b></b><span></span></div></div>
      <div class="pb-mini__ctl"><button data-m="prev" aria-label="上一首">${I.prev}</button><button data-m="toggle" aria-label="播放/暂停"></button><button data-m="next" aria-label="下一首">${I.next}</button></div>
      <div class="pb-mini__side"><button data-m="min" aria-label="收起">${I.min}</button><button data-m="open" aria-label="打开音乐">${I.open}</button><button data-m="close" aria-label="关闭播放器">${I.x}</button></div>
    </div>`;
  document.body.append(box);
  const disc = box.querySelector('.pb-mdisc'), mini = box.querySelector('.pb-mini');
  let pos = (await kvGet('musicFloatPos', null)) || { x: .9, y: .62 };
  let open = !!(await kvGet('musicFloatOpen', false)); let lastKey = ''; let room = null;
  function place() {
    const W = innerWidth, H = innerHeight, w = box.offsetWidth || 58, hh = box.offsetHeight || 58;
    box.style.left = Math.min(W - w - 6, Math.max(6, pos.x * W - w / 2)) + 'px'; box.style.top = Math.min(H - hh - 24, Math.max(44, pos.y * H - hh / 2)) + 'px';
  }
  function setOpen(v) { open = v; kvSet('musicFloatOpen', v); box.classList.toggle('is-open', v); requestAnimationFrame(place); }
  async function loadRoom() {
    const rm = await kvGet('listenRoom', null); room = null; if (!rm?.cid) return;
    try { const st = await import('./store.js'); const c = (await st.chars()).find(x => x.id === rm.cid); if (c) room = { name: c.remark || c.name, avatar: await st.avatarUrl(c) }; } catch {}
  }
  function paint() {
    const n = player.audio.src ? player.cur : null, show = !!n && !musicOnTop();
    box.classList.toggle('on', show); box.classList.toggle('spin', !!n && !player.audio.paused);
    if (!n) { lastKey = ''; return; }
    mini.querySelector('[data-m="toggle"]').innerHTML = player.audio.paused ? I.play : I.pause;
    const title = n.name || n.title || '', artist = (n.artists || []).map(a => a.name || a).join(' / ') || n.artist || '';
    const k = n.source + ':' + n.id + '|' + (room ? room.name : '') + '|' + (n.cover || '');
    if (k === lastKey) return;
    const dir = lastKey && lastKey.split('|')[0] !== k.split('|')[0] ? (box.dataset.dir || 'next') : ''; lastKey = k;
    const lab = n.cover ? `<img src="${esc(n.cover)}" alt="">` : `<span>${esc((title || '♪').slice(0, 6))}</span>`;
    const who = room ? `<i class="pb-mdisc__who">${room.avatar ? `<img src="${esc(room.avatar)}" alt="">` : esc((room.name || '?').slice(0, 1))}</i>` : '';
    disc.innerHTML = `<b class="pb-mdisc__lab">${lab}</b>${who}`;
    const art = mini.querySelector('.pb-mini__art'); art.innerHTML = n.cover ? `<img src="${esc(n.cover)}" alt="">` : `<span>${esc((title || '♪').slice(0, 2))}</span>`;
    const inner = mini.querySelector('.pb-mini__in'); inner.querySelector('b').textContent = title; inner.querySelector('span').textContent = room ? `与 ${room.name} 一起听` : artist;
    if (dir) for (const x of [art, inner, disc]) { x.classList.remove('mf-in-next', 'mf-in-prev'); void x.offsetWidth; x.classList.add(dir === 'prev' ? 'mf-in-prev' : 'mf-in-next'); }
    box.dataset.dir = '';
  }
  const openApp = () => { setOpen(false); openMusic(); };
  mini.addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return; e.stopPropagation(); const a = b.dataset.m;
    if (a === 'toggle') toggle(); else if (a === 'next') { box.dataset.dir = 'next'; next(); } else if (a === 'prev') { box.dataset.dir = 'prev'; prev(); }
    else if (a === 'min') setOpen(false); else if (a === 'open') openApp(); else if (a === 'close') { setOpen(false); stop(); }
  });
  let drag = null;
  box.addEventListener('pointerdown', e => { if (e.target.closest('.pb-mini [data-m]')) return; const r = box.getBoundingClientRect(); drag = { x0: e.clientX, y0: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false }; try { box.setPointerCapture(e.pointerId); } catch {} });
  box.addEventListener('pointermove', e => {
    if (!drag) return; if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    if (!drag.moved) { drag.moved = true; box.classList.add('is-drag'); drag.w = box.offsetWidth; drag.h = box.offsetHeight; drag.l0 = box.offsetLeft; drag.t0 = box.offsetTop; }
    drag.L = Math.min(innerWidth - drag.w - 6, Math.max(6, e.clientX - drag.ox)); drag.T = Math.min(innerHeight - drag.h - 24, Math.max(44, e.clientY - drag.oy));
    if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (drag) { drag.raf = 0; box.style.transform = `translate3d(${drag.L - drag.l0}px, ${drag.T - drag.t0}px, 0)`; } });
  });
  const end = e => {
    if (!drag) return; const d = drag; drag = null; box.classList.remove('is-drag');
    if (!d.moved) { if (!open) setOpen(true); else if (e.target.closest('.pb-mini__art, .pb-mini__txt')) openApp(); return; }
    if (d.raf) cancelAnimationFrame(d.raf); box.style.transform = ''; box.style.left = d.L + 'px'; box.style.top = d.T + 'px';
    const r = box.getBoundingClientRect(); pos = { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight }; kvSet('musicFloatPos', pos);
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  const repaint = async () => { await loadRoom(); lastKey = ''; paint(); };
  addEventListener('eve-music', repaint); player.audio.addEventListener('play', paint); player.audio.addEventListener('pause', paint);
  document.addEventListener('route', () => setTimeout(paint, 420)); addEventListener('resize', place);
  box.classList.toggle('is-open', open); await repaint(); requestAnimationFrame(place);
}
