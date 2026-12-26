// node tools/render.cjs [light|dark|both] [width] [spp] [outdir]   Path traced still life for direction A (WebGL2, no network).
// The plane is lit only by infinite lights, so its bare colour is constant and equals the page ground: the picture has no visible edge.
const path = require('node:path'), fs = require('node:fs'), { chromium } = require('playwright'), sharp = require('sharp')
const which = process.argv[2] || 'both', W = +(process.argv[3] || 1200), SPP = +(process.argv[4] || 64), out = process.argv[5] || path.resolve(__dirname, '../assets'), H = Math.round(W * 9 / 16)
const hex = h => [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 })
const MODES = { light: { ground: hex('#f0eee9'), line: hex('#a9a79f'), jade: hex('#1b5a52'), amb: .42, key: 1, gain: 1 }, dark: { ground: hex('#101b19'), line: hex('#3a4c47'), jade: hex('#2f8f80'), amb: .16, key: 1, gain: .62 } }
// col, row, kind: 0 black, 1 ivory, 2 jade. Four black and one jade in a row on the diagonal, four ivory answers.
const STONES = [[0, 0, 0], [1, 1, 0], [2, 2, 0], [3, 3, 0], [4, 4, 2], [2, 1, 1], [1, 3, 1], [3, 1, 1], [2, 4, 1]]
const FS = `#version 300 es
precision highp float; uniform vec2 R; uniform uint F; uniform vec3 ground,line,jade; uniform float amb,key,gain; uniform vec3 S[9]; uniform sampler2D P; out vec4 O;
uint s; uint pcg(uint v){ uint x=v*747796405u+2891336453u; uint w=((x>>((x>>28u)+4u))^x)*277803737u; return (w>>22u)^w; } float r(){ s=pcg(s); return float(s>>8)/16777216.; }
const float A=.455,B=.165,PI=3.14159265;
const vec3 L=normalize(vec3(-.62,.42,.72));
mat3 basis(vec3 n){ vec3 t=normalize(abs(n.z)<.9?cross(n,vec3(0,0,1)):cross(n,vec3(1,0,0))); return mat3(t,cross(n,t),n); }
vec3 cosd(vec3 n){ float a=6.2831853*r(),u=r(); return basis(n)*vec3(sqrt(u)*cos(a),sqrt(u)*sin(a),sqrt(1.-u)); }
vec3 lightd(){ float a=6.2831853*r(),c=mix(.955,1.,r()),q=sqrt(1.-c*c); return basis(L)*vec3(q*cos(a),q*sin(a),c); }
float hit(vec3 o,vec3 d,out int id){ float t=1e9; id=-1; if(d.z<0.){ t=-o.z/d.z; id=9; }
 for(int i=0;i<9;i++){ vec3 k=vec3(1./A,1./A,1./B),p=(o-vec3(S[i].xy,B))*k,q=d*k; float a=dot(q,q),b=dot(p,q),c=dot(p,p)-1.,h=b*b-a*c; if(h>0.){ float x=(-b-sqrt(h))/a; if(x>1e-3&&x<t){ t=x; id=i; } } } return t; }
// what a mirror sees: a softbox with soft edges high on the left, a thin strip on the right, a dim room
vec3 room(vec3 d){ float k=smoothstep(.87,.955,dot(d,L)); float e=smoothstep(.10,.0,abs(d.z-.34))*smoothstep(.35,.8,dot(normalize(d.xy),normalize(vec2(.8,.6)))); return vec3(amb*(.55+.6*max(d.z,0.)))+k*3.4*key+e*.9*key; }
void main(){ s=pcg(uint(gl_FragCoord.x)+pcg(uint(gl_FragCoord.y)+pcg(F)));
 vec2 uv=((gl_FragCoord.xy+vec2(r(),r())-.5)-.5*R)/R.y;
 vec3 T=vec3(CTX,CTY,0.),C=T+vec3(CDX,CDY,CDZ),w=normalize(T-C),u=normalize(cross(w,vec3(0,0,1))),v=cross(u,w);
 vec3 d=normalize(w*FOC+u*uv.x+v*uv.y); float fd=distance(C,vec3(3.,3.,.2)); vec3 fp=C+d*fd/dot(d,w); float a=6.2831853*r(),q=sqrt(r())*APER; vec3 o=C+(u*cos(a)+v*sin(a))*q; d=normalize(fp-o);
 float unl=amb+key*1.35*L.z*.9775; /* .9775 = mean cosine inside the light's cone */ vec3 tp=vec3(1),col=vec3(0); bool diff=false; 
 for(int b=0;b<5;b++){ int id; float t=hit(o,d,id); if(id<0){ if(!diff) col+=tp*(room(d)); else col+=tp*amb; break; }
  vec3 p=o+d*t,n; vec3 al; float gloss=0.; 
  if(id==9){ n=vec3(0,0,1); vec2 g=abs(fract(p.xy+.5)-.5); float ln=1.-smoothstep(.0085,.0125,min(g.x,g.y)); float far=length((p.xy-vec2(2.7,2.4))*vec2(1.,1.)); ln*=1.-smoothstep(2.2,6.1,far); al=mix(ground,line,ln); }
  else { n=normalize((p-vec3(S[id].xy,B))/vec3(A*A,A*A,B*B)); int k=int(S[id].z); al=k==0?vec3(.016,.017,.018):k==1?vec3(.80,.775,.72)*mix(1.,gain,.55):jade; gloss=1.; }
  if(gloss>0.){ float f=.045+.955*pow(1.-max(dot(-d,n),0.),5.); if(r()<f){ vec3 m=normalize(n+(int(S[id].z)==0?.055:.035)*(cosd(n)-n)); d=reflect(d,m); if(dot(d,n)<=0.) d=reflect(d,n); o=p+n*2e-3; continue; } }
  tp*=al; o=p+n*2e-3; vec3 l=lightd(); float c=dot(l,n); int j; if(c>0.&&hit(o,l,j)>1e8) col+=tp*key*1.35*c; 
  d=cosd(n); diff=true; }
 col/=unl; if(any(isnan(col))) col=vec3(0); col=min(col,vec3(6.)); O=vec4(col,1)+(F>0u?texelFetch(P,ivec2(gl_FragCoord.xy),0):vec4(0)); }`
const CAM = { CTX: process.env.TX || -0.7, CTY: process.env.TY || 2.35, CDX: process.env.DX || -1.5, CDY: process.env.DY || -8, CDZ: process.env.DZ || 5.6, FOC: process.env.FOC || 1.75, APER: process.env.APER || .05 }
;(async () => { const b = await chromium.launch({ args: ['--use-angle=gl', '--ignore-gpu-blocklist'] }), p = await b.newPage(); fs.mkdirSync(out, { recursive: true })
  for (const m of which === 'both' ? ['light', 'dark'] : [which]) { const t0 = Date.now(); let fs1 = FS; for (const [k, v] of Object.entries(CAM)) fs1 = fs1.replaceAll(k, (+v).toFixed(4))
    const raw = await p.evaluate(async ({ FS, M, W, H, SPP, STONES }) => { const c = new OffscreenCanvas(W, H), g = c.getContext('webgl2'); if (!g.getExtension('EXT_color_buffer_float')) throw Error('no float target')
      const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(x)); return x }, pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1); }')); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(pr); g.useProgram(pr); const u = n => g.getUniformLocation(pr, n)
      const tx = [0, 1].map(() => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA32F, W, H); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST); const f = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f } })
      g.viewport(0, 0, W, H); g.uniform2f(u('R'), W, H); for (const k of ['ground', 'line', 'jade']) g.uniform3fv(u(k), M[k]); for (const k of ['amb', 'key', 'gain']) g.uniform1f(u(k), M[k]); g.uniform3fv(u('S'), STONES.flat())
      const one = new Float32Array(4); for (let i = 0; i < SPP; i++) { g.uniform1ui(u('F'), i); g.bindFramebuffer(g.FRAMEBUFFER, tx[i % 2].f); g.bindTexture(g.TEXTURE_2D, tx[1 - i % 2].t); g.drawArrays(g.TRIANGLES, 0, 3); if (i % 8 === 7) { g.readPixels(0, 0, 1, 1, g.RGBA, g.FLOAT, one); await new Promise(r => setTimeout(r)) } }
      const px = new Float32Array(W * H * 4); g.bindFramebuffer(g.FRAMEBUFFER, tx[(SPP - 1) % 2].f); g.readPixels(0, 0, W, H, g.RGBA, g.FLOAT, px); const o = new Uint8Array(W * H * 3)
      // straight sRGB, only the highlights above .8 roll off, so the ground colour is exact
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) { let v = px[((H - 1 - y) * W + x) * 4 + k] / SPP; if (v > .9) v = .9 + .1 * (1 - Math.exp(-(v - .9) / .1)); v = v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055; o[(y * W + x) * 3 + k] = Math.max(0, Math.min(255, v * 255 + Math.random() - .5 + .5 | 0)) }
      let s = ''; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768)); return btoa(s) }, { FS: fs1, M: MODES[m], W, H, SPP, STONES })
    const img = sharp(Buffer.from(raw, 'base64'), { raw: { width: W, height: H, channels: 3 } }); await img.clone().png().toFile(`${out}/still-${m}.png`)
    const c = await img.clone().extract({ left: 4, top: 4, width: 16, height: 16 }).stats(); console.log(m, `${W}x${H}`, SPP + 'spp', ((Date.now() - t0) / 1000).toFixed(1) + 's', 'corner', c.channels.map(x => x.mean.toFixed(1)).join(',')) }
  await b.close() })()
// then: node tools/pack.cjs <outdir>  writes the WebP files the page loads
