// 音乐: MoTeam-cn/Music-Api (self-hosted, JSONP, no CORS) + public Meting-API fallback — 网易云 / QQ音乐. One shared player for the whole app.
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
// second source: public Meting-API (CORS *, no server needed) — used when Music-Api is not set or fails
export const METING = 'https://api.qijieya.cn/meting/';
const mt = (server, type, id) => `${METING}?server=${server}&type=${type}&id=${encodeURIComponent(id)}`;
const loose = t => { const i = t.indexOf('['); try { return JSON.parse(i >= 0 ? t.slice(i) : t); } catch { return null; } };
const fromMeting = server => x => { const id = new URL(x.url || x.lrc, METING).searchParams.get('id'); return { source: server, id, name: x.name, artist: String(x.artist || '').split(/\s*[\/,、]\s*/).filter(Boolean), album: '', cover: x.pic || '', mt: 1 }; };
// 导入: a playlist from its share link (网易云 / QQ音乐), no login, no server
export async function importPlaylist(text) {
  const t = String(text || '').trim();
  const server = /qq\.com/.test(t) ? 'tencent' : 'netease';
  const id = (t.match(/playlist(?:\/|\?id=|.*?[?&]id=)(\d+)/) || t.match(/[?&](?:id|disstid)=(\d+)/) || t.match(/^(\d{5,})$/) || [])[1];
  if (!id) throw new Error(/163cn\.tv|c6\.y\.qq|url\.cn/.test(t) ? '这是短链接，在 App 里选「复制链接」再粘贴' : '没认出歌单链接');
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
  try {
    const l = loose(await (await fetch(mt(server, 'playlist', id), { signal: ctl.signal })).text());
    if (!Array.isArray(l) || !l.length) throw new Error('歌单是空的或设了隐私');
    const songs = l.map(fromMeting(server)).filter(x => x.id);
    return addToList(songs);
  } finally { clearTimeout(tm); }
}
// 导入: songs from the phone; audio kept in IDB as a data URL (iOS Blob bug)
export async function importFiles(files) {
  const songs = [];
  for (const f of files) {
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await kvSet('song:' + id, url);
    const base = f.name.replace(/\.[^.]+$/, ''); const m = base.split(/\s+-\s+/);
    songs.push({ source: 'local', id, name: (m[1] || m[0]).trim(), artist: m[1] ? [m[0].trim()] : [], album: '', cover: '' });
  }
  return addToList(songs);
}
async function addToList(songs) {
  const l = await listenList(); let n = 0;
  for (const s of songs) if (!l.some(x => x.id === s.id && x.source === s.source)) { l.push({ source: s.source, id: s.id, name: s.name, artist: s.artist || [], album: s.album || '', cover: s.cover || '' }); n++; }
  await kvSet('listenList', l); dispatchEvent(new CustomEvent('eve-listen')); return n;
}
// the public Meting host is flaky: an empty answer is often just a hiccup, so ask again (cache-busted) before giving up
async function metingSearch(q, source) {
  const server = source === 'tencent' ? 'tencent' : 'netease';
  let err = null;
  for (let k = 0; k < (server === 'tencent' ? 1 : 3); k++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(mt(server, 'search', q) + (k ? `&_=${Date.now()}` : ''), { signal: ctl.signal, cache: 'no-store' });
      const l = loose(await r.text());
      if (Array.isArray(l) && l.length) return l.map(fromMeting(server)).filter(x => x.id);
      err = null;
    } catch (e) { err = e; } finally { clearTimeout(t); }
    await new Promise(r => setTimeout(r, 500 + k * 400));
  }
  if (err) throw new Error(err.name === 'AbortError' ? '搜索超时' : '搜索接口连不上');
  return [];
}
export async function search(q, source, page = 1) {
  if (await apiBase()) { try { const l = (await call('/v1/search', { q, source, page, size: 20 }).then(d => d?.list || [])).map(s => ({ ...s, cover: https(s.cover) })); if (l.length) return l; } catch (e) { if (page > 1) throw e; } }
  if (page > 1) return [];
  let l = await metingSearch(q, source); if (!l.length && source !== 'netease') l = await metingSearch(q, 'netease'); return l;
}
// play links in order of preference; the player falls through to the next when one will not play
export async function urlsOf(s) {
  if (s.source === 'local') { const u = await kvGet('song:' + s.id); if (!u) throw new Error('这首歌的文件不在了'); return [u]; }
  const out = [];
  if (await apiBase()) { try { const d = await call('/v1/song/url', { id: s.id, source: s.source }); if (d?.url) out.push(https(d.url)); } catch (e) { if (e.code === 3002 && s.source !== 'netease') throw e; } }
  if (s.source === 'netease') out.push(mt('netease', 'url', s.id), `https://music.163.com/song/media/outer/url?id=${s.id}.mp3`);
  else if (s.source === 'tencent') out.push(mt('tencent', 'url', s.id));
  if (!out.length) throw new Error('没有播放地址'); return out;
}
export async function urlOf(s) { return (await urlsOf(s))[0]; }
async function lyricOf(s) {
  if (s.source === 'local') return '';
  if (await apiBase()) { try { const d = await call('/v1/lyric', { id: s.id, source: s.source }); if (d?.lyric) return d.lyric; } catch {} }
  const r = await fetch(mt(s.source === 'tencent' ? 'tencent' : 'netease', 'lrc', s.id)); return r.ok ? r.text() : '';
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
let alts = [];
audio.addEventListener('error', () => { if (!player.cur || !audio.src) return; if (alts.length) { audio.src = alts.shift(); audio.play().catch(() => {}); return; } player.err = '这首放不出来'; emit(); });
let tok = 0;
export async function play(s, queue) {
  if (queue) player.queue = queue.filter(x => x.available !== false);
  const my = ++tok; player.cur = s; player.lrc = []; player.err = ''; player.loading = true; emit();
  try {
    const us = await urlsOf(s); if (my !== tok) return;
    alts = us.slice(1); audio.src = us[0]; await audio.play().catch(() => {});
    kvSet('musicNow', s).catch(() => {});
    addRecent(s);
    if ('mediaSession' in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: (s.artist || []).join(' / '), album: s.album || '', artwork: s.cover ? [{ src: s.cover, sizes: '300x300' }] : [] });
      navigator.mediaSession.setActionHandler('nexttrack', () => next()); navigator.mediaSession.setActionHandler('previoustrack', () => prev()); } catch {} }
  } catch (e) { if (my === tok) player.err = e.message; }
  if (my === tok) { player.loading = false; emit(); }
  lyricOf(s).then(t => { if (my === tok) { player.lrc = parseLrc(t); emit(); } }).catch(() => {});
}
// 单曲循环 (user 2027-01-03): the song repeats until turned off; remembered across launches
audio.loop = localStorage.getItem('eveLoopOne') === '1';
export function loopOne(on = !audio.loop) { audio.loop = on; localStorage.setItem('eveLoopOne', on ? '1' : '0'); emit(); return on; }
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

// 最近播放
// delete a song from one list; a local file goes too once no list keeps it (user 2027-01-02: 要有删除音乐)
export async function removeSong(s, from) {
  const k = x => x.source + ':' + x.id, id = k(s);
  let L = await listenList(), R = await recentList();
  if (from === 'saved') L = L.filter(x => k(x) !== id); else R = R.filter(x => k(x) !== id);
  await kvSet('listenList', L); await kvSet('musicRecent', R);
  if (s.source === 'local' && !L.some(x => k(x) === id) && !R.some(x => k(x) === id)) { await kvSet('song:' + s.id, null); }
  dispatchEvent(new CustomEvent('eve-listen'));
}
export async function recentList() { return (await kvGet('musicRecent', [])) || []; }
async function addRecent(s) {
  const l = (await recentList()).filter(x => !(x.id === s.id && x.source === s.source));
  l.unshift({ source: s.source, id: s.id, name: s.name, artist: s.artist || [], album: s.album || '', cover: s.cover || '', duration: s.duration || 0 });
  await kvSet('musicRecent', l.slice(0, 40)); dispatchEvent(new CustomEvent('eve-listen'));
}
export function shuffle(list) { const a = list.filter(x => x.available !== false); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
