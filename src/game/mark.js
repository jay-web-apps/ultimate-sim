// The mark as a body. The marker stands somewhere near the thrower; what they
// take away follows from where they actually are.
//
// A throw in a given direction is released a step out to one side of the pivot
// (to the thrower's right = a right-hander's forehand, to the left = backhand).
// The marker stops what passes within their cover (arms and a lunge) of where
// they stand. So a marker out to the side takes away the around break and
// leaves the inside-out; a marker squarer in front does the reverse; nobody
// takes away both, and a longer step (the thrower's skill at breaking the
// mark) beats a shorter reach (the marker's skill).
//
// Both of them move. The thrower's disc goes from one release point to another
// at a pivot speed, so a throw from the other side of the body takes longer
// than one already lined up. The marker sees what is being lined up a reaction
// time late and shuffles to get their body to it. A window is open while the
// pivot is ahead of the shuffle: that is what a fake is for.
import { smooth, clamp } from './rules.js';

export const MARK_OFF = 1.1; // how far the marker stands from the thrower, m
export const NEUTRAL = 0.35; // where the disc is held when nothing is lined up, m to the open side
export const MARK_V = 4; // the marker's shuffle: top speed m/s (they run when the thrower is farther off)
const NEAR = 0.9; // the marker comes no closer than this (the disc space), m
const EDGE = 0.5; // cover fades from certain to nothing over twice this, m
const GONE = [2.0, 3.2]; // a marker this far away is fading out of the picture, m
const OFF_SIDE = 0.1; // the across-the-body release is used only if it is this much more open
const OFF_HARD = 1.1; // and it is a harder throw: aim error times this
const STAY = 0.2; // and stays at least this far to the break side of the thrower, m
const HOLD_FORCE = [0, 15]; // they move for throws to the break side: not at all for one straight downfield, fully for one this many degrees to the break side
const SET = 0.15; // from the disc reaching the release point to letting go, s
const ON = 0.25; // a throw the mark takes away less than this is on
const FAKE_GAIN = 0.1; // a fake is worth it if it opens the throw by this much
const PROBE = 0.6; // with nothing on and no fake that would open it, the thrower goes to the other side after this long, s
// A throw let go while the disc is still coming out of a pivot is less accurate.
export const UNSET_WIN = 0.6; // what counts is how far the disc moved in the last this many seconds, s
const UNSET = [1.0, 2.2]; // no effect below the first (a normal wind-up), full effect at the second (a pivot across), m

// The curved release. A disc let go tilted bends in flight, so it can leave on
// a line wider of the marker than the straight one and still come back to the
// receiver. The marker stops (or not) the line it leaves on. How far off the
// straight line a thrower can start it is their skill at breaking the mark,
// within what the flight allows (a floated pass bends more than a firm one);
// the tilt makes the throw harder to place.
//
// Both break throws can be curved, and the turn is the same way for both: off
// the straight line toward the break side, bending back. For the around (let
// go on the break side of the marker) that is away from the marker: less of it
// is taken away. For the inside-out (let go on the open side, passing the
// marker's other hand) it is toward the marker: more of it is taken away. What
// the curve does downfield is the same for both: the path bows to the break
// side, away from a defender on the open side of the receiver.
const BEND = [14, 0.5, 0.9]; // the most, degrees; none at or below the second (skill: 0.5 = average), all of it from the third
const BEND_FLIGHT = [6, 14]; // what the flight gives: degrees for a firm pass, and this much more per unit of touch
// A curve needs time in the air, so a longer throw can start further off its line: nothing more up to the first
// (m), then this many degrees a metre, to the last at most. Measured in the disc model (docs/TESTING.md).
const BEND_LONG = [10, 0.4, 17];
// How far the curved path bows off the straight line at its middle, as a share of a parabola's (d tan(bend) / 4):
// this on a short pass, rising over the next 16 m to the second. Measured likewise.
const BOW = [0.7, 0.95, 16];
const BEND_GAIN = 0.05; // used only if it takes this much more of the throw away from the marker
const BEND_ENOUGH = 0.1; // and no more of it than gets the marker's share down to this
const BEND_HARD = 0.5; // aim error added by the full bend for a thrower of no skill at it (less with skill)
// The inside-out's edge is the one a long pass is thrown with anyway (it leans against the disc's turn-over; the
// disc model's own long releases lean that way), so on a longer throw it is no harder to place: the cost above
// is in full up to the first length (m) and gone by the second. The around's curve is the other edge: no such fade.
const IO_LONG = [12, 25];
const RAD = Math.PI / 180;
export const bendOf = (th) => BEND[0] * RAD * smooth(th.brk ?? 0.5, BEND[1], BEND[2]);
// touch = flight time over the firm pass's
// d = the throw's length, m
export const bendRoom = (th, touch, d = 0) => Math.min(bendOf(th), Math.min(BEND_LONG[2], BEND_FLIGHT[0] + BEND_LONG[1] * Math.max(0, d - BEND_LONG[0]) + BEND_FLIGHT[1] * clamp(touch - 0.9, 0, 0.5)) * RAD);
export const bowOf = (d) => BOW[0] + (BOW[1] - BOW[0]) * clamp((d - BOW[2]) / BOW[2], 0, 1);
export const bendCost = (th, bend, ioLen = null) => 1 + BEND_HARD * (Math.abs(bend) / (BEND[0] * RAD)) * (1.2 - (th.brk ?? 0.5)) * (ioLen == null ? 1 : 1 - smooth(ioLen, IO_LONG[0], IO_LONG[1]));
export const turned = (ux, uy, a) => [ux * Math.cos(a) - uy * Math.sin(a), ux * Math.sin(a) + uy * Math.cos(a)];

// Where the marker stands, as an angle downfield of straight out to the break
// side (0 = level with the thrower on the break side, 90 = straight downfield).
export const MARK_STANCES = {
  balanced: { label: 'Balanced', short: 'balanced', angle: 40 },
  around: { label: 'Take away the around', short: 'on the around', angle: 20 },
  io: { label: 'Take away the inside-out', short: 'on the inside-out', angle: 58 },
  shift: { label: 'Shift to the nearest break threat', short: 'shifting', angle: null },
};
const SHIFT = [15, 68]; // how far a shifting marker will go, degrees

// Skills, 0..1 (0.5 = average). Breaking the mark: how far the thrower gets the
// release from the pivot, how fast they pivot, and how little a tight window
// hurts the throw. Marking: how far from their body the marker stops a throw,
// how often, and how soon they react to what the thrower lines up.
export const stepOf = (th) => 1.0 + 0.5 * (th.brk ?? 0.5);
export const squeezeOf = (th) => 1.2 - 0.8 * (th.brk ?? 0.5);
export const pivotSpeedOf = (th) => 4.4 + 2.2 * (th.brk ?? 0.5);
export const hurryOf = (th) => HURRY[0] * Math.pow(1 - (th.brk ?? 0.5), HURRY[1]); // aim error added by a throw straight off a pivot (1 = doubled)
export const coverOf = (A) => COVER[0] + COVER[1] * (A.mark ?? 0.5);
export const blockOf = (A) => BLOCK[0] + BLOCK[1] * (A.mark ?? 0.5);
export const markReactOf = (A) => REACT[0] - REACT[1] * (A.mark ?? 0.5);
export const markAccOf = (A) => (ACC[0] + ACC[1] * (A.mark ?? 0.5)) * (A.footing ?? 1); // how hard the marker pushes off and stops, m/s^2 (less on a wet field)
export const markShiftOf = (A) => SHIFT_BY[0] + SHIFT_BY[1] * (A.mark ?? 0.5); // how far they leave their spot to stop a throw, m
// How much of the move a throw calls for the marker makes varies from one show
// to the next (too little: the throw shown is still there; too much: the other
// one is). This much either way; a better marker is steadier.
export const biteSpreadOf = (A) => BITE[0] - BITE[1] * (A.mark ?? 0.5);
// How often the marker sees a fake for what it is. Then they go only part of
// the way for it (READ_BITE) and are quicker onto what follows (ANTICIPATE x their reaction).
export const readFakeOf = (A) => READ[0] * Math.pow(A.mark ?? 0.5, READ[1]);
export const READ_BITE = 0.3;
export const ANTICIPATE = 0.3;
// [at skill 0, added by skill 1]
const HURRY = [1.6, 1.7]; // [at skill 0, how fast it falls away with skill]
const COVER = [0.9, 0.5];
const BLOCK = [0.1, 0.5];
const REACT = [0.3, 0.2];
const ACC = [6, 6];
const SHIFT_BY = [0.3, 0.6];
const BITE = [0.6, 0.5];
const READ = [0.9, 3]; // [at skill 1, how fast it falls away below that]

// How unsettled a release is, 0..1, from how far the disc moved just before it.
export const unsettled = (moved) => smooth(moved, UNSET[0], UNSET[1]);

export function markerOf(G, h) {
  const m = G.players[h.man]; // man defense is symmetric: my defender is the player I'd cover
  if (!m || m.down || m.air || Math.hypot(m.x - h.x, m.y - h.y) > GONE[1]) return null;
  return m;
}

// The release point for a throw along (ux, uy) from a player at h: a step to
// the right of the throw (side +1) or the left (-1).
export const releasePoint = (h, ux, uy, side, step) => [h.x + side * uy * step, h.y - side * ux * step];

// 0..1: how much of a throw along (ux, uy), released on `side`, a marker with
// attributes A standing at (mx, my) takes away.
export function threatAt(h, mx, my, A, ux, uy, side) {
  const [rx, ry] = releasePoint(h, ux, uy, side, stepOf(h.th));
  const ex = mx - rx;
  const ey = my - ry;
  if (ex * ux + ey * uy < -0.3) return 0; // the marker is behind the release
  const perp = Math.abs(ex * uy - ey * ux);
  const c = coverOf(A);
  return (1 - smooth(perp, c - EDGE, c + EDGE)) * (1 - smooth(Math.hypot(mx - h.x, my - h.y), GONE[0], GONE[1]));
}
export const sideThreat = (h, m, ux, uy, side) => threatAt(h, m.x, m.y, m.A, ux, uy, side);

// ---- the pivot -----------------------------------------------------------------
// G.piv = where the disc is, relative to the thrower's pivot foot.
// G.show = the throw being lined up {ux, uy, side, t} (t = since when), or null.

// How long until a throw along (ux, uy) on `side` can leave, from where the
// disc is now, if the thrower sets for `settle` s more than they have to; and
// how unsettled the release would be (0..1).
export function timeToRelease(G, h, ux, uy, side, settle = 0) {
  const th = h.th;
  const step = stepOf(th);
  const pv = G.piv || { x: 0, y: 0 };
  const dist = Math.hypot(side * uy * step - pv.x, -side * ux * step - pv.y);
  const tMove = dist / pivotSpeedOf(th);
  const t = Math.max(th.releaseDelay, tMove + SET) + settle;
  // what the disc will have moved in the window before release: the part of
  // this pivot that falls inside it, and anything it did just before now
  const from = t - UNSET_WIN; // the window opens this long from now
  let moved = from <= 0 ? dist : dist * clamp((tMove - from) / (tMove || 1), 0, 1);
  if (from < 0 && G.pivHist) for (const e of G.pivHist) if (e.t > G.t + from) moved += e.d;
  return { t, u: unsettled(moved) };
}

// How far a marker has got after t seconds of a shuffle to a spot D away:
// pushing off for the first half, stopping over the second.
function shuffled(D, t, acc) {
  if (t <= 0 || D <= 0) return 0;
  const tp = Math.sqrt(D / acc);
  if (t >= 2 * tp) return D;
  if (t <= tp) return 0.5 * acc * t * t;
  const r = 2 * tp - t;
  return D - 0.5 * acc * r * r;
}

// One step of the marker's shuffle toward (sx, sy).
export function shuffleStep(q, sx, sy, dt) {
  const dx = sx - q.x;
  const dy = sy - q.y;
  const d = Math.hypot(dx, dy);
  const acc = markAccOf(q.A);
  const want = Math.min(MARK_V, Math.sqrt(2 * acc * d));
  let ax = (d > 1e-6 ? (dx / d) * want : 0) - q.vx;
  let ay = (d > 1e-6 ? (dy / d) * want : 0) - q.vy;
  const m = Math.hypot(ax, ay);
  const lim = acc * dt;
  if (m > lim) {
    ax *= lim / m;
    ay *= lim / m;
  }
  q.vx += ax;
  q.vy += ay;
  q.x += q.vx * dt;
  q.y += q.vy * dt;
}

// Where the marker will be when a throw along (ux, uy) on `side` leaves in
// tRel seconds, if the thrower goes for it now: they see it late, then shuffle
// toward the spot that stops it.
export function markerAtRelease(G, h, m, ux, uy, side, tRel) {
  const tgt = markSpot(G, h, m.team, { ux, uy, side }, h.th, m.A);
  const s = G.show;
  const react = markReactOf(m.A);
  // already lined up, so the marker has had some of their reaction time
  const seen = s && s.side === side && s.ux * ux + s.uy * uy > 0.94 ? Math.min(react, G.t - s.t) : 0;
  const blind = Math.min(tRel, react - seen);
  // until they see it they carry on as they were
  const x0 = m.x + m.vx * blind * 0.7;
  const y0 = m.y + m.vy * blind * 0.7;
  const dx = tgt.x - x0;
  const dy = tgt.y - y0;
  const d = Math.hypot(dx, dy);
  // a marker still running in gets there at that pace, not at a shuffle
  const closing = d < 1e-6 ? 0 : (m.vx * dx + m.vy * dy) / d;
  const mv = Math.max(shuffled(d, tRel - blind, markAccOf(m.A)), Math.min(d, closing * (tRel - blind)));
  return d < 1e-6 ? [x0, y0] : [x0 + (dx / d) * mv, y0 + (dy / d) * mv];
}

// How the thrower would get a throw toward (Cx, Cy) past the mark: which side
// they release on, how long until it can leave, how much of it the marker will
// take away by then, and whether it is the across-the-body throw (for a
// break-side target, the inside-out). `bendMax` > 0: the natural release may
// be curved, leaving up to that far (radians) wider of the straight line, on
// the side away from downfield (the around). (hx, hy) = the line it leaves on.
export function markRead(G, h, Cx, Cy, settle = 0, bendMax = 0) {
  const d = Math.hypot(Cx - h.x, Cy - h.y) || 1;
  const ux = (Cx - h.x) / d;
  const uy = (Cy - h.y) / d;
  // A target to the thrower's right (facing downfield) is a forehand, to the left a backhand.
  const natural = (Cx - h.x) * G.dir[h.team] > 0 ? 1 : -1;
  const m = markerOf(G, h);
  const N = timeToRelease(G, h, ux, uy, natural, settle);
  if (!m) return { threat: 0, side: natural, off: false, marker: null, tRel: N.t, u: N.u, ux, uy, hx: ux, hy: uy, bend: 0, other: 0 };
  const O = timeToRelease(G, h, ux, uy, -natural, settle);
  const pn = markerAtRelease(G, h, m, ux, uy, natural, N.t);
  const po = markerAtRelease(G, h, m, ux, uy, -natural, O.t);
  let tn = threatAt(h, pn[0], pn[1], m.A, ux, uy, natural);
  const to = threatAt(h, po[0], po[1], m.A, ux, uy, -natural);
  let nat = { t: N.t, u: N.u, hx: ux, hy: uy, bend: 0 };
  if (bendMax > 0.01 && tn > BEND_GAIN) {
    // wider = turned away from downfield; the least bend that is enough
    const way = -Math.sign(ux * G.dir[h.team]) || 1;
    for (const share of [0.5, 1]) {
      const bend = way * share * bendMax;
      const [bx, by] = turned(ux, uy, bend);
      const B = timeToRelease(G, h, bx, by, natural, settle);
      const pb = markerAtRelease(G, h, m, bx, by, natural, B.t);
      const tb = threatAt(h, pb[0], pb[1], m.A, bx, by, natural);
      if (tb < tn - BEND_GAIN) {
        tn = tb;
        nat = { t: B.t, u: B.u, hx: bx, hy: by, bend };
      }
      if (tb <= BEND_ENOUGH) break;
    }
  }
  return to < tn - OFF_SIDE
    ? { threat: to, side: -natural, off: true, marker: m, tRel: O.t, u: O.u, ux, uy, hx: ux, hy: uy, bend: 0, other: tn }
    : { threat: tn, side: natural, off: false, marker: m, tRel: nat.t, u: nat.u, ux, uy, hx: nat.hx, hy: nat.hy, bend: nat.bend, other: to };
}

// The inside-out toward (Cx, Cy), curved: the across-the-body release, leaving
// `bend` radians off the straight line (toward the break side, so toward the
// marker). Same fields as markRead. Null with no marker (nothing to break).
export function ioRead(G, h, Cx, Cy, settle, bend) {
  const m = markerOf(G, h);
  if (!m) return null;
  const d = Math.hypot(Cx - h.x, Cy - h.y) || 1;
  const ux = (Cx - h.x) / d;
  const uy = (Cy - h.y) / d;
  const natural = (Cx - h.x) * G.dir[h.team] > 0 ? 1 : -1;
  const way = -Math.sign(ux * G.dir[h.team]) || 1;
  const [bx, by] = turned(ux, uy, way * bend);
  const B = timeToRelease(G, h, bx, by, -natural, settle);
  const pb = markerAtRelease(G, h, m, bx, by, -natural, B.t);
  const N = timeToRelease(G, h, ux, uy, natural, settle);
  const pn = markerAtRelease(G, h, m, ux, uy, natural, N.t);
  return { threat: threatAt(h, pb[0], pb[1], m.A, bx, by, -natural), side: -natural, off: true, marker: m, tRel: B.t, u: B.u, ux, uy, hx: bx, hy: by, bend: way * bend, d, other: threatAt(h, pn[0], pn[1], m.A, ux, uy, natural) };
}

// What the thrower lines up while they wait for a throw toward (Cx, Cy). If a
// release is on, that one. If the mark has both, a fake: show the release they
// don't mean to use, so the marker moves to it, then come back to the other.
// Which one is the fake follows from where the marker would end up: the throw
// they would be left farther from, once they have gone for the fake and the
// thrower has pivoted across.
// `io` > 0: the throw they want is the curved inside-out, that far off the line.
export function showFor(G, h, Cx, Cy, bendMax = 0, io = 0) {
  const r = (io > 0 && ioRead(G, h, Cx, Cy, 0, io)) || markRead(G, h, Cx, Cy, 0, bendMax);
  const ux = r.hx; // the line it would leave on (curved or not)
  const uy = r.hy;
  const m = r.marker;
  if (!m || r.threat < ON) return { ux, uy, side: r.side, fake: false };
  const th = h.th;
  const across = (2 * stepOf(th)) / pivotSpeedOf(th) + SET; // one release point to the other
  const tau = across - markReactOf(m.A);
  let best = null;
  for (const S of [r.side, -r.side]) {
    const bit = markSpot(G, h, m.team, { ux, uy, side: -S }, th, m.A); // gone for the fake
    const tgt = markSpot(G, h, m.team, { ux, uy, side: S }, th, m.A);
    const dx = tgt.x - bit.x;
    const dy = tgt.y - bit.y;
    const d = Math.hypot(dx, dy);
    const mv = shuffled(d, tau, markAccOf(m.A));
    const px = d < 1e-6 ? bit.x : bit.x + (dx / d) * mv;
    const py = d < 1e-6 ? bit.y : bit.y + (dy / d) * mv;
    const t = threatAt(h, px, py, m.A, ux, uy, S) + (S === r.side ? 0 : OFF_SIDE);
    if (!best || t < best.t) best = { S, t };
  }
  const direct = best.S === r.side ? r.threat : r.other;
  if (best.t < direct - FAKE_GAIN) return { ux, uy, side: -best.S, fake: true };
  // nothing to be had: keep the marker moving rather than stand on one side
  const cur = G.show;
  if (cur && cur.side === r.side && G.t - cur.t > PROBE) return { ux, uy, side: -r.side, fake: true };
  return { ux, uy, side: r.side, fake: false };
}

// What the mark does to a throw: the chance of a hand block, and how much it
// spoils the throw's accuracy.
export function markCost(h, read) {
  const rush = (1 + hurryOf(h.th) * (read.u || 0)) * (read.bend ? bendCost(h.th, read.bend, read.off ? (read.d ?? 0) : null) : 1); // straight off a pivot; tilted to curve
  if (!read.marker) return { pBlock: 0, wide: (read.off ? OFF_HARD : 1) * rush, rush };
  return { pBlock: blockOf(read.marker.A) * read.threat, wide: (1 + squeezeOf(h.th) * read.threat) * (read.off ? OFF_HARD : 1) * rush, rush };
}

// For the page: how open each direction is past the mark, n directions
// starting along +x and turning toward +y. 0 = free, 1 = taken away.
export function markCone(G, h, n = 48) {
  const m = markerOf(G, h);
  if (!m) return null;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    out.push(Math.round(100 * Math.min(sideThreat(h, m, ux, uy, 1), sideThreat(h, m, ux, uy, -1))) / 100);
  }
  return out;
}

// Which stance the marking team is in at this point of the stall count: the
// team's mark, or a later stage of its plan ([{from: stall count, mark}], in order).
export function markNow(G, defTeam) {
  const def = G.cfg.teams[defTeam].defense;
  let k = def.mark;
  if (def.markPlan) for (const s of def.markPlan) if (G.stall >= s.from && MARK_STANCES[s.mark]) k = s.mark;
  return MARK_STANCES[k] ? k : 'balanced';
}

// The angle the marking team wants its marker at, for a thrower at `at`.
export function markAngle(G, at, defTeam) {
  const st = MARK_STANCES[markNow(G, defTeam)];
  if (st.angle != null) return st.angle;
  // Shift: get on the line to the nearest player the offense has on the break
  // side (a cutter on the move counts as nearer), seen a moment late.
  const o = 1 - defTeam;
  const d = G.dir[o];
  const ox = G.openX(o);
  let best = null;
  let bs = Infinity;
  for (const r of G.teamPlayers(o)) {
    if (r === at || r.id === G.holder || r.id === G.picker) continue;
    const per = G.perceived(r, 0.25);
    const bx = -(per.x - at.x) * ox; // metres to the break side
    const fy = d * (per.y - at.y); // metres downfield
    const dist = Math.hypot(bx, fy);
    if (bx < 1 || fy < -2 || dist < 3 || dist > 28) continue;
    const sc = dist - (Math.hypot(per.vx, per.vy) > 3 ? 8 : 0);
    if (sc < bs) {
      bs = sc;
      best = (Math.atan2(fy, bx) * 180) / Math.PI;
    }
  }
  return best == null ? MARK_STANCES.balanced.angle : clamp(best, SHIFT[0], SHIFT[1]);
}

// Where the team's stance puts the marker: on the break side, downfield of
// level by the team's angle, so the open side is free.
export function markBase(G, at, defTeam) {
  const o = 1 - defTeam;
  const a = (markAngle(G, at, defTeam) * Math.PI) / 180;
  return { x: at.x - G.openX(o) * Math.cos(a) * MARK_OFF, y: at.y + G.dir[o] * Math.sin(a) * MARK_OFF };
}

// Where the marker wants to be, given the throw they see being lined up
// (`show`, or null). They leave the stance spot to get their body to that
// throw's line, just far enough to stop it, if it is going to the break side:
// for a throw to the open side they stay home (that is the force).
export function markSpot(G, at, defTeam, show, th, A, bite = 1) {
  const base = markBase(G, at, defTeam);
  if (!show || !th) return base;
  const [rx, ry] = releasePoint(at, show.ux, show.uy, show.side, stepOf(th));
  const ex = base.x - rx;
  const ey = base.y - ry;
  if (ex * show.ux + ey * show.uy < -0.3) return base; // it leaves from behind them
  const ps = ex * show.uy - ey * show.ux; // how far the line passes from them
  const far = Math.abs(ps);
  const o = 1 - defTeam;
  // degrees to the break side of straight downfield
  const ang = (Math.atan2(-show.ux * G.openX(o), show.uy * G.dir[o]) * 180) / Math.PI;
  const sh = Math.min(Math.max(0, far - (coverOf(A) - EDGE - 0.05)) * bite, markShiftOf(A)) * smooth(ang, HOLD_FORCE[0], HOLD_FORCE[1]);
  if (sh < 0.02) return base;
  const k = -Math.sign(ps) * sh;
  let x = base.x + k * show.uy;
  let y = base.y - k * show.ux;
  const ox = G.openX(o);
  if ((x - at.x) * ox > -STAY) x = at.x - ox * STAY; // never round to the open side: that gives up the force
  const d = Math.hypot(x - at.x, y - at.y);
  if (d < NEAR) {
    x = at.x + ((x - at.x) * NEAR) / (d || 1);
    y = at.y + ((y - at.y) * NEAR) / (d || 1);
  }
  return { x, y };
}
