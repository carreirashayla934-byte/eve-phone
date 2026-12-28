// OpenAI-compatible chat API. Key lives only in this browser (IndexedDB), never in code.
import { kvGet } from './db.js';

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
  const txt = await complete(p, [{ role: 'user', content: '只回复两个字：在呢' }], { max_tokens: 16, stream: false });
  return { ms: Math.round(performance.now() - t0), text: txt };
}

// stream when possible; onDelta(fullTextSoFar)
export async function complete(p, messages, { onDelta, signal, max_tokens, stream, temperature } = {}) {
  if (!p) throw new Error('还没有设置 API：去「设置 › API」添加一个');
  const useStream = stream ?? (p.stream !== false);
  const body = {
    model: p.model, messages, stream: useStream,
    temperature: temperature ?? (p.temperature ?? 0.8),
  };
  if (max_tokens) body.max_tokens = max_tokens;
  const r = await fetch(base(p.url) + '/chat/completions', { method: 'POST', headers: headers(p), body: JSON.stringify(body), signal });
  if (!r.ok) throw new Error(explain(r.status, await r.text()));
  if (!useStream || !r.body) {
    const j = await r.json();
    const t = j.choices?.[0]?.message?.content ?? '';
    onDelta && onDelta(t);
    return t;
  }
  const reader = r.body.getReader(); const dec = new TextDecoder();
  let buf = '', full = '';
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const d = line.slice(5).trim(); if (d === '[DONE]') continue;
      try {
        const j = JSON.parse(d);
        const piece = j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content ?? '';
        if (piece) { full += piece; onDelta && onDelta(full); }
      } catch { /* partial line */ }
    }
  }
  return full;
}
