// Offense AI for the 7-on-7 game. Deliberately simple: a set says where
// players stand relative to the disc; one cutter goes at a time, fakes one way
// and breaks the other (away from the side their defender is on); a cutter who
// isn't thrown to clears back to the stack; the reset gets open late in the count.
import { steerArrive, steerVelocity, applyControl } from '../core/physics.js';
import { OFFENSE_SETS } from './sets.js';
import { W, L, clamp } from './rules.js';

const RESET_FROM = 4.5; // stall count at which the reset starts working to get open
const NEXT_CUT = 1.7; // the next cutter goes this long after the last one, s
const MAX_CUTTING = 2; // cutters on the move at once
const IN = 4; // cuts aim no closer to a sideline than this, m

// Where the set puts the reset and the stack, with the disc at `ref`.
export function setSpots(G, team, ref, nStack) {
  const set = OFFENSE_SETS[G.cfg.teams[team].offense.set] || OFFENSE_SETS.vertical;
  const d = G.dir[team];
  const ox = G.openX(team);
  // The reset: behind the disc on the open side, or the other side if there's no room.
  let side = ox;
  if (ref.x + ox * set.reset.open < 2 || ref.x + ox * set.reset.open > W - 2) side = -ox;
  const reset = { x: ref.x + side * set.reset.open, y: clamp(ref.y + d * set.reset.fwd, 1.5, L - 1.5), side };
  // The stack: up the middle of the field, pulled a little toward the disc,
  // squeezed up when the back of the end zone is close.
  const stackX = clamp(W / 2 + 0.35 * (ref.x - W / 2), W / 2 - 7, W / 2 + 7);
  const back = d > 0 ? L - 3 : 3;
  const room = d * (back - ref.y);
  const first = Math.min(set.stack.first, Math.max(3, room - 4 * 1.5));
  const spacing = nStack > 1 ? clamp((room - first) / (nStack - 1), 1.5, set.stack.spacing) : 0;
  const slots = [];
  for (let i = 0; i < nStack; i++) slots.push({ x: stackX, y: ref.y + d * (first + i * spacing) });
  return { reset, slots, stackX };
}

// Who is the thrower, who is the reset, who stacks (and in what order). Called
// whenever a new player has, or is about to pick up, the disc.
export function assignRoles(G) {
  const team = G.offense;
  const d = G.dir[team];
  const ref = G.ref();
  const tid = G.holder ?? G.picker ?? (G.flight ? G.flight.receiver : null);
  const others = G.teamPlayers(team).filter((p) => p.id !== tid);
  const spots = setSpots(G, team, ref, others.length - 1);
  // the handler nearest the reset spot; anyone, if no handler is near
  let reset = null;
  let bd = Infinity;
  for (const p of others) {
    const dd = Math.hypot(p.x - spots.reset.x, p.y - spots.reset.y) + (p.handler ? 0 : 12);
    if (dd < bd) {
      bd = dd;
      reset = p;
    }
  }
  const T = G.off[team];
  for (const p of G.teamPlayers(team)) {
    const was = p.role;
    p.role = p.id === tid ? 'thrower' : p === reset ? 'reset' : 'stack';
    // a cut in progress carries on unless the player's job changed
    if (p.role !== was || p.role !== 'stack') {
      if (T.cutter === p.id) T.cutter = null;
      p.oc = { state: 'hold' };
    }
  }
  const stack = others.filter((p) => p !== reset).sort((a, b) => d * (a.y - b.y));
  stack.forEach((p, i) => (p.slot = i));
}

function go(G, p, a) {
  applyControl(p, a[0], a[1], p.A, G.cfg.dt);
}

// Run the legs of a cut. A leg is {to: {x, y}} or {dir: [ux, uy]}, with a pace
// (share of top speed) and a time it ends; `sit` = stop at the point and wait.
// Returns false when the legs are finished.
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
    if (leg.to) {
      const dx = leg.to.x - p.x;
      const dy = leg.to.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (leg.sit) {
        go(G, p, dist < 6 ? steerArrive(p, leg.to.x, leg.to.y, A) : steerVelocity(p, (dx / dist) * v, (dy / dist) * v));
        return true;
      }
      if (dist < 1.2) {
        oc.i++;
        continue;
      }
      go(G, p, steerVelocity(p, (dx / dist) * v, (dy / dist) * v));
      return true;
    }
    // a direction: don't run out of the field on it
    const nx = p.x + leg.dir[0] * 2;
    const ny = p.y + leg.dir[1] * 2;
    if (nx < 1 || nx > W - 1 || ny < 1 || ny > L - 1) {
      oc.i++;
      continue;
    }
    go(G, p, steerVelocity(p, leg.dir[0] * v, leg.dir[1] * v));
    return true;
  }
  return false;
}

// A cut from the stack: a fake one way, then the break. Under = back toward the
// disc on the open side; deep = away downfield. The cutter goes away from the
// side its defender is standing on.
function startCut(G, p, ref) {
  const team = p.team;
  const d = G.dir[team];
  const ox = G.openX(team);
  const rng = G.rng;
  const m = G.players[p.man];
  const rel = d * (m.y - p.y); // > 0: the defender is on the deep side
  // With the defender level, complement a teammate who is already cutting.
  const other = G.teamPlayers(team).find((q) => q !== p && q.role === 'stack' && q.oc.state === 'cut');
  let deep = rel < -0.4 ? true : rel > 0.4 ? false : rng() < (other ? (other.oc.kind === 'under' ? 0.7 : 0.15) : 0.3);
  const back = d > 0 ? L - 3 : 3;
  const fwd = d * (p.y - ref.y);
  if (d * (back - p.y) < 14 || fwd > 32) deep = false; // no room behind, or already too far for the thrower
  const t0 = G.t;
  const fake = 0.4 + 0.4 * rng();
  let legs;
  if (deep) {
    const to = { x: clamp(p.x + ox * (1 + 6 * rng()), IN, W - IN), y: back - d * 1 };
    const under = { x: clamp(ref.x + ox * 8, IN, W - IN), y: ref.y + d * Math.max(3, fwd - 8) };
    legs = [
      { to: under, pace: 0.8, until: t0 + fake },
      { to, pace: 1, until: t0 + fake + 3.6 },
    ];
  } else {
    const to = { x: clamp(ref.x + ox * (6 + 5 * rng()), IN, W - IN), y: clamp(ref.y + d * clamp(fwd - (7 + 4 * rng()), 4, 22), 2, L - 2) };
    legs = [
      { dir: [0, d], pace: 0.8, until: t0 + fake },
      { to, pace: 1, until: t0 + fake + 2.6, sit: true },
    ];
  }
  p.oc = { state: 'cut', kind: deep ? 'deep' : 'under', legs, i: 0 };
  p.lastCut = G.t;
  G.off[team].cutter = p.id;
  G.off[team].nextCutAt = G.t + NEXT_CUT;
}

// The reset's cut: up the line if the defender has taken away the dump behind,
// otherwise back and away.
function startResetCut(G, p, ref, spots) {
  const d = G.dir[p.team];
  const m = G.players[p.man];
  const side = spots.reset.side;
  const upline = d * (m.y - p.y) < 0;
  const to = upline
    ? { x: clamp(ref.x + side * 4, IN, W - IN), y: clamp(ref.y + d * 8, 2, L - 2) }
    : { x: clamp(ref.x + side * 10, IN, W - IN), y: clamp(ref.y - d * 8, 2, L - 2) };
  // a step the other way first, to move the defender
  const fake = 0.35 + 0.2 * G.rng();
  const away = { x: 2 * p.x - to.x, y: 2 * p.y - to.y };
  p.oc = {
    state: 'cut',
    kind: upline ? 'upline' : 'back',
    legs: [
      { to: away, pace: 0.9, until: G.t + fake },
      { to, pace: 1, until: G.t + fake + 2.0, sit: true },
    ],
    i: 0,
  };
}

// Move every offensive player who isn't busy with the disc. `skip` = players
// already moved this step (going for the disc in the air).
export function offenseTick(G, skip) {
  const team = G.offense;
  const T = G.off[team];
  const ref = G.ref();
  const ox = G.openX(team);
  const mine = G.teamPlayers(team);
  const nStack = mine.filter((p) => p.role === 'stack').length;
  const spots = setSpots(G, team, ref, nStack);
  const cutting = G.phase === 'live' || (G.phase === 'flight' && G.flight.team === team && !G.flight.pull);
  const receiver = G.pending ? G.pending.to : G.flight ? G.flight.receiver : null;

  // Next cutter: whoever has waited longest, the back of the stack first.
  const cur = T.cutter != null ? G.players[T.cutter] : null;
  if (cur && (cur.oc.state !== 'cut' || cur.role !== 'stack' || cur.id === receiver)) T.cutter = null;
  const nCut = mine.filter((p) => p.role === 'stack' && p.oc.state === 'cut' && p.id !== receiver).length;
  if (cutting && nCut < MAX_CUTTING && G.t >= T.nextCutAt) {
    let best = null;
    let bs = -Infinity;
    for (const p of mine) {
      if (p.role !== 'stack' || p.oc.state !== 'hold' || p.id === receiver || p.busy || p.down) continue;
      const sc = Math.min(20, G.t - p.lastCut) + 0.3 * p.slot;
      if (sc > bs) {
        bs = sc;
        best = p;
      }
    }
    if (best) startCut(G, best, ref);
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
      go(G, p, steerVelocity(p, 0, 0)); // just threw it
      continue;
    }
    if (p.role === 'reset') {
      if (p.oc.state === 'cut') {
        if (runLegs(G, p)) continue;
        p.oc = { state: 'hold', next: G.t + 0.4 };
      }
      if (G.phase === 'live' && G.stall >= RESET_FROM && G.t >= (p.oc.next || 0)) {
        startResetCut(G, p, ref, spots);
        runLegs(G, p);
        continue;
      }
      go(G, p, steerArrive(p, spots.reset.x, spots.reset.y, A));
      continue;
    }
    // the stack
    if (p.oc.state === 'cut') {
      if (runLegs(G, p)) continue;
      // not thrown to: clear out on the break side, then back into the stack
      p.oc = { state: 'clear', legs: [{ to: { x: clamp(spots.stackX - ox * 3.5, IN, W - IN), y: p.y }, pace: 0.8, until: G.t + 1.6 }], i: 0 };
      p.lastCut = G.t;
      if (T.cutter === p.id) T.cutter = null;
      T.nextCutAt = Math.min(T.nextCutAt, G.t + 0.15);
    }
    if (p.oc.state === 'clear') {
      if (runLegs(G, p)) continue;
      p.oc = { state: 'hold' };
    }
    const s = spots.slots[Math.min(p.slot, spots.slots.length - 1)] || spots.reset;
    go(G, p, steerArrive(p, s.x, s.y, A));
  }
}
