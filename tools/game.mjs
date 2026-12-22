// Headless 7-on-7 games: node tools/game.mjs [games] [key=value ...]
//   games            how many seeded games to play (default 10)
//   stance=level|under|deep     both teams' man stance (or stance0= / stance1= for one team)
//   force=forehand|backhand     both teams' force (or force0= / force1=)
//   mark=balanced|around|io|shift   both teams' marking stance (or mark0= / mark1=)
//   then=around at=4                from that stall count the marker changes to this stance (or then0= at0= ...)
//   markskill=0.5  break=0.5     both teams' marking and mark-breaking skill, 0..1 (or with 0 / 1)
//   start=pull|brick            how points start
//   to=7             points to win
//   log=1            print the first game's play-by-play
// Prints completion, turnovers by kind, holds, throws per point, and flags
// anything stuck (a long gap with no pass, turnover or goal).
import { tableFor } from '../src/core/flight.js';
import { Game } from '../src/game/game.js';
import { defaultGameConfig } from '../src/game/sets.js';

const args = process.argv.slice(2);
const games = Number(args.find((a) => /^\d+$/.test(a)) || 10);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);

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
  {
  }
  const G = new Game(cfg, tables);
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
    tot[i].io += s.breaks.io;
    tot[i].ioC += s.breakCompletions.io;
    tot[i].around += s.breaks.around;
    tot[i].aroundC += s.breakCompletions.around;
    for (const [k, v] of Object.entries(s.turnovers)) tot[i].turnovers[k] = (tot[i].turnovers[k] || 0) + v;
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
console.log(`${games} games to ${opt.to || 7}, start ${opt.start || 'pull'}, mark ${opt.mark || `${opt.mark0 || 'balanced'}/${opt.mark1 || 'balanced'}`}, stance ${opt.stance || `${opt.stance0 || 'level'}/${opt.stance1 || 'level'}`}, force ${opt.force || `${opt.force0 || 'forehand'}/${opt.force1 || 'forehand'}`}`);
console.log(`points ${points}   wins ${wins.join('-')}   stuck ${stuck}   longest gap ${longest.toFixed(1)} s`);
console.log(`completion       ${pct(both('completions'), both('throws'))}  (${both('completions')}/${both('throws')})`);
console.log(`hucks (30 m+)    ${pct(both('huckCompletions'), both('hucks'))}  (${both('huckCompletions')}/${both('hucks')}), ${pct(both('hucks'), both('throws'))} of throws`);
console.log(`break throws     inside-out ${pct(both('ioC'), both('io'))} (${both('ioC')}/${both('io')})   around ${pct(both('aroundC'), both('around'))} (${both('aroundC')}/${both('around')})   ${pct(both('io') + both('around'), both('throws'))} of throws`);
console.log(`holds            ${pct(holds, points)}   clean holds ${pct(cleanHolds, points)}`);
console.log(`per point        ${(pointThrows / points).toFixed(1)} throws, ${(nTurn / points).toFixed(2)} turnovers, ${(pointTime / points).toFixed(0)} s`);
console.log(`score per poss.  ${pct(both('goals'), both('possessions'))}`);
console.log(`turnovers        block ${turns[0]}  hand block ${turns[1]}  drop ${turns[2]}  throwaway ${turns[3]}  out ${turns[4]}  stall ${turns[5]}`);
console.log(`by team          ${[0, 1].map((i) => `${pct(tot[i].completions, tot[i].throws)} comp, ${tot[i].goals} goals`).join('  |  ')}`);
console.log(`speed            ${(wall / steps).toFixed(3)} ms a step (worst ${slowest.toFixed(1)}), ${(simTime / (wall / 1000)).toFixed(0)}x real time`);
