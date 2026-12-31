// 角色音色 TTS — ported from the user's own lover repo (js/system/tts.js), adapted to eve's async kv.
// provider: system = 手机自带朗读; minimax = MiniMax T2A v2; openai = OpenAI 兼容 /v1/audio/speech. kv 'ttsCfg'; per-character voice = c.voice.
import { kvGet, kvSet } from './db.js';

export const DEFAULT_TTS = { provider: 'system', apiKey: '', baseUrl: '', model: '', defaultVoice: '', groupId: '' };
export const PROVIDERS = {
  system: { label: '手机自带', needKey: false },
  minimax: { label: 'MiniMax', needKey: true, base: 'https://api.minimax.cn', model: 'speech-2.8-turbo', voiceHint: 'male-qn-qingse' },
  openai: { label: 'OpenAI 兼容', needKey: true, base: 'https://api.siliconflow.cn', model: 'FunAudioLLM/CosyVoice2-0.5B', voiceHint: 'alloy' },
};
let cfgCache = null;
export async function getCfg() { if (!cfgCache) cfgCache = { ...DEFAULT_TTS, ...((await kvGet('ttsCfg', {})) || {}) }; return cfgCache; }
export async function setCfg(patch) { const n = { ...(await getCfg()), ...(patch || {}) }; cfgCache = n; await kvSet('ttsCfg', n); return n; }
export const remoteReady = (c) => c.provider !== 'system' && !!c.apiKey;

// iOS：异步拿到音频后再 play 会被拦，所以在点击那一下先用同一个 <audio> 播一段静音"解锁"
const SILENT = 'data:audio/mpeg;base64,SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYxLjcuMTAzAAAAAAAAAAAAAAD/83DAAAAAAAAAAAAASW5mbwAAAA8AAAAGAAADKQBaWlpaWlpaWlpaWlpaWlpae3t7e3t7e3t7e3t7e3t7e3ucnJycnJycnJycnJycnJycvb29vb29vb29vb29vb29vb3e3t7e3t7e3t7e3t7e3t7e3v////////////////////8AAAAATGF2YzYxLjE5AAAAAAAAAAAAAAAAJAKjAAAAAAAAAymyjycdAAAAAAAAAAAAAAAAAP/zQMQAAAADSAAAAABMQU1FMy4xMDBVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxFsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80DEpAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsSjAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ==';
let audioEl = null;
export function unlock() {
  try {
    if (!audioEl) { audioEl = new Audio(); audioEl.preload = 'auto'; audioEl.setAttribute('playsinline', ''); }
    if (!audioEl.src || audioEl.src.startsWith('data:')) { audioEl.src = SILENT; audioEl.play().catch(() => {}); }
  } catch (_) {}
}

const cache = new Map();   // key → blob URL（内存里最多 30 条）
function remember(k, url) { cache.set(k, url); if (cache.size > 30) { const [k0, u0] = cache.entries().next().value; URL.revokeObjectURL(u0); cache.delete(k0); } }
function hexToBytes(hex) { const u = new Uint8Array(hex.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(hex.substr(i * 2, 2), 16); return u; }

/** 远程合成：返回 blob URL；失败抛错（调用方回落系统朗读） */
export async function synth(text, voice, c) {
  c = c || await getCfg();
  const p = PROVIDERS[c.provider]; if (!p || !p.needKey) throw new Error('system');
  const v = voice || c.defaultVoice;
  if (!v) throw new Error('还没给这个角色选音色');
  const key = c.provider + '|' + (c.model || p.model) + '|' + v + '|' + text;
  if (cache.has(key)) return cache.get(key);
  const base = String(c.baseUrl || p.base).replace(/\/+$/, '').replace(/\/v1$/, '');
  let blob;
  if (c.provider === 'minimax') {
    const r = await fetch(base + '/v1/t2a_v2' + (c.groupId ? '?GroupId=' + encodeURIComponent(c.groupId) : ''), { method: 'POST', headers: { Authorization: 'Bearer ' + c.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: c.model || p.model, text, stream: false, voice_setting: { voice_id: v, speed: 1, vol: 1, pitch: 0 }, audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.base_resp?.status_code) throw new Error(j?.base_resp?.status_msg || ('MiniMax ' + r.status));
    if (!j?.data?.audio) throw new Error('MiniMax 没返回音频');
    blob = new Blob([hexToBytes(j.data.audio)], { type: 'audio/mpeg' });
  } else {
    const r = await fetch(base + '/v1/audio/speech', { method: 'POST', headers: { Authorization: 'Bearer ' + c.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: c.model || p.model, input: text, voice: v, response_format: 'mp3' }) });
    if (!r.ok) { let m = ''; try { m = (await r.json())?.error?.message || ''; } catch (_) {} throw new Error(m || ('语音接口 ' + r.status)); }
    blob = await r.blob();
  }
  const url = URL.createObjectURL(blob);
  remember(key, url);
  return url;
}

let current = null;   // { stop }
export function stop() { try { current?.stop?.(); } catch (_) {} current = null; }

/** 说一句：有远程音色就用远程，没有 / 失败就用手机自带朗读。返回在说完（或被停）时 resolve 的 Promise。 */
export async function speak(text, { voice = '', mine = false, rate = 1.02, onStart = null } = {}) {
  stop();
  const t = String(text || '').trim();
  if (!t) return;
  const c = await getCfg();
  const viaSystem = () => new Promise((res) => {
    if (!('speechSynthesis' in window)) return res();
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'zh-CN'; u.rate = rate; u.pitch = mine ? 1.08 : 0.96;
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      u.onend = u.onerror = fin;
      current = { stop: () => { try { speechSynthesis.cancel(); } catch (_) {} fin(); } };
      onStart?.(); speechSynthesis.speak(u);
      setTimeout(fin, Math.min(30000, 900 + t.length * 280));
    } catch (_) { res(); }
  });
  if (mine || !remoteReady(c)) return viaSystem();
  return new Promise((res) => {
    let stopped = false;
    current = { stop: () => { stopped = true; try { audioEl?.pause(); } catch (_) {} res(); } };
    synth(t, voice, c).then((url) => {
      if (stopped) return;
      if (!audioEl) unlock();
      audioEl.onended = audioEl.onerror = () => res();
      audioEl.src = url;
      onStart?.();
      audioEl.play().catch(() => { viaSystem().then(res); });
    }).catch((e) => { if (stopped) return; console.warn('[tts]', e?.message || e); viaSystem().then(res); });
  });
}
