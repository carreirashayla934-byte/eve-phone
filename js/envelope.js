// 手撕信封 — tear the strip off, the letter slides out, unfolds, and fans into a stack (memory/torn-envelope-interaction.md)
// Layers: back / folded letter / front (the tear strip grows out of the front). One jagged edge (240 points, a bump every
// 4 points, seeded jitter) is shared by the envelope mouth and the strip. Sequence runs on WAAPI + async/await + commitStyles.
import { h } from './ui.js';

const W = 300, H = 190, STRIP = 30, N = 240;
const PW = 270, PH = 396, PANEL = PH / 3;

function rng(seed) { let s = seed >>> 0 || 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function edge() {
  const r = rng(20270101), pts = [];
  for (let i = 0; i <= N; i++) { const x = i / N * W; const y = STRIP - 2 + Math.sin(i / 4 * Math.PI) * 1.6 + (r() - .5) * 2.4; pts.push([x, y]); }
  return pts;
}
const P = pts => pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',');
// paper grain: SVG noise as a data URI background
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .09 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;

// tearing sound: generated noise, loudness follows drag speed (no system sounds)
function tearSound() {
  let ctx, g, src;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < .12 ? 1 : .35);
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = .7;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    g = ctx.createGain(); g.gain.value = 0; src.connect(bp).connect(hp).connect(g).connect(ctx.destination); src.start();
  } catch { return { speed() {}, stop() {} }; }
  return {
    speed(v) { g.gain.setTargetAtTime(Math.min(.5, v / 2200), ctx.currentTime, .03); },
    stop() { try { g.gain.setTargetAtTime(0, ctx.currentTime, .05); setTimeout(() => { src.stop(); ctx.close(); }, 300); } catch {} },
  };
}

async function run(el, frames, opt) { const a = el.animate(frames, { fill: 'forwards', ...opt }); await a.finished; try { a.commitStyles(); } catch {} a.cancel(); }

function pageNode(p, i, n) {
  return h('div.tv-sheet', { style: { backgroundImage: GRAIN } },
    i === 0 && p.title ? h('h3', {}, p.title) : null,
    ...p.lines.map(t => h('p', {}, t)),
    i === n - 1 ? h('div.tv-sign', {}, h('span', {}, p.sign || ''), h('small', {}, p.date || '')) : null,
    n > 1 ? h('i.tv-no', {}, `${i + 1} / ${n}`) : null);
}
function paginate({ title, body, sign, date }) {
  const paras = String(body || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
  const pages = []; let cur = [], len = title ? 30 : 0;
  for (const t of paras) { if (len + t.length > 230 && cur.length) { pages.push(cur); cur = []; len = 0; } cur.push(t); len += t.length + 18; }
  if (cur.length || !pages.length) pages.push(cur);
  return pages.map(lines => ({ title, lines, sign, date }));
}

export function tearOpen(letter) {
  return new Promise(resolve => {
    const pts = edge();
    const pages = paginate(letter);
    const ov = h('div.tv'); const stage = h('div.tv-stage');
    const env = h('div.tv-env');
    const back = h('div.tv-back');
    const paper = h('div.tv-paper');
    // three folded panels; each front shows a third of page one; top & bottom fold over the middle
    const p1 = () => pageNode(pages[0], 0, pages.length);
    const panel = (k, cls) => h('div.tv-pn' + cls, {}, h('div.tv-f', {}, h('div.tv-cut', { style: { top: -k * PANEL + 'px' } }, p1())), h('div.tv-b', { style: { backgroundImage: GRAIN } }));
    const top = panel(0, '.t'), mid = panel(1, '.m'), bot = panel(2, '.b');
    paper.append(mid, top, bot);
    const front = h('div.tv-front', { style: { clipPath: `polygon(${P(pts)},${W}px ${H}px,0px ${H}px)`, backgroundImage: GRAIN } });
    const stripClip = `polygon(0px 0px,${W}px 0px,${P(pts.slice().reverse())})`;
    const strip = h('div.tv-strip', {}, h('div.tv-s-stuck', { style: { clipPath: stripClip, backgroundImage: GRAIN } }), h('div.tv-s-lift', {}, h('div.tv-s-face', { style: { clipPath: stripClip } })), h('i.tv-curl'));
    const tab = h('i.tv-tab');
    env.append(back, paper, front, strip, tab);
    stage.append(env); ov.append(stage); document.body.append(ov);
    requestAnimationFrame(() => ov.classList.add('on'));

    const stuck = strip.querySelector('.tv-s-stuck'), lift = strip.querySelector('.tv-s-lift'), curl = strip.querySelector('.tv-curl');
    // p = how far the finger has pulled (px from the right end); the fold sits halfway, the lifted part is mirrored over it
    const setP = d => {
      d = Math.max(0, Math.min(W * 2, d)); const fold = W - d / 2;
      strip.style.setProperty('--p', fold + 'px');
      stuck.style.clipPath = `polygon(0px 0px,${fold}px 0px,${P(pts.filter(([x]) => x <= fold).reverse())})`;
      lift.style.width = W + 'px'; lift.style.transformOrigin = fold + 'px 50%';
      lift.style.transform = `rotateY(${d > 0 ? 180 : 0}deg)`; lift.style.clipPath = `inset(0 0 0 ${fold}px)`;
      curl.style.left = fold - 3 + 'px'; curl.style.opacity = d > 2 ? 1 : 0; tab.style.opacity = d > 6 ? 0 : 1;
    };
    setP(0);

    let drag = null, pulled = 0, snd = null, done = false;
    strip.addEventListener('pointerdown', e => { if (done) return; drag = { x: e.clientX, t: performance.now(), last: e.clientX, d0: pulled }; try { strip.setPointerCapture(e.pointerId); } catch {} snd = snd || tearSound(); });
    strip.addEventListener('pointermove', e => {
      if (!drag) return; const now = performance.now(), v = Math.abs(e.clientX - drag.last) / Math.max(1, now - drag.t) * 1000; drag.last = e.clientX; drag.t = now;
      pulled = Math.max(0, drag.d0 + (drag.x - e.clientX)); setP(pulled); snd.speed(v);
    });
    const release = async () => {
      if (!drag) return; drag = null; snd?.speed(0);
      if (pulled < W * 2 / 3) { // less than a third of the way (the strip travels 2W): spring back
        const from = pulled, t0 = performance.now();
        const back = t => { const k = Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - k, 3); pulled = from * (1 - e); setP(pulled); if (k < 1) requestAnimationFrame(back); };
        requestAnimationFrame(back); return;
      }
      done = true; await finish();
    };
    strip.addEventListener('pointerup', release); strip.addEventListener('pointercancel', release);

    async function finish() {
      // 1. tear the rest of the way, the strip flies off
      await new Promise(r => { const from = pulled, t0 = performance.now(); const go = t => { const k = Math.min(1, (t - t0) / 260); pulled = from + (W * 2 - from) * k; setP(pulled); snd?.speed(k < 1 ? 1600 : 0); if (k < 1) requestAnimationFrame(go); else r(); }; requestAnimationFrame(go); });
      snd?.stop();
      await run(strip, [{ transform: 'none', opacity: 1 }, { transform: 'translate(-140px,-90px) rotate(-28deg)', opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.3,.1,.5,1)' });
      strip.remove(); tab.remove();
      // 2. the envelope straightens, the letter slides up out of it (and moves above the front)
      await run(env, [{ transform: 'rotate(-4deg)' }, { transform: 'rotate(0deg)' }], { duration: 360, easing: 'cubic-bezier(.2,1,.3,1)' });
      await run(paper, [{ transform: 'translateY(0)' }, { transform: 'translateY(-150px)' }], { duration: 620, easing: 'cubic-bezier(.3,.9,.3,1)' });
      paper.classList.add('out');
      // 3. the envelope drops away; the letter moves to the centre and grows
      const r = paper.getBoundingClientRect(); const s = Math.min(1.22, (innerWidth * .86) / PW);
      const cx = innerWidth / 2 - (r.left + r.width / 2), cy = innerHeight / 2 - (r.top + r.height / 2);
      await Promise.all([
        run(back, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(120vh) rotate(8deg)', opacity: .4 }], { duration: 650, easing: 'cubic-bezier(.5,0,.8,.4)' }),
        run(front, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(120vh) rotate(8deg)', opacity: .4 }], { duration: 650, easing: 'cubic-bezier(.5,0,.8,.4)' }),
        run(paper, [{ transform: 'translateY(-150px)' }, { transform: `translate(${cx}px,${cy - 150}px) scale(${s})` }], { duration: 650, easing: 'cubic-bezier(.2,1,.3,1)' }),
      ]);
      back.remove(); front.remove();
      // 4. the folds open one after the other (the paper grows from a third to the full page)
      paper.classList.add('open-a');
      await run(top, [{ transform: 'rotateX(-180deg)' }, { transform: 'rotateX(0deg)' }], { duration: 560, easing: 'cubic-bezier(.3,.8,.3,1)' });
      await run(bot, [{ transform: 'rotateX(180deg)' }, { transform: 'rotateX(0deg)' }], { duration: 560, easing: 'cubic-bezier(.3,.8,.3,1)' });
      // 5. the pages fan out into a stack: each one lower and further right
      const deck = h('div.tv-deck', { style: { transform: `scale(${s})` } });
      const cards = pages.map((p, i) => { const c = h('div.tv-card', { style: { zIndex: String(100 - i) } }, pageNode(p, i, pages.length)); return c; });
      deck.append(...cards); stage.replaceChildren(deck);
      let order = cards.map((_, i) => i);
      const lay = (anim = true) => order.forEach((idx, k) => { const c = cards[idx]; c.style.zIndex = String(100 - k);
        const tf = `translate(${k * 7}px,${k * 9}px) rotate(${k ? (k % 2 ? 1.2 : -0.8) : 0}deg)`; if (anim) run(c, [{ transform: c.style.transform || 'none' }, { transform: tf }], { duration: 420, easing: 'cubic-bezier(.2,1,.3,1)' }); else c.style.transform = tf; });
      lay(false); cards.slice(1).forEach((c, i) => run(c, [{ transform: 'none', opacity: 0 }, { transform: `translate(${(i + 1) * 7}px,${(i + 1) * 9}px) rotate(${i % 2 ? -0.8 : 1.2}deg)`, opacity: 1 }], { duration: 480, delay: i * 90, easing: 'cubic-bezier(.2,1,.3,1)' }));
      // tap the top page: it slides to the back; tap outside the stack: put the letter down
      deck.addEventListener('click', async e => {
        e.stopPropagation(); if (order.length < 2) return; const topI = order[0], c = cards[topI];
        await run(c, [{ transform: c.style.transform || 'none' }, { transform: 'translate(-60px,-30px) rotate(-8deg)' }], { duration: 220, easing: 'ease-out' });
        order = [...order.slice(1), topI]; lay();
      });
      ov.addEventListener('click', async () => { await run(ov, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }); ov.remove(); resolve(); }, { once: true });
    }
  });
}
