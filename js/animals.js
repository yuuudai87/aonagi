// 動物: 形は自作（体のつくりを数式で組んで網目にしたもの, assets/animals.png）。歩き方は足の着地点から関節を逆算して動かす
import * as THREE from 'three';
import * as L from './layout.js';
import { pair } from './materials.js';
import { layers } from './world3d.js';
import { LAY } from './pipeline.js';
import { bytes, qm, eu } from './people.js';
import { RNG, clamp, lerp, sstep, angDiff, dampAng, hash2, TAU } from './util.js';

const NB = 28, PB = NB * 3, NP = 8, COLS = PB + NP, ROWS = 72, F32 = Float32Array, UN = { uBone: { value: null } };
export const AD = { ok: false }; const SP = {};
export async function loadAnimals(base = './assets/') {
  const raw = await bytes(base + 'animals.png'), dv = new DataView(raw.buffer), len = dv.getUint32(0, true), jl = dv.getUint32(4, true), I = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + jl))), buf = raw.buffer.slice(4 + len), T = { i2: Int16Array, u2: Uint16Array, i1: Int8Array, u1: Uint8Array };
  AD.info = I; AD.get = n => { const e = I.man[n]; return e ? new T[e[0]](buf, e[1], e[2]) : null; };
  for (const k in I.sp) { const s = I.sp[k]; if (!s.j) continue; const J = F32.from(s.j.flat()), n = s.par.length; SP[k] = { k, J, par: s.par, n, kind: n === 28 ? 0 : n === 17 ? 1 : 2 }; const S = SP[k]; if (!S.kind) { S.fh = J[12 * 3 + 1]; S.hh = J[20 * 3 + 1]; S.len = J[12 * 3 + 2] - J[20 * 3 + 2]; S.leg = (S.fh + S.hh) / 2; } else if (S.kind === 1) S.h = J[1]; }
  AD.ok = true;
}

// ---------------------------------------------------------------- 見た目
const VS = /* glsl */`
attribute vec4 aB,aW,aC,iR;uniform highp sampler2D uBone;varying vec3 vP,vN,vL;varying vec4 vC;varying vec2 vU;flat varying ivec2 vR;varying float vD;
vec4 bt(int b,int k,int r){return texelFetch(uBone,ivec2(b*3+k,r),0);}
void main(){int r=int(iR.x+.5);vR=ivec2(r,int(iR.y+.5));vU=uv;vC=aC;vec3 p=position/16000.;vL=p;ivec4 b=ivec4(aB+.5);vec4 x=vec4(0.),y=vec4(0.),z=vec4(0.);for(int i=0;i<4;i++){float w=aW[i];if(w<.002)continue;x+=bt(b[i],0,r)*w;y+=bt(b[i],1,r)*w;z+=bt(b[i],2,r)*w;}
  vec4 q=vec4(p,1.);vP=vec3(dot(x,q),dot(y,q),dot(z,q));vN=normalize(vec3(dot(x.xyz,normal),dot(y.xyz,normal),dot(z.xyz,normal)));vD=distance(vP,cameraPosition);gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;
const FS = /* glsl */`uniform highp sampler2D uBone;varying vec3 vP,vN,vL;varying vec4 vC;varying vec2 vU;flat varying ivec2 vR;varying float vD;vec4 pr(int k){return texelFetch(uBone,ivec2(${PB}+k,vR.x),0);}
float n2(vec2 p){return texture2D(uNoise,p).r;}
void main(){CLIP
  vec4 b=pr(0),s=pr(1),d=pr(2),k=pr(3),ey=pr(4),q5=pr(5);int pt=int(b.w+.5),kd=int(q5.z+.5);float seed=k.w,sc=s.w;vec3 N=normalize(vN),V=normalize(cameraPosition-vP);if(!gl_FrontFacing)N=-N;float hh=clamp(vL.y,0.,2.);
  if(vR.y==1){ // 広げた翼
    float sp=vU.x,ch=vU.y,fly=smoothstep(.40,.52,ch);vec3 al=mix(b.rgb,d.rgb,q5.w*fly);float fr=abs(fract(sp*13.)-.5)*2.;al*=mix(1.,.72+.28*smoothstep(.0,.25,fr),fly);al*=1.-.25*smoothstep(.40,.44,ch)*smoothstep(.48,.44,ch);al=mix(al,d.rgb,smoothstep(.80,.95,sp)*fly*.8);if(N.y<0.)al=mix(al,s.rgb,.55);vec3 c=shade(vP,N,V,al,.75,0.,.95,1.5,vec3(0.));c+=al*uSunCol*sat(-dot(N,uSunDir))*.28*sunShadow(vP,-N);gl_FragColor=vec4(fogged(c,vP),1.);return;}
  if(vU.x>0.){ // 目
    vec2 q=(vU-.5)*2.08;float r=length(q),ty=ey.w,lid=q5.y;vec3 ic=ey.rgb*(1.5-.9*smoothstep(.3,.95,r))*(.8+.4*n2(vec2(atan(q.y,q.x)*.8,r*.3)));float pu=ty<.5?smoothstep(.60,.54,r):ty<1.5?smoothstep(.05,-.05,length(vec2(q.x*mix(4.,1.5,uNight),q.y))-.80):ty<2.5?smoothstep(.05,-.05,max(abs(q.x)*.9,abs(q.y)*2.1)-.52):smoothstep(.52,.46,r);
    vec3 al=mix(ic,vec3(.004),pu);al*=mix(1.,.15,smoothstep(.86,.98,r));if(q.y>1.-lid*2.)al=b.rgb*.5;vec3 c=shade(vP,N,V,al,.3,0.,.9,hh,vec3(0.));
#ifndef LOW
    if(q.y<1.-lid*2.){c+=probe(reflect(-V,N),.05)*(.04+.4*pow(1.-sat(dot(N,V)),4.));c+=(uAmbS+uSunCol*.25+uNight*.3)*smoothstep(.20,.10,length(q-vec2(-.28,.34)));vec3 H=normalize(uSunDir+V);c+=uSunCol*pow(sat(dot(N,H)),400.)*2.;}
#endif
    gl_FragColor=vec4(fogged(c,vP),1.);return;}
  vec3 m=vL/sc;float sec=vC.x,dk=vC.y,ao=vC.z,sk=vC.w,ln=n2(vec2(m.z*1.1+m.x*.7,m.y*1.3)+seed);vec3 al=b.rgb;
  if(pt==1){ // しま
    float leg=smoothstep(.40,.28,m.y),v=mix(sin(m.z*38.+ln*7.+abs(m.x)*8.),sin(m.y*44.+ln*3.),leg);v=mix(v,sin(m.x*62.+ln*2.),smoothstep(.40,.48,m.z)*smoothstep(.70,.80,m.y));al=mix(al,d.rgb,smoothstep(.15,.75,v)*(1.-sec)*.72);al=mix(al,d.rgb,smoothstep(.03,.01,abs(m.x))*step(m.z,.3)*step(.5,m.y)*.5);}
  else if(pt==2){float a=n2(m.zy*.34+seed),c2=n2(m.zy*.31+m.x*.4+seed*2.3+.4);al=mix(s.rgb,b.rgb,smoothstep(.50,.53,a));al=mix(al,d.rgb,smoothstep(.55,.58,c2));al=mix(al,s.rgb,smoothstep(.3,.6,sec));}
  else if(pt==3){vec2 g=vec2(m.z*9.+m.x*2.,atan(m.y-.62,abs(m.x))*7.);vec2 i=floor(g);vec3 h=hash3(i+seed);float r=length(fract(g)-.5-(h.xy-.5)*.4);al=mix(al,s.rgb,smoothstep(.24,.15,r)*smoothstep(.55,.66,m.y)*(1.-dk)*step(m.z,.42)*.85);}
  else if(pt==4){float a=atan(m.y-.55,abs(m.x));al=mix(al,s.rgb,smoothstep(.1,.6,sin(a*11.+ln))*step(m.z,.55)*smoothstep(.45,.55,m.y));}
  else if(pt==5){float a=n2(m.zy*.44+m.x*.13+seed);al=mix(b.rgb,d.rgb,smoothstep(.495,.51,a)*(1.-smoothstep(.4,.6,sec)));}
  else if(pt==6)sec=smoothstep(.10,.30,sec+smoothstep(.04,.0,abs(m.x)-.03*smoothstep(1.0,.7,m.y))*step(.45,m.z)*.6);
  else if(pt==7){float f=smoothstep(.55,.62,m.z)+smoothstep(.22,.12,m.y)+smoothstep(-.45,-.62,m.z)+smoothstep(1.02,1.10,m.y);al=mix(al,d.rgb,min(1.,f)*.85);}
  else if(pt==8){float a=n2(m.zy*.55+m.x*.3+seed),c2=n2(m.zy*.6+seed*3.1);al=mix(s.rgb,b.rgb,smoothstep(.49,.51,a));al=mix(al,d.rgb,smoothstep(.60,.62,c2));vec2 g=vec2(m.z*17.,m.y*22.);g.x+=mod(floor(g.y),2.)*.5;al*=.82+.25*smoothstep(.55,.2,length(fract(g)-.5));}
  if(pt!=2&&pt!=8){vec3 sc2=s.rgb;if(pt==9){float nv=dot(N,V);sc2=mix(vec3(.05,.22,.10),vec3(.24,.06,.22),smoothstep(.3,.8,nv+ln*.4))*1.1;}al=mix(al,sc2,sec);}
  al=mix(al,d.rgb,pt==1||pt==2||pt==5||pt==6?0.:dk);al=mix(al,mix(k.rgb,d.rgb,dk),sk);if((pt==1||pt==2||pt==5||pt==6)&&dk>.5)al=mix(al,vec3(.02),sk);
#ifdef LOW
  gl_FragColor=vec4(fogged(shade(vP,N,V,al,.9,0.,ao,hh,vec3(0.)),vP),1.);
#else
  float fur=(1.-sk)*(kd==2?0.:1.),nr=smoothstep(9.,1.2,vD);bool lg=kd==0&&m.y<.42&&m.z<.6;vec2 fu=lg?vec2(m.y,m.x+m.z+.37):vec2(m.z+m.y*.22,m.y+m.x*.83);if(kd==1)fu=vec2(m.z*1.6,m.y+m.x);float f1=texture2D(uNoise,fu*vec2(.31,2.9)+seed).r,f2=texture2D(uNoise,fu*vec2(.83,7.7)+seed*3.+.3).g,fh=(f1*.62+f2*.38-.5)*2.;al*=1.+fh*.50*fur*nr;
  if(fur>.1&&nr>.05){float h=fh*.0060*sc*nr;vec3 px=dFdx(vP),py=dFdy(vP),r1=cross(py,N),r2=cross(N,px);float dt=dot(px,r1);vec3 gd=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2);N=normalize(abs(dt)*N-gd*fur);}
  float nv=sat(dot(N,V)),wet=kd==2?1.:0.;vec3 c=shade(vP,N,V,al,mix(mix(.92,.42,sk),.14,wet),0.,ao,hh,vec3(0.));float fz=pow(1.-nv,2.6)*fur;float sh=sunShadow(vP,normalize(N+uSunDir));c+=(al*.8+.035)*fz*(uAmbS*.55+uSunCol*.16*sh*sat(dot(N,uSunDir)*.5+.5))*ao;float bk=pow(sat(dot(-V,uSunDir)*.5+.5),4.);c+=(al+.03)*uSunCol*bk*fz*sh*.6;c+=al*(uAmbS*.10)*ao;gl_FragColor=vec4(fogged(c,vP),1.);
#endif
}`;
const FUR = pair(VS, FS, { uniforms: UN, side: THREE.DoubleSide }), DEP = new THREE.ShaderMaterial({ uniforms: UN, vertexShader: VS, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', side: THREE.DoubleSide, colorWrite: false });
const C = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
// 毛色: [地, 第2, 暗い色, 地肌, 目, 目の形(0丸い 1たて長 2横長 3小さい), 柄]
export const COATS = {
  cat: [['茶トラ', '#c98a4a', '#f1e6d2', '#8a4a1c', '#d79a90', '#b98a24', 1, 1], ['キジトラ', '#8c7a60', '#d9ccb4', '#2e2620', '#b0766c', '#8aa03a', 1, 1], ['サバトラ', '#9a9c9c', '#eeeeea', '#33363a', '#c98f88', '#9aa648', 1, 1], ['黒猫', '#23201f', '#23201f', '#0e0d0d', '#2a2424', '#c8a028', 1, 0], ['白猫', '#f0ece4', '#f6f3ee', '#cfc7bc', '#e3a49c', '#5a9cc0', 1, 0], ['三毛', '#c67a34', '#f2ede4', '#25201d', '#dc9c92', '#b89a30', 1, 2], ['ハチワレ', '#25262a', '#f3f1ec', '#101114', '#d89a92', '#a8a838', 1, 6], ['シャム風', '#dccdb4', '#e8dcc8', '#4a3528', '#4a3a34', '#4a90cc', 1, 7]],
  shiba: [['赤柴', '#c5803f', '#f2e6d2', '#161311', '#191615', '#3a2212', 0, 0], ['黒柴', '#2b2725', '#e6cfa8', '#12100f', '#151313', '#38220f', 0, 0], ['胡麻柴', '#8d6a48', '#eee0c8', '#1a1614', '#191615', '#38220f', 0, 0], ['白柴', '#ece0cc', '#f8f2e6', '#1f1b19', '#2a2422', '#3a2412', 0, 0]],
  retriever: [['ゴールデン', '#cf9e62', '#ead0a2', '#1b1614', '#1c1816', '#3a2210', 0, 0], ['黒いラブ', '#201e1d', '#282523', '#0d0c0c', '#141212', '#4a2c14', 0, 0], ['イエロー', '#e3cfa6', '#f0e2c4', '#2a211c', '#2a211c', '#3a2412', 0, 0], ['チョコ', '#5c3a26', '#6b4530', '#2a1810', '#3a241a', '#6a4018', 0, 0]],
  tanuki: [['タヌキ', '#8a7762', '#c4b397', '#241e1a', '#1c1917', '#2c1c10', 0, 0]], fox: [['キツネ', '#c8743a', '#f3ead9', '#1e1815', '#1a1715', '#b5832a', 1, 0]],
  deer: [['夏毛のシカ', '#a9693c', '#f0e4cf', '#2c211b', '#1e1a18', '#2a1a10', 2, 3], ['冬毛のシカ', '#75614e', '#e9e0d0', '#2c231e', '#1e1a18', '#2a1a10', 2, 0]], cow: [['ホルスタイン', '#f1ece2', '#f5f2ea', '#1b1917', '#d6a39a', '#2a1c12', 2, 5], ['ジャージー', '#a3764a', '#d8bf9a', '#33261c', '#4a3a32', '#2a1c12', 2, 0]],
  boar: [['イノシシ', '#54463a', '#8d7a63', '#221c18', '#6b5850', '#3a2616', 0, 0], ['うりぼう', '#7c5836', '#d9bb84', '#3a281a', '#6a5046', '#2a1a10', 0, 4]], monkey: [['ニホンザル', '#8f8069', '#b5a68c', '#5a3a30', '#cc7a64', '#7a4a1c', 0, 0]],
  pigeon: [['ハト', '#8e949c', '#7f8a92', '#2c2f36', '#b0584a', '#c0582a', 3, 9], ['白いハト', '#eceae4', '#f2f0ec', '#b9b6b0', '#c4695a', '#b05a30', 3, 0], ['茶のハト', '#9a7c68', '#a88c78', '#4c382e', '#b0584a', '#c0582a', 3, 9]], crow: [['カラス', '#17181c', '#1d1f26', '#0b0b0e', '#101012', '#1c130c', 0, 0]], gull: [['カモメ', '#a7afb8', '#f5f5f2', '#2a2d32', '#d8a13a', '#d9c26a', 3, 0]], sparrow: [['スズメ', '#8a5e3c', '#e6dccb', '#2a1f18', '#4a3a30', '#1a110b', 0, 0]], kite: [['トビ', '#7a5a3e', '#a58763', '#36281e', '#8a7a58', '#6a4a22', 0, 0]], heron: [['アオサギ', '#98a2ac', '#eef0ee', '#2a3038', '#c9a24a', '#e0c040', 3, 0], ['シラサギ', '#f3f3f0', '#f8f8f6', '#e4e4e0', '#2c2c2c', '#e0c040', 3, 0]], duck: [['マガモ', '#a09a90', '#f0eee8', '#1f5a3c', '#d9a238', '#1a120c', 0, 0], ['カルガモ', '#7c6650', '#d3c4a8', '#4a3a2c', '#3c3630', '#1a120c', 0, 0], ['白鳥', '#f6f6f3', '#fafaf8', '#f0f0ec', '#d99a34', '#120d0a', 0, 0]],
  dolphin: [['イルカ', '#5f7078', '#c3cdd0', '#39474e', '#39474e', '#120e0c', 0, 0]], koi: [['紅白', '#d6502a', '#f4efe6', '#d6502a', '#e0b8a0', '#0e0a08', 0, 8], ['三色', '#d8542c', '#f4efe6', '#1c1a1a', '#e0b8a0', '#0e0a08', 0, 8], ['山吹', '#dba62c', '#e8bc4c', '#c08a20', '#e0b070', '#0e0a08', 0, 8]]
};
const WINGD = { gull: 0, pigeon: .5, crow: .5, sparrow: .7, kite: .45, heron: .9, duck: .35 };

// ---------------------------------------------------------------- 姿勢
const Q = new F32(NB * 4), PP = new F32(NB * 3), t0 = new F32(4), t1 = new F32(4);
const put = (b, q) => { Q[b * 4] = q[0]; Q[b * 4 + 1] = q[1]; Q[b * 4 + 2] = q[2]; Q[b * 4 + 3] = q[3]; }, rx = (b, a) => { const i = b * 4; Q[i] = Math.sin(a / 2); Q[i + 1] = Q[i + 2] = 0; Q[i + 3] = Math.cos(a / 2); };
const child = (b, p, x, y, z) => { eu(t0, 0, x, y, z); qm(Q, b * 4, Q, p * 4, t0, 0); };
const place = (J, b, p) => { const o = b * 3, q = p * 3, i = p * 4, X = J[o] - J[q], Y = J[o + 1] - J[q + 1], Z = J[o + 2] - J[q + 2], x = Q[i], y = Q[i + 1], z = Q[i + 2], w = Q[i + 3], tx = 2 * (y * Z - z * Y), ty = 2 * (z * X - x * Z), tz = 2 * (x * Y - y * X); PP[o] = PP[q] + X + w * tx + y * tz - z * ty; PP[o + 1] = PP[q + 1] + Y + w * ty + z * tx - x * tz; PP[o + 2] = PP[q + 2] + Z + w * tz + x * ty - y * tx; };
// 姿勢の変数: 0高さ 1前後 2骨盤 3背 4胸 5首 6頭 7頭の向き 8頭の傾き 9口 10耳 11尾の高さ 12尾の向き 13尾の丸まり 14横の傾き 15体の曲がり 16目を閉じる / 17.. 足4本 x (前後, 高さ, 足首の角度)
const NV = 17 + 12, zero = () => new F32(NV);
function ik(S, bA, bB, bC, bD, tz, ty, psi, sg, kn) { // 付け根bA→ひじbB→手首bC→つま先bD
  const J = S.J, a = bA * 3, b = bB * 3, c = bC * 3, d = bD * 3, cs = Math.cos(psi), sn = Math.sin(psi), oy = J[c + 1] - J[d + 1], oz = J[c + 2] - J[d + 2], wy = J[d + 1] + ty + oy * cs - oz * sn, wz = J[d + 2] + tz + oy * sn + oz * cs;
  const ay = J[b + 1] - J[a + 1], az = J[b + 2] - J[a + 2], by = J[c + 1] - J[b + 1], bz = J[c + 2] - J[b + 2], l1 = Math.hypot(ay, az), l2 = Math.hypot(by, bz); let dy = wy - PP[a + 1], dz = wz - PP[a + 2], D = Math.hypot(dy, dz); const mx = (l1 + l2) * .998, mn = Math.abs(l1 - l2) * 1.05 + .001, D2 = clamp(D, mn, mx), ad = Math.atan2(dz, -dy), al = Math.acos(clamp((l1 * l1 + D2 * D2 - l2 * l2) / (2 * l1 * D2), -1, 1)), u = ad + kn * al, r1 = -(u - Math.atan2(az, -ay)); rx(bA, r1); const ey = PP[a + 1] - Math.cos(u) * l1, ez = PP[a + 2] + Math.sin(u) * l1, k = D2 / (D || 1), v = Math.atan2(PP[a + 2] + dz * k - ez, -(PP[a + 1] + dy * k - ey)); rx(bB, -(v - Math.atan2(bz, -by))); rx(bC, psi); rx(bD, 0); place(J, bB, bA); place(J, bC, bB); place(J, bD, bC);
}
const GAIT = { walk: [[.5, .0, .75, .25], .64], trot: [[.0, .5, .5, .0], .48], run: [[.52, .60, .0, .09], .30] }; // 前左 前右 後左 後右 の順番と、足が着いている割合
class Animal {
  constructor(k, coat = 0, sc = 1, r = Math.random) { this.S = SP[k]; this.k = k; this.sc = sc; this.coat = coat; const c = COATS[k][coat % COATS[k].length]; this.name = c[0]; this.pal = [C(c[1]), C(c[2]), C(c[3]), C(c[4]), C(c[5])]; this.pt = c[7]; this.et = c[6]; this.seed = r(); this.m = new THREE.Matrix4(); this.g = r(); this.cur = zero(); this.tgt = zero(); this.x = this.y = this.z = this.yaw = this.v = 0; this.st = 'stand'; this.t = r() * 5; this.pit = 0; this.bl = 2; this.first = true; this.wg = 0; this.fl = 0; this.ph = r() * 9; this.lkx = 0; }
  pose(dt, T) { this.S.kind === 0 ? this.quad(dt, T) : this.S.kind === 1 ? this.bird(dt, T) : this.fish(dt, T); }
  quad(dt, T) {
    const S = this.S, V = this.tgt.fill(0), st = this.st, v = this.v / this.sc, H = S.hh, F = S.fh, cat = this.k === 'cat', dog = this.k === 'shiba' || this.k === 'retriever', big = S.leg > .6, t = this.t += dt, ph = this.ph, s = Math.sin; let k = 7, kf = 9;
    V[0] = s(t * 2 + ph) * .004 * H; V[10] = s(t * .7 + ph) * .1; V[7] = this.lkx; V[11] = cat ? -.25 : 0; V[13] = cat ? -.12 : 0; const foot = (i, z, y, p) => { V[17 + i * 3] = z; V[18 + i * 3] = y; V[19 + i * 3] = p; };
    if (v > .06) { // 歩く・走る
      const fr = v / Math.sqrt(9.8 * S.leg), g = fr < .52 ? GAIT.walk : fr < 1.15 ? GAIT.trot : GAIT.run, du = g[1], stride = S.leg * (g === GAIT.run ? 2.6 + 1.25 * fr : 1.25 + 1.55 * fr), am = stride * du / 2; this.g = (this.g + dt * v / stride) % 1; const lift = S.leg * (g === GAIT.run ? .30 : .17), G = this.g; k = 14; kf = 60;
      for (let i = 0; i < 4; i++) { const p = (G + g[0][i]) % 1; if (p < du) foot(i, lerp(am, -am, p / du), 0, sstep(.7, 1, p / du) * .45); else { const u = (p - du) / (1 - du), e = u * u * (3 - 2 * u); foot(i, lerp(-am, am, e), Math.sin(Math.PI * u) * lift, .45 * (1 - u) + Math.sin(Math.PI * Math.min(1, u * 1.15)) * (i < 2 ? 1.0 : .55)); } }
      if (g === GAIT.run) { const w = s(G * TAU); V[0] = -.04 * H + s(G * TAU + 1.2) * .07 * H; V[2] = w * .20; V[3] = -w * .22; V[4] = -w * .10; V[5] = .15 + w * .10; V[6] = .05; V[11] += -.2; V[10] = .6; } else { V[0] = -.02 * H + s(G * TAU * 2) * .014 * H; V[14] = s(G * TAU) * .035; V[15] = s(G * TAU) * .05; V[5] = s(G * TAU * 2) * .03; V[12] = s(G * TAU) * .12; } if (st === 'sniff') { V[5] = .75; V[6] = .35; } if (st === 'happy') V[11] = cat ? -1.15 : 0;
    } else if (st === 'sit' || st === 'groom' || st === 'scratch') { V[0] = -.56 * H; V[2] = -.62; V[3] = .16; V[4] = .16; V[5] = -.12; V[6] = .02; V[1] = .02 * H; const cz = .06 * F; foot(0, cz, 0, 0); foot(1, cz, 0, 0); foot(2, .42 * H, 0, -1.12); foot(3, .42 * H, 0, -1.12); V[11] = cat ? .9 : .5; V[13] = cat ? .35 : .1; V[12] = cat ? .5 + s(t * .8) * .25 : dog ? s(t * 9) * .25 * (this.happy || 0) : 0; if (st === 'groom') { const l = s(t * 7) * .5 + .5; foot(0, .42 * F, .62 * F, 1.5); V[5] = .55; V[6] = .55 + l * .25; V[9] = l * .2; V[16] = .8; } if (st === 'scratch') { foot(2, .75 * H, .62 * H + s(t * 38) * .06 * H, .8); V[8] = .5; V[5] = .2; V[14] = .12; } if (this.S.k === 'monkey') { V[2] = -1.05; V[3] = .25; V[4] = .25; V[0] = -.62 * H; V[5] = .25; foot(0, .2 * F, .24 * F, -1.0); foot(1, .2 * F, .24 * F, -1.0); } }
    else if (st === 'loaf' || st === 'sleep') { V[0] = -.60 * H; V[1] = 0; V[4] = -.03; foot(0, .30 * F, 0, -1.25); foot(1, .30 * F, 0, -1.25); foot(2, .40 * H, 0, -1.12); foot(3, .40 * H, 0, -1.12); V[11] = .55; V[12] = .7; V[13] = .3; if (st === 'sleep') { V[5] = .62; V[6] = .30; V[16] = 1; V[0] += s(t * 1.4) * .012 * H; } else V[16] = cat ? .35 + .35 * s(t * .3 + ph) : 0; k = 4; kf = 4; }
    else if (st === 'eat') { const c = s(t * 6) * .5 + .5; V[5] = big ? 1.55 : 1.0; V[6] = big ? .55 : .75; V[4] = big ? .10 : .22; V[0] = big ? -.03 * H : -.10 * H; V[9] = c * .18; foot(0, .12 * F, 0, 0); foot(1, -.05 * F, 0, 0); V[7] = s(t * .5 + ph) * .2; k = 3; }
    else if (st === 'sniff') { V[5] = .85; V[6] = .55; V[4] = .12; V[0] = -.04 * H; V[7] = s(t * 1.7) * .3; V[12] = s(t * 5) * .3; }
    else if (st === 'alert') { V[5] = -.22; V[6] = -.05; V[10] = -.25; V[11] += -.1; k = 16; }
    else if (st === 'stretch') { V[2] = .42; V[4] = .10; V[5] = -.75; V[0] = -.02 * H; foot(0, .62 * F, 0, -.9); foot(1, .62 * F, 0, -.9); V[9] = .3; V[11] = -.8; V[12] = dog ? s(t * 11) * .6 : 0; k = 5; }
    else if (st === 'rub') { V[14] = .16 * s(t * 2.4); V[15] = .25 * s(t * 2.4); V[8] = .35 * s(t * 2.4); V[11] = -1.2; V[13] = -.18; V[16] = .7; V[5] = -.1; }
    else if (st === 'soak') { V[0] = -.70 * H; V[2] = -1.0; V[3] = .2; V[4] = .25; V[5] = .3; V[16] = .6 + .4 * s(t * .4 + ph); foot(0, .2 * F, .2 * F, -1); foot(1, .2 * F, .2 * F, -1); foot(2, .5 * H, 0, -1.1); foot(3, .5 * H, 0, -1.1); }
    if (dog && st !== 'sleep') V[12] += s(t * 12) * .45 * (this.happy || 0); if (this.voice > 0) { this.voice -= dt; V[9] = Math.max(V[9], .5 * Math.abs(s(this.voice * 14))); } this.bl -= dt; if (this.bl < 0) this.bl = 2 + Math.random() * 4; if (this.bl < .12) V[16] = 1;
    const U = this.cur, a = this.first ? 1 : 1 - Math.exp(-k * dt), b = this.first ? 1 : 1 - Math.exp(-kf * dt); this.first = false; for (let i = 0; i < 17; i++) U[i] += (V[i] - U[i]) * a; for (let i = 17; i < NV; i++) U[i] += (V[i] - U[i]) * b;
  }
  bird(dt, T) { // 変数: 0高さ 1体の傾き 2首 3頭 4頭の向き 5口 6尾 7左足 8右足 9足をたたむ 10翼の出具合 11横の傾き 12頭の前後
    const V = this.tgt.fill(0), s = Math.sin, t = this.t += dt, st = this.st, ph = this.ph; let k = 12;
    if (st === 'fly' || st === 'glide') { V[1] = this.k === 'heron' ? .42 : .34 - clamp(this.vy * .06, -.4, .4); V[3] = -.1; V[9] = 1; V[10] = 1; V[2] = this.k === 'heron' ? -.35 : .25; V[11] = this.bank || 0; const f = this.fq || 5; this.wg += dt * (st === 'glide' ? 1.2 : f) * TAU; this.wa = lerp(this.wa ?? .9, st === 'glide' ? .06 : .85, 1 - Math.exp(-dt * 5)); V[0] = -s(this.wg) * .03 * this.wa; k = 9; }
    else if (this.v > .03) { this.g = (this.g + dt * this.v / (this.S.h * 1.1)) % 1; const w = s(this.g * TAU); V[7] = w * .55; V[8] = -w * .55; V[12] = (((this.g * 2) % 1) < .5 ? 1 : -1) * .35; if (this.k === 'sparrow') { V[0] = Math.abs(s(this.g * TAU)) * .03; V[7] = V[8] = w * .3; V[12] = 0; } }
    else if (st === 'peck') { const w = Math.pow(Math.max(0, s(t * 5 + ph)), .6); V[1] = .55; V[2] = .9 + w * .45; V[3] = .55 + w * .3; } else if (st === 'preen') { V[4] = 1.9; V[2] = .5; V[3] = .5 + s(t * 11) * .12; } else if (st === 'swim') { V[0] = -this.S.J[1] * .55 + s(t * 1.6 + ph) * .008; V[9] = .7; } else { V[4] = this.lkx + (hash2(Math.floor(t * 1.1 + ph * 3), 3) - .5) * 1.3; V[3] = (hash2(Math.floor(t * .7 + ph), 8) - .5) * .3; k = 18; } if (this.voice > 0) { this.voice -= dt; V[5] = .4 * Math.abs(s(this.voice * 16)); V[3] = -.25; V[1] = .15; }
    const U = this.cur, a = this.first ? 1 : 1 - Math.exp(-k * dt); this.first = false; for (let i = 0; i < 17; i++) U[i] += (V[i] - U[i]) * a; this.fl = U[10];
  }
  fish(dt) { this.t += dt * (1 + this.v * (this.k === 'koi' ? 3 : .35)); }
  write(D, row) {
    const S = this.S, J = S.J, U = this.cur, n = S.n, par = S.par, m = this.m.elements, sc = this.sc;
    if (S.kind === 0) {
      PP[0] = J[0]; PP[1] = J[1] + U[0]; PP[2] = J[2] + U[1]; eu(Q, 0, U[2], -U[15] * .6, U[14]); eu(Q, 4, U[2] + U[3], 0, U[14] * .8); eu(Q, 8, U[2] + U[3] + U[4], U[15] * .8, U[14] * .5); place(J, 1, 0); place(J, 2, 1); const bp = U[2] + U[3] + U[4]; eu(Q, 12, bp * .45 + U[5], U[7] * .45 + U[15], U[8] * .4); eu(Q, 16, U[6], U[7] + U[15], U[8]); place(J, 3, 2); place(J, 4, 3); child(5, 4, U[9], 0, 0); child(6, 4, U[10], 0, 0); child(7, 4, U[10], 0, 0); place(J, 5, 4); place(J, 6, 4); place(J, 7, 4);
      child(8, 0, U[11], U[12] * .5, 0); place(J, 8, 0); for (let i = 9; i < 12; i++) { child(i, i - 1, U[13], U[12] * .55, 0); place(J, i, i - 1); }
      for (let i = 0; i < 4; i++) { const b = 12 + i * 4, p = i < 2 ? 2 : 0, o = 17 + i * 3; place(J, b, p); ik(S, b, b + 1, b + 2, b + 3, U[o], U[o + 1], U[o + 2], 1, i < 2 ? -1 : 1); }
    } else if (S.kind === 1) {
      PP[0] = J[0]; PP[1] = J[1] + U[0]; PP[2] = J[2]; eu(Q, 0, U[1], 0, U[11]); eu(Q, 4, U[2] - U[12] * .45, U[4] * .4, 0); eu(Q, 8, U[3] + (this.fl > .5 ? U[1] * .2 : 0), U[4], 0); place(J, 1, 0); place(J, 2, 1); child(3, 2, U[5], 0, 0); place(J, 3, 2); child(4, 0, U[6], 0, 0); place(J, 4, 0); const w = this.wg, A = this.wa || 0; for (const [b, q] of [[5, 1], [8, -1]]) { child(b, 0, -.12, q * -.06, q * (.10 + Math.sin(w) * .62 * A)); place(J, b, 0); child(b + 1, b, .05, q * .10, q * (-.10 + Math.sin(w - .7) * .42 * A)); place(J, b + 1, b); child(b + 2, b + 1, 0, q * (.12 + .3 * A * Math.max(0, Math.cos(w))), q * (-.02 + Math.sin(w - 1.3) * .38 * A)); place(J, b + 2, b + 1); }
      for (const [b, a] of [[11, U[7]], [14, U[8]]]) { const tk = U[9]; place(J, b, 0); rx(b, a + tk * 1.25); place(J, b + 1, b); rx(b + 1, a * .7 + tk * (this.k === 'heron' ? 1.35 : .3) + Math.max(0, a) * .5); place(J, b + 2, b + 1); rx(b + 2, tk * 1.2 + Math.max(0, a) * .8); }
    } else { const dol = this.k === 'dolphin', t = this.t * (dol ? 5 : 4) + this.ph, A = (dol ? .10 : .16) * clamp(.4 + this.v, 0, dol ? 1.5 : 1.2); PP[0] = J[0]; PP[1] = J[1]; PP[2] = J[2]; const f = (b, a) => dol ? eu(Q, b * 4, a, 0, 0) : eu(Q, b * 4, 0, a, 0); f(0, 0); f(1, Math.sin(t + .8) * A * .4); place(J, 1, 0); for (let i = 2, q = 0; i < 6; i++) { q += Math.sin(t - i * .75) * A * (.6 + i * .28); f(i, q); place(J, i, par[i]); } }
    let o = row * COLS * 4; for (let b = 0; b < n; b++) { const i = b * 4, x = Q[i], y = Q[i + 1], z = Q[i + 2], w = Q[i + 3], r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y - z * w), r2 = 2 * (x * z + y * w), r3 = 2 * (x * y + z * w), r4 = 1 - 2 * (x * x + z * z), r5 = 2 * (y * z - x * w), r6 = 2 * (x * z - y * w), r7 = 2 * (y * z + x * w), r8 = 1 - 2 * (x * x + y * y), a = J[b * 3], c = J[b * 3 + 1], e = J[b * 3 + 2], tx = PP[b * 3] - r0 * a - r1 * c - r2 * e, ty = PP[b * 3 + 1] - r3 * a - r4 * c - r5 * e, tz = PP[b * 3 + 2] - r6 * a - r7 * c - r8 * e, R = [r0, r3, r6, r1, r4, r7, r2, r5, r8, tx, ty, tz]; for (let c2 = 0; c2 < 4; c2++) { const X = R[c2 * 3], Y = R[c2 * 3 + 1], Z = R[c2 * 3 + 2], h = c2 === 3 ? 1 : 0; D[o + c2] = (m[0] * X + m[4] * Y + m[8] * Z) * sc + h * m[12]; D[o + 4 + c2] = (m[1] * X + m[5] * Y + m[9] * Z) * sc + h * m[13]; D[o + 8 + c2] = (m[2] * X + m[6] * Y + m[10] * Z) * sc + h * m[14]; } o += 12; }
    o = (row * COLS + PB) * 4; const P = this.pal, W = (i, a, w) => { D[o + i * 4] = a[0]; D[o + i * 4 + 1] = a[1]; D[o + i * 4 + 2] = a[2]; D[o + i * 4 + 3] = w; }; const u = S.kind === 0 ? S.hh * 1.35 : S.kind === 1 ? S.h * 1.5 : this.k === 'dolphin' ? 1 : .3; W(0, P[0], this.pt); W(1, P[1], u); W(2, P[2], 0); W(3, P[3], this.seed); W(4, P[4], this.et); W(5, [sc, U[16] * (S.kind ? 0 : 1), S.kind], WINGD[this.k] ?? .4);
  }
}

// ---------------------------------------------------------------- 描く
class AnimalSet {
  constructor(scene, pipe) { this.D = new F32(COLS * ROWS * 4); this.tex = new THREE.DataTexture(this.D, COLS, ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true; UN.uBone.value = this.tex; for (const m of [FUR, FUR.userData.low, DEP]) m.uniforms.uBone.value = this.tex; this.g = new THREE.Group(); this.g.matrixAutoUpdate = false; scene.add(this.g); this.pipe = pipe; this.mesh = new Map(); this.at = new Map(); this.on = []; this.n = 0; }
  get(key, lod, lay) {
    const id = key + lod + lay; let m = this.mesh.get(id); if (m) return m; const P = AD.info.sp[key]; let a = this.at.get(key); if (!a) { const n = P.n, pad = (s, T) => { const A = AD.get(key + s), o = new T(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = A[i * 3]; o[i * 4 + 1] = A[i * 3 + 1]; o[i * 4 + 2] = A[i * 3 + 2]; } return o; }; a = { position: new THREE.BufferAttribute(pad('.p', Int16Array), 4), normal: new THREE.BufferAttribute(pad('.n', Int8Array), 4, true), uv: new THREE.BufferAttribute(AD.get(key + '.u'), 2, true), aB: new THREE.BufferAttribute(AD.get(key + '.b'), 4), aW: new THREE.BufferAttribute(AD.get(key + '.w'), 4, true), aC: new THREE.BufferAttribute(AD.get(key + '.c'), 4, true) }; this.at.set(key, a); }
    const g = new THREE.InstancedBufferGeometry(); for (const k in a) g.setAttribute(k, a[k]); g.setIndex(new THREE.BufferAttribute(AD.get(key + '.i' + Math.min(lod, P.lod - 1)), 1)); const r = new THREE.InstancedBufferAttribute(new F32(ROWS * 4), 4); r.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iR', r); g.instanceCount = 0; m = new THREE.Mesh(g, FUR); m.frustumCulled = false; m.matrixAutoUpdate = false; layers(m, { depth: DEP, sh0: 1 }); m.layers.set(lay); if (lay === LAY.SH0) { m.userData.depth = DEP; m.userData.low = null; } else m.userData.depth = null; this.g.add(m); this.pipe.register(m); this.mesh.set(id, m); m.visible = false; return m;
  }
  begin() { this.n = 0; for (const m of this.on) { m.geometry.instanceCount = 0; m.visible = false; } this.on.length = 0; }
  put(key, lod, lay, r, w) { const m = this.get(key, lod, lay), g = m.geometry, i = g.instanceCount; if (i >= ROWS) return; if (!i) { this.on.push(m); m.visible = true; } const A = g.attributes.iR.array; A[i * 4] = r; A[i * 4 + 1] = w || 0; g.instanceCount = i + 1; }
  add(a, d) { if (this.n >= ROWS) return; const r = this.n++; a.write(this.D, r); const z = a.sc * (a.S.kind === 1 ? a.S.h * 2.2 : a.S.kind ? 1.2 : a.S.leg * 2.4), e = d / Math.max(.25, z), l = e < 4.5 ? 0 : e < 17 ? 1 : 2, k = a.k; this.put(k, l, LAY.MAIN, r); if (a.ant) this.put('antler', l, LAY.MAIN, r); if (a.fl > .15) this.put(k + '.w', 0, LAY.MAIN, r, 1); if (d < 32) { this.put(k, d < 9 && z > .3 ? 1 : 2, LAY.SH0, r); if (a.fl > .15) this.put(k + '.w', 0, LAY.SH0, r, 1); } if (d < 26) this.put(k, 2, LAY.REFL, r); }
  end() { if (!this.n) return; this.tex.needsUpdate = true; for (const m of this.on) { const a = m.geometry.attributes.iR; a.clearUpdateRanges(); a.addUpdateRange(0, m.geometry.instanceCount * 4); a.needsUpdate = true; } }
}
export { Animal, AnimalSet, SP };
