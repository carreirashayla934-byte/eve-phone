// eve 提示音 (after lover's sound module): one master switch, a sound per moment,
// picked from the built-in CC0 library (Kenney) or the user's own file. window.eveBeep(kind).
import { kvGet, kvSet } from './store.js';
import { saveBlob, blobUrl } from './db.js';

export const KINDS = [
  ['receive', '收到消息', 'glass-001'], ['send', '发出消息', 'pluck-001'], ['key', '按键', 'click-002'],
  ['sheetOpen', '弹出', 'open-002'], ['sheetClose', '收起', 'close-002'],
  ['widgetAdd', '添加小组件', 'drop-004'], ['widgetDel', '移除小组件', 'minimize-003'],
];
export const LIBRARY = [   // [file, name, group]
  ['glass-001', '玻璃', '界面'],
  ['glass-003', '玻璃 二', '界面'],
  ['pluck-001', '拨弦', '界面'],
  ['pluck-002', '拨弦 二', '界面'],
  ['drop-002', '水滴', '界面'],
  ['drop-004', '轻落', '界面'],
  ['confirmation-001', '确认', '界面'],
  ['confirmation-002', '确认 二', '界面'],
  ['bong-001', '咚', '界面'],
  ['question-001', '疑问', '界面'],
  ['maximize-004', '上扬', '界面'],
  ['maximize-006', '展开', '界面'],
  ['minimize-003', '收拢', '界面'],
  ['open-002', '打开', '界面'],
  ['close-002', '关闭', '界面'],
  ['back-001', '返回', '界面'],
  ['click-001', '咔哒', '界面'],
  ['click-002', '轻点', '界面'],
  ['tick-001', '滴答', '界面'],
  ['select-001', '选择', '界面'],
  ['select-003', '选择 二', '界面'],
  ['switch-001', '开关', '界面'],
  ['toggle-002', '拨动', '界面'],
  ['scroll-002', '滚轮', '界面'],
  ['ui-click3', '按钮', '界面'],
  ['ui-rollover3', '划过', '界面'],
  ['ui-switch13', '机械', '界面'],
  ['error-004', '出错', '界面'],
  ['glitch-001', '故障', '界面'],
  ['scratch-002', '刮擦', '界面'],
  ['hk-marimba-up', '木琴 · 上扬', '木琴'],
  ['hk-marimba-down', '木琴 · 落下', '木琴'],
  ['hk-marimba-two', '木琴 · 两声', '木琴'],
  ['hk-marimba-four', '木琴 · 四声', '木琴'],
  ['hk-marimba-one', '木琴 · 一声', '木琴'],
  ['nt-alarmed', '惊醒', '通知音'],
  ['nt-beeper', '哔哔', '通知音'],
  ['nt-belligerent', '急促', '通知音'],
  ['nt-calm', '平静', '通知音'],
  ['nt-chord', '和弦', '通知音'],
  ['nt-chord2', '和弦 二', '通知音'],
  ['nt-chord2-rev', '倒放和弦', '通知音'],
  ['nt-cloud', '云', '通知音'],
  ['nt-doorbell', '门铃', '通知音'],
  ['nt-enharpment', '竖琴', '通知音'],
  ['nt-flit-flute', '笛', '通知音'],
  ['nt-glass', '玻璃杯', '通知音'],
  ['nt-glisten', '微光', '通知音'],
  ['nt-glitch', '电流', '通知音'],
  ['nt-information-bell', '铃', '通知音'],
  ['nt-information-block', '木块', '通知音'],
  ['nt-jinja', '神社', '通知音'],
  ['nt-jinja2', '神社 二', '通知音'],
  ['nt-koto', '古筝', '通知音'],
  ['nt-modular', '合成', '通知音'],
  ['nt-newsflash', '快讯', '通知音'],
  ['nt-newsflash-bright', '快讯 亮', '通知音'],
  ['nt-pizzabox', '纸盒', '通知音'],
  ['nt-polite', '礼貌', '通知音'],
  ['nt-ponderous', '沉吟', '通知音'],
  ['nt-reverie', '遐想', '通知音'],
  ['nt-sharp', '清脆', '通知音'],
  ['nt-sonar', '声呐', '通知音'],
  ['nt-taptap', '嗒嗒', '通知音'],
  ['nt-tech', '科技', '通知音'],
  ['nt-unphased', '淡定', '通知音'],
  ['nt-unstrung', '松弦', '通知音'],
  ['nt-wahsup', '嘿', '通知音'],
  ['nt-whistleronic-down', '口哨 落', '通知音'],
  ['nt-whistleronic', '口哨', '通知音'],
  ['nt-woodblock', '木鱼', '通知音'],
  ['ux-dreamy-notification', '梦 · 通知', '成套'],
  ['ux-dreamy-receive', '梦 · 收到', '成套'],
  ['ux-dreamy-send', '梦 · 发出', '成套'],
  ['ux-dreamy-mention', '梦 · 提到你', '成套'],
  ['ux-dreamy-typing', '梦 · 打字', '成套'],
  ['ux-glass-notification', '玻璃 · 通知', '成套'],
  ['ux-glass-receive', '玻璃 · 收到', '成套'],
  ['ux-glass-send', '玻璃 · 发出', '成套'],
  ['ux-glass-mention', '玻璃 · 提到你', '成套'],
  ['ux-glass-typing', '玻璃 · 打字', '成套'],
  ['ux-soft-notification', '柔 · 通知', '成套'],
  ['ux-soft-receive', '柔 · 收到', '成套'],
  ['ux-soft-send', '柔 · 发出', '成套'],
  ['ux-soft-mention', '柔 · 提到你', '成套'],
  ['ux-soft-typing', '柔 · 打字', '成套'],
  ['ux-zen-notification', '禅 · 通知', '成套'],
  ['ux-zen-receive', '禅 · 收到', '成套'],
  ['ux-zen-send', '禅 · 发出', '成套'],
  ['ux-zen-mention', '禅 · 提到你', '成套'],
  ['ux-zen-typing', '禅 · 打字', '成套'],
  ['ux-organic-notification', '自然 · 通知', '成套'],
  ['ux-organic-receive', '自然 · 收到', '成套'],
  ['ux-organic-send', '自然 · 发出', '成套'],
  ['ux-organic-mention', '自然 · 提到你', '成套'],
  ['ux-organic-typing', '自然 · 打字', '成套'],
  ['ux-minimal-notification', '极简 · 通知', '成套'],
  ['ux-minimal-receive', '极简 · 收到', '成套'],
  ['ux-minimal-send', '极简 · 发出', '成套'],
  ['ux-minimal-mention', '极简 · 提到你', '成套'],
  ['ux-minimal-typing', '极简 · 打字', '成套'],
];
let cfg = { on: false, vol: 70, pick: {} };   // pick[kind] = 'b:<id>' | 'u:<blobId>' | 'off'
export async function loadSound() { cfg = { ...cfg, ...((await kvGet('sound')) || {}) }; return cfg; }
export const soundCfg = () => cfg;
export async function saveSound(patch) { cfg = { ...cfg, ...patch }; await kvSet('sound', cfg); }
export const pickOf = k => cfg.pick?.[k] || 'b:' + (KINDS.find(x => x[0] === k) || [])[2];
export const pickName = k => { const p = pickOf(k); if (p === 'off') return '无'; if (p.startsWith('u:')) return '自定义'; return (LIBRARY.find(x => 'b:' + x[0] === p) || [, '—'])[1]; };

let ctx = null; const cache = new Map();
async function playUrl(url, key) {
  const C = window.AudioContext || window.webkitAudioContext; const vol = (cfg.vol ?? 70) / 100;
  if (C) {
    try {
      ctx = ctx || new C(); if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 300))]);
      if (ctx.state !== 'running') throw new Error('suspended');
      let buf = cache.get(key);
      if (!buf) { const ab = await (await fetch(url)).arrayBuffer(); buf = await new Promise((r, j) => ctx.decodeAudioData(ab, r, j)); cache.set(key, buf); }
      const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = vol; s.buffer = buf; s.connect(g); g.connect(ctx.destination); s.start(); return;
    } catch {}
  }
  try { const a = new Audio(url); a.volume = vol; await a.play(); } catch {}
}
export async function playPick(p) {
  if (!p || p === 'off') return;
  if (p.startsWith('b:')) return playUrl(`./assets/sfx/${p.slice(2)}.mp3`, p);
  if (p.startsWith('u:')) { const u = await blobUrl(p.slice(2)); if (u) return playUrl(u, p); }
}
export function beep(k) { if (!cfg.on) return; playPick(pickOf(k)); }
export async function uploadSound(k, file) { const id = await saveBlob(file); cfg.pick = { ...cfg.pick, [k]: 'u:' + id }; await saveSound({}); cache.delete('u:' + id); }
window.eveBeep = beep;
// iPhone silent switch mutes web audio unless the page asks for playback
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
// iOS needs a gesture before audio plays, and suspends/interrupts the context every time the app goes to the background:
// re-unlock on every touch while it isn't running, and start a fresh context after coming back (an 'interrupted' one often never resumes)
let stale = false;
const unlock = () => { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  if (ctx && (stale || ctx.state === 'closed')) { try { ctx.close(); } catch {} ctx = null; cache.clear(); }
  stale = false; ctx = ctx || new C(); if (ctx.state !== 'running') ctx.resume();
  const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch {} };
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, () => { if (!ctx || stale || ctx.state !== 'running') unlock(); }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (ctx && ctx.state !== 'running') stale = true; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} });
addEventListener('pageshow', () => { if (ctx && ctx.state !== 'running') stale = true; });
