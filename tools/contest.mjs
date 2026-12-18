// Diagnostic: how often does the disc pass within the defender's reach without a play on it?
import { defaultConfig } from '../src/core/config.js';
import { tableFor, sampleAt } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const tally = { throws: 0, defPlayed: 0, tunnelled: 0, overHeadJumpable: 0, overHeadTooHigh: 0 };
const byDepth = {};
for (const preset of ['denyUnder', 'denyDeep', 'denyBoth']) for (let i = 0; i < 60; i++) {
  const cfg = defaultConfig(); cfg.seed = 5000 + i; cfg.defense = { preset };
  const sim = new Sim(cfg, tableFor(cfg.weather, 1));
  let near = false, jumpable = false, tooHigh = false, prev = null;
  while (!sim.outcome) {
    const pd = { x: sim.def.x, y: sim.def.y };
    sim.step();
    if (!sim.disc) continue;
    const t1 = sim.t - sim.disc.t0, t0 = Math.max(0, t1 - cfg.dt);
    for (let j = 0; j <= 10; j++) {
      const f = j / 10, s = sampleAt(sim.disc.samples, t0 + (t1 - t0) * f);
      const dx = pd.x + (sim.def.x - pd.x) * f, dy = pd.y + (sim.def.y - pd.y) * f;
      if (Math.hypot(s.x - dx, s.y - dy) > cfg.defender.reach) continue;
      if (s.z >= 0.05 && s.z <= cfg.defender.standZ) near = true;
      else if (s.z > cfg.defender.standZ && s.z <= 3.1) jumpable = true;
      else if (s.z > 3.1) tooHigh = true;
    }
  }
  if (!sim.outcome.thrown) continue;
  tally.throws++;
  const played = sim.attempted.def;
  if (played) tally.defPlayed++;
  else if (near) tally.tunnelled++;
  else if (jumpable) tally.overHeadJumpable++;
  else if (tooHigh) tally.overHeadTooHigh++;
  const k = preset + ' ' + sim.outcome.depth; byDepth[k] ??= { n: 0, played: 0, tunnelled: 0, jumpable: 0, complete: 0 };
  byDepth[k].n++; if (played) byDepth[k].played++; else if (near) byDepth[k].tunnelled++; else if (jumpable) byDepth[k].jumpable++;
  if (sim.outcome.type === 'complete') byDepth[k].complete++;
}
console.log(tally); console.table(byDepth);
