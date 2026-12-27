// 形を積み木のように組み立てる小さな道具
import * as THREE from 'three';
import { TAU, RNG } from './util.js';
const lin = v => (v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4));
export const C = h => { const n = parseInt(h.slice(1), 16); return [lin((n >> 16) / 255), lin((n >> 8 & 255) / 255), lin((n & 255) / 255)]; };
const M4 = THREE.Matrix4, V3 = THREE.Vector3;

export class G {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.uv = []; this.i = []; this.st = [new M4()]; this.col = [1, 1, 1]; this.mt = [.8, 0, 0, 0]; }
  get M() { return this.st[this.st.length - 1]; }
  // 色と質感: 粗さ, 金属, 発光, 種類
  mat(c, r = .8, me = 0, em = 0, k = 0) { this.col = typeof c === 'string' ? C(c) : c; this.mt = [r, me, em, k]; return this; }
  push(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) { const m = new M4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')); m.scale(new V3(sx, sy, sz)); m.setPosition(x, y, z); this.st.push(this.M.clone().multiply(m)); return this; }
  pop() { this.st.pop(); return this; }
  at(x, y, z, rx, ry, rz, f) { this.push(x, y, z, rx, ry, rz); f(this); return this.pop(); }
  v(x, y, z, nx, ny, nz, u = 0, w = 0) { const a = new V3(x, y, z).applyMatrix4(this.M), b = new V3(nx, ny, nz); if (!(b.lengthSq() > 1e-12)) b.set(0, 1, 0); b.transformDirection(this.M); this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); this.c.push(...this.col); this.m.push(...this.mt); this.uv.push(u, w); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { const n = new V3().subVectors(new V3(...b), new V3(...a)).cross(new V3().subVectors(new V3(...c), new V3(...a))).normalize(); const i = this.v(...a, n.x, n.y, n.z, 0, 0); this.v(...b, n.x, n.y, n.z, 1, 0); this.v(...c, n.x, n.y, n.z, 1, 1); if (d) { this.v(...d, n.x, n.y, n.z, 0, 1); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); } else this.i.push(i, i + 1, i + 2); return this; }
  // 中心(x,z)・底yの箱。bv=角の面取り
  box(w, h, d, x = 0, y = 0, z = 0, bv = 0) {
    const X = w / 2, Z = d / 2, a = y, b = y + h;
    if (bv) return this.bevel(w, h, d, x, y, z, bv);
    this.quad([x - X, a, z + Z], [x + X, a, z + Z], [x + X, b, z + Z], [x - X, b, z + Z]); this.quad([x + X, a, z - Z], [x - X, a, z - Z], [x - X, b, z - Z], [x + X, b, z - Z]);
    this.quad([x + X, a, z + Z], [x + X, a, z - Z], [x + X, b, z - Z], [x + X, b, z + Z]); this.quad([x - X, a, z - Z], [x - X, a, z + Z], [x - X, b, z + Z], [x - X, b, z - Z]);
    this.quad([x - X, b, z + Z], [x + X, b, z + Z], [x + X, b, z - Z], [x - X, b, z - Z]); return this.quad([x - X, a, z - Z], [x + X, a, z - Z], [x + X, a, z + Z], [x - X, a, z + Z]);
  }
  bevel(w, h, d, x, y, z, r, seg = 2) { // 角丸の箱
    const X = w / 2 - r, Y = h / 2 - r, Z = d / 2 - r, cy = y + h / 2, N = seg + 1, base = this.p.length / 3;
    const g = []; for (let f = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const s = t => t === 0 ? [-1, -1] : t === N ? [1, 1] : null; let a = i / N * 2 - 1, b = j / N * 2 - 1; const q = [[a, b, 1], [-a, b, -1], [1, b, -a], [-1, b, a], [a, 1, -b], [a, -1, b]][f];
      const n = new V3(...q.map(v => Math.sign(v) * Math.pow(Math.abs(v), 1))), e = q.map(v => Math.sign(v)); const nn = new V3(Math.abs(q[0]) > .99 ? e[0] : q[0] * .0, Math.abs(q[1]) > .99 ? e[1] : q[1] * .0, Math.abs(q[2]) > .99 ? e[2] : q[2] * .0).normalize();
      g.push(this.v(x + (Math.abs(q[0]) > .99 ? e[0] * X : q[0] * X) + nn.x * r, cy + (Math.abs(q[1]) > .99 ? e[1] * Y : q[1] * Y) + nn.y * r, z + (Math.abs(q[2]) > .99 ? e[2] * Z : q[2] * Z) + nn.z * r, nn.x, nn.y, nn.z, i / N, j / N));
    }
    for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = base + f * (N + 1) * (N + 1) + j * (N + 1) + i; this.i.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); } return this;
  }
  // 回転体: pts=[[r,y],...]
  lathe(pts, seg = 12, x = 0, y = 0, z = 0, flat = false) {
    const base = this.p.length / 3, k = pts.length; const nr = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(k - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
    if (flat) { for (let i = 0; i < k - 1; i++) this.lathe([pts[i], pts[i + 1]], seg, x, y, z); return this; }
    for (let i = 0; i < k; i++) for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, c = Math.cos(a), s = Math.sin(a); this.v(x + c * pts[i][0], y + pts[i][1], z + s * pts[i][0], c * nr[i][0], nr[i][1], s * nr[i][0], j / seg, i / (k - 1)); }
    for (let i = 0; i < k - 1; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j; this.i.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2); } return this;
  }
  cyl(r0, r1, h, seg = 10, x = 0, y = 0, z = 0, cap = true) { this.lathe([[r0, 0], [r1, h]], seg, x, y, z); if (cap) { this.lathe([[r1, h], [0.0001, h]], seg, x, y, z); } return this; }
  sph(r, seg = 10, x = 0, y = 0, z = 0, sy = 1) { const p = []; const m = Math.max(4, seg >> 1); for (let i = 0; i <= m; i++) { const a = -Math.PI / 2 + i / m * Math.PI; p.push([Math.max(1e-4, Math.cos(a) * r), Math.sin(a) * r * sy]); } return this.lathe(p, seg, x, y, z); }
  // 点列に沿った管
  tube(pts, r, seg = 6, closed = false) {
    const base = this.p.length / 3, n = pts.length, up = new V3(0, 1, 0), rad = typeof r === 'function' ? r : () => r; let N = null;
    for (let i = 0; i < n; i++) { const a = new V3(...pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]), b = new V3(...pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]), t = b.sub(a).normalize(); if (!N) N = Math.abs(t.y) > .95 ? new V3(1, 0, 0) : up.clone(); N.addScaledVector(t, -N.dot(t)).normalize(); const B = new V3().crossVectors(t, N);
      for (let j = 0; j <= seg; j++) { const w = j / seg * TAU, c = Math.cos(w), s = Math.sin(w), nx = N.x * c + B.x * s, ny = N.y * c + B.y * s, nz = N.z * c + B.z * s, q = rad(i / (n - 1)); this.v(pts[i][0] + nx * q, pts[i][1] + ny * q, pts[i][2] + nz * q, nx, ny, nz, j / seg, i / (n - 1)); } }
    const m = closed ? n : n - 1; for (let i = 0; i < m; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = base + ((i + 1) % n) * (seg + 1) + j; this.i.push(a, a + 1, b, a + 1, b + 1, b); } return this;
  }
  torus(R, r, seg = 16, s2 = 6, x = 0, y = 0, z = 0, ax = 'z') { const p = []; for (let i = 0; i < seg; i++) { const a = i / seg * TAU, c = Math.cos(a) * R, s = Math.sin(a) * R; p.push(ax === 'z' ? [x + c, y + s, z] : ax === 'x' ? [x, y + s, z + c] : [x + c, y, z + s]); } return this.tube(p, r, s2, true); }
  // 輪郭(x,y)を奥行きdで押し出す（凸形）
  prism(o, d, z = 0) { const n = o.length; for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; this.quad([a[0], a[1], z + d / 2], [a[0], a[1], z - d / 2], [b[0], b[1], z - d / 2], [b[0], b[1], z + d / 2]); } for (const s of [1, -1]) { const b0 = this.v(o[0][0], o[0][1], z + s * d / 2, 0, 0, s); for (let i = 1; i < n; i++) this.v(o[i][0], o[i][1], z + s * d / 2, 0, 0, s); for (let i = 1; i < n - 1; i++) s > 0 ? this.i.push(b0, b0 + i, b0 + i + 1) : this.i.push(b0, b0 + i + 1, b0 + i); } return this; }
  // 格子面。f(u,v)=[x,y,z]
  grid(nu, nv, f, flip = false) { const b = this.p.length / 3, e = 1e-3, A = new V3(), B = new V3(); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v), pu = f(Math.min(1, u + e), v), pu0 = f(Math.max(0, u - e), v), pv = f(u, Math.min(1, v + e)), pv0 = f(u, Math.max(0, v - e)); A.set(pu[0] - pu0[0], pu[1] - pu0[1], pu[2] - pu0[2]); B.set(pv[0] - pv0[0], pv[1] - pv0[1], pv[2] - pv0[2]); A.cross(B).normalize(); if (flip) A.negate(); this.v(...p, A.x, A.y, A.z, u, v); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; flip ? this.i.push(a, c, a + 1, a + 1, c, c + 1) : this.i.push(a, a + 1, c, a + 1, c + 1, c); } return this; }
  get tris() { return this.i.length / 3; }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('mt', new THREE.Float32BufferAttribute(this.m, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.i); return g; }
}

// 葉っぱのカードで木の枝葉を作る。cl=[{c,r,n}], size=カードの大きさ, cell=葉アトラスの番号
export function foliage(cl, size, cell, seed = 1, keep = 1, crown = null) {
  const r = RNG(seed), p = [], n = [], uv = [], cen = [], ix = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (const k of cl) { const N = Math.max(2, Math.round(k.n * keep)), sz = size / Math.sqrt(keep) * (keep < .4 ? .92 : 1); for (let i = 0; i < N; i++) {
    const y = 1 - (i + .5) / N * 2, rr = Math.sqrt(1 - y * y), a = i * ga + r() * .8, d = new V3(Math.cos(a) * rr, y, Math.sin(a) * rr), sc = .72 + r() * .34, c = new V3(k.c[0] + d.x * k.r[0] * sc, k.c[1] + d.y * k.r[1] * sc, k.c[2] + d.z * k.r[2] * sc);
    const f = d.clone().add(new V3(r() - .5, r() - .5, r() - .5).multiplyScalar(1.5)).normalize(), t = new V3(r() - .5, r() * .6, r() - .5).cross(f).normalize(), b = new V3().crossVectors(f, t), s = sz * (.75 + r() * .5) * .5, o = p.length / 3, cx = cell & 1, cy = cell >> 1, m = .004, fl = r() < .5 ? 1 : 0;
    const cr = crown || k.c; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = new V3().copy(c).addScaledVector(t, u * s).addScaledVector(b, v * s), nn = new V3(q.x - cr[0], (q.y - cr[1]) * 1.1 + .25, q.z - cr[2]).normalize().lerp(d, .35).normalize(); p.push(q.x, q.y, q.z); n.push(nn.x, nn.y, nn.z); cen.push(c.x, c.y, c.z); uv.push((cx + (fl ? (1 - u) / 2 : (u + 1) / 2) * (1 - 2 * m) + m) / 2, (cy + ((v + 1) / 2) * (1 - 2 * m) + m) / 2); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
  } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('cen', new THREE.Float32BufferAttribute(cen, 3)); g.setIndex(ix); return g;
}
