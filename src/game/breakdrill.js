// The break-mark drill: a thrower with a marker on, and one cutter coming in
// on the break side of the field and waiting there. Early in the cut the throw
// that is there is the inside-out; as the cutter gets nearer and wider it
// becomes the around.
// The same thrower, marker and disc as the 7-on-7 game (it extends Game), with
// a scripted cut instead of the team offense, one rep after another.
//
// Team 0 is the offense (player 0 throws, player 1 cuts); team 1 defends
// (player 7 marks, player 8 covers the cutter if the drill has them covered).
// Everyone else is parked off the field.
import { YD } from '../core/config.js';
import { steerArrive, steerVelocity } from '../core/physics.js';
import { push, runToward } from './move.js';
import { Game } from './game.js';
import { W, L, EZ, clamp, inBounds } from './rules.js';
import { markSpot } from './mark.js';
import { coverSpot } from './defense.js';
import { MAN_STANCES, defaultTeam } from './sets.js';

const PAUSE = 1.1; // between reps, s
const SIT = 99; // the cutter waits at the end of the cut until the rep is over, s
const REACH = 16; // the thrower's longest throw in the drill, m

export function defaultBreakConfig() {
  return {
    seed: 1,
    dt: 0.05,
    gameTo: 1e9,
    start: 'pull',
    teams: [defaultTeam('Offense'), defaultTeam('Defense')],
    // covered: a defender on the cutter. takes: the thrower throws a pass they rate at least this likely.
    // count: the stall count a rep starts at (the marker is taken to have counted that far already).
    drill: { covered: false, takes: 0.8, count: 2 },
  };
}

export class BreakDrill extends Game {
  // The drill's thrower goes by "takes" (a pass rated at least that likely), not by a team's way with long throws.
  setTeams(teams) {
    super.setTeams(teams);
    for (const t of this.cfg.teams) t.offense.shots = 'sure';
  }

  teamPlayers(team) {
    return super.teamPlayers(team).filter((p) => !p.off);
  }

  bodyBusy(p) {
    return p.off ? true : super.bodyBusy(p);
  }

  // Set up one rep (the game calls this where it would line up for a pull).
  lineUp() {
    this.reps ??= [];
    const d = this.dir[0];
    const ox = this.openX(0);
    const rng = this.rng;
    const [T, C] = [this.players[0], this.players[1]];
    const [M, D] = [this.players[7], this.players[8]];
    const covered = !!(this.cfg.drill && this.cfg.drill.covered);
    for (const p of this.players) {
      p.off = !(p === T || p === C || p === M || (covered && p === D));
      if (p.off) {
        p.x = -60 - 3 * p.id;
        p.y = 0;
      }
    }
    // the thrower a little to the open side of the middle, so the break side has room
    const at = { x: W / 2 + ox * 3, y: EZ + 25 * YD };
    T.x = at.x;
    T.y = at.y;
    T.role = 'thrower';
    T.th.pMin = (this.cfg.drill && this.cfg.drill.takes) || 0.8;
    T.th.margin = -9; // in the drill the job is the break: no weighing it against keeping the disc
    T.th.maxRange = REACH; // and it is the break to the in cut, not a long one to where the cutter starts
    C.x = at.x - ox * (6 + 2 * rng());
    C.y = at.y + d * (19 + 3 * rng());
    C.role = 'stack';
    this.at = at;
    this.holder = T.id;
    this.disc = { x: at.x, y: at.y };
    const s = markSpot(this, T, 1);
    M.x = s.x;
    M.y = s.y;
    if (covered) {
      const stance = MAN_STANCES[this.cfg.teams[1].defense.stance] || MAN_STANCES.level;
      const c = coverSpot(this, C.x, C.y, at, stance);
      D.x = c.x;
      D.y = c.y;
    }
    this.pulling = null;
    this.liveAt = this.t + 0.8;
    // The cut: a step away, then in toward a spot wide on the break side, and
    // wait there for the throw.
    const spot = { x: clamp(at.x - ox * (8 + 2 * rng()), 3, W - 3), y: at.y + d * (2.5 + 1.5 * rng()) };
    const legs = [{ wait: this.liveAt + 0.3 + 0.9 * rng() }, { dir: [ox * 0.4, d * 0.92], pace: 0.8, time: 0.35 + 0.25 * rng() }, { to: spot, pace: 1, sit: SIT }];
    C.oc = { state: 'cut', kind: 'in', legs, i: 0, t0: null };
    this.cutOn = false;
  }

  moveOffense(skip) {
    const dt = this.cfg.dt;
    const [T, C] = [this.players[0], this.players[1]];
    if (!T.busy && !skip.has(T.id)) {
      const a = steerVelocity(T, 0, 0);
      push(T, a, T.A, dt);
    }
    if (C.busy || skip.has(C.id)) return;
    const A = C.A;
    let a = steerVelocity(C, 0, 0);
    if (this.pending && this.pending.to === C.id) {
      // thrown to: keep running the line the throw is led to
      const c = this.pending.commit;
      if (c) a = steerVelocity(C, c[0] * A.vmax, c[1] * A.vmax);
    } else if (this.phase === 'live') {
      const oc = C.oc;
      while (oc.i < oc.legs.length) {
        const leg = oc.legs[oc.i];
        if (leg.wait != null) {
          if (this.t < leg.wait) break;
        } else if (leg.dir) {
          oc.t0 ??= this.t;
          if (this.t - oc.t0 < leg.time) {
            // the step away: they know when it ends and where they go next, so they slow for that turn
            const nx = oc.legs[oc.i + 1];
            a = runToward(C, A, { x: C.x + leg.dir[0] * 20, y: C.y + leg.dir[1] * 20 }, leg.pace * A.vmax, nx && nx.to ? { next: nx.to, in: leg.time - (this.t - oc.t0) } : null);
            break;
          }
        } else {
          const dx = leg.to.x - C.x;
          const dy = leg.to.y - C.y;
          const dist = Math.hypot(dx, dy);
          if (leg.sit) {
            if (dist < 0.8) oc.t0 ??= this.t; // there: wait for the throw
            if (oc.t0 == null || this.t - oc.t0 < leg.sit) {
              a = dist < 5 ? steerArrive(C, leg.to.x, leg.to.y, A) : steerVelocity(C, (dx / dist) * A.vmax, (dy / dist) * A.vmax);
              break;
            }
          } else if (dist > 1.5) {
            a = steerVelocity(C, (dx / dist) * leg.pace * A.vmax, (dy / dist) * leg.pace * A.vmax);
            break;
          }
        }
        oc.i++;
        oc.t0 = null;
      }
    }
    push(C, a, A, dt);
  }

  // The thrower waits for the cut: they look, and may pivot, but nothing is
  // thrown (and the clock that times the throw doesn't start) until the cutter
  // has turned in.
  live() {
    const C = this.players[1];
    // the count is already running when the rep starts
    if (this.stallStart == null) this.stallStart = this.t - ((this.cfg.drill && this.cfg.drill.count) || 0);
    if (!this.cutOn && (C.oc.i > 2 || (C.oc.i === 2 && Math.hypot(C.vx, C.vy) >= 2.5))) this.cutOn = true;
    this.noThrow = !this.cutOn && !this.pending;
    if (this.noThrow) this.cutAt = this.t;
    super.live();
  }

  // ---- a rep ends ---------------------------------------------------------------
  complete(p, s, how) {
    if (!inBounds(s.x, s.y)) return this.turnover('out', s, p, how);
    const T = this.lastThrow;
    const st = this.stats[0];
    st.completions++;
    if (T.brk) st.breakCompletions[T.brk]++;
    if (T.bend) st[T.brk === 'io' ? 'curvedIOCompletions' : 'curvedCompletions']++;
    if (T.piv) st.pivotCompletions++;
    this.holder = p.id;
    this.pivFor = null;
    this.endRep('complete', T);
  }

  turnover(type, at, by, how) {
    const key = type === 'block' ? (how === 'mark' ? 'markBlock' : 'block') : type === 'incomplete' ? 'throwaway' : type;
    this.stats[0].turnovers[key]++;
    this.disc = { x: clamp(at.x, 0.5, W - 0.5), y: clamp(at.y, 0.5, L - 0.5) };
    this.holder = null;
    this.endRep(key, type === 'stall' ? null : this.lastThrow);
  }

  endRep(result, T) {
    const rep = { result, ang: T ? T.ang : null, lead: T ? T.lead : null, d: T ? T.d : null, brk: T ? T.brk : null, bend: T ? T.bend || 0 : 0, stall: T ? T.stall : null, piv: T ? T.piv : false, switches: T ? T.switches : this.switches || 0, held: (T ? T.at : this.t) - (this.cutAt ?? this.t), p: T ? T.p : null };
    this.reps.push(rep);
    const what = ({ io: 'Inside-out', around: 'Around' }[rep.brk] || 'Throw') + (rep.bend ? `, curved ${rep.bend}°` : '');
    const res = { complete: 'complete', markBlock: 'hand-blocked by the mark', block: 'blocked by the defender', drop: 'dropped', throwaway: 'thrown away', out: 'caught out of bounds', stall: 'stalled' }[result];
    const text = result === 'stall' ? 'No throw: stalled' : `${what}${rep.piv ? ' off a pivot' : ''}, ${rep.held.toFixed(1)} s: ${res}`;
    this.log(result === 'complete' ? 'pass' : 'turnover', `${this.reps.length}. ${text}`, { team: 0, kind: result });
    this.flight = null;
    this.pending = null;
    this.stallStart = null;
    this.lastBest = null;
    this.phase = 'score';
    this.resumeAt = this.t + PAUSE;
  }

  afterGoal() {
    this.startPoint(0);
  }

  summary() {
    const R = this.reps || [];
    const n = R.length;
    const count = (f) => R.filter(f).length;
    const thrown = R.filter((r) => r.result !== 'stall');
    const kind = (k) => [count((r) => r.brk === k), count((r) => r.brk === k && r.result === 'complete')];
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    return {
      reps: n,
      complete: count((r) => r.result === 'complete'),
      io: kind('io'),
      around: kind('around'),
      // curved arounds and curved inside-outs: thrown, completed, mean degrees off the straight line
      curved: [count((r) => r.bend && r.brk !== 'io'), count((r) => r.bend && r.brk !== 'io' && r.result === 'complete'), mean(R.filter((r) => r.bend && r.brk !== 'io').map((r) => r.bend))],
      curvedIO: [count((r) => r.bend && r.brk === 'io'), count((r) => r.bend && r.brk === 'io' && r.result === 'complete'), mean(R.filter((r) => r.bend && r.brk === 'io').map((r) => r.bend))],
      // the stall count the throws left at: [before 2, 2 to 4, 4 to 6, 6 on], and the mean
      stalls: [count((r) => r.stall != null && r.stall < 2), count((r) => r.stall >= 2 && r.stall < 4), count((r) => r.stall >= 4 && r.stall < 6), count((r) => r.stall >= 6), mean(thrown.filter((r) => r.stall != null).map((r) => r.stall))],
      other: [count((r) => r.result !== 'stall' && !r.brk), count((r) => !r.brk && r.result === 'complete')],
      pivot: [count((r) => r.piv), count((r) => r.piv && r.result === 'complete')],
      straight: [count((r) => r.result !== 'stall' && !r.piv), count((r) => r.result === 'complete' && !r.piv)],
      handBlock: count((r) => r.result === 'markBlock'),
      block: count((r) => r.result === 'block'),
      drop: count((r) => r.result === 'drop'),
      throwaway: count((r) => r.result === 'throwaway' || r.result === 'out'),
      stall: count((r) => r.result === 'stall'),
      held: mean(thrown.map((r) => r.held)),
      switches: mean(R.map((r) => r.switches)),
      expected: mean(thrown.map((r) => r.p)),
    };
  }

  snapshot() {
    return { ...super.snapshot(), scored: null, drill: this.summary(), at: this.at };
  }
}

// Run n reps headless and return the summary.
export function runBreakReps(cfg, tables, n) {
  const G = new BreakDrill(cfg, tables);
  const limit = n * 400;
  for (let k = 0; G.reps.length < n && k < limit; k++) G.step();
  return G.summary();
}
