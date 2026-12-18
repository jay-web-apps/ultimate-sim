import { defaultConfig } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const cfg = defaultConfig();
const table = tableFor(cfg.weather, 1); cfg.seed = Number(process.argv[2]||1000);
if (process.argv[3] === 'deep7') cfg.defense = { preset: 'custom', under: -7 * 0.9144, open: 0.5 * 0.9144 };
else if (process.argv[3]) cfg.defense = { preset: process.argv[3] };
const sim = new Sim(cfg, table);
const f = (v) => v.toFixed(1);
while (!sim.outcome && sim.t < 20) {
  const ph = sim.phase; sim.step();
  if (sim.k % 4 === 0 || sim.phase !== ph) {
    const b = sim.lastBest;
    console.log(`t=${sim.t.toFixed(2)} ${sim.phase} cut(${f(sim.cut.x)},${f(sim.cut.y)} v ${f(sim.cut.vx)},${f(sim.cut.vy)}) def(${f(sim.def.x)},${f(sim.def.y)})`,
      b ? `best C(${f(b.Cx)},${f(b.Cy)}) L=${b.Lc.toFixed(2)} Tf=${b.Tf.toFixed(2)} p=${b.p.toFixed(2)} pB=${b.pB.toFixed(2)} ev=${f(b.ev)}` : '', sim.plan ? JSON.stringify(sim.plan.legs.map(l=>l.dir? [l.dir.map(x=>x.toFixed(2)), l.dur]:['stop'])) : '');
    if (sim.disc) { const d = sim.discNow(); console.log(`   disc (${f(d.x)},${f(d.y)},z${d.z.toFixed(2)}) target(${f(sim.disc.target.x)},${f(sim.disc.target.y)}) T=(${f(sim.T.x)},${f(sim.T.y)})`); }
  }
}
console.log(sim.outcome);
const s = sim.disc?.samples; if (s) console.log('landing', s[s.length-1], 'n', s.length);
