// How far a full-power throw goes in the disc model by the wind along it, and
// what the game's share of the wind (src/game/wind.js FELT) makes of that.
//   node tools/windrange.mjs [release speed, m/s]
import { simulateDisc, RELEASE_Z } from '../src/core/flight.js';
import { MPH, DEFAULT_POWER } from '../src/core/config.js';
import { FELT } from '../src/game/wind.js';
const DEG = Math.PI / 180;
const P = Number(process.argv[2] || DEFAULT_POWER);
function farthest(wy) {
  let best = null;
  for (const el of [3, 6, 9, 12, 16, 20, 24, 28, 33]) for (const aoa of [-4, -2, 0, 4, 8]) for (const roll of [0.25, 0.12, 0, -0.12, -0.25, -0.4]) {
    const T = simulateDisc({ x: 0, y: 0, z: RELEASE_Z, speed: P, hx: 0, hy: 1, elev: el * DEG, pitch: (el + aoa) * DEG, roll, spin: 1 }, { x: 0, y: wy }, 14);
    const e = T[T.length - 1];
    const sc = e.y - Math.abs(e.x);
    if (!best || sc > best.sc) best = { y: e.y, t: e.t, sc };
  }
  return best;
}
console.log(`release ${P} m/s; the game's disc feels ${FELT} of the wind`);
console.log('wind (mph, + = with the throw)   disc model: m (s)   in the game: m (s)');
for (const mph of [22, 15, 8, 0, -8, -15, -22]) {
  const a = farthest(mph * MPH);
  const b = farthest(mph * MPH * FELT);
  console.log(`${String(mph).padStart(4)}                             ${a.y.toFixed(0).padStart(3)} (${a.t.toFixed(1)})            ${b.y.toFixed(0).padStart(3)} (${b.t.toFixed(1)})`);
}
