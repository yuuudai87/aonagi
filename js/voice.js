// 町の人の声。音声ファイル(1声=1〜2束)から、必要なセリフだけを切り出して鳴らす。
// まだ届いていないとき・鳴らせないときは、口の形をまねた合成音で代わりをする
import { KEYS, LINES, DUR, DIALOG, PACK } from './voicedata.js';
import { clamp, lerp, hash2 } from './util.js';
export { DIALOG, DUR, LINES };
const BY = {}, SPN = ['m0', 'm1', 'm2', 'm3', 'f0', 'f1', 'f2', 'f3'], OWN = SPN.map(() => []); LINES.forEach(([k, g, , s], i) => { const n = KEYS[k]; if (s !== undefined) { OWN[s].push([n.slice(3), i]); return; } const b = BY[n] || (BY[n] = [[], [], []]); if (g === 0) { b[1].push(i); b[2].push(i); } else b[g].push(i); });
const SP = { m: ['m0', 'm1', 'm2', 'm3'], f: ['f0', 'f1', 'f2', 'f3'] }, TK = { m0: 'm0', m1: 'm0', m2: 'm3', m3: 'm3', f0: 'f0', f1: 'f1', f2: 'f0', f3: 'f1' };
const TAB = {}; for (const n in PACK) { const [d, len, du] = PACK[n], t = TAB[n] = new Map(); let id = 0, off = 0; d.forEach((q, i) => { id += q; t.set(id, [off, len[i], du[i] / 100]); off += len[i]; }); }
export const lineText = i => LINES[i][2], lineDur = i => DUR[i] / 100;
export class Voice {
  constructor(G) { this.G = G; this.p = new Map(); this.b = new Map(); this.on = []; this.last = {}; this.q = []; this.loading = 0; }
  // 個人番号と性別から声を決める。年をとった人は低めの声
  of(id, g, age = 0) { const h = hash2(id * 3.7 + 1, 17), s = SP[g][age > .5 ? (g === 'm' ? 1 : 2) : Math.floor(h * 4) % 4]; return { sp: s, pt: .95 + .11 * hash2(id * 1.3, 5) - (age > .5 ? .05 : 0) }; }
  has(k) { return !!BY[k]; }
  pick(k, g = 'm') { const l = BY[k]?.[g === 'f' ? 2 : 1]; if (!l || !l.length) return -1; let i, n = 0; do { i = l[Math.floor(Math.random() * l.length)]; } while (i === this.last[k] && l.length > 1 && n++ < 6); this.last[k] = i; return i; }
  // 話しかけたときのひとこと。場所・時間・天気に合う文を、その声の持ち文から選ぶ
  small(vo, c) { const ok = { any: 1, am: c.hour > 4 && c.hour < 10, day: c.hour >= 8 && c.hour < 17, ev: c.hour > 18 || c.hour < 4, rain: c.rain, dog: c.dog, old: c.old, [c.zone]: 1 }, l = OWN[SPN.indexOf(vo.sp)].filter(q => ok[q[0]]), sp = l.filter(q => q[0] !== 'any'); if (!l.length) return -1; let i, n = 0; do { const s = sp.length && Math.random() < .5 ? sp : l; i = s[Math.floor(Math.random() * s.length)][1]; } while (i === this.lastS && n++ < 5); return this.lastS = i; }
  load(name) { let e = this.p.get(name); if (e) return e; e = { d: null }; this.p.set(name, e); const go = () => { this.loading++; fetch(`./assets/voice/${name}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(d => { e.d = d; }).catch(() => { setTimeout(() => this.p.delete(name), 20000); }).finally(() => { this.loading--; this.q.shift()?.(); }); }; if (this.loading < 2) go(); else this.q.push(go); return e; }
  // 文 i を、場所(x,y,z)から声 vo で話す。o: {vol, radio, far}
  play(i, vo, x, y, z, o = {}) {
    const S = this.G.snd, set = this.G.save.set, V = (set.voice ?? 1) * (o.vol ?? 1); if (!S.on || V <= 0 || i < 0) return; const c = this.G.cam.position, d = Math.hypot(x - c.x, y - c.y, z - c.z), R = o.far || 34; if (d > R || this.on.length > 5) return; const k = LINES[i][0], talk = KEYS[k] === 'd', name = talk ? TK[vo.sp] + 'd' : LINES[i][3] !== undefined ? vo.sp + 's' : TAB[vo.sp + 'x']?.has(i) ? vo.sp + 'x' : vo.sp + 'r', t = TAB[name]?.get(i); const amp = V * Math.pow(clamp(1 - d / R), 1.5); if (!t) return this.babble(LINES[i][2], vo, amp, x, z);
    const e = this.load(name); if (!e.d) return this.babble(LINES[i][2], vo, amp * .8, x, z); const key = name + i, go = buf => { if (!buf || !S.on) return; const C = S.c, s = C.createBufferSource(), g = C.createGain(); s.buffer = buf; s.playbackRate.value = vo.pt * (o.pitch || 1); g.gain.value = amp * 1.15; s.connect(g); let out = g; if (o.radio) { const b = C.createBiquadFilter(), w = C.createWaveShaper(), cv = new Float32Array(65); for (let q = 0; q < 65; q++) cv[q] = Math.tanh((q / 32 - 1) * 4); w.curve = cv; b.type = 'bandpass'; b.frequency.value = 1500; b.Q.value = .8; g.connect(w); w.connect(b); out = b; } if (C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = this.pan(x, z); out.connect(p); out = p; } out.connect(S.fx); if (d > 7 && !o.radio) { const r = C.createGain(); r.gain.value = clamp(d / 40, 0, .5); out.connect(r); r.connect(S.rv); } s.start(); this.on.push(s); s.onended = () => { const q = this.on.indexOf(s); if (q >= 0) this.on.splice(q, 1); }; };
    const B = this.b.get(key); if (B) return go(B); try { const p = S.c.decodeAudioData(e.d.slice(t[0], t[0] + t[1])); p?.then?.(b => { this.b.set(key, b); if (this.b.size > 70) this.b.delete(this.b.keys().next().value); go(b); }).catch(() => { }); } catch { }
  }
  pan(x, z) { const c = this.G.cam, e = c.matrixWorld.elements, dx = x - c.position.x, dz = z - c.position.z, l = Math.hypot(dx, dz) || 1; return clamp((dx * e[0] + dz * e[2]) / l * .7, -.8, .8); }
  // 声のかわりの合成音: 文の長さと「！」「？」から、母音のつながりを作る
  babble(t, vo, v, x, z) {
    const S = this.G.snd; if (!S.on || v < .02) return; const n = Math.min(16, Math.max(2, Math.round(t.length * .85))), f = vo.sp[0] === 'f', b = (f ? 225 : 118) * vo.pt * ({ m1: .84, m3: 1.18, f2: .84, f3: 1.14 }[vo.sp] || 1), ex = /！/.test(t) ? 1.25 : 1, qs = /？/.test(t), F = [[800, 1250], [310, 2300], [350, 1100], [500, 1900], [470, 820]], t0 = S.c.currentTime + .01, d = .105 / ex; let h = 7; for (let i = 0; i < n; i++) { h = (h * 31 + t.charCodeAt(i % t.length)) % 9973; const q = F[h % 5], k = f ? 1.17 : 1, p = b * ex * (1.12 - .22 * i / n + (qs && i > n - 3 ? .35 : 0) + (h % 7) * .012); if (h % 6 === 0) continue; S.cry(t0 + i * d, [p, p * 1.03, p * .98], d * 1.15, .20 * v, [q[0] * k, q[0] * k], { q: 4, dry: .10, a: .15 }); S.cry(t0 + i * d, [p, p * 1.03], d * 1.1, .10 * v, [q[1] * k, q[1] * k], { q: 7, a: .15 }); }
  }
  text(i, f) { if (LINES[i]) f(LINES[i][2]); }
  stop() { for (const s of this.on) try { s.stop(); } catch { } this.on.length = 0; }
}
