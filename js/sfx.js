// 戦い・警察・店の効果音。すべてその場で合成する（素材ファイルは使わない）
const R = Math.random, vr = (a = .06) => 1 + (R() - .5) * 2 * a;
// 銃声: 破裂(高い雑音) + 押し(低い音) + 尾(ひびき)
const gun = (p, crack, body, tail, low) => (s, t, v) => { const q = vr(.05) * p; v = Math.min(1.1, v); s.noise(t, .045, .95 * v * crack, 'highpass', 1900 * q, .5); s.noise(t, .10, .85 * v * body, 'bandpass', 900 * q, .55, s.fx, 260); s.tone(low * q, t, .13, .75 * v * body, 'triangle', s.fx, .001, low * .34); s.noise(t + .012, tail, .30 * v, 'lowpass', 1500 * q, .4, s.fx, 160); s.noise(t + .02, tail * 1.4, .34 * v, 'bandpass', 700 * q, .4, s.rv, 200); };
const click = (s, t, v, f, d = .03) => { s.noise(t, d, v, 'bandpass', f, 3); s.tone(f * .52, t, d * .8, v * .35, 'square', s.fx, .001); };
export const SFX = {
  gun1: gun(1.12, .8, .9, .28, 190), gun2: gun(1.3, .75, .7, .18, 210), gun3: gun(.72, .8, 1.25, .5, 120), gun4: gun(1.0, 1, 1, .36, 165), gun5: gun(.8, 1.15, 1.2, .8, 130),
  stun(s, t, v) { for (let i = 0; i < 13; i++) s.noise(t + i * .026 + R() * .006, .018, .42 * v, 'highpass', 3200 + R() * 2600, 1); s.tone(118, t, .34, .12 * v, 'sawtooth'); },
  reload(s, t, v) { click(s, t, .34 * v, 1500); click(s, t + .34, .30 * v, 1100, .05); s.noise(t + .3, .07, .10 * v, 'bandpass', 2600, 1); },
  reload2(s, t, v) { click(s, t, .30 * v, 1900); click(s, t + .09, .38 * v, 1300, .04); }, empty(s, t, v) { click(s, t, .24 * v, 2300, .02); },
  punch(s, t, v, x = 1) { const q = x * vr(.12); s.noise(t, .07, .60 * v, 'lowpass', 900 * q, .7, s.fx, 180); s.tone(150 * q, t, .10, .55 * v, 'sine', s.fx, .001, 58); s.noise(t, .025, .30 * v, 'bandpass', 2100 * q, 1); },
  metal(s, t, v) { const q = vr(.16); for (const [f, d] of [[620, .16], [1410, .11], [2330, .07]]) s.tone(f * q, t, d, .13 * v, 'square', s.fx, .001); s.noise(t, .05, .42 * v, 'bandpass', 1700 * q, .9); s.tone(105 * q, t, .09, .3 * v, 'triangle', s.fx, .001, 60); },
  glass(s, t, v) { s.noise(t, .09, .55 * v, 'highpass', 3600, .7); for (let i = 0; i < 16; i++) { const f = 2300 + R() * 5200; s.tone(f, t + R() * .38, .05 + R() * .12, .055 * v, 'sine', R() < .4 ? s.rv : s.fx, .001); } s.noise(t + .05, .34, .20 * v, 'highpass', 5200, .6); },
  ric(s, t, v) { const f = 2100 + R() * 1700; s.tone(f, t, .24, .10 * v, 'sine', s.fx, .001, f * (.42 + R() * .3)); s.noise(t, .03, .34 * v, 'bandpass', 3000, 1.4); },
  explode(s, t, v) { s.noise(t, .10, 1.0 * v, 'highpass', 900, .4); s.noise(t, 1.5, 1.05 * v, 'lowpass', 720, .4, s.fx, 55); s.tone(74, t, .95, .95 * v, 'sine', s.fx, .002, 24); s.noise(t + .05, 2.2, .55 * v, 'lowpass', 900, .3, s.rv, 90); for (let i = 0; i < 9; i++) s.noise(t + .25 + R() * 1.1, .05, .16 * v, 'bandpass', 900 + R() * 2400, 1.5); },
  kill(s, t, v) { s.tone(1180, t, .06, .10 * v, 'triangle'); s.tone(1770, t + .05, .12, .10 * v, 'triangle'); },
  star(s, t, v) { for (const [f, o] of [[587, 0], [880, .09], [1175, .18]]) { s.tone(f, t + o, .24, .11 * v, 'square', s.fx, .004); s.tone(f, t + o, .5, .05 * v, 'triangle', s.rv); } s.tone(73, t, .5, .35 * v, 'sine', s.fx, .003, 46); },
  star2(s, t, v) { s.tone(880, t, .2, .10 * v, 'triangle'); s.tone(587, t + .13, .42, .10 * v, 'triangle', s.fx, .005, 440); },
  alarm(s, t, v) { s.tone(980, t, .22, .20 * v, 'square', s.fx, .004); s.tone(740, t + .26, .22, .20 * v, 'square', s.fx, .004); },
  bell(s, t, v) { for (let i = 0; i < 8; i++) { s.tone(2090, t + i * .058, .06, .20 * v, 'square', s.fx, .001); s.tone(2790, t + i * .058, .05, .10 * v, 'sine', s.fx, .001); } },
  gulp(s, t, v) { s.noise(t, .05, .30 * v, 'highpass', 4000, .8); for (let i = 0; i < 3; i++) { const q = t + .45 + i * .38; s.tone(210 + R() * 40, q, .10, .20 * v, 'sine', s.fx, .01, 400 + R() * 60); s.noise(q, .06, .06 * v, 'lowpass', 600, 1); } },
  munch(s, t, v) { for (let i = 0; i < 4; i++) { const q = t + .1 + i * .30 + R() * .04; s.noise(q, .07, .22 * v, 'bandpass', 1500 + R() * 900, .8); s.noise(q + .05, .06, .12 * v, 'lowpass', 700, .8); } },
  cloth(s, t, v) { s.noise(t, .22, .16 * v, 'bandpass', 2400, .5, s.fx, 900); s.noise(t + .18, .16, .12 * v, 'bandpass', 3200, .5); }, spray(s, t, v) { for (const o of [0, .5, .95]) s.noise(t + o, .38, .26 * v, 'highpass', 4200, .5); },
  heal(s, t, v) { [659, 880, 1109, 1319].forEach((f, i) => s.tone(f, t + i * .07, .32, .07 * v, 'sine', i > 1 ? s.rv : s.fx)); },
  start(s, t, v) { for (let i = 0; i < 5; i++) s.noise(t + i * .075, .05, .20 * v, 'bandpass', 320 + (i % 2) * 90, 2); s.tone(58, t + .38, .55, .34 * v, 'sawtooth', s.fx, .04, 92); s.noise(t + .38, .4, .22 * v, 'lowpass', 520, .7); },
  thud(s, t, v) { s.noise(t, .16, .60 * v, 'lowpass', 420, .7, s.fx, 110); s.tone(92, t, .17, .55 * v, 'sine', s.fx, .002, 40); s.noise(t + .02, .10, .14 * v, 'bandpass', 1600, .8); },
  down(s, t, v) { s.tone(196, t, 1.1, .20 * v, 'triangle', s.fx, .01, 98); s.tone(147, t + .12, 1.5, .20 * v, 'sine', s.rv, .02, 73); s.tone(49, t, 1.2, .5 * v, 'sine', s.fx, .01, 30); },
  radio(s, t, v) { s.noise(t, .09, .20 * v, 'bandpass', 2100, 1.4); s.tone(1240, t + .10, .07, .09 * v, 'square'); s.noise(t + .2, .35, .07 * v, 'bandpass', 1700, 1.2); s.tone(1240, t + .58, .05, .07 * v, 'square'); },
};
export const extra = {
  // パトカーのサイレン(遠ざかると小さく)とヘリの羽音。k: 室内では小さくする
  siren(d, h, k = 1) {
    if (!this.on) return; const c = this.c; this.hk = Math.pow(Math.max(0, 1 - h / 230), 1.5) * k; const g = Math.pow(Math.max(0, 1 - d / 190), 1.7) * .17 * k; if (g < .001 && !this.sn) return;
    if (!this.sn) { const o = c.createOscillator(), o2 = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), f = c.createBiquadFilter(), a = c.createGain(); o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.value = o2.frequency.value = 640; l.type = 'sine'; l.frequency.value = .27; lg.gain.value = 235; l.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency); f.type = 'bandpass'; f.frequency.value = 980; f.Q.value = .8; a.gain.value = 0; o.connect(f); o2.connect(f); f.connect(a); a.connect(this.fx); const rg = c.createGain(); rg.gain.value = .35; a.connect(rg); rg.connect(this.rv); o.start(); o2.start(); l.start(); this.sn = { o, o2, l, a, t: 0 }; }
    this.set(this.sn.a.gain, g, .18); if (g < .001) { if ((this.sn.t += 1) > 240) { for (const q of [this.sn.o, this.sn.o2, this.sn.l]) q.stop(); this.sn.a.disconnect(); this.sn = null; } } else this.sn.t = 0;
  },
};
