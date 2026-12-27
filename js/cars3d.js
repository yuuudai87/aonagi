// 車をまとめて描く（近くは詳しい形、遠くは軽い形）
import * as THREE from 'three';
import { mk, pair, INST, depthMat } from './materials.js';
import { CARS, wheelGeo, farGeo } from './carmodel.js';
import { layers } from './world3d.js';
const VS = INST + /* glsl */`
attribute vec3 color;attribute vec4 mt,wh,iT;varying vec3 vP,vN,vC,vL;varying vec4 vM;flat varying vec4 fW;flat varying float fF;
void main(){vec4 w=IM*vec4(position,1.);vP=w.xyz;mat3 m=mat3(IM);vN=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));vL=position;float k=mt.w;vC=color*(k>.5&&k<1.5?iT.rgb:vec3(1.));vM=mt;fW=wh;fF=iT.w;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FS = /* glsl */`
varying vec3 vP,vN,vC,vL;varying vec4 vM;flat varying vec4 fW;flat varying float fF;
void main(){
  CLIP
  vec2 a=vL.zy-fW.xz,b=vL.zy-fW.yz;if(min(dot(a,a),dot(b,b))<fW.w*fW.w&&abs(vL.x)>.37&&fW.x<90.)discard;
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);if(!gl_FrontFacing&&fW.x<90.)N=-N;float k=vM.w,on=mod(fF,2.),br=step(2.,mod(fF,4.)),hz=step(4.,mod(fF,8.)),sr=step(8.,fF);
  float ao=mix(.30,1.,smoothstep(.10,.62,vL.y+max(0.,N.y)*.5));vec3 em=vec3(0.),al=vC;float ro=vM.x,me=vM.y;
  if(k>2.5&&k<3.5)em=vC*mix(.25,9.,on);else if(k>3.5&&k<4.5)em=vC*(mix(.12,2.2,on)+br*7.);else if(k>4.5&&k<5.5)em=vC*(.10+hz*6.*step(.5,fract(uTime*1.4)));else if(k>5.5)em=vC*(.22+sr*15.*step(.5,fract(uTime*1.9+step(0.,vL.x)*.5)));else if(k<.5)em=vC*vM.z;
  vec3 c;
  if(k>.5&&k<1.5){ // 塗装: 下地の色 + クリア層の映り込み
#ifndef LOW
    vec3 fl=hash3(floor(vL.zy*900.)+floor(vL.x*900.)*7.)-.5;N=normalize(N);vec3 Nf=normalize(N+fl*.045*smoothstep(7.,1.5,length(cameraPosition-vP)));
    c=shade(vP,Nf,V,al,.38,.32,ao,.4,vec3(0.));float nv=sat(dot(N,V)),F=.045+.955*pow(1.-nv,5.);vec3 R=reflect(-V,N);vec4 lm=lampAt(vP,N,.4);
    vec3 e=probe(R,.015);e=mix(e,e*.35,smoothstep(.0,-.5,R.y));float sh=sunShadow(vP,N);vec3 H=normalize(uSunDir+V);
    c=c*(1.-F*.7)+min(e,vec3(5.))*F*1.05*(.4+.6*ao)+uSunCol*sh*(pow(sat(dot(N,H)),1400.)*12.+pow(sat(dot(N,H)),90.)*.09);
#else
    c=shade(vP,N,V,al,.4,.3,ao,.4,vec3(0.));
#endif
  }else if(k>1.5&&k<2.5){ // ガラス
#ifndef LOW
    float nv=sat(dot(N,V)),F=.06+.94*pow(1.-nv,5.);vec3 R=reflect(-V,N),e=probe(R,.02);float sh=sunShadow(vP,N);vec3 H=normalize(uSunDir+V);vec4 lm=lampAt(vP,N,.4);
    c=al*(uAmbS*.8+lm.rgb)+e*F*1.35+uSunCol*sh*pow(sat(dot(N,H)),1600.)*14.;
#else
    c=al+skyCol(reflect(-V,N))*.12;
#endif
  }else c=shade(vP,N,V,al,ro,me,ao,.4,em);
  gl_FragColor=vec4(fogged(c,vP),1.);
}`;
export const carMat = pair(VS, FS, { side: THREE.DoubleSide });
const blobMat = mk(INST + `attribute vec4 iT;varying vec2 vT;varying float vA;varying vec3 vP;void main(){vT=position.xz*2.;vA=iT.w;vec4 w=IM*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`, `varying vec2 vT;varying float vA;varying vec3 vP;void main(){vec2 q=abs(vT);float d=length(max(q-vec2(.52,.70),0.)/vec2(.48,.30));gl_FragColor=vec4(0.,0.,0.,vA*.86*pow(1.-sat(d),1.5));}`, { transparent: true, depthWrite: false, offset: -4 });
const beamMat = mk(INST + `attribute vec4 iT;varying vec2 vT;varying float vA;void main(){vT=vec2(position.x*2.,position.z+.5);vA=iT.w;gl_Position=projectionMatrix*viewMatrix*IM*vec4(position,1.);}`, `varying vec2 vT;varying float vA;void main(){float x=vT.x,y=vT.y;float w=mix(.16,.9,y);float a=smoothstep(w,w*.15,abs(x))*smoothstep(0.,.10,y)*pow(1.-y,1.4);gl_FragColor=vec4(vec3(1.,.95,.82)*a*vA*uNight*.42,1.);}`, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, offset: -5 });
const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), T = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();

export class CarSet {
  constructor(scene, pipe, step) {
    this.g = new THREE.Group(); this.pipe = pipe; this.types = []; const mk1 = (geo, cap, o, mat = carMat) => { const m = new THREE.InstancedMesh(geo, mat, cap); geo.setAttribute('iT', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)); geo.attributes.iT.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; layers(m, o); this.g.add(m); return m; };
    this.mk1 = mk1; this.w = [0, 1, 2].map(k => mk1(wheelGeo(k), 28, {})); this.wl = [0, 1, 2].map(k => mk1(wheelGeo(k, 1), k === 1 ? 260 : 90, { sh0: 1, refl: 1 })); const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); this.blob = mk1(q.clone(), 110, {}, blobMat); this.blob.renderOrder = 2; this.beam = mk1(q.clone(), 60, {}, beamMat); this.beam.renderOrder = 3; scene.add(this.g);
  }
  load(i) { const c = CARS[i]; const g1 = c.geo(1), fr = c.bike || c.box || c.id === 'bus' ? null : farGeo(c), t = this.types[i] = [this.mk1(c.geo(0), 12, {}), this.mk1(g1, 60, {}), this.mk1(g1.clone(), 40, { sh0: 1, refl: 1 }), this.mk1(fr || g1.clone(), 90, {})]; t[2].layers.disable(0); for (const m of t) m.userData.depth = depthMat; }
  done() { this.pipe.register(this.g); }
  begin(cam) { this.cam = cam; for (const m of this.g.children) m.count = 0; }
  put(m, mat, r, g, b, w) { const i = m.count, A = m.instanceMatrix.array; if (i >= m.geometry.attributes.iT.count) return; mat.toArray(A, i * 16); const t = m.geometry.attributes.iT.array, k = i * 4; t[k] = r; t[k + 1] = g; t[k + 2] = b; t[k + 3] = w; m.count++; }
  // type:車種番号, m:行列, col:[r,g,b], fl:灯火, st:ハンドル角, sp:車輪の回転, near:距離, susp:沈み込み[4]
  add(type, m, col, fl, st = 0, sp = 0, susp = null, ground = null) {
    const c = CARS[type], s = c.s; T.setFromMatrixPosition(m); const d = T.distanceTo(this.cam), k = d < 26 && this.types[type][0].count < 12 ? 0 : d < 58 ? 1 : 3; this.put(this.types[type][k], m, col[0], col[1], col[2], fl); if (d < 85) this.put(this.types[type][2], m, col[0], col[1], col[2], fl);
    if (d < (c.bike || c.box || c.id === 'bus' ? 90 : 58)) { const ws = d < 13 ? this.w[c.wk] : this.wl[c.wk]; if (c.bike) for (const [z, a] of [[s.zf, st], [s.zr, 0]]) { M2.compose(T.set(0, s.wy, z), Q.setFromEuler(E.set(sp, a, 0, 'YXZ')), S.set(s.ww, s.wr, s.wr)).premultiply(m); this.put(ws, M2, 1, 1, 1, 0); } else { let i = 0; for (const z of [s.zf, s.zr]) for (const x of [-1, 1]) { M2.compose(T.set(x * (s.tr + (x > 0 ? 0 : 0)), s.wy + (susp ? susp[i] : 0), z), Q.setFromEuler(E.set(x < 0 ? -sp : sp, (z > 0 ? st : 0) + (x < 0 ? Math.PI : 0), 0, 'YXZ')), S.set(s.ww, s.wr, s.wr)).premultiply(m); this.put(ws, M2, 1, 1, 1, 0); i++; } } S.set(1, 1, 1); }
    if (d < 160) { const e = m.elements, gy = ground === null ? e[13] : ground, up = Math.max(0, e[13] - gy); M2.copy(m); M2.elements[12] = e[12]; M2.elements[13] = gy + .035; M2.elements[14] = e[14]; M2.scale(S.set(s.hw * 2.7, 1, s.len * 1.22)); S.set(1, 1, 1); this.put(this.blob, M2, 0, 0, 0, Math.max(0, 1 - up * .6)); if (fl & 1 && d < 130) { M2.copy(m); M2.elements[13] = gy + .05; M2.multiply(M.makeTranslation(0, 0, s.len / 2 + 7)).scale(S.set(9, 1, 14)); S.set(1, 1, 1); this.put(this.beam, M2, 0, 0, 0, Math.max(0, 1 - up * .5)); } }
  }
  end() { for (const m of this.g.children) { const n = m.count, a = m.instanceMatrix, t = m.geometry.attributes.iT; m.visible = n > 0; if (!n) continue; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; } }
}
