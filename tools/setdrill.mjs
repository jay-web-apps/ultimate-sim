// The set workshop's drill, headless: node tools/setdrill.mjs [possessions] [key=value ...]
//   set=vertical|horizontal|side   the offense's set (default vertical)
//   counters=0   go=1              counter cuts off; throw-and-go on
//   out=45       across=0          the disc's start: yards from the goal line attacked; -1 break sideline .. 1 open sideline
//   stance= force= mark=           the defense (as tools/game.mjs)
//   shots=sure                     long throws not weighed against keeping the disc
//   reset=off|6                    the stall count from which the thrower turns to the dump (the presets say 4)
//   on=2|3       count=6           the handler workshop: only the thrower and one or two handlers, each covered; the stall count at the start
import { tableFor } from '../src/core/flight.js';
import { runSetReps, defaultSetDrillConfig } from '../src/game/setdrill.js';
import { OFFENSE_SETS, GO } from '../src/game/playbook.js';

const args = process.argv.slice(2);
const n = Number(args.find((a) => /^\d+$/.test(a)) || 200);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
const cfg = defaultSetDrillConfig();
cfg.seed = 500;
cfg.teams[0].offense.set = opt.set || 'vertical';
if (opt.counters != null || opt.go != null || opt.reset != null) {
  const set = JSON.parse(JSON.stringify(OFFENSE_SETS[cfg.teams[0].offense.set]));
  if (opt.counters != null) set.flow.counters = opt.counters !== '0';
  if (opt.go === '1') set.thrower.go = { ...GO.to };
  if (opt.reset != null) set.thrower.reset = opt.reset === 'off' ? null : Number(opt.reset);
  cfg.teams[0].offense.custom = set;
}
if (opt.shots) cfg.teams[0].offense.shots = opt.shots; // sure = long throws only when good enough on their own
for (const k of ['stance', 'force', 'mark']) if (opt[k]) cfg.teams[1].defense[k] = opt[k];
if (opt.out) cfg.drill.out = Number(opt.out);
if (opt.across) cfg.drill.across = Number(opt.across);
if (opt.on) cfg.drill.small = Number(opt.on);
if (opt.count) cfg.drill.count = Number(opt.count);

const s = runSetReps(cfg, tables, n);
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}%` : '–');
const t = s.turnovers;
console.log(`${s.reps} possessions, set ${opt.set || 'vertical'}, disc ${cfg.drill.out} yd out, across ${cfg.drill.across}`);
console.log(`goals ${pct(s.goals, s.reps)}   completion ${pct(s.completions, s.throws)}   ${s.perRep.toFixed(1)} throws, ${s.time.toFixed(0)} s, ${s.gain.toFixed(0)} yd a possession   counters ${(s.counters / s.reps).toFixed(1)}`);
console.log(`turnovers: blocked ${t.block}  hand-blocked ${t.markBlock}  dropped ${t.drop}  thrown away ${t.throwaway}  out ${t.out}  stalled ${t.stall}  stopped ${s.stopped}`);
if (s.small) console.log(`${s.small} on ${s.small}, count from ${cfg.drill.count}: reset caught ${pct(s.resets, s.reps)} (${s.resets}/${s.reps})   at stall ${s.resetStall.toFixed(1)} on average, ${s.late} at 8 or later   ${s.resetGain >= 0 ? '+' : ''}${s.resetGain.toFixed(1)} yd upfield, ${s.resetSide.toFixed(1)} yd to the break side on average   upfield ${s.where.up}  across to the break side ${s.where.brk}  to the open side ${s.where.open}  back ${s.where.back}`);
console.log('position:cut     cuts   thrown to   completed');
for (const [k, u] of Object.entries(s.opts).sort()) console.log(`  ${k.padEnd(14)} ${String(u[0]).padStart(5)}   ${String(u[1]).padStart(5)} ${pct(u[1], u[0]).padStart(5)}   ${String(u[2]).padStart(5)} ${pct(u[2], u[1]).padStart(5)}`);
