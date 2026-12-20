// Huck appetite: how the AI thrower's taste for long throws changes what it
// throws and how it turns out, against each defense.
// Usage: node tools/huckappetite.mjs [reps]
import { defaultConfig, YD } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';

const N = Number(process.argv[2] || 30);
for (const preset of ['denyUnder', 'denyDeep', 'denyBoth']) {
  for (const huck of [0, 0.5, 1]) {
    let n = 0, done = 0, long = 0, longDone = 0, yd = 0, stall = 0;
    for (let i = 0; i < N; i++) {
      const cfg = defaultConfig();
      cfg.seed = 1000 + i;
      cfg.defense = { preset };
      cfg.thrower.huck = huck;
      const sim = new Sim(cfg, tableFor(cfg.weather, cfg.openSide, cfg.thrower.power));
      while (!sim.outcome && sim.t < 20) sim.step();
      const o = sim.outcome;
      if (!o || o.type === 'pick') continue;
      n++;
      if (o.type === 'stall') { stall++; continue; }
      const d = sim.throwInfo ? sim.throwInfo.d / YD : 0;
      yd += d;
      const ok = o.type === 'complete';
      done += ok;
      if (d >= 25) { long++; longDone += ok; }
    }
    const thrown = Math.max(1, n - stall);
    console.log(`${preset.padEnd(10)} huck ${String(huck * 100).padStart(3)}%: complete ${(100 * done / n).toFixed(0)}%, throws 25+ yd ${(100 * long / thrown).toFixed(0)}% (completed ${long ? (100 * longDone / long).toFixed(0) : '-'}%), avg throw ${(yd / thrown).toFixed(0)} yd, stalls ${stall}`);
  }
}
