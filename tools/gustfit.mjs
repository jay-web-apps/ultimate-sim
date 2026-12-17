// How far does a gust push the disc, as a function of flight time?
import { buildThrowTable, simulateDisc, sampleAt } from '../src/core/flight.js';
import { makeRng } from '../src/core/rng.js';
const t = buildThrowTable(); const rng = makeRng(7);
const rows = [];
for (const d of [10, 15, 20, 30, 40]) for (const e of t.byD[d].filter((_, i) => i % 7 === 0)) {
  const S = t.sims[e.sim];
  const rel = { x: 0, y: 0, z: 1, speed: S.v, hx: 0, hy: 1, elev: S.elev, pitch: S.pitch, roll: 0 };
  const base = sampleAt(simulateDisc(rel, { x: 0, y: 0 }), e.t);
  let ss = 0; const n = 12;
  for (let i = 0; i < n; i++) { const p = sampleAt(simulateDisc(rel, { x: rng.gauss(), y: rng.gauss() }), e.t); ss += (p.x - base.x) ** 2 + (p.y - base.y) ** 2 + (p.z - base.z) ** 2; }
  rows.push([e.t, Math.sqrt(ss / n / 2)]); // per-axis displacement per 1 m/s gust
}
// fit sd = c * t^p  (log-linear)
const X = rows.map(r => Math.log(r[0])), Y = rows.map(r => Math.log(r[1]));
const mx = X.reduce((a,b)=>a+b)/X.length, my = Y.reduce((a,b)=>a+b)/Y.length;
const p = X.reduce((a,x,i)=>a+(x-mx)*(Y[i]-my),0)/X.reduce((a,x)=>a+(x-mx)**2,0);
console.log('n', rows.length, 'sd per m/s gust ≈', Math.exp(my - p*mx).toFixed(3), '* Tf^', p.toFixed(2));
for (const T of [0.6,1,1.5,2,3]) console.log(T, rows.filter(r=>Math.abs(r[0]-T)<0.15).map(r=>r[1].toFixed(2)).join(' '));
