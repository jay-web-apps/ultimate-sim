// The play workshop's drill, headless: node tools/playdrill.mjs [possessions] [key=value ...]
//   play=example|none|<file.json>  the play (none = line up in the base set and just run the set)
//   base=vertical|horizontal|side  the set the team runs after the play (default: the play's own)
//   first=7 until=3                the thrower's first look: that player, until that time
//   looks=7:4,3@5,7>3:6            the looks in order: to player 7 when open until 4 s; to 3 thrown at 5 s;
//                                  player 7 (once they have it) to 3 when open until 6 s.
//                                  7:4! = keep the look until its time even if it is covered
//   length=6                       how long the play lasts, s
//   out=45 across=0                the disc's start (as tools/setdrill.mjs)
//   stance= force= mark=           the defense (as tools/game.mjs)
import { readFileSync } from 'node:fs';
import { tableFor } from '../src/core/flight.js';
import { runPlayReps, defaultPlayDrillConfig } from '../src/game/playdrill.js';
import { PLAYS, fillPlay, playFromSet } from '../src/game/plays.js';
import { OFFENSE_SETS } from '../src/game/playbook.js';

const args = process.argv.slice(2);
const n = Number(args.find((a) => /^\d+$/.test(a)) || 200);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
const cfg = defaultPlayDrillConfig();
cfg.seed = 500;
const name = opt.play || 'example';
let play = name === 'none' ? playFromSet(opt.base || 'vertical') : PLAYS[name] ? JSON.parse(JSON.stringify(PLAYS[name])) : JSON.parse(readFileSync(name, 'utf8'));
if (name === 'none') play.length = 2;
if (opt.base) play.base = opt.base;
if (opt.length) play.length = Number(opt.length);
if (opt.first) play.looks = [{ from: 1, n: Number(opt.first), until: Number(opt.until || 3) }];
if (opt.looks)
  play.looks = opt.looks.split(',').map((q) => {
    const m = /^(?:(\d)>)?(\d)([:@])([\d.]+)(!?)$/.exec(q);
    if (!m) throw new Error(`looks: cannot read "${q}"`);
    return { from: Number(m[1] || 1), n: Number(m[2]), [m[3] === '@' ? 'at' : 'until']: Number(m[4]), skip: !m[5] };
  });
play = fillPlay(play);
cfg.drill.play = play;
cfg.teams[0].offense.set = OFFENSE_SETS[play.base] ? play.base : 'vertical';
for (const k of ['stance', 'force', 'mark']) if (opt[k]) cfg.teams[1].defense[k] = opt[k];
if (opt.out) cfg.drill.out = Number(opt.out);
if (opt.across) cfg.drill.across = Number(opt.across);

const s = runPlayReps(cfg, tables, n);
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}%` : '–');
const t = s.turnovers;
console.log(`${s.reps} possessions, play "${play.label}" (${play.length} s${play.looks.length ? `, ${play.looks.length} look${play.looks.length === 1 ? '' : 's'}` : ''}), then ${play.base}; disc ${cfg.drill.out} yd out, across ${cfg.drill.across}`);
console.log(`goals ${pct(s.goals, s.reps)}   completion ${pct(s.completions, s.throws)}   ${s.perRep.toFixed(1)} throws, ${s.time.toFixed(0)} s, ${s.gain.toFixed(0)} yd a possession`);
console.log(`ended on the play: goals ${s.play.goals} (${pct(s.play.goals, s.reps)})  turnovers ${s.play.turnovers} (${pct(s.play.turnovers, s.reps)})`);
console.log(`turnovers: blocked ${t.block}  hand-blocked ${t.markBlock}  dropped ${t.drop}  thrown away ${t.throwaway}  out ${t.out}  stalled ${t.stall}  stopped ${s.stopped}`);
console.log('during the play   thrown to        completed');
for (let k = 1; k <= 7; k++) {
  const u = s.opts[`P${k}`] || [0, 0, 0];
  console.log(`  player ${k}       ${String(u[1]).padStart(5)} ${pct(u[1], u[0]).padStart(5)}   ${String(u[2]).padStart(5)} ${pct(u[2], u[1]).padStart(5)}`);
}
if (s.looks.length) {
  console.log('looks             thrown   completed   left the hand at (middle)   moved on (covered)');
  for (const q of s.looks) {
    const what = `${q.from}>${q.n} ${q.at != null ? `at ${q.at} s` : `${q.start}-${q.until} s${q.skip ? '' : '!'}`}`;
    console.log(`  ${what.padEnd(15)} ${String(q.thrown).padStart(5)}   ${String(q.completed).padStart(5)} ${pct(q.completed, q.thrown).padStart(5)}   ${(q.release == null ? '–' : `${q.release.toFixed(2)} s`).padEnd(10)}                 ${q.at != null ? '' : q.skip ? `${q.skipped}${q.leftAt == null ? '' : `, at ${q.leftAt.toFixed(2)} s`}` : 'off'}`);
  }
}
