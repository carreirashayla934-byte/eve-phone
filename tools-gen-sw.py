# regenerates sw.js with the full file list + version; run before each release: python3 tools-gen-sw.py v25
import os, sys, json
v = sys.argv[1]
files = ['./', 'index.html', 'manifest.webmanifest'] if os.path.exists('manifest.webmanifest') else ['./', 'index.html']
for d in ['css', 'js', 'js/views', 'fonts', 'assets/sfx', 'assets/splash', 'assets/frame']:
    for f in sorted(os.listdir(d)):
        p = f'{d}/{f}'
        if os.path.isfile(p) and not f.endswith('.txt'): files.append(p)
for f in sorted(os.listdir('.')):
    if f.endswith(('.png', '.svg', '.ico')): files.append(f)
open('sw.js', 'w').write(f"""// eve service worker {v}: network-first, full precache with progress reported to the page
const V = 'eve-{v}';
const FILES = {json.dumps(files)};
const tell = async msg => {{ for (const c of await self.clients.matchAll({{ includeUncontrolled: true }})) c.postMessage(msg); }};
self.addEventListener('install', e => {{
  e.waitUntil((async () => {{
    const cache = await caches.open(V); let done = 0; const total = FILES.length;
    await tell({{ type: 'upd', v: '{v}', done, total }});
    await Promise.all(FILES.map(async f => {{ try {{ const r = await fetch(f, {{ cache: 'no-cache' }}); if (r.ok) await cache.put(f, r); }} catch {{}} done++; await tell({{ type: 'upd', v: '{v}', done, total }}); }}));
    await self.skipWaiting();
  }})());
}});
self.addEventListener('activate', e => {{ e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => tell({{ type: 'ready', v: '{v}' }}))); }});
self.addEventListener('fetch', e => {{
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, {{ cache: 'no-cache' }}).then(r => {{ const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }}).catch(() => caches.match(e.request, {{ ignoreSearch: true }})));
}});
""")
print(len(files), 'files')
