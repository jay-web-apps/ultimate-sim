// A throw the user shapes: a target spot, the throw (backhand, forehand or upside
// down: hammer / scoober), and either a bend (how far the path bows to one side
// of the straight line) or the release tilt. Finds the release that best gives
// that flight in the expected wind.
import { simulateDisc, RELEASE_Z } from './flight.js';

const DEG = Math.PI / 180;

// Signed sideways bow of a path from the straight line T->C (m, + = right of
// the line, facing the target), up to time tEnd.
export function bulgeOf(traj, T, C, tEnd) {
  const dx = C.x - T.x;
  const dy = C.y - T.y;
  const d = Math.hypot(dx, dy) || 1;
  let best = 0;
  for (const s of traj) {
    if (s.t > tEnd) break;
    const side = ((s.x - T.x) * dy - (s.y - T.y) * dx) / d; // + = right
    if (Math.abs(side) > Math.abs(best)) best = side;
  }
  return best;
}

// Where a flight can be caught: the point nearest C at catchable height,
// after the disc has been up a moment (and, upside down, on its way down).
function arrival(traj, C, inverted) {
  let bi = -1;
  let bd = Infinity;
  for (let i = 0; i < traj.length; i++) {
    const s = traj[i];
    if (s.t < 0.3 || s.z > 2.4) continue;
    if (inverted && s.vz > 0) continue;
    const dd = Math.hypot(s.x - C.x, s.y - C.y);
    if (dd < bd) {
      bd = dd;
      bi = i;
    }
  }
  return bi < 0 ? null : { s: traj[bi], miss: bd };
}

// Aim one release shape (elevation, pitch, roll) at C: adjust heading and speed.
function aimShape(T, C, elev, pitch, roll, inverted, spin, wind, power) {
  const d = Math.hypot(C.x - T.x, C.y - T.y);
  let ax = C.x;
  let ay = C.y;
  let speed = inverted ? 9 + 0.32 * d : 8 + 0.42 * d;
  const vMax = inverted ? 0.85 * power : power;
  speed = Math.min(speed, vMax);
  let out = null;
  for (let it = 0; it < 6; it++) {
    const hd = Math.hypot(ax - T.x, ay - T.y) || 1;
    const rel = { x: T.x, y: T.y, z: RELEASE_Z, speed, hx: (ax - T.x) / hd, hy: (ay - T.y) / hd, elev, pitch, roll, inverted, spin };
    const traj = simulateDisc(rel, wind);
    const a = arrival(traj, C, inverted);
    if (!a) {
      speed = Math.min(vMax, speed * 1.15);
      continue;
    }
    out = { rel, traj, miss: a.miss, tArrive: a.s.t, at: a.s };
    if (a.miss < 0.25) break;
    // shift the aim point by the miss, and speed by how far it got
    ax -= a.s.x - C.x;
    ay -= a.s.y - C.y;
    const reached = Math.hypot(a.s.x - T.x, a.s.y - T.y);
    speed *= Math.min(1.2, Math.max(0.85, Math.pow(d / Math.max(1, reached), 0.5)));
    speed = Math.min(Math.max(speed, 6), vMax);
  }
  return out;
}

// Spin of each throw, right-handed: +1 clockwise from above (backhand), -1 forehand.
export const SPIN = { bh: 1, fh: -1, inv: 0 };
// Release roll for a tilt in degrees: + = hyzer (outside edge down, curves
// toward the throwing arm's outside), - = inside-out.
export const rollForTilt = (type, deg) => -(SPIN[type] || 0) * deg * DEG;
export const tiltForRoll = (type, roll) => (SPIN[type] ? (-roll / DEG) * SPIN[type] : 0);

// shape: {type: 'bh' | 'fh' | 'inv', bend (m) or tilt (deg, used when not null)}.
export function solveThrow(T, C, shape, wind, power = 30) {
  const type = shape.type || 'bh';
  const inverted = type === 'inv';
  const spin = SPIN[type] || 0;
  // Upside-down throws go up steeply and come down fast; right-way-up throws
  // are flatter. Roll is what bends the flight.
  const shapes = inverted ? [50, 58, 66].map((e) => [e * DEG, e * DEG]) : [4, 8, 12].map((e) => [e * DEG, (e + 3) * DEG]);
  let rolls = [];
  if (shape.tilt != null && !inverted) rolls = [rollForTilt(type, shape.tilt)];
  else {
    const rMax = inverted ? 0.4 : 0.8;
    for (let r = -rMax; r <= rMax + 1e-9; r += 0.1) rolls.push(Math.round(r * 10) / 10);
  }
  const bend = shape.bend || 0;
  const byTilt = rolls.length === 1;
  let best = null;
  for (const [elev, pitch] of shapes) {
    for (const roll of rolls) {
      const f = aimShape(T, C, elev, pitch, roll, inverted, spin, wind, power);
      if (!f) continue;
      const b = bulgeOf(f.traj, T, C, f.tArrive);
      const score = (byTilt ? 0 : Math.abs(b - bend)) + 3 * f.miss + 0.02 * f.tArrive;
      if (!best || score < best.score) best = { ...f, bulge: b, roll, score, type };
    }
  }
  return best;
}
