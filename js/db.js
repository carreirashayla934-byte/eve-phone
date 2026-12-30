// IndexedDB data layer. Every module reads/writes through here; nothing else touches IndexedDB.
const DB_NAME = 'eve-phone';
const DB_VER = 1;
export const STORES = {
  kv: { keyPath: 'k' },
  characters: { keyPath: 'id' },
  messages: { keyPath: 'id', indexes: [['charId', 'charId']] },
  memories: { keyPath: 'id', indexes: [['charId', 'charId']] },
  worldbook: { keyPath: 'id' },
  presets: { keyPath: 'id' },
  regex: { keyPath: 'id' },
  moments: { keyPath: 'id' },
  diary: { keyPath: 'id', indexes: [['charId', 'charId']] },
  blobs: { keyPath: 'id' },
};
let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [name, o] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const s = db.createObjectStore(name, { keyPath: o.keyPath });
        (o.indexes || []).forEach(([n, k]) => s.createIndex(n, k));
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(store, mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('事务中止（可能是存储空间不足）'));
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const get = (store, key) => tx(store, 'readonly', s => req(s.get(key)));
export const all = (store) => tx(store, 'readonly', s => req(s.getAll()));
export const put = (store, val) => tx(store, 'readwrite', s => req(s.put(val))).then(() => val);
export const del = (store, key) => tx(store, 'readwrite', s => req(s.delete(key)));
export const clear = (store) => tx(store, 'readwrite', s => req(s.clear()));
export const byIndex = (store, index, value) => tx(store, 'readonly', s => req(s.index(index).getAll(value)));
export async function delByIndex(store, index, value) {
  const rows = await byIndex(store, index, value);
  await tx(store, 'readwrite', s => Promise.all(rows.map(r => req(s.delete(r[STORES[store].keyPath])))));
}
export async function putMany(store, rows) {
  await tx(store, 'readwrite', s => Promise.all(rows.map(r => req(s.put(r)))));
}

// key-value settings
export async function kvGet(k, def) { const r = await get('kv', k); return r ? r.v : def; }
export async function kvSet(k, v) { await put('kv', { k, v }); return v; }

// images are Blobs stored by id; records only keep the id
const urlCache = new Map();
// images are stored as data-URL strings: iOS Safari can fail to store Blob objects in IndexedDB
export async function saveBlob(blob) { const id = uid('b_'); const url = await toDataURL(blob); await put('blobs', { id, url }); urlCache.set(id, url); return id; }
export async function blobSrc(id) { const r = id ? await get('blobs', id) : null; return r ? (r.url || r.blob) : null; }
export async function blobUrl(id) {
  if (!id) return '';
  if (urlCache.has(id)) return urlCache.get(id);
  const r = await get('blobs', id); if (!r) return '';
  const u = r.url || URL.createObjectURL(r.blob); urlCache.set(id, u); return u;
}

// whole-house backup (keys excluded unless asked)
export async function exportAll({ includeKeys = false } = {}) {
  const out = { app: 'eve-phone', version: 1, at: new Date().toISOString(), data: {} };
  for (const name of Object.keys(STORES)) {
    let rows = await all(name);
    if (name === 'blobs') {
      rows = await Promise.all(rows.map(async r => r.url ? { id: r.id, url: r.url } : { id: r.id, url: await toDataURL(r.blob) }));
    }
    if (name === 'kv' && !includeKeys) {
      rows = rows.map(r => r.k === 'apiProfiles' ? { k: r.k, v: (r.v || []).map(p => ({ ...p, key: '' })) } : r);
    }
    if (name === 'memories') rows = rows.map(({ vec, vecText, vecModel, ...r }) => r); // vectors are rebuilt on demand
    out.data[name] = rows;
  }
  return out;
}
export async function importAll(json) {
  if (!json || json.app !== 'eve-phone') throw new Error('不是 Starbound 的备份文件');
  for (const name of Object.keys(STORES)) {
    const rows = json.data[name]; if (!rows) continue;
    await clear(name);
    const fixed = name === 'blobs' ? rows.map(r => r.url ? { id: r.id, url: r.url } : { id: r.id, url: `data:${r.type};base64,${r.data}` }) : rows;
    await putMany(name, fixed);
  }
}
function toDataURL(blob) { return new Promise((ok, bad) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => bad(new Error('图片读取失败')); f.readAsDataURL(blob); }); }
function toB64(blob) { return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); }); }
function fromB64(b64, type) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); }

export async function usage() {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate(); return e;
}
