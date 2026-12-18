import { defaultConfig } from '../src/core/config.js';
import { runTrial } from '../src/core/batch.js';
const rs = [];
for (const preset of ['denyUnder', 'denyBoth', 'denyDeep']) for (let i = 0; i < 40; i++) { const c = defaultConfig(); c.seed = 3000 + i; c.defense = { preset }; rs.push(runTrial(c, null)); }
for (const dep of ['under', 'deep']) { const t = rs.filter(r => r.depth === dep); if (!t.length) continue;
  console.log(dep, 'n', t.length, 'est', (100 * t.reduce((a, r) => a + r.pEst, 0) / t.length).toFixed(0) + '%', 'actual', (100 * t.filter(r => r.type === 'complete').length / t.length).toFixed(0) + '%'); }
