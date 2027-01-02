var J=`#version 300 es
  precision highp float;

  uniform vec2 uRes;          // canvas size in CSS px
  uniform float uDpr;
  uniform vec2 uHeadC;        // head pill: centre, half-extents
  uniform vec2 uHeadB;
  uniform vec2 uTailC;        // tail pill lagging behind the head
  uniform vec2 uTailB;
  uniform float uTime;
  uniform float uGoo;         // smooth-min radius (head/tail merge)
  uniform float uAmp;         // sustained liquid amplitude, computed in JS
  uniform float uFill;        // base fill alpha
  uniform float uRim;         // rim-light strength
  uniform float uWater;       // 0 = flat Frost variant, 1 = lit Dew
  uniform float uSwift;       // 0 = Frost/Dew, 1 = Liquid Glass (Swift)
  uniform float uDark;        // Swift film: 0 light appearance, 1 dark
  uniform sampler2D uEnv;     // what the dock floats over, for refraction
  uniform float uHasEnv;      // 0 when no environment image is available
  uniform vec2 uEnvO;         // uv of the dock's origin within the env
  uniform vec2 uEnvS;         // uv per dock-local CSS px
  uniform float uRefract;     // lens strength, px of maximum bend
  uniform sampler2D uLabels;  // the tab labels, painted for Swift to bend
  uniform float uLabelsOn;    // 1 while the shader owns the labels

  out vec4 outColor;

  const vec3 LUMA = vec3(0.299, 0.587, 0.114);

  /* Rim highlights take the hue of what is behind them \u2014 a bright,
     saturated backdrop lights the rim in its own colour; dark or grey
     goes white. */
  vec3 highlightColor(vec3 bg) {
    float l = dot(bg, LUMA);
    vec3 chroma = bg / max(l, 0.001);
    float colorful = length(bg - vec3(l));
    float k = smoothstep(0.0, 0.6, l) * smoothstep(0.0, 0.35, colorful);
    return mix(vec3(1.0), clamp(mix(vec3(1.0), chroma, 1.3), 0.0, 1.0), k);
  }

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  /* Polynomial smooth-min: what makes head and tail read as one blob of
     liquid instead of two overlapping pills. */
  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  void main() {
    vec2 p = gl_FragCoord.xy / uDpr;
    p.y = uRes.y - p.y; // y-down, to match element coordinates

    float rH = min(uHeadB.x, uHeadB.y);
    float rT = min(uTailB.x, uTailB.y);
    float d = smin(
      sdRoundBox(p - uHeadC, uHeadB, rH),
      sdRoundBox(p - uTailC, uTailB, rT),
      uGoo
    );

    /* Liquid life. Three slow bands at irrational frequency ratios \u2014 the
       pattern never visibly repeats, so a held base keeps flooding and
       re-shaping on its own (uAmp). */
    d += uAmp * (
        0.70 * sin(p.x * 0.085 + uTime * 2.7) * sin(p.y * 0.170 - uTime * 2.1)
      + 0.50 * sin(p.x * 0.230 - uTime * 5.3 + p.y * 0.110)
      + 0.35 * sin((p.x + p.y) * 0.067 + uTime * 3.9)
    );

    float aa = 1.0 - smoothstep(-0.75, 0.75, d);
    const vec3 CORE = vec3(0.878, 0.878, 0.890); /* #E0E0E3 */
    vec2 g = normalize(vec2(dFdx(d), dFdy(d)) + 1e-6);

    /* --- Frost variant: the flat translucent pill with a whisper of
       top-left rim light. --- */
    float aFlat = uFill * aa;
    float rimBand = (smoothstep(-4.0, -0.5, d) - smoothstep(-0.5, 0.75, d))
      * clamp(dot(g, normalize(vec2(0.55, 0.85))), 0.0, 1.0);
    vec3 colFlat = CORE * aFlat + vec3(1.0) * rimBand * uRim;
    aFlat += rimBand * uRim;

    /* --- Dew variant --- */
    /* Pseudo-3D: inflate the 2D field into a rounded shell and light it.
       The normal's xy comes from the field's gradient \u2014 which already
       carries the liquid wobble, so the highlights swim as the surface
       floods \u2014 and z follows a hemisphere profile over the outer SHELL px.
       No raymarching: the whole "3D" is this one normal. */
    const float SHELL = 12.0;
    float depth = clamp(-d / SHELL, 0.0, 1.0);
    float z = sqrt(depth * (2.0 - depth));
    vec3 N = normalize(vec3(g * (1.0 - z), max(z, 0.02)));

    /* Key light top-left (y-down space), soft bounce from the lower
       right, fresnel for the water-over-white rim. */
    vec3 L = normalize(vec3(-0.45, -0.65, 0.62));
    float spec = pow(max(dot(N, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 80.0);
    float bounce = pow(max(dot(N, normalize(vec3(0.5, 0.6, 0.55))), 0.0), 18.0);
    float fres = pow(1.0 - N.z, 2.0);

    /* Clear core, blue where the surface turns away from the eye \u2014 the
       droplet reads white in the middle and saturates at its curves. */
    const vec3 BLUE = vec3(0.08, 0.28, 0.86);
    vec3 cBody = mix(CORE, BLUE, clamp(fres * 0.9, 0.0, 1.0));

    /* Refraction: bend the backdrop through the shell like a lens. The
       normal tilts toward the rim, so samples pull inward \u2014 the edge
       bends hard \u2014 and the whole core magnifies: samples pull toward the
       head's centre by the shell height, so the drop reads as a lens over
       the scene rather than a clear pane. The wobble in the normals makes
       the refracted scene swim while the liquid floods. */
    vec2 uv = uEnvO + p * uEnvS;
    vec2 bend = -N.xy * uRefract * (0.15 + 0.85 * (1.0 - N.z))
      - (p - uHeadC) * 0.22 * z;
    vec3 env = textureLod(uEnv, uv + bend * uEnvS, 0.0).rgb;

    /* With a backdrop to bend the drop is glass \u2014 the refracted scene
       brightened through the shell's crown and blue-tinted where the
       surface turns; without one it stays the translucent tinted body. */
    vec3 glassC = mix(env * mix(1.0, 1.14, z), BLUE, clamp(fres * 0.55, 0.0, 1.0));
    float aTint = clamp(uFill * mix(0.6, 2.4, fres), 0.0, 1.0);
    float aGlass = clamp(0.5 + uFill + 0.25 * fres, 0.0, 1.0);
    float aWater = mix(aTint, aGlass, uHasEnv) * aa;
    vec3 colWater = mix(cBody, glassC, uHasEnv) * aWater;

    /* Speculars add light and opacity together (premultiplied). */
    float lightA = clamp((spec * 6.0 + bounce * 1.2) * uRim, 0.0, 1.0) * aa;
    colWater += vec3(1.0) * lightA;
    aWater = clamp(aWater + lightA, 0.0, 1.0);

    /* --- Swift variant: Apple's Liquid Glass --- */
    /* Fixed to the native material, not the Dew/Frost knobs: the material has
       a thickness, and over the outer T px the surface rises on a quarter-
       circle profile whose normal is the whole look. (g's y points screen-up
       \u2014 dFdy runs against p's y-down.) Checked against the native tab bar and
       the Impeller port (whynotmake-it/liquid_glass_renderer). */
    /* Thin enough that the labels sit in the flat interior \u2014 a thicker rim
   bends the tops and bottoms of the letters. */
float T = clamp(min(uHeadB.y, uTailB.y) * 0.3, 4.0, 8.0);
    float nc = clamp((T + d) / T, 0.0, 1.0);
    float ns = sqrt(max(0.0, 1.0 - nc * nc));
    vec3 Ns = normalize(vec3(g * nc, ns));
    float xh = T + d;
    float height = d < -T ? T : sqrt(max(0.0, T * T - xh * xh));

    /* Lensing: refract a straight-down ray through the rim (IOR 1.5) and
       follow it to a virtual floor below the surface. Samples pull hard
       inward, so the rim shows the interior compressed and mirrored while
       the middle stays flat and sharp. */
    vec3 R = refract(vec3(0.0, 0.0, -1.0), Ns, 1.0 / 1.5);
    vec2 disp = R.xy * ((height + T * 4.0) / max(abs(R.z), 0.001));
    float dl = length(disp);
    float maxD = T * 6.0;
    if (dl > maxD) disp *= maxD / dl;
    vec2 dispP = vec2(disp.x, -disp.y); // back to y-down
    /* The labels are part of the backdrop the glass bends \u2014 Apple floats the
       selection pill above the bar's items, so text at the rim compresses
       and fringes with the rest of the scene while the middle stays sharp.
       The dock fades its DOM labels out while Swift is up and draws them
       from this texture instead; outside the pill they are unbent. */
    vec2 bendL = dispP * aa;
    vec4 labR = texture(uLabels, (p + bendL * 1.2) / uRes);
    vec4 labG = texture(uLabels, (p + bendL) / uRes);
    vec4 labB = texture(uLabels, (p + bendL * 0.8) / uRes);
    /* The canvas uploads straight alpha; premultiply here so the anti-aliased
       edges composite as coverage rather than as full ink. */
    vec3 labRGB = vec3(labR.r * labR.a, labG.g * labG.a, labB.b * labB.a) * uLabelsOn;
    vec3 labA3 = vec3(labR.a, labG.a, labB.a) * uLabelsOn;
    float labA = labG.a * uLabelsOn;

    /* Dispersion: red bends more than blue, so the rim fringes rainbow the
       way the native rim does; the interior (no bend) stays clean. */
    vec3 bgS;
    bgS.r = textureLod(uEnv, uv + dispP * 1.2 * uEnvS, 0.0).r;
    bgS.g = textureLod(uEnv, uv + dispP * uEnvS, 0.0).g;
    bgS.b = textureLod(uEnv, uv + dispP * 0.8 * uEnvS, 0.0).b;

    /* The film: the material brightens what it sits on \u2014 a white veil in the
       light appearance, a dark one over dark scenes (uDark). Over a solid
       ground there is nothing to bend, so the body is a plain tinted pill. */
    vec3 film = mix(vec3(1.0), vec3(0.12, 0.12, 0.14), uDark);
    float filmA = mix(0.2, 0.3, uDark);
    vec3 colS = mix(CORE, mix(bgS, film, filmA), uHasEnv);
    float aS = mix(0.28, 1.0, uHasEnv) * aa;

    /* Edge definition: a hairline of light on the silhouette, keyed top-left
       with a weaker counter-light, coloured by the backdrop; a whisper of
       shade on the inside of the rim; a soft shadow cast outside. */
    vec2 Ls = normalize(vec2(-0.55, 0.85));
    float key = max(dot(Ns.xy, Ls), 0.0);
    float counter = max(dot(Ns.xy, -Ls), 0.0);
    float dir = pow(key + counter * 0.7, 1.5);
    float hair = 1.0 / (1.0 + 0.89 * pow((d + 0.7) / 1.3, 2.0));
    vec3 hl = highlightColor(mix(vec3(0.9), colS, uHasEnv));
    float lightS = clamp(hair * (dir * 1.1 + 0.15), 0.0, 1.0) * aa;
    float shade = (smoothstep(-T, -T * 0.35, d) - smoothstep(-T * 0.35, 0.0, d)) * 0.1 * uHasEnv;
    colS = colS * (1.0 - shade) * aS + hl * lightS;
    aS = clamp(aS + lightS, 0.0, 1.0);
    /* The ink sits on top of the glass, as Apple draws the selected label:
       bent at the rim, but never tinted by the film or the rim light. */
    colS = labRGB + colS * (1.0 - labA3);
    aS = labA + aS * (1.0 - labA);
    /* A hairline of shade just outside the edge defines the silhouette
   against bright scenes; the soft shadow falls off beyond it. */
float shadowS = (0.16 * exp(-max(d, 0.0) / 9.0) + 0.14 * exp(-max(d, 0.0) / 1.2)) * (1.0 - aa);
    aS = clamp(aS + shadowS, 0.0, 1.0);

    vec3 col = mix(mix(colFlat, colWater, uWater), colS, uSwift);
    float a = mix(mix(aFlat, aWater, uWater), aS, uSwift);
    outColor = vec4(col, a);
  }
`,Q=`#version 300 es
  void main() {
    vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
  }
`;var A=class{constructor(o,c,e){this.k=c;this.damp=e;this.x=o}x;v=0;step(o,c){let e=(o-this.x)*this.k-this.v*this.damp;this.v+=e*c,this.x+=this.v*c}snap(o){this.x=o,this.v=0}};var N={headK:380,headDamp:32,tailK:150,tailDamp:14,inset:0,press:.92,liquid:1.5,fill:.2,rim:.14,refract:8},pe=5,O=.6,ge=18,be=220,xe={headK:250,headDamp:25,tailK:150,tailDamp:15};var ve=(r,o,c)=>Math.min(Math.max(r,o),c);function we(r,o){let c=r.querySelector(".ld-base");if(!(c instanceof HTMLCanvasElement))return null;let e=c.getContext("webgl2",{premultipliedAlpha:!0});if(!e)return null;let T=e.createProgram();for(let[t,a]of[[e.VERTEX_SHADER,Q],[e.FRAGMENT_SHADER,J]]){let n=e.createShader(t);if(e.shaderSource(n,a),e.compileShader(n),!e.getShaderParameter(n,e.COMPILE_STATUS))return console.warn("liquid-dock shader:",e.getShaderInfoLog(n)),null;e.attachShader(T,n)}if(e.linkProgram(T),!e.getProgramParameter(T,e.LINK_STATUS))return null;e.useProgram(T);let l=t=>e.getUniformLocation(T,t);r.classList.add("ld-shader");let x=r.querySelector(".ld-tabs");if(!x)return null;let H=()=>[...r.querySelectorAll(".ld-tabs > a")],X=window.matchMedia("(prefers-reduced-motion: reduce)").matches,Z=t=>{for(let a of H())a.style.fontWeight=a===t?"500":""},k=t=>{let a=r.getBoundingClientRect(),n=t.getBoundingClientRect();return{cx:n.left-a.left+n.width/2,cy:n.top-a.top+n.height/2,bx:n.width/2,by:n.height/2,left:n.left-a.left,right:n.right-a.left}},ee=()=>{let t=r.querySelector(".ld-tabs > a[aria-current='page']");return t?k(t):null},W=t=>{let a=H().map(p=>({t:p,r:k(p)}));if(!a.length)return null;let n=ve(t,a[0].r.left,a[a.length-1].r.right-.001);return a.find(({r:p})=>n>=p.left&&n<p.right)??a[a.length-1]},y=null,_=null,M=null,te=!1,U=!1,B=!1,ae=0,C=ee()??{cx:0,cy:28,bx:0,by:24},u={x:new A(C.cx,1,1),w:new A(C.bx,1,1),h:new A(C.by,1,1)},h={x:new A(C.cx,1,1),w:new A(C.bx,1,1),h:new A(C.by,1,1)},ie=()=>(r.getAttribute("variant")??"dew")==="swift",K=()=>{let t=ie()?xe:o.getTuning();u.x.k=u.w.k=u.h.k=t.headK,u.x.damp=u.w.damp=u.h.damp=t.headDamp,h.x.k=h.w.k=h.h.k=t.tailK,h.x.damp=h.w.damp=h.h.damp=t.tailDamp};K();let ne=ie(),f={src:"",tex:null,w:0,h:0,luma:null,lw:0,lh:0},ye=t=>{if(f.src=t,f.tex=null,f.luma=null,!t)return;let a=new Image;a.crossOrigin="anonymous",a.onload=()=>{if(f.src!==t)return;let n=e.createTexture();e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,n),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,a),e.generateMipmap(e.TEXTURE_2D),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR_MIPMAP_LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),f.tex=n,f.w=a.naturalWidth,f.h=a.naturalHeight,r.getAttribute("refract-fit")==="self"&&(r.style.setProperty("--ld-scene",`url("${t}")`),r.style.setProperty("--ld-scene-size",`${a.naturalWidth}px ${a.naturalHeight}px`));try{let g=Math.max(1,Math.round(96*a.naturalHeight/a.naturalWidth)),i=document.createElement("canvas");i.width=96,i.height=g;let s=i.getContext("2d",{willReadFrequently:!0});s.drawImage(a,0,0,96,g);let d=s.getImageData(0,0,96,g).data,m=new Float32Array(96*g);for(let b=0;b<m.length;b++)m[b]=(.299*d[b*4]+.587*d[b*4+1]+.114*d[b*4+2])/255;f.luma=m,f.lw=96,f.lh=g}catch{}},a.src=t},Se=(t,a,n,p,g)=>{let{luma:i,lw:s,lh:d}=f;if(!i)return null;let m=Math.max(0,Math.floor((t.left-a)/p*s)),b=Math.min(s,Math.ceil((t.right-a)/p*s)),v=Math.max(0,Math.floor((t.top-n)/g*d)),E=Math.min(d,Math.ceil((t.bottom-n)/g*d));if(b<=m||E<=v)return null;let w=0;for(let q=v;q<E;q++)for(let R=m;R<b;R++)w+=i[q*s+R];return w/((b-m)*(E-v))};e.uniform1i(l("uEnv"),0);let L=Math.min(devicePixelRatio,2),re=e.createTexture();e.activeTexture(e.TEXTURE1),e.bindTexture(e.TEXTURE_2D,re),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.uniform1i(l("uLabels"),1);let G=document.createElement("canvas"),S=G.getContext("2d"),le="",Re=()=>{let t=r.getBoundingClientRect(),a=Math.max(1,Math.round(t.width*L)),n=Math.max(1,Math.round(t.height*L)),p=H().map(i=>{let s=getComputedStyle(i),d=k(i),m=i.querySelector("img");return{label:i.dataset.label??i.textContent?.trim()??"",font:`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`,color:s.color,cx:d.cx,cy:d.cy,img:m,imgAlpha:m?getComputedStyle(m).opacity:"",imgRect:m?k(m):null}}),g=`${a}x${n}|`+p.map(i=>[i.label,i.font,i.color,i.cx.toFixed(1),i.cy.toFixed(1),i.imgAlpha].join(",")).join(";");if(g!==le){le=g,G.width=a,G.height=n,S.setTransform(L,0,0,L,0,0),S.clearRect(0,0,t.width,t.height),S.textAlign="center",S.textBaseline="middle";for(let i of p){if(i.img&&i.imgRect){i.img.complete&&i.img.naturalWidth&&(S.globalAlpha=Number(i.imgAlpha)||1,S.drawImage(i.img,i.imgRect.cx-i.imgRect.bx,i.imgRect.cy-i.imgRect.by,i.imgRect.bx*2,i.imgRect.by*2),S.globalAlpha=1);continue}S.font=i.font,S.fillStyle=i.color,S.fillText(i.label,i.cx,i.cy)}e.activeTexture(e.TEXTURE1),e.bindTexture(e.TEXTURE_2D,re),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,G)}},oe=-1,se=()=>{let t=r.getBoundingClientRect();c.width=Math.round(t.width*L),c.height=Math.round(t.height*L),e.viewport(0,0,c.width,c.height),e.uniform2f(l("uRes"),t.width,t.height),e.uniform1f(l("uDpr"),L)};se(),new ResizeObserver(se).observe(r);let ce=performance.now(),$=0,V=()=>r.getAttribute("variant")??"dew",j=V()==="dew"?1:0,D=V()==="swift"?1:0,Y=r.getAttribute("scheme")==="dark"?1:0,Ae=0,F=null,ue=t=>{let a=o.getTuning(),n=Math.min((t-ce)/1e3,1/30);ce=t;let p=B&&t-ae>be;$+=((p?1:0)-$)*Math.min(n*7,1);let g=V();g==="swift"!==ne&&(ne=g==="swift",K()),j+=((g==="dew"?1:0)-j)*Math.min(n*8,1),D+=((g==="swift"?1:0)-D)*Math.min(n*8,1);let i=null;if(y!==null){let s=W(y);if(s){let d=H(),m=k(d[0]),b=k(d[d.length-1]),v=(s.r.bx-a.inset)*a.press,E=(s.r.by-a.inset)*a.press,w=ve(y,m.left+u.w.x+a.inset,b.right-u.w.x-a.inset);i={cx:w,cy:s.r.cy,bx:v,by:E},u.x.snap(w),X?(u.w.snap(v),u.h.snap(E),h.x.snap(w),h.w.snap(v),h.h.snap(E)):(u.w.step(v,n),u.h.step(E,n),h.x.step(w,n*O),h.w.step(v,n*O),h.h.step(E,n*O))}}else{let s=ee(),d=B?a.press:1;i=s?{cx:s.cx,cy:s.cy,bx:(s.bx-a.inset)*d,by:(s.by-a.inset)*d}:null,i&&(X?(u.x.snap(i.cx),u.w.snap(i.bx),u.h.snap(i.by),h.x.snap(i.cx),h.w.snap(i.bx),h.h.snap(i.by)):(u.x.step(i.cx,n),u.w.step(i.bx,n),u.h.step(i.by,n),h.x.step(i.cx,n),h.w.step(i.bx,n),h.h.step(i.by,n)))}if(i){e.clearColor(0,0,0,0),e.clear(e.COLOR_BUFFER_BIT),e.uniform2f(l("uHeadC"),u.x.x,i.cy),e.uniform2f(l("uHeadB"),u.w.x,u.h.x),e.uniform2f(l("uTailC"),h.x.x,i.cy),e.uniform2f(l("uTailB"),Math.max(h.w.x*.9,12),h.h.x*.92),e.uniform1f(l("uTime"),t/1e3);let s=X?0:$,d=Math.abs(u.x.x-h.x.x);e.uniform1f(l("uGoo"),Math.max(ge*Math.min(d/24,1),.001)),e.uniform1f(l("uAmp"),s*a.liquid*(1-D)),e.uniform1f(l("uFill"),a.fill),e.uniform1f(l("uRim"),a.rim),e.uniform1f(l("uWater"),j),e.uniform1f(l("uSwift"),D),D>.001&&Re(),e.uniform1f(l("uLabelsOn"),D>.001?1:0);let m=Math.round((1-D)*100)/100;m!==oe&&(oe=m,r.style.setProperty("--ld-label",String(m)));let b=r.getAttribute("refract")??"";if(b!==f.src&&ye(b),f.tex){let w=r.getBoundingClientRect(),q=r.getAttribute("refract-fit")==="self",R=q?w:(r.parentElement??r).getBoundingClientRect(),de=q?1:Math.max(R.width/f.w,R.height/f.h),I=f.w*de,P=f.h*de,me=R.left+(R.width-I)/2,fe=R.top+(R.height-P)/2;e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,f.tex),e.uniform1f(l("uHasEnv"),1),e.uniform2f(l("uEnvO"),(w.left-me)/I,(w.top-fe)/P),e.uniform2f(l("uEnvS"),1/I,1/P),Ae++%6===0&&(F=Se(w,me,fe,I,P))}else e.uniform1f(l("uHasEnv"),0),F=null;let v=r.getAttribute("scheme")??"auto",E=v==="dark"?1:v==="light"?0:F!==null&&F<.45?1:0;Y+=(E-Y)*Math.min(n*6,1),e.uniform1f(l("uDark"),Y),e.uniform1f(l("uRefract"),a.refract),e.drawArrays(e.TRIANGLES,0,3)}requestAnimationFrame(ue)};requestAnimationFrame(ue),x.addEventListener("pointerdown",t=>{if(!(t.pointerType==="mouse"&&t.button!==0)){if(M!==null){if(!t.isTrusted||te)return;y!==null&&(y=t.clientX-r.getBoundingClientRect().left)}M=t.pointerId,te=t.isTrusted,_=t.clientX,B=!0,ae=performance.now()}}),x.addEventListener("pointermove",t=>{if(_===null||t.pointerId!==M)return;if(t.pointerType==="mouse"&&!(t.buttons&1)){_=null,M=null,B=!1;return}if(y===null){if(Math.abs(t.clientX-_)<=pe)return;r.classList.add("ld-dragging");try{x.setPointerCapture(t.pointerId)}catch{}}let a=t.clientX-r.getBoundingClientRect().left;y=a,Z(W(a)?.t)});let Le=t=>{if(B=!1,_===null)return;let a=y!==null,n=y;if(_=null,!a)return;U=!0,setTimeout(()=>{U=!1},0),y=null,r.classList.remove("ld-dragging");let p=n===null?null:W(n);!t&&p&&p.t.target!=="_blank"?o.commit(p.t):Z(r.querySelector(".ld-tabs > a[aria-current='page']"))},he=(t,a)=>{t.pointerId===M&&(M=null,Le(a))};return x.addEventListener("pointerup",t=>he(t,!1)),x.addEventListener("pointercancel",t=>he(t,!0)),x.addEventListener("dragstart",t=>t.preventDefault()),r.addEventListener("click",t=>{U&&(U=!1,t.preventDefault(),t.stopPropagation())},!0),{applySprings:K}}var Ee="liquid-dock-styles",De=`
liquid-dock {
  /* themable surface */
  --ld-ink: #131d2c;
  --ld-font: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --ld-font-size: 17px;
  --ld-line-height: 24px;
  --ld-radius: 38px;

  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  height: 56px;
  padding: 4px;
  width: fit-content;
  box-sizing: border-box;
}

liquid-dock .ld-glass {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: var(--ld-radius);
  box-shadow:
    4px 4px 12px rgba(0, 0, 0, 0.05),
    inset 0 0 0 1px rgba(255, 255, 255, 0.22);
  -webkit-backdrop-filter: blur(6px) saturate(1.8);
  backdrop-filter: blur(6px) saturate(1.8);
}

/* A dock carrying its own scene (refract-fit="self") has nothing behind it
   for the backdrop filter to work on, so the plate paints the photo itself
   and blurs that; the base keeps refracting the same texture sharply, so
   it reads as a lens sitting in the glass. clip-path rather than overflow:
   WebKit clips composited children to the plain border box. */
liquid-dock[refract-fit='self'] .ld-glass {
  overflow: hidden;
  clip-path: inset(0 round var(--ld-radius));
}

liquid-dock[refract-fit='self'] .ld-glass::before {
  content: '';
  position: absolute;
  inset: -20px; /* overspill, then clip: a blur pulls in transparent edges */
  background-image: var(--ld-scene);
  background-size: var(--ld-scene-size);
  background-position: center;
  filter: blur(7px) saturate(1.5);
  opacity: 0.55;
}

liquid-dock .ld-base {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  border-radius: var(--ld-radius);
  pointer-events: none;
  display: none;
}

liquid-dock.ld-shader .ld-base {
  display: block;
}

liquid-dock .ld-tabs {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  /* The strip owns its touches, like a native tab bar. pan-y let the
     browser claim any touch whose first movement drifted vertically, fire
     pointercancel mid-hold, and snap the base to a tab under a finger that
     was still down. */
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}

liquid-dock a {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 4px 16px;
  border-radius: 999px;
  font-family: var(--ld-font);
  font-size: var(--ld-font-size);
  line-height: var(--ld-line-height);
  font-weight: 400;
  color: var(--ld-ink);
  /* Swift paints the labels itself; the anchors fade under it. */
  opacity: var(--ld-label, 1);
  text-decoration: none;
  white-space: nowrap;
  box-sizing: border-box;
}

/* Invisible heavier copy of the label reserves the tab's width at the
   active metrics, so weight changes can't nudge the neighbours. */
liquid-dock a::after {
  content: attr(data-label);
  font-weight: 500;
  height: 0;
  overflow: hidden;
  visibility: hidden;
}

liquid-dock a[aria-current='page'] {
  font-weight: 500;
  /* Static no-WebGL fallback, matching the shader's fill: #E0E0E3 at 0.2. */
  background: rgba(224, 224, 227, 0.2);
}

liquid-dock.ld-shader a[aria-current='page'] {
  background: transparent; /* the shader draws the base instead */
}

@media (hover: hover) {
  liquid-dock a:hover {
    font-weight: 500;
  }
}

liquid-dock.ld-dragging a {
  cursor: grabbing;
}
`;function Te(r){if(r.getElementById(Ee))return;let o=r.createElement("style");o.id=Ee,o.textContent=De,r.head.appendChild(o)}var z=class extends HTMLElement{static observedAttributes=["current","variant","tuning"];#e={...N};#t=!1;#a=null;connectedCallback(){if(this.#t)return;this.#t=!0,Te(this.ownerDocument);let o=[...this.querySelectorAll(":scope > a")],c=this.ownerDocument.createElement("div");c.className="ld-glass",c.setAttribute("aria-hidden","true");let e=this.ownerDocument.createElement("canvas");e.className="ld-base",e.setAttribute("aria-hidden","true");let T=this.ownerDocument.createElement("div");T.className="ld-tabs";for(let l of o)l.dataset.label=l.textContent?.trim()??"",T.appendChild(l);this.append(c,e,T),this.hasAttribute("role")||this.setAttribute("role","navigation"),this.#n(),this.#i(),this.addEventListener("dock:tune",l=>{!(l instanceof CustomEvent)||typeof l.detail!="object"||(this.#e={...this.#e,...l.detail},this.#a?.applySprings())}),this.addEventListener("click",l=>{let x=l.target.closest("a");if(!(x instanceof HTMLAnchorElement)||x.target==="_blank")return;this.setAttribute("current",x.getAttribute("href")??""),this.dispatchEvent(new CustomEvent("dockchange",{detail:{href:x.getAttribute("href"),tab:x},cancelable:!0,bubbles:!0}))||l.preventDefault()}),this.#a=we(this,{getTuning:()=>this.#e,commit:l=>this.#r(l)})}#r(o){let c=this.querySelector(":scope .ld-tabs > a[aria-current='page']"),e=o.getAttribute("href")??"";this.setAttribute("current",e),!(o===c||!this.dispatchEvent(new CustomEvent("dockchange",{detail:{href:e,tab:o},cancelable:!0,bubbles:!0})))&&(e.startsWith("#")?location.hash=e:e&&location.assign(e))}attributeChangedCallback(o){this.#t&&(o==="current"&&this.#i(),o==="tuning"&&this.#n())}#i(){let o=this.getAttribute("current");for(let c of this.querySelectorAll(":scope .ld-tabs > a")){let e=c.getAttribute("href")===o;e?c.setAttribute("aria-current","page"):c.removeAttribute("aria-current"),c.style.fontWeight=e?"500":""}}#n(){let o=this.getAttribute("tuning");if(this.#e={...N},!!o){try{this.#e={...this.#e,...JSON.parse(o)}}catch{console.warn("liquid-dock: invalid tuning JSON, using defaults")}this.#a?.applySprings()}}};typeof customElements<"u"&&!customElements.get("liquid-dock")&&customElements.define("liquid-dock",z);export{J as FRAG,z as LiquidDockElement,A as Spring,N as TUNING_DEFAULTS,Q as VERT};
