// scratch: why weighing long throws loses with the horizontal stack. node tools/_hz.mjs [games] set=horizontal shots0=chain shots1=sure
import { tableFor } from '../src/core/flight.js';
import { Game } from '../src/game/game.js';
import { defaultGameConfig } from '../src/game/sets.js';
import { shortGame, chainNeed } from '../src/game/throwing.js';
import { L, EZ } from '../src/game/rules.js';
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const games = Number(args.find((a) => /^\d+$/.test(a)) || 20);
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=')));
const tables = tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
const throws = []; // every pass
const poss = []; // every possession: team, states (distance to the goal line at the start and after each catch), goal
for (let g = 0; g < games; g++) {
  const cfg = defaultGameConfig();
  cfg.seed = 1000 + g;
  for (const i of [0, 1]) {
    cfg.teams[i].offense.set = opt[`set${i}`] || opt.set || 'vertical';
    cfg.teams[i].offense.shots = opt[`shots${i}`] || opt.shots || cfg.teams[i].offense.shots;
  }
  const G = new Game(cfg, tables);
  if (g % 2) G.startPoint(1);
  let cur = null; // the pass in the air
  let P = null; // the possession
  let pointThrows = [];
  let pointPoss = [];
  const toGoal = (team, y) => L - EZ - G.yOff(team, y);
  const openPoss = (team, y) => {
    P = { g, team, kind: cfg.teams[team].offense.shots, D: [toGoal(team, y)], goal: false, shots: 0, n: 0 };
    poss.push(P);
    pointPoss.push(P);
  };
  const throwIt = G.throwIt.bind(G);
  G.throwIt = () => {
    const o = G.pending;
    const h = G.players[o.from];
    if (!P || P.team !== h.team || P.closed) openPoss(h.team, h.y);
    const B = shortGame(G, h.team);
    const sN = Math.min(1, o.stall / 10);
    cur = { low: o.p < 0.75 && o.stall < 6, g, team: h.team, kind: cfg.teams[h.team].offense.shots, d: o.d, p: o.p, gain: o.gain, chain: !!o.chain, stall: o.stall, D: toGoal(h.team, h.y), need: chainNeed(B, o.gain), Bc: B.c, Bgain: B.gain, role: G.players[o.to].role, res: null, P };
    P.n++;
    if (cur.chain) P.shots++;
    throws.push(cur);
    pointThrows.push(cur);
    return throwIt();
  };
  const complete = G.complete.bind(G);
  G.complete = (p, s, how) => {
    const pull = !!(G.flight && G.flight.pull);
    const c = cur;
    if (c && !pull) c.res = 'c';
    const r = complete(p, s, how);
    if (c && !pull && c.res === 'c') {
      c.Dafter = Math.max(0, toGoal(p.team, s.y));
      c.P.D.push(c.Dafter);
    }
    return r;
  };
  const turnover = G.turnover.bind(G);
  G.turnover = (type, at, by, how) => {
    const pull = !!(G.flight && G.flight.pull);
    if (!pull && cur && (cur.res == null || cur.res === 'c') && type !== 'stall') cur.res = type;
    if (!pull && P) {
      P.closed = true;
      P.lost = type;
    }
    const r = turnover(type, at, by, how);
    if (!pull && P) P.oppD = toGoal(G.offense, G.disc.y); // where the other team starts
    cur = null;
    return r;
  };
  let score = G.score.slice();
  while (G.phase !== 'over' && G.t < 3600) {
    G.step();
    if (G.score[0] !== score[0] || G.score[1] !== score[1]) {
      const won = G.score[0] !== score[0] ? 0 : 1;
      score = G.score.slice();
      if (P && P.team === won) P.goal = true;
      if (P) P.closed = true;
      for (const t of pointThrows) t.won = t.team === won;
      for (const q of pointPoss) q.won = q.team === won;
      pointThrows = [];
      pointPoss = [];
      P = null;
      cur = null;
    }
  }
}
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(0)}%`.padStart(4) : '   –');
const mean = (xs, f) => (xs.length ? xs.reduce((a, x) => a + f(x), 0) / xs.length : 0);
const line = (label, xs) => `${label.padEnd(34)} n ${String(xs.length).padStart(5)}  rated ${pct(mean(xs, (x) => x.p) * 100, 100)}  completed ${pct(xs.filter((x) => x.res === 'c').length, xs.length)}  gain ${mean(xs, (x) => x.gain).toFixed(0).padStart(3)} m  from ${mean(xs, (x) => x.D).toFixed(0).padStart(3)} m out  stall ${mean(xs, (x) => x.stall).toFixed(1)}  won the point ${pct(xs.filter((x) => x.won).length, xs.length)}`;
for (const team of [0, 1]) {
  const T = throws.filter((t) => t.team === team);
  const PP = poss.filter((q) => q.team === team);
  console.log(`\n== team ${team} (${T[0] ? T[0].kind : '?'})  possessions ${PP.length}, scored ${pct(PP.filter((q) => q.goal).length, PP.length)}, throws a possession ${(T.length / PP.length).toFixed(1)}; short game at the end of a game: completes ${(100 * mean(T.slice(-200), (t) => t.Bc)).toFixed(0)}%, ${mean(T.slice(-200), (t) => t.Bgain).toFixed(1)} m a pass`);
  console.log(line('all throws', T));
  console.log(line('taken on the sums (chain)', T.filter((t) => t.chain)));
  console.log(line('ordinary', T.filter((t) => !t.chain)));
  for (const [a, b] of [[0, 10], [10, 20], [20, 30], [30, 40], [40, 99]]) {
    console.log(line(`  ordinary, ${a}-${b} m long`, T.filter((t) => !t.chain && t.d >= a && t.d < b)));
    console.log(line(`  on the sums, ${a}-${b} m long`, T.filter((t) => t.chain && t.d >= a && t.d < b)));
  }
  for (const [a, b] of [[0, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 1.01]]) console.log(line(`  on the sums, rated ${a}-${b}`, T.filter((t) => t.chain && t.p >= a && t.p < b)));
  for (const [a, b] of [[0, 2], [2, 4], [4, 6], [6, 11]]) console.log(line(`  on the sums, stall ${a}-${b}`, T.filter((t) => t.chain && t.stall >= a && t.stall < b)));
  // does the possession make the ground? from each state (start, each catch), does it get g metres farther (or score)?
  console.log('  making ground from where the disc is (every start and catch): share of times the possession got that much farther; and what the sums say');
  const Bc = mean(T.slice(-200), (t) => t.Bc);
  const Bg = mean(T.slice(-200), (t) => t.Bgain);
  for (const g of [10, 20, 30, 40, 50]) {
    let n = 0;
    let ok = 0;
    for (const q of PP) {
      const best = q.goal ? -1 : Math.min(...q.D);
      for (const D of q.D) {
        if (D < g - 5) continue; // not that far left to go
        n++;
        if (q.goal || D - best >= g) ok++;
      }
    }
    console.log(`    ${g} m: ${pct(ok, n)} of ${n}   sums: ${(100 * Math.pow(Bc, g / Bg)).toFixed(0)}%`);
  }
  // possessions by where they start
  for (const [a, b] of [[0, 20], [20, 40], [40, 60], [60, 80]]) {
    const xs = PP.filter((q) => q.D[0] >= a && q.D[0] < b);
    console.log(`  possessions starting ${a}-${b} m out: ${String(xs.length).padStart(4)}, scored ${pct(xs.filter((q) => q.goal).length, xs.length)}, won the point ${pct(xs.filter((q) => q.won).length, xs.length)}`);
  }
  const lostP = PP.filter((q) => q.lost && q.oppD != null);
  console.log(`  after losing it the other team starts ${mean(lostP, (q) => q.oppD).toFixed(0)} m out on average; after a failed throw on the sums ${mean(T.filter((t) => t.chain && t.res !== 'c' && t.P.oppD != null), (t) => t.P.oppD).toFixed(0)} m; after another failed throw ${mean(T.filter((t) => !t.chain && t.res !== 'c' && t.P.oppD != null), (t) => t.P.oppD).toFixed(0)} m`);
}
if (opt.out) writeFileSync(opt.out, JSON.stringify({ throws: throws.map(({ P, ...t }) => ({ ...t, oppD: t.res === 'c' ? null : P.oppD })), poss }));
