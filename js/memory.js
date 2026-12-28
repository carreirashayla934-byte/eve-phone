// Memory system. Layers:
//  core     — always injected (who you are to each other, things never to forget)
//  long     — recalled by topic (Chinese 2-gram overlap), hits counted, frequently recalled ones can be promoted
//  event    — short-term event stream (latest N injected with time)
//  summary  — 对话回顾: older chat compressed into editable summaries
//  candidate— proposed by the AI ([记住] lines or distillation); only enters `long` after the user approves
import { all, byIndex, put, del, uid, kvGet } from './db.js';
import { complete, profileFor } from './api.js';

export const LAYERS = { core: '核心', long: '长期', event: '事件流', summary: '回顾', candidate: '待确认' };
const DEF = { keepRaw: 24, summarizeAfter: 40, chunk: 24, recallTop: 8, eventsShown: 12 };
export async function cfg() { return { ...DEF, ...(await kvGet('memoryCfg', {})) }; }

export function grams(s) {
  const t = (s || '').replace(/[\s\p{P}]/gu, '');
  const g = new Set();
  for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2));
  return g;
}
function score(a, b) { let n = 0; for (const x of a) if (b.has(x)) n++; return n; }

export async function list(charId, layer) {
  const rows = await byIndex('memories', 'charId', charId);
  return (layer ? rows.filter(r => r.layer === layer) : rows).sort((a, b) => b.createdAt - a.createdAt);
}
export async function add(charId, layer, text, extra = {}) {
  text = (text || '').trim(); if (!text) return null;
  // de-dup: exact or near-identical text in same layer
  const same = (await list(charId, layer)).find(m => m.text === text);
  if (same) return same;
  return put('memories', { id: uid('m_'), charId, layer, text, createdAt: Date.now(), hits: 0, ...extra });
}
export const update = (m) => put('memories', m);
export const remove = (id) => del('memories', id);

// conflicts: candidate overlapping strongly with an existing long/core memory gets flagged (never auto-merged)
export async function conflictOf(charId, text) {
  const g = grams(text); if (g.size < 3) return null;
  const pool = [...await list(charId, 'long'), ...await list(charId, 'core')];
  let best = null, bs = 0;
  for (const m of pool) { const s = score(g, grams(m.text)) / Math.max(g.size, 1); if (s > bs) { bs = s; best = m; } }
  return bs > 0.45 ? best : null;
}
export async function approve(m, layer = 'long') { m.layer = layer; m.approvedAt = Date.now(); await put('memories', m); }

export async function recall(charId, query) {
  const c = await cfg();
  const rows = await byIndex('memories', 'charId', charId);
  const core = rows.filter(r => r.layer === 'core');
  const q = grams(query);
  const long = rows.filter(r => r.layer === 'long')
    .map(r => ({ r, s: score(q, grams(r.text)) + Math.min(r.hits || 0, 5) * 0.2 }))
    .filter(x => x.s > 0.9).sort((a, b) => b.s - a.s).slice(0, c.recallTop).map(x => x.r);
  for (const r of long) { r.hits = (r.hits || 0) + 1; r.lastHit = Date.now(); put('memories', r); }
  const events = rows.filter(r => r.layer === 'event').sort((a, b) => b.createdAt - a.createdAt).slice(0, c.eventsShown).reverse();
  const summary = rows.filter(r => r.layer === 'summary').sort((a, b) => a.createdAt - b.createdAt).slice(-4);
  return { core, long, events, summary };
}

// compress older raw messages into a summary + distill candidates. Returns number summarized.
export async function maybeSummarize(char, userName, onStatus) {
  const c = await cfg();
  const msgs = (await byIndex('messages', 'charId', char.id)).sort((a, b) => a.at - b.at);
  const raw = msgs.filter(m => !m.summarized && !m.system);
  if (raw.length < c.summarizeAfter) return 0;
  const chunk = raw.slice(0, raw.length - c.keepRaw).slice(0, c.chunk * 2);
  if (chunk.length < 6) return 0;
  const p = await profileFor('summary');
  if (!p) return 0;
  onStatus && onStatus('正在整理旧对话…');
  const transcript = chunk.map(m => `${m.role === 'user' ? userName : char.name}：${m.content}`).join('\n');
  const sys = `你在帮${char.name}整理记忆。读下面的对话，输出 JSON：{"summary":"用第三人称写的 2~5 句回顾，保留发生了什么、约好的事、情绪变化","memories":["值得长期记住的事实或约定，每条一句，没有就空数组"]}。只输出 JSON。`;
  const txt = await complete(p, [{ role: 'system', content: sys }, { role: 'user', content: transcript }], { stream: false, temperature: 0.3, feature: '记忆' });
  let j; try { j = JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim()); } catch { j = { summary: txt.slice(0, 400), memories: [] }; }
  const span = `${new Date(chunk[0].at).toLocaleDateString()}`;
  await add(char.id, 'summary', j.summary, { span, from: 'auto' });
  for (const t of j.memories || []) await add(char.id, 'candidate', t, { from: '整理' });
  for (const m of chunk) { m.summarized = true; await put('messages', m); }
  return chunk.length;
}

export async function counts(charId) {
  const rows = charId ? await byIndex('memories', 'charId', charId) : await all('memories');
  const o = { core: 0, long: 0, event: 0, summary: 0, candidate: 0, total: 0 };
  for (const r of rows) { o[r.layer] = (o[r.layer] || 0) + 1; if (r.layer !== 'candidate') o.total++; }
  return o;
}
