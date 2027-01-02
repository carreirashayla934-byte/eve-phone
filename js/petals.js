// petals that turn into birds and fly off, laid over the swallows on the splash
// vendor/petals = xiaxia-motion-library 13-petals-to-birds (MIT © 2026 夏夏的AI灵感) + three.js (MIT)
// the clip renders dark into a hidden WebGL canvas; each frame its light becomes silver-grey ink with alpha, so no box and no background
// its WebGL context is destroyed as soon as the clip ends or the splash goes, so it never competes with the app's glass (iOS keeps few contexts)
const S = src => new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = j; document.head.append(s); });
let ready = null, out = null, glc = null, dead = false;
function kill() {
  if (dead) return; dead = true;
  try { const g = glc && (glc.getContext('webgl2') || glc.getContext('webgl')); g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
  glc?.remove(); window.drawEffect = null;
}
export function preload(host) {
  if (ready) return ready;
  glc = document.createElement('canvas'); glc.id = 'petals'; glc.width = 960; glc.height = 720;
  glc.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1';
  document.body.append(glc);
  out = document.createElement('canvas'); out.className = 'sp-petals'; out.width = 480; out.height = 360; out.setAttribute('aria-hidden', 'true'); host.append(out);
  const mo = new MutationObserver(() => { if (!host.isConnected) { mo.disconnect(); kill(); } }); mo.observe(document.body, { childList: true });
  ready = (window.THREE ? Promise.resolve() : S('vendor/petals/three.js')).then(() => dead ? null : S('vendor/petals/effect.js')).then(() => dead ? null : window.effectReady).then(() => dead ? null : glc).catch(() => { kill(); return null; });
  return ready;
}
export async function play() {
  const gl = await ready; if (!gl || dead || !out?.isConnected || typeof window.drawEffect !== 'function') { kill(); return; }
  const g = out.getContext('2d', { willReadFrequently: true }), W = out.width, H = out.height;
  let last = 0, u = 0; const span = 2.7667, speed = .55; out.classList.add('on');
  const frame = now => {
    if (dead || !out.isConnected) { kill(); return; }
    u += Math.min(.034, last ? (now - last) / 1000 : 0) * speed; last = now;
    try { window.drawEffect(10 + Math.min(u, span - .001)); } catch { kill(); out.remove(); return; }
    g.globalCompositeOperation = 'copy'; g.drawImage(gl, 0, 0, W, H);
    const im = g.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const l = Math.max(d[i], d[i + 1], d[i + 2]); const a = l < 40 ? 0 : Math.min(255, (l - 40) * 1.5);
      d[i] = 118; d[i + 1] = 118; d[i + 2] = 126; d[i + 3] = a; }
    g.putImageData(im, 0, 0);
    if (u < span) requestAnimationFrame(frame); else { out.classList.remove('on'); kill(); }
  };
  requestAnimationFrame(frame);
}
