// The 7-on-7 game: rules and state machine. Headless and deterministic (seeded
// RNG, no DOM): runs in Node for tools/game.mjs and in a worker for the page.
//
// Phases:  setup -> (the pull: flight -> live or pickup) -> live <-> flight;
//          pickup after a turnover;  score;  over.
// Team 0 and team 1 each attack +y or -y (dir); they swap ends after a goal.
//
// step(inputs) takes one input record per player id (for a person playing; none
// yet, every player is AI) and snapshot() returns plain data for drawing.
import { YD } from '../core/config.js';
import { makeRng } from '../core/rng.js';
import { steerVelocity, timeToReach } from '../core/physics.js';
import { push, setFooting } from './move.js';
import { airLift, AIR_TIME, throwReactionOf } from '../core/contest.js';
import { sampleAt } from '../core/flight.js';
import { W, L, EZ, PER_TEAM, STALL_MAX, MARK_DIST, OUT_MARGIN, BODY, WET_DISC, clamp, playerAttrs, throwerAttrs, inBounds } from './rules.js';
import { assignRoles, offenseTick, startGo } from './offense.js';
import { setOf, formation } from './playbook.js';
import { defenseTick, coverSpot } from './defense.js';
import { markSpot, markCone, showFor, markNow, stepOf, pivotSpeedOf, markReactOf, readFakeOf, NEUTRAL, UNSET_WIN, ANTICIPATE } from './mark.js';
import { makePull, pullSpeed } from './pull.js';
import { windVector, windTables, WIND_AIM } from './wind.js';
import { MAN_STANCES, fillTeam } from './sets.js';
import { bestOption, accepts, takesReset, release, holdValue } from './throwing.js';
import { flightMove, resolveDisc } from './discplay.js';
import { fillPlay, playSpot, newRun, seatRun, linedUp, playLineUp, playTick, playCall, lookFaded } from './plays.js';

const DIVE_AIR = 0.3; // a dive's time off the ground, s
const SLIDE = 9; // how fast a diver slows on the ground, m/s^2
const GET_UP = 1.2; // on the ground this long after a layout, s
const HUCK = 30; // a throw this long counts as a huck in the stats, m
const HIST = 12; // steps of each player's past kept for defenders' delayed view
const DWELL = 0.12; // the thrower holds the disc where they have lined it up at least this long before moving it, s
const OFF_PIVOT = 1; // a throw this soon after the disc changed sides came off a pivot, s
const LINE_WAIT = 10; // a disc on the ground is picked up after this long even if the team's play is not lined up, s
const PULL_DEEP = 2; // a pull is aimed this far into the receiving team's end zone, m (one that cannot reach lands where the arm puts it)
const CATCH_WAIT = 3; // and a caught pull is held this long at most for the line-up, s
const GOAL_NEAR = 20 * YD; // a turnover this close to the goal line being attacked gets the goal-line play, m
const LONG_BREAK = 20; // break throws this long are counted apart, m
const FILLED = new WeakMap(); // a team's play as given -> cleaned up (worked out once)

const windCount = () => ({ rated: 0, gain: 0, poss: 0, goals: 0, throws: 0, completions: 0, hucks: 0, huckCompletions: 0, turnovers: 0 });
const newStats = () => ({ rated: 0, byWind: { down: windCount(), up: windCount(), cross: windCount() }, throws: 0, completions: 0, hucks: 0, huckCompletions: 0, goals: 0, possessions: 0, breaks: { io: 0, around: 0 }, breakCompletions: { io: 0, around: 0 }, curved: 0, curvedCompletions: 0, curvedIO: 0, curvedIOCompletions: 0, long: { io: [0, 0], around: [0, 0], curvedIO: [0, 0], curved: [0, 0] }, chain: 0, chainCompletions: 0, chainHucks: 0, resets: { n: 0, c: 0, stall: 0, rated: 0, rule: 0, ruleC: 0 }, pivots: 0, pivotThrows: 0, pivotCompletions: 0, counters: 0, opts: {}, plays: { run: 0, set: 0, throws: 0, completions: 0, goals: 0, turnovers: 0 }, turnovers: { block: 0, markBlock: 0, drop: 0, throwaway: 0, out: 0, stall: 0 } });

export class Game {
  constructor(cfg, tables) {
    this.cfg = cfg;
    cfg.start ??= 'pull';
    cfg.field ??= 'dry'; // 'wet' = less grip for everyone (move.js)
    cfg.wind ??= { mph: 0, dir: 0 }; // wind.js
    this.calm = tables; // the throw tables for still air
    this.setWind();
    this.rng = makeRng(cfg.seed);
    this.t = 0;
    this.k = 0;
    this.players = [];
    for (let team = 0; team < 2; team++) {
      for (let i = 0; i < PER_TEAM; i++) {
        this.players.push({
          id: team * PER_TEAM + i,
          team,
          n: i + 1,
          man: (1 - team) * PER_TEAM + i, // the opponent this player covers on defense
          handler: i < 2,
          A: playerAttrs(),
          th: throwerAttrs(),
          x: 0, y: 0, vx: 0, vy: 0,
        });
      }
    }
    this.setTeams(cfg.teams);
    this.dir = [1, -1];
    this.score = [0, 0];
    this.stats = [newStats(), newStats()];
    this.events = [];
    this.points = []; // one record per point played
    // what each team's possessions have come to this game, from where the disc was: [metres from the goal line,
    // 1 if that possession scored] for every throw (and stall); `open` = the possession still going (throwing.js groundOf)
    this.ground = [0, 1].map(() => ({ open: [], states: [], k: null }));
    this.startPoint(0);
  }

  // The wind (cfg.wind) as a vector, and the throw tables for it. Call setTeams after (the wind is in each thrower's aim).
  setWind() {
    this.wind = windVector(this.cfg.wind);
    this.tables = this.wind.speed > 0 ? windTables(this.wind, this.calm) : this.calm;
  }

  // The stall count from which `team`'s thrower takes an open reset (null: only when it is worth more than holding).
  resetFrom(team) {
    const r = setOf(this, team).thrower.reset;
    return r == null ? null : r;
  }

  // Which way `team` is going on offense: 'down' (with the wind), 'up' (into it), 'cross', or 'calm'.
  windSide(team) {
    const w = this.wind;
    if (!w.speed) return 'calm';
    const a = w.y * this.dir[team];
    return Math.abs(a) < 0.5 * w.speed ? 'cross' : a > 0 ? 'down' : 'up';
  }

  // Count something for `team` under the way it is going in the wind.
  bump(team, key) {
    const s = this.windSide(team);
    if (s !== 'calm') this.stats[team].byWind[s][key]++;
  }

  // Team settings (sets, defenses, skills) can change while the game runs.
  setTeams(teams) {
    this.cfg.teams = teams.map(fillTeam);
    const body = playerAttrs();
    for (const p of this.players) {
      setFooting(p.A, body, this.cfg.field);
      // rain is on the disc too: harder to hold on to, harder to throw
      const wet = this.cfg.field === 'wet';
      p.A.catch = wet ? 1 - (1 - body.catch) * WET_DISC.drops : body.catch;
      p.th.slip = (wet ? WET_DISC.aim : 1) * (1 + WIND_AIM * this.wind.real); // and wind makes any throw a little harder to place
      const sk = this.cfg.teams[p.team].skills;
      p.A.mark = sk.mark;
      p.th.brk = sk.brk;
      p.th.pull = pullSpeed(sk.pull);
      p.handler = p.n <= setOf(this, p.team).handlers; // the set says how many handlers a team has
    }
  }

  // ---- frames and lookups ----------------------------------------------------
  teamPlayers(team) {
    return this.players.slice(team * PER_TEAM, (team + 1) * PER_TEAM);
  }

  // x direction of the open side for `team` on offense: the other team's force.
  openX(team) {
    const force = this.cfg.teams[1 - team].defense.force;
    return (force === 'backhand' ? -1 : 1) * this.dir[team];
  }

  // y in the frame where `team` attacks +y (for the value of field position)
  yOff(team, y) {
    return this.dir[team] > 0 ? y : L - y;
  }

  goalY(team) {
    return this.dir[team] > 0 ? L - EZ : EZ;
  }

  // metres from `team`'s spot y to the goal line it attacks
  toGoal(team, y) {
    return Math.max(0, L - EZ - this.yOff(team, y));
  }

  // `team`'s possession is over: every spot it had the disc at scored (1) or did not (0)
  closeGround(team, scored) {
    const g = this.ground[team];
    for (const D of g.open) g.states.push([D, scored]);
    if (g.open.length) g.k = null;
    g.open = [];
  }

  inEndzone(team, y) {
    return this.dir[team] * (y - this.goalY(team)) > 0;
  }

  // Where the offense is playing from: the thrower, the throw's target while
  // it's in the air, or the disc on the ground.
  ref() {
    if (this.holder != null) return this.players[this.holder];
    if (this.flight) return this.flight.target;
    return this.disc;
  }

  get stall() {
    return this.stallStart == null ? 0 : Math.min(STALL_MAX, this.t - this.stallStart);
  }

  // A player as a defender saw them `reaction` seconds ago.
  perceived(p, reaction) {
    const lag = Math.max(1, Math.round(reaction / this.cfg.dt));
    return p.hist[Math.max(0, p.hist.length - 1 - lag)] || p;
  }

  name(p) {
    return `${this.cfg.teams[p.team].name} ${p.n}`;
  }

  log(type, text, more) {
    this.events.push({ t: this.t, type, text, score: [...this.score], ...more });
  }

  // ---- a point ---------------------------------------------------------------
  // A point starts with a pull, or (cfg.start = 'brick') with the receiving
  // team already set with the disc at its brick mark.
  startPoint(receiving) {
    this.offense = receiving;
    this.flight = null;
    this.pending = null;
    this.picker = null;
    this.holder = null;
    this.pulling = null;
    this.lastBest = null;
    this.lastThrow = null;
    this.pivFor = null;
    this.piv = null;
    this.show = null;
    this.seen = null;
    this.threw = null;
    this.run = null; // the set play being lined up for or run, if any (plays.js)
    this.off = [{ cutter: null, nextCutAt: 0 }, { cutter: null, nextCutAt: 0 }];
    for (const p of this.players) {
      Object.assign(p, { vx: 0, vy: 0, air: null, down: false, downAt: 0, dive: null, stride: 0, acc: [0, 0], attempted: false, busy: false, arms: 'run', role: 'stack', pos: 0, oc: { state: 'hold' }, lastCut: -1e9, hist: [] });
    }
    if (this.cfg.start === 'brick') this.setAtBrick(receiving);
    else this.lineUp(receiving);
    for (const p of this.players) p.prev = { x: p.x, y: p.y };
    this.phase = 'setup';
    this.heldSince = this.t;
    this.ready = true;
    this.stallStart = null;
    this.stats[receiving].possessions++;
    this.bump(receiving, 'poss');
    this.point = { start: this.t, receiving, throws: 0, turnovers: 0 };
  }

  setAtBrick(receiving) {
    const d = this.dir[receiving];
    const own = d > 0 ? EZ : L - EZ;
    this.setAt(receiving, { x: W / 2, y: own + d * 20 * YD });
    this.liveAt = this.t + 1.5;
  }

  // The offense set in its positions with the disc at `ref`, the defense on them.
  setAt(receiving, ref) {
    this.disc = { x: ref.x, y: ref.y };
    const O = this.teamPlayers(receiving);
    const set = setOf(this, receiving);
    const F = formation(this, receiving, ref, set);
    O[0].x = ref.x;
    O[0].y = ref.y;
    O[0].role = 'thrower';
    // handlers into the handler positions, everyone else in order
    const hs = O.slice(1).filter((p) => p.handler);
    const cs = O.slice(1).filter((p) => !p.handler);
    set.positions.forEach((pos, i) => {
      const p = pos.handler ? hs.shift() || cs.shift() : cs.shift() || hs.shift();
      if (!p) return; // fewer than seven on the field (the handler workshop): the position stays empty
      p.x = F[i].x;
      p.y = F[i].y;
      p.pos = i;
      p.role = pos.handler ? 'reset' : 'stack';
    });
    this.holder = O[0].id;
    // with a set play: lined up for it instead, and it starts when the disc is checked in
    const play = this.playFor(receiving, 'pull');
    if (play) {
      this.run = newRun(this, receiving, play, O[0].id);
      O.forEach((p, i) => {
        if (!i) return;
        const s = playSpot(this, receiving, ref, play.players[i].at);
        p.x = s.x;
        p.y = s.y;
      });
    }
    this.coverUp(receiving, ref);
  }

  // ---- a set play on a dead disc (plays.js) ------------------------------------
  // The play a team runs when it gets a dead disc, if it has one for the
  // situation. `after`: 'pull' (a pull, or the brick start) or 'turnover'; a
  // turnover near the goal line the team attacks uses its goal-line play only.
  playFor(team, after) {
    const P = this.cfg.teams[team].offense.plays || {};
    const near = after === 'turnover' && this.dir[team] * (this.goalY(team) - this.disc.y) < GOAL_NEAR;
    const play = P[near ? 'goal' : after];
    if (!play) return null;
    if (!FILLED.has(play)) FILLED.set(play, fillPlay(play));
    return FILLED.get(play);
  }

  // A look of the play was left because its receiver was covered (for a drill's counts).
  lookSkipped() {}

  // The team now on offense is to line up for its play (if it has one) around
  // the disc. `first` = who has, or is going to, the disc, if known yet.
  callPlay(after, first) {
    const play = this.playFor(this.offense, after);
    this.run = play ? newRun(this, this.offense, play, first) : null;
  }

  // The disc is in: the play's clock starts, measured from where the disc is.
  startPlay(at, t0 = this.t) {
    const run = this.run;
    run.t0 = t0;
    run.ref = { x: at.x, y: at.y };
    const st = this.stats[run.team];
    st.plays.run++;
    for (let n = 1; n <= 7; n++) (st.opts[`P${n}`] ??= [0, 0, 0])[0]++;
    this.log('play', `${this.cfg.teams[run.team].name} run a play: ${run.play.label}`, { team: run.team });
  }

  // The play's time is up: the team's set takes over, from wherever everyone is.
  endPlay() {
    const team = this.run.team;
    this.run = null;
    for (const p of this.teamPlayers(team)) {
      p.oc = { state: 'hold' };
      p.lastCut = -1e9;
    }
    assignRoles(this);
    this.off[team].nextCutAt = this.t;
  }

  // The team on offense's play, while they are still lining up for it.
  liningUp() {
    const run = this.run;
    return run && run.t0 == null && run.team === this.offense ? run : null;
  }

  // The defense in place on a set offense: the marker on the thrower, everyone else in their stance.
  coverUp(receiving, ref) {
    const stance = MAN_STANCES[this.cfg.teams[1 - receiving].defense.stance] || MAN_STANCES.level;
    for (const q of this.teamPlayers(1 - receiving)) {
      const man = this.players[q.man];
      const s = man.id === this.holder ? markSpot(this, man, 1 - receiving) : coverSpot(this, man.x, man.y, ref, stance);
      q.x = s.x;
      q.y = s.y;
    }
  }

  // Both teams on their goal lines, each defender opposite the player they cover.
  lineUp(receiving) {
    const d = this.dir[receiving];
    const own = d > 0 ? EZ : L - EZ;
    const far = d > 0 ? L - EZ : EZ;
    const ORDER = [3, 2, 4, 1, 5, 0, 6]; // the handlers in the middle
    this.teamPlayers(receiving).forEach((p, i) => {
      p.x = (W * (ORDER[i] + 1)) / 8;
      p.y = own - d * 0.5;
    });
    for (const q of this.teamPlayers(1 - receiving)) {
      q.x = this.players[q.man].x;
      q.y = far + d * 0.5;
    }
    const puller = this.teamPlayers(1 - receiving)[3];
    this.pulling = { puller: puller.id };
    this.disc = { x: puller.x, y: puller.y };
    this.liveAt = this.t + 2;
  }

  // The pull goes up. The receiving team's nearest player gets under it; if it
  // is coming down out of bounds they leave it and set up at the brick mark.
  pull() {
    const p = this.players[this.pulling.puller];
    const rec = this.offense;
    const d = this.dir[rec];
    const own = d > 0 ? EZ : L - EZ;
    const out = makePull(this, p, W / 2 + this.rng.gauss() * 3, own - d * PULL_DEEP);
    const land = out.samples[out.samples.length - 1];
    const inb = inBounds(land.x, land.y);
    let catcher = null;
    let bt = Infinity;
    if (inb) {
      for (const r of this.teamPlayers(rec)) {
        const tt = timeToReach(r, r.A, land.x, land.y, 0, 0) - (r.handler ? 1 : 0);
        if (tt < bt) {
          bt = tt;
          catcher = r;
        }
      }
    }
    const F = { samples: out.samples, t0: this.t, target: inb ? { x: land.x, y: land.y } : { x: W / 2, y: own + d * 20 * YD }, thrower: p.id, receiver: catcher ? catcher.id : null, team: rec, roll: out.roll, pull: true, tipped: false, mustBid: false, defReact: {}, jumpErr: {} };
    for (const q of this.players) {
      q.attempted = false;
      F.jumpErr[q.id] = 0;
      F.defReact[q.id] = 0;
    }
    this.flight = F;
    this.pulling = null;
    this.thrownAt = this.t;
    this.phase = 'flight';
    this.log('pull', `${this.name(p)} pulls`, { team: p.team });
    assignRoles(this);
    this.callPlay('pull', catcher ? catcher.id : null);
  }

  // The pull is caught, lands, or goes out.
  pullEnd(kind, p, s) {
    const rec = this.offense;
    const d = this.dir[rec];
    const own = d > 0 ? EZ : L - EZ;
    this.flight = null;
    if (kind === 'catch' && inBounds(s.x, s.y)) {
      const yd = Math.round((d * (s.y - own)) / YD);
      this.log('pull', `${this.name(p)} catches the pull${yd > 0 ? `, ${yd} yd out` : ', in their own end zone'}`, { team: rec, at: { x: s.x, y: s.y } });
      this.holder = p.id;
      this.heldSince = this.t;
      this.ready = false;
      this.stallStart = null;
      this.phase = 'live';
      assignRoles(this);
      if (this.run) {
        seatRun(this, this.run, p.id);
        this.run.since = this.t;
      }
      return;
    }
    // It came down: played where it stopped, or from the brick mark if it went out.
    const inb = kind !== 'catch' && inBounds(s.x, s.y);
    this.disc = inb ? { x: clamp(s.x, 0.5, W - 0.5), y: clamp(s.y, EZ, L - EZ) } : { x: W / 2, y: own + d * 20 * YD };
    this.log('pull', inb ? 'The pull lands' : 'The pull goes out: played from the brick mark', { team: rec, at: { ...this.disc } });
    this.sendPicker();
  }

  // The nearest player of the team on offense goes to the disc on the ground.
  sendPicker() {
    let best = null;
    let bt = Infinity;
    for (const p of this.teamPlayers(this.offense)) {
      const tt = timeToReach(p, p.A, this.disc.x, this.disc.y, p.down || p.air ? 1 : 0, 0);
      if (tt < bt) {
        bt = tt;
        best = p;
      }
    }
    this.holder = null;
    this.picker = best.id;
    this.phase = 'pickup';
    assignRoles(this);
    const run = this.liningUp();
    if (run) {
      seatRun(this, run, best.id);
      run.since = this.t;
    }
  }

  // ---- bodies ----------------------------------------------------------------
  // In the air or on the ground: no steering. Moves the player; true if so.
  bodyBusy(p) {
    const dt = this.cfg.dt;
    if (p.air) {
      if (this.t - p.air.t0 < AIR_TIME) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        return true;
      }
      p.air = null;
    }
    if (p.down) {
      const age = this.t - p.downAt;
      if (age > GET_UP) {
        p.down = false;
        p.dive = null;
        return false;
      }
      const v = Math.hypot(p.vx, p.vy);
      const k = age < DIVE_AIR ? 0.995 : v > 1e-6 ? Math.max(0, v - SLIDE * dt) / v : 0;
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return true;
    }
    return false;
  }

  // Launch into a dive along (ux, uy) (as in the drill).
  startDive(p, ux, uy) {
    const m = Math.hypot(ux, uy) || 1;
    ux /= m;
    uy /= m;
    const along = p.vx * ux + p.vy * uy;
    const v = Math.min(p.A.vmax + 2, Math.max(0, along) + 3);
    const ox = p.vx - Math.max(0, along) * ux;
    const oy = p.vy - Math.max(0, along) * uy;
    p.vx = ux * v + 0.3 * ox;
    p.vy = uy * v + 0.3 * oy;
    p.down = true;
    p.downAt = this.t;
    p.dive = { t0: this.t, ux, uy };
  }

  // No two players in the same place, and nobody far off the field.
  separate() {
    const P = this.players;
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      for (let j = i + 1; j < P.length; j++) {
        const b = P[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx >= BODY || dx <= -BODY || dy >= BODY || dy <= -BODY) continue;
        const dd = Math.hypot(dx, dy);
        if (dd >= BODY || dd < 1e-6) continue;
        const nx = dx / dd;
        const ny = dy / dd;
        // the thrower holds their pivot; everyone else shares the shove
        const wa = a.id === this.holder ? 0 : b.id === this.holder ? 1 : 0.5;
        const push = BODY - dd;
        a.x += nx * push * wa;
        a.y += ny * push * wa;
        b.x -= nx * push * (1 - wa);
        b.y -= ny * push * (1 - wa);
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel < 0) {
          a.vx -= rel * wa * nx;
          a.vy -= rel * wa * ny;
          b.vx += rel * (1 - wa) * nx;
          b.vy += rel * (1 - wa) * ny;
        }
      }
    }
    for (const p of P) {
      // the thrower sets up in bounds, even if the catch carried them out
      const m = p.id === this.holder ? -0.4 : OUT_MARGIN;
      p.x = clamp(p.x, -m, W + m);
      p.y = clamp(p.y, -m, L + m);
    }
  }

  // ---- one step --------------------------------------------------------------
  step(inputs) {
    if (this.phase === 'over') return;
    const dt = this.cfg.dt;
    for (const p of this.players) {
      p.prev = { x: p.x, y: p.y };
      p.v0 = [p.vx, p.vy];
      p.arms = 'run';
      p.busy = this.bodyBusy(p);
    }
    const skip = new Set();
    if (this.phase === 'setup' || this.phase === 'score') {
      for (const p of this.players) {
        if (p.busy) continue;
        const a = steerVelocity(p, 0, 0, 0.3);
        push(p, a, p.A, dt);
      }
    } else {
      if (this.phase === 'flight') flightMove(this, skip);
      this.moveOffense(skip);
      this.moveDefense(skip);
    }
    this.separate();
    for (const p of this.players) {
      p.acc = [(p.vx - p.v0[0]) / dt, (p.vy - p.v0[1]) / dt];
      p.stride += Math.hypot(p.x - p.prev.x, p.y - p.prev.y);
      p.hist.push({ x: p.x, y: p.y, vx: p.vx, vy: p.vy });
      if (p.hist.length > HIST) p.hist.shift();
    }
    this.t += dt;
    this.k++;

    if (this.phase === 'setup') {
      if (this.t >= this.liveAt) {
        if (this.pulling) this.pull();
        else {
          this.phase = 'live';
          this.heldSince = this.t;
          if (this.liningUp()) {
            this.stats[this.offense].plays.set++; // placed in their line-up
            this.startPlay(this.disc, this.liveAt);
          }
        }
      }
    } else if (this.phase === 'score') {
      if (this.t >= this.resumeAt) this.afterGoal();
    } else if (this.phase === 'live') this.live();
    else if (this.phase === 'pickup') this.pickup();
    else if (this.phase === 'flight') resolveDisc(this);
  }

  // The team AIs, as methods so a drill can script its own.
  moveOffense(skip) {
    const run = this.run;
    if (run && run.team === this.offense) {
      if (run.t0 == null) return playLineUp(this, skip, run);
      if (this.t - run.t0 < run.play.length - 1e-9) return playTick(this, skip, run);
      this.endPlay();
    }
    offenseTick(this, skip);
  }

  moveDefense(skip) {
    defenseTick(this, skip);
  }

  // ---- the thrower's pivot -----------------------------------------------------
  // What the thrower has lined up (this.show) and where the disc is relative to
  // the pivot foot (this.piv). See mark.js.
  newPivot(h) {
    this.pivFor = h.id;
    this.piv = { x: NEUTRAL * this.openX(h.team), y: 0 };
    this.show = null;
    this.seen = null; // what the marker has taken in of it
    this.showAt = this.t;
    this.showJit = 1;
    this.showBite = 0;
    this.showRead = 1; // below the marker's chance of reading a fake = they read this one
    this.prevRead = null; // the same draw for the show before, if that was a fake
    this.lookTo = null;
    this.pivHist = []; // how far the disc moved, tick by tick, lately
    this.lastSwitch = -1e9;
    this.switches = 0;
  }

  // Line up a throw {ux, uy, side} (or nothing). Unless it is the throw itself
  // (`now`), the thrower stays on what they had for a moment first.
  setShow(s, now) {
    const cur = this.show;
    if (!s) {
      if (cur && (now || this.t >= cur.until)) {
        this.show = null;
        this.showAt = this.t;
        this.showJit = 0.7 + 0.6 * this.rng();
      }
      return;
    }
    if (cur && cur.side === s.side && cur.ux * s.ux + cur.uy * s.uy > 0.94) {
      cur.ux = s.ux; // the same throw, following the receiver
      cur.uy = s.uy;
      cur.fake = !!s.fake;
      return;
    }
    if (cur && !now && this.t < cur.until) return;
    if (cur && cur.side !== s.side) {
      this.stats[this.players[this.holder].team].pivots++;
      this.lastSwitch = this.t;
      this.switches++;
    }
    this.prevRead = cur && cur.fake ? this.showRead : null;
    this.showRead = this.rng();
    // it has to get there and be seen before they move it again
    const h = this.players[this.holder];
    const step = stepOf(h.th);
    const far = Math.hypot(s.side * s.uy * step - this.piv.x, -s.side * s.ux * step - this.piv.y);
    this.show = { ux: s.ux, uy: s.uy, side: s.side, fake: !!s.fake, t: this.t, until: this.t + far / pivotSpeedOf(h.th) + DWELL * (0.5 + 2.5 * this.rng()) };
    this.showAt = this.t;
    this.showJit = 0.7 + 0.6 * this.rng(); // the marker picks some things up sooner than others
    this.showBite = 2 * this.rng() - 1; // and goes for some harder than others
  }

  // Move the disc toward the release point of what is lined up, and keep what
  // was shown when, for the marker's late view of it.
  pivot(h) {
    const step = stepOf(h.th);
    const s = this.show;
    const tx = s ? s.side * s.uy * step : NEUTRAL * this.openX(h.team);
    const ty = s ? -s.side * s.ux * step : 0;
    const dx = tx - this.piv.x;
    const dy = ty - this.piv.y;
    const d = Math.hypot(dx, dy);
    const mv = pivotSpeedOf(h.th) * this.cfg.dt;
    if (d <= mv) this.piv = { x: tx, y: ty };
    else this.piv = { x: this.piv.x + (dx / d) * mv, y: this.piv.y + (dy / d) * mv };
    const H = this.pivHist;
    if (d > 1e-9) H.push({ t: this.t, d: Math.min(d, mv) });
    while (H.length && H[0].t <= this.t - UNSET_WIN) H.shift();
  }

  // How far the disc has moved in the moment before now (a release then is unsettled).
  pivMoved() {
    let s = 0;
    if (this.pivHist) for (const e of this.pivHist) if (e.t > this.t - UNSET_WIN) s += e.d;
    return s;
  }

  // What marker q sees the thrower lining up: a change takes them a reaction
  // time to pick up; after that they follow it.
  shownTo(q) {
    // a marker who saw the last fake for what it was is waiting for what comes next
    const ready = this.prevRead != null && this.prevRead < readFakeOf(q.A) ? ANTICIPATE : 1;
    if (this.t - this.showAt >= markReactOf(q.A) * this.showJit * ready) this.seen = this.show;
    return this.seen;
  }

  // The thrower has the disc: count the stall, look, pivot, decide, release.
  live() {
    const h = this.players[this.holder];
    if (this.pivFor !== h.id) this.newPivot(h);
    if (!this.ready && Math.hypot(h.vx, h.vy) < 1 && this.t >= this.heldSince + 0.3) this.ready = true;
    if (this.stallStart == null) {
      const m = this.players[h.man];
      if ((!m.down && Math.hypot(m.x - h.x, m.y - h.y) <= MARK_DIST) || this.t - this.heldSince > 3) this.stallStart = this.t;
    }
    if (this.pending) {
      this.pivot(h);
      if (this.t >= this.releaseAt - 1e-9) this.throwIt();
      return;
    }
    if (this.stall >= STALL_MAX) return this.turnover('stall', h, null, null);
    if (!this.ready) return this.pivot(h);
    // a caught pull with a play to run: held until the team is lined up, but not for long
    let wait = this.noThrow;
    if (this.liningUp()) {
      const set = linedUp(this, this.run);
      if (set || this.t - this.run.since >= CATCH_WAIT) {
        if (set) this.stats[h.team].plays.set++;
        this.startPlay(h);
      } else wait = true;
    }
    // a play's look: throw to that player or hold; or its throw for a set time
    const call = playCall(this, h);
    this.throwOnlyTo = call ? call.only : null;
    const { best, look: ahead, chance, shot, dump, dumpLook } = bestOption(this);
    // from the set's count the thrower turns to the dump (a play's look comes first)
    const resetAt = this.resetFrom(h.team);
    const look = dumpLook && !call && resetAt != null && this.stall >= resetAt ? dumpLook : ahead;
    this.lastBest = best;
    // the look is covered, as the thrower judges it: on to the play's next look (from the next step)
    if (call && call.skip && lookFaded(this.run, call.k, this.t - this.run.t0, chance)) {
      this.run.done.add(call.k);
      this.lookSkipped(call.k);
    }
    // (onlyTimed: the play editor's mode, where nothing is thrown but a throw set for a time)
    // the throw to make now, if any: the best one if it is good enough; failing that, for a team that weighs
    // long throws against keeping the disc, a long one that is worth more than keeping it (`shot`)
    let pick = null;
    let sure = true; // good enough by the ordinary rule (a called throw counts as that)
    if (!wait && !(call && call.hold)) {
      if (call && call.must) pick = best;
      else if (!this.onlyTimed) pick = (sure = accepts(this, best, this.stall)) ? best : shot || (takesReset(this, dump, this.stall) ? dump : null);
    }
    if (pick) {
      // the throw: pivot to its release point and let go
      this.pending = { ...pick, from: h.id, decidedAt: this.t, stall: this.stall, look: call ? call.k : null, chain: !sure && pick === shot, dumped: !sure && pick === dump && pick !== shot };
      this.releaseAt = this.t + pick.tRel;
      this.setShow({ ux: pick.hx, uy: pick.hy, side: pick.side }, true); // the line it leaves on (a curved throw's is wider)
    } else {
      // line up the throw they would like, or a fake that would open it
      this.lookTo = look ? look.to : null;
      this.setShow(look ? showFor(this, h, look.Cx, look.Cy, look.bend && !look.off ? Math.abs(look.bend) : 0, look.bend && look.off ? Math.abs(look.bend) : 0) : null, false);
    }
    this.pivot(h);
  }

  throwIt() {
    const o = this.pending;
    const h = this.players[o.from];
    const r = this.players[o.to];
    const out = release(this);
    this.pending = null;
    this.ground[h.team].open.push(this.toGoal(h.team, h.y));
    const st = this.stats[h.team];
    st.throws++;
    this.point.throws++;
    const huck = o.d >= HUCK;
    if (huck) st.hucks++;
    this.bump(h.team, 'throws');
    st.rated += o.p;
    if (this.wind.speed) st.byWind[this.windSide(h.team)].rated += o.p; // the thrower's own rating, to set against what happens
    if (huck) this.bump(h.team, 'hucks');
    if (o.brk) st.breaks[o.brk]++;
    if (o.bend) st[o.off ? 'curvedIO' : 'curved']++; // curved arounds, curved inside-outs
    if (o.brk && o.d >= LONG_BREAK) {
      st.long[o.brk][0]++;
      if (o.bend) st.long[o.off ? 'curvedIO' : 'curved'][0]++;
    }
    // a long throw taken on the sums (not good enough by the ordinary rule)
    if (o.chain) {
      st.chain++;
      if (huck) st.chainHucks++;
    }
    // a throw to a handler (a reset), and whether it was taken by the set's "from this count" rule
    if (r.role === 'reset') {
      st.resets.n++;
      st.resets.stall += o.stall;
      st.resets.rated += o.p;
      if (o.dumped) st.resets.rule++;
    }
    const piv = this.t - this.lastSwitch < OFF_PIVOT; // the disc changed sides just before
    if (piv) st.pivotThrows++;
    // thrown while the team's play is on (and which of its looks, if one)
    const run = this.run && this.run.t0 != null && this.run.team === h.team ? this.run : null;
    if (run) st.plays.throws++;
    if (run && o.look != null) run.done.add(o.look);
    // for drawing the follow-through: who let it go, from where, which way
    this.threw = { id: h.id, t: this.t, piv: this.piv ? { ...this.piv } : { x: 0, y: 0 }, ux: o.hx, uy: o.hy };
    this.pivFor = null;
    this.lastThrow = { from: h.id, to: r.id, d: o.d, p: o.p, huck, brk: o.brk, bend: o.bend ? Math.round((Math.abs(out && out.bend != null ? out.bend : o.bend) * 180) / Math.PI) : 0, side: o.side, chain: !!o.chain, reset: r.role === 'reset', dumped: !!o.dumped, piv, switches: this.switches, held: this.t - this.heldSince, at: this.t, ang: Math.round((Math.atan2(-(o.Cx - h.x) * this.openX(h.team), this.dir[h.team] * (o.Cy - h.y)) * 180) / Math.PI), x0: h.x, y0: h.y, stall: o.stall, lead: o.L, what: r.oc.state === 'cut' ? r.oc.kind : r.role === 'stack' ? r.oc.state : r.role, key: r.oc.state === 'cut' ? r.oc.key : null, play: !!run, look: run ? (o.look ?? null) : null };
    if (this.lastThrow.key && st.opts[this.lastThrow.key]) st.opts[this.lastThrow.key][1]++;
    if (!out || out.blocked) return this.turnover('block', { x: h.x, y: h.y }, out ? out.blocked : null, 'mark');
    const rng = this.rng;
    const F = { samples: out.samples, t0: this.t, target: { x: o.Cx, y: o.Cy }, thrower: h.id, receiver: r.id, team: h.team, roll: out.roll, tipped: false, mustBid: false, defReact: {}, jumpErr: {} };
    for (const p of this.players) {
      p.attempted = false;
      F.jumpErr[p.id] = rng.gauss() * (1 - p.A.timing) * 0.15;
      if (p.team !== h.team) F.defReact[p.id] = throwReactionOf(p.A, p, h);
    }
    this.flight = F;
    this.holder = null;
    this.thrownAt = this.t;
    this.phase = 'flight';
    // the next cutter times a cut off the throw
    this.off[h.team].nextCutAt = this.t;
    startGo(this, h, o.d, F.target);
  }

  // A player of the new offense is going to the disc on the ground.
  pickup() {
    const p = this.players[this.picker];
    if (Math.hypot(p.x - this.disc.x, p.y - this.disc.y) < 0.8 && Math.hypot(p.vx, p.vy) < 3 && !p.down) {
      // with a play to run they stand over the disc until the team is lined up (or it has been long enough)
      const run = this.liningUp();
      const set = run && linedUp(this, run);
      if (run && !set && this.t - run.since < LINE_WAIT) return;
      this.holder = p.id;
      this.picker = null;
      this.heldSince = this.t;
      this.ready = false;
      this.stallStart = null;
      this.phase = 'live';
      assignRoles(this);
      if (run) {
        if (set) this.stats[p.team].plays.set++;
        this.startPlay(this.disc);
      }
    }
  }

  // ---- outcomes --------------------------------------------------------------
  complete(p, s, how) {
    if (this.flight && this.flight.pull) return this.pullEnd('catch', p, s);
    const T = this.lastThrow;
    const st = this.stats[p.team];
    if (!inBounds(s.x, s.y)) return this.turnover('out', s, p, how);
    st.completions++;
    if (T.huck) st.huckCompletions++;
    this.bump(p.team, 'completions');
    if (T.huck) this.bump(p.team, 'huckCompletions');
    if (T.brk) st.breakCompletions[T.brk]++;
    if (T.bend) st[T.brk === 'io' ? 'curvedIOCompletions' : 'curvedCompletions']++;
    if (T.brk && T.d >= LONG_BREAK) {
      st.long[T.brk][1]++;
      if (T.bend) st.long[T.brk === 'io' ? 'curvedIO' : 'curved'][1]++;
    }
    if (T.chain) st.chainCompletions++;
    if (T.piv) st.pivotCompletions++;
    if (T.reset) st.resets.c++;
    if (T.dumped) st.resets.ruleC++;
    if (T.key && st.opts[T.key]) st.opts[T.key][2]++;
    if (T.play) st.plays.completions++;
    const from = this.players[T.from];
    const yd = Math.round((this.dir[p.team] * (s.y - T.y0)) / YD);
    this.flight = null;
    if (this.inEndzone(p.team, s.y)) {
      st.goals++;
      this.bump(p.team, 'goals');
      if (T.play) st.plays.goals++;
      this.score[p.team]++;
      this.closeGround(p.team, 1);
      this.log('goal', `Goal ${this.cfg.teams[p.team].name}! ${this.name(from)} to ${this.name(p)}`, { team: p.team, at: { x: s.x, y: s.y } });
      this.points.push({ ...this.point, end: this.t, scorer: p.team, hold: p.team === this.point.receiving });
      this.holder = p.id;
      this.phase = 'score';
      this.resumeAt = this.t + 2.5;
      return;
    }
    this.log('pass', `${this.name(from)} to ${this.name(p)}, ${yd >= 0 ? '+' : ''}${yd} yd${how && how !== 'stand' ? ` (${how})` : ''}`, { team: p.team, at: { x: s.x, y: s.y } });
    this.holder = p.id;
    this.heldSince = this.t;
    this.ready = false;
    this.stallStart = null;
    this.phase = 'live';
    assignRoles(this);
  }

  // type: block / drop / incomplete / out / stall. by = the player who made the play.
  turnover(type, at, by, how) {
    const pull = !!(this.flight && this.flight.pull);
    if (pull && type === 'incomplete') return this.pullEnd('land', null, at);
    const lost = this.offense;
    const st = this.stats[lost];
    const T = this.lastThrow;
    if (type === 'stall') this.ground[lost].open.push(this.toGoal(lost, at.y));
    this.closeGround(lost, 0);
    const key = type === 'block' ? (how === 'mark' ? 'markBlock' : 'block') : type === 'incomplete' ? 'throwaway' : type;
    st.turnovers[key]++;
    this.bump(lost, 'turnovers');
    this.point.turnovers++;
    // lost on the play: a stall while it was on, or a throw made during it
    if (type === 'stall' ? this.run && this.run.t0 != null : T && T.play && !pull) st.plays.turnovers++;
    const team = this.cfg.teams[lost].name;
    const text =
      type === 'stall'
        ? `Stall: ${this.name(at)} held it too long`
        : type === 'block'
          ? how === 'mark'
            ? `Hand block by ${by ? this.name(by) : 'the mark'}`
            : `Block by ${this.name(by)}${how && how !== 'stand' ? ` (${how})` : ''}`
          : type === 'drop'
            ? `${pull ? 'Dropped pull' : 'Drop'} by ${this.name(by)}${how && how !== 'stand' ? ` (${how})` : ''}`
            : type === 'out'
              ? `Caught out of bounds by ${this.name(by)}`
              : `Throwaway by ${T ? this.name(this.players[T.from]) : team}`;
    this.offense = 1 - lost;
    // The disc is played from where it stopped: in bounds, and not in an end zone.
    this.disc = { x: clamp(at.x, 0.5, W - 0.5), y: clamp(at.y, EZ, L - EZ) };
    this.log('turnover', text, { team: lost, kind: key, at: { ...this.disc } });
    this.flight = null;
    this.pending = null;
    this.holder = null;
    this.pivFor = null;
    this.stallStart = null;
    this.lastBest = null;
    this.off[this.offense] = { cutter: null, nextCutAt: this.t + 0.5 };
    for (const p of this.teamPlayers(this.offense)) p.oc = { state: 'hold' };
    this.stats[this.offense].possessions++;
    this.bump(this.offense, 'poss');
    this.callPlay('turnover', null); // the new offense's play, if it runs one off a turnover
    this.sendPicker();
  }

  afterGoal() {
    const scorer = this.players[this.holder].team;
    if (this.score[scorer] >= this.cfg.gameTo) {
      this.phase = 'over';
      this.log('over', `${this.cfg.teams[scorer].name} win ${this.score[scorer]}–${this.score[1 - scorer]}`, { team: scorer });
      return;
    }
    this.dir = [-this.dir[0], -this.dir[1]]; // swap ends
    this.startPoint(1 - scorer);
  }

  // ---- for drawing -----------------------------------------------------------
  discNow() {
    if (this.flight) return sampleAt(this.flight.samples, this.t - this.flight.t0);
    if (this.holder != null) {
      const h = this.players[this.holder];
      // where the pivot has it
      if (this.piv && this.pivFor === h.id) return { x: h.x + this.piv.x, y: h.y + this.piv.y, z: 1.0 };
      return { x: h.x + NEUTRAL * this.openX(h.team), y: h.y, z: 1.0 };
    }
    if (this.pulling) {
      const p = this.players[this.pulling.puller];
      return { x: p.x + 0.35, y: p.y, z: 1.0 };
    }
    return { x: this.disc.x, y: this.disc.y, z: 0.02 };
  }

  snapshot() {
    const thrownAgo = this.thrownAt != null ? this.t - this.thrownAt : 99;
    return {
      t: this.t,
      phase: this.phase,
      score: [...this.score],
      offense: this.offense,
      dir: [...this.dir],
      openX: this.openX(this.offense),
      // the steady wind: its direction in field coordinates and the speed that was set (null in still air)
      air: this.wind.speed ? { x: this.wind.x, y: this.wind.y, mph: this.cfg.wind.mph } : null,
      stall: this.stall,
      counting: this.stallStart != null && this.phase === 'live',
      holder: this.holder,
      picker: this.picker,
      disc: this.discNow(),
      inAir: !!this.flight,
      // the line the disc is flying, over the ground (a curved throw shows as one)
      path: this.flight ? (this.flight.track ??= this.flight.samples.filter((q, i) => i % 5 === 0).map((q) => [Math.round(q.x * 100) / 100, Math.round(q.y * 100) / 100])) : null,
      pull: this.pulling ? this.pulling.puller : this.flight && this.flight.pull ? this.flight.thrower : null,
      // how open each direction is past the mark (see mark.js)
      cone: this.holder != null && this.phase === 'live' ? markCone(this, this.players[this.holder]) : null,
      marking: this.holder != null && this.phase === 'live' ? markNow(this, 1 - this.players[this.holder].team) : null,
      // the thrower's pivot: where the disc is from the pivot foot, and what is lined up
      piv: this.holder != null && this.phase === 'live' && this.piv && this.pivFor === this.holder ? { x: this.piv.x, y: this.piv.y } : null,
      // the throw being made: decided and let go at these times (for drawing the wind-up)
      wind: this.pending && this.phase === 'live' ? { from: this.pending.decidedAt, at: this.releaseAt } : null,
      // the throw just made (for drawing the follow-through)
      threw: this.threw && this.t - this.threw.t < 0.6 && this.flight && !this.flight.pull ? this.threw : null,
      scored: this.phase === 'score' ? this.holder : null,
      show: this.holder != null && this.phase === 'live' && this.show ? { ux: this.show.ux, uy: this.show.uy, side: this.show.side, fake: this.show.fake && !this.pending } : null,
      target: this.flight ? this.flight.target : this.pending ? { x: this.pending.Cx, y: this.pending.Cy } : null,
      receiver: this.flight ? this.flight.receiver : this.pending ? this.pending.to : null,
      look: this.lastBest && this.phase === 'live' && !this.pending ? { to: this.lastBest.to, p: this.lastBest.p, x: this.lastBest.Cx, y: this.lastBest.Cy } : null,
      hold: this.holder != null && this.phase === 'live' ? holdValue(this, this.players[this.holder], this.stall) : null,
      // a set play: being lined up for (on: false) or run
      play: this.run ? { team: this.run.team, on: this.run.t0 != null, tau: this.run.t0 != null ? this.t - this.run.t0 : null, label: this.run.play.label } : null,
      players: this.players.map((p) => ({
        id: p.id,
        off: !!p.off,
        team: p.team,
        n: p.n,
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        lift: airLift(p.air, this.t),
        down: p.down,
        dive: p.down && p.dive ? { age: this.t - p.downAt, ux: p.dive.ux, uy: p.dive.uy } : null,
        stride: p.stride,
        ax: p.acc[0],
        ay: p.acc[1],
        arms: p.id === this.holder ? (this.pending ? 'cock' : 'hold') : this.flight && p.id === this.flight.thrower && thrownAgo < 0.5 ? 'follow' : p.arms,
        role: p.team === this.offense ? p.role : 'def',
        cut: p.team === this.offense && p.oc.state === 'cut' ? p.oc.kind : null,
        to: p.team === this.offense && p.oc.state === 'cut' && p.oc.spot ? { x: p.oc.spot.x, y: p.oc.spot.y } : null,
      })),
      stats: this.stats,
    };
  }
}
