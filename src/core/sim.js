import { FIELD, resolveDefense, windVector, defaultAttrs, possessionValue, opponentValue, aimSigma } from './config.js';
import { makeRng } from './rng.js';
import { applyControl, resolveCollisions, steerArrive, steerVelocity, timeToReach, avoidSidelines, avoidObstacles } from './physics.js';
import { bestThrow, throwerAccepts } from './evaluate.js';
import { simulateDisc, sampleAt, RELEASE_Z } from './flight.js';
import { effort, maxReachZ, reachFor, throwReactionOf, approach, airLift, AIR_TIME, BLOCK_EXTRA, stackReach, overShoulder, SHOULDER } from './contest.js';
import { defenderAccel, cutterAccel, PLANS, legAt, remainingLegs, stanceSpot, STUTTER } from './agents.js';
import { solveThrow } from './aim.js';

const WHO = ['cut', 'def'];
const PICK_R = 0.66;
const DIVE_AIR = 0.3; // a dive's time off the ground, s
const SLIDE = 9; // how fast a diver slows sliding along the ground, m/s^2
const STACK_REACT = 0.12; // stack defenders face the thrower and react fast, s
// Disc reading. A player's guess at where the disc comes down is off by (1 - read) times: part straight-line
// extrapolation of the disc's current velocity (missing its curve and slowdown), plus a random misjudgement
// that grows with how far the disc still has to go. Both shrink to nothing as it comes down.
const READ_NAIVE = 0.5;
const READ_SD = 0.08; // misjudgement sd per metre still to go, for read = 0
// Release speed error, as a share of the aim error over the distance. At 1.0 a
// huck's landing spreads about as much in distance as across (it was 0.6, which
// made hucks fail far too rarely: the cutter runs down sideways misses).
const SPEED_ERR = 1.0;
// Choosing among releases, the AI thrower counts each metre the disc arrives
// above HIGH_Z (where the cutter would have to jump) as this many seconds of
// margin over the defender lost.
const HIGH_Z = 1.9;
const HIGH_PEN = 1.0;

export class Sim {
  constructor(cfg, tables) {
    this.cfg = cfg;
    this.tables = tables;
    this.reset();
  }

  reset() {
    const cfg = this.cfg;
    const rng = (this.rng = makeRng(cfg.seed));
    this.control = { cutter: 'ai', defender: 'ai', thrower: 'ai', ...(cfg.control || {}) };
    this.T = { x: FIELD.width / 2, y: FIELD.length / 2 };
    this.obstacles = [];
    for (let i = 0; i < cfg.stack.count; i++) {
      this.obstacles.push({ x: this.T.x, y: this.T.y + cfg.stack.firstDepth + i * cfg.stack.spacing });
    }
    this.stackDefs = cfg.stack.defenders
      ? this.obstacles.map((o) => ({ x: o.x + cfg.openSide * cfg.stack.defOpen, y: o.y - cfg.stack.defUnder }))
      : [];
    // everyone standing still, for running into
    this.bodies = [...this.obstacles, ...this.stackDefs];
    this.stackDefA = defaultAttrs('defender');
    this.cutA = { ...cfg.cutter };
    this.defA = { ...cfg.defender, reaction: Math.max(0.08, cfg.defender.reaction + rng.gauss() * 0.02) };
    this.strat = resolveDefense(cfg.defense);
    // What the cutter believes about the defender.
    this.model = cfg.cutterReadsDefender
      ? { attrs: this.defA, strat: this.strat }
      : { attrs: defaultAttrs('defender'), strat: resolveDefense({ preset: 'denyBoth' }) };

    // A user-placed start is used exactly; the default start gets a little jitter.
    const jit = cfg.exactStart ? 0 : 1;
    const cx = this.T.x + cfg.cutterStart.lateral * cfg.openSide + rng.gauss() * 0.25 * jit;
    const cy = this.T.y + cfg.cutterStart.depth + rng.gauss() * 0.25 * jit;
    this.cut = { x: cx, y: cy, vx: 0, vy: 0 };
    const s0 = stanceSpot(this.T, cfg.openSide, cx, cy, this.strat);
    this.def = { x: s0.x + rng.gauss() * 0.15 * jit, y: s0.y + rng.gauss() * 0.15 * jit, vx: 0, vy: 0, engaged: false };
    this.lag = Math.max(1, Math.round(this.defA.reaction / cfg.dt));
    this.modelLag = Math.max(1, Math.round(this.model.attrs.reaction / cfg.dt));
    this.H = Math.max(this.lag, this.modelLag) + 2;
    this.hist = Array.from({ length: this.H }, () => ({ x: cx, y: cy, vx: 0, vy: 0, fake: false }));
    this.t = 0;
    this.k = 0;
    this.phase = 'cut';
    this.plan = this.control.cutter === 'ai' ? null : { legs: [{ dir: null, dur: Infinity }], start: 0, score: 0 };
    this.planPaths = [];
    this.lastBest = null;
    this.pending = null;
    this.disc = null;
    this.outcome = null;
    this.trail = { cut: [], def: [] };
    this.runDirs = [];
    this.defTarget = s0;
    this.wind = windVector(cfg.weather);
    // The AI thrower is right-handed and throws the open side's throw: a
    // forehand (spin -1) when the open side is to the right, else a backhand.
    this.aiSpin = cfg.openSide > 0 ? -1 : 1;
    // Body state: in the air after a jump, on the ground after a layout.
    this.air = { cut: null, def: null };
    this.down = { cut: false, def: false };
    this.downAt = { cut: 0, def: 0 };
    this.dive = { cut: null, def: null };
    this.stride = { cut: 0, def: 0 };
    this.acc = { cut: [0, 0], def: [0, 0] };
    this.attempted = { cut: false, def: false };
    this.cutFake = false;
    this.stutterUntil = -1;
    this.stutterDir = null;
    this.routeIdx = 0;
    this.routeDir = null;
    this.routePace = 1;
    this.waitUntil = -1;
    this.reads = { cut: null, def: null };
    // Input from a person playing one of the players (see setInput).
    this.input = { pad: [0, 0], jump: 0, dive: 0, stutter: 0 };
    this.seen = { jump: 0, dive: 0, stutter: 0 };
  }

  get env() {
    return { cfg: this.cfg, tables: this.tables, T: this.T, obstacles: this.bodies, stackDefs: this.stackDefs, openSide: this.cfg.openSide };
  }

  get stall() {
    return Math.min(this.cfg.stallMax, this.t);
  }

  attrs(who) {
    return who === 'cut' ? this.cutA : this.defA;
  }

  isPad(who) {
    return (who === 'cut' ? this.control.cutter : this.control.defender) === 'pad';
  }

  // pad: [x, y] direction (|pad| <= 1, +y = downfield). jump/dive/stutter are
  // press counters: each new press triggers the move once.
  setInput(inp) {
    Object.assign(this.input, inp);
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
      // Dragging the defender into the stack gets a pick called: play is
      // replayed, so the run achieved nothing.
      if (env.obstacles.some((o) => Math.hypot(def.x - o.x, def.y - o.y) < PICK_R)) {
        score = maxEv === -Infinity ? -1 : maxEv - 1;
        break;
      }
      resolveCollisions(env.obstacles, cut, def);
      hist.push({ x: cut.x, y: cut.y, vx: cut.vx, vy: cut.vy, fake: !!leg.stutter });
      if (hist.length > this.H + 2) hist.shift();
      if (record && k % 2 === 0) {
        path.push({ x: cut.x, y: cut.y });
        dpath.push({ x: def.x, y: def.y });
      }
      if (k % every === 0 && score === null) {
        const best = bestThrow(env, cut, def);
        if (best) {
          // The cutter plays to the thrower's taste (huck appetite), so it
          // scores a run by the thrower's preference, not only its value.
          if (throwerAccepts(env, best, this.t + t)) {
            score = best.pref - 0.02 * t;
            if (!record) break;
          }
          if (best.pref > maxEv) maxEv = best.pref;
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

  // ---- moving players ----------------------------------------------------
  // In the air or on the ground: no steering. Returns true if so.
  bodyBusy(who) {
    const p = this[who];
    const dt = this.cfg.dt;
    const air = this.air[who];
    if (air) {
      if (this.t - air.t0 < AIR_TIME) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        return true;
      }
      this.air[who] = null;
    }
    if (this.down[who]) {
      // A dive: launched off the ground in the direction of the dive, then
      // landing and sliding to a stop.
      const age = this.t - this.downAt[who];
      const v = Math.hypot(p.vx, p.vy);
      const k = age < DIVE_AIR ? 0.995 : v > 1e-6 ? Math.max(0, v - SLIDE * dt) / v : 0;
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // a person playing gets back up; the AI's play is over once it has laid out
      if (this.isPad(who) && age > 1.2) {
        this.down[who] = false;
        this.dive[who] = null;
      }
      return true;
    }
    return false;
  }

  // Next leg of a drawn route: run to each point in turn at that point's pace.
  // A wait point: slow down into it and stand there; a stutter point: stutter
  // step on arrival. After the last point, carry on the same way.
  routeLeg() {
    const R = this.cfg.route || [];
    const c = this.cut;
    const A = this.cutA;
    if (this.t < this.stutterUntil) return { dir: this.stutterDir, stutter: true };
    if (this.t < this.waitUntil) return { dir: null };
    while (this.routeIdx < R.length) {
      const w = R[this.routeIdx];
      const dx = w.x - c.x;
      const dy = w.y - c.y;
      const d = Math.hypot(dx, dy);
      const wait = w.wait > 0;
      const passed = d < (wait ? 1.5 : 3) && c.vx * dx + c.vy * dy < 0; // overshot it on a sharp turn
      if (d < (wait ? 0.5 : 1.2) || passed) {
        this.routeIdx++;
        if (wait) {
          this.waitUntil = this.t + w.wait;
          return { dir: null };
        }
        if (w.stutter) {
          const s = Math.hypot(c.vx, c.vy);
          this.stutterDir = s > 0.5 ? [c.vx / s, c.vy / s] : this.routeDir;
          this.stutterUntil = this.t + STUTTER;
          return { dir: this.stutterDir, stutter: true };
        }
        continue;
      }
      this.routeDir = [dx / d, dy / d];
      this.routePace = w.pace ?? 1;
      let pace = this.routePace;
      // coming into a wait point: no faster than lets them stop on it
      if (wait) pace = Math.min(pace, Math.max(0.15, Math.sqrt(2 * A.aBrake * 0.7 * Math.max(0, d - 0.3)) / A.vmax));
      return { dir: this.routeDir, pace };
    }
    return { dir: this.routeDir, pace: this.routePace };
  }

  // A person steering with the pad.
  padMove(who) {
    const p = this[who];
    const A = this.attrs(who);
    let [ix, iy] = this.input.pad;
    const m = Math.hypot(ix, iy);
    if (m > 1) {
      ix /= m;
      iy /= m;
    }
    let vx = ix * A.vmax;
    let vy = iy * A.vmax;
    if (who === 'cut' && this.t < this.stutterUntil) {
      vx = this.stutterDir[0] * 0.35 * A.vmax;
      vy = this.stutterDir[1] * 0.35 * A.vmax;
    }
    let [ax, ay] = steerVelocity(p, vx, vy, 0.1);
    [ax, ay] = avoidSidelines(p, ax, ay);
    applyControl(p, ax, ay, A, this.cfg.dt);
  }

  moveCutter() {
    this.cutFake = false;
    if (this.bodyBusy('cut')) return;
    const mode = this.control.cutter;
    if (mode === 'pad') {
      this.padMove('cut');
      this.cutFake = this.t < this.stutterUntil;
      return;
    }
    let leg;
    if (mode === 'route') leg = this.routeLeg();
    else ({ leg } = legAt(this.plan.legs, this.t - this.plan.start));
    // Once the thrower is winding up, the AI cutter keeps running the line the
    // throw is being led to.
    if (mode === 'ai' && this.phase !== 'cut' && this.commitDir) leg = { dir: this.commitDir };
    this.cutFake = !!leg.stutter;
    const [ax, ay] = cutterAccel(this.cut, this.cutA, leg, this.env);
    applyControl(this.cut, ax, ay, this.cutA, this.cfg.dt);
  }

  moveDefender() {
    if (this.bodyBusy('def')) return;
    if (this.isPad('def')) return this.padMove('def');
    const per = this.hist[this.hist.length - 1 - this.lag] || this.hist[0];
    const d = defenderAccel(this.def, this.defA, per, this.env, this.strat);
    this.defTarget = { x: d.tx, y: d.ty };
    applyControl(this.def, d.ax, d.ay, this.defA, this.cfg.dt);
  }

  // Button presses from a person playing.
  takeInput() {
    const inp = this.input;
    for (const who of WHO) {
      if (!this.isPad(who)) continue;
      const p = this[who];
      const A = this.attrs(who);
      const s = Math.hypot(p.vx, p.vy);
      const onFeet = !this.air[who] && !this.down[who];
      if (inp.jump > this.seen.jump && onFeet) {
        // Speed toward the disc (or just speed, before the throw) sets how good the jump is.
        const d = this.discNow();
        let closing = s;
        if (d) {
          const h = Math.hypot(d.x - p.x, d.y - p.y) || 1;
          closing = (p.vx * (d.x - p.x) + p.vy * (d.y - p.y)) / h;
        }
        this.air[who] = { t0: this.t, peak: A.jump * approach(closing) };
        p.vx *= 0.9;
        p.vy *= 0.9;
      }
      if (inp.dive > this.seen.dive && onFeet) {
        // Dive the way the stick is pushed; with the stick centred, the way
        // you're running (or downfield from a standstill).
        const pm = Math.hypot(inp.pad[0], inp.pad[1]);
        const [ux, uy] = pm > 0.2 ? inp.pad : s > 0.5 ? [p.vx, p.vy] : [0, 1];
        this.startDive(who, ux, uy);
      }
      if (who === 'cut' && inp.stutter > this.seen.stutter && onFeet) {
        this.stutterDir = s > 0.5 ? [p.vx / s, p.vy / s] : [0, 1];
        this.stutterUntil = this.t + STUTTER;
      }
    }
    this.seen = { jump: inp.jump, dive: inp.dive, stutter: inp.stutter };
  }

  // ---- main step ---------------------------------------------------------
  step() {
    if (this.outcome) return;
    const cfg = this.cfg;
    const dt = cfg.dt;
    const env = this.env;
    this.prev = { cut: { x: this.cut.x, y: this.cut.y }, def: { x: this.def.x, y: this.def.y } };
    const v0 = { cut: [this.cut.vx, this.cut.vy], def: [this.def.vx, this.def.vy] };
    let wCut = 0.5; // the cutter's share of any shove between the two players
    this.takeInput();

    if (this.phase === 'cut' || this.phase === 'windup') {
      if (this.control.cutter === 'ai' && this.phase === 'cut' && this.k % Math.max(1, Math.round(cfg.planner.replanEvery / dt)) === 0) this.replan();
      this.moveCutter();
      this.moveDefender();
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
    // A defender who runs into a stack player (or a stack defender) before the
    // throw has been picked: play stops. Once the disc is in the air the pass
    // stands, so in flight the collision just costs the defender time.
    for (const o of this.phase === 'flight' ? [] : this.bodies) {
      if (Math.hypot(this.def.x - o.x, this.def.y - o.y) < PICK_R) {
        resolveCollisions(this.bodies, this.cut, this.def, wCut);
        this.t += dt;
        this.k++;
        return this.finish('pick', { x: o.x, y: o.y });
      }
    }
    resolveCollisions(this.bodies, this.cut, this.def, wCut);
    for (const who of WHO) {
      const p = this[who];
      this.acc[who] = [(p.vx - v0[who][0]) / dt, (p.vy - v0[who][1]) / dt];
      this.stride[who] += Math.hypot(p.x - this.prev[who].x, p.y - this.prev[who].y);
    }
    this.hist.push({ x: this.cut.x, y: this.cut.y, vx: this.cut.vx, vy: this.cut.vy, fake: this.cutFake });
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
      if (this.control.thrower === 'ai' && throwerAccepts(env, best, this.t)) {
        this.pending = { ...best, decidedAt: this.t, turn: this.turnSoFar() };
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

  // Biggest change of running direction so far (a set-up move), in degrees.
  turnSoFar() {
    let turn = 0;
    const last = this.runDirs[this.runDirs.length - 1];
    if (last) for (const d of this.runDirs) turn = Math.max(turn, Math.acos(Math.max(-1, Math.min(1, d[0] * last[0] + d[1] * last[1]))));
    return (turn * 180) / Math.PI;
  }

  // ---- a throw the user shapes ------------------------------------------------
  // target {x, y}; type 'bh' | 'fh' | 'inv' (hammer / scoober; `inverted: true`
  // also means that); then either bend (m, + = path bows right) or tilt
  // (degrees of hyzer, - = inside-out; used when given).
  userThrow({ x, y, bend = 0, tilt = null, type = null, inverted = false }) {
    if (this.phase !== 'cut' || this.outcome) return false;
    type = type || (inverted ? 'inv' : 'bh');
    inverted = type === 'inv';
    const sol = solveThrow(this.T, { x, y }, { type, bend, tilt }, this.wind, this.cfg.thrower.power);
    if (!sol) return false;
    const d = Math.hypot(x - this.T.x, y - this.T.y);
    this.pending = { Cx: x, Cy: y, d, user: true, sol, inverted, type, bend, tilt, p: null, gain: y - this.T.y, Tf: sol.tArrive, Lc: 0, decidedAt: this.t, turn: this.turnSoFar() };
    this.releaseAt = this.t + this.cfg.thrower.releaseDelay;
    this.phase = 'windup';
    return true;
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
      const rel = { x: T.x, y: T.y, z: RELEASE_Z, speed, hx: (ax - T.x) / hd, hy: (ay - T.y) / hd, elev: S.elev, pitch: S.pitch, roll, spin: this.aiSpin };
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
      speed = Math.min(Math.max(speed, S.v * 0.7), S.v * 1.4, this.cfg.thrower.power);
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
    let best = null;
    if (o.user) {
      best = { roll: o.sol.roll, rel: o.sol.rel };
    } else {
      // Try several releases and curves in the actual (mean) wind; keep ones that
      // really arrive catchable at the target, then pick the one the defender
      // has the worst shot at.
      for (const S0 of o.tab.candidates(o.d, o.Tf, 8)) {
        const S = o.tab.sims[S0.sim];
        // the table's release roll is for a clockwise spin; mirror it for a forehand
        const r0 = (S.roll || 0) * this.aiSpin;
        for (const dr of [-0.2, 0, 0.2]) {
          const roll = r0 + dr;
          const traj = this.aimedFlight(S, o.Cx, o.Cy, roll, this.wind, o.Tf);
          if (!traj.rel) continue;
          let worst = -Infinity;
          const tEnd = traj.tClose + 0.2;
          for (let i = 0; i < traj.length; i += 3) {
            const s = traj[i];
            if (s.t > tEnd) break;
            const hr = reachFor(D, s.z, ds);
            if (hr <= 0) continue;
            // The defender doesn't stand and wait: until they react they keep
            // running with the cutter, so they can be under the disc without turning.
            const dd = Math.hypot(s.x - (this.def.x + this.def.vx * s.t), s.y - (this.def.y + this.def.vy * s.t));
            const td = Math.min(timeToReach(this.def, D, s.x, s.y, this.defReact, hr), s.t + Math.max(0, dd - hr) / D.vmax);
            worst = Math.max(worst, s.t - td);
          }
          const late = Math.max(0, o.Lc - th.releaseDelay - traj.tClose); // disc beats the cutter
          // Put it where the cutter can catch it without jumping.
          const zc = sampleAt(traj, traj.tClose).z;
          const score = -HIGH_PEN * Math.max(0, zc - HIGH_Z) - worst - 0.05 * Math.abs(dr) - 2 * Math.max(0, traj.miss - 0.5) - 2 * late - 4 * this.stackThreat(traj, tEnd);
          if (!best || score > best.score) best = { roll, rel: traj.rel, score };
        }
      }
    }
    // Execution error + gusts the thrower didn't account for. Upside-down throws
    // are harder to place, and the bend itself comes out a little off.
    const w = cfg.weather;
    const inv = o.user && o.inverted ? 1.4 : 1;
    const sigma = (aimSigma(th, o.d) * inv * (1 + 0.5 * w.rain) * (1 + 0.02 * w.windSpeed)) / th.skill;
    const rel = { ...best.rel };
    const angErr = (rng.gauss() * sigma) / o.d;
    const ca = Math.cos(angErr);
    const sa = Math.sin(angErr);
    const hx = rel.hx * ca - rel.hy * sa;
    const hy = rel.hx * sa + rel.hy * ca;
    rel.hx = hx;
    rel.hy = hy;
    // Distance is as hard to control as direction (overthrows are how hucks fail).
    rel.speed *= 1 + ((rng.gauss() * sigma) / o.d) * SPEED_ERR;
    if (o.user) rel.roll += (rng.gauss() * 0.06 * inv) / th.skill;
    const gustSd = (w.gust ?? 0.2) * w.windSpeed;
    const wind = { x: this.wind.x + rng.gauss() * gustSd, y: this.wind.y + rng.gauss() * gustSd };
    const samples = simulateDisc(rel, wind);
    this.disc = { samples, t0: this.t, roll: rel.roll, inverted: !!rel.inverted, target: { x: o.Cx, y: o.Cy } };
    this.attempted = { cut: false, def: false };
    this.stackTried = this.stackDefs.map(() => false);
    // How well each player times a jump: take-off early (+) or late (-), s.
    this.jumpErr = { cut: rng.gauss() * (1 - this.cutA.timing) * 0.15, def: rng.gauss() * (1 - this.defA.timing) * 0.15 };
    // Each player's misjudgement of this throw (see readOf).
    this.readErr = { cut: [rng.gauss(), rng.gauss()], def: [rng.gauss(), rng.gauss()] };
    this.reads = { cut: null, def: null };
    this.tipped = false;
    this.cutTarget = null;
    this.defIc = null;
    this.phase = 'flight';
    this.throwInfo = { ...o, releasedAt: this.t, roll: best.roll };
  }

  // How close a flight comes to being within a stack defender's reach
  // (0 = clear of all of them, 1 = right through one).
  stackThreat(traj, tEnd) {
    if (!this.stackDefs.length) return 0;
    const A = this.stackDefA;
    let worst = 0;
    for (const s of traj) {
      if (s.t > tEnd) break;
      const R = stackReach(A, s.z);
      if (R <= 0) continue;
      for (const q of this.stackDefs) {
        const h = Math.hypot(s.x - q.x, s.y - q.y);
        worst = Math.max(worst, Math.min(1, Math.max(0, (R + 0.6 - h) / 0.6)));
      }
    }
    return worst;
  }

  // Speed a player runs into a jump. Good jumpers gather and attack the disc at
  // 2.5 to 5 m/s; poor timers arrive and stand.
  runIn(A) {
    return 3.5 * Math.min(1, Math.max(0.15, A.timing / 0.7));
  }

  // Earliest point on the disc's path the player can get to in time.
  // allOut = willing to jump or lay out for it; otherwise a routine catch.
  // Returns {x, y, z, t (disc time there), slack}.
  // The path is the one the player believes in: the true one bent toward their
  // misread `off` ({ox, oy}, see readOf). They see where the disc is now, so the
  // bend is nothing at the present and all of `off` at the landing: a misread is
  // about where it is going, not where it is.
  // shy = a defender to keep away from: take the earliest point they can't get
  // to first, if there is one, rather than meeting the disc where they can.
  intercept(p, A, allOut, extra = 0, off = null, shy = null) {
    const s0 = this.disc.samples;
    const tf = this.t - this.disc.t0;
    const zMax = (allOut ? A.standZ + A.jump * approach(this.runIn(A)) - 0.03 : A.standZ) + extra;
    const ox = off ? off.ox : 0;
    const oy = off ? off.oy : 0;
    const tL = s0[s0.length - 1].t;
    const ahead = Math.max(1e-3, tL - tf);
    let best = null;
    let late = Infinity;
    let first = null;
    for (let i = 0; i < s0.length; i += 2) {
      const s = s0[i];
      if (s.t < tf) continue;
      if (s.z > zMax || s.z < 0.15) continue;
      const w = Math.min(1, (s.t - tf) / ahead);
      const x = s.x + ox * w;
      const y = s.y + oy * w;
      const hr = allOut ? reachFor(A, s.z - extra, this.runIn(A)) : A.reach;
      const tt = timeToReach(p, A, x, y, 0, hr * 0.8);
      const slack = s.t - tf - tt;
      if (slack >= 0) {
        const pt = { x, y, z: s.z, t: s.t, slack };
        if (!shy) return pt;
        const D = this.defA;
        const hd = reachFor(D, s.z - BLOCK_EXTRA, this.runIn(D));
        // how late the defender is to this point (> 0: the disc is gone first)
        const m = (hd <= 0 ? Infinity : timeToReach(shy, D, x, y, 0, hd * 0.8)) - (s.t - tf);
        if (m > 0.15) return pt;
        if (!first || m > first.m) first = { ...pt, m };
        continue;
      }
      if (first) continue;
      if (-slack < late) {
        late = -slack;
        best = { x, y, z: s.z, t: s.t, slack };
      }
    }
    if (first) return first;
    const L = s0[s0.length - 1];
    return best || { x: L.x + ox, y: L.y + oy, z: 0, t: L.t, slack: -1 };
  }

  // Where a player thinks the disc will come down, right now: {x, y} of the
  // guess, {ox, oy} its error, r how unsure they are (m). See READ_NAIVE.
  readOf(who) {
    const A = this.attrs(who);
    const S = this.disc.samples;
    const L = S[S.length - 1];
    const tf = Math.min(this.t - this.disc.t0, L.t);
    const rem = L.t - tf;
    const s = sampleAt(S, tf);
    const poor = 1 - Math.min(1, Math.max(0, A.read ?? 1));
    const sd = READ_SD * Math.hypot(L.x - s.x, L.y - s.y);
    const e = this.readErr[who];
    const ox = poor * (READ_NAIVE * (s.x + s.vx * rem - L.x) + e[0] * sd);
    const oy = poor * (READ_NAIVE * (s.y + s.vy * rem - L.y) + e[1] * sd);
    return { x: L.x + ox, y: L.y + oy, ox, oy, r: 0.4 + 2 * poor * sd };
  }

  // Get to the disc: run through the catch point at full speed unless there's
  // time to spare; for a disc above standing reach, gather and time the jump.
  goFor(who, ic) {
    const p = this[who];
    const A = this.attrs(who);
    const since = this.t - this.disc.t0;
    const extra = who === 'def' ? BLOCK_EXTRA : 0;
    const dx = ic.x - p.x;
    const dy = ic.y - p.y;
    const dist = Math.hypot(dx, dy);
    const tLeft = ic.t - since;
    const speed = Math.hypot(p.vx, p.vy);
    if (ic.z > A.standZ + extra && !this.attempted[who]) {
      // Take off so the top of the jump meets the disc.
      if (tLeft <= AIR_TIME / 2 + this.jumpErr[who] && dist <= A.reach * 0.85 + speed * tLeft + 0.3) {
        const closing = dist > 1e-6 ? (p.vx * dx + p.vy * dy) / dist : 0;
        this.air[who] = { t0: this.t, peak: A.jump * approach(closing) };
        p.vx *= 0.9;
        p.vy *= 0.9;
        this.bodyBusy(who);
        return;
      }
      const vIn = this.runIn(A);
      const dWant = vIn * Math.max(0, tLeft - AIR_TIME / 2) + 0.6;
      let a;
      if (dist > dWant + 0.2) {
        // need to get closer: as fast as needed, at least the run-in speed
        const need = Math.min(A.vmax, Math.max(vIn, (dist - 0.6) / Math.max(0.05, tLeft - AIR_TIME / 2)));
        a = steerVelocity(p, (dx / dist) * need, (dy / dist) * need);
      } else if (dist > 1e-6) {
        // early: hang back so there's room to run into the jump
        const gx = ic.x - (dx / dist) * dWant;
        const gy = ic.y - (dy / dist) * dWant;
        a = tLeft - AIR_TIME / 2 < dist / Math.max(vIn, 0.5) ? steerVelocity(p, (dx / dist) * vIn, (dy / dist) * vIn) : steerArrive(p, gx, gy, A);
      } else a = steerVelocity(p, 0, 0);
      a = avoidObstacles(p, this.bodies, a[0], a[1], who === 'def' ? 2.5 : 1);
      applyControl(p, a[0], a[1], A, this.cfg.dt);
      return;
    }
    let a;
    if (ic.slack > 0.3 || dist < 0.3) a = steerArrive(p, ic.x, ic.y, A);
    else a = steerVelocity(p, (dx / dist) * A.vmax, (dy / dist) * A.vmax);
    a = avoidObstacles(p, this.bodies, a[0], a[1], who === 'def' ? 2.5 : 1);
    applyControl(p, a[0], a[1], A, this.cfg.dt);
  }

  flightMove() {
    const since = this.t - this.disc.t0;
    // Each AI player's current read of the disc, once they've reacted to the throw.
    // A person playing reads the disc for themselves.
    this.reads = {
      cut: !this.isPad('cut') && since >= this.cutA.reaction ? this.readOf('cut') : null,
      def: !this.isPad('def') && since >= this.defReact ? this.readOf('def') : null,
    };
    // defender first: the cutter reacts to whether the defender will get there first
    if (!this.bodyBusy('def')) {
      if (this.isPad('def')) this.padMove('def');
      else if (since >= this.defReact) {
        const ic = this.intercept(this.def, this.defA, true, BLOCK_EXTRA, this.reads.def);
        this.defIc = ic;
        this.defTarget = ic;
        this.goFor('def', ic);
      } else {
        const per = this.hist[this.hist.length - 1 - this.lag] || this.hist[0];
        const d = defenderAccel(this.def, this.defA, per, this.env, this.strat);
        applyControl(this.def, d.ax, d.ay, this.defA, this.cfg.dt);
      }
    }
    if (this.isPad('cut') || since < this.cutA.reaction || this.air.cut || this.down.cut) {
      this.moveCutter();
      return;
    }
    // cutter: take the routine catch if there is one, unless the defender will
    // get there first with a good chance of the D; otherwise attack the disc at
    // its earliest point. A long shot by the defender (a jump at a disc coming
    // over their shoulder) isn't worth giving up a clear catch for.
    const off = this.reads.cut;
    const shy = this.down.def || this.attempted.def ? null : this.def;
    let ic = this.intercept(this.cut, this.cutA, false, 0, off, shy);
    const dIc = this.defIc;
    const beaten = dIc && !this.attempted.def && !this.down.def && dIc.slack >= -0.05 && dIc.t < ic.t - 0.05 && this.defChance(dIc) >= 0.5;
    this.cutMustBid = ic.slack < 0 || beaten;
    if (this.cutMustBid) ic = this.intercept(this.cut, this.cutA, true, 0, off, beaten ? null : shy);
    this.cutTarget = ic;
    this.goFor('cut', ic);
  }

  // How likely the defender's play at their intercept point is to knock the
  // disc down, as the cutter judges it (the same rules as resolveDisc).
  defChance(ic) {
    const D = this.defA;
    const s = sampleAt(this.disc.samples, ic.t);
    if (ic.z <= D.standZ + BLOCK_EXTRA) return D.block;
    const frac = Math.min(1, Math.max(0, (ic.z - D.standZ) / D.jump));
    return D.block * (0.95 - 0.2 * frac) * (1 - SHOULDER * overShoulder(this.def, D, s.vx, s.vy));
  }

  discNow() {
    if (!this.disc) return null;
    return sampleAt(this.disc.samples, this.t - this.disc.t0);
  }

  // Who can make a play on the disc. The disc covers up to a metre per step, so
  // its path since the last step is checked in slices; otherwise it would skip
  // straight past a player's reach.
  // Can a player at (px, py) moving at p's velocity reach the disc below their
  // standing reach within the next 0.6 s, without slowing down?
  laterCatch(ts, px, py, p, A) {
    const samples = this.disc.samples;
    for (let dtA = 0.1; dtA <= 0.6 + 1e-9; dtA += 0.05) {
      const q = sampleAt(samples, ts + dtA);
      if (q.t < ts + dtA - 1e-6) return false; // landed
      if (q.z > A.standZ - 0.1 || q.z < 0.3) continue;
      if (Math.hypot(q.x - (px + p.vx * dtA), q.y - (py + p.vy * dtA)) <= 0.8 * A.reach) return true;
    }
    return false;
  }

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
      const tSim = this.disc.t0 + ts;
      const s = sampleAt(samples, ts);
      const spd = Math.hypot(s.vx, s.vy, s.vz);
      // A stack defender the disc passes within reach of gets a hand to it.
      if (ts > STACK_REACT) {
        for (let i = 0; i < this.stackDefs.length; i++) {
          if (this.stackTried[i]) continue;
          const q = this.stackDefs[i];
          const h = Math.hypot(s.x - q.x, s.y - q.y);
          const R = stackReach(this.stackDefA, s.z);
          if (R <= 0 || h > R) continue;
          this.stackTried[i] = true;
          const jump = s.z > this.stackDefA.standZ + BLOCK_EXTRA;
          const pb = 0.8 * this.stackDefA.block * (jump ? 0.85 : 1) * (1 - 0.012 * Math.max(0, spd - 12));
          if (this.rng() < pb) return this.finish('block', s, jump ? 'jump' : 'stand', 'stack');
          if (this.rng() < 0.4) this.tipped = true;
        }
      }
      const tries = [];
      let defDist = Infinity;
      for (const [who, p, A, react] of players) {
        const px = this.prev[who].x + (p.x - this.prev[who].x) * f;
        const py = this.prev[who].y + (p.y - this.prev[who].y) * f;
        const h = Math.hypot(s.x - px, s.y - py);
        if (who === 'def') defDist = h;
        const pad = this.isPad(who);
        const diving = !!this.dive[who] && tSim - this.dive[who].t0 < 0.35;
        if (this.attempted[who] || (this.down[who] && !diving) || ts < (pad ? 0.05 : react)) continue;
        const sp = Math.hypot(p.vx, p.vy);
        const closing = h > 1e-6 ? (p.vx * (s.x - px) + p.vy * (s.y - py)) / h : 0;
        // A person playing lays out only when they press dive.
        const behind = overShoulder(p, A, s.vx, s.vy);
        const e = effort(A, h, s.z, { lift: airLift(this.air[who], tSim), def: who === 'def', closing: pad ? 0 : closing, diving, behind });
        if (!e) continue;
        // The AI cutter only lays out if there's no routine catch or the
        // defender is about to get there.
        if (who === 'cut' && !pad && e.kind === 'layout' && !this.cutMustBid) {
          const threat = defDist < 1.8 && s.z <= maxReachZ(this.defA) + BLOCK_EXTRA && !this.down.def && !this.attempted.def;
          if (!threat) continue;
        }
        // Nor does it jump for a disc passing high if, running on as it is, it
        // can take it lower a moment later with no defender near.
        if (who === 'cut' && !pad && e.kind === 'jump' && !this.cutMustBid && defDist > 2.5 && this.laterCatch(ts, px, py, p, A)) continue;
        tries.push({ who, A, p, e, sp, pri: e.q * (1.2 - h / (A.reach + A.layout)) });
      }
      if (!tries.length) continue;
      // Both there at once: the one with the better position on the disc plays it first.
      tries.sort((a, b) => b.pri - a.pri);
      const contested = tries.length > 1;
      for (const tr of tries) {
        this.attempted[tr.who] = true;
        if (tr.e.kind === 'layout' && !this.down[tr.who]) {
          // the AI lays out toward the disc
          this.startDive(tr.who, s.x - tr.p.x, s.y - tr.p.y);
        }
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

  // Launch into a dive along (ux, uy): a push off the plant foot adds speed
  // that way, more from a run than from a standstill.
  startDive(who, ux, uy) {
    const p = this[who];
    const A = this.attrs(who);
    const m = Math.hypot(ux, uy) || 1;
    ux /= m;
    uy /= m;
    // Speed already going that way carries into the dive; momentum any other
    // way can't be turned in one push, so some of it stays.
    const along = p.vx * ux + p.vy * uy;
    const v = Math.min(A.vmax + 2, Math.max(0, along) + 3);
    const ox = p.vx - Math.max(0, along) * ux;
    const oy = p.vy - Math.max(0, along) * uy;
    p.vx = ux * v + 0.3 * ox;
    p.vy = uy * v + 0.3 * oy;
    this.down[who] = true;
    this.downAt[who] = this.t;
    this.dive[who] = { t0: this.t, ux, uy };
  }

  // Body state for drawing.
  pose(who) {
    const a = this.acc[who];
    return {
      lift: airLift(this.air[who], this.t),
      down: this.down[who],
      dive: this.down[who] && this.dive[who] ? { age: this.t - this.downAt[who], ux: this.dive[who].ux, uy: this.dive[who].uy } : null,
      stutter: who === 'cut' && this.cutFake,
      stride: this.stride[who],
      ax: a[0],
      ay: a[1],
    };
  }

  finish(type, at, how, by) {
    const o = this.throwInfo;
    this.phase = 'done';
    this.outcome = {
      type,
      how: how || null, // stand / jump / layout
      by: by || null, // 'stack' when a stack defender made the play
      t: this.t,
      at: at ? { x: at.x, y: at.y } : null,
      thrown: !!o,
      user: !!(o && o.user),
      inverted: !!(o && o.inverted),
      throwType: o && o.user ? o.type : null, // the user's throw: bh / fh / inv
      tThrow: o ? o.releasedAt : null,
      depth: o ? (o.Cy < this.T.y + this.cfg.cutterStart.depth ? 'under' : 'deep') : null,
      target: o ? { x: o.Cx, y: o.Cy } : null,
      pEst: o ? o.p : null,
      gain: type === 'complete' ? at.y - this.T.y : 0,
      // Chance the possession scores after this play (negative = the other
      // team's chance). A pick stops play and is replayed, so it has none.
      value:
        type === 'pick'
          ? null
          : type === 'complete'
            ? possessionValue(this.cfg, at.y)
            : -opponentValue(this.cfg, type === 'stall' ? this.T.y : at ? at.y : this.T.y),
      roll: o ? o.roll : null,
      turn: o ? o.turn : null,
    };
  }
}
