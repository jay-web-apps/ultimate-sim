// What a set's possessions come to from where the disc is: node tools/ground.mjs [games] [set=horizontal] [key=value ...]
//   set=vertical|horizontal|side|vertical3   both teams' set (default: each preset in turn)
//   shots=chain        both teams weigh long throws (default here: sure, the patient game the presets' numbers are for)
//   wind=15 winddir=0  field=wet
// Prints, by distance from the goal line (0-10, 10-20 ... 60+ m), how often a possession with the disc there scored:
// the numbers the thrower's sums use (src/game/throwing.js groundOf; the presets' `ground` in src/game/playbook.js).
import { tableFor } from '../src/core/flight.js';
import { Game } from '../src/game/game.js';
import { defaultGameConfig } from '../src/game/sets.js';
import { OFFENSE_SETS } from '../src/game/playbook.js';
import { fitGround } from '../src/game/throwing.js';

const args = process.argv.slice(2);
const games = Number(args.find((a) => /^\d+$/.test(a)) || 40);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
for (const name of opt.set ? [opt.set] : Object.keys(OFFENSE_SETS)) {
  const states = [];
  for (let g = 0; g < games; g++) {
    const cfg = defaultGameConfig();
    cfg.seed = 1000 + g;
    if (opt.field) cfg.field = opt.field;
    if (opt.wind) cfg.wind = { mph: Number(opt.wind), dir: Number(opt.winddir || 0) };
    for (const i of [0, 1]) {
      cfg.teams[i].offense.set = name;
      cfg.teams[i].offense.shots = opt.shots || 'sure';
    }
    const G = new Game(cfg, tables);
    if (g % 2) G.startPoint(1);
    while (G.phase !== 'over' && G.t < 3600) G.step();
    for (const i of [0, 1]) states.push(...G.ground[i].states);
  }
  const by = [0, 1, 2, 3, 4, 5, 6].map(() => [0, 0]);
  for (const [D, s] of states) {
    const b = Math.min(6, Math.floor(D / 10));
    by[b][0]++;
    by[b][1] += s;
  }
  const tab = OFFENSE_SETS[name].ground;
  console.log(`${OFFENSE_SETS[name].label} (${games} games, ${states.length} throws)`);
  console.log(`  measured   [${by.map((v) => (v[0] ? (v[1] / v[0]).toFixed(2) : '–')).join(', ')}]   throws in each band: ${by.map((v) => v[0]).join(', ')}`);
  console.log(`  the preset [${tab.join(', ')}]   going by the preset, these games went to the power ${fitGround(tab, states, 0).toFixed(2)} (1 = as the preset says)`);
}
