// The thrower's read of the field: "if I throw to point C now, what are the
// odds it's completed, and what's it worth?" Used by the thrower to decide,
// by the cutter's planner to imagine, and by the heat map to show openness.
import { FIELD, possessionValue, opponentValue } from './config.js';
import { timeToReach, dist1D } from './physics.js';

const FRACS = [0.35, 0.55, 0.7, 0.85, 1.0];
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const smooth = (x, a, b) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ctx: {cfg, table, T, openSide}. C = catch point, Lc = time (from now) the
// cutter gets there. def = defender state now.
export function evalCatchPoint(ctx, Cx, Cy, Lc, def) {
  const { cfg, T } = ctx;
  const th = cfg.thrower;
  if (Cx < 0.8 || Cx > FIELD.width - 0.8 || Cy > FIELD.length - 0.5) return null;
  const dy = Cy - T.y;
  const dxs = (Cx - T.x) * cfg.openSide;
  // The mark takes away the break side: only throws to the open side.
  if (dy < 2 || dxs < Math.max(1.5, 0.08 * dy)) return null;
  const d = Math.hypot(Cx - T.x, dy);
  if (d > th.maxRange || d >= ctx.tables.maxD) return null;
  const table = ctx.tables.forDir((Cx - T.x) / d, dy / d);
  const rd = th.releaseDelay;
  const Tdes = Lc - rd;
  const e = table.pick(d, Math.max(0.05, Tdes));
  if (!e) return null;
  if (e.t < Tdes - 0.15) return null; // even the floatiest throw gets there before the cutter
  const Tf = e.t;

  // Can the defender get a hand on it anywhere along the flight path?
  const D = cfg.defender;
  const delay = rd + D.throwReaction;
  let pB = 0;
  for (const f of FRACS) {
    const zt = table.at(e.sim, d * f);
    if (!zt || zt.z > D.reachZ) continue; // too high to reach at that point
    const Px = T.x + (Cx - T.x) * f;
    const Py = T.y + (Cy - T.y) * f;
    const td = timeToReach(def, D, Px, Py, delay, D.reach);
    let pb = sigmoid((rd + zt.t - td) / 0.12);
    if (f === 1.0) pb *= 1 - 0.6 * sigmoid((td - Lc - 0.2) / 0.15); // cutter boxed out first
    if (pb > pB) pB = pb;
  }
  pB *= D.block;

  // Everything below is the thrower's BELIEF about their own throwing, which
  // can differ from reality (th.belief). The actual error is applied in sim.release().
  const w = cfg.weather;
  const b = th.belief || { skill: 1, wind: 1, rain: 1 };
  const sAim = ((th.sigmaBase + th.sigmaPerM * d) * (1 + 0.05 * w.windSpeed * b.wind) * (1 + 0.5 * w.rain * b.rain)) / (th.skill * b.skill);
  // Gusts push a disc further the longer it hangs (fit from the flight model:
  // ~0.36 m * Tf^1.44 per 1 m/s of gust), so floaty throws suffer most in wind.
  const sGust = 0.36 * (w.gust ?? 0.2) * w.windSpeed * Math.pow(Tf, 1.44) * b.wind;
  const sigma = Math.hypot(sAim, sGust);
  const R = cfg.cutter.reach + 0.8 * Math.min(Tf, 3); // longer flight = more time to adjust
  const pAcc = 1 - Math.exp(-(R * R) / (2 * sigma * sigma));
  const spd = (1.1 * d) / Math.max(0.3, Tf); // rough arrival speed: hard throws are harder to catch
  const pCatch = cfg.cutter.catch * (1 - 0.15 * w.rain) * (1 - 0.01 * Math.max(0, spd - 14));
  const p = (1 - pB) * pAcc * pCatch;
  // Expected value in "chance this possession scores".
  const ev = p * possessionValue(cfg, Cy) - (1 - p) * opponentValue(cfg, Cy);
  return { Cx, Cy, Lc, d, Tf, sim: e.sim, tab: table, p, ev, gain: dy, pB, pAcc, pCatch };
}

const LEADS = [];
for (let L = 0.4; L <= 3.41; L += 0.25) LEADS.push(L);

// Lead passes: points along the cutter's current line of running.
export function bestThrow(ctx, cut, def) {
  const A = ctx.cfg.cutter;
  const s = Math.hypot(cut.vx, cut.vy);
  // A thrower only leads a cutter who is visibly running somewhere.
  if (s < 3.5) return evalCatchPoint(ctx, cut.x, cut.y, 0, def);
  const ux = cut.vx / s;
  const uy = cut.vy / s;
  let best = null;
  for (const L of LEADS) {
    // Lead to where the cutter will be at their current speed, plus a little of
    // the acceleration they are visibly building (half the model's prediction).
    const dd = 0.5 * (s * L + dist1D(L, s, A));
    const r = evalCatchPoint(ctx, cut.x + ux * dd, cut.y + uy * dd, L, def);
    if (r && (!best || r.ev > best.ev)) best = r;
  }
  return best;
}

// The thrower's trigger: throw when the pass is worth more than holding the
// disc. Holding gets less attractive as the stall count climbs.
export function holdValue(ctx, stall) {
  const s = Math.min(1, stall / ctx.cfg.stallMax);
  return possessionValue(ctx.cfg, ctx.T.y) + ctx.cfg.thrower.margin - 0.45 * smooth(s, 0.5, 0.95);
}

export function throwerAccepts(ctx, best, stall) {
  if (!best) return false;
  const s = Math.min(1, stall / ctx.cfg.stallMax);
  const th = ctx.cfg.thrower;
  const pMin = th.pMin - (th.pMin - 0.35) * smooth(s, 0.6, 0.95);
  return best.p >= pMin && best.ev >= holdValue(ctx, stall);
}
