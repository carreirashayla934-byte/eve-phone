// Domain helpers shared by views. Views never touch db.js directly for these entities.
import { all, get, put, del, byIndex, delByIndex, kvGet, kvSet, uid, blobUrl } from './db.js';
import { defaultPreset } from './prompt.js';

export async function ensureDefaults() {
  if (!(await get('presets', 'default'))) await put('presets', defaultPreset());
  if (!(await kvGet('mask'))) await kvSet('mask', { name: '', persona: '' });
}

// characters
export async function chars() { return (await all('characters')).sort((a, b) => (b.lastAt || b.createdAt) - (a.lastAt || a.createdAt)); }
export const char = (id) => get('characters', id);
export async function saveChar(c) {
  if (!c.id) { c.id = uid('c_'); c.createdAt = Date.now(); }
  return put('characters', c);
}
export async function removeChar(id) {
  await del('characters', id);
  await delByIndex('messages', 'charId', id);
  await delByIndex('memories', 'charId', id);
  await delByIndex('diary', 'charId', id);
  if ((await kvGet('activeChar')) === id) await kvSet('activeChar', null);
}
export async function activeChar() {
  const id = await kvGet('activeChar');
  if (id) { const c = await char(id); if (c) return c; }
  const list = await chars(); return list[0] || null;
}
export const setActive = (id) => kvSet('activeChar', id);
export async function avatarUrl(c) { return c?.avatar ? blobUrl(c.avatar) : ''; }
export async function avatarEl(c, cls = '') {
  const { h } = await import('./ui.js');
  const u = await avatarUrl(c);
  const el = h('div.av' + (cls ? '.' + cls : ''));
  if (u) el.style.backgroundImage = `url(${u})`; else el.textContent = (c?.name || '·').slice(0, 1);
  return el;
}

// messages
export async function messages(charId) { return (await byIndex('messages', 'charId', charId)).sort((a, b) => a.at - b.at || (a.seq || 0) - (b.seq || 0)); }
let seq = 0;
export async function addMessage(m) {
  const row = { id: uid('t_'), at: Date.now(), seq: seq++, ...m };
  await put('messages', row);
  const c = await char(m.charId); if (c) { c.lastAt = row.at; c.lastText = m.kind === 'ticket' ? '[转账]' : (m.content || '').slice(0, 40); await put('characters', c); }
  return row;
}
export const updateMessage = (m) => put('messages', m);
export const removeMessage = (id) => del('messages', id);

// regex rules (display only)
let rxCache = null, rxAt = 0;
export async function applyRegex(text, scope = 'chat') {
  if (!rxCache || Date.now() - rxAt > 3000) { rxCache = await all('regex'); rxAt = Date.now(); }
  const rules = rxCache.filter(r => r.on !== false && (!r.scope || r.scope === scope || r.scope === 'all'));
  let out = text;
  for (const r of rules) { try { out = out.replace(new RegExp(r.find, r.flags || 'g'), r.replace || ''); } catch { /* bad rule */ } }
  return out;
}

export async function stats() {
  const [c, m, mem] = await Promise.all([all('characters'), all('messages'), all('memories')]);
  return { chars: c.length, messages: m.length, memories: mem.filter(x => x.layer !== 'candidate').length, candidates: mem.filter(x => x.layer === 'candidate').length };
}
export { kvGet, kvSet };
