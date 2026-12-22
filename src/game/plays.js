// Set plays. A set (playbook.js) is positions with lists to choose from; a play
// is a script: for each of the seven players on offense, where they line up
// and a list of moves, each "from this time, run toward that spot at this
// pace". Times are counted from when the disc is checked in, in steps of half
// a second. Places are metres downfield of where the disc starts (fwd) and
// toward the open side (side), so a play mirrors with the force.
//
// What a play scripts: the offense's running. What it does not: the defense,
// whether anyone is open, what the thrower throws, whether it is caught.
import { steerArrive, steerVelocity, applyControl, avoidObstacles } from '../core/physics.js';
import { OFFENSE_SETS, formation } from './playbook.js';
import { W, L, clamp } from './rules.js';

// Where the play workshop keeps saved plays in the browser, {name: play}.
export const PLAY_KEY = 'ultimate-plays-v1';
export const STEP = 0.5; // moves start on multiples of this, s
export const LONGEST = 10; // a play lasts at most this long, s
export const PACES = {
  sprint: { label: 'Sprint', v: 1 },
  run: { label: 'Run', v: 0.8 },
  jog: { label: 'Jog', v: 0.55 },
};

const IN = 1.5; // nobody is sent closer to a line than this, m
const half = (v) => Math.round(v * 2) / 2;

// A play's place {fwd, side} on the field, with the disc starting at `ref`.
export function playSpot(G, team, ref, at) {
  return { x: clamp(ref.x + G.openX(team) * at.side, IN, W - IN), y: clamp(ref.y + G.dir[team] * at.fwd, IN, L - IN) };
}

// The other way: a point on the field as a play's place, to the half metre.
export function playAt(G, team, ref, x, y) {
  return { fwd: half(G.dir[team] * (clamp(y, IN, L - IN) - ref.y)), side: half(G.openX(team) * (clamp(x, IN, W - IN) - ref.x)) };
}

// A play with no moves yet, lined up as a set lines up (the same players in
// the same places as the game puts them: handlers in the handler positions).
export function playFromSet(base, label) {
  const set = OFFENSE_SETS[base] || OFFENSE_SETS.vertical;
  const G0 = { dir: [1, -1], openX: () => 1 };
  const ref = { x: W / 2, y: L / 2 - 10 }; // mid-field: nothing squeezed
  const F = formation(G0, 0, ref, set);
  const nums = [2, 3, 4, 5, 6, 7];
  const hs = nums.filter((n) => n <= set.handlers);
  const cs = nums.filter((n) => n > set.handlers);
  const players = [{ at: { fwd: 0, side: 0 }, moves: [] }];
  set.positions.forEach((pos, i) => {
    const n = pos.handler ? (hs.shift() ?? cs.shift()) : (cs.shift() ?? hs.shift());
    players[n - 1] = { at: { fwd: half(F[i].y - ref.y), side: half(F[i].x - ref.x) }, moves: [] };
  });
  return { label: label || `${set.label} play`, base: OFFENSE_SETS[base] ? base : 'vertical', length: 6, first: null, players };
}

// An example to start from: out of a vertical stack, the front of the stack
// fakes in and goes deep, the back of the stack fakes deep and comes under,
// and the reset drops behind the disc to the break side late (a dump if nothing is on).
function examplePlay() {
  const p = playFromSet('vertical', 'Example: front deep, back under');
  const mv = (n, t, fwd, side, pace = 'sprint') => p.players[n - 1].moves.push({ t, to: { fwd, side }, pace });
  mv(3, 0, 5, 4, 'run');
  mv(3, 1, 42, 5);
  mv(7, 0.5, 27, 4, 'jog');
  mv(7, 1.5, 8, 9);
  mv(5, 2.5, 14, -10, 'run');
  mv(2, 3, -5, -7, 'run');
  return p;
}

export const PLAYS = { example: examplePlay() };

// A play with anything missing filled in and anything unusable dropped (plays
// are saved in the browser and edited by hand).
export function fillPlay(play) {
  const base = playFromSet(play && OFFENSE_SETS[play.base] ? play.base : 'vertical');
  if (!play || !Array.isArray(play.players) || play.players.length !== 7) return base;
  const num = (v, d) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
  const at = (a, d) => ({ fwd: clamp(half(num(a && a.fwd, d.fwd)), -40, 110), side: clamp(half(num(a && a.side, d.side)), -40, 40) });
  let last = 0;
  const players = play.players.map((p, i) => {
    const b = base.players[i];
    const seen = new Set();
    const moves = (Array.isArray(p && p.moves) ? p.moves : [])
      .filter((m) => m && m.to)
      .map((m) => ({ t: clamp(Math.round(num(m.t, 0) / STEP) * STEP, 0, LONGEST - STEP), to: at(m.to, { fwd: 0, side: 0 }), pace: PACES[m.pace] ? m.pace : 'sprint' }))
      .sort((a, c) => a.t - c.t)
      .filter((m) => !seen.has(m.t) && seen.add(m.t)); // one move per player per step
    for (const m of moves) last = Math.max(last, m.t);
    return { at: i === 0 ? { fwd: 0, side: 0 } : at(p && p.at, b.at), moves };
  });
  const length = clamp(Math.round(Math.max(num(play.length, 6), last + STEP) / STEP) * STEP, 2, LONGEST);
  const f = play.first;
  const n = f ? Math.round(num(f.n, 0)) : 0;
  return {
    label: String(play.label || 'My play'),
    base: typeof play.base === 'string' && play.base ? play.base : 'vertical',
    length,
    // the thrower's first look: until this time they throw to this player or hold
    first: n >= 2 && n <= 7 ? { n, until: clamp(Math.round(num(f.until, 3) / STEP) * STEP, STEP, length) } : null,
    players,
  };
}

// The move a player is on at play time tau (the latest one that has started).
export function moveAt(P, tau) {
  let m = null;
  for (const q of P.moves) {
    if (q.t <= tau + 1e-6) m = q;
    else break;
  }
  return m;
}

// Move the offense through the play: `t0` = when the disc was checked in,
// `ref` = where it was. The player with the disc stands; a player being thrown
// to runs the line the throw is led to; everyone else is on their script. A
// player who has thrown picks their script up at the current time.
export function playTick(G, skip, play, t0, ref) {
  const team = G.offense;
  const tau = G.t - t0;
  const dt = G.cfg.dt;
  const others = G.players.filter((q) => !q.down);
  for (const p of G.teamPlayers(team)) {
    if (skip.has(p.id) || p.busy) continue;
    const A = p.A;
    const go = (a) => applyControl(p, a[0], a[1], A, dt);
    if (p.id === G.holder) {
      p.oc = { state: 'hold' };
      go(steerVelocity(p, 0, 0));
      continue;
    }
    if (G.pending && p.id === G.pending.to) {
      const c = G.pending.commit;
      go(c ? steerVelocity(p, c[0] * A.vmax, c[1] * A.vmax) : steerVelocity(p, 0, 0));
      continue;
    }
    const P = play.players[p.n - 1];
    const m = moveAt(P, tau);
    const oc = { state: 'cut', kind: 'play', key: `P${p.n}`, legs: [], i: 0, spot: null, final: true };
    p.oc = oc;
    if (!m) {
      // nothing to do yet: stay where they lined up (a player who has thrown stays where they are)
      const home = playSpot(G, team, ref, P.at);
      go(p.n === 1 ? steerVelocity(p, 0, 0) : steerArrive(p, home.x, home.y, A));
      continue;
    }
    const to = playSpot(G, team, ref, m.to);
    const dx = to.x - p.x;
    const dy = to.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.6) oc.spot = to;
    const v = PACES[m.pace].v * A.vmax;
    // run at the move's pace, and slow down in time to stop on the spot
    const vs = Math.min(v, Math.sqrt(2 * A.aBrake * 0.7 * Math.max(0, dist - 0.1)));
    const a = dist < 1e-6 ? steerVelocity(p, 0, 0) : steerVelocity(p, (dx / dist) * vs, (dy / dist) * vs);
    // step round anyone in the way (not their own defender, who is always close)
    go(avoidObstacles(p, others.filter((q) => q !== p && q.id !== p.man), a[0], a[1]));
  }
}
