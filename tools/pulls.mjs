// How far pulls go, by puller and wind: node tools/pulls.mjs [pulls each]
// The game's own pull (src/game/pull.js): the release it chooses for the wind,
// aimed 2 m into the far end zone (66.5 m away), with the puller's error and a gust.
// Jason's numbers into a 15 mph wind: good 50 yd, very good 60, elite 70.
import { makePull, PULLERS } from '../src/game/pull.js';
import { windVector } from '../src/game/wind.js';
import { makeRng } from '../src/core/rng.js';
import { YD } from '../src/core/config.js';
const n = Number(process.argv[2] || 60);
const FAR = Number(process.argv[3] || 66.5);
console.log(`pull length, yd: average (shortest to longest), hang time; ${n} pulls each, aimed ${(FAR / YD).toFixed(0)} yd away`);
for (const [k, P] of Object.entries(PULLERS)) {
  console.log(`${P.label} puller (${P.speed} m/s)`);
  for (const [name, mph, dir] of [['still air', 0, 0], ['into 8 mph', 8, 180], ['into 15 mph', 15, 180], ['into 22 mph', 22, 180], ['with 8 mph', 8, 0], ['with 15 mph', 15, 0], ['with 22 mph', 22, 0], ['15 mph across', 15, 90]]) {
    const G = { wind: windVector({ mph, dir }), rng: makeRng(7) };
    const ys = [];
    let hang = 0;
    let side = 0;
    for (let i = 0; i < n; i++) {
      const out = makePull(G, { x: 18, y: 0, th: { pull: P.speed } }, 18 + G.rng.gauss() * 3, FAR);
      const e = out.samples[out.samples.length - 1];
      ys.push(e.y / YD);
      hang += e.t;
      side += Math.abs(e.x - 18) / YD;
    }
    ys.sort((a, b) => a - b);
    const avg = ys.reduce((a, b) => a + b, 0) / n;
    console.log(`  ${name.padEnd(14)} ${avg.toFixed(0).padStart(3)} (${ys[0].toFixed(0)} to ${ys[n - 1].toFixed(0)})   ${(hang / n).toFixed(1)} s   ${(side / n).toFixed(0)} yd off line`);
  }
}
