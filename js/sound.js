// eve 提示音 (after lover's sound module): one master switch, a sound per moment,
// picked from the built-in CC0 library (Kenney) or the user's own file. window.eveBeep(kind).
import { kvGet, kvSet } from './store.js';
import { saveBlob, blobUrl } from './db.js';

export const KINDS = [
  ['receive', '收到消息', 'glass-001'], ['send', '发出消息', 'pluck-001'], ['key', '按键', 'click-002'],
  ['sheetOpen', '弹出', 'open-002'], ['sheetClose', '收起', 'close-002'],
  ['widgetAdd', '添加小组件', 'drop-004'], ['widgetDel', '移除小组件', 'minimize-003'],
];
export const LIBRARY = [
  ['glass-001', '玻璃'], ['glass-003', '玻璃 二'], ['pluck-001', '拨弦'], ['pluck-002', '拨弦 二'], ['drop-002', '水滴'], ['drop-004', '轻落'],
  ['confirmation-001', '确认'], ['confirmation-002', '确认 二'], ['bong-001', '咚'], ['question-001', '疑问'], ['maximize-004', '上扬'], ['maximize-006', '展开'],
  ['minimize-003', '收拢'], ['open-002', '打开'], ['close-002', '关闭'], ['back-001', '返回'], ['click-001', '咔哒'], ['click-002', '轻点'],
  ['tick-001', '滴答'], ['select-001', '选择'], ['select-003', '选择 二'], ['switch-001', '开关'], ['toggle-002', '拨动'], ['scroll-002', '滚轮'],
  ['ui-click3', '按钮'], ['ui-rollover3', '划过'], ['ui-switch13', '机械'], ['error-004', '出错'], ['glitch-001', '故障'], ['scratch-002', '刮擦'],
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
      ctx = ctx || new C(); if (ctx.state !== 'running') await ctx.resume();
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
// iOS needs a gesture before audio plays: unlock on the first touch
addEventListener('pointerdown', () => { try { const C = window.AudioContext || window.webkitAudioContext; if (C) { ctx = ctx || new C(); ctx.resume(); } } catch {} }, { once: true, capture: true });
