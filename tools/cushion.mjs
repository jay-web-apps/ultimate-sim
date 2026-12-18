// How does the deny-deep cushion and the defender's reaction change what the offense gets?
import { defaultConfig, YD } from '../src/core/config.js';
import { runBatch } from '../src/core/batch.js';
const N = Number(process.argv[2] || 24); const pct = (x) => (Number.isNaN(x) ? '  - ' : (100 * x).toFixed(0).padStart(3) + '%');
console.log('cushion react  comp under% deepComp value blocks');
for (const [cush, react] of [[3, 0.25], [5, 0.25], [7, 0.25], [5, 0.15]]) {
  const cfg = defaultConfig(); cfg.defense = { preset: 'custom', under: -cush * YD, open: 0.5 * YD }; cfg.defender.reaction = react;
  const s = runBatch(cfg, null, N);
  console.log(`${cush} yd   ${react}  ${pct(s.completion)} ${pct(s.underShare)}  ${pct(s.deepComp)}   ${s.value.toFixed(3)} ${pct(s.blocks)}`);
}
