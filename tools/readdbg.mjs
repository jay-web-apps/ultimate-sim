// For each throw: what the thrower expected vs what happened, and how the play was made.
import { defaultConfig } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const preset = process.argv[2] || 'denyBoth'; const n = Number(process.argv[3] || 14);
const f = (v) => v.toFixed(1);
for (let i = 0; i < n; i++) {
  const cfg = defaultConfig(); cfg.seed = 5000 + i; cfg.defense = { preset };
  const sim = new Sim(cfg, tableFor(cfg.weather, 1));
  let rel = null;
  while (!sim.outcome) { const ph = sim.phase; sim.step(); if (ph !== 'flight' && sim.phase === 'flight') rel = { cut: { ...sim.cut }, def: { ...sim.def }, react: sim.defReact }; }
  const o = sim.outcome, t = sim.throwInfo; if (!t) { console.log(i, o.type); continue; }
  const sep = Math.hypot(rel.cut.x - rel.def.x, rel.cut.y - rel.def.y);
  console.log(`${i} ${o.type.padEnd(10)} ${(o.how || '').padEnd(6)} read p=${t.p.toFixed(2)} pB=${t.pB.toFixed(2)} pAcc=${t.pAcc.toFixed(2)} d=${f(t.d)} Tf=${t.Tf.toFixed(2)} Lc=${t.Lc.toFixed(2)} | at release: cut v=${f(Math.hypot(rel.cut.vx, rel.cut.vy))} def v=${f(Math.hypot(rel.def.vx, rel.def.vy))} sep=${f(sep)} def is ${rel.def.y < rel.cut.y ? 'under' : 'deep'} by ${f(Math.abs(rel.def.y - rel.cut.y))} react=${rel.react.toFixed(2)} | flight ${(o.t - t.releasedAt).toFixed(2)}s`);
}
