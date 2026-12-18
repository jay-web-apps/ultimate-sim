import { defaultConfig } from '../src/core/config.js';
import { tableFor, sampleAt } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
import { maxReachZ } from '../src/core/contest.js';
const cfg = defaultConfig(); cfg.seed = 5000 + Number(process.argv[3] || 1); cfg.defense = process.argv[2] === 'deep7' ? { preset: 'custom', under: -7 * 0.9144, open: 0.5 * 0.9144 } : { preset: process.argv[2] || 'denyBoth' };
const sim = new Sim(cfg, tableFor(cfg.weather, 1)); const f = (v) => v.toFixed(1);
while (sim.phase !== 'flight' && !sim.outcome) sim.step();
const o = sim.throwInfo, S = o.tab.sims[o.sim];
console.log(`read: p=${o.p.toFixed(2)} pB=${o.pB.toFixed(2)} d=${f(o.d)} Tf=${o.Tf.toFixed(2)} Lc=${o.Lc.toFixed(2)}; table throw v=${S.v} elev=${(S.elev*57.3).toFixed(0)}; defReact=${sim.defReact.toFixed(2)} jumpReach=${maxReachZ(cfg.defender, 4).toFixed(2)}`);
console.log('table z along path:', [0.2,0.35,0.5,0.55,0.6,0.7,0.85,1].map((q) => `${q}:${o.tab.at(o.sim, o.d*q)?.z.toFixed(1)}`).join(' '));
const act = sim.disc.samples; console.log('actual z along path:', [0.2,0.35,0.5,0.55,0.6,0.7,0.85,1].map((q) => { const s = act.find((a) => Math.hypot(a.x - sim.T.x, a.y - sim.T.y) >= o.d*q); return `${q}:${s ? s.z.toFixed(1) + '@' + s.t.toFixed(2) : '-'}`; }).join(' '));
console.log(`def along path at release: ${f(Math.hypot(sim.def.x - sim.T.x, sim.def.y - sim.T.y))} m of ${f(o.d)}, cut ${f(Math.hypot(sim.cut.x - sim.T.x, sim.cut.y - sim.T.y))}`);
while (!sim.outcome) { sim.step(); const d = sim.discNow(); if (sim.k % 4 === 0) console.log(`t+${(sim.t - sim.disc.t0).toFixed(2)} disc(${f(d.x)},${f(d.y)},z${d.z.toFixed(2)}) cut(${f(sim.cut.x)},${f(sim.cut.y)}) def(${f(sim.def.x)},${f(sim.def.y)}) defTgt(${f(sim.defTarget.x)},${f(sim.defTarget.y)})`); }
console.log(sim.outcome.type, sim.outcome.how);
