import { defaultConfig, MPH } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
let shown = 0;
for (let i = 0; i < 40 && shown < 5; i++) {
  const cfg = defaultConfig(); cfg.seed = 2000 + i; cfg.defense = { preset: 'denyDeep' };
  cfg.weather.windSpeed = 15 * MPH; cfg.weather.windDir = 180; cfg.weather.gust = 0;
  const sim = new Sim(cfg, tableFor(cfg.weather));
  let minCut = Infinity, at = null;
  while (!sim.outcome) {
    sim.step();
    if (sim.phase === 'flight') { const d = sim.discNow(); const dd = Math.hypot(d.x - sim.cut.x, d.y - sim.cut.y); if (d.z < 3 && dd < minCut) { minCut = dd; at = { t: (sim.t - sim.disc.t0).toFixed(2), z: d.z.toFixed(2), cutSpd: Math.hypot(sim.cut.vx, sim.cut.vy).toFixed(1) }; } }
  }
  if (sim.outcome.type !== 'incomplete') continue;
  shown++;
  const o = sim.throwInfo, s = sim.disc.samples, l = s[s.length - 1];
  console.log(`seed ${cfg.seed}: target (${o.Cx.toFixed(1)},${o.Cy.toFixed(1)}) d=${o.d.toFixed(1)} Lc=${o.Lc.toFixed(2)} Tf=${o.Tf.toFixed(2)} landed (${l.x.toFixed(1)},${l.y.toFixed(1)}) t=${l.t.toFixed(2)} maxz=${Math.max(...s.map(q=>q.z)).toFixed(1)}  closest cutter ${minCut.toFixed(2)}m`, at, 'rel speed', sim.disc.samples.length, );
}
