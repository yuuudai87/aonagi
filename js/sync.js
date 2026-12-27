// 友達との共有。自分のまわりで動いている人・警官・パトカー・ヘリを配り、友達の分を表示する。
// けが・銃声・声はできごととして送り、当たったかどうかは「撃った側」、減る体力は「撃たれた側」が決める
import * as THREE from 'three';
import * as L from './layout.js';
import { Person, randLook, recipe } from './people.js';
import { npcLook, HAT_OF } from './social.js';
import { ANIM, HCOL, VSP } from './main.js';
import { WP, WLIST } from './combat.js';
import { CARS } from './carmodel.js';
import { RNG, clamp, damp, dampAng, angDiff } from './util.js';
const KIND = ['civ', 'drv', 'cop', 'swat', 'gang', 'guard', 'clerk', 'waiter', 'medic', 'banker', 'nurse', 'chef'], hyp = Math.hypot, num = v => { v = +v; return isFinite(v) ? v : 0; };
const M = new THREE.Matrix4();
export class Sync {
  constructor(G) { this.G = G; this.others = []; this.hide = new Set(); this.m = new Map(); this.cs = new Map(); this.t = 0; this.last = {}; }
  // 友達の帽子・めがね・覆面
  gear(q) { const w = Array.isArray(q.d?.wr) ? q.d.wr : null, l = []; if (w) { if (w[3]) l.push([4, [.03, .03, .035]]); else { if (w[0]) l.push([clamp(w[0] | 0, 0, 11), HCOL[clamp(w[1] | 0, 0, HCOL.length - 1)]]); if (w[2]) l.push([w[2] === 1 ? 7 : 8, null]); } } return { hat: l.length > 0, list: l }; }
  outfit() { const s = this.G.save; this.G.net.set('wr', [s.hat?.[0] || 0, s.hat?.[1] || 0, s.glass || 0, s.mask ? 1 : 0]); }
  update(dt) {
    const G = this.G, N = G.net, on = N.mode === 'online' && N.peers.size > 0; if ((this.t -= dt) < 0) { this.t = .2; if (on) this.send(); this.read(); }
    for (const o of this.others) { const k = 1 - Math.exp(-dt * 9), px = o.x, pz = o.z; o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.y += (o.ty - o.y) * k; o.yaw += angDiff(o.yaw, o.tyaw) * k; o.sp = damp(o.sp, hyp(o.x - px, o.z - pz) / Math.max(dt, .004), 8, dt); } for (const c of this.cs.values()) { const k = 1 - Math.exp(-dt * 8); c.x += (c.t[1] / 10 - c.x) * k; c.y += (c.t[2] / 10 - c.y) * k; c.z += (c.t[3] / 10 - c.z) * k; c.yaw += angDiff(c.yaw, c.t[4] / 50) * k; c.spin = (c.spin || 0) + c.t[5] / 10 * dt / .33; }
  }
  send() {
    const G = this.G, N = G.net, p = G.pos(), l = []; for (const a of G.social.list) { if (a.inCar) continue; const d = hyp(a.x - p.x, a.z - p.z); if (d > 95) continue; l.push([d - (a.hostile || a.out || a.ctl ? 60 : 0), a]); } l.sort((a, b) => a[0] - b[0]); const ag = l.slice(0, 12).map(([, a]) => { const c = a.src; return [a.id, Math.max(0, KIND.indexOf(c ? 'civ' : a.k === 'civ' ? 'drv' : a.k)), c ? c.id : a.seed | 0, Math.round(a.x * 10), Math.round(a.y * 10), Math.round(a.z * 10), Math.round(a.yaw * 30), Math.max(0, ANIM.indexOf(a.hitT > 0 && !a.flat ? 'hit' : a.an)), a.wp ? WLIST.indexOf(a.wp) : 0, (a.flat ? 1 : 0) + (a.arm ? 2 : 0) + (a.per.look.g === 'f' ? 4 : 0)]; });
    if (ag.length || this.last.ag) N.set('ag', ag.length ? ag : null); this.last.ag = ag.length; const pu = G.police.cars.slice(0, 5).map(u => [u.v.type, Math.round(u.v.x * 10), Math.round(u.v.y * 10), Math.round(u.v.z * 10), Math.round(u.v.yaw * 50), Math.round(u.v.fwd * 10), Math.round(u.v.steer * 50), u.on && u.hp > 0 ? 1 : 0, u.id % 1e5, u.v.paint]); if (pu.length || this.last.pu) N.set('pu', pu.length ? pu : null); this.last.pu = pu.length; const h = G.police.heli; if (h || this.last.hl) N.set('hl', h ? [Math.round(h.x * 10), Math.round(h.y * 10), Math.round(h.z * 10), Math.round(h.yaw * 50)] : null); this.last.hl = !!h;
  }
  read() {
    const G = this.G, seen = new Set(), sc = new Set(); this.hide.clear(); for (const q of G.net.peers.values()) { const l = q.d?.ag; if (Array.isArray(l)) for (const e of l.slice(0, 12)) { if (!Array.isArray(e)) continue; const id = q.id + ':' + num(e[0]), k = KIND[clamp(e[1] | 0, 0, KIND.length - 1)]; if (k === 'civ') { const c = G.crowd.p[e[2] | 0]; if (!c || c.ag) continue; this.hide.add(c.id); } seen.add(id); let o = this.m.get(id); const x = num(e[3]) / 10, y = num(e[4]) / 10, z = num(e[5]) / 10; if (!o) { let per; const s = e[2] | 0; if (k === 'civ') { const c = G.crowd.p[s]; per = new Person(randLook(RNG(c.id * 97 + 5), c.zn)); per.ph = (c.id * .618) % 6; per.rc = recipe(c.id * 31 + 7); } else if (k === 'drv') { per = new Person(randLook(RNG(s * 71 + (e[9] & 4 ? 3 : 4)), 'M')); per.rc = recipe(s); } else { per = new Person(npcLook(k, s)); per.rc = recipe(s * 53 + 11); } o = { own: q.id, id: num(e[0]), k, per, x, y, z, yaw: num(e[6]) / 30, sp: 0, hat: HAT_OF[k] || null }; per.wantHead = !!o.hat; this.m.set(id, o); } o.tx = x; o.ty = y; o.tz = z; o.tyaw = num(e[6]) / 30; o.an = ANIM[clamp(e[7] | 0, 0, ANIM.length - 1)] || 'idle'; o.wp = WLIST[clamp(e[8] | 0, 0, WLIST.length - 1)]; o.flat = !!(e[9] & 1); o.arm = !!(e[9] & 2); if (hyp(o.x - x, o.z - z) > 12) { o.x = x; o.y = y; o.z = z; } }
      const pu = q.d?.pu; if (Array.isArray(pu)) for (const e of pu.slice(0, 5)) { if (!Array.isArray(e)) continue; const id = q.id + 'c' + num(e[8]); sc.add(id); let c = this.cs.get(id); if (!c) this.cs.set(id, c = { x: num(e[1]) / 10, y: num(e[2]) / 10, z: num(e[3]) / 10, yaw: num(e[4]) / 50 }); c.t = e.map(num); c.t[0] = clamp(c.t[0] | 0, 0, CARS.length - 1); } }
    for (const k of this.m.keys()) if (!seen.has(k)) this.m.delete(k); for (const k of this.cs.keys()) if (!sc.has(k)) this.cs.delete(k); this.others = [...this.m.values()];
  }
  // ぶつかる相手として、友達のパトカーも入れる
  boxes(o, p) { for (const c of this.cs.values()) if (Math.abs(c.x - p.x) < 16 && Math.abs(c.z - p.z) < 16) { const s = CARS[c.t[0]].s; o.push({ type: c.t[0], x: c.x, y: c.y, z: c.z, yaw: c.yaw, vx: 0, vz: 0, len: s.len, hw: s.hw, mass: (s.mass || 1.2) * 1.2, peer: 1 }); } }
  draw(P, cam, dt, t) { const CB = this.G.combat; for (const o of this.others) { const d = hyp(o.x - cam.x, o.y + 1 - cam.y, o.z - cam.z); if (d > 110) continue; const W = WP[o.wp]; o.per.shut = o.flat; o.per.m.makeRotationY(o.yaw).setPosition(o.x, o.y, o.z); o.per.pose(o.an, dt, o.sp, t, { arm: o.arm && W && W.k === 'gun' ? { k: W.arm, fore: W.fore, pit: 0 } : null }); P.add(o.per, d); if (o.wp && o.wp !== 'fist') CB.hold(o.per, o.wp, d); if (o.hat) CB.wear(o.per, o.hat, d); } }
  cars(S, COL, n, dt) { for (const c of this.cs.values()) { M.makeRotationY(c.yaw).setPosition(c.x, c.y, c.z); S.add(c.t[0], M, COL[clamp(c.t[9] | 0, 0, COL.length - 1)], n + (c.t[7] ? 8 : 0), c.t[6] / 50, c.spin || 0, null, null); } }
  // ---- 届いたできごと ----
  event(p, t, a) {
    const G = this.G; if (t === 'v') { const i = num(a[0]) | 0; G.voice.play(i, { sp: VSP[clamp(num(a[1]) | 0, 0, 7)], pt: clamp(num(a[2]) || 1, .8, 1.2) }, p.x, p.y + 1.6, p.z, {}); G.voice.text(i, s => { p.chat = s; p.chatT = G.time + 2.4; }); }
    else if (t === 'g') { const k = WLIST[clamp(num(a[0]) | 0, 0, WLIST.length - 1)], w = WP[k]; if (!w || w.k !== 'gun') return; const [x, y, z, X, Y, Z] = a.slice(1, 7).map(num); G.snd.play(w.snd, G.att(x, z, 110)); G.combat.tracer(x, y, z, X, Y, Z, w.stun); if (!w.stun) { const d = hyp(X - x, Y - y, Z - z) || 1; G.combat.flash({ x, y, z }, { x: (X - x) / d, y: (Y - y) / d, z: (Z - z) / d }); } }
    else if (t === 'd') { if (a[0] !== G.net.id || !G.pvp) return; const k = ['gun', 'stun', 'fist'][clamp(num(a[2]) | 0, 0, 2)]; if (hyp(p.x - G.pos().x, p.z - G.pos().z) > 320) return; const was = !!G.vit.dead; if (k === 'gun') { const q = G.pos(); G.combat.blood(q.x, q.y + 1.2, q.z, num(a[3]), num(a[4]), 5); } G.vit.hurt(clamp(num(a[1]), 0, 100), { kind: k, dx: num(a[3]), dz: num(a[4]), by: p }); if (!was && G.vit.dead) G.net.emit('k', p.id); }
    else if (t === 'ad') { if (a[0] !== G.net.id) return; const o = G.social.list.find(q => q.id === num(a[1])); if (o) G.social.hurt(o, clamp(num(a[2]), 0, 320), { kind: ['gun', 'stun', 'fist'][clamp(num(a[3]) | 0, 0, 2)], dx: num(a[4]), dz: num(a[5]), by: p, x: o.x, y: o.y + 1.3, z: o.z }); }
    else if (t === 'k') { const me = a[0] === G.net.id; G.ui.log(me ? 'あなた' : G.nameOf(p), me ? `が ${G.nameOf(p)} を倒した` : 'がやられた'); if (me) { G.combat.mark(true); G.earn(60, '勝負に勝った', true); } }
    else if (t === 'x') G.combat.explode(num(a[0]), num(a[1]), num(a[2]), p); else G.heist.event?.(p, t, a);
  }
}
