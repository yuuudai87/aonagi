// 1日の空と光。時刻ごとの色を手で決めて、なめらかにつなぐ
import { C } from './geo.js';
import { U } from './glsl.js';
import { skyMat } from './materials.js';
import { clamp, lerp, sstep } from './util.js';
const K = (h, zen, mid, hor, glow, gk, sun, sk, ambS, ak, ambG, gk2, fog, night, star, exp) => ({ h, zen: C(zen), mid: C(mid), hor: C(hor), glow: C(glow).map(v => v * gk), sun: C(sun).map(v => v * sk), ambS: C(ambS).map(v => v * ak), ambG: C(ambG).map(v => v * gk2), fog, night, star, exp });
//        時   天頂       中空       地平線     太陽側の光      太陽光          空の環境光       地面の照り返し  霧  夜 星 露出
const KEYS = [
  K(0.0, '#0b1230', '#12204a', '#24406a', '#1c3a66', .10, '#9db8ff', .20, '#4a68b8', .30, '#2a2f4a', .14, 1.0, 1, 1, 1.22),
  K(4.5, '#0d1838', '#22386a', '#5a5f86', '#8a6a7a', .20, '#9db8ff', .14, '#5570b4', .32, '#2c3048', .14, 1.1, .95, .7, 1.2),
  K(5.5, '#27508e', '#7f9cc4', '#f2b48a', '#ff9a5a', .9, '#ffb07a', 1.7, '#8fb0dc', .52, '#6a5a58', .24, 1.5, .35, 0, 1.1),
  K(7.0, '#2a6cb8', '#74aede', '#cfe0e6', '#ffd9a8', .7, '#ffe2bd', 3.5, '#9cc4ea', .74, '#8a8676', .32, 1.0, 0, 0, 1.0),
  K(11.0, '#1c62bc', '#4f9fe0', '#b4dbee', '#fff0d2', .45, '#fff3e0', 4.4, '#9ccaf0', .86, '#97927f', .38, .7, 0, 0, .94),
  K(15.0, '#2266b8', '#5ba2da', '#c2dcE4', '#ffe6b8', .6, '#fff0d4', 4.2, '#9cc6ec', .82, '#97907a', .38, .8, 0, 0, .96),
  K(16.9, '#2a5fa6', '#79a6c8', '#efd0a0', '#ffbe72', .95, '#ffca8a', 3.35, '#94b4d6', .72, '#8f7a60', .36, 1.1, .02, 0, .98),
  K(17.8, '#2a4d88', '#93909c', '#ffb26a', '#ff8a3c', 1.5, '#ff9d52', 3.2, '#8c9cc4', .58, '#80604c', .30, 1.25, .30, 0, 1.08),
  K(18.5, '#1d3468', '#6a5f86', '#ff8e5c', '#ff5f2e', 1.25, '#ff7a44', 1.1, '#6c78b0', .46, '#5a4450', .22, 1.3, .72, .1, 1.18),
  K(19.2, '#101d48', '#2b3768', '#6f5a7c', '#a84a48', .32, '#8a86c0', .16, '#5464a8', .38, '#383450', .18, 1.2, .95, .5, 1.24),
  K(20.2, '#0b1433', '#152450', '#2f4a72', '#2a3f66', .12, '#9db8ff', .20, '#4a68b8', .32, '#2a2f4a', .15, 1.0, 1, .95, 1.24),
  K(24.0, '#0b1230', '#12204a', '#24406a', '#1c3a66', .10, '#9db8ff', .20, '#4a68b8', .30, '#2a2f4a', .14, 1.0, 1, 1, 1.22)];
const mix3 = (o, a, b, t) => o.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
export const sky = { hour: 17.6, exposure: 1, night: 0, rain: 0, cloud: .45, wet: .3 };
export function setSky(hour, rain = 0, cloud = .42, wet = 0) {
  let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].h <= hour) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((hour - a.h) / (b.h - a.h)), g = 1 - .72 * rain;
  mix3(U.uZen.value, a.zen, b.zen, t); mix3(U.uMid.value, a.mid, b.mid, t); mix3(U.uHor.value, a.hor, b.hor, t); mix3(U.uGlow.value, a.glow, b.glow, t); mix3(U.uSunCol.value, a.sun, b.sun, t); mix3(U.uAmbS.value, a.ambS, b.ambS, t); mix3(U.uAmbG.value, a.ambG, b.ambG, t);
  if (rain > 0) { const m = (U.uHor.value.x + U.uHor.value.y + U.uHor.value.z) / 3, n = (U.uZen.value.x + U.uZen.value.y + U.uZen.value.z) / 3 * .6 + m * .35; U.uHor.value.lerp({ x: m * .8, y: m * .86, z: m * .92 }, rain * .85); U.uMid.value.lerp({ x: n * .9, y: n * .98, z: n * 1.08 }, rain * .85); U.uZen.value.lerp({ x: n * .72, y: n * .82, z: n * .95 }, rain * .85); U.uGlow.value.multiplyScalar(1 - rain * .9); }
  U.uSunCol.value.multiplyScalar(g);
  // 太陽は東(+x)から昇り、南(+z)寄りを通って西へ。夜は月
  const day = hour > 5.1 && hour < 18.95, p = day ? (hour - 5.1) / 13.85 : ((hour + 24 - 18.95) % 24) / 10.15, el = Math.sin(p * Math.PI), az = p * Math.PI;
  const dx = Math.cos(az) * (day ? 1 : .7), dy = day ? Math.max(.02, el * 1.05) : .35 + el * .6, dz = day ? .42 : .5, l = Math.hypot(dx, dy, dz);
  U.uSunDir.value.set(dx / l, dy / l, dz / l); U.uDisc.value.copy(U.uSunDir.value); if (day) { U.uDisc.value.y = (el * 1.05 - .03) / l; U.uDisc.value.normalize(); }
  U.uDiscCol.value.copy(U.uSunCol.value).multiplyScalar(day ? 9 * (1 - rain) : 14 * (1 - rain));
  sky.night = lerp(a.night, b.night, t); sky.night = Math.max(sky.night, rain * .45); U.uNight.value = sky.night; skyMat.uniforms.uStar.value = lerp(a.star, b.star, t) * (1 - rain);
  const f = lerp(a.fog, b.fog, t) * (1 + rain * 1.6); U.uFog.value.set(.00022 * f, .00030 * f);
  U.uWet.value = wet; U.uRain.value = rain; U.uCloud.value = cloud; sky.exposure = lerp(a.exp, b.exp, t); sky.hour = hour; sky.rain = rain; sky.cloud = cloud; sky.wet = wet;
}
