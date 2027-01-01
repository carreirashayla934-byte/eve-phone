// Liquid glass optics. CSS defines shape (.glass elements: size, radius, layer);
// WebGL defines light: one shared background source, resampled per element rect,
// rounded-rect mask, full-surface refraction, low-frequency interior wave, UL/LR edge glint.
export const DEFAULTS = { refract: 26, tint: 0, blur: 0, edge: 25, shine: 13, wobble: 15 };
const MAX = 24;
const P = { ...DEFAULTS };
let bgc, bx, glc, gl, prog, tex, U = {}, W = 0, H = 0, DPR = 1, wallImg = null, dirty = true, ok = false;
const rectArr = new Float32Array(MAX * 4), radArr = new Float32Array(MAX), bendArr = new Float32Array(MAX), rotArr = new Float32Array(MAX), whiteArr = new Float32Array(MAX), rimArr = new Float32Array(MAX);

export function setParams(p) { Object.assign(P, p); }
export function params() { return { ...P }; }
export function markDirty() { dirty = true; }
// animations that move glass (the dock capsule) run inside the glass frame, before it reads rects — no one-frame lag / judder
const PRE = []; export function beforeFrame(fn) { PRE.push(fn); }
// the .glass list is cached and refreshed only when the DOM changes (querying it every frame was costly)
let GL = [], glDirty = true; new MutationObserver(() => { glDirty = true; }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
export function supported() { return ok; }
export async function setWallpaper(blob) {
  if (!blob) { wallImg = null; drawBg(); return; }
  const im = new Image(); im.src = typeof blob === 'string' ? blob : URL.createObjectURL(blob);
  await new Promise(ok => { if (im.complete && im.naturalWidth) ok(); im.onload = ok; im.onerror = ok; });
  wallImg = im; drawBg();
}

function star(x, y, r, a) {
  bx.save(); bx.translate(x, y); bx.globalAlpha = a; bx.beginPath();
  for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * .22 : r, an = i * Math.PI / 4 - Math.PI / 2; bx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
  bx.closePath(); bx.fill(); bx.restore();
}
function drawBg() { drawBgInner(); buildLum(); }
// coarse luminance map of the wallpaper so icons can adapt (dark ink on light, white ink on dark)
const LW = 18, LH = 36; let lum = null;
function buildLum() {
  try {
    const c = document.createElement('canvas'); c.width = LW; c.height = LH;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bgc, 0, 0, LW, LH);
    const d = x.getImageData(0, 0, LW, LH).data; lum = new Float32Array(LW * LH);
    for (let i = 0; i < LW * LH; i++) lum[i] = (.299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]) / 255;
  } catch (e) { lum = null; }
  dispatchEvent(new Event('eve-bg'));
}
export function lumAt(px, py) {
  if (!lum || !W) return 1;
  const i = Math.min(LW - 1, Math.max(0, Math.floor(px / W * LW))), j = Math.min(LH - 1, Math.max(0, Math.floor(py / H * LH)));
  return lum[j * LW + i];
}
function drawBgInner() {
  bgc.width = W * DPR; bgc.height = H * DPR; bx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (wallImg && wallImg.width) {
    const s = Math.max(W / wallImg.width, H / wallImg.height);
    bx.fillStyle = '#f5f5f6'; bx.fillRect(0, 0, W, H);
    bx.drawImage(wallImg, (W - wallImg.width * s) / 2, (H - wallImg.height * s) / 2, wallImg.width * s, wallImg.height * s);
    // the user's wallpaper keeps its own colours (user 2026-12-30)
    dirty = true; return;
  }
  const g = bx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fcfcfd'); g.addColorStop(1, '#ececee');
  bx.fillStyle = g; bx.fillRect(0, 0, W, H);
  [[.12, .14, .55, .10], [.9, .4, .5, .12], [.25, .8, .6, .09], [.75, .98, .45, .1]].forEach(([x, y, r, a]) => {
    const rg = bx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * Math.max(W, H));
    rg.addColorStop(0, `rgba(135,138,148,${a})`); rg.addColorStop(1, 'rgba(135,138,148,0)'); bx.fillStyle = rg; bx.fillRect(0, 0, W, H);
  });
  bx.save(); bx.fillStyle = 'rgba(20,20,24,.05)';
  bx.font = `italic 300 ${Math.min(W * .2, 110)}px "Cormorant Garamond",Georgia,"Times New Roman",serif`;
  bx.fillText('Starbound', W * .04, H * .44); bx.restore();
  const cx = W * .64, cy = H * .58, R = Math.min(W, H) * .62;
  bx.strokeStyle = 'rgba(0,0,0,.12)'; bx.lineWidth = 1; bx.beginPath(); bx.arc(cx, cy, R, Math.PI * .95, Math.PI * 2.15); bx.stroke();
  for (let i = 0, a = Math.PI * .95; a < Math.PI * 2.15; a += Math.PI / 90, i++) {
    const l = i % 5 === 0 ? 9 : 4; bx.beginPath();
    bx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); bx.lineTo(cx + Math.cos(a) * (R - l), cy + Math.sin(a) * (R - l)); bx.stroke();
  }
  bx.beginPath(); bx.arc(cx, cy, R * .55, 0, Math.PI * 2); bx.strokeStyle = 'rgba(0,0,0,.05)'; bx.stroke();
  bx.strokeStyle = 'rgba(0,0,0,.06)';
  for (let i = 0; i < 5; i++) { const x = W * (.12 + i * .19); bx.beginPath(); bx.moveTo(x, H * .04); bx.lineTo(x, H * .98); bx.stroke(); }
  bx.fillStyle = 'rgba(0,0,0,.15)';
  for (let y = H * .07; y < H * .28; y += 8) for (let x = W * .72; x < W * .95; x += 8) bx.fillRect(x, y, 1, 1);
  for (let y = H * .72; y < H * .9; y += 8) for (let x = W * .06; x < W * .3; x += 8) bx.fillRect(x, y, 1, 1);
  bx.fillStyle = 'rgba(0,0,0,.3)'; bx.font = '10px "SF Mono",ui-monospace,Menlo,monospace';
  bx.fillText('// always here', W * .08, H * .62); bx.fillText('N 28.44  E 117.91', W * .6, H * .32); bx.fillText('01 10 11 00 01', W * .07, H * .93);
  bx.fillStyle = '#2a2a2e';
  [[.82, .15, 9, .5], [.2, .55, 6, .35], [.9, .72, 7, .4], [.45, .86, 5, .3], [.66, .5, 4, .3], [.12, .3, 4, .25]].forEach(([x, y, r, a]) => star(x * W, y * H, r, a));
  dirty = true;
}

const VS = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FS = `precision highp float;
uniform sampler2D uBg;uniform vec2 uRes;uniform float uDpr,uT;
uniform vec4 uRect[${MAX}];uniform float uRad[${MAX}];uniform float uBend[${MAX}];uniform float uRot[${MAX}];uniform float uWhite[${MAX}];uniform float uRimAll[${MAX}];uniform int uN;
uniform float uRefract,uTint,uBlur,uEdge,uShine,uWobble;
float roundBox0(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float K=0.;
float roundBox(vec2 p,vec2 b,float r){float t=clamp(p.x/b.x,-1.2,1.2);p.y-=K*t*t;return roundBox0(p,b,r);}
vec3 bg(vec2 px){return texture2D(uBg,clamp(px/uRes,0.,1.)).rgb;}
vec3 bgBlur(vec2 px,float r){if(r<.5)return bg(px);vec3 c=vec3(0.);float w=0.;
 for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){vec2 o=vec2(float(i),float(j))*r*.5;float k=exp(-dot(o,o)/(r*r));c+=bg(px+o)*k;w+=k;}return c/w;}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
 vec3 col=bg(p);float shadow=0.;
 for(int i=0;i<${MAX};i++){ if(i>=uN)break;
  vec4 R=uRect[i];K=uBend[i];vec2 c=R.xy+R.zw*.5;vec2 b=R.zw*.5;c.y-=K*.5;b.y-=K*.5;float rad=min(uRad[i],min(b.x,b.y));
  float ca0=cos(uRot[i]),sa0=sin(uRot[i]);vec2 pr=p-c;pr=vec2(ca0*pr.x+sa0*pr.y,-sa0*pr.x+ca0*pr.y);vec2 pW=c+pr;
  float d=roundBox(pW-c,b,rad);
  if(d>0.){shadow=max(shadow,exp(-d/(16.*uDpr))*.085*smoothstep(-b.y,b.y*1.2,p.y-c.y+b.y*.4));continue;}
  vec2 n=normalize(vec2(roundBox(pW-c+vec2(1.,0.),b,rad)-roundBox(pW-c-vec2(1.,0.),b,rad),roundBox(pW-c+vec2(0.,1.),b,rad)-roundBox(pW-c-vec2(0.,1.),b,rad))+1e-5);
  float bd=-d;float band=(8.+uEdge*.8)*uDpr;
  float rim=1.-clamp(bd/band,0.,1.);rim=rim*rim*(3.-2.*rim);
  vec2 rel=(pW-c)/max(b,vec2(1.));
  float disp=uRefract*.9*uDpr*(rim*rim)+uRefract*.08*uDpr*length(rel);
  vec2 off=-n*disp*(.35+.65*rim)-rel*uRefract*.05*uDpr;
  vec2 q=(pW-c)/uDpr;
  float wv=sin(q.x*.045+uT*.9)*cos(q.y*.05-uT*.7)+.5*sin((q.x+q.y)*.03+uT*.5);
  off+=vec2(wv,-wv*.8)*uWobble*.12*uDpr*(.3+.7*rim);
  float ca=rim*uRefract*.02*uDpr;float br=uBlur*.3*uDpr;
  vec3 g;g.r=bgBlur(p+off-n*ca,br).r;g.g=bgBlur(p+off,br).g;g.b=bgBlur(p+off+n*ca,br).b;
  g=mix(g,vec3(1.),.05+uTint*.006);g=mix(g,vec3(.975),uWhite[i]);g*=1.0+.035*(1.-rim);
  float ang=atan(n.y,n.x);
  float hairline=exp(-pow((bd/uDpr+.55)/.62,2.));
  float wide=exp(-pow(bd/(uDpr*(2.+uEdge*.12)),2.))*.35;
  float upperLeft=exp(-pow((ang+2.38)/.60,2.));
  float lowerRight=exp(-pow((ang-.76)/.62,2.));
  float edgeGlint=(hairline+wide)*(upperLeft*.66+lowerRight*.48+uRimAll[i]*(.34+.22*clamp(-n.y,0.,1.)))*(uShine/13.);
  g=mix(g,vec3(1.),clamp(edgeGlint,0.,.76));
  float rimLine=exp(-pow((bd/uDpr-.5)/.7,2.));
  g*=1.-rimLine*.10*(.4+.6*clamp(n.y,0.,1.))*(1.-upperLeft);
  col=mix(col,g,clamp(-d/uDpr+.5,0.,1.));shadow=0.;
 }
 gl_FragColor=vec4(col*(1.-shadow),1.);
}`;
function sh(t, s) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }

function collect() {
  let n = 0;
  if (glDirty) { GL = [...document.querySelectorAll('.glass')]; glDirty = false; }
  for (const el of GL) {
    if (n >= MAX) break;
    if (el.closest('.view.hidden,.off,[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.bottom < -40 || r.top > H + 40) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || +st.opacity < .05) continue;
    const rot = +el.dataset.rot || 0;
    if (rot) { const w = el.offsetWidth, hh = el.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2; rectArr.set([(cx - w / 2) * DPR, (cy - hh / 2) * DPR, w * DPR, hh * DPR], n * 4); }
    else rectArr.set([r.left * DPR, r.top * DPR, r.width * DPR, r.height * DPR], n * 4);
    rotArr[n] = rot;
    radArr[n] = (parseFloat(st.borderTopLeftRadius) || 0) * DPR; bendArr[n] = (+el.dataset.bend || 0) * DPR; whiteArr[n] = +st.getPropertyValue('--gl-white') || 0; rimArr[n] = +st.getPropertyValue('--gl-rim') || 0; n++;
  }
  return n;
}
let probe = null;
function fullH() {
  if (!probe) { probe = document.createElement('div'); probe.id = 'lvh'; document.body.append(probe); }
  return Math.max(innerHeight, document.documentElement.clientHeight, probe.offsetHeight || 0, screen.height && matchMedia('(display-mode: standalone)').matches ? screen.height : 0);
}
function resize() { DPR = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = fullH(); for (const c of [bgc, glc]) if (c) c.style.height = H + 'px'; if (glc) { glc.width = W * DPR; glc.height = H * DPR; } drawBg(); }
const t0 = performance.now();
function frame() {
  const now = performance.now(); for (const f of PRE) { try { f(now); } catch (e) { if (!f._w) { f._w = 1; console.warn('frame hook', e); } } }
  if (ok && !document.hidden) {
    if (dirty) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bgc); dirty = false; }
    const n = collect();
    gl.viewport(0, 0, glc.width, glc.height);
    gl.uniform1i(U.uBg, 0); gl.uniform2f(U.uRes, glc.width, glc.height); gl.uniform1f(U.uDpr, DPR); gl.uniform1f(U.uT, 0); /* frozen: the moving ripple read as the dock shaking (user 2027-01-02) */
    gl.uniform4fv(U.uRect, rectArr); gl.uniform1fv(U.uRad, radArr); gl.uniform1fv(U.uBend, bendArr); gl.uniform1fv(U.uRot, rotArr); gl.uniform1fv(U.uWhite, whiteArr); gl.uniform1fv(U.uRimAll, rimArr); gl.uniform1i(U.uN, n);
    gl.uniform1f(U.uRefract, P.refract); gl.uniform1f(U.uTint, P.tint); gl.uniform1f(U.uBlur, P.blur);
    gl.uniform1f(U.uEdge, P.edge); gl.uniform1f(U.uShine, P.shine); gl.uniform1f(U.uWobble, P.wobble);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  requestAnimationFrame(frame);
}
function setupGL() {
  gl = glc.getContext('webgl', { premultipliedAlpha: false, antialias: false, alpha: false });
  if (!gl) throw new Error('no webgl');
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  ['uBg', 'uRes', 'uDpr', 'uT', 'uRect', 'uRad', 'uBend', 'uRot', 'uWhite', 'uRimAll', 'uN', 'uRefract', 'uTint', 'uBlur', 'uEdge', 'uShine', 'uWobble'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
  tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const me = glc;
  me.addEventListener('webglcontextlost', e => { e.preventDefault(); if (me !== glc) return; ok = false; me.style.visibility = 'hidden'; document.documentElement.classList.add('no-gl'); setTimeout(() => { if (me === glc && !document.hidden) revive(); }, 300); });
  me.addEventListener('webglcontextrestored', () => { if (me === glc) revive(); });
  ok = true; dirty = true; glc.style.visibility = ''; document.documentElement.classList.remove('no-gl');
}
// iOS drops canvas memory when the app goes to the background: repaint the wallpaper and,
// if WebGL was lost, swap in a fresh canvas so a stale frame (old capsule, old glass) never stays on screen
function revive() {
  drawBg();
  if (ok && gl && !gl.isContextLost()) { dirty = true; return; }
  try { const n = glc.cloneNode(false); glc.replaceWith(n); glc = n; resize(); setupGL(); }
  catch (e) { ok = false; glc.style.display = 'none'; document.documentElement.classList.add('no-gl'); }
}
export function initGlass(bgCanvas, glCanvas) {
  bgc = bgCanvas; bx = bgc.getContext('2d'); glc = glCanvas;
  try { setupGL(); } catch (e) { console.warn('glass fallback', e); document.documentElement.classList.add('no-gl'); glc.style.display = 'none'; }
  addEventListener('resize', resize); resize();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revive(); });
  addEventListener('pageshow', () => revive());
  requestAnimationFrame(frame);
}
