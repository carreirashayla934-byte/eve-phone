// 音乐: MoTeam-cn/Music-Api (self-hosted, JSONP, no CORS) — 网易云 / QQ音乐. One shared player for the whole app.
// kv 'musicApi' = base url · 'listenList' = [{source,id,name,artist,album,cover}] (一起听 playlist) · 'musicNow' = last song
import { kvGet, kvSet } from './db.js';

export const SOURCES = [['netease', '网易云'], ['tencent', 'QQ音乐']];
export const srcName = s => (SOURCES.find(x => x[0] === s) || [, ''])[1];
export async function apiBase() { return String((await kvGet('musicApi', '')) || '').trim().replace(/\/+$/, ''); }
const https = u => location.protocol === 'https:' ? String(u || '').replace(/^http:\/\//, 'https://') : String(u || '');

let seq = 0;
export async function call(path, params = {}, { timeout = 12000, base } = {}) {
  base = base || await apiBase(); if (!base) { const e = new Error('还没填音乐接口地址'); e.code = 'noapi'; throw e; }
  return new Promise((res, rej) => {
    const cb = '__evm' + (++seq) + Date.now().toString(36);
    const q = new URLSearchParams({ ...params, origin: (location.hostname || 'eve').slice(0, 64), callback: cb });
    const s = document.createElement('script'); let t;
    const end = () => { clearTimeout(t); try { delete window[cb]; } catch { window[cb] = undefined; } s.remove(); };
    window[cb] = j => { end(); if (j && j.code === 0) res(j.data); else { const e = new Error(j?.code === 3002 ? '这首是 VIP 或没有版权，放不了' : (j?.message || '接口出错')); e.code = j?.code; rej(e); } };
    s.onerror = () => { end(); rej(new Error('接口连不上')); };
    t = setTimeout(() => { end(); rej(new Error('接口超时')); }, timeout);
    s.src = base + path + '?' + q; document.head.append(s);
  });
}
export const search = (q, source, page = 1) => call('/v1/search', { q, source, page, size: 20 }).then(d => (d?.list || []).map(s => ({ ...s, cover: https(s.cover) })));
export async function urlOf(s) {
  try { const d = await call('/v1/song/url', { id: s.id, source: s.source }); if (d?.url) return https(d.url); throw new Error('没有播放地址'); }
  catch (e) { if (s.source === 'netease' && e.code !== 3002) return `https://music.163.com/song/media/outer/url?id=${s.id}.mp3`; throw e; }
}
export function parseLrc(txt) {
  const out = [];
  for (const ln of String(txt || '').split('\n')) {
    const tags = [...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]; if (!tags.length) continue;
    const words = ln.replace(/\[[^\]]*\]/g, '').trim(); if (!words) continue;
    for (const m of tags) out.push({ t: +m[1] * 60 + +m[2], w: words });
  }
  return out.sort((a, b) => a.t - b.t);
}

// ---------- player ----------
const audio = new Audio(); audio.preload = 'auto';
export const player = { audio, cur: null, queue: [], lrc: [], err: '', loading: false };
const emit = () => dispatchEvent(new CustomEvent('eve-music'));
['play', 'pause', 'ended', 'loadedmetadata'].forEach(ev => audio.addEventListener(ev, emit));
audio.addEventListener('ended', () => next());
audio.addEventListener('error', () => { if (player.cur && audio.src) { player.err = '这首放不出来'; emit(); } });
let tok = 0;
export async function play(s, queue) {
  if (queue) player.queue = queue.filter(x => x.available !== false);
  const my = ++tok; player.cur = s; player.lrc = []; player.err = ''; player.loading = true; emit();
  try {
    const u = await urlOf(s); if (my !== tok) return;
    audio.src = u; await audio.play().catch(() => {});
    kvSet('musicNow', s).catch(() => {});
    if ('mediaSession' in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: (s.artist || []).join(' / '), album: s.album || '', artwork: s.cover ? [{ src: s.cover, sizes: '300x300' }] : [] });
      navigator.mediaSession.setActionHandler('nexttrack', () => next()); navigator.mediaSession.setActionHandler('previoustrack', () => prev()); } catch {} }
  } catch (e) { if (my === tok) player.err = e.message; }
  if (my === tok) { player.loading = false; emit(); }
  call('/v1/lyric', { id: s.id, source: s.source }).then(d => { if (my === tok) { player.lrc = parseLrc(d?.lyric); emit(); } }).catch(() => {});
}
export function toggle() { if (!player.cur) return; if (audio.paused) audio.play().catch(() => {}); else audio.pause(); }
function step(d) { const q = player.queue; if (!q.length || !player.cur) return; const i = q.findIndex(x => x.id === player.cur.id && x.source === player.cur.source); play(q[(i + d + q.length) % q.length]); }
export const next = () => step(1), prev = () => step(-1);
export function lyricAt(t = audio.currentTime) { const l = player.lrc; let w = ''; for (const x of l) { if (x.t <= t + .2) w = x.w; else break; } return w; }

// ---------- 一起听 playlist ----------
export async function listenList() { return (await kvGet('listenList', [])) || []; }
export async function inListen(s) { return (await listenList()).some(x => x.id === s.id && x.source === s.source); }
export async function toggleListen(s) {
  const l = await listenList(); const i = l.findIndex(x => x.id === s.id && x.source === s.source);
  if (i >= 0) l.splice(i, 1); else l.push({ source: s.source, id: s.id, name: s.name, artist: s.artist || [], album: s.album || '', cover: s.cover || '' });
  await kvSet('listenList', l); dispatchEvent(new CustomEvent('eve-listen')); return i < 0;
}
// tracks for the 一起听 widget: fresh play links (QQ links expire), skipped when they can't be fetched
export async function widgetTracks(max = 12) {
  const l = (await listenList()).slice(0, max); if (!l.length) return [];
  const got = await Promise.all(l.map(s => Promise.race([urlOf(s), new Promise((_, r) => setTimeout(() => r(new Error('t')), 6000))]).then(u => ({ s, u })).catch(() => null)));
  return got.filter(Boolean).map((x, i) => ({ name: `${String(i + 1).padStart(2, '0')}. ${x.s.name}${x.s.artist?.length ? ' - ' + x.s.artist[0] : ''}`, src: x.u }));
}
