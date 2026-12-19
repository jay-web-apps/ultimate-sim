// Making a play on the disc: how far and how high a player can get a hand,
// by standing, jumping or laying out, and how good that attempt is.
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export const LAYOUT_Z = 1.4; // a layout only reaches discs below about chest height
export const AIR_TIME = 0.55; // take-off to landing, s (peak halfway)
// Getting a hand on a disc to knock it away is easier than catching it: a
// defender can attack a disc a few inches higher and a little further out.
export const BLOCK_EXTRA = 0.1;

// Share of a player's best jump they get from their approach. Standing still
// loses the most; a few controlled steps into the jump (2.5 to 5 m/s toward the
// disc) gets all of it; a flat-out sprint can't convert all its speed upward.
export function approach(closing) {
  const c = Math.max(0, closing);
  if (c < 2.5) return 0.72 + (0.28 * c) / 2.5;
  if (c <= 5) return 1;
  return Math.max(0.88, 1 - 0.04 * (c - 5));
}

// Highest point a player can touch, with a given speed toward the disc.
// standZ + jump is the "catch height" attribute (8.5 to 11 ft).
export function maxReachZ(A, closing = 3.5) {
  return A.standZ + A.jump * approach(closing);
}

// Height above standing reach, during a jump.
export function airLift(air, t) {
  if (!air) return 0;
  const u = (t - air.t0) / AIR_TIME;
  if (u <= 0 || u >= 1) return 0;
  return air.peak * 4 * u * (1 - u);
}

// Horizontal reach a player can count on for a disc at height z, used when
// judging whether they can get to a point in time (0 = can't touch it).
export function reachFor(A, z, closing = 3.5) {
  if (z < 0.05) return 0;
  if (z <= LAYOUT_Z) return A.reach + 0.5 * A.layout;
  if (z <= A.standZ) return A.reach;
  if (z <= maxReachZ(A, closing)) return A.reach * 0.8;
  return 0;
}

// How much a disc comes at a running player from behind, 0..1: 1 = sprinting
// flat out straight away from it. The player is looking back over their shoulder
// and can't square up, so a jump at it is much less sure.
export const SHOULDER = 0.7; // share of a jump's quality lost at overShoulder = 1
export function overShoulder(p, A, dvx, dvy) {
  const sp = Math.hypot(p.vx, p.vy);
  const dv = Math.hypot(dvx, dvy);
  if (sp < 1 || dv < 1e-6) return 0;
  const c = (p.vx * dvx + p.vy * dvy) / (sp * dv); // 1 = disc travelling the way they run
  return Math.max(0, c) * Math.min(1, sp / A.vmax);
}

// The play a player at horizontal distance h can make on a disc at height z
// right now, or null. q is the quality of the attempt (1 = routine).
//   o.lift:    height above standing reach right now (0 = on the ground)
//   o.def:     defender (only needs to get a hand on it)
//   o.closing: speed toward the disc (a layout needs momentum)
//   o.diving:  a player who chose to dive
//   o.behind:  overShoulder() for this disc
export function effort(A, h, z, o) {
  if (z < 0.05) return null;
  const x = o.def ? BLOCK_EXTRA : 0;
  if (o.lift > 0) {
    const top = A.standZ + o.lift + x;
    if (z > top || h > A.reach * 0.85 + x) return null;
    // Catching at the top of a jump, at full stretch, is much less sure than
    // a chest-high grab. Knocking it away is less fussy. Either is much harder
    // on a disc coming over the shoulder.
    const frac = clamp01((z - A.standZ) / A.jump);
    const sh = 1 - SHOULDER * (o.behind || 0);
    return { kind: 'jump', q: (o.def ? 0.95 - 0.2 * frac : 0.92 - 0.32 * frac) * sh, h };
  }
  if (h <= A.reach + x && z <= A.standZ + x) return { kind: 'stand', q: 1, h };
  if (z <= LAYOUT_Z && h > A.reach && h <= A.reach + A.layout && (o.diving || o.closing >= 2)) return { kind: 'layout', q: 0.6, h };
  return null;
}

// Horizontal reach of a stack defender, who stands still and can only stand or
// jump from where they are, for a disc at height z (0 = out of reach).
export function stackReach(A, z) {
  if (z < 0.3) return 0;
  if (z <= A.standZ + BLOCK_EXTRA) return A.reach + BLOCK_EXTRA;
  if (z <= A.standZ + A.jump * approach(0) + BLOCK_EXTRA) return A.reach * 0.85 + BLOCK_EXTRA;
  return 0;
}

// How long after the release a defender starts reacting to the disc. A defender
// who can see the thrower reacts quickly; one sprinting away with their back
// turned finds out late (from the cutter's eyes or a sideline call).
export function throwReactionOf(D, def, T) {
  const s = Math.hypot(def.vx, def.vy);
  if (s < 2) return D.throwReaction;
  const dx = T.x - def.x;
  const dy = T.y - def.y;
  const c = (def.vx * dx + def.vy * dy) / (s * (Math.hypot(dx, dy) || 1)); // 1 = running at the thrower
  return D.throwReaction + D.backTurned * Math.max(0, -c);
}
