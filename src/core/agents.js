import { steerVelocity, avoidObstacles, avoidSidelines } from './physics.js';

// ---- Defender ------------------------------------------------------------
// The defender only knows a stance: stay `under` metres toward the thrower and
// `open` metres to the open side of the cutter. It sees the cutter `reaction`
// seconds late, extrapolates a little (`anticipation`), and matches velocity
// while correcting toward the stance spot.
// "Under" is straight back up the field toward the disc's end, "open" is
// straight toward the open sideline. (Measuring "under" along the line to the
// thrower put a deep-side defender on the wrong side of a cutter out wide.)
export function stanceSpot(T, openSide, px, py, strat) {
  return { x: px + openSide * strat.open, y: py - strat.under };
}

export function defenderAccel(def, A, perceived, env, strat) {
  const look = A.reaction * A.anticipation;
  const px = perceived.x + perceived.vx * look;
  const py = perceived.y + perceived.vy * look;
  const tgt = stanceSpot(env.T, env.openSide, px, py, strat);
  let vx = perceived.vx + (tgt.x - def.x) * A.trackGain;
  let vy = perceived.vy + (tgt.y - def.y) * A.trackGain;
  const s = Math.hypot(vx, vy);
  if (s > A.vmax) {
    vx *= A.vmax / s;
    vy *= A.vmax / s;
  }
  let [ax, ay] = steerVelocity(def, vx, vy, 0.12);
  [ax, ay] = avoidObstacles(def, env.obstacles, ax, ay);
  return { ax, ay, tx: tgt.x, ty: tgt.y };
}

// ---- Cutter --------------------------------------------------------------
// A plan is one or two legs: run flat out in a direction for some time, then
// in another direction (or stop). Directions are every 30 degrees; nothing
// says "under", "deep", "fake" or "set up". The planner picks whichever plan
// makes the thrower want to throw soonest and for the most value.
const DIRS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  return [Math.sin(a), Math.cos(a)]; // 0 = straight downfield
});
const T1 = [0.3, 0.6, 1.0];

export const PLANS = (() => {
  const plans = [];
  for (const d2 of DIRS) plans.push([{ dir: d2, dur: Infinity }]);
  for (const d1 of DIRS) {
    for (const t1 of T1) {
      for (const d2 of DIRS) plans.push([{ dir: d1, dur: t1 }, { dir: d2, dur: Infinity }]);
      plans.push([{ dir: d1, dur: t1 }, { dir: null, dur: Infinity }]);
    }
  }
  return plans;
})();

export function cutterAccel(c, A, leg, env) {
  let ax;
  let ay;
  if (!leg.dir) [ax, ay] = steerVelocity(c, 0, 0);
  else [ax, ay] = steerVelocity(c, leg.dir[0] * A.vmax, leg.dir[1] * A.vmax);
  [ax, ay] = avoidObstacles(c, env.obstacles, ax, ay);
  return avoidSidelines(c, ax, ay);
}

// Which leg is active `elapsed` seconds into a plan, and time spent in it.
export function legAt(legs, elapsed) {
  let t = elapsed;
  for (let i = 0; i < legs.length; i++) {
    if (t < legs[i].dur || i === legs.length - 1) return { leg: legs[i], idx: i, into: t };
    t -= legs[i].dur;
  }
  return { leg: legs[legs.length - 1], idx: legs.length - 1, into: t };
}

export function remainingLegs(legs, elapsed) {
  const { idx, into } = legAt(legs, elapsed);
  const out = legs.slice(idx).map((l) => ({ ...l }));
  out[0].dur = out[0].dur - into;
  return out;
}
