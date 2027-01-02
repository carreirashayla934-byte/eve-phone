# regenerates sw.js with every file + a content hash, and the version; run before each release: python3 tools-gen-sw.py v121
# an update only downloads files whose hash changed; everything else is copied from the old cache (fast start after updates)
import os, sys, json, hashlib
v = sys.argv[1]
files = ['index.html'] + (['manifest.webmanifest'] if os.path.exists('manifest.webmanifest') else [])
for d in ['css', 'js', 'js/views', 'fonts', 'assets/sfx', 'assets/splash', 'assets/frame', 'vendor/decoupage', 'vendor/decoupage/core', 'vendor/decoupage/elements', 'vendor/petals']:
    for f in sorted(os.listdir(d)):
        p = f'{d}/{f}'
        if os.path.isfile(p) and not f.endswith('.txt'): files.append(p)
for f in sorted(os.listdir('.')):
    if f.endswith(('.png', '.svg', '.ico')): files.append(f)
H = {f: hashlib.sha1(open(f, 'rb').read()).hexdigest()[:10] for f in files}
H['./'] = H['index.html']
open('sw.js', 'w').write(f"""// eve service worker {v}: cache-first for app files; updates fetch only files whose hash changed
const V = 'eve-{v}';
const FILES = {json.dumps(H)};
const tell = async msg => {{ for (const c of await self.clients.matchAll({{ includeUncontrolled: true }})) c.postMessage(msg); }};
const stamp = async (r, h) => new Response(await r.blob(), {{ status: r.status, statusText: r.statusText, headers: [...r.headers, ['x-h', h]] }});
self.addEventListener('install', e => {{
  e.waitUntil((async () => {{
    const cache = await caches.open(V); const olds = (await caches.keys()).filter(k => k !== V);
    const need = [];
    for (const [f, h] of Object.entries(FILES)) {{
      let hit = null; for (const k of olds) {{ const r = await (await caches.open(k)).match(f); if (r && r.headers.get('x-h') === h) {{ hit = r; break; }} }}
      if (hit) await cache.put(f, hit); else need.push([f, h]);
    }}
    let done = 0; const total = need.length;
    if (total) await tell({{ type: 'upd', v: '{v}', done, total }});
    let i = 0; const worker = async () => {{ while (i < need.length) {{ const [f, h] = need[i++]; try {{ const r = await fetch(f, {{ cache: 'no-cache' }}); if (r.ok) await cache.put(f, await stamp(r, h)); }} catch {{}} done++; await tell({{ type: 'upd', v: '{v}', done, total }}); }} }};
    await Promise.all(Array.from({{ length: 6 }}, worker));
    await self.skipWaiting();
  }})());
}});
self.addEventListener('message', e => {{ if (e.data && e.data.type === 'ver' && e.source) e.source.postMessage({{ type: 'ready', v: '{v}' }}); }});
self.addEventListener('activate', e => {{ e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => tell({{ type: 'ready', v: '{v}' }}))); }});
self.addEventListener('fetch', e => {{
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET' || u.pathname.endsWith('/sw.js')) return;
  e.respondWith((async () => {{
    const c = await caches.open(V); const hit = await c.match(e.request, {{ ignoreSearch: true }});
    if (hit) return hit;
    try {{ return await fetch(e.request); }} catch {{ return (await c.match('./')) || Response.error(); }}
  }})());
}});
""")
print(len(H), 'files')
