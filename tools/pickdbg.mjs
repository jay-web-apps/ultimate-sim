// Where and how do AI defenders run into the stack?
import { defaultConfig } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const preset = process.argv[2] || 'denyUnder';
const tab = tableFor(defaultConfig().weather, 1);
for (let i = 0; i < 20; i++) {
  const cfg = { ...defaultConfig(), seed: 1000 + i, defense: { preset } };
  const sim = new Sim(cfg, tab);
  let last = [];
  while (!sim.outcome && sim.t < 20) {
    sim.step();
    last.push(`t${sim.t.toFixed(2)} ${sim.phase} cut(${sim.cut.x.toFixed(1)},${(sim.cut.y - sim.T.y).toFixed(1)} v${sim.cut.vx.toFixed(1)},${sim.cut.vy.toFixed(1)}) def(${sim.def.x.toFixed(1)},${(sim.def.y - sim.T.y).toFixed(1)} v${sim.def.vx.toFixed(1)},${sim.def.vy.toFixed(1)})`);
    if (last.length > 4) last.shift();
  }
  if (sim.outcome.type === 'pick') console.log(i, 'PICK at stack y+', (sim.outcome.at.y - sim.T.y).toFixed(1), '\n   ' + last.join('\n   '));
}
