// Headless experiment runner: node tools/batch.mjs [trials] [key=value ...]
// e.g. node tools/batch.mjs 60 wind=5 reads=0
import { defaultConfig, DEFENSE_PRESETS, MPH, YD } from '../src/core/config.js';
import { buildThrowTable, tableFor } from '../src/core/flight.js';
import { runBatch, runTrial } from '../src/core/batch.js';

const N = Number(process.argv[2] || 40);
const opts = Object.fromEntries(process.argv.slice(3).map((a) => a.split('=')));
let t0 = performance.now();
const table = buildThrowTable();
console.log(`table: ${(performance.now() - t0).toFixed(0)} ms, ${table.sims.length} releases`);

const base = defaultConfig();
if (opts.wind) base.weather.windSpeed = Number(opts.wind) * MPH;
if (opts.winddir) base.weather.windDir = Number(opts.winddir);
if (opts.rain) base.weather.rain = Number(opts.rain);
if (opts.bskill) base.thrower.belief.skill = Number(opts.bskill);
if (opts.bwind) base.thrower.belief.wind = Number(opts.bwind);
if (opts.dhigh) base.defender.standZ = Number(opts.dhigh) * 0.3048 - base.defender.jump;
if (opts.chigh) base.cutter.standZ = Number(opts.chigh) * 0.3048 - base.cutter.jump;
if (opts.gust) base.weather.gust = Number(opts.gust);
if (opts.reads) base.cutterReadsDefender = opts.reads !== '0';
if (opts.react) base.defender.reaction = Number(opts.react);
if (opts.defspeed) base.defender.vmax = Number(opts.defspeed);
if (opts.cread) base.cutter.read = Number(opts.cread); // disc reading, 0..1
if (opts.dread) base.defender.read = Number(opts.dread);

t0 = performance.now();
const one = runTrial(base, null);
console.log(`single trial: ${(performance.now() - t0).toFixed(0)} ms ->`, one.type, one.depth ?? '');

const pct = (x) => (Number.isNaN(x) ? '  -  ' : `${(100 * x).toFixed(0).padStart(3)}%`);
const presets = opts.preset ? [opts.preset] : Object.keys(DEFENSE_PRESETS);
console.log(`\n${N} trials each`);
console.log('defense            comp  under%  underComp deepComp  gain(yd)  value  tThrow stall block miss setup>90° est→actual  picks');
for (const key of presets) {
  t0 = performance.now();
  const s = runBatch({ ...base, defense: { preset: key } }, null, N);
  const name = (DEFENSE_PRESETS[key]?.label || key).padEnd(18);
  console.log(
    `${name} ${pct(s.completion)}  ${pct(s.underShare)}   ${pct(s.underComp)}     ${pct(s.deepComp)}    ${s.avgGainYd.toFixed(1).padStart(5)}    ${s.value.toFixed(3).padStart(6)}   ${s.tThrow.toFixed(2)}  ${pct(s.stalls)} ${pct(s.blocks)} ${pct(s.misses)}   ${pct(s.setup)}  ${pct(s.estComp)}→${pct(s.actComp)}  ${pct(s.picks)}  (${((performance.now() - t0) / 1000).toFixed(1)}s)`,
  );
}
