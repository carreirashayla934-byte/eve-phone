// petals that turn into birds and fly off, laid over the swallows on the splash
// vendor/petals = xiaxia-motion-library 13-petals-to-birds (MIT © 2026 夏夏的AI灵感) + three.js (MIT)
// the clip renders dark into a hidden WebGL canvas; each frame its light becomes silver-grey ink with alpha, so no box and no background
const S = src => new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = j; document.head.append(s); });
let ready = null, out = null;
export function preload(host) {
  if (ready) return ready;
  const gl = document.createElement('canvas'); gl.id = 'petals'; gl.width = 960; gl.height = 720; gl.style.cssText = 'position:fixed;left:-9999px;top:0;width:960px;height:720px;opacity:0;pointer-events:none';
  document.body.append(gl);
  out = document.createElement('canvas'); out.className = 'sp-petals'; out.width = 480; out.height = 360; out.setAttribute('aria-hidden', 'true'); host.append(out);
  ready = (window.THREE ? Promise.resolve() : S('vendor/petals/three.js')).then(() => S('vendor/petals/effect.js')).then(() => window.effectReady).then(() => gl).catch(() => null);
  return ready;
}
export async function play() {
  const gl = await ready; if (!gl || !out?.isConnected || typeof window.drawEffect !== 'function') { gl?.remove(); return; }
  const g = out.getContext('2d', { willReadFrequently: true }), W = out.width, H = out.height;
  let last = 0, u = 0; const span = 2.7667, speed = .55; out.classList.add('on');
  const frame = now => {
    if (!out.isConnected) { gl.remove(); return; }
    u += Math.min(.034, last ? (now - last) / 1000 : 0) * speed; last = now;
    try { window.drawEffect(10 + Math.min(u, span - .001)); } catch { gl.remove(); out.remove(); return; }
    g.globalCompositeOperation = 'copy'; g.drawImage(gl, 0, 0, W, H);
    const im = g.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const l = Math.max(d[i], d[i + 1], d[i + 2]); const a = l < 40 ? 0 : Math.min(255, (l - 40) * 1.5);
      d[i] = 118; d[i + 1] = 118; d[i + 2] = 126; d[i + 3] = a; }
    g.putImageData(im, 0, 0);
    if (u < span) requestAnimationFrame(frame); else { out.classList.remove('on'); setTimeout(() => { gl.remove(); }, 1000); }
  };
  requestAnimationFrame(frame);
}
