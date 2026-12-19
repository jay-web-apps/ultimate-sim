// The built-in cuts against each defense: what happened, when the throw came, whether the cutter reached the route's
// first point and stood still at wait points. usage: node tools/routes.mjs [reps]  (keep CUTS in step with main.js)
import { defaultConfig, YD, FIELD } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';

const CUTS = {
  under: [{ a: 4, b: -4 }, { a: 9, b: -12 }],
  deep: [{ a: 3, b: 5 }, { a: 8, b: 20 }],
  inOut: [{ a: 5, b: -5 }, { a: 9, b: 12 }],
  outIn: [{ a: 3, b: 6 }, { a: 9, b: -8 }],
  stutterDeep: [{ a: 2, b: -3, pace: 0.45 }, { a: 3, b: -4, pace: 0.45, stutter: true }, { a: 8, b: 15 }],
  holdUnder: [{ a: 1, b: 1, pace: 0.45, wait: 1 }, { a: 9, b: -10 }],
};
const N = Number(process.argv[2] || 12);
for (const preset of ['denyUnder', 'denyDeep', 'denyBoth']) {
  for (const [name, pts] of Object.entries(CUTS)) {
    const out = {};
    let reached = 0, waitStill = 0, tThrow = 0, thrown = 0;
    for (let seed = 1; seed <= N; seed++) {
      const cfg = defaultConfig();
      cfg.seed = seed;
      cfg.defense = { preset };
      cfg.control = { cutter: 'route', defender: 'ai', thrower: 'ai' };
      const o = { x: FIELD.width / 2, y: FIELD.length / 2 + cfg.cutterStart.depth };
      cfg.route = pts.map((p) => ({ x: o.x + p.a * YD, y: o.y + p.b * YD, pace: p.pace ?? 1, wait: p.wait || 0, stutter: !!p.stutter }));
      const sim = new Sim(cfg, tableFor(cfg.weather, cfg.openSide));
      let minSpeedInWait = Infinity;
      while (!sim.outcome && sim.t < 12) {
        sim.step();
        if (sim.t < sim.waitUntil) minSpeedInWait = Math.min(minSpeedInWait, Math.hypot(sim.cut.vx, sim.cut.vy));
      }
      if (sim.routeIdx >= 1) reached++;
      if (minSpeedInWait < 0.6) waitStill++;
      if (sim.outcome.thrown) { thrown++; tThrow += sim.outcome.tThrow; }
      out[sim.outcome.type] = (out[sim.outcome.type] || 0) + 1;
    }
    console.log(preset.padEnd(10), name.padEnd(12), JSON.stringify(out), `thrown ${thrown}/${N} at ${(tThrow / Math.max(1, thrown)).toFixed(1)}s, reached pt1 ${reached}/${N}`, pts.some((p) => p.wait) ? `stood still in wait ${waitStill}/${N}` : '');
  }
}
