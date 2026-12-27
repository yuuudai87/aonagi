// 描画の流れ: 影 → 映り込み → 本体(HDR) → 光のにじみ → 仕上げ
import * as THREE from 'three';
import { U } from './glsl.js';
import { sky } from './sky.js';
import { leafMode } from './materials.js';
export const LAY = { MAIN: 0, REFL: 1, SH0: 2, SH1: 3, PROBE: 4 };
const HF = THREE.HalfFloatType;
export const QUALITY = {
  low: { name: '軽量', out: 1.3, dyn: .80, msaa: 0, sh: 1024, shFar: 512, refl: 0, bloom: 4, probe: 32, prop: .55, far: .5 },
  mid: { name: '標準', out: 1.65, dyn: .72, msaa: 2, sh: 1024, shFar: 1024, refl: .33, bloom: 5, probe: 64, prop: .8, far: .8 },
  high: { name: '高画質', out: 2, dyn: .72, msaa: 4, sh: 1536, shFar: 1024, refl: .42, bloom: 5, probe: 96, prop: 1, far: 1 },
  ultra: { name: '超高画質', out: 2.5, dyn: .80, msaa: 4, sh: 2048, shFar: 2048, refl: .55, bloom: 6, probe: 128, prop: 1.35, far: 1 },
};
const FSV = `varying vec2 vU;void main(){vU=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
export class Pipeline {
  constructor(renderer, scene, camera, q) {
    this.r = renderer; this.scene = scene; this.cam = camera; this.casters = []; this.swaps = []; this.w = this.h = 0; this.dyn = QUALITY[q]?.dyn || .75; this.frame = 0;
    this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); this.tri.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.add(this.tri); this.fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fm = (f, u) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader: `varying vec2 vU;` + f, uniforms: u, depthTest: false, depthWrite: false });
    this.mDown = fm(`uniform sampler2D t;uniform vec2 px;uniform float th;void main(){vec3 c=texture2D(t,vU).rgb*4.;c+=texture2D(t,vU+px*vec2(-1.,-1.)).rgb+texture2D(t,vU+px*vec2(1.,-1.)).rgb+texture2D(t,vU+px*vec2(-1.,1.)).rgb+texture2D(t,vU+px*vec2(1.,1.)).rgb;c/=8.;if(any(isnan(c)))c=vec3(0.);if(th>0.){c=min(c,vec3(24.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(th*.55,th*2.2,l);}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.mUp = fm(`uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,vU+px*vec2(-2.,0.)).rgb+texture2D(t,vU+px*vec2(2.,0.)).rgb+texture2D(t,vU+px*vec2(0.,-2.)).rgb+texture2D(t,vU+px*vec2(0.,2.)).rgb;c+=2.*(texture2D(t,vU+px*vec2(-1.,1.)).rgb+texture2D(t,vU+px*vec2(1.,1.)).rgb+texture2D(t,vU+px*vec2(-1.,-1.)).rgb+texture2D(t,vU+px*vec2(1.,-1.)).rgb);gl_FragColor=vec4(texture2D(b,vU).rgb+c/12.*k,1.);}`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } });
    this.mOut = fm(/* glsl */`uniform sampler2D t,b;uniform vec2 px;uniform float ex,bl,time,spd,dmg,sat_,fade,grain;uniform vec3 tintS,tintH;
      // 明部をなめらかに丸め、暗部を沈めるトーンカーブ
      vec3 tone(vec3 x){const float P=1.,a=1.04,m=.24,l=.38,c=1.30,b=.004;float l0=(P-m)*l/a;vec3 T=m*pow(x/m,vec3(c))+b,S=P-(P-(m+a*l0))*exp(-(a*P/(P-(m+a*l0)))*(x-(m+l0))/P),L=m+a*(x-m);vec3 w0=1.-smoothstep(0.,m,x),w2=step(m+l0,x),w1=1.-w0-w2;return T*w0+L*w1+S*w2;}
      void main(){vec2 d=vU-.5;float r2=dot(d,d);vec3 c;
        if(spd>.01){vec3 s=vec3(0.);float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float k=spd*.055*smoothstep(.02,.32,r2);for(int i=0;i<5;i++){float f=(float(i)+n)/5.;s+=texture2D(t,vU-d*k*f).rgb;}c=s/5.;}
        else{c=texture2D(t,vU).rgb;
          vec3 n=texture2D(t,vU+vec2(0.,px.y)).rgb,e=texture2D(t,vU+vec2(px.x,0.)).rgb,w=texture2D(t,vU-vec2(px.x,0.)).rgb,q=texture2D(t,vU-vec2(0.,px.y)).rgb;vec3 mn=min(c,min(min(n,e),min(w,q))),mx=max(c,max(max(n,e),max(w,q)));vec3 A=sqrt(clamp(min(mn,4.-mx)/(mx+1e-3),0.,1.))*-.13;c=clamp((c+(n+e+w+q)*A)/(1.+4.*A),0.,64.);}
        vec3 g=texture2D(b,vU).rgb;c+=g*bl;c*=ex*(1.-r2*.62);
        float lu=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(lu),c,sat_);c*=mix(tintS,tintH,smoothstep(.02,.75,lu));c=tone(max(c,0.));
        c.r+=dmg*r2*1.6;c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));
        c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)*grain;gl_FragColor=vec4(c*fade,1.);}`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, ex: { value: 1 }, bl: { value: .5 }, time: { value: 0 }, spd: { value: 0 }, dmg: { value: 0 }, sat_: { value: 1.08 }, fade: { value: 1 }, grain: { value: .016 }, tintS: { value: new THREE.Vector3(.95, 1.0, 1.07) }, tintH: { value: new THREE.Vector3(1.03, 1.0, .965) } });
    // 拡大: 輪郭の向きを調べ、輪郭に沿ってのばした窓で12点をまぜる。考え方は AMD FidelityFX Super Resolution 1.0 (MIT License, (c) 2021 Advanced Micro Devices, Inc.)
    this.mUps = fm(/* glsl */`uniform sampler2D t;uniform vec2 sz;uniform float time;
      vec3 F(ivec2 p){return texelFetch(t,clamp(p,ivec2(0),ivec2(sz)-1),0).rgb;}float lu(vec3 c){return c.g+.5*(c.r+c.b);}
      void es(inout vec2 dir,inout float len,float w,float a,float b,float c,float d,float e){float dx=d-b,lx=max(abs(d-c),abs(c-b));lx=clamp(abs(dx)/max(lx,1e-4),0.,1.);float dy=e-a,ly=max(abs(e-c),abs(c-a));ly=clamp(abs(dy)/max(ly,1e-4),0.,1.);dir+=vec2(dx,dy)*w;len+=(lx*lx+ly*ly)*w;}
      void tap(inout vec4 s,vec2 o,vec2 dir,vec2 l2,float lob,float clp,vec3 c){vec2 v=vec2(dot(o,dir),dot(o,vec2(-dir.y,dir.x)))*l2;float d=min(dot(v,v),clp),b=.4*d-1.,a=lob*d-1.;b*=b;a*=a;b=1.5625*b-.5625;s+=vec4(c,1.)*(a*b);}
      void main(){vec2 p=vU*sz-.5,f0=floor(p),q=p-f0;ivec2 i=ivec2(f0);vec3 f=F(i),g=F(i+ivec2(1,0)),j=F(i+ivec2(0,1)),k=F(i+ivec2(1,1)),mn=min(min(f,g),min(j,k)),mx=max(max(f,g),max(j,k)),o;
        vec3 df=mx-mn;if(max(df.r,max(df.g,df.b))<.014)o=mix(mix(f,g,q.x),mix(j,k,q.x),q.y);
        else{vec3 b=F(i+ivec2(0,-1)),c=F(i+ivec2(1,-1)),e=F(i+ivec2(-1,0)),h=F(i+ivec2(2,0)),ii=F(i+ivec2(-1,1)),l=F(i+ivec2(2,1)),n=F(i+ivec2(0,2)),oo=F(i+ivec2(1,2));float lf=lu(f),lg=lu(g),lj=lu(j),lk=lu(k);vec2 dir=vec2(0.);float len=0.;
          es(dir,len,(1.-q.x)*(1.-q.y),lu(b),lu(e),lf,lg,lj);es(dir,len,q.x*(1.-q.y),lu(c),lf,lg,lu(h),lk);es(dir,len,(1.-q.x)*q.y,lf,lu(ii),lj,lk,lu(n));es(dir,len,q.x*q.y,lg,lj,lk,lu(l),lu(oo));
          float r=dot(dir,dir);dir=r<3e-5?vec2(1.,0.):dir*inversesqrt(r);len*=.5;len*=len;float st=1./max(abs(dir.x),abs(dir.y));vec2 l2=vec2(1.+(st-1.)*len,1.-.5*len);float lob=.5-.29*len,clp=1./lob;vec4 s=vec4(0.);
          tap(s,vec2(0.,-1.)-q,dir,l2,lob,clp,b);tap(s,vec2(1.,-1.)-q,dir,l2,lob,clp,c);tap(s,vec2(-1.,1.)-q,dir,l2,lob,clp,ii);tap(s,vec2(0.,1.)-q,dir,l2,lob,clp,j);tap(s,-q,dir,l2,lob,clp,f);tap(s,vec2(-1.,0.)-q,dir,l2,lob,clp,e);tap(s,vec2(1.,1.)-q,dir,l2,lob,clp,k);tap(s,vec2(2.,1.)-q,dir,l2,lob,clp,l);tap(s,vec2(2.,0.)-q,dir,l2,lob,clp,h);tap(s,vec2(1.,0.)-q,dir,l2,lob,clp,g);tap(s,vec2(1.,2.)-q,dir,l2,lob,clp,oo);tap(s,vec2(0.,2.)-q,dir,l2,lob,clp,n);
          vec3 a=s.rgb/s.a,sh=a+(a-(f+g+j+k)*.25)*.18;o=clamp(sh,mn-df*.06,mx+df*.06);}
        o+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.014;gl_FragColor=vec4(o,1.);}`, { t: { value: null }, sz: { value: new THREE.Vector2() }, time: { value: 0 } });
    this.sc0 = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700); this.sc1 = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1800); this.sc0.layers.set(LAY.SH0); this.sc1.layers.set(LAY.SH1);
    this.rc = new THREE.PerspectiveCamera(); this.rc.layers.set(LAY.REFL);
    this.pc = [[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, -1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]].map(a => { const c = new THREE.PerspectiveCamera(-90, 1, .5, 1600); c.up.set(a[3], a[4], a[5]); c.lookAt(a[0], a[1], a[2]); c.layers.set(LAY.PROBE); return c; });
    this.lastFar = new THREE.Vector3(1e9, 0, 0); this.lastSun = new THREE.Vector3(); this.setQuality(q);
  }
  setQuality(q) {
    this.q = q; const Q = this.Q = typeof q === 'string' ? QUALITY[q] : q; leafMode(Q.msaa);
    for (const k of ['s0', 's1', 'probe']) this[k]?.dispose();
    const sh = n => { const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }); t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; return t; };
    this.s0 = sh(Q.sh); this.s1 = sh(Q.shFar); U.uSh0.value = this.s0.depthTexture; U.uSh1.value = this.s1.depthTexture;
    this.R0 = Q.sh > 1200 ? 52 : 40; this.R1 = 330; U.uShS.value.set(1 / Q.sh, 1 / Q.shFar, this.R0 * 2 / Q.sh * 1.6, this.R1 * 2 / Q.shFar * 1.5);
    this.probe = new THREE.WebGLCubeRenderTarget(Q.probe, { type: HF, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); U.uProbe.value = this.probe.texture; this.probeAll = true; this.lastFar.set(1e9, 0, 0); if (this.w) this.setSize(this.w, this.h, this.dpr, true);
  }
  setSize(w, h, dpr, force) {
    this.dpr = dpr; const Q = this.Q, os = Math.min(dpr, Q.out), s = os * this.dyn, W = Math.max(64, Math.round(w * s)), H = Math.max(64, Math.round(h * s)); if (!force && this.w === w && this.h === h && this.W === W && this.H === H) return; this.w = w; this.h = h; this.W = W; this.H = H;
    this.r.setPixelRatio(this.dyn > .97 ? s : os); this.r.setSize(w, h, false); this.ups = this.dyn <= .97;
    this.main?.dispose(); this.refl?.dispose(); this.ldr?.dispose(); this.ldr = this.ups ? new THREE.WebGLRenderTarget(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false }) : null; this.bl?.forEach(b => b.dispose());
    const o = { type: HF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.main = new THREE.WebGLRenderTarget(W, H, { ...o, samples: Q.msaa, depthBuffer: true }); this.bl = []; let bw = W >> 1, bh = H >> 1; for (let i = 0; i < Q.bloom; i++) { this.bl.push([0, 1].map(() => new THREE.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), { ...o, depthBuffer: false }))); bw >>= 1; bh >>= 1; } this.bl.forEach(b => (b.dispose = () => { b[0].dispose(); b[1].dispose(); }));
    if (Q.refl) this.refl = new THREE.WebGLRenderTarget(Math.round(W * Q.refl), Math.round(H * Q.refl), { type: HF, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true }); else this.refl = null; U.uRefl.value = this.refl ? this.refl.texture : null;
  }
  // low: 映り込み用, depth: 影用 の材質に入れ替えて描く
  swap(k) { for (const m of this.swaps) if (m.userData[k]) { m.userData.keep = m.material; m.material = m.userData[k]; } }
  unswap() { for (const m of this.swaps) if (m.userData.keep) { m.material = m.userData.keep; m.userData.keep = null; } }
  register(o) { o.traverse?.(m => { if (m.isMesh && (m.userData.low || m.userData.depth) && !this.swaps.includes(m)) this.swaps.push(m); }); }
  unregister(o) { o.traverse(m => { const i = this.swaps.indexOf(m); if (i >= 0) this.swaps.splice(i, 1); }); }
  shadowCam(c, R, rt, focus, back, mat) {
    const L = U.uSunDir.value, up = Math.abs(L.y) > .97 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), z = L.clone(), x = up.cross(z).normalize(), y = z.clone().cross(x), t = 2 * R / rt.width; let a = Math.round(focus.dot(x) / t) * t, b = Math.round(focus.dot(y) / t) * t; const p = x.clone().multiplyScalar(a).addScaledVector(y, b).addScaledVector(z, focus.dot(z) + back);
    c.left = c.bottom = -R; c.right = c.top = R; c.updateProjectionMatrix(); c.matrixAutoUpdate = false; c.matrix.makeBasis(x, y, z).setPosition(p); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); c.matrixWorldNeedsUpdate = false;
    mat.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  full(mat, rt) { this.tri.material = mat; this.r.setRenderTarget(rt); this.r.render(this.fs, this.fc); }
  render(focus, fx = {}) {
    const r = this.r, Q = this.Q, cam = this.cam, S = this.scene; this.frame++; r.autoClear = true; cam.updateMatrixWorld(); S.matrixWorldAutoUpdate = false; S.updateMatrixWorld();
    const sunUp = U.uSunDir.value.y > .015;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
    // --- 影
    this.swap('depth');
    const F0 = focus.clone().addScaledVector(f, this.R0 * .55); if (sunUp) { this.shadowCam(this.sc0, this.R0, this.s0, F0, 330, U.uShM0.value); r.setRenderTarget(this.s0); r.render(S, this.sc0); }
    if (sunUp && (this.lastFar.distanceTo(focus) > 22 || this.lastSun.distanceTo(U.uSunDir.value) > .006 || fx.forceFar)) { this.lastFar.copy(focus); this.lastSun.copy(U.uSunDir.value); this.shadowCam(this.sc1, this.R1, this.s1, focus.clone().addScaledVector(f, 60), 900, U.uShM1.value); r.setRenderTarget(this.s1); r.render(S, this.sc1); }
    this.unswap();
    // --- 周囲の映り込み（毎フレーム1面ずつ更新）と平面反射
    this.swap('low'); U.uClip.value = -1e4; const night = U.uNight.value;
    const pp = focus.clone(); pp.y += 1.6; const odd = this.frame & 1, nf = this.probeAll ? 6 : odd ? 1 : 0; for (let i = 0; i < nf; i++) { const k = this.probeAll ? i : (this.frame >> 1) % 6, c = this.pc[k]; c.position.copy(pp); c.updateMatrixWorld(); r.setRenderTarget(this.probe, k); r.render(S, c); } this.probeAll = false;
    const useR = this.refl && !fx.noRefl; U.uReflOn.value = useR ? 1 : 0; if (!useR) this.reflOK = false;
    if (useR && (!odd || !this.reflOK || fx.cut)) { this.reflOK = true; const c = this.rc, cp = cam.position, dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); c.position.set(cp.x, -cp.y, cp.z); c.up.set(up.x, -up.y, up.z); c.lookAt(cp.x + dir.x, -(cp.y + dir.y), cp.z + dir.z); c.up.set(up.x, -up.y, up.z).negate(); c.up.set(0, 1, 0);
      // 鏡に映した位置から見るカメラ
      const e = cam.matrixWorld.elements, m = c.matrixWorld; m.set(e[0], -e[4], e[8], cp.x, -e[1], e[5], -e[9], -cp.y, e[2], -e[6], e[10], cp.z, 0, 0, 0, 1); c.matrixAutoUpdate = false; c.matrix.copy(m); c.matrixWorldInverse.copy(m).invert(); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrix.elements[0] *= .9; c.projectionMatrix.elements[5] *= .9; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.matrixWorldAutoUpdate = false;
      U.uReflVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uClip.value = .02; r.setRenderTarget(this.refl); r.render(S, c); U.uClip.value = -1e4; }
    this.unswap();
    // --- 本体
    r.setRenderTarget(this.main); r.render(S, cam); this.info = { calls: r.info.render.calls, tris: r.info.render.triangles };
    // --- にじみ
    r.autoClear = false; const B = this.bl; let src = this.main.texture, sw = this.W, sh = this.H;
    for (let i = 0; i < B.length; i++) { this.mDown.uniforms.t.value = src; this.mDown.uniforms.px.value.set(1 / sw, 1 / sh); this.mDown.uniforms.th.value = i ? 0 : .95; this.full(this.mDown, B[i][0]); src = B[i][0].texture; sw = B[i][0].width; sh = B[i][0].height; }
    for (let i = B.length - 2; i >= 0; i--) { this.mUp.uniforms.t.value = i === B.length - 2 ? B[i + 1][0].texture : B[i + 1][1].texture; this.mUp.uniforms.b.value = B[i][0].texture; this.mUp.uniforms.px.value.set(.5 / B[i + 1][0].width, .5 / B[i + 1][0].height); this.mUp.uniforms.k.value = .92; this.full(this.mUp, B[i][1]); }
    const o = this.mOut.uniforms; o.t.value = this.main.texture; o.b.value = B[0][1].texture; o.px.value.set(1 / this.W, 1 / this.H); o.ex.value = sky.exposure * (fx.exposure ?? 1); o.bl.value = .16 + .14 * night; o.time.value = this.frame % 97; o.spd.value = fx.speed || 0; o.dmg.value = fx.damage || 0; o.fade.value = fx.fade ?? 1; o.grain.value = this.ups ? 0 : .016; this.full(this.mOut, this.ups ? this.ldr : null); if (this.ups) { const u = this.mUps.uniforms; u.t.value = this.ldr.texture; u.sz.value.set(this.W, this.H); u.time.value = this.frame % 97; this.full(this.mUps, null); } r.setRenderTarget(null);
  }
}
