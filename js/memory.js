// Memory system. Layers:
//  core     — always injected (who you are to each other, things never to forget)
//  long     — recalled by topic (Chinese 2-gram overlap), hits counted, frequently recalled ones can be promoted
//  event    — short-term event stream (latest N injected with time)
//  summary  — 对话回顾: older chat compressed into editable summaries
//  candidate— proposed by the AI ([记住] lines or distillation); only enters `long` after the user approves
import { all, byIndex, put, del, uid, kvGet, kvSet } from './db.js';
import { complete, profileFor, embed } from './api.js';

// categories (#8): what a memory is about. Guessed instantly by keywords, AI can re-sort in batches.
export const CATS = ['喜好', '日常', '经历', '关系', '约定', '他自己', '其他'];
const CAT_KW = {
  喜好: /喜欢|爱吃|爱喝|讨厌|不喜欢|最爱|偏爱|口味|过敏|怕|不吃|不能吃|收藏|迷上|粉/,
  约定: /约好|答应|约定|下次|一起去|说好|承诺|要记得|别忘|保证|以后要/,
  关系: /我们|在一起|关系|吵架|和好|表白|分手|吃醋|亲了|抱|喜欢上|恋爱|第一次见/,
  经历: /小时候|以前|那年|曾经|去过|毕业|搬家|生病|住院|考试|面试|旅行|分享过/,
  日常: /每天|上班|下班|工作|学校|上课|加班|作息|睡觉|起床|通勤|养了|宠物|家里|室友|老板|同事/,
  他自己: /^我|他自己|我的|我会|我想/,
};
export function guessCat(text) { for (const [k, re] of Object.entries(CAT_KW)) if (re.test(text || '')) return k; return '其他'; }
export async function autoCat(charId, onStatus) {
  const rows = (await byIndex('memories', 'charId', charId)).filter(r => ['long', 'core', 'candidate'].includes(r.layer) && !r.catBy);
  if (!rows.length) return 0;
  const p = await profileFor('summary'); if (!p) throw new Error('还没有设置 API');
  let n = 0;
  for (let i = 0; i < rows.length; i += 20) {
    const part = rows.slice(i, i + 20);
    onStatus && onStatus(`分类中 ${i + part.length}/${rows.length}`);
    const sys = `把每条记忆归到一个类别：${CATS.join('、')}。「他自己」指角色本人的事，「关系」指两人之间，「约定」指答应/约好的事。只输出 JSON 数组，按顺序每条一个类别名。`;
    const txt = await complete(p, [{ role: 'system', content: sys }, { role: 'user', content: part.map((r, k) => `${k + 1}. ${r.text}`).join('\n') }], { stream: false, temperature: 0.1, feature: '记忆' });
    let arr = []; try { arr = JSON.parse(txt.replace(/^[\s\S]*?\[/, '[').replace(/\][\s\S]*$/, ']')); } catch {}
    for (let k = 0; k < part.length; k++) { const cat = CATS.includes(arr[k]) ? arr[k] : null; if (cat) { part[k].cat = cat; part[k].catBy = 'ai'; await put('memories', part[k]); n++; } }
  }
  return n;
}
export const catOf = m => m.cat || guessCat(m.text);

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
// memories keep real dates: 今天/明天/后天/昨天… are turned into the calendar day they meant when written (user 2027-01-02)
export function realDates(text, at = Date.now()) {
  const md = k => { const d = new Date(at + k * 864e5); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const W = { '大前天': -3, '前天': -2, '昨天': -1, '昨晚': -1, '今天': 0, '今晚': 0, '今早': 0, '明天': 1, '明早': 1, '明晚': 1, '后天': 2, '大后天': 3 };
  return String(text).replace(/(\d{1,2}月\d{1,2}日)?(大前天|前天|昨天|昨晚|今天|今晚|今早|明天|明早|明晚|大后天|后天)/g, (m, has, w) => has ? m : md(W[w]) + (/晚/.test(w) ? '晚上' : /早/.test(w) ? '早上' : ''));
}
export async function add(charId, layer, text, extra = {}) {
  text = realDates((text || '').trim(), extra.at || Date.now()); if (!text) return null;
  // de-dup: exact or near-identical text in same layer
  const same = (await list(charId, layer)).find(m => m.text === text || nearDup(m.text, text));
  if (same) return same;
  return put('memories', { id: uid('m_'), charId, layer, text, createdAt: Date.now(), hits: 0, cat: guessCat(text), ...extra });
}
// near-duplicates: same words after stripping punctuation, or ≥80% of the shorter one's 2-grams shared (user 2027-01-03: 重复的弄成一条)
const norm = t => String(t || '').replace(/[\s\p{P}\p{S}]/gu, '');
export function nearDup(a, b) { const x = norm(a), y = norm(b); if (!x || !y) return false; if (x === y) return true;
  { const [p, q] = x.length <= y.length ? [x, y] : [y, x]; if (p.length >= 3 && q.includes(p) && q.length <= p.length * 1.7) return true; }
  const ga = grams(x), gb = grams(y), n = Math.min(ga.size, gb.size); return n >= 4 && score(ga, gb) / n >= .8; }
const RANK = { core: 4, long: 3, event: 2, candidate: 1 };
// plan which memories fold into which: the one kept is the higher layer, then the longer text
export async function dupPlan(charId) {
  const rows = (await list(charId)).filter(m => RANK[m.layer]).sort((a, b) => (RANK[b.layer] - RANK[a.layer]) || (norm(b.text).length - norm(a.text).length) || (a.createdAt - b.createdAt));
  const keep = [], groups = [];
  for (const m of rows) { const k = keep.find(x => nearDup(x.text, m.text)); if (k) groups.find(g => g[0] === k).push(m); else { keep.push(m); groups.push([m]); } }
  return groups.filter(g => g.length > 1);
}
export async function mergeDups(charId) {
  const groups = await dupPlan(charId); let n = 0;
  for (const [k, ...rest] of groups) {
    k.hits = (k.hits || 0) + rest.reduce((s, r) => s + (r.hits || 0), 0); k.createdAt = Math.min(k.createdAt, ...rest.map(r => r.createdAt));
    if (rest.some(r => r.pinned)) k.pinned = true; await put('memories', k);
    for (const r of rest) { await del('memories', r.id); n++; }
  }
  return n;
}
// similar ones too (user 2027-01-03: 相似的也要合并): one call to the summary model groups memories that say the same thing and writes one line for each group
export async function similarPlan(charId) {
  const p = await profileFor('summary'); if (!p) throw new Error('没有可用的接口');
  const rows = (await list(charId)).filter(m => RANK[m.layer]).slice(0, 160);
  if (rows.length < 2) return [];
  const txt = rows.map((m, i) => `${i + 1}. ${m.text}`).join('\n');
  const sys = '下面是一个人的记忆条目。把说的是同一件事、同一个偏好或同一个约定的条目分到一组（意思相近、换了说法、一条是另一条的细节，都算），每组写一句合并后的记忆，保留所有具体信息（日期、地点、名字、数字），不要编造。不相似的不要分组。只输出 JSON：{"groups":[{"ids":[序号,...],"text":"合并后的一句"}]}，没有就 {"groups":[]}。';
  const out = await complete(p, [{ role: 'system', content: sys }, { role: 'user', content: txt }], { stream: false, temperature: 0.2, feature: '记忆' });
  let j; try { j = JSON.parse(String(out).replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); } catch { return []; }
  const seen = new Set();
  return (j.groups || []).map(g => ({ items: [...new Set((g.ids || []).map(n => rows[n - 1]).filter(Boolean))].filter(m => !seen.has(m.id) && seen.add(m.id)), text: realDates(String(g.text || '').trim()) }))
    .filter(g => g.items.length > 1 && g.text)
    .map(g => ({ ...g, items: g.items.sort((a, b) => (RANK[b.layer] - RANK[a.layer]) || (a.createdAt - b.createdAt)) }));
}
export async function applySimilar(groups) {
  let n = 0;
  for (const { items: [k, ...rest], text } of groups) {
    k.text = text; k.cat = k.cat || guessCat(text); k.hits = (k.hits || 0) + rest.reduce((s, r) => s + (r.hits || 0), 0);
    k.createdAt = Math.min(k.createdAt, ...rest.map(r => r.createdAt)); if (rest.some(r => r.pinned)) k.pinned = true;
    await update(k); for (const r of rest) { await del('memories', r.id); n++; }
  }
  return n;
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
export async function maybeSummarize(char, userName, onStatus, { force = false } = {}) {
  const c = await cfg();
  const msgs = (await byIndex('messages', 'charId', char.id)).sort((a, b) => a.at - b.at);
  const raw = msgs.filter(m => !m.summarized && !m.system);
  if (!force && raw.length < c.summarizeAfter) return 0;
  // manual run: everything not yet summarized except the newest 6 lines
  const chunk = force ? raw.slice(0, Math.max(0, raw.length - 6)).slice(0, c.chunk * 4) : raw.slice(0, raw.length - c.keepRaw).slice(0, c.chunk * 2);
  if (chunk.length < (force ? 4 : 6)) return 0;
  const p = await profileFor('summary');
  if (!p) return 0;
  onStatus && onStatus('正在整理旧对话…');
  const transcript = chunk.map(m => `${m.mode === 'offline' ? '（见面时）' : ''}${m.role === 'user' ? userName : char.name}：${m.content}`).join('\n');
  const sys = `你在帮${char.name}整理记忆。读下面的对话，输出 JSON：{"summary":"用第三人称写的 2~5 句回顾，保留发生了什么、约好的事、情绪变化","memories":[{"text":"值得长期记住的事实或约定，一句","cat":"${CATS.join("/")} 之一"}]，没有就空数组}。标（见面时）的行是两人线下当面相处时发生的，回顾里写明是见面时，在哪、做了什么、有过什么动作和接触都要记下来，和聊天一样算作你们的经历。只输出 JSON。`;
  const txt = await complete(p, [{ role: 'system', content: sys }, { role: 'user', content: transcript }], { stream: false, temperature: 0.3, feature: '记忆' });
  let j; try { j = JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim()); } catch { j = { summary: txt.slice(0, 400), memories: [] }; }
  const span = `${new Date(chunk[0].at).toLocaleDateString()}`;
  await add(char.id, 'summary', j.summary, { span, from: 'auto' });
  for (const t of j.memories || []) { const tx = typeof t === 'string' ? t : t?.text; const ct = CATS.includes(t?.cat) ? { cat: t.cat, catBy: 'ai' } : {}; if (tx) await add(char.id, 'candidate', tx, { from: '整理', ...ct }); }
  // 心声 goes with the summary: the rounds just folded away drop their inner voice, and so do the logs up to them (user 2027-01-02)
  for (const m of chunk) { m.summarized = true; delete m.state; await put('messages', m); }
  const cut = chunk[chunk.length - 1].at;
  for (const k of ['states:', 'thoughts:']) { const a = (await kvGet(k + char.id)) || []; const b = a.filter(x => (x.at || 0) > cut); if (b.length !== a.length) await kvSet(k + char.id, b); }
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

// export / import (#9)
export async function exportFor(char) {
  const rows = (await byIndex('memories', 'charId', char.id)).sort((a, b) => a.createdAt - b.createdAt);
  return { app: 'eve-memories', version: 1, char: char.name || '', at: new Date().toISOString(),
    items: rows.map(({ id, charId, vec, vecText, vecModel, ...r }) => r) };
}
export async function importFor(charId, raw, fallbackLayer = 'long') {
  let items = [];
  try {
    const j = JSON.parse(raw);
    const arr = Array.isArray(j) ? j : j.items || j.memories || [];
    items = arr.map(x => typeof x === 'string' ? { text: x } : { ...x, text: x.text || x.content || x.memory || '' });
  } catch {
    items = raw.split(/\n+/).map(t => t.replace(/^[\s·•\-*\d.、]+/, '').trim()).filter(t => t.length > 1).map(text => ({ text }));
  }
  let n = 0;
  for (const it of items) {
    const { text, layer, ...rest } = it; if (!String(text || '').trim()) continue;
    const L = LAYERS[layer] ? layer : fallbackLayer;
    const before = (await list(charId, L)).length;
    await add(charId, L, String(text), { from: '导入', ...rest });
    if ((await list(charId, L)).length > before) n++;
  }
  return n;
}
