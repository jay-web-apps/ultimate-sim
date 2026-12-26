// Headless 7-on-7 games: node tools/game.mjs [games] [key=value ...]
//   games            how many seeded games to play (default 10)
//   stance=level|under|deep     both teams' man stance (or stance0= / stance1= for one team)
//   force=forehand|backhand     both teams' force (or force0= / force1=)
//   mark=balanced|around|io|shift   both teams' marking stance (or mark0= / mark1=)
//   then=around at=4                from that stall count the marker changes to this stance (or then0= at0= ...)
//   markskill=0.5  break=0.5     both teams' marking and mark-breaking skill, 0..1 (or with 0 / 1)
//   set=vertical|horizontal|side    both teams' offensive set (or set0= / set1=)
//   counters=0   go=1           counter cuts off; throw-and-go on (both teams)
//   shots=sure                  long throws only when good enough on their own, not weighed against keeping the disc (or shots0= / shots1=)
//   reset=off|6                 the stall count from which the thrower turns to the dump (the presets say 4; or reset0= / reset1=)
//   pull=vgood|elite            the puller (or pull0= / pull1=; default good)
//   swap=1                      team 1 receives the first pull in every other game (for comparing two unlike teams)
//   opts=1                      print how often each position's options were used
//   play=example|<file.json>    both teams run this set play off the pull and off a turnover (or play0= / play1=)
//   playon=pull                 ...off the pull only
//   goalplay=example|<file>     the play off a turnover within 20 yd of the goal line (or goalplay0= / goalplay1=)
//   start=pull|brick            how points start
//   wind=15 winddir=0           wind in mph, and where it blows: 0 = the way team 0 attacks first, 90 = across (src/game/wind.js)
//   field=wet                   rain: less grip (src/game/move.js) and a wet disc (WET_DISC in src/game/rules.js)
//   to=7             points to win
//   log=1            print the first game's play-by-play
// Prints completion, turnovers by kind, holds, throws per point, and flags
// anything stuck (a long gap with no pass, turnover or goal).
import { tableFor } from '../src/core/flight.js';
import { Game } from '../src/game/game.js';
import { defaultGameConfig } from '../src/game/sets.js';
import { OFFENSE_SETS, GO } from '../src/game/playbook.js';
import { PLAYS } from '../src/game/plays.js';
import { groundOf } from '../src/game/throwing.js';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const games = Number(args.find((a) => /^\d+$/.test(a)) || 10);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);

const optUse = {};
let counters = 0;
const plays = { run: 0, set: 0, throws: 0, completions: 0, goals: 0, turnovers: 0 };
const tot = [0, 1].map(() => ({ io: 0, ioC: 0, around: 0, aroundC: 0, throws: 0, completions: 0, hucks: 0, huckCompletions: 0, goals: 0, possessions: 0, turnovers: {} }));
let points = 0;
let holds = 0;
let pointTime = 0;
let pointThrows = 0;
let cleanHolds = 0;
let stuck = 0;
let longest = 0;
let simTime = 0;
let wall = 0;
let steps = 0;
let slowest = 0;
const wins = [0, 0];
const long = { io: [0, 0], around: [0, 0], curvedIO: [0, 0], curved: [0, 0] };
const ground = [0, 0]; // what each team took its possessions to be worth by the end of a game (throwing.js groundOf), summed
const byWind = [0, 1].map(() => ({}));
const resets = {};

for (let g = 0; g < games; g++) {
  const cfg = defaultGameConfig();
  cfg.seed = 1000 + g;
  if (opt.to) cfg.gameTo = Number(opt.to);
  for (const i of [0, 1]) {
    cfg.teams[i].defense.stance = opt[`stance${i}`] || opt.stance || cfg.teams[i].defense.stance;
    cfg.teams[i].defense.force = opt[`force${i}`] || opt.force || cfg.teams[i].defense.force;
    cfg.teams[i].defense.mark = opt[`mark${i}`] || opt.mark || cfg.teams[i].defense.mark;
    const then = opt[`then${i}`] || opt.then;
    if (then) cfg.teams[i].defense.markPlan = [{ from: Number(opt[`at${i}`] ?? opt.at ?? 4), mark: then }];
    cfg.teams[i].skills.mark = Number(opt[`markskill${i}`] ?? opt.markskill ?? cfg.teams[i].skills.mark);
    cfg.teams[i].skills.brk = Number(opt[`break${i}`] ?? opt.break ?? cfg.teams[i].skills.brk);
  }
  if (opt.start) cfg.start = opt.start;
  if (opt.field) cfg.field = opt.field;
  if (opt.wind) cfg.wind = { mph: Number(opt.wind), dir: Number(opt.winddir || 0), ...(opt.gust ? { gust: Number(opt.gust) } : {}) };
  for (const i of [0, 1]) {
    const name = opt[`set${i}`] || opt.set || 'vertical';
    cfg.teams[i].offense.set = name;
    cfg.teams[i].offense.shots = opt[`shots${i}`] || opt.shots || cfg.teams[i].offense.shots;
    cfg.teams[i].skills.pull = opt[`pull${i}`] || opt.pull || cfg.teams[i].skills.pull;
    const reset = opt[`reset${i}`] ?? opt.reset;
    if (opt.counters != null || opt.go != null || reset != null) {
      // the preset with a switch changed: handed over whole, as the workshop does
      const set = JSON.parse(JSON.stringify(OFFENSE_SETS[name]));
      if (opt.counters != null) set.flow.counters = opt.counters !== '0';
      if (opt.go === '1') set.thrower.go = { ...GO.to };
      if (reset != null) set.thrower.reset = reset === 'off' ? null : Number(reset);
      cfg.teams[i].offense.custom = set;
    }
    const read = (name) => (!name ? null : PLAYS[name] ? JSON.parse(JSON.stringify(PLAYS[name])) : JSON.parse(readFileSync(name, 'utf8')));
    const play = read(opt[`play${i}`] || opt.play);
    cfg.teams[i].offense.plays = { pull: play, turnover: opt.playon === 'pull' ? null : play, goal: read(opt[`goalplay${i}`] || opt.goalplay) };
  }
  const G = new Game(cfg, tables);
  if (opt.swap === '1' && g % 2) G.startPoint(1); // the other team receives first
  let lastEvent = 0;
  let nEv = 0;
  while (G.phase !== 'over' && G.t < 3600) {
    const w0 = performance.now();
    G.step();
    const w = performance.now() - w0;
    wall += w;
    steps++;
    if (w > slowest) slowest = w;
    if (G.events.length > nEv) {
      nEv = G.events.length;
      lastEvent = G.t;
    }
    const gap = G.t - lastEvent;
    if (gap > longest) longest = gap;
    if (gap > 45) {
      stuck++;
      console.log(`STUCK game ${cfg.seed} at t=${G.t.toFixed(1)} phase=${G.phase} holder=${G.holder} picker=${G.picker}`);
      break;
    }
    for (const p of G.players) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error(`NaN position, game ${cfg.seed} t=${G.t}`);
    }
  }
  if (G.phase !== 'over' && G.t >= 3600) console.log(`UNFINISHED game ${cfg.seed}: ${G.score.join('-')} after an hour`);
  if (opt.log && g === 0) for (const e of G.events) console.log(`${e.t.toFixed(1).padStart(7)}  ${e.score.join('-')}  ${e.text}`);
  simTime += G.t;
  for (const i of [0, 1]) {
    const s = G.stats[i];
    for (const k of ['throws', 'completions', 'hucks', 'huckCompletions', 'goals', 'possessions']) tot[i][k] += s[k];
    tot[i].rated = (tot[i].rated || 0) + s.rated;
    tot[i].io += s.breaks.io;
    tot[i].ioC += s.breakCompletions.io;
    tot[i].around += s.breaks.around;
    tot[i].aroundC += s.breakCompletions.around;
    tot[i].curved = (tot[i].curved || 0) + s.curved;
    tot[i].curvedC = (tot[i].curvedC || 0) + s.curvedCompletions;
    tot[i].curvedIO = (tot[i].curvedIO || 0) + s.curvedIO;
    tot[i].curvedIOC = (tot[i].curvedIOC || 0) + s.curvedIOCompletions;
    for (const k of Object.keys(long)) for (const j of [0, 1]) long[k][j] += s.long[k][j];
    for (const k of ['chain', 'chainCompletions', 'chainHucks']) tot[i][k] = (tot[i][k] || 0) + s[k];
    for (const [k, v] of Object.entries(s.resets)) resets[k] = (resets[k] || 0) + v;
    ground[i] += groundOf(G, i).k;
    for (const [side, c] of Object.entries(s.byWind)) for (const [k, v] of Object.entries(c)) ((byWind[i][side] ??= {})[k] = (byWind[i][side][k] || 0) + v);
    for (const [k, v] of Object.entries(s.turnovers)) tot[i].turnovers[k] = (tot[i].turnovers[k] || 0) + v;
    counters += s.counters;
    for (const k of Object.keys(plays)) plays[k] += s.plays[k];
    for (const [k, v] of Object.entries(s.opts)) {
      const u = (optUse[k] ??= [0, 0, 0]);
      for (const j of [0, 1, 2]) u[j] += v[j];
    }
  }
  for (const p of G.points) {
    points++;
    if (p.hold) holds++;
    if (p.hold && p.turnovers === 0) cleanHolds++;
    pointTime += p.end - p.start;
    pointThrows += p.throws;
  }
  if (G.phase === 'over') wins[G.score[0] > G.score[1] ? 0 : 1]++;
}

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '–');
const both = (k) => tot[0][k] + tot[1][k];
const tk = (k) => (tot[0].turnovers[k] || 0) + (tot[1].turnovers[k] || 0);
const turns = ['block', 'markBlock', 'drop', 'throwaway', 'out', 'stall'].map(tk);
const nTurn = turns.reduce((a, b) => a + b, 0);
console.log(`${games} games to ${opt.to || 7}, set ${opt.set || `${opt.set0 || 'vertical'}/${opt.set1 || 'vertical'}`}${opt.counters === '0' ? ', no counters' : ''}${opt.go === '1' ? ', throw-and-go' : ''}, start ${opt.start || 'pull'},${opt.field === 'wet' ? ' WET field,' : ''}${opt.wind ? ` WIND ${opt.wind} mph toward ${opt.winddir || 0},` : ''} mark ${opt.mark || `${opt.mark0 || 'balanced'}/${opt.mark1 || 'balanced'}`}, stance ${opt.stance || `${opt.stance0 || 'level'}/${opt.stance1 || 'level'}`}, force ${opt.force || `${opt.force0 || 'forehand'}/${opt.force1 || 'forehand'}`}`);
console.log(`points ${points}   wins ${wins.join('-')}   stuck ${stuck}   longest gap ${longest.toFixed(1)} s`);
console.log(`completion       ${pct(both('completions'), both('throws'))}  (${both('completions')}/${both('throws')})`);
if (opt.wind || opt.rated) console.log(`thrower's rating ${pct(both('rated'), both('throws'))} on average for the throws made`);
console.log(`hucks (30 m+)    ${pct(both('huckCompletions'), both('hucks'))}  (${both('huckCompletions')}/${both('hucks')}), ${pct(both('hucks'), both('throws'))} of throws`);
console.log(`break throws     inside-out ${pct(both('ioC'), both('io'))} (${both('ioC')}/${both('io')}), of them curved ${both('curvedIOC')}/${both('curvedIO')}   around ${pct(both('aroundC'), both('around'))} (${both('aroundC')}/${both('around')}), of them curved ${both('curvedC')}/${both('curved')}   ${pct(both('io') + both('around'), both('throws'))} of throws`);
const fr = ([n, c]) => `${c}/${n}`;
console.log(`breaks of 20 m+  inside-out ${fr(long.io)}, of them curved ${fr(long.curvedIO)}   around ${fr(long.around)}, of them curved ${fr(long.curved)}`);
console.log(`holds            ${pct(holds, points)}   clean holds ${pct(cleanHolds, points)}`);
console.log(`per point        ${(pointThrows / points).toFixed(1)} throws, ${(nTurn / points).toFixed(2)} turnovers, ${(pointTime / points).toFixed(0)} s`);
console.log(`score per poss.  ${pct(both('goals'), both('possessions'))}`);
console.log(`turnovers        block ${turns[0]}  hand block ${turns[1]}  drop ${turns[2]}  throwaway ${turns[3]}  out ${turns[4]}  stall ${turns[5]}`);
console.log(`by team          ${[0, 1].map((i) => `${pct(tot[i].completions, tot[i].throws)} comp, ${tot[i].goals} goals, hucks ${tot[i].huckCompletions}/${tot[i].hucks}`).join('  |  ')}`);
console.log(`keeping the disc ${[0, 1].map((i) => `possessions went to the power ${(ground[i] / games).toFixed(2)} of the set's usual chances, as the team had it by the end of a game`).join('  |  ')}`);
if (opt.wind) {
  const lab = { down: 'with the wind', up: 'into the wind', cross: 'across it' };
  for (const side of ['down', 'up', 'cross']) {
    const rows = [0, 1].map((i) => byWind[i][side]).filter((c) => c && c.poss);
    if (!rows.length) continue;
    const one = (c) => `${pct(c.goals, c.poss)} of ${c.poss} possessions scored, ${pct(c.completions, c.throws)} of ${c.throws} throws (rated ${pct(c.rated, c.throws)}), hucks ${c.huckCompletions}/${c.hucks}, ${(c.throws / c.poss).toFixed(1)} throws a possession`;
    const sum = {};
    for (const c of rows) for (const [k, v] of Object.entries(c)) sum[k] = (sum[k] || 0) + v;
    console.log(`${lab[side].padEnd(16)} ${one(sum)}`);
    if (opt.shots0 || opt.shots1) [0, 1].forEach((i) => byWind[i][side] && console.log(`   team ${i}        ${one(byWind[i][side])}`));
  }
}
if (both('chain')) console.log(`taken on the sums ${[0, 1].map((i) => `${tot[i].chainCompletions}/${tot[i].chain} (${pct(tot[i].chainCompletions, tot[i].chain)}), ${tot[i].chainHucks} of them 30 m+`).join('  |  ')}`);
if (resets.n) console.log(`resets           ${pct(resets.c, resets.n)} (${resets.c}/${resets.n}) of throws to a handler, ${pct(resets.n, tot[0].throws + tot[1].throws)} of throws, at stall ${(resets.stall / resets.n).toFixed(1)} on average, rated ${pct(resets.rated, resets.n)}; taken by the set's count rule ${resets.ruleC}/${resets.rule} (${pct(resets.ruleC, resets.rule)})`);
console.log(`speed            ${(wall / steps).toFixed(3)} ms a step (worst ${slowest.toFixed(1)}), ${(simTime / (wall / 1000)).toFixed(0)}x real time`);
console.log(`counter cuts     ${counters} (${(counters / points).toFixed(1)} a point)`);
if (plays.run) console.log(`set plays        run ${plays.run} (${(plays.run / points).toFixed(1)} a point), lined up in time ${pct(plays.set, plays.run)}; passes on the play ${plays.completions}/${plays.throws} (${pct(plays.completions, plays.throws)}), goals off it ${plays.goals}, turnovers on it ${plays.turnovers}`);
if (opt.opts) {
  console.log('position:cut     cuts   thrown to   completed');
  for (const [k, u] of Object.entries(optUse).sort()) console.log(`  ${k.padEnd(14)} ${String(u[0]).padStart(5)}   ${String(u[1]).padStart(5)} ${pct(u[1], u[0]).padStart(6)}   ${String(u[2]).padStart(5)} ${pct(u[2], u[1]).padStart(6)}`);
}
