// The mark as a body. The marker stands somewhere near the thrower; what they
// take away follows from where they actually are.
//
// A throw in a given direction is released a step out to one side of the pivot
// (to the thrower's right = a right-hander's forehand, to the left = backhand).
// The marker stops what passes within their cover (arms plus a shuffle) of
// where they stand. So a marker out to the side takes away the around break and
// leaves the inside-out; a marker squarer in front does the reverse; nobody
// takes away both, and a longer step (the thrower's skill at breaking the
// mark) beats a shorter reach (the marker's skill).
import { smooth, clamp } from './rules.js';

export const MARK_OFF = 1.1; // how far the marker stands from the thrower, m
const EDGE = 0.35; // cover fades from certain to nothing over twice this, m
const GONE = [2.0, 3.2]; // a marker this far away is fading out of the picture, m
const OFF_SIDE = 0.1; // the across-the-body release is used only if it is this much more open
const OFF_HARD = 1.1; // and it is a harder throw: aim error times this

// Where the marker stands, as an angle downfield of straight out to the break
// side (0 = level with the thrower on the break side, 90 = straight downfield).
export const MARK_STANCES = {
  balanced: { label: 'Balanced', angle: 40 },
  around: { label: 'Take away the around', angle: 20 },
  io: { label: 'Take away the inside-out', angle: 58 },
  shift: { label: 'Shift to the nearest break threat', angle: null },
};
const SHIFT = [15, 68]; // how far a shifting marker will go, degrees

// Skills, 0..1 (0.5 = average). Breaking the mark: how far the thrower gets the
// release from the pivot, and how little a tight window hurts the throw.
// Marking: how far from their body the marker stops a throw, and how often.
export const stepOf = (th) => 0.75 + 0.5 * (th.brk ?? 0.5);
export const squeezeOf = (th) => 1.2 - 0.8 * (th.brk ?? 0.5);
export const coverOf = (A) => 1.15 + 0.7 * (A.mark ?? 0.5);
export const blockOf = (A) => 0.15 + 0.2 * (A.mark ?? 0.5);

export function markerOf(G, h) {
  const m = G.players[h.man]; // man defense is symmetric: my defender is the player I'd cover
  if (!m || m.down || m.air || Math.hypot(m.x - h.x, m.y - h.y) > GONE[1]) return null;
  return m;
}

// The release point for a throw along (ux, uy) from a player at h: a step to
// the right of the throw (side +1) or the left (-1).
export const releasePoint = (h, ux, uy, side, step) => [h.x + side * uy * step, h.y - side * ux * step];

// 0..1: how much of a throw along (ux, uy), released on `side`, the marker m takes away.
export function sideThreat(h, m, ux, uy, side) {
  const [rx, ry] = releasePoint(h, ux, uy, side, stepOf(h.th));
  const ex = m.x - rx;
  const ey = m.y - ry;
  if (ex * ux + ey * uy < -0.3) return 0; // the marker is behind the release
  const perp = Math.abs(ex * uy - ey * ux);
  const c = coverOf(m.A);
  return (1 - smooth(perp, c - EDGE, c + EDGE)) * (1 - smooth(Math.hypot(m.x - h.x, m.y - h.y), GONE[0], GONE[1]));
}

// How the thrower would get a throw toward (Cx, Cy) past the mark: which side
// they release on, how much of it the marker still takes away, and whether it
// is the across-the-body throw (for a break-side target, the inside-out).
export function markRead(G, h, Cx, Cy) {
  const d = Math.hypot(Cx - h.x, Cy - h.y) || 1;
  const ux = (Cx - h.x) / d;
  const uy = (Cy - h.y) / d;
  // A target to the thrower's right (facing downfield) is a forehand, to the left a backhand.
  const natural = (Cx - h.x) * G.dir[h.team] > 0 ? 1 : -1;
  const m = markerOf(G, h);
  if (!m) return { threat: 0, side: natural, off: false, marker: null };
  const tn = sideThreat(h, m, ux, uy, natural);
  const to = sideThreat(h, m, ux, uy, -natural);
  return to < tn - OFF_SIDE ? { threat: to, side: -natural, off: true, marker: m } : { threat: tn, side: natural, off: false, marker: m };
}

// What the mark does to a throw: the chance of a hand block, and how much it
// spoils the throw's accuracy.
export function markCost(h, read) {
  if (!read.marker) return { pBlock: 0, wide: read.off ? OFF_HARD : 1 };
  return { pBlock: blockOf(read.marker.A) * read.threat, wide: (1 + squeezeOf(h.th) * read.threat) * (read.off ? OFF_HARD : 1) };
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

// The angle the marking team wants its marker at, for a thrower at `at`.
export function markAngle(G, at, defTeam) {
  const st = MARK_STANCES[G.cfg.teams[defTeam].defense.mark] || MARK_STANCES.balanced;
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

// Where the marker stands: on the break side, downfield of level by the
// team's angle, so the open side is free.
export function markSpot(G, at, defTeam) {
  const o = 1 - defTeam;
  const a = (markAngle(G, at, defTeam) * Math.PI) / 180;
  return { x: at.x - G.openX(o) * Math.cos(a) * MARK_OFF, y: at.y + G.dir[o] * Math.sin(a) * MARK_OFF };
}
