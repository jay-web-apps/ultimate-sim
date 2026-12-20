// A 45-yd huck to a cutter running deep with ~4 yd on a trailing defender:
// how often it is completed, and what the thrower thought, at each accuracy.
// The cutter starts already sprinting deep with the defender 4 yd behind; once
// the thrower's best option is a throw of about 45 yd, the thrower is made to throw it.
// Usage: node tools/huck.mjs [reps] [yards]
import { defaultConfig, YD } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';

const N = Number(process.argv[2] || 60);
const huckYd = Number(process.argv[3] || 45);
// the thrower presets in main.js: [name, accuracy, arm (top release speed, m/s)]
const levels = [['average', 0.7, 26], ['good', 1, 30], ['very good', 1.5, 30], ['elite', 2.5, 32]];

export function huck(skill, seed, yards = huckYd, sepYd = 4, trace = false, tweak = null, power = null) {
  const cfg = defaultConfig();
  if (tweak) tweak(cfg);
  cfg.seed = seed;
  cfg.thrower.skill = skill;
  if (power) cfg.thrower.power = power;
  cfg.control = { cutter: 'route', defender: 'ai', thrower: 'user' }; // 'user' so the AI thrower waits
  cfg.defense = { preset: 'denyUnder' };
  cfg.stack.defenders = false; // a clear lane: this is about accuracy, not the stack
  const sim = new Sim(cfg, tableFor(cfg.weather, cfg.openSide, cfg.thrower.power));
  const v = cfg.cutter.vmax;
  const x = sim.T.x + 6 * YD;
  const y = sim.T.y + 14 * YD;
  sim.cut = { x, y, vx: 0, vy: v };
  sim.def = { x, y: y - sepYd * YD, vx: 0, vy: cfg.defender.vmax, engaged: true };
  sim.hist = sim.hist.map(() => ({ x, y, vx: 0, vy: v, fake: false }));
  cfg.route = [{ x, y: y + 60, pace: 1 }];
  sim.route = cfg.route;
  while (!sim.outcome && sim.t < 8) {
    sim.step();
    const b = sim.lastBest;
    // The first moment the thrower's own best option is a throw of about `yards`.
    if (sim.phase === 'cut' && b && b.d >= (yards - 1) * YD) {
      const sep = Math.hypot(sim.cut.x - sim.def.x, sim.cut.y - sim.def.y) / YD;
      sim.pending = { ...b, decidedAt: sim.t, turn: 0 };
      sim.releaseAt = sim.t + cfg.thrower.releaseDelay;
      sim.phase = 'windup';
      while (!sim.outcome) {
        sim.step();
        if (trace && sim.phase === 'flight' && sim.k % 4 === 0) {
          const dc = sim.discNow();
          const f = (q) => `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
          console.log(`t+${(sim.t - sim.disc.t0).toFixed(2)} disc ${f(dc)} z${dc.z.toFixed(1)} cut ${f(sim.cut)} def ${f(sim.def)} target ${f(sim.disc.target)} read ${sim.reads.cut ? f(sim.reads.cut) + " off " + sim.reads.cut.ox.toFixed(1) + "," + sim.reads.cut.oy.toFixed(1) : "-"} cutTgt ${sim.cutTarget ? f(sim.cutTarget) + " t" + (sim.cutTarget.t ?? 0).toFixed(2) + " z" + sim.cutTarget.z.toFixed(1) : "-"} bid ${sim.cutMustBid} defIc ${sim.defIc ? f(sim.defIc) + " t" + sim.defIc.t.toFixed(2) + " z" + sim.defIc.z.toFixed(1) + " slack" + sim.defIc.slack.toFixed(2) + " pD" + sim.defChance(sim.defIc).toFixed(2) : "-"}`);
        }
      }
      return { done: sim.outcome.type === 'complete', type: sim.outcome.type, how: sim.outcome.how, p: b.p, d: b.d / YD, sep, apex: Math.max(...sim.disc.samples.map((q) => q.z)), land: sim.disc.samples[sim.disc.samples.length - 1], Tf: b.Tf };
    }
  }
  return null;
}

if (import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  for (const [name, skill, power] of levels) {
    const rs = [];
    for (let i = 0; i < N; i++) { const r = huck(skill, 9000 + i, huckYd, 4, false, null, power); if (r) rs.push(r); }
    const k = rs.length || 1;
    const how = {};
    for (const r of rs) how[r.type] = (how[r.type] || 0) + 1;
    console.log(`${name.padEnd(9)} skill ${skill.toFixed(2)}: complete ${(100 * rs.filter((r) => r.done).length / k).toFixed(0)}%  thrower thought ${(100 * rs.reduce((a, r) => a + r.p, 0) / k).toFixed(0)}%  (n ${rs.length}, ${(rs.reduce((a, r) => a + r.d, 0) / k).toFixed(0)} yd, sep ${(rs.reduce((a, r) => a + r.sep, 0) / k).toFixed(1)} yd) ${JSON.stringify(how)}`);
  }
}
