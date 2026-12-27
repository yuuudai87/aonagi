// 友達との同期。各自が「自分の状態」だけを配り、相手の状態は少し過去の時刻でなめらかに再生する
import { clamp, lerp, angDiff, hashStr } from './util.js';
const now = () => Date.now();
const wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

// Claude の room 機能を使う通信路
class RoomTransport {
  constructor(room) { this.room = room; this.kind = 'room'; }
  static async open() { try { const c = self.claude; if (!c || !c.use) return null; const r = await wait(c.use('room'), 70000); return r ? new RoomTransport(r) : null; } catch { return null; } }
  async join(code, cb, lost) { await this.leave(); const h = await this.room.join('nagi-' + code); this.h = h; this.un = h.onPeers(ch => cb(ch.peers.filter(p => !p.sameTab && p.kind === 'viewer').map(p => ({ id: p.peer, d: p.presence })), ch.peers.find(p => p.sameTab)?.peer), () => lost()); }
  publish(p) { this.h?.presence(p).catch(() => { }); }
  async leave() { this.un?.(); this.un = null; const h = this.h; this.h = null; if (h) await h.leave().catch(() => { }); }
}

export class Net {
  constructor() { this.t = null; this.mode = 'solo'; this.peers = new Map(); this.me = {}; this.code = ''; this.off = 0; this.join0 = now(); this.seq = 0; this.ev = []; this.acc = 0; this.onEvent = () => { }; this.onJoin = () => { }; this.onLeave = () => { }; this.samples = []; this.w = null; this.ready = this.open(); this.id = 'me'; }
  async open() { const P = self.NAGI_TRANSPORT; this.t = P ? await P().catch(() => null) : await RoomTransport.open(); this.onAvail?.(!!this.t); return !!this.t; }
  time() { return (now() + this.off) / 1000; } // 部屋の共通時刻（秒）
  async join(code) { if (!this.t) return false; const c = hashStr(code.normalize('NFKC').trim().toLowerCase()).toString(36); this.leaveLocal(); this.join0 = now(); try { await this.t.join(c, (l, id) => { if (id) this.id = id; this.peersIn(l); }, () => { this.mode = 'solo'; this.leaveLocal(); this.onLost?.(); }); } catch (e) { return false; } this.mode = 'online'; this.code = code; this.dirtyAll = true; return true; }
  async leave() { this.mode = 'solo'; this.leaveLocal(); await this.t?.leave(); }
  leaveLocal() { for (const p of this.peers.values()) this.onLeave(p); this.peers.clear(); this.samples.length = 0; }
  set(k, v) { this.me[k] = v; (this.patch || (this.patch = {}))[k] = v; }
  emit(type, ...a) { this.ev.push([++this.seq, type, ...a]); if (this.ev.length > 7) this.ev.shift(); this.set('ev', this.ev.slice()); this.acc = 9; }
  tick(dt, state) { // 状態は毎秒12回
    this.acc += dt; if (this.mode !== 'online' || this.acc < 1 / 12) return; this.acc = 0; const p = this.dirtyAll ? { ...this.me } : this.patch || {}; this.dirtyAll = false; this.patch = null; p.s = [Math.round(this.time() * 1000) % 1e8, ...state]; p.j = this.join0; if (this.w !== null) p.w = this.w; this.t.publish(p);
  }
  get leader() { let id = this.id, j = this.join0; for (const p of this.peers.values()) if (typeof p.d.j === 'number' && (p.d.j < j || (p.d.j === j && p.id < id))) { j = p.d.j; id = p.id; } return id; }
  peersIn(list) {
    const seen = new Set(); for (const { id, d } of list) { if (!d || !Array.isArray(d.s)) continue; seen.add(id); let p = this.peers.get(id); if (!p) { p = { id, buf: [], evs: Math.max(0, ...(d.ev || []).map(e => +e[0] || 0)), d, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, mode: 0, new: true }; this.peers.set(id, p); p.d = d; this.push(p, d.s); this.onJoin(p); this.dirtyAll = true; } p.d = d; this.push(p, d.s);
      if (Array.isArray(d.ev)) for (const e of d.ev) if (Array.isArray(e) && +e[0] > p.evs) { p.evs = +e[0]; try { this.onEvent(p, e[1], e.slice(2)); } catch (x) { console.warn(x); } } }
    for (const [id, p] of this.peers) if (!seen.has(id)) { this.peers.delete(id); this.onLeave(p); }
    // いちばん古参の人の時計に合わせる
    const L = this.peers.get(this.leader); if (L) { const k = +L.d.s[0], m = now() % 1e8; let q = k - m; if (q > 5e7) q -= 1e8; if (q < -5e7) q += 1e8; if (L.ls !== k) { L.ls = k; this.samples.push(q); if (this.samples.length > 40) this.samples.shift(); const best = Math.max(...this.samples); this.off += Math.abs(best - this.off) > 400 ? best - this.off : (best - this.off) * .08; } if (typeof L.d.w === 'number') this.w = L.d.w; }
  }
  push(p, s) { const b = p.buf, t = +s[0]; if (!isFinite(t) || s.length < 9 || s.some((v, i) => i < 9 && !isFinite(v))) return; if (b.length && b.at(-1).t === t) return; b.push({ t, m: s[1], x: clamp(s[2], -9e3, 9e3), y: clamp(s[3], -200, 2e3), z: clamp(s[4], -9e3, 9e3), yaw: s[5], vx: s[6], vy: s[7], vz: s[8], e: s.slice(9) }); if (b.length > 14) b.shift(); p.seen = now(); }
  // 相手の姿を 150ms 過去の時刻で補間
  sample(dt) {
    const T = (this.time() * 1000 - 150) % 1e8; for (const p of this.peers.values()) { const b = p.buf; if (!b.length) continue; let i = b.length - 1; while (i > 0 && b[i].t > T) i--; const a = b[i], c = b[i + 1]; let x, y, z, yaw, vx = a.vx, vy = a.vy, vz = a.vz; if (c && c.t > a.t && Math.hypot(c.x - a.x, c.z - a.z) < 40 && a.m === c.m) { const h = (c.t - a.t) / 1000, u = clamp((T - a.t) / (c.t - a.t)), u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2; x = h0 * a.x + h1 * h * a.vx + h2 * c.x + h3 * h * c.vx; z = h0 * a.z + h1 * h * a.vz + h2 * c.z + h3 * h * c.vz; y = lerp(a.y, c.y, u); yaw = a.yaw + angDiff(a.yaw, c.yaw) * u; vx = lerp(a.vx, c.vx, u); vz = lerp(a.vz, c.vz, u); } else { const u = clamp((T - a.t) / 1000, 0, .35); x = a.x + a.vx * u; y = a.y + (a.m === 1 ? 0 : a.vy * u * .5); z = a.z + a.vz * u; yaw = a.yaw; }
      const k = p.new || Math.hypot(x - p.x, z - p.z) > 12 || p.mode !== a.m ? 1 : 1 - Math.exp(-dt * 22); p.new = false; p.x += (x - p.x) * k; p.y += (y - p.y) * k; p.z += (z - p.z) * k; p.yaw += angDiff(p.yaw, yaw) * k; p.vx = vx; p.vy = vy; p.vz = vz; p.mode = a.m; p.e = a.e; }
  }
}
