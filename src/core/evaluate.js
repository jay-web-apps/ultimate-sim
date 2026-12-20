// The thrower's read of the field: "if I throw to point C now, what are the
// odds it's completed, and what's it worth?" Used by the thrower to decide,
// by the cutter's planner to imagine, and by the heat map to show openness.
import { FIELD, netValue, opponentValue, aimSigma } from './config.js';
import { timeToReach, dist1D } from './physics.js';
import { reachFor, throwReactionOf, stackReach, overShoulder, SHOULDER } from './contest.js';

const FRACS = [0.35, 0.55, 0.7, 0.85];
// Where the throw might actually come down, in units of the thrower's error:
// [along the throw, across it, weight]. Short and long are separate cases
// because who gets to a miss depends on which side of the cutter the defender is.
const MISSES = [
  [0, 0, 0.4],
  [-1.6, 0, 0.15],
  [1.6, 0, 0.15],
  [0, -1.6, 0.15],
  [0, 1.6, 0.15],
];
// How much of a huck a throw is: 0 under about 20 yd, 1 from about 38 yd.
const hucky = (d) => smooth(d, 18, 35);
// Huck appetite at 0 or 1 shifts a long throw's worth by this much (net
// possession value), and its minimum completion estimate by HUCK_PMIN.
const HUCK_BONUS = 0.4;
const HUCK_PMIN = 0.5;
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const smooth = (x, a, b) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ctx: {cfg, tables, T, openSide}. C = catch point, Lc = time (from now) the
// cutter gets there. def = defender state now. run = how the cutter will be
// moving at the catch: {ux, uy, s} (unit direction and speed).
export function evalCatchPoint(ctx, Cx, Cy, Lc, def, run) {
  const { cfg, T } = ctx;
  const th = cfg.thrower;
  if (Cx < 0.8 || Cx > FIELD.width - 0.8 || Cy > FIELD.length - 0.5) return null;
  const dy = Cy - T.y;
  const dxs = (Cx - T.x) * cfg.openSide;
  // The mark takes away the break side: only throws to the open side.
  if (dy < 2 || dxs < Math.max(1.5, 0.08 * dy)) return null;
  const d = Math.hypot(Cx - T.x, dy);
  if (d > th.maxRange || d >= ctx.tables.maxD) return null;
  const tx = (Cx - T.x) / d; // throw direction
  const ty = dy / d;
  const table = ctx.tables.forDir(tx, ty);
  const rd = th.releaseDelay;
  const Tdes = Lc - rd;
  const e = table.pick(d, Math.max(0.05, Tdes));
  if (!e) return null;
  if (e.t < Tdes - 0.15) return null; // even the floatiest throw gets there before the cutter
  const Tf = e.t;

  // Can the defender get a hand on it along the flight path? They can jump for
  // a disc going over them, so only a throw above their jump reach is safe.
  const D = cfg.defender;
  const ds = Math.hypot(def.vx, def.vy);
  const delay = rd + throwReactionOf(D, def, T);
  // A defender marking the cutter keeps following them while the disc is up, so
  // they can be at any point near the cutter's run a moment after the cutter
  // passes it. That is often sooner than reacting late and running there direct.
  const cs = run ? run.s : 0;
  const cx0 = run ? run.x : Cx;
  const cy0 = run ? run.y : Cy;
  const runLen = Math.hypot(Cx - cx0, Cy - cy0);
  const vAvg = Math.max(3, runLen / Math.max(0.3, Lc));
  const gap = (run ? run.sep : 0) / Math.max(cs, 5) + 0.1;
  const shadowT = (Px, Py) => {
    // nearest point of the cutter's run to P, and how far off the run P is
    let q = runLen > 0.1 ? ((Px - cx0) * (Cx - cx0) + (Py - cy0) * (Cy - cy0)) / (runLen * runLen) : 1;
    q = q < 0 ? 0 : q > 1 ? 1 : q;
    const off = Math.hypot(Px - (cx0 + (Cx - cx0) * q), Py - (cy0 + (Cy - cy0) * q));
    return Lc * q + gap + off / D.vmax;
  };
  // A defender trailing the cutter's run sees the disc come over their shoulder.
  const behind = overShoulder(run && cs > 1 ? { vx: run.ux * cs, vy: run.uy * cs } : def, D, tx, ty);
  let pB = 0;
  // Check a few points along the path, plus the point where it passes the defender.
  const fDef = Math.min(0.95, Math.max(0.1, ((def.x - T.x) * tx + (def.y - T.y) * ty) / d));
  for (let i = 0; i <= FRACS.length; i++) {
    const f = i < FRACS.length ? FRACS[i] : fDef;
    const zt = table.at(e.sim, d * f);
    if (!zt) continue;
    // The thrower can't place the height exactly, so allow a margin.
    const hr = reachFor(D, Math.max(0.3, zt.z - 0.25), ds);
    if (hr <= 0) continue; // too high to reach at that point
    const Px = T.x + (Cx - T.x) * f;
    const Py = T.y + dy * f;
    const td = Math.min(timeToReach(def, D, Px, Py, delay, hr), shadowT(Px, Py) - hr / D.vmax);
    let pb = sigmoid((rd + zt.t - td) / 0.12);
    if (zt.z > D.standZ) pb *= 0.7 * (1 - SHOULDER * behind); // a jumping block is less sure, more so over the shoulder
    if (pb > pB) pB = pb;
  }
  pB *= D.block;

  // Everything below is the thrower's BELIEF about their own throwing, which
  // can differ from reality (th.belief). The actual error is applied in sim.release().
  const w = cfg.weather;
  const b = th.belief || { skill: 1, wind: 1, rain: 1 };
  const sAim = (aimSigma(th, d) * (1 + 0.05 * w.windSpeed * b.wind) * (1 + 0.5 * w.rain * b.rain)) / (th.skill * b.skill);
  // Gusts push a disc further the longer it hangs (fit from the flight model:
  // ~0.36 m * Tf^1.44 per 1 m/s of gust), so floaty throws suffer most in wind.
  const sGust = 0.36 * (w.gust ?? 0.2) * w.windSpeed * Math.pow(Tf, 1.44) * b.wind;
  const sLat = Math.hypot(sAim, sGust);
  const sAlong = Math.hypot(0.8 * sAim, sGust);

  // The stack defenders on the force side: a throw that passes within their
  // reach (allowing for the thrower's error so far along) can be knocked down.
  if (ctx.stackDefs && ctx.stackDefs.length) {
    const SA = cfg.defender; // a typical defender
    for (const q of ctx.stackDefs) {
      const f = ((q.x - T.x) * tx + (q.y - T.y) * ty) / d;
      if (f <= 0.03 || f >= 1) continue;
      const zt = table.at(e.sim, d * f);
      if (!zt) continue;
      const R = stackReach(SA, zt.z);
      if (R <= 0) continue;
      const lat = Math.abs((q.x - T.x) * ty - (q.y - T.y) * tx);
      const pr = sigmoid((R - lat) / (0.12 + sLat * f));
      pB = 1 - (1 - pB) * (1 - 0.8 * SA.block * pr);
    }
  }

  // How far the cutter can adjust to a miss while the disc is in the air.
  // Running onto a long throw is limited by top speed; coming back for a short
  // one is easy for the cutter alone, but it brings a trailing defender into it.
  const C = cfg.cutter;
  const tau = 0.6 * Tf;
  const s = run ? run.s : 0;
  const ux = s > 1 ? run.ux : tx;
  const uy = s > 1 ? run.uy : ty;
  const free = Math.min(0.5 * C.aAcc * tau * tau, 0.6 * C.vmax * tau); // from a standstill
  // The lead already assumes the cutter is sprinting, so there is little left to chase down an overthrow.
  const Rahead = C.reach + (s > 1 ? 1.0 * tau : free);
  const Rback = C.reach + (s > 1 ? 0.7 * s * tau : free);
  const Rside = C.reach + (s > 1 ? Math.min(0.25 * C.aGrip * tau * tau, 0.5 * s * tau + 0.5) : free);
  const hrEnd = reachFor(D, e.z, ds);
  let pAcc = 0;
  let pOpen = 0;
  for (const [ma, ml, wt] of MISSES) {
    const ox = tx * ma * sAlong - ty * ml * sLat; // offset from C
    const oy = ty * ma * sAlong + tx * ml * sLat;
    const da = ox * ux + oy * uy;
    const dl = ox * uy - oy * ux;
    const m = Math.hypot(da / (da >= 0 ? Rahead : Rback), dl / Rside);
    let pc = sigmoid((1 - m) / 0.15);
    // a miss that drifts over the sideline is caught out of bounds: a turnover
    const mx = Cx + ox;
    if (mx < 0.2 || mx > FIELD.width - 0.2 || Cy + oy > FIELD.length - 0.2) pc = 0;
    if (pc < 0.01) continue;
    pAcc += wt * pc;
    // Does the defender get to where it actually comes down?
    const tc = Lc + 0.1 * Math.hypot(ox, oy); // the cutter arrives a bit later on a miss
    const td = Math.min(timeToReach(def, D, Cx + ox, Cy + oy, delay, hrEnd), shadowT(Cx + ox, Cy + oy) - hrEnd / D.vmax);
    let pd = sigmoid((rd + Tf - td) / 0.12);
    pd *= 1 - 0.75 * sigmoid((td - tc - 0.15) / 0.12); // cutter there first and boxing out
    pOpen += wt * pc * (1 - pd * D.block);
  }
  const spd = (1.1 * d) / Math.max(0.3, Tf); // rough arrival speed: hard throws are harder to catch
  const pCatch = C.catch * (1 - 0.15 * w.rain) * (1 - 0.01 * Math.max(0, spd - 14));
  const p = (1 - pB) * pOpen * pCatch;
  // Expected net value: what the catch is worth, less what a turnover there gives away.
  const ev = p * netValue(cfg, Cy) - (1 - p) * opponentValue(cfg, Cy);
  // The thrower's taste for hucks: extra (or less) worth on long throws, on top
  // of their value. `pref` is what the thrower chooses and triggers by; `ev`
  // stays the honest value.
  const lean = ((th.huck ?? 0.5) - 0.5) * hucky(d);
  const pref = ev + HUCK_BONUS * lean;
  return { Cx, Cy, Lc, d, Tf, sim: e.sim, tab: table, p, ev, pref, lean, gain: dy, pB, pAcc, pCatch };
}

const LEADS = [];
for (let L = 0.4; L <= 3.41; L += 0.25) LEADS.push(L);

// Lead passes: points along the cutter's current line of running.
export function bestThrow(ctx, cut, def) {
  const A = ctx.cfg.cutter;
  const s = Math.hypot(cut.vx, cut.vy);
  // A thrower only leads a cutter who is visibly running somewhere.
  const sep = Math.hypot(cut.x - def.x, cut.y - def.y);
  if (s < 3.5) return evalCatchPoint(ctx, cut.x, cut.y, 0, def, { ux: 0, uy: 0, s: 0, sep, x: cut.x, y: cut.y });
  const ux = cut.vx / s;
  const uy = cut.vy / s;
  const run = { ux, uy, s, sep, x: cut.x, y: cut.y };
  let best = null;
  for (const L of LEADS) {
    // Lead to where the cutter will be if they keep accelerating on this line.
    const dd = dist1D(L, s, A);
    // No leading a cutter through the stack: they'd have to go around it.
    let blocked = false;
    for (const o of ctx.obstacles || []) {
      const along = (o.x - cut.x) * ux + (o.y - cut.y) * uy;
      if (along > 0.5 && along < dd && Math.abs((o.x - cut.x) * uy - (o.y - cut.y) * ux) < 1.0) blocked = true;
    }
    if (blocked) break; // every longer lead on this line is blocked too
    const r = evalCatchPoint(ctx, cut.x + ux * dd, cut.y + uy * dd, L, def, run);
    if (r && (!best || r.pref > best.pref)) best = r;
  }
  return best;
}

// The thrower's trigger: throw when the pass is worth more than holding the
// disc. Holding gets less attractive as the stall count climbs.
export function holdValue(ctx, stall) {
  const s = Math.min(1, stall / ctx.cfg.stallMax);
  return netValue(ctx.cfg, ctx.T.y) + ctx.cfg.thrower.margin - 0.45 * smooth(s, 0.5, 0.95);
}

export function throwerAccepts(ctx, best, stall) {
  if (!best) return false;
  const s = Math.min(1, stall / ctx.cfg.stallMax);
  const th = ctx.cfg.thrower;
  const pMin = th.pMin - (th.pMin - 0.35) * smooth(s, 0.6, 0.95) - HUCK_PMIN * (best.lean || 0);
  return best.p >= pMin && (best.pref ?? best.ev) >= holdValue(ctx, stall);
}
