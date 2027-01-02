import { maskFor } from '../store.js';
// 音乐 App — layout after the user's refs (2026-12-31): Library home + lens capsule tab bar with a separate search circle
// and a floating mini player (Apple Music iOS 26), white monochrome Now Playing / album list, dark glass pill.
import { h, icon, toast, sheet, input, pop } from '../ui.js';
import { kvGet, kvSet } from '../db.js';
import { chars, avatarUrl, addMessage, messages } from '../store.js';
import { complete, profileFor } from '../api.js';
import { SOURCES, srcName, apiBase, call, search, player, play, toggle, next, prev, lyricAt, listenList, toggleListen, recentList, removeSong, shuffle, loopOne, importPlaylist, importFiles } from '../music.js';

// Today's Pick polaroid (ported from the user's lover repo js/apps/music.js)
const hash = s => { let x = 0; for (const ch of String(s)) x = (x * 31 + ch.charCodeAt(0)) | 0; return Math.abs(x); };
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const escH = s => String(s ?? '').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
function lmCover(s, cls = '') {
  if (s.cover) return `<div class="lm-cover ${cls}"><img src="${escH(s.cover)}" alt=""></div>`;
  const t = s.name || s.title || '♪', a = arts(s) || s.artistText || '', k = hash(t + a), tone = ['#1a1a1d', '#2b2b30', '#e9e9ec', '#cfcfd4', '#0f0f12'][k % 5], dark = ['#1a1a1d', '#2b2b30', '#0f0f12'].includes(tone);
  return `<div class="lm-cover lm-cover--art ${cls}" style="--bg:${tone};--fg:${dark ? '#f2f2f4' : '#151518'};--a:${k % 360}deg"><span class="lm-cover__t">${escH(t.slice(0, 14))}</span><span class="lm-cover__a">${escH(a.slice(0, 18))}</span></div>`;
}

const mmss = s => isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';
const key = s => s ? s.source + ':' + s.id : '';
const arts = s => (s.artist || []).join(' / ');
const svg = (d, n = 22) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', n); s.setAttribute('height', n); s.innerHTML = d; return s; };
const I = {
  one: '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11V9a3 3 0 0 1 3-3h11M16 3l3 3-3 3M19 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/></g><path fill="currentColor" d="M11.2 10.2l1.6-.9h.7v5.4h-1.2v-3.9l-1.1.6z"/>',
  play: '<path fill="currentColor" d="M8 5.2v13.6L19 12z"/>', pause: '<path fill="currentColor" d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z"/>',
  next: '<path fill="currentColor" d="M4 6.5v11l7.5-5.5zM12.5 6.5v11l7.5-5.5z"/>', prev: '<path fill="currentColor" d="M20 6.5v11l-7.5-5.5zM11.5 6.5v11L4 12z"/>',
  shuf: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M4 7h3.5c4 0 5 10 9 10H20M17.5 14.5 20 17l-2.5 2.5M4 17h3.5c1.3 0 2.2-1 3-2.3M20 7h-3.5c-1.3 0-2.2 1-3 2.3M17.5 4.5 20 7l-2.5 2.5"/>',
  heart: '<path fill="none" stroke="currentColor" stroke-width="1.6" d="M12 19.5s-7-4.3-7-9.4A4 4 0 0 1 12 8a4 4 0 0 1 7 2.1c0 5.1-7 9.4-7 9.4z"/>',
  heartF: '<path fill="currentColor" d="M12 19.5s-7-4.3-7-9.4A4 4 0 0 1 12 8a4 4 0 0 1 7 2.1c0 5.1-7 9.4-7 9.4z"/>',
  down: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6 9.5l6 5.5 6-5.5"/>',
  chev: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M9.5 6l6 6-6 6"/>',
  home: '<path fill="currentColor" d="M12 3.6 3.5 10.4V20a1 1 0 0 0 1 1h4.8v-5.6h5.4V21h4.8a1 1 0 0 0 1-1v-9.6z"/>',
  star: '<path fill="currentColor" d="m12 3.2 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.8l-5.4 2.9 1.2-6-4.5-4.2 6.1-.7z"/>',
  clock: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 7.5V12l3 2"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" stroke-width="2"/><path stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="m15.6 15.6 4.6 4.6"/>',
  note: '<path fill="none" stroke="currentColor" stroke-width="1.6" d="M9 17.5V6.2l10-2v11.3"/><circle cx="6.6" cy="17.6" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16.6" cy="15.6" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  more: '<circle cx="6" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="18" cy="12" r="1.5" fill="currentColor"/>',
};
const cover = (s, cls = 'mu-cv') => s?.cover ? h('img.' + cls, { src: s.cover, alt: '', loading: 'lazy' }) : h('i.' + cls, {}, svg(I.note, 18));

function apiSheet(after) {
  const q = input('', 'https://'); apiBase().then(v => q.value = v);
  const st = h('small.mu-st');
  const save = async () => {
    const v = q.value.trim().replace(/\/+$/, '');
    if (v && !/^https:\/\//.test(v)) { st.textContent = '要用 https 地址'; return; }
    if (v) { st.textContent = '连接中…'; try { await call('/v1/status', {}, { base: v, timeout: 8000 }); } catch (e) { st.textContent = e.message; return; } }
    await kvSet('musicApi', v); s.close(); toast(v ? '接上了' : '已清空'); after && after();
  };
  const s = sheet('音乐接口', h('div', {}, q, st, h('div.btns', {}, h('button.btn.dark', { onclick: save }, '保存'))));
}

// 导入: phone songs, a playlist share link, and (rarely) the Music-Api address
function importSheet() {
  const R = (ic, t, fn) => h('button.row', { onclick: fn }, svg(ic, 20), h('div.t', {}, h('b', {}, t)));
  const link = input('', '粘贴歌单分享链接'); const st = h('small.mu-st');
  const go = h('button.btn.dark', { onclick: async () => { if (!link.value.trim()) return; go.disabled = true; st.textContent = '导入中…';
    try { const n = await importPlaylist(link.value); s.close(); toast(n ? `导入 ${n} 首，在 Together 里` : '都已经在了'); } catch (e) { st.textContent = e.message; } go.disabled = false; } }, '导入');
  const files = () => { const i = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.flac,.wav,.aac', multiple: true, style: { position: 'fixed', left: '-9999px' } });
    document.body.append(i); i.onchange = async () => { const fs = [...i.files]; i.remove(); if (!fs.length) return; s.close(); toast(`正在导入 ${fs.length} 首…`);
      try { const n = await importFiles(fs); toast(`导入 ${n} 首，在 Together 里`); } catch (e) { toast(e.message); } }; i.click(); };
  const s = sheet('导入', h('div', {},
    h('div.group-card', { style: { marginTop: 0 } }, R('<path fill="none" stroke="currentColor" stroke-width="1.6" d="M9 17.5V6.2l10-2v11.3"/><circle cx="6.6" cy="17.6" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="16.6" cy="15.6" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/>', '手机里的歌', files)),
    h('div.mu-imp', {}, link, go), st,
    h('button.mu-api', { onclick: () => { s.close(); apiSheet(); } }, '音乐接口')));
}

// waveform bars, fixed per song
function bars(s, n = 54) { let x = 0; for (const ch of key(s)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; const out = []; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; out.push(.25 + ((x >>> 8) % 1000) / 1000 * .75 * (0.55 + 0.45 * Math.sin(i / n * Math.PI))); } return out; }

export default {
  id: 'music', title: '音乐', sub: 'music', header: false, cls: 'mu-view',
  render(el) {
    const TABS = [['home', 'Music', I.home], ['keep', 'Together', I.star], ['recent', 'Recent', I.clock]];
    let tab = 0, src = 'netease', results = [], saved = [], recent = [];
    const top = h('div.mu-top', {}, h('button.vh-back.glass', { 'aria-label': '返回', onclick: () => pop() }, icon('back')), h('button.vh-back.glass.mu-set', { 'aria-label': '导入', onclick: () => importSheet() }, svg('<g stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6 4.5v15M12 4.5v15M18 4.5v15"/></g><g fill="#fff" stroke="currentColor" stroke-width="1.5"><rect x="3.6" y="13" width="4.8" height="3.4" rx="1.7"/><rect x="9.6" y="6.8" width="4.8" height="3.4" rx="1.7"/><rect x="15.6" y="10.8" width="4.8" height="3.4" rx="1.7"/></g>', 22)));
    const pages = h('div.mu-pages');
    const pg = Array.from({ length: 4 }, () => h('div.mu-pg-i'));
    pages.append(...pg);
    // ---- bottom: mini player + lens capsule + search circle
    const mini = h('div.mu-mini.glass');
    const lens = h('i.mu-lens.glass');
    const tabBtns = TABS.map(([id, n, d], i) => h('button.mu-tb', { 'data-i': i }, svg(d, 22), h('span', {}, n)));
    const cap = h('div.mu-cap.glass', {}, lens, ...tabBtns);
    const sbtn = h('button.mu-sc.glass', { 'aria-label': '搜索', onclick: () => go(3) }, svg(I.search, 22));
    const dock = h('div.mu-dock', {}, mini, h('div.mu-bar2', {}, cap, sbtn));
    const full = h('div.mu-full');
    el.append(top, pages, dock, full);

    // ---- paging: pages scroll sideways, the lens follows the finger
    const go = (i, smooth = true) => { if (el.classList.contains('rooming')) hideRoom(); pages.scrollTo({ left: i * pages.clientWidth, behavior: smooth ? 'smooth' : 'instant' }); };
    const syncLens = () => {
      const f = pages.scrollLeft / Math.max(1, pages.clientWidth); tab = Math.round(f);
      const w = cap.clientWidth - 8, n = TABS.length, lw = w / n;
      const pos = Math.min(f, n - 1);
      lens.style.width = lw + 'px'; lens.style.transform = `translateX(${4 + pos * lw}px) scaleX(${1 + Math.min(.18, Math.abs(f - Math.round(f)) * .5)})`;
      lens.style.opacity = f > n - .5 ? Math.max(0, 1 - (f - (n - .5)) * 2) : 1;
      tabBtns.forEach((b, i) => b.classList.toggle('on', i === tab)); sbtn.classList.toggle('on', tab === 3);
      if (tab === 3 && document.activeElement !== sq && !results.length) {}
    };
    pages.addEventListener('scroll', syncLens, { passive: true });
    // drag along the capsule to slide between tabs
    let drag = null;
    cap.addEventListener('pointerdown', e => { drag = { x: e.clientX, moved: false }; cap.setPointerCapture(e.pointerId); cap.classList.add('press'); });
    cap.addEventListener('pointermove', e => { if (!drag) return; if (Math.abs(e.clientX - drag.x) > 6) drag.moved = true; if (!drag.moved) return;
      const r = cap.getBoundingClientRect(); const f = Math.max(0, Math.min(TABS.length - 1, (e.clientX - r.left - 4) / ((r.width - 8) / TABS.length) - .5));
      pages.scrollTo({ left: f * pages.clientWidth, behavior: 'instant' }); });
    const end = e => { if (!drag) return; cap.classList.remove('press');
      const r = cap.getBoundingClientRect(); const i = Math.max(0, Math.min(TABS.length - 1, Math.floor((e.clientX - r.left) / (r.width / TABS.length))));
      drag = null; go(i); };
    cap.addEventListener('pointerup', end); cap.addEventListener('pointercancel', end);

    // ---- rows
    const isOn = s => player.cur && key(player.cur) === key(s);
    // swipe a row left to reveal delete (only rows that belong to a list: opts.from = 'saved' | 'recent')
    const numRow = (s, i, list, opts = {}) => { const r = numRow0(s, i, list, opts); if (!opts.from) return r;
      const del = h('button.mu-del.glass', { 'aria-label': '删除', onclick: async e => { e.stopPropagation(); wrap.classList.add('gone'); setTimeout(() => removeSong(s, opts.from), 260); } }, icon('trash', 18));
      const wrap = h('div.mu-sw', {}, del, r); let x0 = null, y0 = 0, dx = 0, open = false, lock = 0;
      r.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; lock = 0; r.style.transition = 'none'; }, { passive: true });
      r.addEventListener('touchmove', e => { if (x0 == null) return; const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
        if (!lock) lock = Math.abs(mx) > 8 ? 1 : Math.abs(my) > 8 ? 2 : 0; if (lock !== 1) return;
        dx = Math.max(-84, Math.min(0, (open ? -72 : 0) + mx)); r.style.transform = `translateX(${dx}px)`; }, { passive: true });
      r.addEventListener('touchend', () => { if (x0 == null) return; x0 = null; r.style.transition = ''; if (lock !== 1) return; open = dx < -36; r.style.transform = open ? 'translateX(-72px)' : ''; wrap.classList.toggle('open', open); });
      r.addEventListener('click', e => { if (open) { e.stopImmediatePropagation(); open = false; r.style.transform = ''; wrap.classList.remove('open'); } }, true);
      return wrap; };
    const numRow0 = (s, i, list, opts = {}) => h('div.mu-nr' + (s.available === false ? '.off' : '') + (isOn(s) ? '.on' : ''), { onclick: () => s.available === false ? toast('这首是 VIP 或没有版权，放不了') : play(s, list) },
      h('span.mu-no', {}, isOn(s) ? svg('<rect x="5" y="9" width="2.4" height="9" rx="1" fill="currentColor"/><rect x="10.8" y="5" width="2.4" height="13" rx="1" fill="currentColor"/><rect x="16.6" y="11" width="2.4" height="7" rx="1" fill="currentColor"/>', 16) : String(i + 1).padStart(2, '0')),
      h('div.t', {}, h('b', {}, s.name), h('span', {}, [arts(s), opts.src ? srcName(s.source) : '', s.duration ? mmss(s.duration) : ''].filter(Boolean).join(' · '))),
      s.vip ? h('em.mu-vip', {}, 'VIP') : null,
      opts.add ? h('button.mu-add', { 'aria-label': '一起听', onclick: async e => { e.stopPropagation(); const on = await toggleListen(s); toast(on ? '放进一起听' : '移出一起听'); } }, svg(saved.some(x => key(x) === key(s)) ? I.heartF : I.heart, 17)) : null,
      opts.del ? h('button.mu-add', { 'aria-label': '移出', onclick: async e => { e.stopPropagation(); await toggleListen(s); } }, svg(I.more, 17)) : null);

    // home — layout after the user's pick (dribbble 45287539, 2nd screen "Explore"): records along an arc, titles tilted with it,
    // the centre one opens into a pill with Play; drag up/down to turn the wheel. Songs = 一起听 + 最近.
    let wf = 0, wheelEl = null, wheelItems = [], wheelList = [];
    const wheelPool = () => [...saved, ...recent.filter(r => !saved.some(x => key(x) === key(r)))];
    const layWheel = () => {
      if (!wheelEl) return; const H = wheelEl.clientHeight || 560, R = 380, cx = 70 + R, cy = H / 2, cur = Math.round(wf);
      wheelItems.forEach((n, i) => {
        const d = i - wf, a = d * 0.29, x = cx - R * Math.cos(a), y = cy + R * Math.sin(a), on = i === cur && Math.abs(d) < .5;
        const ad = Math.abs(d); n.style.transform = `translate(${x - 46}px, ${y - 46}px) scale(${Math.max(.6, 1 - ad * .14).toFixed(3)})`; n.style.opacity = Math.pow(.42, ad).toFixed(2); n.querySelector('.mw-disc').style.filter = ad < .3 ? '' : `grayscale(1) contrast(${Math.max(.3, 1 - ad * .3).toFixed(2)}) brightness(${(1 + ad * .32).toFixed(2)}) blur(${Math.min(3.5, ad * 1.1).toFixed(2)}px)`;
        n.style.zIndex = 50 - Math.round(Math.abs(d) * 10); n.classList.toggle('on', on);
        n.querySelector('.mw-t').style.transform = on ? 'none' : `rotate(${(-a * 180 / Math.PI).toFixed(1)}deg)`;
        n.style.display = Math.abs(d) > 4 ? 'none' : '';
      });
    };
    const snapWheel = to => { const n = wheelItems.length; if (!n) return; to = Math.max(0, Math.min(n - 1, Math.round(to))); const from = wf, t0 = performance.now();
      const st = t => { const k = Math.min(1, (t - t0) / 260), e = 1 - Math.pow(1 - k, 3); wf = from + (to - from) * e; layWheel(); if (k < 1) requestAnimationFrame(st); }; requestAnimationFrame(st); };
    let wheelSig = '';
    const drawHome = () => {
      const pool = wheelPool(), sig = pool.map(key).join(',');
      if (wheelEl && sig === wheelSig && wheelEl.isConnected) { wheelItems.forEach((n, i) => { n.querySelector('.mw-play').textContent = isOn(wheelList[i]) && !player.audio.paused ? 'Pause' : 'Play'; }); return; }
      wheelSig = sig; wheelList = pool; if (!wheelEl) { const ci = wheelList.findIndex(x => isOn(x)); wf = ci >= 0 ? ci : Math.min(2, wheelList.length - 1); } wf = Math.max(0, Math.min(wf, wheelList.length - 1));
      wheelEl = h('div.mw');
      wheelItems = wheelList.map((s, i) => h('div.mw-i', { onclick: () => { if (Math.round(wf) !== i) snapWheel(i); } },
        h('i.mw-disc', {}, s.cover ? h('img', { src: s.cover, alt: '' }) : h('span', {}, (s.name || '♪').slice(0, 1)), h('b')),
        h('div.mw-t', {}, h('div', {}, h('b', {}, s.name), h('span', {}, arts(s))),
          h('button.mw-play', { onclick: e => { e.stopPropagation(); if (isOn(s)) toggle(); else play(s, wheelList); } }, isOn(s) && !player.audio.paused ? 'Pause' : 'Play'))));
      wheelEl.append(...wheelItems);
      let dr = null;
      wheelEl.addEventListener('pointerdown', e => { dr = { y: e.clientY, f: wf, t: performance.now(), v: 0, ly: e.clientY }; });
      wheelEl.addEventListener('pointermove', e => { if (!dr) return; const now = performance.now(); dr.v = (e.clientY - dr.ly) / Math.max(1, now - dr.t); dr.t = now; dr.ly = e.clientY;
        wf = Math.max(-.4, Math.min(wheelList.length - .6, dr.f - (e.clientY - dr.y) / 96)); layWheel(); });
      const up = () => { if (!dr) return; const fl = wf - dr.v * 2.2; dr = null; snapWheel(fl); };
      wheelEl.addEventListener('pointerup', up); wheelEl.addEventListener('pointercancel', up);
      wheelEl.addEventListener('wheel', e => { e.preventDefault(); wf = Math.max(0, Math.min(wheelList.length - 1, wf + e.deltaY / 200)); layWheel(); clearTimeout(wheelEl._t); wheelEl._t = setTimeout(() => snapWheel(wf), 120); }, { passive: false });
      pg[0].replaceChildren(h('div.mw-head', {}, h('h1.mu-h1', {}, 'Music')), wheelList.length ? wheelEl : h('div.mu-empty', {}, '音乐'));
      requestAnimationFrame(layWheel);
    };
    // 一起听 (album page)
    // 一起听 — the whole page is a honeycomb of characters (after dribbble 47243496, 2nd screen); outer cells fade.
    // Tap one → the bubble flies to the centre → "等待对方加入" → the room: both avatars wearing headphones + the player.
    const drawKeep = async () => {
      const cs = await chars(); const comb = h('div.hc');
      const W = Math.min(innerWidth, 480) - 40, Z = 78, GX = Z + 12, GY = Z + 16, per = Math.max(2, Math.floor((W + 12) / GX));
      // honeycomb rows: per, per-1, per, per-1 … each row centred, odd rows sit in the gaps
      const slots = []; for (let r = 0, k = 0; k < cs.length; r++) { const n = Math.min(r % 2 ? per - 1 : per, cs.length - k); for (let q = 0; q < n; q++, k++) slots.push([r, q, n]); }
      const rows = (slots[slots.length - 1]?.[0] ?? 0) + 1, Hh = rows * GY + 24;
      comb.style.height = Hh + 'px';
      const midX = W / 2, midY = Hh / 2;
      for (const [k, c] of cs.entries()) {
        const [r, q, n] = slots[k], x = W / 2 + (q - (n - 1) / 2) * GX, y = 8 + r * GY + Z / 2;
        const dist = Math.min(1, Math.hypot((x - midX) / (W / 2), (y - midY) / Math.max(Hh / 2, GY))), z = Math.round(Z * (1.08 - dist * .22));
        const u = await avatarUrl(c), nm = c.remark || c.name || '·';
        const b = h('button.hc-i', { onclick: e => joinRoom(c, b.querySelector('i')) },
          h('i', {}, u ? h('img', { src: u, alt: '' }) : h('span', {}, nm.slice(0, 1))), h('small', {}, nm));
        b.style.setProperty('--z', z + 'px'); b.style.left = (x - z / 2) + 'px'; b.style.top = (y - z / 2) + 'px';
        b.style.opacity = Math.max(.28, 1 - dist * .55).toFixed(2);
        comb.append(b);
      }
      // 收藏: the hearted songs sit right under the honeycomb (user 2027-01-02)
      pg[1].replaceChildren(h('h1.mu-h1', {}, 'Together'), cs.length ? comb : h('div.mu-empty', {}, '一起听'),
        h('div.mu-fav-h', {}, h('b', {}, '收藏'), h('small', {}, 'Saved · ' + saved.length)),
        saved.length ? h('div.mu-l', {}, ...saved.map((s, i) => numRow(s, i, saved, { add: true, src: true, from: 'saved' }))) : h('div.mu-empty', {}, '收藏'));
    };
    // ---- the listening room
    const room = h('div.mu-room'); el.append(room);
    // shared wired earbuds (after the user's screen recording 2026-12-31): one bud at each outer ear, cords meet in a Y below
    const CORD = '<svg class="rm-cord" viewBox="0 0 220 132"><g fill="none" stroke="#8a8a90" stroke-width="1.3" stroke-linecap="round"><path d="M44 48C26 96 76 116 110 120"/><path d="M176 48C194 96 144 116 110 120"/><path d="M110 120V132"/></g><rect x="38" y="34" width="10" height="16" rx="5" fill="#fff" stroke="rgba(0,0,0,.22)" stroke-width=".7"/><rect x="172" y="34" width="10" height="16" rx="5" fill="#fff" stroke="rgba(0,0,0,.22)" stroke-width=".7"/><circle cx="110" cy="120" r="2.2" fill="#fff" stroke="rgba(0,0,0,.25)" stroke-width=".6"/></svg>';
    let roomT = 0, roomAt = 0, roomEls = null, openedRoom = false;
    const avEl = (u, nm, cls) => { const a = h('div.rm-av' + cls); a.innerHTML = `<i>${u ? `<img src="${u}" alt="">` : `<span>${(nm || '·').slice(0, 1)}</span>`}</i><b class="rm-dots"><u></u><u></u><u></u></b>`; return a; };
    async function joinRoom(c, from, quick = false) {
      const u = await avatarUrl(c), nm = c.remark || c.name || 'TA';
      const mk = await maskFor(c.id); let mu = ''; try { mu = mk.avatar ? await (await import('../db.js')).blobUrl(mk.avatar) : ''; } catch {}
      // fly the tapped bubble to the centre
      if (from) { const r = from.getBoundingClientRect(), f = from.cloneNode(true); f.className = 'rm-fly'; Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        document.body.append(f); requestAnimationFrame(() => { Object.assign(f.style, { left: (innerWidth / 2 - 66) + 'px', top: (innerHeight * .3 - 66) + 'px', width: '132px', height: '132px' }); });
        setTimeout(() => f.remove(), 650); }
      await kvSet('listenWith', c.id);
      const him = avEl(u, nm, '.him'), me = avEl(mu, mk.name || '我', '.me');
      const st = h('p.rm-st', {}, `等待 ${nm} 加入…`), time = h('small.rm-time'), ttl = h('div.rm-ttl');
      const body = h('div.rm-body'), say = h('div.rm-say.him'), sayMe = h('div.rm-say.me'), says = h('div.rm-says', {}, sayMe, say);
      const pair = h('div.rm-pair.wait', {}, me, him); pair.insertAdjacentHTML('beforeend', CORD);
      const ti = h('input.rm-in', { placeholder: '和' + nm + '说…', enterkeyhint: 'send' });
      const histB = h('button.rm-send.glass', { 'aria-label': '聊天记录', onclick: () => roomLog() }, icon('chat', 18));
      const sendB = h('button.rm-send.glass', { 'aria-label': '发送', onclick: () => roomSay() }, icon('send', 18));
      ti.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); roomSay(); } });
      room.replaceChildren(h('div.rm-top', {}, h('button', { 'aria-label': '收起', onclick: hideRoom }, svg(I.down, 24)), ttl, h('button', { 'aria-label': '结束一起听', onclick: leave }, icon('close', 18))),
        pair, says, st, body, h('div.rm-chat', {}, h('div.rm-bar.glass', {}, histB, ti, sendB)));
      // keyboard, this room only (user 2027-01-03): the room holds still against iOS's pan and just the input bar sits on the keyboard; event-driven, nothing global
      { const bar = ti.parentElement, vv = window.visualViewport; let nb = 0;
        const fit = () => { if (!vv) return; room.style.transform = vv.offsetTop ? `translateY(${vv.offsetTop}px)` : ''; const d = vv.height - 10 - nb; bar.style.transform = d < 0 ? `translateY(${d}px)` : ''; };
        ti.addEventListener('focus', () => { room.style.transform = bar.style.transform = ''; nb = bar.getBoundingClientRect().bottom; vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); fit(); });
        ti.addEventListener('blur', () => { vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit); room.style.transform = bar.style.transform = ''; }); }
      room.classList.add('show'); el.classList.add('rooming'); roomEls = { body, time, st, ttl, nm, c, say, sayMe, ti, mk };
      if (quick) { pair.classList.remove('wait'); const rm = await kvGet('listenRoom', null); roomAt = rm?.at || Date.now(); stLine(); drawRoom(); clearInterval(roomT); roomT = setInterval(() => { stLine(); roomTick(); }, 1000); drawMini(); return; }
      setTimeout(async () => {
        if (!room.classList.contains('show')) return;
        pair.classList.remove('wait'); st.textContent = `${nm} 已加入`; window.eveBeep?.('send');
        roomAt = Date.now(); await kvSet('listenRoom', { cid: c.id, at: roomAt }); drawMini(); dispatchEvent(new CustomEvent('eve-music'));
        if (!player.cur) { const q = saved.length ? saved : recent; if (q[0]) play(q[0], q); }
        setTimeout(() => { stLine(); drawRoom(); hisLine(); }, 900);
        clearInterval(roomT); roomT = setInterval(() => { stLine(); roomTick(); }, 1000);
      }, 2300);
    }
    function stLine() { if (!roomEls) return; const m = Math.floor((Date.now() - roomAt) / 60000); roomEls.ttl.replaceChildren(h('b', {}, 'Listening Together'), h('small', {}, m < 1 ? 'just now' : `${m} min`)); roomEls.st.textContent = ''; roomEls.st.hidden = true; }
    async function hisLine() {
      const R = roomEls; if (!R || !player.cur) return;
      try {
        const p = await profileFor('chat'); if (!p) return; const s0 = player.cur;
        const t = await complete(p, [{ role: 'system', content: `你是「${R.c.name}」。${R.c.persona ? '你的设定：' + String(R.c.persona).slice(0, 500) : ''}\n你们刚戴上同一副耳机，一起听《${s0.name}》- ${arts(s0)}。用你的口吻对她说一两句话（20~40 字），像你平时发消息那样自然，只输出这句话本身，不要引号、动作和括号。` }, { role: 'user', content: '（耳机里开始放歌了）' }], { stream: false, max_tokens: 200, feature: '一起听' });
        const line = String(t || '').replace(/<状态>[\s\S]*$/, '').replace(/[（(][^）)]*[）)]/g, '').replace(/^["「“]|["」”]$/g, '').split('\n')[0].trim().slice(0, 40);
        if (line && roomEls === R) pop(R.say, line);
      } catch {}
    }
    async function leave() { clearInterval(roomT); cancelAnimationFrame(dRaf); room.classList.remove('show'); el.classList.remove('rooming'); roomEls = null; await kvSet('listenRoom', null); drawMini(); dispatchEvent(new CustomEvent('eve-music')); }
    // the room keeps going when you look elsewhere; the player and the mini bar bring it back
    function hideRoom() { room.classList.remove('show'); el.classList.remove('rooming'); drawMini(); }
    function showRoom() { openedRoom = true; if (!roomEls) return false; closeFull(); room.classList.add('show'); el.classList.add('rooming'); drawRoom(); return true; }
    // a line pops up under the speaker's avatar and fades after a few seconds (both sides)
    function pop(el2, text, ms) { clearTimeout(el2._t); el2.classList.remove('show'); void el2.offsetWidth; el2.replaceChildren(h('p', {}, text)); el2.classList.add('show');
      return new Promise(r => { el2._t = setTimeout(() => { el2.classList.remove('show'); r(); }, ms || Math.min(7000, 2600 + text.length * 90)); }); }
    // 一起听聊天: its own conversation (kept apart from the chat, user 2027-01-02), built with the same prompt as messages
    const RK = id => 'roomChat:' + id;
    async function roomSay() {
      const R = roomEls; if (!R) return; const t = R.ti.value.trim(); if (!t) return; R.ti.value = '';
      pop(R.sayMe, t);
      const log = (await kvGet(RK(R.c.id), [])) || []; log.push({ role: 'user', content: t, at: Date.now() }); await kvSet(RK(R.c.id), log.slice(-200));
      if (R.busy) return; R.busy = true;
      try {
        await new Promise(r => setTimeout(r, 900));
        const all = (await kvGet(RK(R.c.id), [])) || []; const hist = all.slice(-30).map(m => ({ role: m.role, content: m.content }));
        let input = ''; while (hist.length && hist[hist.length - 1].role === 'user') input = hist.pop().content + (input ? '\n' + input : '');
        const { build } = await import('../prompt.js'); const { messages: pr } = await build({ scene: 'chat', char: R.c, history: hist, input });
        const s0 = player.cur;
        pr.push({ role: 'system', content: `（你们正戴着同一副耳机一起听${s0 ? '《' + s0.name + '》- ' + arts(s0) : '歌'}，边听边聊。像平时发消息一样回 1~3 条，每条单独一行，短、自然；不要动作和括号，不要状态块和任何特殊行。）` });
        const p = await profileFor('chat'); const out = await complete(p, pr, { stream: false, feature: '一起听' });
        const lines = String(out || '').replace(/<状态>[\s\S]*$/, '').split('\n').map(x => x.trim()).filter(x => x && !/^\[.*?\]/.test(x) && !/^(好感度|焦虑值|占有欲|性欲值|表面|心声)/.test(x)).map(x => x.replace(/[（(][^）)]*[）)]/g, '').trim()).filter(Boolean).slice(0, 3);
        for (const ln of lines) {
          const L = (await kvGet(RK(R.c.id), [])) || []; L.push({ role: 'assistant', content: ln, at: Date.now() }); await kvSet(RK(R.c.id), L.slice(-200));
          if (roomEls !== R) break; await pop(R.say, ln.split(/\s*\/\/\s*/)[0]);
        }
      } catch (e) { toast('他没接上：' + (e.message || '')); }
      R.busy = false;
    }
    async function roomLog() {
      const R = roomEls; if (!R) return; const mine = R.mk?.name || '我';
      const ms = ((await kvGet(RK(R.c.id), [])) || []).filter(m => m.at >= roomAt - 1000);
      sheet('一起听', h('div.rm-hist', {}, ...(ms.length ? ms.map(m => h('div.rm-hm' + (m.role === 'user' ? '.me' : ''), {}, h('small', {}, m.role === 'user' ? mine : R.nm), h('p', {}, String(m.content).split(/\s*\/\/\s*/)[0]))) : [h('div.mu-empty', {}, '一起听')])));
    }
    let rProg = null, rTA = null, rTB = null, rLyr = null;
    function drawRoom() {
      if (!roomEls) return; const s = player.cur, a = player.audio;
      if (!s) { roomEls.body.replaceChildren(h('button.rm-add', { onclick: () => { leave(); go(3); } }, '去找一首歌')); return; }
      const rw = bars(s); rProg = h('div.mu-wave', {}, ...rw.map(v => h('i', { style: { height: (v * 100).toFixed(0) + '%' } }))); rTA = h('small'); rTB = h('small'); rLyr = h('p.mu-fl');
      rProg.addEventListener('click', e => { const r = rProg.getBoundingClientRect(); if (a.duration) a.currentTime = (e.clientX - r.left) / r.width * a.duration; });
      const disc = h('div.rm-disc', {}, h('i', {}, s.cover ? h('img', { src: s.cover, alt: '' }) : null), h('b'));
      discDrag(disc); roomEls.disc = disc;
      const fav = saved.some(x => key(x) === key(s));
      roomEls.body.replaceChildren(h('div.rm-cv', {}, h('div.rm-deck', {}, disc, cover(s, 'rm-img'))),
        h('div.mu-ft', {}, h('button.mu-fh-h', { 'aria-label': '一起听', onclick: async () => { await toggleListen(s); } }, svg(fav ? I.heartF : I.heart, 24)), h('div', {}, h('h2', {}, s.name), h('span', {}, arts(s))), h('button.mu-fh-h', { 'aria-label': '更多', onclick: () => apiSheet() }, svg(I.more, 22))),
        rLyr, rProg, h('div.mu-ftm', {}, rTA, rTB),
        h('div.mu-fc', {}, h('button', { 'aria-label': '随机', onclick: () => { const q = shuffle(player.queue.length ? player.queue : [s]); player.queue = q; toast('随机播放'); } }, svg(I.shuf, 22)),
          (() => { const b = h('button.mu-one' + (player.audio.loop ? '.on' : ''), { 'aria-label': '单曲循环', onclick: () => { const on = loopOne(); b.classList.toggle('on', on); toast(on ? '单曲循环' : '列表循环'); } }, svg(I.one, 22)); return b; })(),
          h('button', { 'aria-label': '上一首', onclick: () => prev() }, svg(I.prev, 30)),
          h('button.mu-fpp', { 'aria-label': '播放', onclick: () => toggle() }, svg(a.paused ? I.play : I.pause, 30)),
          h('button', { 'aria-label': '下一首', onclick: () => next() }, svg(I.next, 30)),
          h('button', { 'aria-label': '一起听列表', onclick: () => { hideRoom(); go(1); } }, svg(I.star, 20))));
      roomTick();
    }
    // the record: turns on its own while the song plays; a finger can grab and turn it
    let dAng = 0, dGrab = null, dRaf = 0, dLast = 0;
    function discDrag(d) {
      d.addEventListener('pointerdown', e => { e.stopPropagation(); const r = d.getBoundingClientRect(); dGrab = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, a: Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2), base: dAng }; d.setPointerCapture(e.pointerId); });
      d.addEventListener('pointermove', e => { if (!dGrab) return; const a = Math.atan2(e.clientY - dGrab.cy, e.clientX - dGrab.cx); dAng = dGrab.base + (a - dGrab.a) * 180 / Math.PI; d.style.transform = `rotate(${dAng}deg)`; });
      const up = () => { dGrab = null; }; d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
      cancelAnimationFrame(dRaf); dLast = performance.now();
      const loop = t => { const dt = t - dLast; dLast = t; if (!dGrab && roomEls?.disc === d && !player.audio.paused) { dAng += dt * .045; d.style.transform = `rotate(${dAng}deg)`; } if (d.isConnected || roomEls) dRaf = requestAnimationFrame(loop); };
      dRaf = requestAnimationFrame(loop);
    }
    function roomTick() { if (!roomEls || !rProg) return; const a = player.audio, d = a.duration || player.cur?.duration || 0, p = d ? a.currentTime / d : 0;
      const k = Math.round(p * rProg.children.length); [...rProg.children].forEach((b, i) => b.classList.toggle('on', i < k));
      rTA.textContent = player.loading ? '加载中' : mmss(a.currentTime); rTB.textContent = mmss(d); rLyr.textContent = player.err || lyricAt() || ''; }
    const drawRecent = () => pg[2].replaceChildren(...[h('h1.mu-h1', {}, 'Recent'), h('div.mu-l', {}, ...recent.map((s, i) => numRow(s, i, recent, { add: true, src: true, from: 'recent' }))), recent.length ? null : h('div.mu-empty', {}, '最近播放')].filter(Boolean));
    // search
    const seg = h('div.seg.mu-seg'), sq = input('', '歌名、歌手', 'search'), res = h('div.mu-l');
    pg[3].append(h('h1.mu-h1', {}, 'Search'), h('div.mu-q', {}, sq), seg, res);
    const drawSeg = () => seg.replaceChildren(...SOURCES.map(([v, n]) => h('button' + (src === v ? '.on' : ''), { onclick: () => { if (src === v) return; src = v; drawSeg(); if (sq.value.trim()) run(); } }, n)));
    const drawRes = () => res.replaceChildren(...results.map((s, i) => numRow(s, i, results, { add: true })));
    const run = async () => {
      const q = sq.value.trim(); if (!q) { results = []; drawRes(); return; }
      res.replaceChildren(h('div.mu-wait', {}, h('span'), h('span'), h('span')));
      try { results = await search(q, src); drawRes(); if (!results.length) res.replaceChildren(h('div.mu-empty', {}, '没有找到')); }
      catch (e) { res.replaceChildren(h('div.mu-empty', {}, e.message)); }
    };
    sq.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sq.blur(); run(); } });

    // ---- mini player (dark glass pill) + full Now Playing
    // mini bar (QQ音乐 ref IMG_2812/2813): slim pill — cover, scrolling title, ♡, play, list; tap → card with vinyl, lyric, progress, controls
    let miniBig = false, mProg = null, mTA = null, mTB = null, mLyr = null;
    const drawMini = () => {
      const s = player.cur; mini.classList.toggle('show', !!s); if (!s) return;
      const a = player.audio, on = saved.some(x => key(x) === key(s));
      mini.classList.toggle('big', miniBig);
      const heart = h('button', { 'aria-label': '一起听', onclick: e => { e.stopPropagation(); toggleListen(s); } }, svg(on ? I.heartF : I.heart, 24));
      const pp = h('button' + (miniBig ? '.mb-pp' : ''), { 'aria-label': '播放', onclick: e => { e.stopPropagation(); toggle(); } }, svg(a.paused ? I.play : I.pause, miniBig ? 26 : 24));
      const listB = h('button', { 'aria-label': '列表', onclick: e => { e.stopPropagation(); go(1); } }, svg('<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M4 6.5h16M4 12h11M4 17.5h9M17 15v5l3.5-2.5z"/>', 24));
      if (!miniBig) {
        const t = (roomEls ? `与 ${roomEls.nm} 一起听 · ` : '') + `${s.name}${arts(s) ? ' - ' + arts(s) : ''}`;
        mini.classList.toggle('together', !!roomEls);
        mini.replaceChildren(h('div.mu-mi', { onclick: () => { if (roomEls) { showRoom(); return; } miniBig = true; drawMini(); } }, cover(s, 'mu-mcv'), h('div.mq', {}, h('span', {}, t + '\u2003\u2003\u2003' + t))), heart, pp, listB);
        return;
      }
      mProg = h('div.mb-bar', {}, h('i'), h('b')); mTA = h('small'); mTB = h('small'); mLyr = h('p.mb-lyr');
      mProg.addEventListener('click', e => { const r = mProg.getBoundingClientRect(); if (a.duration) a.currentTime = (e.clientX - r.left) / r.width * a.duration; });
      mini.replaceChildren(
        h('div.mb-top', { onclick: () => openFull() }, h('div.mb-art', {}, h('i.mb-disc'), cover(s, 'mb-cv')),
          h('div.mb-t', {}, h('b', {}, s.name), h('span', {}, arts(s)), mLyr),
          h('button.mb-x', { 'aria-label': '收起', onclick: e => { e.stopPropagation(); miniBig = false; drawMini(); } }, svg(I.down, 24))),
        mProg, h('div.mb-tm', {}, mTA, mTB),
        h('div.mb-c', {}, heart, h('button', { 'aria-label': '上一首', onclick: () => prev() }, svg(I.prev, 26)), pp, h('button', { 'aria-label': '下一首', onclick: () => next() }, svg(I.next, 26)), listB));
      miniTick();
    };
    const miniTick = () => {
      if (!miniBig || !mProg) return; const a = player.audio, d = a.duration || player.cur?.duration || 0, p = d ? a.currentTime / d : 0;
      mProg.querySelector('i').style.width = (p * 100).toFixed(2) + '%'; mProg.querySelector('b').style.left = (p * 100).toFixed(2) + '%';
      mTA.textContent = player.loading ? '加载中' : mmss(a.currentTime); mTB.textContent = mmss(d); mLyr.textContent = player.err || lyricAt() || '';
    };
    let wave = [], waveEl = null, tA = null, tB = null, lyr = null, fullOpen = false;
    const drawFull = () => {
      const s = player.cur; if (!s) return; const a = player.audio; const on = saved.some(x => key(x) === key(s));
      wave = bars(s); waveEl = h('div.mu-wave', {}, ...wave.map(v => h('i', { style: { height: (v * 100).toFixed(0) + '%' } })));
      waveEl.addEventListener('click', e => { const r = waveEl.getBoundingClientRect(); if (a.duration) a.currentTime = (e.clientX - r.left) / r.width * a.duration; });
      tA = h('small'); tB = h('small'); lyr = h('p.mu-fl');
      full.replaceChildren(h('div.mu-fh', {}, h('button', { 'aria-label': '收起', onclick: () => closeFull() }, svg(I.down, 24)), h('b', {}, 'Now Playing'), h('small', {}, srcName(s.source))),
        h('div.mu-fcv', {}, cover(s, 'mu-fimg')),
        h('div.mu-ft', {}, h('button.mu-fh-h', { 'aria-label': '一起听', onclick: async () => { await toggleListen(s); } }, svg(on ? I.heartF : I.heart, 24)), h('div', {}, h('h2', {}, s.name), h('span', {}, arts(s))), h('button.mu-fh-h', { 'aria-label': '更多', onclick: () => apiSheet() }, svg(I.more, 22))),
        lyr, waveEl, h('div.mu-ftm', {}, tA, tB),
        h('div.mu-fc', {}, h('button', { 'aria-label': '随机', onclick: () => { const q = shuffle(player.queue.length ? player.queue : [s]); player.queue = q; toast('随机播放'); } }, svg(I.shuf, 22)),
          (() => { const b = h('button.mu-one' + (player.audio.loop ? '.on' : ''), { 'aria-label': '单曲循环', onclick: () => { const on = loopOne(); b.classList.toggle('on', on); toast(on ? '单曲循环' : '列表循环'); } }, svg(I.one, 22)); return b; })(),
          h('button', { 'aria-label': '上一首', onclick: () => prev() }, svg(I.prev, 30)),
          h('button.mu-fpp', { 'aria-label': '播放', onclick: () => toggle() }, svg(a.paused ? I.play : I.pause, 30)),
          h('button', { 'aria-label': '下一首', onclick: () => next() }, svg(I.next, 30)),
          h('button', { 'aria-label': '一起听列表', onclick: () => { closeFull(); go(1); } }, svg(I.star, 20))));
      tick();
    };
    const tick = () => {
      if (!fullOpen || !waveEl) return; const a = player.audio, d = a.duration || player.cur?.duration || 0, p = d ? a.currentTime / d : 0;
      const k = Math.round(p * wave.length); [...waveEl.children].forEach((b, i) => b.classList.toggle('on', i < k));
      tA.textContent = player.loading ? '加载中' : mmss(a.currentTime); tB.textContent = mmss(d); lyr.textContent = player.err || lyricAt() || '';
    };
    const openFull = () => { if (showRoom()) return; fullOpen = true; drawFull(); full.classList.add('show'); };
    const closeFull = () => { fullOpen = false; full.classList.remove('show'); };
    let fy = null; full.addEventListener('touchstart', e => { fy = e.touches[0].clientY; }, { passive: true });
    full.addEventListener('touchend', e => { if (fy != null && e.changedTouches[0].clientY - fy > 90 && e.target.closest('.mu-fh,.mu-fcv')) closeFull(); fy = null; }, { passive: true });

    const onMusic = () => { drawMini(); if (fullOpen) drawFull(); if (roomEls && rProg !== undefined && room.querySelector('.rm-body').childElementCount) drawRoom(); drawHome(); drawKeep(); drawRecent(); drawRes(); };
    const onList = async () => { saved = await listenList(); recent = await recentList(); onMusic(); };
    const onTime = () => { tick(); miniTick(); roomTick(); };
    player.audio.addEventListener('timeupdate', onTime);
    addEventListener('eve-music', onMusic); addEventListener('eve-listen', onList);
    drawSeg(); onList().then(() => requestAnimationFrame(syncLens));
    kvGet('listenRoom', null).then(async rm => { if (!rm?.cid || roomEls) return; const c = (await chars()).find(x => x.id === rm.cid); if (c) { await joinRoom(c, null, true); if (!openedRoom) hideRoom(); else showRoom(); } });
    window.eveOpenRoom = () => showRoom();
    if (!player.cur) kvGet('musicNow').then(s => { if (s && !player.cur) { player.cur = s; drawMini(); } });
    addEventListener('resize', syncLens);
    return () => { clearInterval(roomT); window.eveOpenRoom = null; player.audio.removeEventListener('timeupdate', onTime); removeEventListener('eve-music', onMusic); removeEventListener('eve-listen', onList); removeEventListener('resize', syncLens); };
  },
};
