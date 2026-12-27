// The Fading Gallery: rendering, movement, dog, sound and interface plumbing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { THREE };
export const V3 = THREE.Vector3;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const $ = s => document.querySelector(s);
const angD = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

// ---------------------------------------------------------------- shared shader pieces
export const U = {
  uTime: { value: 0 }, uLife: { value: 1 }, uWaves: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, -1, 0)) },
  uLamps: { value: Array.from({ length: 13 }, () => new THREE.Vector4(0, -99, 0, 0)) }, uLampC: { value: Array.from({ length: 13 }, () => new THREE.Color(0, 0, 0)) }, uBrush: { value: 1 }, uCut: { value: new THREE.Vector4(0, 0, 0, 0) }, uHall: { value: 0 }, uCave: { value: 99 }, uInk: { value: 0 }, uKey: { value: 2.6 }
};
const NOISE = `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
// Every painted surface: brush texture, faded underpainting until its story is told, plus pools of lamp light.
// cutaway: anything between the high camera and the doctor opens up, like a doll's house
const CUT = `float inkA=1.;{
  if(uHall>.5&&((cameraPosition.x>6.6&&vWP.x>5.9)||(cameraPosition.x<-6.6&&vWP.x<-5.9)||(cameraPosition.z>3.5&&vWP.z>2.6)||(cameraPosition.y>6.4&&vWP.y>6.3)))discard;
  if(uCut.w>.5){vec3 d=uCut.xyz-cameraPosition;float L=length(d);d/=L;vec3 e=vWP-cameraPosition;float a=dot(e,d),t=a/L,q=length(e-d*a)-(.85+(1.-t)*1.5+smoothstep(1.6,3.2,vWP.y-uCut.y+1.05)*smoothstep(.80,.62,t)*7.);if(t<.88){if(q<0.)discard;inkA=smoothstep(.15,.5,q);}}
}`;
function patch(m, { hero = false, wind = 0, kind = '' } = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;varying float vFc;uniform float uTime;`)
      .replace('#include <color_vertex>', `#include <color_vertex>\n vColor.rgb*=vColor.rgb;vFc=max(step(1.42,position.y)*smoothstep(.02,.06,position.z),step(.58,position.y)*step(.38,position.z));`)
      .replace('#include <project_vertex>', `${wind ? `{vec4 q=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          q=instanceMatrix*q;
        #endif
        q=modelMatrix*q;float a=clamp(transformed.y*.12,0.,.3)*${wind.toFixed(2)};transformed.x+=sin(uTime*1.7+q.x*.6+q.z*.4)*a*.35;transformed.z+=cos(uTime*1.3+q.x*.5)*a*.25;}` : ''}
        vec4 wp_=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wp_=instanceMatrix*wp_;
        #endif
        vWP=(modelMatrix*wp_).xyz;
        #include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;varying float vFc;uniform float uTime,uLife,uBrush,uHall,uCave,uInk,uKey;uniform vec4 uCut;uniform vec4 uWaves[10],uLamps[13];uniform vec3 uLampC[13];${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      ${hero ? '' : CUT + (kind === 'cave' ? 'if(vWP.y>uCave)discard;{float q=length(vWP.xz);diffuseColor.rgb*=1.-.9*smoothstep(14.5,18.,q)*(1.-step(abs(vWP.x),5.)*step(0.,vWP.z));}' : '') + `{
        float n=vn(vWP*vec3(3.,9.,3.))*.6+vn(vWP*vec3(11.,3.,11.)+7.)*.4;
        float n2=vn(vWP*vec3(1.1,1.4,1.1)+3.);
        float bk=uBrush*(1.-uInk*.82);diffuseColor.rgb*=1.+bk*((n-.5)*.34+(n2-.5)*.22);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,.98,.88),n2*bk*.5);
        float life=uLife,rim=0.;
        for(int i=0;i<10;i++){vec4 w=uWaves[i];if(w.z>0.){float d=distance(vWP.xz,w.xy)+(vn(vWP*.9)-.5)*3.5+vWP.y*.35;life=max(life,smoothstep(0.,1.6,w.z-d));rim+=smoothstep(1.6,0.,abs(w.z-d))*w.w;}}
        float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));vec3 under=mix(vec3(l),vec3(.40,.35,.28),.42)*vec3(1.04,1.,.92);
        diffuseColor.rgb=mix(mix(under,diffuseColor.rgb,.16),diffuseColor.rgb,life);diffuseColor.rgb+=vec3(1.,.72,.3)*rim*.55;
      }`}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n gl_FragColor.a*=${kind === 'thin' ? '.10' : hero ? '1.-.5*vFc' : kind === 'face' ? '.5*inkA' : 'inkA'};`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if(uInk>.5){vec3 al=max(diffuseColor.rgb,vec3(.004));vec3 E=reflectedLight.directDiffuse*3.14159/al;float L=max(max(E.r,E.g),E.b)/uKey,f=max(fwidth(L)*.7,.006);  // cel bands
        float b=.27+.33*smoothstep(.20-f,.20+f,L)+.40*smoothstep(.62-f,.62+f,L);reflectedLight.directDiffuse=al/3.14159*uKey*b*mix(vec3(1.),E/max(max(E.r,E.g),max(E.b,.001)),.8);
        float sp=dot(reflectedLight.directSpecular,vec3(.33));reflectedLight.directSpecular=vec3(smoothstep(.34,.38,sp)*.28*step(.95,diffuseColor.a));reflectedLight.indirectSpecular*=.35;}
      {vec3 wn=inverseTransformDirection(normal,viewMatrix);
      for(int i=0;i<13;i++){vec4 L=uLamps[i];if(L.w>0.){vec3 d=L.xyz-vWP;float r=length(d);float a=L.w/(1.+r*r*.55);a*=smoothstep(11.,5.,r);reflectedLight.directDiffuse+=diffuseColor.rgb*uLampC[i]*a*(max(dot(wn,d/r),0.)*.8+.2)*.32;}}}`);
  };
  m.customProgramCacheKey = () => 'fg' + hero + wind + kind; return m;
}
const matCache = {};
export function mat(name, hero = false, kind = '') {
  const k = name + hero + kind; if (matCache[k]) return matCache[k];
  const S = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o }), n = name.replace(/\W?\d+$/, '');
  const m = { metal: () => S({ roughness: .38, metalness: .7 }), gold: () => S({ roughness: .33, metalness: .75 }), gloss: () => S({ roughness: .3, metalness: 0 }), water: () => S({ roughness: .12, metalness: .1, transparent: true, opacity: .88 }), glass: () => S({ roughness: .1, transparent: true, opacity: .32, depthWrite: false }), leaf: () => S({ roughness: .85 }) }[n];
  let r;
  if (n === 'glow') { r = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); r.color.setScalar(2.1); r.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb*=vColor.rgb;').replace('#include <project_vertex>', `vec4 wp_=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wp_=instanceMatrix*wp_;
#endif
 vWP=(modelMatrix*wp_).xyz;
#include <project_vertex>`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;uniform float uHall;uniform vec4 uCut;').replace('#include <color_fragment>', '#include <color_fragment>\n' + (hero ? '' : CUT)); }; r.customProgramCacheKey = () => 'glow' + hero; }
  else r = patch(m ? m() : S({ roughness: .88, metalness: 0 }), { hero, wind: n === 'leaf' ? 1 : 0, kind });
  r.userData.n = name; return matCache[k] = r;
}

// ---------------------------------------------------------------- renderer + painterly post
export const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const camera = new THREE.PerspectiveCamera(30, 1, .5, 220);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); qs.add(quad); quad.frustumCulled = false;
const vsQ = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const FM = (f, u) => new THREE.ShaderMaterial({ vertexShader: vsQ, fragmentShader: 'varying vec2 v;\n' + f, uniforms: u, depthTest: false, depthWrite: false });
const RT = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, ...o });
const rtS = RT({ samples: matchMedia('(pointer:coarse)').matches ? 0 : 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }), rtG = RT({ type: THREE.UnsignedByteType, depthBuffer: false }), rtA = RT({ depthBuffer: false }), rtB = RT({ depthBuffer: false });
const pBright = FM('uniform sampler2D t;void main(){vec3 c=min(texture2D(t,v).rgb,vec3(6.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.85,1.7,l),1.);}', { t: { value: null } });
const pBlur = FM('uniform sampler2D t;uniform vec2 d;void main(){vec3 s=texture2D(t,v).rgb*.227;s+=(texture2D(t,v+d*1.38).rgb+texture2D(t,v-d*1.38).rgb)*.316;s+=(texture2D(t,v+d*3.23).rgb+texture2D(t,v-d*3.23).rgb)*.0703;gl_FragColor=vec4(s,1.);}', { t: { value: null }, d: { value: new THREE.Vector2() } });
const pGrade = FM(`uniform sampler2D t,b;uniform float exp_,sat,bloom;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec4 c0=texture2D(t,v);vec3 c=c0.rgb+texture2D(b,v).rgb*bloom;c=aces(c*exp_);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,sat);c=pow(max(c,0.),vec3(1./2.2));gl_FragColor=vec4(c,c0.a);}`, { t: { value: null }, b: { value: null }, exp_: { value: 1 }, sat: { value: 1.12 }, bloom: { value: .5 } });
// art pass: either painterly strokes or black ink lines, and it stores how out of focus each pixel is
const NF = 'const float N_=.5,F_=220.;float lz(float z){return N_*F_/(F_-z*(F_-N_));}';
const pArt = FM(`uniform sampler2D t,dp;uniform vec2 px;uniform float paint,ink,asp,focus,dof,inkW;${NOISE}${NF}
vec3 kuw(vec2 uv,float s){vec3 m0=vec3(0.),m1=m0,m2=m0,m3=m0,s0=m0,s1=m0,s2=m0,s3=m0;
 for(int j=0;j<=3;j++)for(int i=0;i<=3;i++){vec2 o=vec2(float(i),float(j))*px*s;vec3 c;
 c=texture2D(t,uv+vec2(-o.x,-o.y)).rgb;m0+=c;s0+=c*c;c=texture2D(t,uv+vec2(o.x,-o.y)).rgb;m1+=c;s1+=c*c;
 c=texture2D(t,uv+vec2(o.x,o.y)).rgb;m2+=c;s2+=c*c;c=texture2D(t,uv+vec2(-o.x,o.y)).rgb;m3+=c;s3+=c*c;}
 vec4 w;vec3 q;m0/=16.;m1/=16.;m2/=16.;m3/=16.;q=abs(s0/16.-m0*m0);w.x=q.r+q.g+q.b;q=abs(s1/16.-m1*m1);w.y=q.r+q.g+q.b;q=abs(s2/16.-m2*m2);w.z=q.r+q.g+q.b;q=abs(s3/16.-m3*m3);w.w=q.r+q.g+q.b;
 w=1./(1.+pow(w*900.,vec4(3.)));return(m0*w.x+m1*w.y+m2*w.z+m3*w.w)/(w.x+w.y+w.z+w.w);}
float iz(vec2 o){return 1./lz(texture2D(dp,v+o).r);}
void main(){vec4 c4=texture2D(t,v);vec3 c=c4.rgb;float vz=lz(texture2D(dp,v).r);
 if(paint>.01){vec2 uv=v,j=vec2(vn(vec3(uv*vec2(asp,1.)*60.,1.)),vn(vec3(uv*vec2(asp,1.)*60.,9.)))-.5;uv+=j*px*1.2*smoothstep(focus+1.,focus+9.,vz);c=kuw(uv,mix(.62,1.15,smoothstep(focus,focus+12.,vz))*paint);
  vec2 g=v/px;float weave=sin(g.x*1.57)*sin(g.y*1.57);float st=vn(vec3(g*vec2(.05,.35),2.))-.5;c*=1.+paint*(weave*.010+st*.022);}
 if(ink>.01){vec2 o=px*inkW;float k=1./vz;                                   // 1/z is straight on flat faces, so its bend marks edges and creases
  float e=abs(iz(vec2(o.x,0.))+iz(vec2(-o.x,0.))-2.*k)+abs(iz(vec2(0.,o.y))+iz(vec2(0.,-o.y))-2.*k)+.7*abs(iz(o)+iz(-o)-2.*k)+.7*abs(iz(vec2(o.x,-o.y))+iz(vec2(-o.x,o.y))-2.*k);
  e/=k;float w=min(c4.a,min(texture2D(t,v+vec2(o.x,0.)).a,min(texture2D(t,v-vec2(o.x,0.)).a,texture2D(t,v+vec2(0.,o.y)).a)));
  float a=max(smoothstep(.0045,.011,e)*.62*smoothstep(.55,.95,w),smoothstep(.02,.05,e)*smoothstep(.05,.45,w))*ink*(1.-smoothstep(45.,80.,vz));c=mix(c,vec3(.015,.014,.02),a);}
 float coc=clamp((abs(vz-focus)-focus*.085)/(focus*.62),0.,1.);gl_FragColor=vec4(c,coc*dof);}`, { t: { value: null }, dp: { value: null }, px: { value: new THREE.Vector2() }, paint: { value: 1 }, ink: { value: 0 }, inkW: { value: 1.2 }, asp: { value: 1 }, focus: { value: 10 }, dof: { value: 1 } });
// lens pass: a very wide aperture, gathered at half size
const pDof = FM(`uniform sampler2D t,dp;uniform vec2 px;uniform float R;${NF}
void main(){vec4 c=texture2D(t,v);float zc=lz(texture2D(dp,v).r);vec3 s=c.rgb;float w=1.,m=c.a;
 for(int i=1;i<44;i++){float f=float(i),r=sqrt(f/44.)*R,a=f*2.39996;vec2 q=v+vec2(cos(a),sin(a))*r*px;vec4 k=texture2D(t,q);float z=lz(texture2D(dp,q).r),b=k.a;if(z>zc+.4)b=min(b,c.a*1.4);
  float u=smoothstep(r-1.5,r+1.5,b*R)*(1.+3.*pow(dot(k.rgb,vec3(.33)),5.));s+=k.rgb*u;w+=u;m=max(m,b*step(z,zc)*smoothstep(0.,1.,u));}
 gl_FragColor=vec4(s/w,m);}`, { t: { value: null }, dp: { value: null }, px: { value: new THREE.Vector2() }, R: { value: 16 } });
const pOut = FM(`uniform sampler2D t,b;uniform float wipe,asp,vig;uniform vec3 wipeC;${NOISE}
void main(){vec4 s=texture2D(t,v),d=texture2D(b,v);vec3 c=mix(s.rgb,d.rgb,smoothstep(.03,.16,max(s.a,d.a*.9)));
 vec2 q=(v-.5)*vec2(1.05,1.15);c*=1.-vig*smoothstep(.25,.95,length(q));
 if(wipe>0.){vec2 p=v*vec2(asp,1.);float n=vn(vec3(p.x*2.2+p.y*.6,p.y*16.,3.))*.5+vn(vec3(p.x*7.,p.y*46.,5.))*.2+v.x*.35+.02*sin(v.y*30.);float e=wipe*1.35-.12;float k=smoothstep(e+.02,e-.05,n);
  float r=vn(vec3(p*vec2(9.,120.),1.));vec3 w=wipeC*(.88+.24*r);c=mix(c,w,k);c+=smoothstep(.05,0.,abs(n-e))*.08*(1.-step(1.,wipe));}
 gl_FragColor=vec4(c,1.);}`, { t: { value: null }, b: { value: null }, wipe: { value: 0 }, asp: { value: 1 }, vig: { value: .5 }, wipeC: { value: new THREE.Color('#d9c7a2') } });
const rtC = RT({ type: THREE.UnsignedByteType, depthBuffer: false }), rtD = RT({ type: THREE.UnsignedByteType, depthBuffer: false });
export const post = { grade: pGrade.uniforms, out: pOut.uniforms, art: pArt.uniforms, bloomK: 1 };
let dpr = Math.min(devicePixelRatio || 1, 1.5), W = 0, H = 0;
export const quality = { level: 2, auto: true, set(d) { dpr = d; W = 0; resize(); } };
export function resize() {
  const w = innerWidth, h = innerHeight; if (w === W && h === H) return; W = w; H = h;
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 42 : 30; camera.updateProjectionMatrix();
  const x = Math.max(2, Math.round(w * dpr)), y = Math.max(2, Math.round(h * dpr)); rtS.setSize(x, y); rtG.setSize(x, y); rtA.setSize(x >> 2, y >> 2); rtB.setSize(x >> 2, y >> 2); rtC.setSize(x, y); rtD.setSize(x >> 1, y >> 1); pArt.uniforms.px.value.set(1 / x, 1 / y); pArt.uniforms.inkW.value = Math.max(.9, y / 780); pDof.uniforms.px.value.set(1 / x, 1 / y); pDof.uniforms.R.value = y * .0165; pOut.uniforms.asp.value = pArt.uniforms.asp.value = w / h;
}
const pass = (m, rt) => { quad.material = m; renderer.setRenderTarget(rt); renderer.render(qs, qc); };
export function draw(scene) {
  resize(); renderer.setRenderTarget(rtS); renderer.render(scene, camera);
  pBright.uniforms.t.value = rtS.texture; pass(pBright, rtA);
  for (let i = 0; i < 2; i++) { pBlur.uniforms.t.value = rtA.texture; pBlur.uniforms.d.value.set((1 + i * 1.6) * 4 / rtS.width, 0); pass(pBlur, rtB); pBlur.uniforms.t.value = rtB.texture; pBlur.uniforms.d.value.set(0, (1 + i * 1.6) * 4 / rtS.height); pass(pBlur, rtA); }
  pGrade.uniforms.t.value = rtS.texture; pGrade.uniforms.b.value = rtA.texture; pass(pGrade, rtG); const A = pArt.uniforms, D = pDof.uniforms, Z = rtS.depthTexture; A.t.value = rtG.texture; A.dp.value = Z; pass(pArt, rtC); D.t.value = rtC.texture; D.dp.value = Z; if (A.dof.value > 0) pass(pDof, rtD); pOut.uniforms.t.value = rtC.texture; pOut.uniforms.b.value = A.dof.value > 0 ? rtD.texture : rtC.texture; pass(pOut, null);
}

// ---------------------------------------------------------------- sky
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { ...U, a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, sun: { value: new V3() }, sc: { value: new THREE.Color() }, star: { value: 0 }, life: { value: 1 } },
  vertexShader: 'varying vec3 p;void main(){p=normalize(position);vec4 q=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=q.xyww;}',
  fragmentShader: `varying vec3 p;uniform vec3 a,b,c,sun,sc;uniform float uTime,star,life;${NOISE}
  void main(){vec3 d=normalize(p);float t=uTime*.012;vec3 q=d*vec3(2.2,5.,2.2);vec3 w=vec3(vn(q+t),vn(q+5.+t),vn(q+9.));vec3 s=q+w*2.4;float st=vn(s*vec3(2.,7.,2.))*.6+vn(s*vec3(5.,18.,5.))*.4;float big=vn(s*.9+t*2.);
  float y=d.y+(st-.5)*.10+(big-.5)*.18;vec3 k=mix(c,b,smoothstep(.0,.28,y));k=mix(k,a,smoothstep(.25,.8,y));k*=.93+.16*st;
  k=mix(k,c*1.08+.03,smoothstep(.52,.78,big)*smoothstep(.02,.2,d.y)*.55*(1.-star*.75));
  float g=max(dot(d,sun),0.);float gw=g+(st-.5)*.015;k+=sc*(pow(g,60.)*.35+smoothstep(.9968,.9982,gw)*1.4*(1.-star*.3));k+=sc*pow(g,6.)*.10;
  if(star>.1){vec3 z=floor(d*90.);float r=h31(z);vec3 f=fract(d*90.)-.5;k+=vec3(1.,.95,.8)*smoothstep(.36,.0,length(f))*step(.988,r)*star*(.6+.6*sin(uTime*2.+r*90.))*step(.05,d.y);}
  float l=dot(k,vec3(.3,.59,.11));k=mix(mix(vec3(l),vec3(.62,.56,.46),.35),k,life);gl_FragColor=vec4(k,1.);}`
});
export const skyU = skyMat.uniforms;

// ---------------------------------------------------------------- loading
const loader = new GLTFLoader(), files = {};
export let META = null; export async function loadMeta() { META = await (await fetch('a/meta.json')).json(); }
// models ship as gzipped, base64 text so that every visitor can load them
async function unpack(n) {
  const r = await fetch(`a/${n}.json`); if (!r.ok) throw Error(n + ' ' + r.status); const parts = await r.json();
  const bin = parts.map(p => atob(p)), len = bin.reduce((a, b) => a + b.length, 0), u = new Uint8Array(len); let o = 0; for (const b of bin) for (let i = 0; i < b.length; i++) u[o++] = b.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export function fetchBuf(n) { return files[n] ||= unpack(n).catch(e => { delete files[n]; throw e; }); }
export async function loadGLB(n, hero) {
  const g = await loader.parseAsync((await fetchBuf(n)).slice(0), ''), done = new Set();
  g.scene.traverse(o => {
    if (!o.isMesh) return; const ge = o.geometry, a = ge.attributes.position;
    if (!done.has(ge) && a.array instanceof Int16Array) { const u = o.userData.u ?? o.parent.userData.u, src = a.isInterleavedBufferAttribute ? null : a.array, f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = (src ? src[i * a.itemSize] : a.getX(i)) * u; f[i * 3 + 1] = (src ? src[i * a.itemSize + 1] : a.getY(i)) * u; f[i * 3 + 2] = (src ? src[i * a.itemSize + 2] : a.getZ(i)) * u; } ge.setAttribute('position', new THREE.BufferAttribute(f, 3)); ge.computeBoundingSphere(); ge.computeBoundingBox(); }
    done.add(ge); const mn = o.material.name || 'matte'; const nm = o.name + (o.parent?.name || ''), kd = /i_(grass|wheat|reed|fl)\d/.test(nm) ? 'thin' : n === 'w3' && /^ground/.test(nm) ? 'cave' : /__head/.test(nm) ? 'face' : ''; o.material = mat(mn, hero, kd); o.castShadow = !/glow|glass|water/.test(mn) && kd !== 'cave'; o.receiveShadow = !/glow/.test(mn); if (o.isSkinnedMesh) o.frustumCulled = false;
  });
  return g;
}
function instance(root) { // linked duplicates in Blender become GPU instances here
  const G = new Map(), kill = []; root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isMesh && (/^i_/.test(o.name) || /^i_/.test(o.parent?.name || ''))) { const k = o.geometry.uuid + o.material.uuid; (G.get(k) || G.set(k, []).get(k)).push(o); } });
  for (const L of G.values()) { const m = new THREE.InstancedMesh(L[0].geometry, L[0].material, L.length); L.forEach((o, i) => { m.setMatrixAt(i, o.matrixWorld); kill.push(o); }); m.castShadow = L[0].castShadow; m.receiveShadow = true; m.frustumCulled = false; root.add(m); }
  kill.forEach(o => o.removeFromParent());
}

// ---------------------------------------------------------------- world
// studio key light per painting: colour, strength. cartoon = cel shading with ink outlines
export const STUDIO = { gallery: ['#ffe2b8', 1.5], w1: ['#fff1d6', 2.7, 1], w2: ['#ffdcae', 2.7, 1], w3: ['#ffc98a', 1.0], w4: ['#ffe6bc', 2.7], w5: ['#ffe0c6', 2.5, 1], w6: ['#fff0c8', 2.7, 1], w7: ['#b9ccff', 1.25], w8: ['#fff2dc', 2.7], w9: ['#fff6e0', 2.7, 1], w10: ['#ffd8ae', 2.3, 1] };
export class World {
  constructor(id) { this.id = id; this.meta = META[id]; this.scene = new THREE.Scene(); this.ticks = []; this.acts = []; this.npcs = {}; this.waves = 0; this.dead = false; this.solids = this.meta.solids.map(s => [...s]); this.circs = this.meta.circs.map(s => [...s]); this.lampI = (this.meta.lamps || []).map(l => l[6]); }
  async load() {
    const g = await loadGLB(this.id), m = this.meta, s = this.scene; this.root = g.scene; g.scene.getObjectByName('exitframe')?.traverse(o => { if (!o.isMesh) return; const gold = o.material.userData.n === 'gold'; o.material = gold ? mat('glow').clone() : mat(o.material.userData.n, true); if (gold) { o.material.onBeforeCompile = mat('glow').onBeforeCompile; o.material.color.setScalar(1.25); } }); instance(this.root); s.add(this.root);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -1; s.add(this.sky);
    this.hemi = new THREE.HemisphereLight(m.amb, m.gnd, .8 * m.ambI); s.add(this.hemi);
    const L = this.sun = new THREE.DirectionalLight(STUDIO[this.id][0], this.keyI = STUDIO[this.id][1]); const fill = this.fill = new THREE.DirectionalLight('#cfe0ff', this.keyI * .30), rim = this.rim = new THREE.DirectionalLight('#fff4e2', this.keyI * .55); s.add(fill, fill.target, rim, rim.target); L.castShadow = true; L.shadow.mapSize.set(2048, 2048); Object.assign(L.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 80 }); L.shadow.bias = -.0006; L.shadow.normalBias = .035; L.shadow.radius = 3; s.add(L, L.target);
    this.kd = new V3(-.62, .92, .62).normalize(); this.sd = new V3(m.sun[0], m.sun[2], -m.sun[1]).normalize(); s.fog = new THREE.Fog(m.fog[0], 120, 320);
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { a: { value: new THREE.Color(m.sky[0]) }, b: { value: new THREE.Color(m.sky[1]) }, c: { value: new THREE.Color(m.gnd) } }, vertexShader: 'varying float y;void main(){y=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;uniform vec3 a,b,c;void main(){gl_FragColor=vec4(y>0.?mix(b*1.3,a,y):mix(b*.7,c*.5,min(1.,-y*3.)),1.);}' })));
    this.env = pm.fromScene(es, .04); s.environment = this.env.texture; s.environmentIntensity = m.paint ? .35 : .45; pm.dispose();
    for (const [n] of m.npcs || []) { const o = this.get(n); if (!o) continue; const N = this.npcs[n] = { o, yaw: o.rotation.y, ph: Math.random() * 9, head: this.get(n + '__head'), L: this.get(n + '__armL'), R: this.get(n + '__armR'), y: o.position.y, hop: 0, look: true, aL: 0, aR: 0 }; N.head && (N.head.rotation.order = 'YXZ'); }
  }
  enter() { const m = this.meta; skyU.a.value.set(m.sky[0]); skyU.b.value.set(m.sky[1]); skyU.c.value.set(m.sky[2]); skyU.sun.value.copy(this.sd); skyU.sc.value.set(m.sunColor); skyU.star.value = this.id === 'w7' || !m.paint ? 1 : 0; for (let i = 0; i < 10; i++) U.uWaves.value[i].set(0, 0, -1, 0); U.uHall.value = this.meta.hall ? 1 : 0; U.uCave.value = 2.6; U.uInk.value = STUDIO[this.id][2] ? 1 : 0; U.uKey.value = this.keyI; this.lamps(); }
  lamps() { const L = this.meta.lamps || []; for (let i = 0; i < 13; i++) { const l = L[i]; if (l) { U.uLamps.value[i].set(l[0], l[2], -l[1], this.lampI[i]); U.uLampC.value[i].setRGB(l[3], l[4], l[5]); } else U.uLamps.value[i].w = 0; } }
  get(n) { return this.root.getObjectByName(n); }
  show(n, v = true) { const o = this.get(n); if (o) o.visible = v; return o; }
  mark(n) { const p = this.meta.marks[n]; return new V3(p[0], this.h(p[0], -p[1]), -p[1]); }
  h(x, z) { const g = this.meta.hgrid; if (!g) return 0; const n = g.n, u = clamp((x + g.S) / (2 * g.S) * n, 0, n - .001), v = clamp((-z + g.S) / (2 * g.S) * n, 0, n - .001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, D = g.d, k = n + 1; return lerp(lerp(D[j * k + i], D[j * k + i + 1], a), lerp(D[(j + 1) * k + i], D[(j + 1) * k + i + 1], a), b) / 1000; }
  tick(f) { this.ticks.push(f); return () => { const i = this.ticks.indexOf(f); i >= 0 && this.ticks.splice(i, 1); }; }
  anim(T, f) { return new Promise(r => { let t = 0; const off = this.tick(dt => { t += dt; f(clamp(t / T)); if (t >= T) { off(); r(); } }); }); }
  wait(T) { return this.anim(T, () => { }); }
  wave(p, R = 60, sp = 7) { const i = this.waves++ % 10, w = U.uWaves.value[i]; w.set(p.x, p.z, .1, 1); this.tick(dt => { if (w.z < R) w.z += dt * (sp + w.z * .35); w.w = Math.max(0, 1 - w.z / R); }); }
  collide(p, r) {
    const m = this.meta;
    for (let k = 0; k < 2; k++) {
      for (const [x, y, q] of this.circs) { const dx = p.x - x, dz = p.z + y, d = Math.hypot(dx, dz), R = q + r; if (d < R && d > 1e-4) { p.x = x + dx / d * R; p.z = -y + dz / d * R; } }
      for (const [x, y, hw, hd, a] of this.solids) { const c = Math.cos(a), s = Math.sin(a), dx = p.x - x, dy = -p.z - y; let u = dx * c + dy * s, v = -dx * s + dy * c; const U_ = hw + r, V_ = hd + r; if (Math.abs(u) < U_ && Math.abs(v) < V_) { if (U_ - Math.abs(u) < V_ - Math.abs(v)) u = Math.sign(u || 1) * U_; else v = Math.sign(v || 1) * V_; p.x = x + u * c - v * s; p.z = -(y + u * s + v * c); } }
    }
    if (m.hall) { p.x = clamp(p.x, -m.hall[0] + r, m.hall[0] - r); p.z = clamp(p.z, -m.hall[2] + r, -m.hall[1] - r); }
    else if (m.cave) { const R = this.caveR(p.x, p.z) - .7 - r, d = Math.hypot(p.x, p.z); if (d > R) { p.x *= R / d; p.z *= R / d; } }
    else { const d = Math.hypot(p.x, p.z); if (d > m.R) { p.x *= m.R / d; p.z *= m.R / d; } if (p.z > 22.1) p.z = 22.1; }
  }
  caveR(x, z) { const C = this.meta.cave, a = (Math.atan2(-z, x) / (2 * Math.PI) + 1) % 1 * 180, i = Math.floor(a); return lerp(C[i % 180], C[(i + 1) % 180], a - i); }
  blocked(x, y, z) { if (y > 6.5) return false; for (const [a, b, hw, hd, r] of this.solids) { if (hw * hd < 1.9) continue; const c = Math.cos(r), s = Math.sin(r), dx = x - a, dy = -z - b, u = Math.abs(dx * c + dy * s), v = Math.abs(-dx * s + dy * c); if (u < hw + .25 && v < hd + .25 && y < (hw * hd < 4 ? 2.4 : 6.5)) return true; } return false; }
  update(dt, t, P) {
    for (const f of [...this.ticks]) f(dt, t);
    for (const n in this.npcs) {
      const N = this.npcs[n]; if (!N.o.visible) continue; const d = Math.hypot(P.x - N.o.position.x, P.z - N.o.position.z), s = Math.sin(t * 1.6 + N.ph);
      if (N.hop > 0) { N.hop -= dt; N.o.position.y = N.y + Math.abs(Math.sin(N.hop * 7)) * .22; } else N.o.position.y = N.y;
      let ya = 0, up = 0; if (N.look && d < 7) { ya = clamp(angD(N.o.rotation.y, Math.atan2(P.x - N.o.position.x, P.z - N.o.position.z)), -1.1, 1.1); up = N.o.scale.y < .9 ? -.22 : 0; }
      if (N.head) { N.head.rotation.y = damp(N.head.rotation.y, ya, 5, dt); N.head.rotation.x = damp(N.head.rotation.x, up + s * .025, 5, dt); }
      if (N.L) { N.L.rotation.x = damp(N.L.rotation.x, N.aL + s * .04, 6, dt); N.R.rotation.x = damp(N.R.rotation.x, N.aR - s * .04, 6, dt); }
      N.o.scale.y = N.o.scale.x * (1 + s * .004);
    }
    this.sun.target.position.copy(P); this.sun.position.copy(P).addScaledVector(this.kd, 38); this.fill.target.position.copy(P); this.fill.position.set(P.x + 18, P.y + 9, P.z + 11); this.rim.target.position.copy(P); this.rim.position.set(P.x + 7, P.y + 15, P.z - 19);
  }
  // resolves when the player uses the spot
  act(where, label, o = {}) {
    return new Promise(res => { const p = typeof where === 'string' ? this.mark(where) : where; const a = { p, label, r: o.r || 2, hold: o.hold || 0, k: 0, when: o.when, anim: o.anim || 'Reach', keep: o.keep, res, pre: o.pre, off: () => { const i = this.acts.indexOf(a); i >= 0 && this.acts.splice(i, 1); } }; a.go = () => { if (!a.keep) a.off(); (o.run || (() => { }))(a); res(a); }; o.ref && o.ref(a); this.acts.push(a); });
  }
  dispose() { this.dead = true; this.ticks = []; this.acts = []; this.env.dispose(); this.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.sun.shadow.map?.dispose(); }
}

// ---------------------------------------------------------------- input
export const input = { x: 0, y: 0, run: false, yaw: Math.PI, pitch: .62, zoom: 1, use: false, useHeld: false, lock: false, on: false, any: 0 };
const K = {}; const typing = e => /INPUT|TEXTAREA/.test(e.target.tagName);
export const keyHooks = {};
addEventListener('keydown', e => { if (typing(e)) return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); if (!e.repeat) { K[e.code] = 1; input.any++; if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') { input.use = true; input.useHeld = true; } keyHooks[e.code]?.(); } });
addEventListener('keyup', e => { K[e.code] = 0; if (/KeyE|Enter|Space/.test(e.code)) input.useHeld = false; }); addEventListener('blur', () => { for (const k in K) K[k] = 0; input.useHeld = false; });
const cv = $('#c'); let drag = null, stick = null; const st = $('#stick'), nub = $('#nub');
export const touch = matchMedia('(pointer:coarse)').matches; if (touch) document.documentElement.classList.add('touch');
cv.addEventListener('pointerdown', e => { if (!input.on) return; cv.setPointerCapture(e.pointerId); if (e.pointerType === 'touch' && e.clientX < innerWidth * .45 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; st.style.cssText = `display:block;left:${e.clientX - 60}px;top:${e.clientY - 60}px`; } else drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointermove', e => { if (stick?.id === e.pointerId) { let dx = (e.clientX - stick.x) / 52, dy = (e.clientY - stick.y) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } stick.dx = dx; stick.dy = dy; nub.style.transform = `translate(${dx * 38}px,${dy * 38}px)`; } else if (drag?.id === e.pointerId) { const k = e.pointerType === 'touch' ? .007 : .005; input.yaw -= (e.clientX - drag.x) * k; input.pitch = clamp(input.pitch + (e.clientY - drag.y) * k * .8, .16, 1.25); drag.x = e.clientX; drag.y = e.clientY; } });
const up = e => { if (stick?.id === e.pointerId) { stick = null; st.style.display = 'none'; nub.style.transform = ''; } if (drag?.id === e.pointerId) drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); input.zoom = clamp(input.zoom * (1 + e.deltaY * .001),   .5, 1.8); }, { passive: false });
export function readInput(dt) {
  let x = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), y = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0); input.run = !!(K.ShiftLeft || K.ShiftRight);
  if (stick) { x = stick.dx || 0; y = -(stick.dy || 0); input.run = Math.hypot(x, y) > .92; } if (input.bot) { x = input.bot.x; y = input.bot.y; input.run = true; }
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } input.x = x; input.y = y; if (!drag && Math.abs(x) > .1 && !input.bot) input.yaw -= x * dt * .75;
}

// ---------------------------------------------------------------- characters
class Actor {
  async load(n) { const g = await loadGLB(n, true); this.o = new THREE.Group(); this.o.add(g.scene); this.mx = new THREE.AnimationMixer(g.scene); this.A = {}; g.animations.forEach(c => this.A[c.name] = this.mx.clipAction(c)); this.p = this.o.position; this.v = 0; this.yaw = 0; this.cur = null; this.once = 0; this.bone = n => g.scene.getObjectByName(n); return this; }
  play(n, f = .2, sp = 1) { const a = this.A[n]; a.timeScale = sp; if (this.cur === a) return; a.reset().setEffectiveWeight(1).fadeIn(f).play(); this.cur?.fadeOut(f); this.cur = a; this.name = n; }
  one(n, sp = 1) { this.once = 0; this.cur = null; Object.values(this.A).forEach(a => a !== this.A[n] && a.fadeOut(.15)); const a = this.A[n]; a.timeScale = sp; a.reset().setEffectiveWeight(1).fadeIn(.15).play(); this.cur = a; this.name = n; this.once = a.getClip().duration / sp; }
}
export const doc = new Actor(), dog = new Actor(); let stepT = 0;
export const camS = { d: 14, lift: 0, p: new V3(), look: new V3(), shake: 0, over: null };
export function updateDoc(dt, w, frozen) {
  let mx = 0, mz = 0; if (!frozen && doc.once <= 0) { const c = Math.cos(input.yaw), s = Math.sin(input.yaw); mx = input.y * s - input.x * c; mz = input.y * c + input.x * s; }
  const l = Math.hypot(mx, mz), wade = w.id === 'w5' && w.h(doc.p.x, doc.p.z) < -.25 ? .65 : 1, sp = (input.run ? 5.4 : 2.7) * Math.min(1, l) * wade * (w.id === 'gallery' ? 1.12 : 1); doc.v = damp(doc.v, sp, 10, dt); doc.once -= dt;
  if (l > .05) { doc.yaw += angD(doc.yaw, Math.atan2(mx, mz)) * (1 - Math.exp(-12 * dt)); doc.p.x += mx / l * doc.v * dt; doc.p.z += mz / l * doc.v * dt; }
  w.collide(doc.p, .3); doc.p.y = damp(doc.p.y, w.h(doc.p.x, doc.p.z) + (w.floor ? w.floor(doc.p) : 0), 18, dt); doc.o.rotation.y = doc.yaw;
  if (doc.once <= 0) { if (doc.v < .25) doc.play('Idle', .25); else if (doc.v < 3.4) doc.play('Walk', .2, doc.v / 1.75); else doc.play('Run', .2, doc.v / 4.6); }
  if (doc.v > .5) { stepT += dt * doc.v; if (stepT > (doc.v > 3.4 ? 1.75 : .82)) { stepT = 0; snd.step(w.id); } } doc.mx.update(dt);
}
export const dogAI = { mode: 'follow', goal: null, t: 0, bark: 0, pet: 0, done: null };
export function updateDog(dt, w, goalFn) {
  const D = dogAI; D.t -= dt; let tx, tz, stop = .35; const beh = doc.yaw + 2.5;
  if (D.mode === 'lead') { const g = goalFn?.(); if (!g) D.mode = 'follow'; else { tx = g.x; tz = g.z; stop = 1.15; if (Math.hypot(doc.p.x - g.x, doc.p.z - g.z) < 2.6 || D.t < 0) D.mode = 'follow'; } }
  if (D.mode === 'fetch') { const g = D.goal(); if (!g) D.mode = 'follow'; else { tx = g.x; tz = g.z; stop = .5; } }
  if (D.mode === 'stay') { tx = dog.p.x; tz = dog.p.z; }
  if (D.mode === 'follow') { const d = Math.hypot(doc.p.x - dog.p.x, doc.p.z - dog.p.z); if (doc.v > .4 || d > 2.6) { tx = doc.p.x + Math.sin(beh) * 1.05; tz = doc.p.z + Math.cos(beh) * 1.05; } else { tx = dog.p.x; tz = dog.p.z; if (d < .85) { tx = dog.p.x + (dog.p.x - doc.p.x) * .5; tz = dog.p.z + (dog.p.z - doc.p.z) * .5; } } }
  const dx = tx - dog.p.x, dz = tz - dog.p.z, d = Math.hypot(dx, dz), far = d > 3 || D.mode !== 'follow'; let sp = d > stop ? (far ? 6.6 : Math.max(doc.v * 1.12, 1.6)) : 0; if (d > 14 && D.mode === 'follow') { dog.p.set(doc.p.x + Math.sin(beh) * 2, 0, doc.p.z + Math.cos(beh) * 2); }
  dog.once -= dt; if (dog.once > 0) sp = 0; dog.v = damp(dog.v, sp, 9, dt);
  if (sp > 0) { dog.yaw += angD(dog.yaw, Math.atan2(dx, dz)) * (1 - Math.exp(-9 * dt)); dog.p.x += Math.sin(dog.yaw) * dog.v * dt; dog.p.z += Math.cos(dog.yaw) * dog.v * dt; D.idle = 0; }
  else { D.idle = (D.idle || 0) + dt; const g = D.mode === 'lead' ? goalFn() : doc.p; if (dog.once <= 0 && g) dog.yaw += angD(dog.yaw, Math.atan2(g.x - dog.p.x, g.z - dog.p.z)) * (1 - Math.exp(-4 * dt)); }
  if (D.mode === 'fetch' && d <= .9) { const f = D.done; D.mode = 'follow'; f && f(); }
  w.collide(dog.p, .24); dog.p.y = damp(dog.p.y, w.h(dog.p.x, dog.p.z) + (w.floor ? w.floor(dog.p) : 0), 20, dt); dog.o.rotation.y = dog.yaw;
  if (dog.once <= 0) { if (dog.v < .3) { if (D.mode === 'lead' && d <= stop + .3) { D.bark -= dt; if (D.bark < 0) { dog.one('Bark'); snd.bark(); D.bark = 2.2; } else dog.play('Idle', .2); } else dog.play(D.idle > 3 ? 'Sit' : 'Idle', .35); } else if (dog.v < 2.4) dog.play('Walk', .15, dog.v / 1.15); else dog.play('Run', .15, dog.v / 4.4); }
  dog.mx.update(dt);
}
const _a = new V3(), _b = new V3();
const _c = new V3();
export function updateCam(dt, w, snap) {
  const F = post.art.focus, C = U.uCut.value; C.set(doc.p.x, doc.p.y + 1.05, doc.p.z, camS.over || w.meta.hall ? 0 : 1);
  if (camS.over) { camS.over(dt); F.value = damp(F.value, camS.fz || camera.position.distanceTo(camS.look), 6, dt || .016); doc.o.visible = true; return; }
  const lift = camS.lift, p = input.pitch - lift * .20, D = camS.d * input.zoom * (camera.aspect < 1 ? 1.12 : 1) * (w.meta.hall ? .92 : 1); _a.set(doc.p.x, doc.p.y + 1.05 + lift * .95, doc.p.z);
  const dx = -Math.sin(input.yaw) * Math.cos(p), dy = Math.sin(p), dz = -Math.cos(input.yaw) * Math.cos(p); _a.x -= dx * .7; _a.z -= dz * .7;   // look a little ahead of her
  _b.set(_a.x + dx * D, _a.y + dy * D, _a.z + dz * D); _b.y = Math.max(_b.y, w.h(_b.x, _b.z) + .6);
  camera.position.lerp(_b, snap ? 1 : 1 - Math.exp(-9 * dt)); camS.look.lerp(_a, snap ? 1 : 1 - Math.exp(-11 * dt)); camera.lookAt(camS.look); doc.o.visible = true; if (w.meta.exit) { w.exitO ??= w.get('exitframe'); if (w.exitO) w.exitO.visible = camera.position.z < -w.meta.exit[1] - .2; }
  if (camS.shake > 0) { camS.shake -= dt; const k = Math.min(1, camS.shake) * .09; camera.position.x += (Math.random() - .5) * k; camera.position.y += (Math.random() - .5) * k; }
  camera.getWorldDirection(_c); const f = _c.x * (doc.p.x - camera.position.x) + _c.y * (doc.p.y + 1.1 - camera.position.y) + _c.z * (doc.p.z - camera.position.z); F.value = snap ? f : damp(F.value, f + lift * 1.5, 10, dt);
}

// ---------------------------------------------------------------- sound: everything is synthesised
export const snd = (() => {
  let ac, master, mus, rev, chord = null, next = 0, noiseB, mood = null; const S = { muted: false };
  const f = n => 440 * 2 ** ((n - 69) / 12);
  S.start = () => { if (ac) return ac.resume(); try { ac = new (window.AudioContext || webkitAudioContext)(); } catch { return; } master = ac.createGain(); master.gain.value = S.muted ? 0 : .7; const cp = ac.createDynamicsCompressor(); master.connect(cp); cp.connect(ac.destination); mus = ac.createGain(); mus.gain.value = .55; mus.connect(master); const n = ac.sampleRate * 2.6, ir = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; } rev = ac.createConvolver(); rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = .5; rev.connect(rg); rg.connect(master); noiseB = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; };
  S.mute = v => { S.muted = v; if (ac) master.gain.setTargetAtTime(v ? 0 : .7, ac.currentTime, .1); };
  const tone = (fr, t, d, v, ty = 'sine', to = mus, fr2) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(fr, t); fr2 && o.frequency.exponentialRampToValueAtTime(fr2, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(.02, d * .2)); g.gain.exponentialRampToValueAtTime(.0004, t + d); o.connect(g); g.connect(to); g.connect(rev); o.start(t); o.stop(t + d + .05); };
  const pad = (fr, t, d, v) => { const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(); o.type = 'triangle'; o2.type = 'sawtooth'; o.frequency.value = fr; o2.frequency.value = fr * 1.004; l.type = 'lowpass'; l.frequency.value = 520; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .4); g.gain.linearRampToValueAtTime(0, t + d); o.connect(l); o2.connect(l); l.connect(g); g.connect(mus); g.connect(rev); [o, o2].forEach(x => { x.start(t); x.stop(t + d + .1); }); };
  const nz = (t, d, v, fr, q = 1, ty = 'bandpass') => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseB; b.type = ty; b.frequency.value = fr; b.Q.value = q; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(b); b.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + d); };
  const go = fn => (...a) => { if (ac && ac.state === 'running') fn(ac.currentTime, ...a); };
  const M = { gallery: [50, [0, 3, 7, 10], [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -1, 2]], 5.6], w1: [55, [0, 2, 4, 7, 9], [[0, 4, 7], [5, 9, 12], [-3, 0, 4], [7, 11, 14]], 3.6], w2: [52, [0, 2, 4, 7, 9], [[0, 4, 7], [-2, 2, 5], [5, 9, 12], [0, 4, 7]], 3.4], w3: [43, [0, 3, 5, 7, 10], [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-5, -2, 2]], 6], w4: [50, [0, 2, 3, 7, 10], [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]], 4], w5: [48, [0, 2, 4, 7, 9], [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [2, 5, 9]], 4], w6: [55, [0, 2, 4, 7, 9], [[0, 4, 7], [5, 9, 12], [0, 4, 7], [7, 11, 14]], 3.4], w7: [53, [0, 2, 4, 7, 11], [[0, 4, 7], [-3, 0, 4], [5, 9, 12], [4, 7, 11]], 5], w8: [57, [0, 2, 4, 7, 9], [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], 4], w9: [52, [0, 2, 4, 7, 9], [[0, 4, 7], [5, 9, 12], [-3, 0, 4], [7, 11, 14]], 3.8], w10: [46, [0, 3, 5, 6, 7, 10], [[0, 3, 7, 10], [5, 8, 12, 15], [-2, 2, 5, 8], [3, 7, 10, 14]], 4.6] };
  S.mood = m => { mood = m; chord = 0; next = 0; }; S.bright = 0;
  S.tick = () => { if (!ac || ac.state !== 'running' || !mood) return; const t = ac.currentTime; if (t < next - .3) return; const [root, sc, ch, len] = M[mood], c = ch[chord++ % ch.length]; next = Math.max(next, t) + len; c.forEach((n, i) => pad(f(root + n), next - len, len * 1.25, .05)); tone(f(root - 12 + c[0]), next - len, len, .12, 'sine'); const n = 3 + Math.round(S.bright * 5); for (let i = 0; i < n; i++) if (Math.random() < .75) { const k = sc[Math.random() * sc.length | 0] + 12 + (Math.random() < .35 ? 12 : 0); tone(f(root + k), next - len + len * i / n, 1.6, .045 + .03 * S.bright, 'triangle'); } };
  S.step = go((t, w) => { const k = { gallery: [900, .05], w3: [420, .06], w5: [260, .09], w7: [1500, .05], w4: [800, .05], w10: [900, .05] }[w] || [600, .035]; nz(t, .09, k[1], k[0] * (1 + Math.random() * .3), 1.2); });
  S.bark = go(t => { for (const o of [0, .17]) { tone(520, t + o, .11, .16, 'sawtooth', master, 210); nz(t + o, .08, .12, 900, 2); } });
  S.use = go(t => { tone(520, t, .12, .1, 'triangle', master); }); S.good = go(t => { [0, 4, 7, 12].forEach((n, i) => tone(f(67 + n), t + i * .08, .7, .13, 'triangle', master)); }); S.bad = go(t => { tone(180, t, .25, .13, 'square', master, 120); });
  S.win = go(t => { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(f(60 + n), t + i * .13, 1.9, .13, 'triangle', master)); }); S.whoosh = go(t => { nz(t, .9, .2, 500, .6); nz(t + .1, .8, .14, 1500, .6); }); S.crash = go(t => { nz(t, .7, .45, 300, .5, 'lowpass'); tone(120, t, .4, .25, 'sawtooth', master, 40); }); S.beat = go(t => { tone(72, t, .16, .4, 'sine', master, 45); tone(64, t + .2, .14, .28, 'sine', master, 40); }); S.pop = go(t => tone(700, t, .08, .1, 'sine', master, 1500)); S.water = go(t => nz(t, 1.4, .14, 1100, .5)); S.clank = go(t => { tone(880, t, .16, .07, 'square', master, 600); nz(t, .05, .2, 2500, 3); }); S.page = go(t => nz(t, .14, .16, 3200, .8)); return S;
})();
// ---------------------------------------------------------------- particles
export class Puffs {
  constructor(w, n, { color = '#fff', size = .3, add = false, tex } = {}) { this.n = n; this.i = 0; this.P = new Float32Array(n * 3).fill(-99); this.D = Array.from({ length: n }, () => ({ l: 0 })); const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); this.S = new Float32Array(n); g.setAttribute('s', new THREE.BufferAttribute(this.S, 1)); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { c: { value: new THREE.Color(color) }, z: { value: size } }, vertexShader: 'attribute float s;varying float a;uniform float z;void main(){a=s;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(320.,z*(1.4-a*.4)*900./-p.z);}', fragmentShader: `varying float a;uniform vec3 c;void main(){vec2 q=gl_PointCoord-.5;float r=length(q);float k=smoothstep(.5,${add ? '.05' : '.28'},r)*a;if(k<.01)discard;gl_FragColor=vec4(c,k*${add ? '1.' : '.55'});}` }); this.o = new THREE.Points(g, m); this.o.frustumCulled = false; w.scene.add(this.o); w.tick(dt => this.up(dt)); }
  add(p, v, life = 1, g = 0) { const d = this.D[this.i], i = this.i; this.i = (i + 1) % this.n; Object.assign(d, { l: life, L: life, vx: v.x, vy: v.y, vz: v.z, g }); this.P[i * 3] = p.x; this.P[i * 3 + 1] = p.y; this.P[i * 3 + 2] = p.z; }
  burst(p, n, sp = 2, life = 1, g = -1) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, u = Math.random(); this.add(p, { x: Math.cos(a) * sp * u, y: sp * (.3 + Math.random() * .8), z: Math.sin(a) * sp * u }, life * (.6 + Math.random() * .6), g); } }
  up(dt) { for (let i = 0; i < this.n; i++) { const d = this.D[i]; if (d.l <= 0) { this.S[i] = 0; continue; } d.l -= dt; d.vy += d.g * dt; this.P[i * 3] += d.vx * dt; this.P[i * 3 + 1] += d.vy * dt; this.P[i * 3 + 2] += d.vz * dt; this.S[i] = clamp(d.l / d.L * 1.6); } this.g.attributes.position.needsUpdate = this.g.attributes.s.needsUpdate = true; }
}
