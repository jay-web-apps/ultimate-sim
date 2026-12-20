import { Sim } from './sim.js';
import { YD } from './config.js';
import { tableFor } from './flight.js';

export function runTrial(cfg, table, maxT = 20) {
  const sim = new Sim(cfg, table ?? tableFor(cfg.weather, cfg.openSide, cfg.thrower.power));
  while (!sim.outcome && sim.t < maxT) sim.step();
  return sim.outcome || { type: 'timeout' };
}

// Same seeds for every strategy (common random numbers) so differences come
// from the strategy, not the dice.
export function runBatch(cfg, table, N, seedBase = 1000, onProgress) {
  const out = [];
  for (let i = 0; i < N; i++) {
    out.push(runTrial({ ...cfg, seed: seedBase + i }, table ?? tableFor(cfg.weather, cfg.openSide, cfg.thrower.power)));
    if (onProgress) onProgress(i + 1, N);
  }
  return summarize(out, cfg);
}

export function summarize(all, cfg) {
  // A pick stops play and the rep is replayed, so it isn't a result of the play.
  const rs = all.filter((r) => r.type !== 'pick');
  const n = Math.max(1, rs.length);
  const thrown = rs.filter((r) => r.thrown);
  const cnt = (f) => rs.filter(f).length;
  const under = thrown.filter((r) => r.depth === 'under');
  const deep = thrown.filter((r) => r.depth === 'deep');
  const comp = (arr) => (arr.length ? arr.filter((r) => r.type === 'complete').length / arr.length : NaN);
  return {
    n,
    completion: cnt((r) => r.type === 'complete') / n,
    underShare: thrown.length ? under.length / thrown.length : NaN,
    underComp: comp(under),
    deepComp: comp(deep),
    avgGainYd: rs.reduce((a, r) => a + r.gain, 0) / n / YD,
    value: rs.reduce((a, r) => a + (r.value ?? 0), 0) / n,
    tThrow: thrown.length ? thrown.reduce((a, r) => a + r.tThrow, 0) / thrown.length : NaN,
    stalls: cnt((r) => r.type === 'stall') / n,
    blocks: cnt((r) => r.type === 'block') / n,
    misses: cnt((r) => ['drop', 'incomplete', 'out'].includes(r.type)) / n,
    setup: thrown.length ? thrown.filter((r) => r.turn > 90).length / thrown.length : NaN,
    estComp: thrown.length ? thrown.reduce((a, r) => a + r.pEst, 0) / thrown.length : NaN,
    actComp: comp(thrown),
    picks: (all.length - rs.length) / all.length,
    curved: thrown.length ? thrown.filter((r) => r.roll !== 0).length / thrown.length : NaN,
  };
}
