import { steerVelocity, avoidObstacles, avoidSidelines } from './physics.js';

// ---- Defender ------------------------------------------------------------
// The defender only knows a stance: stay `under` metres toward the thrower and
// `open` metres to the open side of the cutter. It sets up on the starting
// stance and, once the cutter is moving, holds the covering stance instead.
// It sees the cutter `reaction` seconds late, extrapolates a little
// (`anticipation`), and matches the cutter's velocity while correcting toward
// its spot; it doesn't run at the cutter.
// "Under" is straight back up the field toward the disc's end, "open" is
// straight toward the open sideline. (Measuring "under" along the line to the
// thrower put a deep-side defender on the wrong side of a cutter out wide.)
export function stanceSpot(T, openSide, px, py, strat) {
  return { x: px + openSide * strat.open, y: py - strat.under };
}

export function defenderAccel(def, A, perceived, env, strat) {
  if (!def.engaged && Math.hypot(perceived.vx, perceived.vy) > 2) def.engaged = true;
  const st = def.engaged && strat.cover ? strat.cover : strat;
  // A stutter step looks like the cutter is planting to go back the other way.
  // A defender who bites reads the cutter's run as reversing.
  const f = perceived.fake ? 1 - 2 * (A.bite ?? 0) : 1;
  const pvx = perceived.vx * f;
  const pvy = perceived.vy * f;
  const look = A.reaction * A.anticipation;
  const px = perceived.x + pvx * look;
  const py = perceived.y + pvy * look;
  const tgt = stanceSpot(env.T, env.openSide, px, py, st);
  let vx = pvx + (tgt.x - def.x) * A.trackGain;
  let vy = pvy + (tgt.y - def.y) * A.trackGain;
  const s = Math.hypot(vx, vy);
  if (s > A.vmax) {
    vx *= A.vmax / s;
    vy *= A.vmax / s;
  }
  let [ax, ay] = steerVelocity(def, vx, vy, 0.12);
  // Running into a stack player is a pick: staying with the cutter matters
  // less than going around.
  const m = Math.hypot(ax, ay);
  if (m > A.aGrip) {
    ax *= A.aGrip / m;
    ay *= A.aGrip / m;
  }
  [ax, ay] = avoidObstacles(def, env.obstacles, ax, ay, 2.5);
  return { ax, ay, tx: tgt.x, ty: tgt.y };
}

// ---- Cutter --------------------------------------------------------------
// A plan is one or two legs: run flat out in a direction for some time, then
// in another direction (or stop). Directions are every 30 degrees; nothing
// says "under", "deep", "fake" or "set up". The planner picks whichever plan
// makes the thrower want to throw soonest and for the most value.
// A stutter step is the one move with a fake built in: chop the feet and slow
// down as if about to plant and cut back, then carry on.
export const STUTTER = 0.35; // s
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
      plans.push([{ dir: d1, dur: t1 }, { dir: d1, dur: STUTTER, stutter: true }, { dir: d1, dur: Infinity }]);
    }
  }
  return plans;
})();

export function cutterAccel(c, A, leg, env) {
  let ax;
  let ay;
  // pace: share of top speed for this leg (a drawn route can jog a leg)
  const v = leg.stutter ? 0.35 * A.vmax : (leg.pace ?? 1) * A.vmax;
  if (!leg.dir) [ax, ay] = steerVelocity(c, 0, 0);
  else [ax, ay] = steerVelocity(c, leg.dir[0] * v, leg.dir[1] * v);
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
