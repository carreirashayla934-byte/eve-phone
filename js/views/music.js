// 音乐 App: search 网易云 / QQ音乐 through the user's Music-Api, play here, keep songs for 一起听.
import { h, icon, toast, sheet, input } from '../ui.js';
import { kvGet, kvSet } from '../db.js';
import { SOURCES, srcName, apiBase, call, search, player, play, toggle, next, prev, lyricAt, listenList, toggleListen } from '../music.js';

const mmss = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';
const key = s => s.source + ':' + s.id;

function apiSheet(after) {
  const q = input('', 'https://你的接口地址'); apiBase().then(v => q.value = v);
  const st = h('small.mu-st');
  const save = async () => {
    const v = q.value.trim().replace(/\/+$/, '');
    if (v && !/^https:\/\//.test(v)) { st.textContent = '要用 https 地址'; return; }
    if (v) { st.textContent = '连接中…'; try { await call('/v1/status', {}, { base: v, timeout: 8000 }); } catch (e) { st.textContent = e.message; return; } }
    await kvSet('musicApi', v); s.close(); toast(v ? '接上了' : '已清空'); after && after();
  };
  const s = sheet('音乐接口', h('div', {}, q, st, h('div.btns', {}, h('button.btn.dark', { onclick: save }, '保存'))));
}

export default {
  id: 'music', title: '音乐', sub: 'music',
  render(el, p, { head }) {
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '音乐接口', onclick: () => apiSheet() }, icon('gear')));
    let src = 'netease', results = [], saved = [], q = '';
    const box = h('div.wrap.mu'); el.append(box);
    const now = h('section.mu-now.glass'), seg = h('div.seg.mu-seg'), sq = input('', '搜歌、歌手', 'search'), res = h('div.mu-l'), keep = h('div.mu-l');
    const keepSec = h('div', {}, h('div.section-t', {}, '一起听'), keep);
    box.append(now, seg, h('div.mu-q', {}, sq), res, keepSec);

    const drawSeg = () => seg.replaceChildren(...SOURCES.map(([v, n]) => h('button' + (src === v ? '.on' : ''), { onclick: () => { if (src === v) return; src = v; drawSeg(); if (q) run(); } }, n)));
    const savedSet = () => new Set(saved.map(key));
    const row = (s, list, inKeep) => {
      const off = s.available === false;
      const playing = player.cur && key(player.cur) === key(s);
      const add = h('button.mu-add', { 'aria-label': '一起听', onclick: async e => { e.stopPropagation(); const on = await toggleListen(s); toast(on ? '放进一起听' : '移出一起听'); } }, icon(inKeep || savedSet().has(key(s)) ? (inKeep ? 'close' : 'check') : 'plus', 16));
      return h('div.mu-r' + (off ? '.off' : '') + (playing ? '.on' : ''), { onclick: () => off ? toast('这首是 VIP 或没有版权，放不了') : play(s, list) },
        s.cover ? h('img.mu-cv', { src: s.cover, loading: 'lazy', alt: '' }) : h('i.mu-cv', {}, icon('music', 18)),
        h('div.t', {}, h('b', {}, s.name), h('span', {}, [(s.artist || []).join(' / '), s.album, inKeep ? srcName(s.source) : ''].filter(Boolean).join(' · '))),
        s.vip ? h('em.mu-vip', {}, 'VIP') : null, add);
    };
    const drawRes = () => res.replaceChildren(...results.map(s => row(s, results)));
    const drawKeep = async () => { saved = await listenList(); keep.replaceChildren(...saved.map(s => row(s, saved, true))); keepSec.style.display = saved.length ? '' : 'none'; drawRes(); };
    const run = async () => {
      q = sq.value.trim(); if (!q) { results = []; drawRes(); return; }
      if (!(await apiBase())) { apiSheet(run); return; }
      res.replaceChildren(h('div.mu-wait', {}, h('span'), h('span'), h('span')));
      try { results = await search(q, src); drawRes(); if (!results.length) res.replaceChildren(h('div.mu-empty', {}, '没有找到')); }
      catch (e) { res.replaceChildren(h('div.mu-empty', {}, e.message)); }
    };
    sq.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sq.blur(); run(); } });

    // now playing
    const bar = h('i.mu-bar', {}, h('b')), tc = h('small.mu-tc'), lyr = h('p.mu-ly'), pp = h('button.mu-pp', { 'aria-label': '播放', onclick: () => toggle() });
    const drawNow = () => {
      const s = player.cur; now.style.display = s ? '' : 'none'; if (!s) return;
      const a = player.audio;
      pp.replaceChildren(svgPlay(!a.paused));
      now.replaceChildren(
        h('div.mu-nt', {}, s.cover ? h('img.mu-big', { src: s.cover, alt: '' }) : h('i.mu-big', {}, icon('music', 26)),
          h('div.t', {}, h('small', {}, srcName(s.source)), h('b', {}, s.name), h('span', {}, (s.artist || []).join(' / ')))),
        lyr, h('div.mu-pg', {}, bar, tc),
        h('div.mu-ct', {}, h('button', { 'aria-label': '上一首', onclick: () => prev() }, svgSkip(-1)), pp, h('button', { 'aria-label': '下一首', onclick: () => next() }, svgSkip(1))));
      tick(); drawRes(); keep.querySelectorAll('.mu-r').forEach((r, i) => r.classList.toggle('on', saved[i] && key(saved[i]) === key(s)));
    };
    const tick = () => { const a = player.audio; const d = a.duration || player.cur?.duration || 0;
      bar.firstChild.style.width = d ? Math.min(100, a.currentTime / d * 100) + '%' : '0';
      tc.textContent = player.err || (player.loading ? '加载中' : `${mmss(a.currentTime)} / ${mmss(d)}`);
      lyr.textContent = lyricAt() || ''; };
    bar.addEventListener('click', e => { const a = player.audio; const r = bar.getBoundingClientRect(); if (a.duration) a.currentTime = (e.clientX - r.left) / r.width * a.duration; });
    const onTime = () => tick();
    player.audio.addEventListener('timeupdate', onTime);
    addEventListener('eve-music', drawNow); addEventListener('eve-listen', drawKeep);
    drawSeg(); drawNow(); drawKeep();
    if (!player.cur) kvGet('musicNow').then(s => { if (s && !player.cur) { player.cur = s; drawNow(); } });
    return () => { player.audio.removeEventListener('timeupdate', onTime); removeEventListener('eve-music', drawNow); removeEventListener('eve-listen', drawKeep); };
  },
};

function svgPlay(playing) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', 22); s.setAttribute('height', 22);
  s.innerHTML = playing ? '<path fill="currentColor" d="M7 5h3.2v14H7zM13.8 5H17v14h-3.2z"/>' : '<path fill="currentColor" d="M8 5.2v13.6L19 12z"/>'; return s;
}
function svgSkip(d) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', 18); s.setAttribute('height', 18);
  s.innerHTML = d > 0 ? '<path fill="currentColor" d="M6 6v12l8.5-6zM16 6h2.2v12H16z"/>' : '<path fill="currentColor" d="M18 6v12l-8.5-6zM8 6H5.8v12H8z"/>'; return s;
}
