// Offense AI for the 7-on-7 game. It runs a set from the playbook
// (src/game/playbook.js): six positions for the players without the disc, each
// with a place to stand and an ordered list of options (named cuts to a spot).
//
// What is a rule here: where the positions are, whose turn it is, the shape of
// a cut (a fake toward the next option, then the run to the spot), and when a
// cut counts as taken away. What is not: whether a cut gets open, whether it is
// thrown, whether the counter works.
import { steerArrive, steerVelocity } from '../core/physics.js';
import { push, runToward, turnIn } from './move.js';
import { CUTS, GO, setOf, spotOf, formation } from './playbook.js';
import { W, L, clamp } from './rules.js';

const IN = 4; // cuts aim no closer to a line than this, m
const CROWD = 7; // an option is off while a teammate is cutting to a spot this close, m
const TAKEN = [0.6, 1.8]; // at the start of a cut: off if the defender is this much nearer the spot (drawn each time), m
const AHEAD = 1.5; // during a cut: countered if the defender is this much nearer the spot, m
const COUNTER_AFTER = 0.7; // ...at least this long into the run, s
const OUT_OF_TURN = 3; // a player with no option on waits this long for another turn, s

const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const cutSpot = (s) => ({ x: clamp(s.x, IN, W - IN), y: clamp(s.y, IN, L - IN) });

// Who is the thrower and who is in which position. Called whenever a new player
// has, or is about to pick up, the disc. Handlers go to the handler positions;
// everyone else to whichever position is nearest (least running in total).
export function assignRoles(G) {
  const team = G.offense;
  const set = setOf(G, team);
  const ref = G.ref();
  const tid = G.holder ?? G.picker ?? (G.flight ? G.flight.receiver : null);
  const others = G.teamPlayers(team).filter((p) => p.id !== tid);
  const F = formation(G, team, ref, set);
  const where = new Map(); // player -> position index
  const free = new Set(others);
  const open = [];
  set.positions.forEach((pos, i) => {
    if (!pos.handler) return open.push(i);
    let best = null;
    let bd = Infinity;
    for (const p of free) {
      const dd = hyp(p, F[i]) + (p.handler ? 0 : 12);
      if (dd < bd) {
        bd = dd;
        best = p;
      }
    }
    if (!best) return open.push(i);
    where.set(best, i);
    free.delete(best);
  });
  // the rest: try every way of sharing the positions out
  const rest = [...free];
  const n = Math.min(rest.length, open.length);
  let bestCost = Infinity;
  let bestPerm = null;
  const perm = [];
  const used = new Array(open.length).fill(false);
  const walk = (k, cost) => {
    if (cost >= bestCost) return;
    if (k === n) {
      bestCost = cost;
      bestPerm = [...perm];
      return;
    }
    for (let j = 0; j < open.length; j++) {
      if (used[j]) continue;
      used[j] = true;
      perm[k] = j;
      walk(k + 1, cost + hyp(rest[k], F[open[j]]));
      used[j] = false;
    }
  };
  walk(0, 0);
  for (let k = 0; k < n; k++) where.set(rest[k], open[bestPerm[k]]);

  for (const p of G.teamPlayers(team)) {
    const was = p.role;
    const had = p.pos;
    if (p.id === tid) {
      p.role = 'thrower';
      p.oc = { state: 'hold' };
      continue;
    }
    p.pos = where.get(p) ?? 0;
    p.role = set.positions[p.pos].handler ? 'reset' : 'stack';
    const cutting = p.oc.state === 'cut';
    // a cutter's cut in progress carries on (so does a throw-and-go); anyone whose job changed starts afresh
    if (cutting && (p.oc.kind === 'go' || (p.role === 'stack' && was === 'stack'))) {
      if (had !== p.pos) p.oc.final = true; // a different position's options now: finish this run, no counter
    } else p.oc = { state: 'hold' };
  }
}

function go(G, p, a) {
  push(p, a, p.A, G.cfg.dt);
}

// Run the legs of a cut. A leg is {to: {x, y}} with a pace (share of top speed)
// and a time it ends; `sit` = stop at the point and wait. Returns false when
// the legs are finished. The cutter knows the leg that follows, so they slow
// for the turn into it before it comes (by the clock or at the spot, whichever
// is first) and take it at the speed its angle allows (move.js).
function runLegs(G, p) {
  const oc = p.oc;
  const A = p.A;
  while (oc.i < oc.legs.length) {
    const leg = oc.legs[oc.i];
    if (G.t >= leg.until) {
      oc.i++;
      continue;
    }
    const v = (leg.pace ?? 1) * A.vmax;
    const dx = leg.to.x - p.x;
    const dy = leg.to.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (leg.sit) {
      go(G, p, dist < 6 ? steerArrive(p, leg.to.x, leg.to.y, A) : steerVelocity(p, (dx / dist) * v, (dy / dist) * v));
      return true;
    }
    const nx = oc.legs[oc.i + 1];
    const left = leg.until - G.t;
    const byClock = nx && left < (dist - 1.2) / Math.max(Math.hypot(p.vx, p.vy), 0.5 * v);
    const r = runToward(p, A, leg.to, v, nx ? { next: nx.to, in: byClock ? left : null } : null);
    if (dist < (nx && !byClock ? Math.max(1.2, turnIn(A, r[3])) : 1.2)) {
      oc.i++;
      continue;
    }
    go(G, p, r);
    return true;
  }
  return false;
}

// Which option the player takes: the first, in order of preference, that they
// have not tried, that has room, that no teammate is already cutting to, and
// that their defender has not taken away. `lax` (the start of a cut): with
// nothing clearly on, go with the first that has room anyway. -1 = none.
function pickOption(G, p, pos, flip, ref, set, lax) {
  const tried = p.oc.tried || [];
  const m = G.players[p.man];
  const d = G.dir[p.team];
  const taken = TAKEN[0] + (TAKEN[1] - TAKEN[0]) * G.rng();
  const mates = G.teamPlayers(p.team);
  let fallback = -1;
  for (let k = 0; k < pos.options.length; k++) {
    if (tried.includes(k)) continue;
    const o = pos.options[k];
    const C = CUTS[o.cut];
    const s = cutSpot(spotOf(G, p.team, ref, set, o.to, flip));
    const run = hyp(p, s);
    if (run < C.room) continue;
    if (C.maxFrom && d * (p.y - ref.y) > C.maxFrom) continue; // already too far for the thrower
    if (mates.some((q) => q !== p && q.oc.state === 'cut' && q.oc.spot && hyp(q.oc.spot, s) < CROWD)) continue;
    if (fallback < 0) fallback = k;
    if (hyp(m, s) - run < -taken) continue; // the defender is sitting on it
    return k;
  }
  return lax ? fallback : -1;
}

// Start (or, mid-cut, switch to) an option. A first cut begins with a fake
// toward the next option's spot: the fake and the counter are the same move.
// Returns false if no option is on.
function startCut(G, p, pos, flip, ref, set, counter) {
  const k = pickOption(G, p, pos, flip, ref, set, !counter);
  if (k < 0) return false;
  const rng = G.rng;
  const team = p.team;
  const o = pos.options[k];
  const C = CUTS[o.cut];
  const base = spotOf(G, team, ref, set, o.to, flip);
  const sp = C.spread || 0;
  const spot = cutSpot({ x: base.x + sp * (2 * rng() - 1), y: base.y + 0.8 * sp * (2 * rng() - 1) });
  const t0 = G.t;
  const legs = [];
  let fake = 0;
  if (!counter) {
    fake = C.fake[0] + (C.fake[1] - C.fake[0]) * rng();
    const other = pos.options.length > 1 ? pos.options[(k + 1) % pos.options.length] : null;
    // toward the counter's spot; with only one option, a step straight away from this one
    const f = other ? cutSpot(spotOf(G, team, ref, set, other.to, flip)) : { x: 2 * p.x - spot.x, y: 2 * p.y - spot.y };
    legs.push({ to: f, pace: other ? 0.8 : 0.9, until: t0 + fake });
  }
  legs.push({ to: spot, pace: 1, until: t0 + fake + C.hold, sit: C.sit });
  const key = `${pos.id}:${o.cut}`;
  p.oc = { state: 'cut', kind: o.cut, key, legs, i: 0, spot, runAt: t0 + fake, tried: [...(p.oc.tried || []), k], counter: !!counter };
  p.lastCut = G.t;
  const use = (G.stats[team].opts[key] ??= [0, 0, 0]);
  use[0]++;
  if (counter) G.stats[team].counters++;
  return true;
}

// Throw-and-go: the thrower takes off as the disc leaves, for a return pass
// (if the set says so and the throw was a short one).
export function startGo(G, h, dist, target) {
  const set = setOf(G, h.team);
  const g = set.thrower.go;
  if (!g || dist > GO.maxThrow) return;
  // the spot is measured from where the throw is going: past the receiver, on the thrower's side of them
  const spot = cutSpot({ x: target.x + Math.sign(h.x - target.x || 1) * g.side, y: target.y + G.dir[h.team] * g.fwd });
  if (hyp(h, spot) < 5) return;
  h.oc = { state: 'cut', kind: 'go', key: 'T:go', legs: [{ to: spot, pace: 1, until: G.t + GO.hold, sit: true }], i: 0, spot, runAt: G.t, tried: [], final: true };
  const use = (G.stats[h.team].opts['T:go'] ??= [0, 0, 0]);
  use[0]++;
}

// Move every offensive player who isn't busy with the disc. `skip` = players
// already moved this step (going for the disc in the air).
export function offenseTick(G, skip) {
  const team = G.offense;
  const set = setOf(G, team);
  const T = G.off[team];
  const ref = G.ref();
  const mine = G.teamPlayers(team);
  const F = formation(G, team, ref, set);
  const cutting = G.phase === 'live' || (G.phase === 'flight' && G.flight.team === team && !G.flight.pull);
  const receiver = G.pending ? G.pending.to : G.flight ? G.flight.receiver : null;
  const posOf = (p) => set.positions[p.pos] || set.positions[0];
  const placed = (p) => p.role === 'stack' || p.role === 'reset';

  // Whose turn: of the positions that cut in turn, whoever has waited longest (earlier turns first).
  let maxTurn = 0;
  for (const pos of set.positions) if (pos.turn != null && pos.turn > maxTurn) maxTurn = pos.turn;
  const nCut = mine.filter((p) => placed(p) && p.oc.state === 'cut' && p.oc.kind !== 'go' && p.id !== receiver && posOf(p).turn != null).length;
  if (cutting && nCut < set.flow.most && G.t >= T.nextCutAt) {
    let best = null;
    let bs = -Infinity;
    for (const p of mine) {
      if (!placed(p) || p.oc.state !== 'hold' || p.id === receiver || p.busy || p.down) continue;
      const pos = posOf(p);
      if (pos.turn == null || !pos.options.length) continue;
      const sc = Math.min(20, G.t - p.lastCut) + 0.3 * (maxTurn - pos.turn);
      if (sc > bs) {
        bs = sc;
        best = p;
      }
    }
    if (best) {
      if (startCut(G, best, posOf(best), F[best.pos].flip, ref, set, false)) T.nextCutAt = G.t + set.flow.next;
      else {
        best.lastCut = G.t - (20 - OUT_OF_TURN); // nothing on for them: someone else's turn
        T.nextCutAt = G.t + 0.3;
      }
    }
  }

  for (const p of mine) {
    if (skip.has(p.id) || p.busy) continue;
    const A = p.A;
    if (p.id === G.holder) {
      go(G, p, steerVelocity(p, 0, 0));
      continue;
    }
    if (G.phase === 'pickup' && p.id === G.picker) {
      go(G, p, steerArrive(p, G.disc.x, G.disc.y, A));
      continue;
    }
    // Thrown to (or about to be): keep running the line the throw is led to.
    if (G.pending && p.id === G.pending.to) {
      const c = G.pending.commit;
      go(G, p, c ? steerVelocity(p, c[0] * A.vmax, c[1] * A.vmax) : steerVelocity(p, 0, 0));
      continue;
    }
    if (p.role === 'thrower') {
      // just threw it: stands, unless the set has them go
      if (p.oc.state === 'cut' && runLegs(G, p)) continue;
      p.oc = { state: 'hold' };
      go(G, p, steerVelocity(p, 0, 0));
      continue;
    }
    const pos = posOf(p);
    const home = F[p.pos] || F[0];
    if (p.oc.state === 'cut') {
      const oc = p.oc;
      // countered: the defender has got clearly ahead of them to the spot
      if (set.flow.counters && !oc.final && G.t > oc.runAt + COUNTER_AFTER && p.id !== receiver) {
        const left = hyp(p, oc.spot);
        if (left > 3 && hyp(G.players[p.man], oc.spot) - left < -AHEAD) startCut(G, p, pos, home.flip, ref, set, true);
      }
      if (runLegs(G, p)) continue;
      // timed out without the disc: the next option not tried yet, or clear out
      if (!(set.flow.counters && !p.oc.final && startCut(G, p, pos, home.flip, ref, set, true) && runLegs(G, p))) {
        const turn = pos.turn != null && p.oc.kind !== 'go';
        if (pos.clear && turn) {
          const lane = spotOf(G, team, ref, set, { fwd: 0, side: pos.clear.side, from: pos.clear.from }, home.flip);
          p.oc = { state: 'clear', legs: [{ to: { x: clamp(lane.x, IN, W - IN), y: p.y }, pace: 0.8, until: G.t + 1.6 }], i: 0 };
        } else p.oc = { state: 'hold', next: G.t + 0.4 };
        if (turn) {
          p.lastCut = G.t;
          T.nextCutAt = Math.min(T.nextCutAt, G.t + 0.15);
        }
      } else continue;
    }
    if (p.oc.state === 'clear') {
      if (runLegs(G, p)) continue;
      p.oc = { state: 'hold' };
    }
    // positions that go to work late in the count (the resets)
    if (pos.stall != null && pos.options.length && G.phase === 'live' && G.stall >= pos.stall && G.t >= (p.oc.next || 0)) {
      if (startCut(G, p, pos, home.flip, ref, set, false) && runLegs(G, p)) continue;
      p.oc = { state: 'hold', next: G.t + 0.4 };
    }
    go(G, p, steerArrive(p, home.x, home.y, A));
  }
}
