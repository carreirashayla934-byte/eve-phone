// eve service worker v73: network-first, full precache with progress reported to the page
const V = 'eve-v73';
const FILES = ["./", "index.html", "css/app.css", "css/chat.css", "js/api.js", "js/auto.js", "js/db.js", "js/glass-icons.js", "js/glass.js", "js/main.js", "js/memory.js", "js/prompt.js", "js/sound.js", "js/store.js", "js/ui.js", "js/views/apiface.js", "js/views/calendar.js", "js/views/character.js", "js/views/chat.js", "js/views/diary.js", "js/views/letters.js", "js/views/masks.js", "js/views/memory.js", "js/views/moments.js", "js/views/persona.js", "js/views/settings.js", "fonts/action-cn.woff2", "fonts/bagadang.woff2", "fonts/italianno.woff2", "fonts/serif-cn.woff2", "fonts/york.woff2", "assets/sfx/back-001.mp3", "assets/sfx/bong-001.mp3", "assets/sfx/click-001.mp3", "assets/sfx/click-002.mp3", "assets/sfx/close-002.mp3", "assets/sfx/confirmation-001.mp3", "assets/sfx/confirmation-002.mp3", "assets/sfx/drop-002.mp3", "assets/sfx/drop-004.mp3", "assets/sfx/error-004.mp3", "assets/sfx/glass-001.mp3", "assets/sfx/glass-003.mp3", "assets/sfx/glitch-001.mp3", "assets/sfx/maximize-004.mp3", "assets/sfx/maximize-006.mp3", "assets/sfx/minimize-003.mp3", "assets/sfx/open-002.mp3", "assets/sfx/pluck-001.mp3", "assets/sfx/pluck-002.mp3", "assets/sfx/question-001.mp3", "assets/sfx/scratch-002.mp3", "assets/sfx/scroll-002.mp3", "assets/sfx/select-001.mp3", "assets/sfx/select-003.mp3", "assets/sfx/switch-001.mp3", "assets/sfx/tick-001.mp3", "assets/sfx/toggle-002.mp3", "assets/sfx/ui-click3.mp3", "assets/sfx/ui-rollover3.mp3", "assets/sfx/ui-switch13.mp3", "assets/splash/arrow.png", "assets/splash/band.png", "assets/splash/bfly-moon.png", "assets/splash/bfly-stem.png", "assets/splash/bird0.png", "assets/splash/bird1.png", "assets/splash/bird2.png", "assets/splash/bird3.png", "assets/splash/cage.png", "assets/splash/clock.png", "assets/splash/crescent.png", "assets/splash/dagger.png", "assets/splash/hands.png", "assets/splash/ring.png", "assets/splash/script.png", "assets/splash/sky.png", "assets/splash/stave.png", "icon.png"];
const tell = async msg => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg); };
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(V); let done = 0; const total = FILES.length;
    await tell({ type: 'upd', v: 'v73', done, total });
    await Promise.all(FILES.map(async f => { try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) await cache.put(f, r); } catch {} done++; await tell({ type: 'upd', v: 'v73', done, total }); }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(() => tell({ type: 'ready', v: 'v73' }))); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
