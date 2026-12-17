// Time the things the page does on the main thread.
import { defaultConfig, MPH } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
import { evalCatchPoint } from '../src/core/evaluate.js';
import { timeToReach } from '../src/core/physics.js';
const ms = (f, n = 1) => { const t = performance.now(); for (let i = 0; i < n; i++) f(); return ((performance.now() - t) / n).toFixed(1) + ' ms'; };
const cfg = defaultConfig();
console.log('tables, calm (first)      ', ms(() => tableFor(cfg.weather, 1)));
const windy = { ...cfg.weather, windSpeed: 10 * MPH, windDir: 90 };
console.log('tables, new crosswind     ', ms(() => tableFor(windy, 1)));
console.log('tables, cached            ', ms(() => tableFor(windy, 1), 20));
let sim;
console.log('restart (new Sim + replan)', ms(() => { sim = new Sim(cfg, tableFor(cfg.weather, 1)); sim.recordPlans = true; sim.replan(); }, 10));
const heat = () => { const env = sim.env; let n = 0; for (let y = sim.T.y + 2; y < 100.5; y += 1.6) for (let x = 0.8; x < 36.6; x += 1.6) { if ((x - sim.T.x) < 1.5) continue; const L = timeToReach(sim.cut, sim.cutA, x, y, 0, 0); if (L > 3.6) continue; if (evalCatchPoint(env, x, y, L, sim.def)) n++; } return n; };
console.log('open-space map            ', ms(heat, 20));
let worst = 0, tot = 0, n = 0; while (!sim.outcome) { const t = performance.now(); sim.step(); const d = performance.now() - t; worst = Math.max(worst, d); tot += d; n++; }
console.log('sim step                   avg', (tot / n).toFixed(1), 'ms, worst', worst.toFixed(1), 'ms');
