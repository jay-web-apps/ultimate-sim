// Set plays. A set (playbook.js) is positions with lists to choose from; a play
// is a script: for each of the seven players on offense, where they line up
// and a list of moves, each "from this time, run toward that spot at this
// pace". Times are counted from when the disc is checked in, in steps of half
// a second. Places are metres downfield of where the disc starts (fwd) and
// toward the open side (side), so a play mirrors with the force.
//
// What a play scripts: the offense's running, and (if it has looks) who the
// thrower looks to and when. What it does not: the defense, whether anyone is
// open, whether a throw is caught.
//
// Looks: an ordered list, each {from, n, until, at}. While player `from` has
// the disc and it is before `until`, they throw to player `n` or hold: when
// their own judgment says the throw is on (at = null), or at the time `at`
// whatever they think of it (a scripted throw). Then the next look. With
// `skip` a "when open" look is left early, as soon as the defender has taken it away.
import { steerArrive, steerVelocity, avoidObstacles } from '../core/physics.js';
import { push, runToward } from './move.js';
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

export const CALL_STALL = 7; // from this stall count the thrower forgets the looks: a call is not worth a stall
export const TIMED_FOR = 1; // a throw scripted for a time is tried for this long after it (it may not be there), s
export const MOST_LOOKS = 8;
const LINE_NEAR = 2.5; // lined up = everyone within this of their place, m
// When a look is covered, as the thrower judges it (lookFaded).
const WATCH_FROM = 0.7; // not judged until this long into the receiver's cut, s
const FADE = 0.2; // covered: the chance of the throw has fallen this far from its best
const NEVER = 0.3; // ...or it has never been this good
const DEAD_AFTER = 2; // ...this long into the cut, s
const FADE_FOR = 0.15; // and has stayed so for this long, s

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
  return { label: label || `${set.label} play`, base: OFFENSE_SETS[base] ? base : 'vertical', length: 6, looks: [], players };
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
  // The looks. A play saved before there was a list has `first`: one look for the thrower.
  const step = (v, d) => Math.round(num(v, d) / STEP) * STEP;
  const raw = Array.isArray(play.looks) ? play.looks : play.first ? [{ from: 1, n: play.first.n, until: play.first.until }] : [];
  const who = (v, d) => Math.round(num(v, d));
  const looks = raw
    .filter((q) => q)
    .map((q) => {
      const timed = q.at != null && q.at !== '';
      const at = timed ? clamp(step(q.at, 3), STEP, LONGEST - TIMED_FOR) : null;
      return { from: who(q.from, 1), n: who(q.n, 0), until: timed ? at + TIMED_FOR : clamp(step(q.until, 3), STEP, LONGEST), at, skip: !timed && q.skip !== false };
    })
    .filter((q) => q.from >= 1 && q.from <= 7 && q.n >= 1 && q.n <= 7 && q.n !== q.from)
    // in order of time for each thrower: a look starts when that thrower's look before it ends
    .sort((a, c) => a.from - c.from || a.until - c.until)
    .slice(0, MOST_LOOKS);
  looks.forEach((q, i) => {
    const before = i && looks[i - 1].from === q.from ? looks[i - 1].until : 0;
    if (q.at != null) {
      q.at = Math.max(q.at, before || STEP);
      q.until = q.at + TIMED_FOR;
    } else q.until = Math.max(q.until, before + STEP);
  });
  while (looks.length && looks.some((q) => q.until > LONGEST)) looks.splice(looks.findIndex((q) => q.until > LONGEST), 1);
  for (const q of looks) last = Math.max(last, q.until - STEP);
  const length = clamp(Math.round(Math.max(num(play.length, 6), last + STEP) / STEP) * STEP, 2, LONGEST);
  return {
    label: String(play.label || 'My play'),
    base: typeof play.base === 'string' && play.base ? play.base : 'vertical',
    length,
    looks,
    players,
  };
}

// When look k of a play starts: when the same thrower's look before it ends (0 for their first).
export function lookFrom(play, k) {
  let t = 0;
  for (let j = 0; j < k; j++) if (play.looks[j].from === play.looks[k].from) t = play.looks[j].until;
  return t;
}

// The look the player in place `slot` (0 = the play's player 1) is on at play
// time tau: the first of theirs that is not over and has not been thrown. -1 = none.
export function lookOn(play, tau, slot, done) {
  for (let k = 0; k < play.looks.length; k++) {
    const q = play.looks[k];
    if (q.from - 1 === slot && !done.has(k) && tau < q.until - 1e-9) return k;
  }
  return -1;
}

// Is look k covered, as the thrower sees it? `p` = their estimate of the
// likeliest throw to its receiver if the mark were not there (0 = none on). Judged on the
// last move the receiver starts before the look ends (earlier moves are the
// fake; with no move, from the start of the look), and only from WATCH_FROM
// into it. Covered = the chance has fallen FADE from the best it has been, or
// it has never been as good as NEVER by DEAD_AFTER; either way for FADE_FOR
// (the estimate flickers).
export function lookFaded(run, k, tau, p) {
  const q = run.play.looks[k];
  let t0 = lookFrom(run.play, k);
  for (const v of run.play.players[q.n - 1].moves) if (v.t < q.until - 1e-9) t0 = Math.max(t0, v.t);
  if (tau < t0 + WATCH_FROM) return false;
  if (!run.watch || run.watch.k !== k) run.watch = { k, peak: 0, since: null };
  const w = run.watch;
  if (p > w.peak) w.peak = p;
  const off = p <= w.peak - FADE || (w.peak < NEVER && tau >= t0 + DEAD_AFTER);
  if (!off) w.since = null;
  else if (w.since == null) w.since = tau;
  return off && tau - w.since >= FADE_FOR - 1e-9;
}

// ---- a play being run by a team ------------------------------------------------
// `first` = the player who has, or is going to, the disc: they are the play's
// player 1; the others take places 2..7 in number order. t0 = when the play's
// clock started (null while the team is still lining up), ref = where the disc was then.
export function newRun(G, team, play, first) {
  const run = { team, play, t0: null, ref: null, since: G.t, ids: [], slotOf: {}, done: new Set() };
  seatRun(G, run, first);
  return run;
}

export function seatRun(G, run, first) {
  const T = G.teamPlayers(run.team);
  const one = T.find((p) => p.id === first) || T[0];
  run.ids = [one.id, ...T.filter((p) => p !== one).map((p) => p.id)];
  run.slotOf = {};
  run.ids.forEach((id, k) => (run.slotOf[id] = k));
}

// Is everyone in their place for the play (around the disc where it is now)?
export function linedUp(G, run) {
  const ref = G.ref();
  for (const p of G.teamPlayers(run.team)) {
    const k = run.slotOf[p.id];
    if (!k) continue;
    const s = playSpot(G, run.team, ref, run.play.players[k].at);
    if (Math.hypot(p.x - s.x, p.y - s.y) > LINE_NEAR) return false;
  }
  return true;
}

// Before the play starts: everyone to their place, measured from where the disc
// is (or is coming down). The player going to the disc goes to it.
export function playLineUp(G, skip, run) {
  const team = run.team;
  const ref = G.ref();
  const dt = G.cfg.dt;
  for (const p of G.teamPlayers(team)) {
    if (skip.has(p.id) || p.busy) continue;
    const A = p.A;
    const go = (a) => push(p, a, A, dt);
    p.oc = { state: 'hold' };
    if (p.id === G.holder) go(steerVelocity(p, 0, 0));
    else if (G.phase === 'pickup' && p.id === G.picker) go(steerArrive(p, G.disc.x, G.disc.y, A));
    else {
      const s = playSpot(G, team, ref, run.play.players[run.slotOf[p.id]].at);
      go(steerArrive(p, s.x, s.y, A));
    }
  }
}

// What the play tells the thrower h right now: null (nothing: throw as you
// see fit), or {k: the look, only: the player to throw to, hold: not yet,
// must: throw it now whatever you think, skip: leave it if it is covered}.
export function playCall(G, h) {
  const run = G.run;
  if (!run || run.t0 == null || run.team !== h.team || G.stall >= CALL_STALL) return null;
  const tau = G.t - run.t0;
  const k = lookOn(run.play, tau, run.slotOf[h.id], run.done);
  if (k < 0) return null;
  const q = run.play.looks[k];
  const only = run.ids[q.n - 1];
  if (q.at == null) return { k, only, hold: false, must: false, skip: q.skip };
  // a throw for a set time leaves the hand then: start the pivot that much sooner
  const lead = G.lastBest && G.lastBest.to === only ? G.lastBest.tRel : 0.3;
  const due = tau >= q.at - lead - 1e-9;
  return { k, only, hold: !due, must: due };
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

// Move the offense through the play. The player with the disc stands; a
// player being thrown to runs the line the throw is led to; everyone else is
// on their script. A player who has thrown picks their script up at the current time.
export function playTick(G, skip, run) {
  const { team, play, ref } = run;
  const tau = G.t - run.t0;
  const dt = G.cfg.dt;
  const others = G.players.filter((q) => !q.down);
  for (const p of G.teamPlayers(team)) {
    if (skip.has(p.id) || p.busy) continue;
    const A = p.A;
    const go = (a) => push(p, a, A, dt);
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
    const slot = run.slotOf[p.id];
    const P = play.players[slot];
    const m = moveAt(P, tau);
    const oc = { state: 'cut', kind: 'play', key: `P${slot + 1}`, legs: [], i: 0, spot: null, final: true };
    p.oc = oc;
    if (!m) {
      // nothing to do yet: stay where they lined up (a player who has thrown stays where they are)
      const home = playSpot(G, team, ref, P.at);
      go(slot === 0 ? steerVelocity(p, 0, 0) : steerArrive(p, home.x, home.y, A));
      continue;
    }
    const to = playSpot(G, team, ref, m.to);
    const dx = to.x - p.x;
    const dy = to.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.6) oc.spot = to;
    const v = PACES[m.pace].v * A.vmax;
    // Run at the move's pace and slow down in time to stop on the spot. If their
    // next move starts before they would get there, that is where they turn:
    // they slow for the turn's angle instead (move.js).
    const m2 = P.moves[P.moves.indexOf(m) + 1];
    let plan = { stop: true };
    if (m2 && m2.t - tau < dist / Math.max(Math.hypot(p.vx, p.vy), 0.5 * v)) plan = { next: playSpot(G, team, ref, m2.to), in: m2.t - tau };
    const a = runToward(p, A, to, v, plan);
    // step round anyone in the way (not their own defender, who is always close)
    go(avoidObstacles(p, others.filter((q) => q !== p && q.id !== p.man), a[0], a[1]));
  }
}
