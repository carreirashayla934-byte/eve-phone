// OpenAI-compatible chat API. Key lives only in this browser (IndexedDB), never in code.
import { kvGet, kvSet } from './db.js';

export async function profiles() { return (await kvGet('apiProfiles', [])) || []; }
export async function profileFor(slot = 'chat') {
  const list = await profiles();
  const bind = await kvGet('binding', {});
  const id = bind[slot] || bind.chat;
  return list.find(p => p.id === id) || list[0] || null;
}
function base(url) {
  let u = (url || '').trim().replace(/\/+$/, '');
  u = u.replace(/\/chat\/completions$/, '');
  if (!/\/v\d+$/.test(u) && !/\/v\d+\//.test(u + '/')) u += '/v1';
  return u;
}
function headers(p) { return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (p.key || '') }; }
function explain(status, text) {
  const t = (text || '').slice(0, 300);
  if (status === 401 || status === 403) return `密钥无效或没有权限（${status}）`;
  if (status === 404) return `地址或模型不对（404），检查接口地址是否需要 /v1`;
  if (status === 429) return `请求太频繁或额度用完（429）`;
  if (status >= 500) return `服务商那边出错（${status}）：${t}`;
  return `请求失败（${status}）：${t}`;
}

export async function listModels(p) {
  const r = await fetch(base(p.url) + '/models', { headers: headers(p) });
  if (!r.ok) throw new Error(explain(r.status, await r.text()));
  const j = await r.json();
  return (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean).sort();
}

export async function testProfile(p) {
  const t0 = performance.now();
  const txt = await complete(p, [{ role: 'user', content: '只回复两个字：在呢' }], { max_tokens: 16, stream: false, feature: '握手' });
  return { ms: Math.round(performance.now() - t0), text: txt };
}

// stream when possible; onDelta(fullTextSoFar)
export async function complete(p, messages, { onDelta, signal, max_tokens, stream, temperature, feature = '其它' } = {}) {
  if (!p) throw new Error('还没有设置 API：去「设置 › API」添加一个');
  const useStream = stream ?? (p.stream !== false);
  const body = {
    model: p.model, messages, stream: useStream,
    temperature: temperature ?? (p.temperature ?? 0.8),
  };
  if (p.top_p != null && p.top_p !== '') body.top_p = +p.top_p;
  const mt = max_tokens || p.max_tokens; if (mt) body.max_tokens = +mt;
  if (useStream) body.stream_options = { include_usage: true };
  // own controller: user abort + connect timeout + idle timeout (relays that never close the stream)
  const ac = new AbortController(); let timedOut = '';
  if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener('abort', () => ac.abort(), { once: true }); }
  let tm = setTimeout(() => { timedOut = '连接超时（90秒没有响应），检查 API 地址或换个模型'; ac.abort(); }, 90000);
  const bump = (ms) => { clearTimeout(tm); tm = setTimeout(() => { timedOut = '回复中断（' + (ms / 1000) + '秒没有新内容）'; ac.abort(); }, ms); };
  let r;
  try { r = await fetch(base(p.url) + '/chat/completions', { method: 'POST', headers: headers(p), body: JSON.stringify(body), signal: ac.signal }); }
  catch (e) { clearTimeout(tm); if (timedOut) throw new Error(timedOut); throw e; }
  if (!r.ok) { clearTimeout(tm); throw new Error(explain(r.status, await r.text())); }
  if (!useStream || !r.body) {
    let j; try { j = await r.json(); } catch (e) { clearTimeout(tm); if (timedOut) throw new Error(timedOut); throw e; }
    clearTimeout(tm);
    const t = j.choices?.[0]?.message?.content ?? '';
    if (j.usage) recordUsage(p.model, j.usage, feature);
    onDelta && onDelta(t);
    return t;
  }
  const reader = r.body.getReader(); const dec = new TextDecoder();
  let buf = '', full = '', lastUsage = null, end = false;
  bump(60000);
  try {
  for (;;) {
    let rd; try { rd = await reader.read(); } catch (e) { if (full && timedOut) break; if (timedOut) throw new Error(timedOut); throw e; }
    const { value, done } = rd; if (done) break;
    bump(full ? 30000 : 60000);
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const d = line.slice(5).trim(); if (d === '[DONE]') { end = true; break; }
      try {
        const j = JSON.parse(d);
        if (j.usage) lastUsage = j.usage;
        const piece = j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content ?? '';
        if (piece) { full += piece; onDelta && onDelta(full); }
        if (j.error) { const er = new Error(j.error.message || JSON.stringify(j.error)); er.api = 1; throw er; }
      } catch (e) { if (e.api) throw e; /* partial line */ }
    }
    if (end) break;
  }
  } finally { clearTimeout(tm); if (end) { try { reader.cancel(); } catch {} } }
  if (lastUsage) recordUsage(p.model, lastUsage, feature);
  return full;
}

/* ===== usage: only what the API really returns (no estimates of tokens) ===== */
export const PRICES = [ // USD per 1M tokens, reference only
  ['gpt-4o-mini', .15, .6], ['gpt-4.1-mini', .4, 1.6], ['gpt-4.1-nano', .1, .4], ['gpt-4.1', 2, 8], ['gpt-4o', 2.5, 10],
  ['deepseek-reasoner', .55, 2.19], ['deepseek-chat', .27, 1.1], ['qwen-plus', .4, 1.2], ['qwen-turbo', .1, .3],
  ['glm-4-flash', 0, 0], ['moonshot-v1-8k', 1.2, 1.2], ['kimi-k2', .6, 2.5],
];
export function priceOf(model = '') { const m = String(model).toLowerCase(); return [...PRICES].sort((a, b) => b[0].length - a[0].length).find(x => m === x[0] || m.startsWith(x[0])) || null; }
export function costOf(model, pIn, pOut) { const x = priceOf(model); return x ? (pIn / 1e6) * x[1] + (pOut / 1e6) * x[2] : null; }
const cachedOf = u => Number(u?.prompt_tokens_details?.cached_tokens || u?.prompt_cache_hit_tokens || 0) || 0;
async function recordUsage(model, u, feature) {
  const pi = u.prompt_tokens || 0, co = u.completion_tokens || 0; if (!pi && !co) return;
  try {
    const s = await kvGet('usage', { p: 0, c: 0, n: 0, byModel: {} });
    s.p += pi; s.c += co; s.n++;
    const bm = s.byModel[model] || (s.byModel[model] = { p: 0, c: 0, n: 0 }); bm.p += pi; bm.c += co; bm.n++;
    await kvSet('usage', s);
    const log = await kvGet('usageLog', []); log.unshift({ t: Date.now(), f: feature, p: pi, c: co, h: cachedOf(u), model });
    await kvSet('usageLog', log.slice(0, 300));
  } catch { /* never block a reply on stats */ }
}
export async function usageStats() { return { total: await kvGet('usage', { p: 0, c: 0, n: 0, byModel: {} }), log: await kvGet('usageLog', []) }; }
export async function clearUsage() { await kvSet('usage', { p: 0, c: 0, n: 0, byModel: {} }); await kvSet('usageLog', []); }

// embeddings (OpenAI-compatible /embeddings). Returns array of vectors or throws.
export async function embed(p, texts, model, { timeout = 9000 } = {}) {
  if (!p) throw new Error('no api');
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetch(base(p.url) + '/embeddings', { method: 'POST', headers: headers(p), body: JSON.stringify({ model, input: texts }), signal: ac.signal });
    if (!r.ok) throw new Error(explain(r.status, await r.text()));
    const j = await r.json();
    const d = (j.data || []).slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map(x => x.embedding);
    if (d.length !== texts.length || !d[0]?.length) throw new Error('embedding 返回为空');
    return d;
  } finally { clearTimeout(tm); }
}
