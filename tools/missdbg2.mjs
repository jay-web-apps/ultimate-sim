// What goes wrong on the misses: how far off the target the disc came down, and the throw's shape.
import { defaultConfig } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const preset = process.argv[2] || 'denyDeep';
const tab = tableFor(defaultConfig().weather, 1);
for (let i = 0; i < 30; i++) {
  const cfg = { ...defaultConfig(), seed: 1000 + i, defense: { preset } };
  const sim = new Sim(cfg, tab);
  while (!sim.outcome && sim.t < 20) sim.step();
  const o = sim.outcome;
  if (!o.thrown) continue;
  const tgt = o.target;
  const L = sim.disc.samples.at(-1);
  const near = sim.disc.samples.reduce((b, s) => Math.min(b, s.z < 2.4 ? Math.hypot(s.x - tgt.x, s.y - tgt.y) : b), 99);
  console.log(String(i).padStart(2), o.type.padEnd(10), o.how || '', `p=${o.pEst.toFixed(2)} d=${sim.throwInfo.d.toFixed(0)} roll=${o.roll} closest-catchable=${near.toFixed(1)}m land=(${(L.x - tgt.x).toFixed(1)},${(L.y - tgt.y).toFixed(1)}) threat=${sim.stackThreat(sim.disc.samples, 9).toFixed(2)} cut->tgt=${Math.hypot(sim.cut.x - tgt.x, sim.cut.y - tgt.y).toFixed(1)}`);
}
