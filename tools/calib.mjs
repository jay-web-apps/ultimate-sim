import { defaultConfig, MPH } from '../src/core/config.js';
import { runTrial } from '../src/core/batch.js';
for (const [name, w] of [['calm', 0], ['15mph head', 15], ['15mph tail', -15]]) {
  const rs = [];
  for (const preset of ['denyUnder','denyDeep','denyBoth']) for (let i = 0; i < 20; i++) {
    const cfg = defaultConfig(); cfg.seed = 2000 + i; cfg.defense = { preset };
    cfg.weather.windSpeed = Math.abs(w) * MPH; cfg.weather.windDir = w > 0 ? 180 : 0; cfg.weather.gust = Number(process.argv[2] ?? 0.3);
    rs.push(runTrial(cfg, null));
  }
  const th = rs.filter(r => r.thrown);
  const est = th.reduce((a, r) => a + r.pEst, 0) / th.length;
  const act = th.filter(r => r.type === 'complete').length / th.length;
  const types = {}; for (const r of th) types[r.type] = (types[r.type]||0)+1;
  console.log(name.padEnd(12), 'thrower estimate', (est*100).toFixed(0)+'%', ' actual', (act*100).toFixed(0)+'%', JSON.stringify(types));
}
