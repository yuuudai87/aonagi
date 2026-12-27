// 画像素材は使わず、すべて計算で作るテクスチャ
import * as THREE from 'three';
import { RNG, clamp, lerp, sstep, hash2 } from './util.js';
import * as L from './layout.js';

function perl(N, per, seed) { // 継ぎ目のない勾配ノイズ
  const g = new Float32Array(per * per * 2); for (let i = 0; i < per * per; i++) { const a = hash2(i + seed * 131, seed) * 6.2832; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
  const o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) { const fy = y / N * per, iy = fy | 0, v = fy - iy, sv = v * v * v * (v * (v * 6 - 15) + 10); for (let x = 0; x < N; x++) {
    const fx = x / N * per, ix = fx | 0, u = fx - ix, su = u * u * u * (u * (u * 6 - 15) + 10), a = (iy * per + ix) * 2, b = (iy * per + (ix + 1) % per) * 2, c = (((iy + 1) % per) * per + ix) * 2, d = (((iy + 1) % per) * per + (ix + 1) % per) * 2;
    o[y * N + x] = lerp(lerp(g[a] * u + g[a + 1] * v, g[b] * (u - 1) + g[b + 1] * v, su), lerp(g[c] * u + g[c + 1] * (v - 1), g[d] * (u - 1) + g[d + 1] * (v - 1), su), sv);
  } } return o;
}
function fb(N, p0, oct, seed, gain = .5) { const o = new Float32Array(N * N); let a = 1; for (let k = 0; k < oct; k++) { const q = perl(N, p0 << k, seed + k); for (let i = 0; i < o.length; i++) o[i] += q[i] * a; a *= gain; } let m = 1e9, M = -1e9; for (const v of o) { if (v < m) m = v; if (v > M) M = v; } for (let i = 0; i < o.length; i++) o[i] = (o[i] - m) / (M - m); return o; }
function tex(data, w, h, o = {}) { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = o.nomip ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.generateMipmaps = !o.nomip; t.anisotropy = o.an || 1; t.needsUpdate = true; return t; }

// R:大きなむら G:細かな粒 B:中くらい A:雲
export function noiseTex() {
  const N = 256, a = fb(N, 4, 5, 1), b = fb(N, 32, 3, 20, .8), c = fb(N, 8, 5, 40, .6), d = fb(N, 3, 6, 60, .55), o = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { o[i * 4] = a[i] * 255; o[i * 4 + 1] = b[i] * 255; o[i * 4 + 2] = c[i] * 255; o[i * 4 + 3] = d[i] * 255; } return tex(o, N, N, { an: 4 });
}
// RG:舗装のでこぼこ法線 BA:波の法線
export function normalTex() {
  const N = 256, a = fb(N, 24, 3, 80, .9), w = new Float32Array(N * N), r = RNG(5), W = [];
  for (let k = 0; k < 26; k++) { const m = 1 + k * .55, an = r.range(-1.1, 1.1); W.push([Math.round(Math.cos(an) * m * 1.6), Math.round(Math.sin(an) * m * 1.6), r() * 6.28, 1 / Math.pow(m, 1.25)]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (const [kx, ky, p, am] of W) s += am * (1 - Math.abs(Math.sin((kx * x + ky * y) / N * Math.PI + p))); w[y * N + x] = s; }
  const o = new Uint8Array(N * N * 4), q = (f, x, y) => f[((y + N) % N) * N + (x + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; o[i] = clamp(127 + (q(a, x - 1, y) - q(a, x + 1, y)) * 420, 0, 255); o[i + 1] = clamp(127 + (q(a, x, y - 1) - q(a, x, y + 1)) * 420, 0, 255); o[i + 2] = clamp(127 + (q(w, x - 1, y) - q(w, x + 1, y)) * 190, 0, 255); o[i + 3] = clamp(127 + (q(w, x, y - 1) - q(w, x, y + 1)) * 190, 0, 255); }
  return tex(o, N, N, { an: 4 });
}
// 夜の明かり（RGB）と空の開け具合（A）を上から見た地図に焼き込む
export const LMAP = { x: -700, z: -800, s: 1400, n: 1280 };
export function lightMap() {
  const { x: X0, z: Z0, s: S, n: N } = LMAP, k = N / S, c = new Float32Array(N * N * 3), occ = new Float32Array(N * N);
  for (const l of L.lights) { const cx = (l.x - X0) * k, cz = (l.z - Z0) * k, r = l.r * k, i0 = Math.max(0, Math.floor(cx - r)), i1 = Math.min(N - 1, Math.ceil(cx + r)), j0 = Math.max(0, Math.floor(cz - r)), j1 = Math.min(N - 1, Math.ceil(cz + r)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { let d = ((i + .5 - cx) ** 2 + (j + .5 - cz) ** 2) / (r * r); if (d >= 1) continue; d = (1 - d); d = d * d * (.35 + .65 * d * d); const p = (j * N + i) * 3; c[p] += l.c[0] * d; c[p + 1] += l.c[1] * d; c[p + 2] += l.c[2] * d; } }
  for (const b of L.buildings) { const v = clamp(b.h / 22 + .25), i0 = Math.max(0, Math.round((b.x - b.w / 2 - X0) * k)), i1 = Math.min(N, Math.round((b.x + b.w / 2 - X0) * k)), j0 = Math.max(0, Math.round((b.z - b.d / 2 - Z0) * k)), j1 = Math.min(N, Math.round((b.z + b.d / 2 - Z0) * k)); for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) occ[j * N + i] = Math.max(occ[j * N + i], v); }
  for (const p of L.EXP.spl.pts) if (p.z < 330) { const r = 9 * k, cx = (p.x - X0) * k, cz = (p.z - Z0) * k; for (let j = Math.max(0, Math.floor(cz - r)); j < Math.min(N, cz + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(N, cx + r); i++) if ((i - cx) ** 2 + (j - cz) ** 2 < r * r) occ[j * N + i] = Math.max(occ[j * N + i], .8); }
  for (const k0 of ['treeA', 'treeB', 'treeS', 'treeP']) for (const p of L.props[k0] || []) { const r = 3 * k * p.s, cx = (p.x - X0) * k, cz = (p.z - Z0) * k; for (let j = Math.max(0, Math.floor(cz - r)); j < Math.min(N, cz + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(N, cx + r); i++) if ((i - cx) ** 2 + (j - cz) ** 2 < r * r) occ[j * N + i] = Math.max(occ[j * N + i], .42); }
  const blur = (src, r) => { let a = src, t = new Float32Array(N * N); for (let pass = 0; pass < 2; pass++) { const o = new Float32Array(N * N); for (let j = 0; j < N; j++) { let s = 0; const q = j * N; for (let i = -r; i <= r; i++) s += a[q + clamp(i, 0, N - 1)]; for (let i = 0; i < N; i++) { t[q + i] = s / (2 * r + 1); s += a[q + Math.min(N - 1, i + r + 1)] - a[q + Math.max(0, i - r)]; } } const col = new Float32Array(N); for (let j = -r; j <= r; j++) { const q = clamp(j, 0, N - 1) * N; for (let i = 0; i < N; i++) col[i] += t[q + i]; } for (let j = 0; j < N; j++) { const q = j * N, qa = Math.min(N - 1, j + r + 1) * N, qb = Math.max(0, j - r) * N; for (let i = 0; i < N; i++) { o[q + i] = col[i] / (2 * r + 1); col[i] += t[qa + i] - t[qb + i]; } } a = o; } return a; };
  const b1 = blur(occ, 3), b2 = blur(occ, 11), o = new Uint8Array(N * N * 4), en = v => Math.min(255, Math.sqrt(v / 5) * 255);
  for (let i = 0; i < N * N; i++) { o[i * 4] = en(c[i * 3]); o[i * 4 + 1] = en(c[i * 3 + 1]); o[i * 4 + 2] = en(c[i * 3 + 2]); o[i * 4 + 3] = 255 * clamp(1 - (.5 * b1[i] + .72 * b2[i]), .08, 1); }
  return tex(o, N, N, { clamp: 1, nomip: 1 });
}
// 道路の問い合わせ表: x(またはz)→ [中心, 半幅, 車線数, 分離帯]
export function roadLUT() {
  const N = 1024, o = new Float32Array(N * 2 * 4); [L.NS, L.EW].forEach((list, row) => { for (let i = 0; i < N; i++) { const v = i - 511.5; let b = list[0], d = 1e9; for (const r of list) { const q = Math.abs(v - r.p); if (q < d) { d = q; b = r; } } o.set([b.p, b.hw, b.l, b.med], (row * N + i) * 4); } });
  const t = new THREE.DataTexture(o, N, 2, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
// 海の深さ・波打ち際に使う地形の高さ
export function heightTex() {
  const N = L.TN + 1, o = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { const x = L.TX + (i % N) * L.TS, z = L.TZ + Math.floor(i / N) * L.TS; const h = L.inCity(x, z) || L.inPort(x, z) ? 1 : L.terr[i]; o[i * 4] = clamp((h + 14) / 16) * 255; o[i * 4 + 3] = 255; } return tex(o, N, N, { clamp: 1, nomip: 1 });
}
