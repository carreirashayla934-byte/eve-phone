// Memory system. Layers:
//  core     — always injected (who you are to each other, things never to forget)
//  long     — recalled by topic (Chinese 2-gram overlap), hits counted, frequently recalled ones can be promoted
//  event    — short-term event stream (latest N injected with time)
//  summary  — 对话回顾: older chat compressed into editable summaries
//  candidate— proposed by the AI ([记住] lines or distillation); only enters `long` after the user approves
import { all, byIndex, put, del, uid, kvGet } from './db.js';
import { complete, profileFor, embed } from './api.js';

export const LAYERS = { core: '核心', long: '长期', event: '事件流', summary: '回顾', candidate: '待确认' };
const DEF = { keepRaw: 24, summarizeAfter: 40, chunk: 24, recallTop: 8, eventsShown: 12, semantic: true, embedModel: 'text-embedding-3-small' };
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
export const update = (m) => { if (m.vec && m.vecText !== m.text) { delete m.vec; delete m.vecText; } return put('memories', m); };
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

// strength: importance decays along a forgetting curve; strong feelings and real recalls slow it down.
// faded memories leave automatic recall but stay searchable and editable.
const DAY = 864e5;
export function strength(m, now = Date.now()) {
  if (m.layer === 'core' || m.pinned) return 10;
  const imp = m.imp || 5, aro = m.aro ?? .3;
  const half = 6 * (1 + imp / 2.5) * (1 + aro) * (1 + Math.min(m.hits || 0, 6) * .25);
  const age = (now - (m.lastHit || m.createdAt)) / DAY;
  return imp * Math.pow(.5, age / half);
}
export const faded = m => strength(m) < 1;
// tags written inline by him: "内容 #7 #难过" → importance 7, feeling 难过
const FEEL = { 开心: [.8, .6], 高兴: [.8, .6], 幸福: [.9, .5], 甜: [.8, .5], 心动: [.7, .8], 感动: [.6, .6], 平静: [.3, .1], 想念: [.2, .5], 难过: [-.7, .5], 委屈: [-.6, .6], 生气: [-.7, .9], 吃醋: [-.4, .8], 害怕: [-.7, .8], 担心: [-.5, .6], 失落: [-.6, .3], 愧疚: [-.6, .5], 紧张: [-.2, .8] };
export function parseTags(text) {
  let imp, val, aro, feel;
  text = String(text || '').replace(/\s*[#＃]\s*(\d{1,2})/g, (_, n) => { imp = Math.max(1, Math.min(10, +n)); return ''; })
    .replace(/\s*[#＃]\s*([\u4e00-\u9fa5]{1,3})/g, (_, w) => { feel = w; if (FEEL[w]) [val, aro] = FEEL[w]; return ''; }).trim();
  return { text, imp, val, aro, feel };
}
// ── recall by meaning: embeddings when the API offers them, 2-gram overlap as the fallback ──
let embedDownUntil = 0; const qCache = new Map();
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
const pack = v => Array.from(v, n => Math.round(n * 1e4) / 1e4);
async function semanticScores(c, rows, query) {
  if (!c.semantic || Date.now() < embedDownUntil || !rows.length) return null;
  const p = await profileFor('embed'); if (!p) return null;
  const model = c.embedModel || DEF.embedModel;
  try {
    const need = rows.filter(r => !r.vec || r.vecText !== r.text || r.vecModel !== model).slice(0, 48);
    const qk = model + '|' + query.slice(-600);
    const texts = need.map(r => r.text); const hasQ = qCache.has(qk); if (!hasQ) texts.push(query.slice(-600));
    if (texts.length) {
      const vs = await embed(p, texts, model);
      need.forEach((r, i) => { r.vec = pack(vs[i]); r.vecText = r.text; r.vecModel = model; put('memories', r); });
      if (!hasQ) { qCache.set(qk, vs[vs.length - 1]); if (qCache.size > 30) qCache.delete(qCache.keys().next().value); }
    }
    const qv = qCache.get(qk); const m = new Map();
    for (const r of rows) if (r.vec && r.vecModel === model) m.set(r.id, cos(qv, r.vec));
    return m;
  } catch (e) { embedDownUntil = Date.now() + 10 * 60000; console.warn('embed off', e?.message); return null; }
}
export async function recall(charId, query) {
  const c = await cfg();
  const rows = await byIndex('memories', 'charId', charId);
  const core = rows.filter(r => r.layer === 'core');
  const q = grams(query);
  const longRows = rows.filter(r => r.layer === 'long');
  const sem = await semanticScores(c, longRows, query);
  const long = longRows
    .map(r => { let rel = score(q, grams(r.text)); const cs = sem?.get(r.id);
      // cosine .30→0 … .60→6: a memory that means the same thing counts even with no shared words
      if (cs != null) rel = Math.max(rel, Math.max(0, (cs - .3) * 20));
      const st = strength(r); return { r, rel, s: rel * (.4 + Math.min(st, 10) / 10) }; })
    // a faded memory only comes back when the topic hits it squarely
    .filter(x => x.rel > 0.9 && (strength(x.r) >= 1 || x.rel >= 4)).sort((a, b) => b.s - a.s).slice(0, c.recallTop).map(x => x.r);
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

// chat_search: the full raw chat archive (summarized or not), with one line of context around each hit
export async function searchChats(charId, query, { n = 6, before = Infinity } = {}) {
  const q = grams(query); if (q.size < 1) return [];
  const msgs = (await byIndex('messages', 'charId', charId)).filter(m => m.kind !== 'sys' && !m.system && m.at < before).sort((a, b) => a.at - b.at);
  const hits = [];
  msgs.forEach((m, i) => { const s = score(q, grams(m.content)); if (s >= Math.min(2, q.size)) hits.push({ i, s }); });
  hits.sort((a, b) => b.s - a.s || msgs[b.i].at - msgs[a.i].at);
  const used = new Set(), out = [];
  for (const { i } of hits) {
    if (used.has(i) || out.length >= n) continue;
    const seg = msgs.slice(Math.max(0, i - 1), i + 2); seg.forEach((_, k) => used.add(i - 1 + k));
    out.push({ at: msgs[i].at, lines: seg.map(m => ({ role: m.role, text: m.content })) });
  }
  return out;
}
export function chatsText(found, userName, charName) {
  return found.map(f => { const d = new Date(f.at); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}\n` + f.lines.map(l => `${l.role === 'user' ? userName : charName}：${l.text}`).join('\n'); }).join('\n\n');
}
