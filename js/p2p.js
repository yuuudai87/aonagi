// Claude の外（GitHub Pages など）で開いたときの通信路。
// PeerJS で端末どうしを直接つなぐ。合言葉ごとに最大 MAX 人。
const MAX = 8, PRE = 'aonagi-v1-', now = () => Date.now();

function loadPeer() {
  if (self.Peer) return Promise.resolve(self.Peer);
  return new Promise((ok, ng) => { const s = document.createElement('script'); s.src = new URL('./vendor/peerjs.min.js', import.meta.url).href; s.onload = () => self.Peer ? ok(self.Peer) : ng(new Error('no Peer')); s.onerror = ng; document.head.appendChild(s); });
}
const slotOf = id => +String(id).split('-').pop();

export class P2PTransport {
  constructor(Peer) { this.Peer = Peer; this.kind = 'p2p'; this.s = null; this.full = {}; }
  static async open() { return new P2PTransport(await loadPeer()); }

  // 空いている番号の ID を取る（取られていたら次へ）
  claim(room) {
    const try1 = k => new Promise(res => {
      const p = new this.Peer(room + '-' + k, { debug: 0 }); let done = false;
      const fin = v => { if (done) return; done = true; clearTimeout(t); res(v); };
      const t = setTimeout(() => { p.destroy(); fin(null); }, 12000);
      p.on('open', () => fin(p));
      p.on('error', e => { if (done) return; p.destroy(); fin(e && e.type === 'unavailable-id' ? 'taken' : null); });
    });
    return (async () => { for (let k = 0; k < MAX; k++) { const r = await try1(k); if (r === 'taken') continue; if (!r) return null; return r; } return null; })();
  }

  async join(code, cb, lost) {
    await this.leave();
    const room = PRE + code, s = { room, conns: new Map(), pres: new Map(), seen: new Map(), dead: false, cb, lost, timers: [] };
    this.s = s;
    const peer = await this.claim(room);
    if (!peer) { this.s = null; throw new Error('room full or offline'); }
    if (s.dead) { peer.destroy(); return; }
    s.peer = peer; s.me = peer.id; s.slot = slotOf(peer.id);
    peer.on('connection', c => this.setup(s, c));
    peer.on('error', () => { }); // 相手がいない番号へのダイヤルなどは無視
    peer.on('disconnected', () => { if (!s.dead && !peer.destroyed) setTimeout(() => { try { if (!s.dead && !peer.destroyed && peer.disconnected) peer.reconnect(); } catch { } }, 1500); });
    peer.on('close', () => { if (!s.dead) { s.dead = true; this.s = null; lost?.(); } });
    // 自分より小さい番号の人へこちらからつなぐ（大きい番号の人は向こうからつないでくる）
    const dial = () => { if (s.dead || peer.disconnected) return; for (let k = 0; k < s.slot; k++) { const id = room + '-' + k; if (!s.conns.has(id)) this.setup(s, peer.connect(id, { serialization: 'json' }), true); } };
    dial(); s.timers.push(setInterval(dial, 4000));
    // しばらく何も届かない相手は外す
    s.timers.push(setInterval(() => { const t = now(); for (const [id, c] of s.conns) if (c.open && t - (s.seen.get(id) || 0) > 9000) { c.close(); this.drop(s, id, c); } }, 2000));
    this.emit(s);
  }

  setup(s, c, out) {
    if (!c) return;
    const id = c.peer;
    if (out) s.conns.set(id, c); // ダイヤル中も二重につながないよう印をつける
    const tm = setTimeout(() => { if (!c.open) { try { c.close(); } catch { } this.drop(s, id, c); } }, 10000);
    c.on('open', () => { clearTimeout(tm); if (s.dead) return c.close(); const old = s.conns.get(id); if (old && old !== c) { try { old.close(); } catch { } } s.conns.set(id, c); s.seen.set(id, now()); try { c.send({ t: 'p', d: this.full }); } catch { } });
    c.on('data', m => { if (s.dead || !m || m.t !== 'p' || typeof m.d !== 'object') return; s.seen.set(id, now()); s.pres.set(id, { ...(s.pres.get(id) || {}), ...m.d }); this.emit(s); });
    c.on('close', () => { clearTimeout(tm); this.drop(s, id, c); });
    c.on('error', () => { clearTimeout(tm); this.drop(s, id, c); });
  }

  drop(s, id, c) { if (s.conns.get(id) !== c) return; s.conns.delete(id); s.seen.delete(id); if (s.pres.delete(id)) this.emit(s); }
  emit(s) { if (s.dead) return; const l = []; for (const [id, d] of s.pres) if (s.conns.get(id)?.open) l.push({ id, d }); try { s.cb(l, s.me); } catch (e) { console.warn(e); } }

  publish(p) { this.full = { ...this.full, ...p }; const s = this.s; if (!s || s.dead) return; for (const c of s.conns.values()) if (c.open) { try { c.send({ t: 'p', d: p }); } catch { } } }

  async leave() { const s = this.s; this.s = null; this.full = {}; if (!s) return; s.dead = true; s.timers.forEach(clearInterval); for (const c of s.conns.values()) { try { c.close(); } catch { } } try { s.peer?.destroy(); } catch { } }
}

// Claude の中（room が使えるとき）はそちらを使う
if (!(self.claude && self.claude.use)) self.NAGI_TRANSPORT = () => P2PTransport.open();
