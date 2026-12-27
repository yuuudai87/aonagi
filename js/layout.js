// 青凪島の設計図。道路・街区・建物・小物の位置をすべて同じ種から作る（全員同じ街になる）
import { RNG, clamp, lerp, sstep, noise2, fbm, makeSpline, hash2, TAU } from './util.js';

export const SEA = -1.6;
export const CITY = { x0: -434, x1: 444, z0: -304, z1: 304 };
export const PORT = { x0: 60, x1: 444, z0: 304, z1: 420 };
const R = (p, hw, l, med = 0) => ({ p, hw, l, med });
// 南北の通り（x座標）と東西の通り（z座標）。hw=車道の半幅, l=片側車線数, med=中央分離帯の半幅
export const NS = [R(-420, 7, 1), R(-310, 7, 1), R(-200, 9, 2), R(-95, 7, 1), R(0, 13, 2, 1.7), R(105, 7, 1), R(210, 9, 2), R(320, 7, 1), R(430, 7, 1)];
export const EW = [R(-290, 7, 1), R(-200, 7, 1), R(-100, 9, 2), R(0, 13, 2, 1.7), R(100, 7, 1), R(190, 9, 2), R(290, 9, 2)];
export const laneOff = (r, i) => r.med ? 3.6 + i * 3.4 : 1.9 + i * 3.4;
// 区画の種類: R住宅 M雑居 T高層 P公園 O横丁 K縁日広場 H宿 W倉庫
const ZONES = [
  'RRMRRMRR',
  'RRMMMMMR',
  'OOTTTTMR',
  'OOTPTTMW',
  'OOMTTHMW',
  'OKMMHMWW'];
export const ZONE_NAMES = { R: '山手', M: '鏡町', T: '鏡町中央', P: '中央公園', O: '潮見横丁', K: '縁日広場', H: '海岸通り', W: '第七埠頭' };
export const zoneAt = (x, z) => {
  if (z < -365) return '霧見峠';
  if (z > 304) return x > 60 && x < 444 && z < 430 ? '第七埠頭' : z > 430 || x > 444 ? '青凪湾' : '白波ビーチ';
  if (x < -434 || x > 444) return '湾岸緑道';
  for (let i = 0; i < 8; i++) if (x < NS[i + 1].p || i === 7) for (let j = 0; j < 6; j++) if (z < EW[j + 1].p || j === 5) return ZONE_NAMES[ZONES[j][i]];
  return '';
};

// ---- 曲線の道路 ----------------------------------------------------------
const E = 10;
const expPts = [[-500, E, -100], [-500, E, -240], [-486, E, -308], [-440, E, -346], [-368, E, -352], [-200, E, -352], [0, E, -352], [200, E, -352], [368, E, -352], [440, E, -346], [486, E, -308], [500, E, -240], [500, E, -100], [500, E, 50], [500, E, 200], [497, 11, 300], [480, 14, 390], [438, 19, 470], [368, 24, 535], [270, 28, 585], [140, 30.5, 613], [0, 31.5, 621], [-140, 30.5, 613], [-270, 28, 585], [-368, 24, 535], [-438, 19, 470], [-480, 14, 390], [-497, 11, 300], [-500, E, 200], [-500, E, 50]];
const tougePts = [[0, 0, -300], [0, .3, -340], [10, 3, -378], [46, 8, -410], [98, 13, -424], [152, 19, -424], [190, 25, -452], [180, 31, -492], [134, 37, -508], [82, 43, -506], [40, 49, -526], [28, 55, -562], [58, 61, -594], [112, 67, -602], [160, 73, -592], [200, 79, -616], [205, 85, -660], [168, 91, -690], [112, 96, -690], [62, 100, -678], [20, 102, -684], [-32, 100, -694], [-86, 94, -680], [-118, 87, -640], [-108, 80, -596], [-142, 73, -562], [-194, 66, -556], [-236, 60, -580], [-280, 53, -570], [-298, 46, -530], [-268, 39, -496], [-214, 32, -488], [-170, 26, -464], [-178, 19, -426], [-206, 12, -396], [-208, 5, -366], [-200, .6, -336], [-200, 0, -300]];
export const ROADS = [
  { name: 'exp', hw: 9, spl: makeSpline(expPts, true, 6) },
  { name: 'touge', hw: 4.6, spl: makeSpline(tougePts, false, 4) },
  { name: 'rampW', hw: 4.2, spl: makeSpline([[-430, 0, 0], [-456, 0, 0], [-477, .5, -12], [-485.5, 2.2, -42], [-486.6, 5.8, -90], [-486.8, 9, -132], [-486.8, 10, -165], [-486.8, 10, -222]], false, 4) },
  { name: 'rampE', hw: 4.2, spl: makeSpline([[440, 0, 0], [458, 0, 0], [477, .5, 12], [485.5, 2.2, 42], [486.6, 5.8, 90], [486.8, 9, 132], [486.8, 10, 165], [486.8, 10, 222]], false, 4) },
  { name: 'rampN', hw: 4.2, spl: makeSpline([[105, 0, -300], [105, .3, -318], [116, 1.6, -332], [148, 4.4, -338.4], [188, 8, -338.8], [226, 10, -338.8], [310, 10, -338.8]], false, 4) },
];
export const EXP = ROADS[0], TOUGE = ROADS[1];
// 壁（ガードレール）。合流部は開ける
for (const r of ROADS) {
  const p = r.spl.pts, n = p.length;
  r.wallL = new Uint8Array(n); r.wallR = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const q = p[i]; let l = 1, rr = 1;
    if (r.name === 'exp') {
      for (const o of ROADS) if (o.name.startsWith('ramp')) for (const w of o.spl.pts) if (w.y > 8.6 && Math.hypot(w.x - q.x, w.z - q.z) < 15) {
        const side = (w.x - q.x) * -q.tz + (w.z - q.z) * q.tx; if (side > 0) rr = 0; else l = 0;
      }
    } else if (r.name === 'touge') { if (i < 14 || i > n - 12) l = rr = 0; const d = Math.hypot(q.x - 20, q.z + 676); if (d < 44) l = rr = 0; }
    else {
      if (q.y < .7) l = rr = 0;
      if (q.y > 8.6) { // 本線側だけ開ける
        let best = 1e9, bs = 0; for (const w of EXPp()) { const d = Math.hypot(w.x - q.x, w.z - q.z); if (d < best) { best = d; bs = (w.x - q.x) * -q.tz + (w.z - q.z) * q.tx; } }
        if (bs > 0) rr = 0; else l = 0;
      }
    }
    r.wallL[i] = l; r.wallR[i] = rr;
  }
}
function EXPp() { return ROADS[0].spl.pts; }

// 道路セグメントの空間ハッシュ
const RC = 24, rhash = new Map();
ROADS.forEach((r, ri) => { const p = r.spl.pts; for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], m = r.hw + 5;
  for (let cx = Math.floor((Math.min(a.x, b.x) - m) / RC); cx <= Math.floor((Math.max(a.x, b.x) + m) / RC); cx++)
    for (let cz = Math.floor((Math.min(a.z, b.z) - m) / RC); cz <= Math.floor((Math.max(a.z, b.z) + m) / RC); cz++) { const k = cx * 4096 + cz; let l = rhash.get(k); if (!l) rhash.set(k, l = []); l.push(ri, i); } } });
const hit = { road: null, i: 0, y: 0, lat: 0, s: 0, tx: 0, tz: 1, g: 0 };
// (x,z) を含む曲線道路のうち yref より上に離れていない一番高い面を返す
export function roadAt(x, z, yref = 1e9, margin = 0) { if (x > 6000) return null;
  const l = rhash.get(Math.floor(x / RC) * 4096 + Math.floor(z / RC)); if (!l) return null;
  let best = -1e9, ok = false;
  for (let k = 0; k < l.length; k += 2) {
    const r = ROADS[l[k]], p = r.spl.pts, i = l[k + 1], a = p[i], b = p[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / L2; if (t < -.2 || t > 1.2) continue; t = clamp(t); // 曲がりの外側に隙間ができないよう少し広めに拾う
    const lat = ((x - a.x) * -dz + (z - a.z) * dx) / Math.sqrt(L2); if (Math.abs(lat) > r.hw + margin) continue;
    const y = lerp(a.y, b.y, t); if (y > yref + .9 || y <= best) continue;
    best = y; ok = true; hit.road = r; hit.i = i; hit.y = y; hit.lat = lat; hit.s = lerp(a.s, b.s, t); hit.tx = a.tx; hit.tz = a.tz; hit.g = (b.y - a.y) / Math.sqrt(L2);
  }
  return ok ? hit : null;
}

// ---- 地形 ----------------------------------------------------------------
export const TN = 512, TS = 3.25, TX = -832, TZ = -960; // 512マス×3.25m
export const terr = new Float32Array((TN + 1) * (TN + 1));
const SHRINE = { x: -335, z: -412, r: 27, y: 15 }, OBS = { x: 20, z: -668, r: 27, y: 102 };
export { SHRINE, OBS };
function rawH(x, z) {
  const n = fbm(x * .004 + 3.1, z * .004 - 7.7, 5), n2 = noise2(x * .013, z * .013);
  // 海岸線までの距離（陸が正）
  const w = 34 * noise2(x * .006 + 9, z * .006 + 4) + 10 * n2;
  const cS = x < 60 - 1 ? 371 - z + (x < -430 ? w : 0) : 418 - z;
  let c = Math.min(x + 588 + w, 588 - x + w, z + 905 + w);
  const corner = 640 - Math.hypot(Math.max(0, Math.abs(x) - 330), Math.max(0, z + 40) * .9) - 235; // 南の角を丸める
  if (z > 200 && (x < -430 || x > 448)) c = Math.min(c, corner);
  let h;
  if (z > 296 && x < 60 && x > -436) { // 砂浜
    const d = z - 312; h = d < 0 ? 0 : d < 62 ? -d * .0262 - .25 * sstep(0, 62, d) * noise2(x * .03, z * .05) * .6 : -1.62 - (d - 62) * .06; return Math.max(h, -12);
  }
  if (z > 296 && x >= 60 && x <= 447) return z < 420 ? -.6 : -9;
  c = Math.min(c, cS + (z > 300 ? 0 : 400));
  if (c < 0) return Math.max(-14, -1.7 + c * .12);
  h = lerp(-1.7, 0, sstep(0, 16, c)); // 護岸の斜面
  if (z < -350) { // 山
    const m = sstep(-352, -560, z), side = 1 - sstep(330, 600, Math.abs(x + 10)), back = 1 - sstep(-760, -905, z);
    const ridge = 118 * Math.exp(-(((x - 20) / 250) ** 2) - ((z + 735) / 190) ** 2) + 74 * Math.exp(-(((x + 330) / 150) ** 2) - ((z + 660) / 130) ** 2) + 66 * Math.exp(-(((x - 350) / 140) ** 2) - ((z + 650) / 140) ** 2);
    h += (ridge + (24 + 34 * n) * m * side) * sstep(-350, -470, z) * lerp(.15, 1, back) * sstep(0, 60, c);
    h += n2 * 5 * m * side;
  }
  return h;
}
{
  const N = TN + 1, flat = (x, z, o, h) => { const d = Math.hypot(x - o.x, z - o.z); return lerp(o.y, h, sstep(o.r, o.r + 26, d)); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = TX + i * TS, z = TZ + j * TS; let h = rawH(x, z);
    if (z < -340) { h = flat(x, z, SHRINE, h); h = flat(x, z, OBS, h); }
    terr[j * N + i] = h;
  }
  // 石段の下をならす
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = TX + i * TS, z = TZ + j * TS; if (z > -366 || z < SHRINE.z + 18 || Math.abs(x - SHRINE.x) > 18) continue; const s = SHRINE.y * clamp((-365 - z) / (-365 - (SHRINE.z + 22))) - .7, k = sstep(5.5, 17, Math.abs(x - SHRINE.x)); terr[j * N + i] = lerp(s, terr[j * N + i], k); }
  // 峠道の切り通し
  const wgt = new Float32Array(N * N).fill(1e9), tgt = new Float32Array(N * N);
  for (const r of [TOUGE]) for (const p of r.spl.pts) {
    const rad = 26, i0 = Math.max(0, Math.floor((p.x - rad - TX) / TS)), i1 = Math.min(TN, Math.ceil((p.x + rad - TX) / TS)), j0 = Math.max(0, Math.floor((p.z - rad - TZ) / TS)), j1 = Math.min(TN, Math.ceil((p.z + rad - TZ) / TS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = Math.hypot(TX + i * TS - p.x, TZ + j * TS - p.z), k = j * N + i; if (d < wgt[k]) { wgt[k] = d; tgt[k] = p.y; } }
  }
  for (let k = 0; k < N * N; k++) if (wgt[k] < 26) {
    const x = TX + (k % N) * TS, z = TZ + Math.floor(k / N) * TS; if (z > -306) continue;
    const t = sstep(TOUGE.hw + 3.4, 22, wgt[k]); terr[k] = lerp(tgt[k] - .22, terr[k], t);
  }
}
export function terrainH(x, z) {
  const u = clamp((x - TX) / TS, 0, TN - .001), v = clamp((z - TZ) / TS, 0, TN - .001), i = u | 0, j = v | 0, fx = u - i, fz = v - j, N = TN + 1, k = j * N + i;
  // 描画メッシュと同じ三角形分割で補間
  const a = terr[k], b = terr[k + 1], c = terr[k + N], d = terr[k + N + 1];
  return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
export const inCity = (x, z) => (x > CITY.x0 && x < CITY.x1 && z > CITY.z0 && z < CITY.z1);
export const inPort = (x, z) => (x > PORT.x0 && x < PORT.x1 && z >= PORT.z0 && z < PORT.z1);

// ---- 街区・建物・小物 ----------------------------------------------------
export const slabs = [];      // 歩道つきの街区 {x0,z0,x1,z1,r,sw,type}
export const buildings = [];  // {x,z,w,d,h,y0,rot,style,...}
export const props = {};      // 種類→[{x,y,z,r,s,v}]
export const lights = [];     // 夜の明かり {x,z,r,c:[r,g,b],y}
export const colBox = [];     // 当たり判定の箱
export const colCir = [];     // 当たり判定の円
export const chimes = [];     // 風鈴
export const spots = [];      // 駐車車両の位置
export const signs = [];      // 看板
export const PLAZA = { x: -255, z: 240 };
export const DECK = { x: 0, z: 0, y: 171.15 }; // 鏡塔の展望デッキ
export const wires = [];      // 電線
export const garlands = [];   // 提灯のひも
const P = (t, x, y, z, r = 0, s = 1, v = 0) => { const o = { x, y, z, r, s, v }; (props[t] || (props[t] = [])).push(o); return o; };
const box = (x, z, hx, hz, y0, y1, rot = 0, kind = 'b') => colBox.push({ x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), y0, y1, kind });
const cir = (x, z, r, y0, y1, kind, ref) => colCir.push({ x, z, r, y0, y1, kind, ref });
const light = (x, z, r, c, y = 5) => lights.push({ x, z, r, c, y });
const WARM = [1, .66, .34], WHITE = [.86, .93, 1], SHOP = [1, .82, .58];
const rng = RNG(20261226);

const WALLS = {
  T: [[.30, .34, .37], [.42, .43, .42], [.24, .27, .31], [.52, .50, .46], [.20, .25, .27]],
  M: [[.62, .58, .52], [.50, .49, .47], [.66, .64, .60], [.46, .36, .30], [.40, .44, .46], [.58, .47, .38], [.70, .68, .63], [.33, .35, .38]],
  R: [[.72, .69, .63], [.60, .56, .50], [.52, .42, .35], [.67, .66, .64], [.74, .70, .60], [.44, .40, .37]],
  O: [[.34, .24, .17], [.26, .20, .16], [.66, .60, .50], [.42, .31, .22], [.20, .19, .19], [.55, .47, .37]],
  W: [[.42, .48, .50], [.55, .52, .47], [.36, .43, .50], [.58, .38, .28], [.50, .53, .52]],
};
const GLASS = [[.42, .58, .62], [.36, .48, .58], [.55, .56, .50], [.34, .50, .50], [.50, .46, .42]];
// 建物を1棟追加。front: 0:+x 1:+z 2:-x 3:-z
function bld(x, z, w, d, h, o) {
  const b = { x, z, w, d, h, y0: o.y0 ?? .15, rot: 0, style: o.style, fh: o.fh ?? 3.4, ww: o.ww ?? 3, col: o.col, glass: o.glass ?? GLASS[1], lit: o.lit ?? .45, gt: o.gt ?? 0, gh: o.gh ?? 4.2, seed: rng(), front: o.front ?? 1, top: o.top ?? 1 };
  buildings.push(b); if (o.solid !== false) box(x, z, w / 2, d / 2, b.y0, b.y0 + h); return b;
}
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const fpos = (b, along, out) => { const [dx, dz] = DIR[b.front], hw = (dx ? b.w : b.d) / 2; return [b.x + dx * (hw + out) + (dx ? 0 : along), b.z + dz * (hw + out) + (dx ? along : 0)]; };
const frot = b => [Math.PI / 2, 0, -Math.PI / 2, Math.PI][b.front];
const fwid = b => (DIR[b.front][0] ? b.d : b.w);

function roofStuff(b, dense) {
  const y = b.y0 + b.h, a = b.w * b.d; if (a < 40) return;
  const mg = 1.6, rx = () => b.x + rng.range(-b.w / 2 + mg, b.w / 2 - mg), rz = () => b.z + rng.range(-b.d / 2 + mg, b.d / 2 - mg);
  if (rng.chance(.55)) P('roofbox', b.x + rng.range(-.2, .2) * b.w, y, b.z + rng.range(-.2, .2) * b.d, rng.int(0, 1) * Math.PI / 2, rng.range(.8, 1.3), rng());
  if (rng.chance(.4)) P('tank', rx(), y, rz(), 0, rng.range(.8, 1.2));
  const n = Math.min(7, Math.round(a / 60 * dense)); for (let i = 0; i < n; i++) P('acbig', rx(), y, rz(), rng.int(0, 3) * Math.PI / 2, rng.range(.8, 1.2));
  if (rng.chance(.35)) P('antenna', rx(), y, rz(), rng() * TAU, rng.range(.8, 1.5));
}
// 雑居ビル・横丁の看板
function shopFront(b, zone) {
  const w = fwid(b), r = frot(b), old = zone === 'O';
  const y = b.y0 + (old ? 3.15 : 3.75), n = Math.max(1, Math.round(w / (old ? 7 : 9)));
  for (let i = 0; i < n; i++) {
    const a = (i + .5) / n * w - w / 2, ww = Math.min(w / n - .7, old ? 5.2 : 6.4), [x, z] = fpos(b, a, .13);
    signs.push({ x, y, z, r, w: ww, h: ww * .22, kind: old ? 'oldwide' : 'wide', v: rng(), d: .16 });
    const [lx, lz] = fpos(b, a, 2.2); light(lx, lz, 7.5, SHOP.map(c => c * (old ? .48 : .85)), 2.5);
    if (rng.chance(old ? .7 : .4)) { const [ax, az] = fpos(b, a, 0); P('awning', ax, b.y0 + (old ? 2.55 : 2.9), az, r, 1, rng()).dim = [(w / n - .5) / 4, old ? .8 : 1.1, old ? .62 : 1.15]; }
    if (old && rng.chance(.8)) { const [ax, az] = fpos(b, a + rng.range(-1.4, 1.4), .75); P('chochin', ax, b.y0 + 2.2, az, r, 1, rng()); }
  }
  if (b.h > 9 && rng.chance(.85)) { // 袖看板
    const m = b.h > 20 && rng.chance(.4) ? 2 : 1; for (let k = 0; k < m; k++) {
      const side = (k ? -1 : 1) * (rng.chance(.5) ? 1 : -1), hh = Math.min(b.h - 5.5, rng.range(4, 8.5)), [x, z] = fpos(b, side * (w / 2 - .5), .85);
      signs.push({ x, y: b.y0 + 5 + hh / 2, z, r: r + Math.PI / 2, w: 1.25, h: hh, kind: 'tall', v: rng(), d: .3, both: 1 });
      const [lx, lz] = fpos(b, side * (w / 2 - .5), 3); light(lx, lz, 9, rng.pick([[1, .45, .3], [.35, .8, 1], [1, .75, .35], [.5, 1, .75], [1, .5, .65]]).map(c => c * .5), 7);
    }
  } else if (old && rng.chance(.6)) { const [x, z] = fpos(b, w / 2 - .5, .6); signs.push({ x, y: b.y0 + 3.9, z, r: r + Math.PI / 2, w: .8, h: 1.9, kind: 'tall', v: rng(), d: .16, both: 1 }); }
  if (rng.chance(old ? .5 : .42)) { const s = rng.chance(.5) ? 1 : -1, [x, z] = fpos(b, s * (w / 2 - 1.1), .55); vending(x, z, r); }
  if (rng.chance(.35)) { const [x, z] = fpos(b, rng.range(-w / 3, w / 3), 1.5); P('aboard', x, .15, z, r + rng.range(-.3, .3), 1, rng()); }
  if (rng.chance(.4)) { const c = rng.int(2, 5), a0 = rng.range(-w / 3, w / 3); for (let k = 0; k < c; k++) { const [x, z] = fpos(b, a0 + k * .62, 1.1); P('bike', x, .15, z, r + rng.range(-.08, .08), 1, rng()); } }
}
function vending(x, z, r) { const o = P('vend', x, .15, z, r, 1, rng()); cir(x, z, .5, 0, 2, 'solid', o); const dx = Math.sin(r), dz = Math.cos(r); light(x + dx * 1.6, z + dz * 1.6, 5.5, [.62, .82, 1], 1.5); }

// 街灯・電柱・街路樹を道の両側に置く
function streetSide(x, z, tx, tz, side) { return [x - tz * side, z + tx * side]; }

const blockZone = [];
for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) {
  const zt = ZONES[j][i], x0 = NS[i].p + NS[i].hw, x1 = NS[i + 1].p - NS[i + 1].hw, z0 = EW[j].p + EW[j].hw, z1 = EW[j + 1].p - EW[j + 1].hw;
  const sw = zt === 'O' ? 2.6 : zt === 'T' || zt === 'K' ? 4.6 : 3.4;
  const s = { x0, z0, x1, z1, r: 5.5, sw, type: { R: 1, M: 0, T: 2, P: 3, O: 4, K: 5, H: 2, W: 6 }[zt], zone: zt, i, j };
  slabs.push(s); blockZone.push(s);
  const I = { x0: x0 + sw, z0: z0 + sw, x1: x1 - sw, z1: z1 - sw }, W = I.x1 - I.x0, D = I.z1 - I.z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (zt === 'M' || zt === 'R') {
    // 背中合わせの2列 + 短辺側の建物
    const [wa, wb] = zt === 'M' ? [13, 22] : [14, 21], dep = Math.min(D / 2 - 1.2, zt === 'M' ? 25 : 19);
    for (const row of [0, 1]) {
      let x = I.x0; while (x < I.x1 - 8) {
        let w = rng.range(wa, wb); if (I.x1 - (x + w) < 9) w = I.x1 - x;
        const gap = rng.range(.6, 1.6), bw = w - gap, bd = dep - rng.range(0, 3), set = zt === 'R' ? rng.range(1, 3.2) : rng.range(0, .8);
        const bx = x + w / 2, bz = row ? I.z1 - set - bd / 2 : I.z0 + set + bd / 2, fr = row ? 1 : 3;
        if (zt === 'M') {
          const core = Math.exp(-((cx - 40) ** 2 + (cz - 20) ** 2) / (300 * 300)), h = Math.round(rng.range(3.6, 8.5 + 7 * core)) * 3.5 + 1.5;
          const b = bld(bx, bz, bw, bd, h, { style: rng.pick([1, 1, 1, 5, 0, 7]), fh: 3.5, ww: rng.range(2.2, 3.6), col: rng.pick(WALLS.M), glass: rng.pick(GLASS), gt: 1, front: fr, lit: rng.range(.3, .65) });
          shopFront(b, zt); roofStuff(b, 1);
          if (h > 18 && rng.chance(.3)) { const [sx, sz] = fpos(b, 0, -1.4), bw2 = Math.min(fwid(b) - 1, 11); signs.push({ x: sx, y: b.y0 + h + 3.1, z: sz, r: frot(b), w: bw2, h: bw2 * .5, kind: 'board', v: rng(), d: .35, legs: 1 }); }
        } else if (rng.chance(.62)) {
          const h = rng.int(3, 9) * 3 + 1, b = bld(bx, bz, bw, bd, h, { style: 2, fh: 3, ww: rng.range(5.4, 6.6), col: rng.pick(WALLS.R), gt: 3, gh: 3.2, front: fr, lit: rng.range(.4, .7) });
          roofStuff(b, .5); balconies(b);
        } else { // 一軒家
          const hh = rng.range(5.8, 7), b = bld(bx, bz, Math.min(bw, 13), Math.min(bd, 12), hh, { style: 3, fh: 2.9, ww: 3.2, col: rng.pick([...WALLS.R, ...WALLS.O]), gt: 4, gh: 2.9, front: fr, lit: .6, top: 0 });
          P('gable', b.x, b.y0 + hh, b.z, b.w >= b.d ? 0 : Math.PI / 2, 1, rng()).dim = [Math.max(b.w, b.d) + 1.2, 2.6, Math.min(b.w, b.d) + 1.2];
          if (rng.chance(.6)) P(rng.chance(.5) ? 'treeB' : 'bush', x + w - 1.2, .15, row ? I.z1 - 1 : I.z0 + 1, rng() * TAU, rng.range(.5, .75), rng());
        }
        x += w;
      }
    }
    if (D / 2 - dep > 4) for (let k = 0; k < 5; k++) P('treeB', lerp(I.x0 + 8, I.x1 - 8, rng()), .15, cz + rng.range(-1, 1), rng() * TAU, rng.range(.7, 1), rng());
  } else if (zt === 'T' || zt === 'H') {
    // 高層: 低層部 + タワー + 足元の広場
    const n = zt === 'H' ? 2 : rng.chance(.35) ? 1 : 2, vert = D > W;
    for (let k = 0; k < n; k++) {
      const lx0 = !vert ? lerp(I.x0, I.x1, k / n) : I.x0, lx1 = !vert ? lerp(I.x0, I.x1, (k + 1) / n) : I.x1, lz0 = vert ? lerp(I.z0, I.z1, k / n) : I.z0, lz1 = vert ? lerp(I.z0, I.z1, (k + 1) / n) : I.z1;
      const lw = lx1 - lx0 - 5, ld = lz1 - lz0 - 7, bx = (lx0 + lx1) / 2, bz = (lz0 + lz1) / 2, fr = rng.pick([1, 3]);
      if (i === 4 && j === 2 && k === 0) { landmark(bx, bz, Math.min(lw, ld)); continue; }
      const core = Math.exp(-((cx - 40) ** 2 + (cz - 10) ** 2) / (190 * 190)), hotel = zt === 'H';
      const H = hotel ? rng.range(44, 66) : lerp(62, 176, core) * rng.range(.74, 1.12), ph = rng.pick([9, 12.6, 14.4]);
      const st = hotel ? 5 : rng.pick([0, 0, 0, 1, 7]), col = rng.pick(WALLS.T), gl = rng.pick(GLASS), fh = hotel ? 3.3 : 4, ww = st === 0 ? rng.range(1.5, 2.2) : rng.range(2.4, 3.4), lit = rng.range(.35, .7);
      const pb = bld(bx, bz, lw, ld, ph, { style: 1, fh: 4.2, ww: 4, col, glass: gl, gt: 2, gh: 5.4, front: fr, lit: .8 });
      if (zt === 'T' || hotel) shopFrontTower(pb);
      let tw = Math.min(lw * .82, 38), td = Math.min(ld * .82, 38), y = pb.y0 + ph, left = H - ph; const tiers = H > 120 ? rng.int(2, 3) : rng.int(1, 2);
      for (let t = 0; t < tiers; t++) {
        const th = t === tiers - 1 ? left : left * rng.range(.52, .72), hh = Math.round(th / fh) * fh + 1.2;
        const b = bld(bx, bz, tw, td, hh, { y0: y, style: st, fh, ww, col, glass: gl, gt: 0, gh: 0, front: fr, lit });
        if (st === 0 && t === 0 && rng.chance(.6)) fins(b); y += hh; left -= th; tw *= rng.range(.72, .86); td *= rng.range(.72, .86); if (t === tiers - 1) { b.crown = 1; roofStuff(b, 1.4); if (y > 100) P('beacon', b.x, y, b.z, 0, 1); }
      }
      for (let q = 0; q < 4; q++) { const px = lx0 + 3 + q * (lw - 2) / 3; for (const pz of [lz0 + 1.2, lz1 - 1.2]) if (rng.chance(.75)) { P('planter', px, .15, pz, 0, 1, rng()); cir(px, pz, 1, 0, 1, 'solid'); } }
    }
  } else if (zt === 'O') oldTown(I, W, D, cx, cz);
  else if (zt === 'P') park(s, cx, cz);
  else if (zt === 'K') plaza(s, cx, cz);
  else if (zt === 'W') {
    const nx = 2, nz = 2; for (let a = 0; a < nx; a++) for (let b0 = 0; b0 < nz; b0++) {
      if (rng.chance(.12)) { for (let k = 0; k < 9; k++) P('container', lerp(I.x0, I.x1, (a + .2 + .3 * (k % 3)) / nx), .15 + 2.6 * (k > 5 ? 1 : 0), lerp(I.z0, I.z1, (b0 + .3 + .25 * Math.floor(k % 6 / 3)) / nz), 0, 1, rng()); continue; }
      const bw = W / nx - 6, bd = D / nz - 5, bx = lerp(I.x0, I.x1, (a + .5) / nx), bz = lerp(I.z0, I.z1, (b0 + .5) / nz), h = rng.range(8, 13);
      const b = bld(bx, bz, bw, bd, h, { style: 4, fh: h, ww: 6.5, col: rng.pick(WALLS.W), gt: 3, gh: 4.6, front: b0 ? 1 : 3, lit: .2, top: 0 });
      P('saw', bx, b.y0 + h, bz, 0, 1, rng()).dim = [bw, 2.4, bd]; const [sx, sz] = fpos(b, 0, .1); signs.push({ x: sx, y: h * .72, z: sz, r: frot(b), w: 9, h: 2.2, kind: 'wide', v: rng(), d: .15 });
      const [lx, lz] = fpos(b, 0, 3); light(lx, lz, 13, WARM.map(c => c * .8), 6);
    }
  }
}
function shopFrontTower(b) {
  for (const f of [1, 3]) { const bb = { ...b, front: f }, w = fwid(bb), r = frot(bb), n = Math.max(1, Math.round(w / 12)); for (let i = 0; i < n; i++) { const a = (i + .5) / n * w - w / 2, [x, z] = fpos(bb, a, .13); if (rng.chance(.7)) signs.push({ x, y: b.y0 + 4.9, z, r, w: 5.6, h: 1.1, kind: 'wide', v: rng(), d: .16 }); const [lx, lz] = fpos(bb, a, 2.6); light(lx, lz, 9, SHOP, 3); } }
}
function balconies(b) { b.balc = 1; }
function fins(b) { b.fins = 1; }
// 街のシンボル「鏡塔」
function landmark(x, z, s) {
  const pb = bld(x, z, s, s, 13, { style: 1, fh: 4.3, ww: 4, col: [.5, .5, .48], glass: GLASS[0], gt: 2, gh: 6, front: 1, lit: .9 }); shopFrontTower(pb);
  P('landmark', x, 13.15, z, 0, 1); for (const s of [-1, 1]) box(x + s * 13.2, z, 5.6, 9, 13, 130); box(x, z, 5.4, 9.6, 170, 171.15, 0, 'deck'); DECK.x = x; DECK.z = z; props.landmark.at = { x, z };
  P('beacon', x, 236, z, 0, 1.6);
}
function oldTown(I, W, D, cx, cz) {
  // 横丁: 真ん中に提灯の路地が通る
  const alley = 4.6, rows = [[I.z0, 1], [cz - alley / 2 - 11, 3], [cz + alley / 2, 1], [I.z1 - 11, 3]], dep = Math.min(13, (D - alley) / 4 - .5);
  const zs = [[I.z0, 3], [cz - alley / 2 - dep, 1], [cz + alley / 2, 3], [I.z1 - dep, 1]];
  for (const [z0, fr] of zs) {
    let x = I.x0; while (x < I.x1 - 5) {
      let w = rng.range(7, 11.5); if (I.x1 - (x + w) < 6) w = I.x1 - x;
      const gate = Math.abs(x + w / 2 - cx) < 3.5 && rng.chance(.5); if (gate) { x += w; continue; }
      const h = rng.chance(.72) ? rng.range(5.6, 6.9) : rng.range(8.4, 10), d = dep - rng.range(0, 1), bx = x + w / 2, bz = fr === 3 ? z0 + d / 2 : z0 + dep - d / 2;
      const b = bld(bx, bz, w - rng.range(.25, .7), d, h, { style: 3, fh: 2.95, ww: rng.range(2.2, 3), col: rng.pick(WALLS.O), gt: 1, gh: 3, front: fr, lit: .7, top: 0 });
      P('gable', b.x, b.y0 + h, b.z, rng.chance(.6) ? 0 : Math.PI / 2, 1, rng()); const g = props.gable.at(-1), t = g.r ? 1 : 0; g.dim = [(t ? b.d : b.w) + .9, rng.range(1.7, 2.5), (t ? b.w : b.d) + 1.1];
      shopFront(b, 'O'); x += w;
    }
  }
  for (let x = I.x0 + 3; x < I.x1; x += 7.5) { garlands.push({ a: [x, 5.1, cz - alley / 2 + .1], b: [x + rng.range(-1, 1), 5.1, cz + alley / 2 - .1], n: 4, c: 0 }); light(x, cz, 6.5, [1, .42, .2], 3.5); }
  P('gate', I.x0 - .6, .15, cz, Math.PI / 2, 1); P('gate', I.x1 + .6, .15, cz, Math.PI / 2, 1);
  for (const e of [I.x0 - .6, I.x1 + .6]) for (const s of [-1, 1]) cir(e, cz + s * 2.5, .25, 0, 5, 'solid');
}
function park(s, cx, cz) {
  s.pond = { x: cx + 6, z: cz + 4, rx: 17, rz: 12 };
  for (let k = 0; k < 46; k++) { const x = rng.range(s.x0 + 6, s.x1 - 6), z = rng.range(s.z0 + 6, s.z1 - 6), dx = (x - s.pond.x) / (s.pond.rx + 5), dz = (z - s.pond.z) / (s.pond.rz + 5); if (dx * dx + dz * dz < 1 || Math.abs(x - cx) < 4 || Math.abs(z - (cz - 16)) < 3.4) continue; const t = P(rng.pick(['treeB', 'treeB', 'treeS', 'treeB']), x, .15, z, rng() * TAU, rng.range(.85, 1.35), rng()); cir(x, z, .35, 0, 5, 'tree', t); }
  for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, x = s.pond.x + Math.cos(a) * (s.pond.rx + 3.6), z = s.pond.z + Math.sin(a) * (s.pond.rz + 3.6); if (k % 2) P('bench', x, .15, z, -a + Math.PI / 2, 1); else lampAt('lampB', x, z, 0); }
  for (let k = 0; k < 40; k++) P('bush', rng.chance(.5) ? rng.pick([s.x0 + 5, s.x1 - 5]) + rng.range(-1, 1) : rng.range(s.x0 + 5, s.x1 - 5), .15, rng.range(s.z0 + 5, s.z1 - 5), rng() * TAU, rng.range(.6, 1.1), rng());
  box(s.pond.x, s.pond.z, s.pond.rx * .72, s.pond.rz * .72, -1, .6, 0, 'pond');
}
function plaza(s, cx, cz) {
  PLAZA.x = cx; PLAZA.z = cz; P('yagura', cx, .15, cz, 0, 1); box(cx, cz, 2.6, 2.6, 0, 6.4);
  light(cx, cz, 26, [1, .5, .26], 6);
  for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; garlands.push({ a: [cx + Math.cos(a) * 2.2, 8.4, cz + Math.sin(a) * 2.2], b: [cx + Math.cos(a) * 24, 4.4, cz + Math.sin(a) * 24], n: 13, c: k % 2 }); P('postW', cx + Math.cos(a) * 24, .15, cz + Math.sin(a) * 24, 0, 1); cir(cx + Math.cos(a) * 24, cz + Math.sin(a) * 24, .15, 0, 4, 'prop'); }
  const st = (x, z, r) => { const o = P('stall', x, .15, z, r, 1, rng()); box(x, z, Math.abs(Math.cos(r)) * 1.6 + Math.abs(Math.sin(r)) * 1.1, Math.abs(Math.sin(r)) * 1.6 + Math.abs(Math.cos(r)) * 1.1, 0, 2.6); light(x + Math.sin(r) * 2, z + Math.cos(r) * 2, 7, [1, .74, .42], 2.4); };
  for (let k = 0; k < 7; k++) { st(cx - 34 + k * 11, cz - 32, 0); if (k !== 3) st(cx - 34 + k * 11, cz + 32, Math.PI); }
  for (const x of [s.x0 + 9, s.x1 - 9]) for (let k = 0; k < 4; k++) st(x, cz - 15 + k * 10, x < cx ? Math.PI / 2 : -Math.PI / 2);
  for (let k = 0; k < 22; k++) { const e = k % 2 ? s.z0 + 5.4 : s.z1 - 5.4; P('nobori', s.x0 + 8 + k * (s.x1 - s.x0 - 16) / 21, .15, e, k % 2 ? 0 : Math.PI, 1, rng()); }
}
function lampAt(t, x, z, r, c = WARM, rad = 15, k = 1) { const o = P(t, x, .15, z, r, 1); cir(x, z, .16, 0, 6, 'prop', o); light(x + Math.sin(r) * (t === 'lampA' ? 2.1 : 0), z + Math.cos(r) * (t === 'lampA' ? 2.1 : 0), rad, c.map(v => v * k), t === 'lampA' ? 7.6 : 3.6); }

// 外周の歩道
for (const [x0, z0, x1, z1] of [[-434, -304, -427, -13], [-434, 13, -427, 304], [437, -304, 444, -13], [437, 13, 444, 299], [-427, -304, -209, -297], [-191, -304, -13, -297], [13, -304, 98, -297], [112, -304, 437, -297], [-427, 299, 60, 304]]) slabs.push({ x0, z0, x1, z1, r: 2, sw: 9, type: 0, zone: 'E' });
slabs.push({ x0: -434, z0: 304, x1: 60, z1: 312.4, r: .1, sw: 0, type: 7, zone: 'E' }, { x0: -66, z0: 311, x1: -54, z1: 442, r: .1, sw: 0, type: 7, zone: 'E', y: .9, b: .5 });
// 中央分離帯
for (const [a, b, list] of [[NS[4], EW, 1], [EW[3], NS, 0]]) for (let k = 0; k < b.length - 1; k++) { const s0 = b[k].p + b[k].hw + 9, s1 = b[k + 1].p - b[k + 1].hw - 9, m = a.med; slabs.push(list ? { x0: a.p - m, x1: a.p + m, z0: s0, z1: s1, r: 1.5, sw: .3, type: 3, zone: 'D' } : { x0: s0, x1: s1, z0: a.p - m, z1: a.p + m, r: 1.5, sw: .3, type: 3, zone: 'D' }); for (let q = s0 + 4; q < s1 - 3; q += 11) { const x = list ? a.p : q, z = list ? q : a.p, t = P('treeP', x, .15, z, rng() * TAU, rng.range(.8, 1.05), rng()); cir(x, z, .3, 0, 5, 'tree', t); } for (let q = s0 + 2; q < s1; q += 3.1) P('bush', list ? a.p : q, .15, list ? q : a.p, rng() * TAU, .55, rng()); }

// 道路沿い
const zoneOf = (x, z) => { for (const s of blockZone) if (x > s.x0 - 1 && x < s.x1 + 1 && z > s.z0 - 1 && z < s.z1 + 1) return s.zone; return 'E'; };
function along(road, isNS, cross) {
  for (let k = 0; k < cross.length - 1; k++) {
    const a = cross[k].p + cross[k].hw, b = cross[k + 1].p - cross[k + 1].hw, len = b - a;
    for (const side of [-1, 1]) {
      const off = road.p + side * (road.hw + .75), at = (q, o = 0) => isNS ? [off + side * o, q] : [q, off + side * o], face = isNS ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? Math.PI : 0);
      const [mx, mz] = at((a + b) / 2, 2), zn = zoneOf(mx, mz), narrow = road.hw < 8;
      const n = Math.max(2, Math.round(len / 27));
      for (let i = 0; i < n; i++) { const q = a + (i + .5 + (side > 0 ? .22 : -.22)) * len / n, [x, z] = at(q); if (zn === 'O' || zn === 'K') lampAt('lampB', x, z, face, [1, .6, .3], 13, .9); else lampAt('lampA', x, z, face, narrow ? WARM : WHITE, 19, narrow ? 1 : 1.05); }
      if (!narrow || zn === 'P') for (let q = a + 9; q < b - 8; q += rng.range(8.5, 10.5)) { const [x, z] = at(q, .5); if (colCir.some(c => Math.hypot(c.x - x, c.z - z) < 2.2)) continue; const t = P(zn === 'O' || zn === 'K' ? 'treeS' : 'treeA', x, .15, z, rng() * TAU, rng.range(.82, 1.08), rng()); cir(x, z, .28, 0, 5, 'tree', t); }
      if (narrow && side < 0 && 'ROM'.includes(zn)) { let pv = null; for (let q = a + 5; q < b - 3; q += 27) { const [x, z] = at(q, .1), o = P('pole', x, .15, z, face, 1, rng()); cir(x, z, .2, 0, 9, 'solid', o); if (pv) for (const h of [8.9, 8.3, 7.1]) wires.push([pv[0], h, pv[1], x, h, z]); pv = [x, z]; } }
      if (narrow && zn !== 'K') for (let q = a + 15; q < b - 15; q += 6.6) if (rng.chance(zn === 'W' ? .2 : .4)) { const o = road.p + side * 5.75, d = side < 0 ? 1 : -1; // 左側通行
        spots.push(isNS ? { x: o, z: q, r: d > 0 ? Math.PI : 0, v: rng(), c: rng() } : { x: q, z: o, r: d > 0 ? Math.PI / 2 : -Math.PI / 2, v: rng(), c: rng() }); }
      if (!narrow && rng.chance(.6)) { const q = lerp(a, b, rng.range(.35, .65)), [x, z] = at(q, 1.2); P('busstop', x, .15, z, face, 1, rng()); box(x, z, isNS ? .7 : 1.9, isNS ? 1.9 : .7, 0, 2.6); light(x, z, 6, WHITE.map(v => v * .8), 2.4); }
      for (let q = a + 6; q < b - 6; q += rng.range(9, 24)) { const [x, z] = at(q, .1); if (colCir.some(c => Math.hypot(c.x - x, c.z - z) < 1.6)) continue; const t = rng.pick(['bollard', 'cone', 'planterS', 'trash', 'bollard']), o = P(t, x, .15, z, face, 1, rng()); cir(x, z, .3, 0, 1, 'prop', o); }
    }
  }
}
NS.forEach(r => along(r, true, EW)); EW.forEach(r => along(r, false, NS));
// 信号機（左側通行: 進行方向の左手前の角に立てる）
export const signals = [];
for (const n of NS) for (const e of EW) for (const [sx, sz, r, ax] of [[-1, 1, 0, 0], [1, -1, Math.PI, 0], [-1, -1, -Math.PI / 2, 1], [1, 1, Math.PI / 2, 1]]) {
  const x = n.p + sx * (n.hw + 1), z = e.p + sz * (e.hw + 1); signals.push({ x, z, r, ax, len: Math.min(ax ? e.hw : n.hw, 9) - 1.5 });
  const o = P('signal', x, .15, z, r, 1, ax); cir(x, z, .18, 0, 7, 'solid', o);
}

// ---- 砂浜・桟橋・観覧車 ----
export const PIER = { x: -60, z0: 312, z1: 440, hw: 6 }, WHEEL = { x: -60, z: 470, r: 34, y: 38 };
for (let k = 0; k < 34; k++) { const x = rng.range(-420, 30), z = rng.range(320, 350); if (Math.abs(x - PIER.x) < 12) continue; P('parasol', x, terrainH(x, z), z, rng() * TAU, 1, rng()); if (rng.chance(.8)) P('lounger', x + 1.3, terrainH(x + 1.3, z), z + .4, rng.range(-.4, .4), 1, rng()); }
for (let x = -424; x < 56; x += 24) if (Math.abs(x - PIER.x) > 9) lampAt('lampB', x, 304.8, Math.PI, [1, .62, .34], 15, 1);
for (let z = 318; z < 440; z += 16) for (const s of [-1, 1]) { P('lampB', PIER.x + s * 5.4, .9, z, 0, 1); light(PIER.x + s * 5.4, z, 12, [1, .64, .36], 3.6); }
for (let k = 0; k < 9; k++) { const x = -400 + k * 46; if (Math.abs(x - PIER.x) < 14) continue; P('stall', x, .32, 308.6, Math.PI, 1, rng()); box(x, 308.6, 1.6, 1.1, 0, 2.7); light(x, 306.4, 7, [1, .74, .42], 2.4); }
// ---- 港 ----
for (const [gx, gz, nx, nz] of [[120, 352, 5, 3], [212, 352, 5, 3], [304, 352, 4, 3], [150, 330, 3, 1], [380, 340, 3, 2]]) for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const h = rng.int(0, 4); if (!h) continue; const x = gx + a * 12.6, z = gz + b * 2.75; for (let k = 0; k < h; k++) P('container', x, k * 2.6, z, 0, 1, rng()); box(x, z, 6.1, 1.25, 0, h * 2.6); }
export const CRANES = [150, 262, 372].map(x => ({ x, z: 404 }));
for (const c of CRANES) { P('crane', c.x, 0, c.z, 0, 1); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(c.x + sx * 8, c.z + sz * 7, .8, .9, 0, 30); light(c.x, c.z, 24, WHITE, 24); P('beacon', c.x, 47, c.z - 4, 0, 1); }
for (let x = 70; x < 440; x += 9) { const o = P('bollardP', x, 0, 418.4, 0, 1); cir(x, 418.4, .4, 0, 1, 'solid', o); }
for (let x = 84; x < 440; x += 44) for (const z of [312, 380]) lampAt('lampA', x, z, z < 330 ? 0 : Math.PI, [1, .72, .4], 22, 1.1);
export const RAMPS = [{ x: 96, z: 392, r: Math.PI / 2, l: 11, w: 5, h: 2.6 }, { x: 330, z: 392, r: -Math.PI / 2, l: 11, w: 5, h: 2.6 }, { x: 240, z: 321, r: Math.PI / 2, l: 9, w: 5, h: 2.1 }, { x: -470, z: 120, r: 0, l: 12, w: 6, h: 3 }, { x: -170, z: 345, r: -Math.PI / 2, l: 9, w: 6, h: 2.2 }];
for (const r of RAMPS) { r.y = r.z > 304 && r.x < 60 ? -.6 : 0; P('jump', r.x, r.y, r.z, r.r, 1).dim = [r.w, r.h, r.l]; }
// ---- 神社・展望台・峠 ----
P('torii', SHRINE.x, 0, -318, 0, 1.5); P('torii', SHRINE.x, SHRINE.y, SHRINE.z + 21, 0, 1); P('hall', SHRINE.x, SHRINE.y, SHRINE.z - 13, 0, 1); box(SHRINE.x, SHRINE.z - 13, 8, 5.6, SHRINE.y - 2, SHRINE.y + 9);
for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = SHRINE.x + s * 4.2, z = SHRINE.z + 14 - k * 6; P('stoneL', x, SHRINE.y, z, 0, 1); cir(x, z, .4, SHRINE.y - 1, SHRINE.y + 2, 'solid'); light(x, z, 8, [1, .5, .24], SHRINE.y + 1.5); }
for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, x = SHRINE.x + Math.cos(a) * 23, z = SHRINE.z + Math.sin(a) * 21; if (Math.abs(x - SHRINE.x) < 7) continue; P('treeS', x, terrainH(x, z), z, rng() * TAU, rng.range(1, 1.35), rng()); cir(x, z, .4, SHRINE.y - 2, SHRINE.y + 5, 'tree'); }
P('dome', OBS.x, OBS.y, OBS.z + 5, 0, 1); cir(OBS.x, OBS.z + 5, 7.4, OBS.y - 2, OBS.y + 14, 'solid');
for (let k = 0; k < 8; k++) { const a = -.15 + k / 7 * (Math.PI + .3), x = OBS.x + Math.cos(a) * 24, z = OBS.z + Math.sin(a) * 24; P('lampB', x, OBS.y, z, 0, 1); light(x, z, 12, [1, .66, .38], OBS.y + 3); }
for (let k = 0; k < 4; k++) P('bench', OBS.x - 9 + k * 6, OBS.y, OBS.z + 21.5, 0, 1);
{
  const p = TOUGE.spl.pts; for (let i = 12; i < p.length - 10; i += 11) { const s = p[i].k > 0 ? -1 : 1, x = p[i].x - p[i].tz * s * 6, z = p[i].z + p[i].tx * s * 6; if (Math.hypot(x - OBS.x, z - OBS.z) < 34) continue; P('lampA', x, terrainH(x, z), z, Math.atan2(p[i].x - x, p[i].z - z), 1); light(p[i].x, p[i].z, 17, [1, .68, .36], p[i].y + 6); }
}
// 森
{
  let n = 0; for (let k = 0; k < 15000 && n < 4200; k++) {
    const x = rng.range(-620, 620), z = rng.range(-900, -318), h = terrainH(x, z); if (h < -.6 || (z > -372 && rng.chance(.7))) continue;
    if (roadAt(x, z, 1e9, 6.5)) continue; if (Math.hypot(x - SHRINE.x, z - SHRINE.z) < 30 || Math.hypot(x - OBS.x, z - OBS.z) < 30 || (Math.abs(x - SHRINE.x) < 7 && z > SHRINE.z)) continue;
    if (noise2(x * .02, z * .02) < -.45) continue; P(rng.chance(.24) ? 'treeK' : 'treeB', x, h - .2, z, rng() * TAU, rng.range(1.05, 1.9), rng()); n++;
    if (Math.abs(x) < 330 && h < 104) { const near = roadAt(x, z, 1e9, 14); if (near) cir(x, z, .4, h - 1, h + 5, 'tree'); }
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 230; k++) { const x = sx * rng.range(448, 566), z = rng.range(-300, 330); if (Math.abs(Math.abs(x) - 500) < 13.5 && k % 3) continue; if (Math.abs(Math.abs(x) - 494) < 20) continue; if (roadAt(x, z, 1e9, 5) || terrainH(x, z) < -.4 || RAMPS.some(r => Math.abs(r.x - x) < 9 && z > r.z - 60 && z < r.z + 60)) continue; const t = P(rng.chance(.35) ? 'treeP' : 'treeB', x, terrainH(x, z) - .05, z, rng() * TAU, rng.range(.8, 1.4), rng()); cir(x, z, .32, -1, 5, 'tree', t); }
}
// 下草と茂み（峠道の両わきと緑地）
{
  const p = TOUGE.spl.pts; for (let i = 6; i < p.length - 4; i++) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const o = 6.0 + rng() * 11, x = p[i].x - p[i].tz * s * o + rng.range(-2, 2), z = p[i].z + p[i].tx * s * o + rng.range(-2, 2); if (roadAt(x, z, 1e9, 1.3) || Math.hypot(x - OBS.x, z - OBS.z) < 26) continue; const y = terrainH(x, z); if (k === 0 && o > 8 && rng.chance(.5)) P('bush', x, y - .1, z, rng() * TAU, rng.range(.8, 1.7), rng()); else P('grass', x, y, z, rng() * TAU, rng.range(.7, 1.3), rng()); }
  for (let k = 0; k < 2600; k++) { const x = (rng.chance(.5) ? 1 : -1) * rng.range(446, 560), z = rng.range(-300, 320); if (roadAt(x, z, 1e9, 1.5) || Math.abs(Math.abs(x) - 500) < 10.5) continue; const y = terrainH(x, z); if (y < -.35) continue; P('grass', x, y, z, rng() * TAU, rng.range(.7, 1.2), rng()); }
  for (let k = 0; k < 900; k++) { const x = rng.range(-430, 440), z = rng.range(-364, -307); if (roadAt(x, z, 1e9, 1.5)) continue; P('grass', x, terrainH(x, z), z, rng() * TAU, rng.range(.7, 1.2), rng()); }
}
// 高架の橋脚
export const pillars = [];
{ const p = EXP.spl.pts; for (let i = 0; i < p.length - 1; i += 6) { const q = p[i], g = terrainH(q.x, q.z), water = g < SEA; if (q.y > 16 && i % 12) continue; if (roadAt(q.x, q.z, 6, 4)) continue; pillars.push({ x: q.x, z: q.z, y0: Math.max(-8, g - 1), y1: q.y - 1.5, r: Math.atan2(q.tx, q.tz), water }); if (!water) box(q.x, q.z, 1.1, 1.1, -1, q.y - 2, 0, 'b'); } for (let i = 4; i < p.length - 1; i += 7) for (const s of [-1, 1]) light(p[i].x - p[i].tz * s * 7, p[i].z + p[i].tx * s * 7, 14, [1, .7, .4], p[i].y + 7); }
// 橋の主塔
export const PYLONS = [-150, 150].map(x => { let b = null; for (const q of EXP.spl.pts) if (q.z > 300 && (!b || Math.abs(q.x - x) < Math.abs(b.x - x))) b = q; return { x: b.x, z: b.z, y: b.y, r: Math.atan2(b.tx, b.tz), h: 92 }; });

// ---- 風鈴（コレクション） 40個 ----
{
  const spotsC = [[SHRINE.x + 6, SHRINE.y, SHRINE.z + 6], [OBS.x + 14, OBS.y, OBS.z + 14], [PIER.x, .9, 436], [PLAZA.x + 12, .15, PLAZA.z - 10], [-255, .15, 45], [-366, .15, 146], [-366, .15, 45], [-255, .15, 146], [-366, .15, -50], [-255, .15, -50], [70, 0, 412], [436, 0, 412], [-470, 0, 170], [540, 0, -40], [-545, 0, -120], [-390, -.3, 330], [20, -.3, 330], [300, 0, 316], [-150, .15, 303], [340, 0, -330]];
  const p = TOUGE.spl.pts; for (const f of [.16, .3, .42, .6, .72, .86]) { const q = p[Math.floor(p.length * f)]; spotsC.push([q.x - q.tz * 6.2, q.y, q.z + q.tx * 6.2]); }
  const e = EXP.spl.pts; for (const f of [.1, .3, .52, .66, .8]) { const q = e[Math.floor(e.length * f)]; spotsC.push([q.x - q.tz * 7.7, q.y, q.z + q.tx * 7.7]); }
  for (const s of blockZone) if ('RMT'.includes(s.zone) && spotsC.length < 40 && (s.i * 3 + s.j * 5) % 4 === 0) spotsC.push([s.x0 + 2.2, .15, s.z1 - 2.2]);
  spotsC.slice(0, 40).forEach(([x, y, z], id) => { chimes.push({ x, y, z, id }); });
}

// ---- 店の割りふり ----
// 看板の番号(signs.js の WIDE の順) → 店の種類。同じ種類が近すぎないように、町じゅうに散らす
export const SHOPT = ['drug', 'cafe', 'bread', 'cvs', '', 'rest', 'barber', 'rest', '', '', 'wear', 'jewel', '', 'food', 'bank', 'wear', 'rest', 'wear', 'food', '', 'pawn', 'gun', 'loan', 'hosp', 'police', 'paint', 'fence', 'burger'];
{
  const W = signs.filter(s => s.kind === 'wide' && s.h < 1.7 && s.y < 6 && s.z < 300), r = RNG(4711), N = SHOPT.length, rule = { 23: [1, 1e4], 24: [2, 420], 14: [5, 170], 3: [15, 78], 21: [4, 210], 20: [4, 200], 22: [4, 210], 11: [5, 170], 10: [6, 130], 25: [3, 260], 26: [3, 260], 5: [8, 100], 16: [6, 110], 7: [6, 110], 27: [5, 130], 1: [7, 100], 2: [5, 120], 0: [5, 120], 17: [4, 150], 15: [4, 150], 6: [5, 130], 18: [4, 130], 13: [3, 150] }, used = {}, order = W.map((s, i) => [r(), s]).sort((a, b) => a[0] - b[0]).map(q => q[1]);
  const mid = [23, 24, 14, 11, 21, 20, 22, 25, 26]; for (const k of [...mid, ...Object.keys(rule).map(Number).filter(k => !mid.includes(k))]) { const [n, gap] = rule[k]; let c = 0; for (const s of order) { if (c >= n) break; if (s.t !== undefined || (k === 23 || k === 24) && Math.hypot(s.x - 40, s.z + 40) > (c ? 400 : 190)) continue; if ((used[k] || []).some(q => Math.hypot(q.x - s.x, q.z - s.z) < gap)) continue; s.t = k; s.v = (k + .5) / N; (used[k] || (used[k] = [])).push(s); c++; } }
  const rest = [4, 8, 9, 12, 19, 5, 1, 3, 13]; order.forEach((s, i) => { if (s.t === undefined) { s.t = rest[i % rest.length]; s.v = (s.t + .5) / N; } });
}

// ---- 高さ・当たり判定の問い合わせ ----
const nearRoad = (list, v) => { let b = list[0], d = 1e9; for (const r of list) { const q = Math.abs(v - r.p); if (q < d) { d = q; b = r; } } return b; };
export function cityGround(x, z) {
  const n = nearRoad(NS, x), e = nearRoad(EW, z), dn = Math.abs(x - n.p), de = Math.abs(z - e.p), onN = dn < n.hw, onE = de < e.hw;
  if (!onN && !onE) return .15;
  if (onN && !onE && n.med && dn < n.med && de > e.hw + 9 && z > EW[0].p && z < EW[6].p) return .15;
  if (onE && !onN && e.med && de < e.med && dn > n.hw + 9 && x > NS[0].p && x < NS[8].p) return .15;
  return 0;
}
// その地点の地面の高さ（yref: いまの高さ。高架の下と上を区別する）
export function groundH(x, z, yref = 1e9) {
  let h; if (x > 6000) return 0;
  if (inCity(x, z)) h = cityGround(x, z);
  else if (inPort(x, z)) h = 0;
  else if (z > 303 && z < 312.4 && x < 60 && x > -434) h = .15;
  else h = terrainH(x, z);
  if (z >= PIER.z0 - 6 && z < PIER.z1 + 2 && Math.abs(x - PIER.x) < PIER.hw) { const y = z < PIER.z0 ? .15 + .75 * (z - PIER.z0 + 6) / 6 : .9; if (y < yref + .9) h = Math.max(h, y); }
  { const dx = x - WHEEL.x, dz = z - WHEEL.z; if (dx * dx + dz * dz < 1100 && .9 < yref + .9) h = Math.max(h, .9); }
  if (Math.abs(x - SHRINE.x) < 3.6 && z > SHRINE.z + 21.8 && z < -365) h = Math.max(h, stairH(z)); // 石段
  for (const r of RAMPS) { const dx = x - r.x, dz = z - r.z, c = Math.cos(r.r), s = Math.sin(r.r), f = dx * s + dz * c, l = dx * c - dz * s; if (Math.abs(l) < r.w / 2 && f > -r.l / 2 && f < r.l / 2) { const t = (f + r.l / 2) / r.l, y = r.y + r.h * t * t * .4 + r.h * t * .6; if (y < yref + 1.6) h = Math.max(h, y); } }
  const q = roadAt(x, z, yref); if (q && q.y > h - .5) h = q.road.name === 'touge' || q.y < .5 ? Math.max(h, q.y + .02) : Math.max(h, q.y);
  return h;
}
export const stairH = z => { const t = clamp((-365 - z) / (-365 - (SHRINE.z + 22))); return SHRINE.y * Math.ceil(t * 60) / 60; };

const CC = 16, chash = new Map(), ckey = (a, b) => a * 65536 + b;
const addH = (k, o) => { let l = chash.get(k); if (!l) chash.set(k, l = []); l.push(o); };
for (const b of colBox) { const e = Math.abs(b.c) * b.hx + Math.abs(b.s) * b.hz, f = Math.abs(b.s) * b.hx + Math.abs(b.c) * b.hz; b.box = 1; for (let i = Math.floor((b.x - e) / CC); i <= Math.floor((b.x + e) / CC); i++) for (let j = Math.floor((b.z - f) / CC); j <= Math.floor((b.z + f) / CC); j++) addH(ckey(i, j), b); }
for (const c of colCir) for (let i = Math.floor((c.x - c.r) / CC); i <= Math.floor((c.x + c.r) / CC); i++) for (let j = Math.floor((c.z - c.r) / CC); j <= Math.floor((c.z + c.r) / CC); j++) addH(ckey(i, j), c);
// 室内の壁や棚など、あとから足したり外したりする当たり判定
const cells = (o, f) => { const e = o.box ? Math.abs(o.c) * o.hx + Math.abs(o.s) * o.hz : o.r, g = o.box ? Math.abs(o.s) * o.hx + Math.abs(o.c) * o.hz : o.r; for (let i = Math.floor((o.x - e) / CC); i <= Math.floor((o.x + e) / CC); i++) for (let j = Math.floor((o.z - g) / CC); j <= Math.floor((o.z + g) / CC); j++) f(ckey(i, j)); };
export function addCol(x, z, hx, hz, y0, y1, rot = 0, kind = 'b') { const o = { x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), y0, y1, kind, box: 1 }; cells(o, k => addH(k, o)); return o; }
export function delCol(o) { cells(o, k => { const l = chash.get(k); if (l) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } }); }
let stamp = 1;
export function eachCol(x, z, r, f) {
  stamp++; for (let i = Math.floor((x - r) / CC); i <= Math.floor((x + r) / CC); i++) for (let j = Math.floor((z - r) / CC); j <= Math.floor((z + r) / CC); j++) { const l = chash.get(ckey(i, j)); if (l) for (const o of l) if (o.q !== stamp) { o.q = stamp; f(o); } }
}
// 視線が建物で遮られるか（カメラ・ドローン用）。遮られた割合 0..1 を返す
export function rayCity(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 3)); let best = 1;
  for (let k = 0; k <= n; k++) { const t0 = k / n, x = ax + dx * t0, z = az + dz * t0; if (t0 > best) break;
    eachCol(x, z, 2, o => { if (!o.box || o.kind === 'pond') return; // 線分と箱の交差
      const lx = (ax - o.x) * o.c - (az - o.z) * o.s, lz = (ax - o.x) * o.s + (az - o.z) * o.c, vx = dx * o.c - dz * o.s, vz = dx * o.s + dz * o.c; let t1 = 0, t2 = 1;
      for (const [p, v, h] of [[lx, vx, o.hx], [lz, vz, o.hz]]) { if (Math.abs(v) < 1e-6) { if (Math.abs(p) > h) return; } else { let a = (-h - p) / v, b = (h - p) / v; if (a > b) [a, b] = [b, a]; t1 = Math.max(t1, a); t2 = Math.min(t2, b); if (t1 > t2) return; } }
      const y = ay + dy * t1; if (y < o.y1 && y > o.y0 - 1 && t1 < best) best = t1; }); }
  return best;
}

// ---- ナビ用の道路グラフ ----
export const nodes = [], edges = [];
const node = (x, y, z, tag) => { nodes.push({ x, y, z, tag, e: [] }); return nodes.length - 1; }, link = (a, b) => { const d = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z); nodes[a].e.push([b, d]); nodes[b].e.push([a, d]); edges.push([a, b]); };
const gi = NS.map(n => EW.map(e => node(n.p, 0, e.p, 'x')));
for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { if (i < 8) link(gi[i][j], gi[i + 1][j]); if (j < 6) link(gi[i][j], gi[i][j + 1]); }
const chain = (r, st) => { const p = r.spl.pts, ids = []; for (let i = 0; i < p.length - 1; i += st) ids.push(node(p[i].x, p[i].y, p[i].z, r.name)); if (!r.spl.closed) ids.push(node(p.at(-1).x, p.at(-1).y, p.at(-1).z, r.name)); for (let i = 1; i < ids.length; i++) link(ids[i - 1], ids[i]); if (r.spl.closed) link(ids.at(-1), ids[0]); return ids; };
const closest = (ids, x, z) => ids.reduce((b, i) => Math.hypot(nodes[i].x - x, nodes[i].z - z) < Math.hypot(nodes[b].x - x, nodes[b].z - z) ? i : b, ids[0]);
{ const ex = chain(EXP, 8), tg = chain(TOUGE, 5); link(tg[0], gi[4][0]); link(tg.at(-1), gi[2][0]);
  const rw = chain(ROADS[2], 8), re = chain(ROADS[3], 8), rn = chain(ROADS[4], 8); link(rw[0], gi[0][3]); link(re[0], gi[8][3]); link(rn[0], gi[5][0]);
  for (const r of [rw, re, rn]) link(r.at(-1), closest(ex, nodes[r.at(-1)].x, nodes[r.at(-1)].z));
  const pt = [node(210, 0, 330, 'p'), node(120, 0, 385, 'p'), node(320, 0, 385, 'p'), node(320, 0, 330, 'p')]; link(pt[0], gi[6][6]); link(pt[0], pt[1]); link(pt[1], pt[2]); link(pt[2], pt[3]); link(pt[3], gi[7][6]); }
export function route(ax, ay, az, bx, bz, by = 0) {
  const near = (x, y, z) => { let b = 0, d = 1e9; nodes.forEach((n, i) => { const q = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y) * 4; if (q < d) { d = q; b = i; } }); return b; };
  const s = near(ax, ay, az), g = near(bx, by, bz), dist = new Float64Array(nodes.length).fill(1e9), prev = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length); dist[s] = 0;
  for (; ;) { let u = -1, m = 1e9; for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < m) { m = dist[i]; u = i; } if (u < 0 || u === g) break; done[u] = 1; for (const [v, w] of nodes[u].e) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; } }
  const out = []; for (let u = g; u >= 0; u = prev[u]) out.push([nodes[u].x, nodes[u].z, nodes[u].y]); out.reverse(); return out;
}
// その場所がどんな所か（動物や人の出かたに使う）
export function habitat(x, z) { if (inCity(x, z)) { for (const s of blockZone) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1) return s.zone; return 'x'; } if (inPort(x, z)) return 'W'; if (z > 312 && z < 372 && x < 58 && x > -432) return 'B'; if (z < -318) return terrainH(x, z) < SEA ? 'S' : 'F'; const h = terrainH(x, z); return h < SEA + .3 ? 'S' : 'G'; }
export const pond = blockZone.find(s => s.pond)?.pond;
