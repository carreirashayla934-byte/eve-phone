// 备份与存储: selective export/import, local snapshots, unused-image cleanup, image compression, scheduled upkeep
import { STORES, all, get, put, del, putMany, clear, kvGet, kvSet } from './db.js';

export const GROUPS = [
  { id: 'chat', name: '角色与聊天', stores: ['characters', 'messages', 'diary'] },
  { id: 'mem', name: '记忆', stores: ['memories'] },
  { id: 'wb', name: '世界书', stores: ['worldbook'] },
  { id: 'preset', name: '预设与正则', stores: ['presets', 'regex'] },
  { id: 'moments', name: '动态', stores: ['moments'] },
  { id: 'kv', name: '设置与美化', stores: ['kv'] },
  { id: 'img', name: '图片', stores: ['blobs'] },
];
const PER_CHAR = new Set(['messages', 'memories', 'diary']);
const SNAP_PREFIX = 'snap:';
const isSnapKey = k => typeof k === 'string' && k.startsWith(SNAP_PREFIX);

async function rowsOf(name, { charIds, includeKeys }) {
  let rows = await all(name);
  if (name === 'kv') rows = rows.filter(r => !isSnapKey(r.k)).map(r => (!includeKeys && r.k === 'apiProfiles') ? { k: r.k, v: (r.v || []).map(p => ({ ...p, key: '' })) } : r);
  if (name === 'memories') rows = rows.map(({ vec, vecText, vecModel, ...r }) => r);
  if (charIds && name === 'characters') rows = rows.filter(r => charIds.includes(r.id));
  if (charIds && PER_CHAR.has(name)) rows = rows.filter(r => charIds.includes(r.charId));
  if (name === 'blobs') rows = rows.filter(r => r.url).map(r => ({ id: r.id, url: r.url }));
  return rows;
}

// groups: ids from GROUPS; charIds: null = everyone
export async function exportSel({ groups = GROUPS.map(g => g.id), charIds = null, includeKeys = false } = {}) {
  const out = { app: 'eve-phone', version: 2, at: new Date().toISOString(), groups, charIds, data: {} };
  const stores = GROUPS.filter(g => groups.includes(g.id)).flatMap(g => g.stores);
  for (const name of stores) out.data[name] = await rowsOf(name, { charIds, includeKeys });
  // pictures follow what they belong to: when 图片 is off but others are on, still carry the images those rows use
  if (!groups.includes('img') && stores.length) {
    const text = JSON.stringify(out.data); const ids = new Set(text.match(/b_[a-z0-9]{8,}/g) || []);
    if (ids.size) out.data.blobs = (await all('blobs')).filter(r => ids.has(r.id) && r.url).map(r => ({ id: r.id, url: r.url }));
  }
  return out;
}

// mode 'merge' keeps what is here and adds/updates; 'overwrite' clears each store the file carries first
export async function importSel(json, mode = 'merge') {
  if (!json || json.app !== 'eve-phone' || !json.data) throw new Error('不是 Starbound 的备份文件');
  let n = 0;
  for (const name of Object.keys(STORES)) {
    let rows = json.data[name]; if (!rows) continue;
    if (name === 'blobs') rows = rows.map(r => r.url ? { id: r.id, url: r.url } : { id: r.id, url: `data:${r.type};base64,${r.data}` });
    if (name === 'kv') rows = rows.filter(r => !isSnapKey(r.k));
    if (name === 'kv' && mode === 'merge') { // never wipe saved keys with blank ones from a file exported without them
      const cur = await get('kv', 'apiProfiles');
      rows = rows.map(r => r.k === 'apiProfiles' && cur ? { k: r.k, v: (r.v || []).map(p => ({ ...p, key: p.key || (cur.v || []).find(x => x.id === p.id)?.key || '' })) } : r);
    }
    if (mode === 'overwrite') {
      if (name === 'kv') { const keep = (await all('kv')).filter(r => isSnapKey(r.k)); await clear('kv'); await putMany('kv', keep); }
      else await clear(name);
    }
    await putMany(name, rows); n += rows.length;
  }
  return n;
}

// rough size of each group (bytes of its JSON)
export async function sizes() {
  const out = [];
  for (const g of GROUPS) { let b = 0, c = 0; for (const s of g.stores) { const rows = await rowsOf(s, { includeKeys: true }); c += rows.length; b += JSON.stringify(rows).length; } out.push({ ...g, bytes: b, count: c }); }
  const snaps = await listSnaps(); out.push({ id: 'snap', name: '本地快照', bytes: snaps.reduce((a, s) => a + (s.bytes || 0), 0), count: snaps.length });
  return out;
}
export const fmtBytes = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b > 1024 ? Math.round(b / 1024) + ' KB' : b + ' B';

// images nothing points at any more (older than a day, so a picture picked in an unsaved editor is safe)
export async function unusedBlobs() {
  const blobs = await all('blobs'); if (!blobs.length) return [];
  let text = '';
  for (const name of Object.keys(STORES)) { if (name === 'blobs') continue; for (const r of await all(name)) text += JSON.stringify(r); }
  text += JSON.stringify(localStorage);
  const day = Date.now() - 864e5;
  return blobs.filter(r => { if (text.includes(r.id)) return false; const t = parseInt(String(r.id).slice(2, 10), 36); return !t || t < day; })
    .map(r => ({ id: r.id, bytes: (r.url || '').length }));
}
export async function cleanBlobs() { const u = await unusedBlobs(); for (const r of u) await del('blobs', r.id); return { n: u.length, bytes: u.reduce((a, r) => a + r.bytes, 0) }; }

// re-encode big photos (JPEG/WebP/HEIC only — PNGs keep their transparency)
export async function compressImages({ over = 350 * 1024, max = 1600, q = .84 } = {}) {
  let n = 0, saved = 0;
  for (const r of await all('blobs')) {
    const u = r.url || ''; if (u.length < over || !/^data:image\/(jpe?g|webp|heic|heif)/i.test(u)) continue;
    try {
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = u; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const nu = c.toDataURL('image/jpeg', q);
      if (nu.length < u.length * .85) { await put('blobs', { id: r.id, url: nu }); saved += u.length - nu.length; n++; }
    } catch {}
  }
  return { n, bytes: saved };
}

// local snapshots: text data only (no images), kept inside the app so a bad edit can be rolled back
export async function listSnaps() { return ((await kvGet('snapIndex')) || []).sort((a, b) => b.at - a.at); }
export async function snapshot(label = '手动') {
  const d = await exportSel({ groups: GROUPS.filter(g => g.id !== 'img').map(g => g.id), includeKeys: true });
  delete d.data.blobs; const s = JSON.stringify(d); const at = Date.now(); const key = SNAP_PREFIX + at;
  await kvSet(key, s);
  const cfg = await storeCfg(); let idx = await listSnaps(); idx.unshift({ key, at, label, bytes: s.length });
  for (const old of idx.slice(cfg.keep)) await del('kv', old.key);
  idx = idx.slice(0, cfg.keep); await kvSet('snapIndex', idx); return idx[0];
}
export async function restoreSnap(key) { const s = await kvGet(key); if (!s) throw new Error('快照不见了'); await importSel(JSON.parse(s), 'overwrite'); }
export async function dropSnap(key) { await del('kv', key); await kvSet('snapIndex', (await listSnaps()).filter(x => x.key !== key)); }

const DEF = { clean: 'off', snap: 'off', keep: 3, lastClean: 0, lastSnap: 0 };
export async function storeCfg() { return { ...DEF, ...((await kvGet('storeCfg')) || {}) }; }
export async function saveStoreCfg(p) { const c = { ...(await storeCfg()), ...p }; await kvSet('storeCfg', c); return c; }
const EVERY = { off: 0, '1d': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 };

// runs a little after start-up: scheduled snapshot and cleanup when due
export async function upkeep() {
  const c = await storeCfg(), now = Date.now();
  if (EVERY[c.snap] && now - c.lastSnap > EVERY[c.snap]) { try { await snapshot('自动'); await saveStoreCfg({ lastSnap: now }); } catch {} }
  if (EVERY[c.clean] && now - c.lastClean > EVERY[c.clean]) { try { await cleanBlobs(); await saveStoreCfg({ lastClean: now }); } catch {} }
}
