// petals that turn into birds and fly off, laid over the swallows on the splash
// vendor/petals = xiaxia-motion-library 13-petals-to-birds (MIT © 2026 夏夏的AI灵感) + three.js (MIT)
const S = src => new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = j; document.head.append(s); });
let ready = null;
export function preload(host) {
  if (ready) return ready;
  const c = document.createElement('canvas'); c.id = 'petals'; c.className = 'sp-petals'; c.setAttribute('aria-hidden', 'true'); host.append(c);
  ready = (window.THREE ? Promise.resolve() : S('vendor/petals/three.js')).then(() => S('vendor/petals/effect.js')).then(() => window.effectReady).then(() => c).catch(() => null);
  return ready;
}
export async function play() {
  const c = await ready; if (!c || !c.isConnected || typeof window.drawEffect !== 'function') return;
  const t0 = performance.now(), span = 2.7667, speed = .55; c.classList.add('on');
  const f = now => { if (!c.isConnected) return; const u = (now - t0) / 1000 * speed;
    try { window.drawEffect(10 + Math.min(u, span - .001)); } catch { c.remove(); return; }
    if (u < span) requestAnimationFrame(f); else c.classList.remove('on'); };
  requestAnimationFrame(f);
}
