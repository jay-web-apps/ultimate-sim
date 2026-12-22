// The break-mark drill, headless: node tools/breakdrill.mjs [reps] [key=value ...]
//   reps             reps for each row (default 300)
//   force=forehand|backhand
//   markskill=0.5  break=0.5     the marker's and the thrower's skill, 0..1
//   covered=1        a defender on the cutter
//   takes=0.8        the thrower throws a pass they rate at least this likely
//   mark=balanced    one marking stance only (default: all four)
//   skills=1         also a table of skill against skill, for the balanced mark
//   log=1            print the first 30 reps of the first row
// For each marking stance: how the reps ended, which break was thrown, how
// often the throw came off a pivot, and the thrower's estimate against the result.
import { tableFor } from '../src/core/flight.js';
import { BreakDrill, defaultBreakConfig } from '../src/game/breakdrill.js';
import { SKILL_LEVELS } from '../src/game/sets.js';
import { MARK_STANCES } from '../src/game/mark.js';

const args = process.argv.slice(2);
const reps = Number(args.find((a) => /^\d+$/.test(a)) || 300);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const pad = (s, n) => String(s).padEnd(n);

function run(mark, markskill, brk, log) {
  const cfg = defaultBreakConfig();
  cfg.seed = 500;
  cfg.teams[1].defense.mark = mark;
  cfg.teams[1].defense.force = opt.force || 'forehand';
  cfg.teams[1].skills.mark = markskill;
  cfg.teams[0].skills.brk = brk;
  cfg.drill.covered = opt.covered === '1';
  if (opt.takes) cfg.drill.takes = Number(opt.takes);
  const G = new BreakDrill(cfg, tables);
  for (let k = 0; G.reps.length < reps && k < reps * 400; k++) {
    G.step();
    for (const p of G.players) if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error(`NaN position at t=${G.t}`);
  }
  if (G.reps.length < reps) console.log(`STUCK: ${G.reps.length} of ${reps} reps, phase ${G.phase}`);
  if (log) for (const e of G.events.slice(0, 30)) console.log(`  ${e.t.toFixed(1).padStart(6)}  ${e.text}`);
  return G.summary();
}

const head = `${pad('', 26)}${pad('done', 6)}${pad('inside-out', 13)}${pad('around', 13)}${pad('other', 10)}${pad('off a pivot', 14)}${pad('straight', 12)}${pad('hand blk', 9)}${pad('away', 6)}${pad('drop', 6)}${pad('held', 7)}${pad('pivots', 8)}est / got`;
const row = (label, s) => {
  const thrown = s.reps - s.stall;
  const c = ([n, k]) => `${k}/${n} ${pct(k, n)}`;
  return `${pad(label, 26)}${pad(pct(s.complete, s.reps), 6)}${pad(c(s.io), 13)}${pad(c(s.around), 13)}${pad(c(s.other), 10)}${pad(c(s.pivot), 14)}${pad(c(s.straight), 12)}${pad(s.handBlock, 9)}${pad(s.throwaway, 6)}${pad(s.drop + s.block, 6)}${pad(`${s.held.toFixed(1)} s`, 7)}${pad(s.switches.toFixed(1), 8)}${Math.round(100 * s.expected)}% / ${pct(s.complete, thrown)}`;
};

const ms = Number(opt.markskill ?? 0.5);
const bs = Number(opt.break ?? 0.5);
console.log(`Break-mark drill, ${reps} reps a row, force ${opt.force || 'forehand'}, marker ${ms}, thrower ${bs}${opt.covered === '1' ? ', cutter covered' : ''}`);
console.log(head);
const stances = opt.mark ? [opt.mark] : Object.keys(MARK_STANCES);
stances.forEach((k, i) => console.log(row(MARK_STANCES[k].label, run(k, ms, bs, opt.log === '1' && i === 0))));
if (opt.skills === '1') {
  console.log('\nBalanced mark, skill against skill');
  console.log(head);
  for (const [m, ml] of Object.entries(SKILL_LEVELS)) for (const [b, bl] of Object.entries(SKILL_LEVELS)) console.log(row(`${ml} mark, ${bl} thrower`, run('balanced', Number(m), Number(b), false)));
}
