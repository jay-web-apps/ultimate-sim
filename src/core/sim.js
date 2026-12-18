import { FIELD, resolveDefense, windVector, DEFENSE_PRESETS, defaultAttrs, possessionValue, opponentValue, aimSigma } from './config.js';
import { makeRng } from './rng.js';
import { applyControl, resolveCollisions, steerArrive, steerVelocity, timeToReach } from './physics.js';
import { bestThrow, throwerAccepts } from './evaluate.js';
import { simulateDisc, sampleAt, RELEASE_Z } from './flight.js';
import { effort, maxReachZ, reachFor, throwReactionOf } from './contest.js';
import { defenderAccel, cutterAccel, PLANS, legAt, remainingLegs, stanceSpot } from './agents.js';

export class Sim {
  constructor(cfg, tables) {
    this.cfg = cfg;
    this.tables = tables;
    this.reset();
  }

  reset() {
    const cfg = this.cfg;
    const rng = (this.rng = makeRng(cfg.seed));
    this.T = { x: FIELD.width / 2, y: FIELD.length / 2 };
    this.obstacles = [];
    for (let i = 0; i < cfg.stack.count; i++) {
      this.obstacles.push({ x: this.T.x, y: this.T.y + cfg.stack.firstDepth + i * cfg.stack.spacing });
    }
    this.cutA = { ...cfg.cutter };
    this.defA = { ...cfg.defender, reaction: Math.max(0.08, cfg.defender.reaction + rng.gauss() * 0.02) };
    this.strat = resolveDefense(cfg.defense);
    // What the cutter believes about the defender.
    this.model = cfg.cutterReadsDefender
      ? { attrs: this.defA, strat: this.strat }
      : { attrs: defaultAttrs('defender'), strat: { under: DEFENSE_PRESETS.denyBoth.under, open: DEFENSE_PRESETS.denyBoth.open } };

    const cx = this.T.x + cfg.cutterStart.lateral * cfg.openSide + rng.gauss() * 0.25;
    const cy = this.T.y + cfg.cutterStart.depth + rng.gauss() * 0.25;
    this.cut = { x: cx, y: cy, vx: 0, vy: 0 };
    const s0 = stanceSpot(this.T, cfg.openSide, cx, cy, this.strat);
    this.def = { x: s0.x + rng.gauss() * 0.15, y: s0.y + rng.gauss() * 0.15, vx: 0, vy: 0 };
    this.lag = Math.max(1, Math.round(this.defA.reaction / cfg.dt));
    this.modelLag = Math.max(1, Math.round(this.model.attrs.reaction / cfg.dt));
    this.H = Math.max(this.lag, this.modelLag) + 2;
    this.hist = Array.from({ length: this.H }, () => ({ x: cx, y: cy, vx: 0, vy: 0 }));
    this.t = 0;
    this.k = 0;
    this.phase = 'cut';
    this.plan = null;
    this.planPaths = [];
    this.lastBest = null;
    this.pending = null;
    this.disc = null;
    this.outcome = null;
    this.trail = { cut: [], def: [] };
    this.runDirs = [];
    this.defTarget = s0;
    this.wind = windVector(cfg.weather);
  }

  get env() {
    return { cfg: this.cfg, tables: this.tables, T: this.T, obstacles: this.obstacles, openSide: this.cfg.openSide };
  }

  get stall() {
    return Math.min(this.cfg.stallMax, this.t);
  }

  // ---- cutter planning ---------------------------------------------------
  rollout(legs, record) {
    const cfg = this.cfg;
    const env = this.env;
    const dt = cfg.dt;
    const steps = Math.round(cfg.planner.horizon / dt);
    const every = Math.max(1, Math.round(cfg.planner.evalEvery / dt));
    const cut = { ...this.cut };
    const def = { ...this.def };
    const hist = this.hist.slice(-this.H);
    const lag = this.modelLag;
    const { attrs: dA, strat } = this.model;
    const cA = this.cutA;
    let maxEv = -Infinity;
    let score = null;
    const path = record ? [{ x: cut.x, y: cut.y }] : null;
    const dpath = record ? [{ x: def.x, y: def.y }] : null;
    for (let k = 1; k <= steps; k++) {
      const t = k * dt;
      const { leg } = legAt(legs, t - dt);
      const [ax, ay] = cutterAccel(cut, cA, leg, env);
      const per = hist[hist.length - 1 - lag] || hist[0];
      const d = defenderAccel(def, dA, per, env, strat);
      applyControl(cut, ax, ay, cA, dt);
      applyControl(def, d.ax, d.ay, dA, dt);
      resolveCollisions(env.obstacles, cut, def);
      hist.push({ x: cut.x, y: cut.y, vx: cut.vx, vy: cut.vy });
      if (hist.length > this.H + 2) hist.shift();
      if (record && k % 2 === 0) {
        path.push({ x: cut.x, y: cut.y });
        dpath.push({ x: def.x, y: def.y });
      }
      if (k % every === 0 && score === null) {
        const best = bestThrow(env, cut, def);
        if (best) {
          if (throwerAccepts(env, best, this.t + t)) {
            score = best.ev - 0.02 * t;
            if (!record) break;
          }
          if (best.ev > maxEv) maxEv = best.ev;
        }
      }
    }
    if (score === null) score = (maxEv === -Infinity ? 0 : maxEv) - 1;
    return { score, path, dpath };
  }

  replan() {
    const scored = [];
    for (const legs of PLANS) scored.push({ legs, score: this.rollout(legs, false).score });
    if (this.plan) {
      const rem = remainingLegs(this.plan.legs, this.t - this.plan.start);
      scored.push({ legs: rem, score: this.rollout(rem, false).score + 0.005, cont: true });
    }
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];
    this.plan = { legs: best.legs, start: this.t, score: best.score };
    if (this.recordPlans) {
      this.planPaths = scored.slice(0, 5).map((s, i) => ({ ...this.rollout(s.legs, true), rank: i, score: s.score }));
    }
  }

  // ---- main step ---------------------------------------------------------
  step() {
    if (this.outcome) return;
    const cfg = this.cfg;
    const dt = cfg.dt;
    const env = this.env;
    this.prev = { cut: { x: this.cut.x, y: this.cut.y }, def: { x: this.def.x, y: this.def.y } };
    let wCut = 0.5; // the cutter's share of any shove between the two players

    if (this.phase === 'cut' || this.phase === 'windup') {
      if (this.phase === 'cut' && this.k % Math.max(1, Math.round(cfg.planner.replanEvery / dt)) === 0) this.replan();
      let { leg } = legAt(this.plan.legs, this.t - this.plan.start);
      // Once the thrower is winding up, the cutter keeps running the line the
      // throw is being led to.
      if (this.phase === 'windup' && this.commitDir) leg = { dir: this.commitDir };
      const [ax, ay] = cutterAccel(this.cut, this.cutA, leg, env);
      const per = this.hist[this.hist.length - 1 - this.lag] || this.hist[0];
      const d = defenderAccel(this.def, this.defA, per, env, this.strat);
      this.defTarget = { x: d.tx, y: d.ty };
      applyControl(this.cut, ax, ay, this.cutA, dt);
      applyControl(this.def, d.ax, d.ay, this.defA, dt);
    } else if (this.phase === 'flight') {
      this.flightMove();
      // Body position: whoever is nearer the spot the disc is coming down holds
      // their ground; the other can't run through them.
      const P = this.cutTarget;
      if (P) {
        const dc = Math.hypot(this.cut.x - P.x, this.cut.y - P.y);
        const dd = Math.hypot(this.def.x - P.x, this.def.y - P.y);
        if (dc > dd + 0.3) wCut = 0.85;
        else if (dd > dc + 0.3) wCut = 0.15;
      }
    }
    resolveCollisions(this.obstacles, this.cut, this.def, wCut);
    this.hist.push({ x: this.cut.x, y: this.cut.y, vx: this.cut.vx, vy: this.cut.vy });
    if (this.hist.length > this.H + 2) this.hist.shift();
    this.t += dt;
    this.k++;
    if (this.k % 2 === 0) {
      this.trail.cut.push({ x: this.cut.x, y: this.cut.y });
      this.trail.def.push({ x: this.def.x, y: this.def.y });
    }

    if (this.phase === 'cut') {
      const sp = Math.hypot(this.cut.vx, this.cut.vy);
      if (sp > 3) this.runDirs.push([this.cut.vx / sp, this.cut.vy / sp]);
      const best = bestThrow(env, this.cut, this.def);
      this.lastBest = best;
      if (throwerAccepts(env, best, this.t)) {
        // Biggest change of running direction before the throw (a set-up move).
        let turn = 0;
        const last = this.runDirs[this.runDirs.length - 1];
        if (last) for (const d of this.runDirs) turn = Math.max(turn, Math.acos(Math.max(-1, Math.min(1, d[0] * last[0] + d[1] * last[1]))));
        this.pending = { ...best, decidedAt: this.t, turn: (turn * 180) / Math.PI };
        this.commitDir = sp > 3 ? [this.cut.vx / sp, this.cut.vy / sp] : null;
        this.releaseAt = this.t + cfg.thrower.releaseDelay;
        this.phase = 'windup';
      } else if (this.t >= cfg.stallMax) {
        this.finish('stall');
      }
    } else if (this.phase === 'windup' && this.t >= this.releaseAt - 1e-9) {
      this.release();
    } else if (this.phase === 'flight') {
      this.resolveDisc();
    }
  }

  // ---- the throw -----------------------------------------------------------
  // Aim a given release (speed/angle/pitch/roll) at C in the expected wind.
  // Returns the trajectory plus how close it comes to C at catchable height.
  aimedFlight(S, Cx, Cy, roll, wind, Tf) {
    const T = this.T;
    let ax = Cx;
    let ay = Cy;
    let speed = S.v;
    let traj = null;
    let miss = Infinity;
    let tClose = 0;
    const d0 = Math.hypot(Cx - T.x, Cy - T.y);
    for (let it = 0; it < 5; it++) {
      const hd = Math.hypot(ax - T.x, ay - T.y);
      const rel = { x: T.x, y: T.y, z: RELEASE_Z, speed, hx: (ax - T.x) / hd, hy: (ay - T.y) / hd, elev: S.elev, pitch: S.pitch, roll };
      traj = simulateDisc(rel, wind);
      traj.rel = rel;
      let bi = -1;
      let bd = Infinity;
      for (let i = 0; i < traj.length; i++) {
        const s = traj[i];
        if (s.z > 2.4 || s.t < 0.25 * Tf) continue;
        const dd = Math.hypot(s.x - Cx, s.y - Cy);
        if (dd < bd) {
          bd = dd;
          bi = i;
        }
      }
      miss = bd;
      if (bi < 0) break;
      const s = traj[bi];
      tClose = s.t;
      if (bd < 0.3) break;
      const reached = Math.hypot(s.x - T.x, s.y - T.y);
      ax -= s.x - Cx;
      ay -= s.y - Cy;
      speed *= Math.min(1.15, Math.max(0.87, Math.pow(d0 / Math.max(1, reached), 0.35)));
      speed = Math.min(Math.max(speed, S.v * 0.7), S.v * 1.4, 32);
    }
    traj.miss = miss;
    traj.tClose = tClose;
    return traj;
  }

  release() {
    const cfg = this.cfg;
    const rng = this.rng;
    const th = cfg.thrower;
    const o = this.pending;
    const D = this.defA;
    // When the defender starts reacting depends on whether they can see the thrower.
    this.defReact = throwReactionOf(D, this.def, this.T);
    const ds = Math.hypot(this.def.vx, this.def.vy);
    // Try several releases and curves in the actual (mean) wind; keep ones that
    // really arrive catchable at the target, then pick the one the defender
    // has the worst shot at.
    let best = null;
    for (const S0 of o.tab.candidates(o.d, o.Tf, 8)) {
      const S = o.tab.sims[S0.sim];
      for (const roll of [-0.2, 0, 0.2]) {
        const traj = this.aimedFlight(S, o.Cx, o.Cy, roll, this.wind, o.Tf);
        if (!traj.rel) continue;
        let worst = -Infinity;
        const tEnd = traj.tClose + 0.2;
        for (let i = 0; i < traj.length; i += 3) {
          const s = traj[i];
          if (s.t > tEnd) break;
          const hr = reachFor(D, s.z, ds);
          if (hr <= 0) continue;
          const td = timeToReach(this.def, D, s.x, s.y, this.defReact, hr);
          worst = Math.max(worst, s.t - td);
        }
        const late = Math.max(0, o.Lc - th.releaseDelay - traj.tClose); // disc beats the cutter
        const score = -worst - 0.05 * Math.abs(roll) - 2 * Math.max(0, traj.miss - 0.5) - 2 * late;
        if (!best || score > best.score) best = { roll, rel: traj.rel, score };
      }
    }
    // Execution error + gusts the thrower didn't account for.
    const w = cfg.weather;
    const sigma = (aimSigma(th, o.d) * (1 + 0.5 * w.rain) * (1 + 0.02 * w.windSpeed)) / th.skill;
    const rel = { ...best.rel };
    const angErr = (rng.gauss() * sigma) / o.d;
    const ca = Math.cos(angErr);
    const sa = Math.sin(angErr);
    const hx = rel.hx * ca - rel.hy * sa;
    const hy = rel.hx * sa + rel.hy * ca;
    rel.hx = hx;
    rel.hy = hy;
    rel.speed *= 1 + ((rng.gauss() * sigma) / o.d) * 0.6;
    const gustSd = (w.gust ?? 0.2) * w.windSpeed;
    const wind = { x: this.wind.x + rng.gauss() * gustSd, y: this.wind.y + rng.gauss() * gustSd };
    const samples = simulateDisc(rel, wind);
    this.disc = { samples, t0: this.t, roll: best.roll, target: { x: o.Cx, y: o.Cy } };
    this.attempted = { cut: false, def: false };
    this.down = { cut: false, def: false };
    this.tipped = false;
    this.cutTarget = null;
    this.phase = 'flight';
    this.throwInfo = { ...o, releasedAt: this.t, roll: best.roll };
  }

  // Earliest point on the disc's path the player can get to in time.
  // allOut = willing to jump or lay out for it; otherwise a routine catch.
  intercept(p, A, allOut) {
    const s0 = this.disc.samples;
    const tf = this.t - this.disc.t0;
    // Plan on a standing jump; a run-up is a bonus, not something to count on.
    const zMax = allOut ? maxReachZ(A, 0) - 0.05 : A.standZ;
    let best = null;
    let late = Infinity;
    for (let i = 0; i < s0.length; i += 2) {
      const s = s0[i];
      if (s.t < tf) continue;
      if (s.z > zMax || s.z < 0.15) continue;
      const hr = allOut ? reachFor(A, s.z, 0) : A.reach;
      const tt = timeToReach(p, A, s.x, s.y, 0, hr * 0.8);
      const slack = s.t - tf - tt;
      if (slack >= 0) return { x: s.x, y: s.y, slack };
      if (-slack < late) {
        late = -slack;
        best = { x: s.x, y: s.y, slack };
      }
    }
    return best || { x: s0[s0.length - 1].x, y: s0[s0.length - 1].y, slack: -1 };
  }

  flightMove() {
    const env = this.env;
    const dt = this.cfg.dt;
    const since = this.t - this.disc.t0;
    // Run through the catch point at full speed unless there is time to spare;
    // slowing to "arrive" would make a player late to a disc they could reach.
    const chase = (p, A, ic) => {
      if (ic.slack > 0.3) return steerArrive(p, ic.x, ic.y, A);
      const dx = ic.x - p.x;
      const dy = ic.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.3) return steerArrive(p, ic.x, ic.y, A);
      return steerVelocity(p, (dx / d) * A.vmax, (dy / d) * A.vmax);
    };
    const slide = (p) => {
      // on the ground after a layout
      p.vx *= 0.8;
      p.vy *= 0.8;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    };
    // cutter: take the routine catch if there is one, otherwise go all out
    let ax;
    let ay;
    if (this.down.cut) slide(this.cut);
    else {
      if (since >= this.cutA.reaction) {
        let ic = this.intercept(this.cut, this.cutA, false);
        this.cutMustBid = ic.slack < 0;
        if (this.cutMustBid) ic = this.intercept(this.cut, this.cutA, true);
        this.cutTarget = ic;
        [ax, ay] = chase(this.cut, this.cutA, ic);
      } else {
        const { leg } = legAt(this.plan.legs, this.t - this.plan.start);
        [ax, ay] = cutterAccel(this.cut, this.cutA, this.commitDir ? { dir: this.commitDir } : leg, env);
      }
      applyControl(this.cut, ax, ay, this.cutA, dt);
    }
    // defender: gets to the disc by any means
    if (this.down.def) slide(this.def);
    else {
      if (since >= this.defReact) {
        const ic = this.intercept(this.def, this.defA, true);
        this.defTarget = ic;
        [ax, ay] = chase(this.def, this.defA, ic);
      } else {
        const per = this.hist[this.hist.length - 1 - this.lag] || this.hist[0];
        const d = defenderAccel(this.def, this.defA, per, env, this.strat);
        ax = d.ax;
        ay = d.ay;
      }
      applyControl(this.def, ax, ay, this.defA, dt);
    }
  }

  discNow() {
    if (!this.disc) return null;
    return sampleAt(this.disc.samples, this.t - this.disc.t0);
  }

  // Who can make a play on the disc. The disc covers up to a metre per step, so
  // its path since the last step is checked in slices; otherwise it would skip
  // straight past a player's reach.
  resolveDisc() {
    const dt = this.cfg.dt;
    const samples = this.disc.samples;
    const last = samples[samples.length - 1];
    const t1 = this.t - this.disc.t0;
    const t0 = Math.max(0, t1 - dt);
    const w = this.cfg.weather;
    const players = [
      ['def', this.def, this.defA, this.defReact],
      ['cut', this.cut, this.cutA, this.cutA.reaction],
    ];
    const N = 8;
    for (let j = 1; j <= N && !this.outcome; j++) {
      const f = j / N;
      const ts = t0 + (t1 - t0) * f;
      if (ts > last.t) break;
      const s = sampleAt(samples, ts);
      const spd = Math.hypot(s.vx, s.vy, s.vz);
      const tries = [];
      let defDist = Infinity;
      for (const [who, p, A, react] of players) {
        const px = this.prev[who].x + (p.x - this.prev[who].x) * f;
        const py = this.prev[who].y + (p.y - this.prev[who].y) * f;
        const h = Math.hypot(s.x - px, s.y - py);
        if (who === 'def') defDist = h;
        if (this.attempted[who] || this.down[who] || ts < react) continue;
        const sp = Math.hypot(p.vx, p.vy);
        const closing = h > 1e-6 ? (p.vx * (s.x - px) + p.vy * (s.y - py)) / h : 0;
        const e = effort(A, h, s.z, sp, closing);
        if (!e) continue;
        // The cutter takes a routine catch when one is coming; they only jump or
        // lay out if there won't be one, or the defender is about to get there.
        if (who === 'cut' && e.kind !== 'stand' && !this.cutMustBid) {
          const threat = defDist < 1.8 && s.z <= maxReachZ(this.defA, 4) + 0.1 && !this.down.def && !this.attempted.def;
          if (!threat) continue;
        }
        tries.push({ who, A, p, e, pri: e.q * (1.2 - h / (A.reach + A.layout)) });
      }
      if (!tries.length) continue;
      // Both there at once: the one with the better position on the disc plays it first.
      tries.sort((a, b) => b.pri - a.pri);
      const contested = tries.length > 1;
      for (const tr of tries) {
        this.attempted[tr.who] = true;
        if (tr.e.kind === 'layout') this.down[tr.who] = true;
        if (tr.who === 'def') {
          const pb = tr.A.block * tr.e.q * (1 - 0.012 * Math.max(0, spd - 12)) * (contested && tries[0].who !== 'def' ? 0.5 : 1);
          if (this.rng() < pb) return this.finish('block', s, tr.e.kind);
          if (this.rng() < 0.4) this.tipped = true; // got a finger on it
        } else {
          const pc = tr.A.catch * tr.e.q * (1 - 0.15 * w.rain) * (1 - 0.01 * Math.max(0, spd - 14)) * (this.tipped ? 0.45 : 1) * (contested ? 0.85 : 1);
          if (this.rng() < pc) {
            const inb = s.x >= 0 && s.x <= FIELD.width && s.y <= FIELD.length;
            return this.finish(inb ? 'complete' : 'out', s, tr.e.kind);
          }
          return this.finish('drop', s, tr.e.kind);
        }
      }
    }
    if (!this.outcome && t1 >= last.t) this.finish('incomplete', last);
  }

  finish(type, at, how) {
    const o = this.throwInfo;
    this.phase = 'done';
    this.outcome = {
      type,
      how: how || null, // stand / jump / layout
      t: this.t,
      at: at ? { x: at.x, y: at.y } : null,
      thrown: !!o,
      tThrow: o ? o.releasedAt : null,
      depth: o ? (o.Cy < this.T.y + this.cfg.cutterStart.depth ? 'under' : 'deep') : null,
      target: o ? { x: o.Cx, y: o.Cy } : null,
      pEst: o ? o.p : null,
      gain: type === 'complete' ? at.y - this.T.y : 0,
      // Chance the possession scores after this play (negative = the other team's chance).
      value:
        type === 'complete'
          ? possessionValue(this.cfg, at.y)
          : -opponentValue(this.cfg, type === 'stall' ? this.T.y : at ? at.y : this.T.y),
      roll: o ? o.roll : null,
      turn: o ? o.turn : null,
    };
  }
}
