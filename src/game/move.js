// How a player in the game runs. The body is the drill's (src/core/physics.js):
// a top speed, a push-off that fades toward it, braking, and one grip budget
// for braking and turning together. What is added here is how the grip is
// used and that a player who knows a turn is coming plans for it:
//
//  - Turning and braking share the grip in proportion to what is asked. (Asked
//    to turn at speed, the drill's rule brakes first and turns once nearly
//    stopped. The drill's cutter plans its runs through that rule; here it
//    made every sharp turn a slide to a standstill.)
//  - A turn that is known in advance is slowed for *before* it, to the speed it
//    can be taken at, and taken on the spot. That speed follows from the grip
//    and the angle: the fastest a player can round the corner while staying
//    within CORNER of it. A shallow turn is run nearly flat out, a square one
//    at a jog, a reversal from a stop.
//
// A wet field is less grip (FOOTING), and everything above follows from it.
import { applyControl, steerVelocity } from '../core/physics.js';

export const CORNER = 0.6; // how far inside a corner a planned turn may cut, m
const BRAKE = 0.8; // the share of their braking a player plans a turn or a stop with
const TURN_IN = [0.4, 4]; // a planned turn is started no nearer and no farther from its corner than this, m

// What the field does to a player's footing: [grip and braking, push-off].
export const FOOTING = { dry: [1, 1], wet: [0.65, 0.85] };
export function setFooting(A, base, field) {
  const f = FOOTING[field] || FOOTING.dry;
  A.aGrip = base.aGrip * f[0];
  A.aBrake = base.aBrake * f[0];
  A.aAcc = base.aAcc * f[1];
  A.footing = f[0];
}

// Apply a wanted acceleration: the whole of it scaled to the grip, so a player
// asked to brake and turn does some of each.
export function push(p, a, A, dt) {
  let ax = a[0];
  let ay = a[1];
  const m = Math.hypot(ax, ay);
  if (m > A.aGrip) {
    ax *= A.aGrip / m;
    ay *= A.aGrip / m;
  }
  applyControl(p, ax, ay, A, dt);
}

// The fastest a turn can be taken, from the cosine of its angle (1 = straight on, -1 = back the way they came).
export function cornerSpeed(A, cos) {
  const half = Math.sqrt(Math.max(0, (1 + cos) / 2)); // cos of half the angle
  if (half < 0.05) return 0;
  const k = 1 / half - 1;
  return k < 1e-4 ? Infinity : Math.sqrt((A.aGrip * CORNER) / k);
}

// How far before the corner a turn of this angle is started: where the arc
// they can hold at the corner's speed leaves the line in.
export function turnIn(A, cos) {
  const t = Math.sqrt(Math.max(0, 1 - cos) / Math.max(1e-6, 1 + cos)); // tan of half the angle
  const vc = Math.min(A.vmax, cornerSpeed(A, cos));
  return Math.min(TURN_IN[1], Math.max(TURN_IN[0], ((vc * vc) / A.aGrip) * t));
}

// The acceleration for running toward `to` at up to speed v, given what the
// player knows comes next:
//   plan.stop          stop on the spot
//   plan.next          the point they head for after `to`: turn at `to`
//   plan.next, plan.in the turn comes by the clock, in plan.in seconds, wherever they are by then
//   (nothing)          run through
// Returns [ax, ay, dist, cos]: cos = the cosine of the turn planned for (1 if none).
export function runToward(p, A, to, v, plan) {
  const dx = to.x - p.x;
  const dy = to.y - p.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return [...steerVelocity(p, 0, 0), 0, 1];
  const ux = dx / dist;
  const uy = dy / dist;
  const b = BRAKE * A.aBrake;
  let lim = Infinity;
  let cos = 1;
  if (plan && plan.stop) lim = Math.sqrt(2 * b * Math.max(0, dist - 0.1));
  else if (plan && plan.next) {
    const byClock = plan.in != null;
    // where the turn will be: at `to`, or where they will have got to by then
    const s = Math.hypot(p.vx, p.vy);
    const cx = byClock ? p.x + ux * Math.min(dist, s * plan.in) : to.x;
    const cy = byClock ? p.y + uy * Math.min(dist, s * plan.in) : to.y;
    const wx = plan.next.x - cx;
    const wy = plan.next.y - cy;
    const w = Math.hypot(wx, wy);
    if (w > 0.5) {
      cos = (ux * wx + uy * wy) / w;
      const vc = cornerSpeed(A, cos);
      lim = byClock ? vc + b * Math.max(0, plan.in) : Math.sqrt(vc * vc + 2 * b * Math.max(0, dist - turnIn(A, cos)));
    }
  }
  const vs = Math.min(v, lim);
  const a = steerVelocity(p, ux * vs, uy * vs);
  return [a[0], a[1], dist, cos];
}
