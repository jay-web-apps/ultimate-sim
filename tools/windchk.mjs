import { defaultConfig, MPH } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const cfg = defaultConfig(); const table = tableFor(cfg.weather, 1);
cfg.weather.windSpeed = 15*MPH; cfg.weather.windDir = 180; cfg.defense={preset:'denyDeep'};
const sim = new Sim(cfg, table);
while (sim.phase !== 'flight' && !sim.outcome) sim.step();
const o = sim.pending, S = table.sims[o.sim];
console.log('target', o.Cx.toFixed(1), o.Cy.toFixed(1), 'Tf', o.Tf.toFixed(2), 'v', S.v, 'elev', (S.elev*57.3).toFixed(0), 'pitch', (S.pitch*57.3).toFixed(0));
for (const roll of [0]) { const tr = sim.aimedFlight(S, o.Cx, o.Cy, roll, sim.wind); console.log('rel', tr.rel); const l = tr[tr.length-1]; console.log('land', l.x.toFixed(1), l.y.toFixed(1), l.t.toFixed(2), 'maxz', Math.max(...tr.map(s=>s.z)).toFixed(1)); for (const s of tr.filter((_, i)=>i%10==0)) console.log(s.t.toFixed(2), s.x.toFixed(1), s.y.toFixed(1), s.z.toFixed(2)); }
