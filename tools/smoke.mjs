// Quick check: every control mode runs to an outcome without errors.
import { defaultConfig, YD } from '../src/core/config.js';
import { tableFor } from '../src/core/flight.js';
import { Sim } from '../src/core/sim.js';
const base = defaultConfig();
const tab = tableFor(base.weather, 1);
const run = (name, setup, each) => {
  const counts = {};
  for (let i = 0; i < 12; i++) {
    const cfg = { ...defaultConfig(), seed: 100 + i };
    setup(cfg);
    const sim = new Sim(cfg, tab);
    while (!sim.outcome && sim.t < 20) { if (each) each(sim); sim.step(); }
    const o = sim.outcome || { type: 'timeout' };
    const k = o.type + (o.how && o.how !== 'stand' ? `/${o.how}` : '');
    counts[k] = (counts[k] || 0) + 1;
  }
  console.log(name.padEnd(22), JSON.stringify(counts));
};
run('ai', () => {});
run('route deep+stutter', (c) => { c.control.cutter = 'route'; c.route = [{ x: 22, y: 80, stutter: true }, { x: 30, y: 95 }]; });
run('route fake deep, under', (c) => { c.control.cutter = 'route'; c.route = [{ x: 19, y: 78 }, { x: 27, y: 68 }]; });
run('pad cutter (still)', (c) => { c.control.cutter = 'pad'; });
run('pad cutter deep', (c) => { c.control.cutter = 'pad'; }, (s) => s.setInput({ pad: [0.4, 0.9] }));
run('pad def into stack', (c) => { c.control.defender = 'pad'; }, (s) => s.setInput({ pad: [-0.12, -1] }));
run('user thrower', (c) => { c.control.thrower = 'user'; }, (s) => { if (s.t > 1.5 && s.phase === 'cut') s.userThrow({ x: s.cut.x + 3, y: s.cut.y + 8, bend: 2 }); });
run('user hammer', (c) => { c.control.thrower = 'user'; }, (s) => { if (s.t > 1.5 && s.phase === 'cut') s.userThrow({ x: s.cut.x + 3, y: s.cut.y + 8, bend: 0, inverted: true }); });
run('user forehand, tilt', (c) => { c.control.thrower = 'user'; }, (s) => { if (s.t > 1.5 && s.phase === 'cut') s.userThrow({ x: s.cut.x + 3, y: s.cut.y + 8, tilt: 10, type: 'fh' }); });
run('AI, huck appetite 100%', (c) => { c.thrower.huck = 1; }, () => {});
