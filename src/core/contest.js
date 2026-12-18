// Making a play on the disc: how far and how high a player can get a hand,
// by standing, jumping or laying out, and how good that attempt is.
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export const LAYOUT_Z = 1.4; // a layout only reaches discs below about chest height

// Highest point a player can touch. A run-up adds to the jump.
export function maxReachZ(A, speed = 0) {
  return A.standZ + A.jump * (0.8 + 0.2 * clamp01(speed / 4));
}

// Horizontal reach a player can count on for a disc at height z, used when
// judging whether they can get to a point in time (0 = can't touch it).
export function reachFor(A, z, speed = 0) {
  if (z < 0.05) return 0;
  if (z <= LAYOUT_Z) return A.reach + 0.5 * A.layout;
  if (z <= A.standZ) return A.reach;
  if (z <= maxReachZ(A, speed)) return A.reach * 0.8;
  return 0;
}

// The play a player at horizontal distance h can make on a disc at height z
// right now, or null. q is the quality of the attempt (1 = routine).
//   closing: speed toward the disc (a layout needs momentum)
export function effort(A, h, z, speed, closing) {
  if (z < 0.05) return null;
  if (h <= A.reach && z <= A.standZ) return { kind: 'stand', q: 1, h };
  const zMax = maxReachZ(A, speed);
  if (h <= A.reach * 0.8 && z > A.standZ && z <= zMax) {
    // Fingertips at the very top of a jump are much less sure than a chest-high grab.
    return { kind: 'jump', q: 0.85 - 0.35 * clamp01((z - A.standZ) / (zMax - A.standZ)), h };
  }
  if (z <= LAYOUT_Z && h > A.reach && h <= A.reach + A.layout && closing >= 2) return { kind: 'layout', q: 0.6, h };
  return null;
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
