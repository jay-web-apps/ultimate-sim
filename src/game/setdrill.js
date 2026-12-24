// The set workshop's drill: one possession of a set, from a chosen start, over
// and over. The same players, thrower, mark and defense as the 7-on-7 game (it
// extends Game); a possession ends with a goal, a turnover, or after a while.
// Team 0 is always the offense, attacking +y.
import { YD } from '../core/config.js';
import { Game } from './game.js';
import { W, L, EZ, clamp } from './rules.js';
import { defaultTeam } from './sets.js';

const PAUSE = 1.2; // between possessions, s
const LONGEST = 45; // a possession is stopped after this long, s

export function defaultSetDrillConfig() {
  return {
    seed: 1,
    dt: 0.05,
    gameTo: 1e9,
    start: 'pull',
    teams: [defaultTeam('Offense'), defaultTeam('Defense')],
    // out: how far the disc starts from the goal line being attacked, yd.
    // across: -1 = on the break sideline, 0 = the middle, 1 = the open sideline.
    // small: 0 = all seven; 2 or 3 = only the thrower and the first one or two handler positions, each with
    // a defender (the handler workshop). A rep then ends with the first completed pass.
    // count: the stall count a possession starts at.
    drill: { out: 45, across: 0, small: 0, count: 0 },
  };
}

// Where the disc starts, for a drill set up like this (openX = +1 or -1).
export function startSpot(drill, openX) {
  return { x: W / 2 + openX * clamp(drill.across, -1, 1) * (W / 2 - 4), y: clamp(L - EZ - drill.out * YD, EZ, L - EZ - 5) };
}

export class SetDrill extends Game {
  teamPlayers(team) {
    const all = super.teamPlayers(team);
    return this.small ? all.filter((p) => !p.off) : all;
  }

  bodyBusy(p) {
    return p.off ? true : super.bodyBusy(p);
  }

  // Set up one possession (the game calls this where it would line up for a pull).
  lineUp() {
    this.reps ??= [];
    this.at = startSpot(this.cfg.drill, this.openX(0));
    // the handler workshop: the thrower and one or two handlers, and their defenders; the rest wait off the field
    const n = Number(this.cfg.drill.small) || 0;
    this.small = n === 2 || n === 3 ? n : 0;
    for (const p of this.players) {
      p.off = this.small ? (p.team === 0 ? p.id : p.man) >= this.small : false;
      if (p.off) {
        p.x = -60 - 3 * p.id;
        p.y = 0;
        p.vx = 0;
        p.vy = 0;
      }
    }
    this.counted = false;
    this.setAt(0, this.at);
    this.pulling = null;
    this.liveAt = this.t + 1;
    this.began = this.t;
  }

  live() {
    if (this.t - this.began > LONGEST && !this.pending) {
      this.log('turnover', `${this.reps.length + 1}. Stopped after ${LONGEST} s`, { team: 0, kind: 'time' });
      return this.endRep('time');
    }
    // the count already this far when the possession starts
    if (!this.counted && this.stallStart == null && this.cfg.drill.count) this.stallStart = this.t - this.cfg.drill.count;
    this.counted = true;
    super.live();
  }

  complete(p, s, how) {
    const n = this.reps.length;
    super.complete(p, s, how);
    if (this.reps.length > n) return; // caught out of bounds: already counted as a turnover
    if (this.phase === 'score') {
      // the base game logged the goal; count the possession
      this.endRep('goal', true);
    } else if (this.small && this.holder === p.id) {
      // the handler workshop: the reset is caught, and that is the rep
      const T = this.lastThrow;
      const gain = (p.y - this.at.y) / YD;
      const side = (-this.openX(0) * (p.x - this.at.x)) / YD; // toward the break side
      const what = T && T.key ? T.key : 'other';
      this.log('reset', `${this.reps.length + 1}. Reset at stall ${T ? Math.floor(T.stall) : '?'}: ${gain >= 0 ? '+' : '−'}${Math.abs(Math.round(gain))} yd, ${Math.abs(Math.round(side))} yd to the ${side >= 0 ? 'break' : 'open'} side`, { team: 0 });
      this.endRep('reset', false, { side, stall: T ? T.stall : 0, what });
    }
  }

  turnover(type, at, by, how) {
    const key = type === 'block' ? (how === 'mark' ? 'markBlock' : 'block') : type === 'incomplete' ? 'throwaway' : type;
    this.stats[0].turnovers[key]++;
    const text = { block: 'Blocked', markBlock: 'Hand-blocked by the mark', drop: 'Dropped', throwaway: 'Thrown away', out: 'Caught out of bounds', stall: 'Stalled' }[key];
    this.disc = { x: clamp(at.x, 0.5, W - 0.5), y: clamp(at.y, 0.5, L - 0.5) };
    this.holder = null;
    this.log('turnover', `${this.reps.length + 1}. ${text} after ${this.point.throws} throw${this.point.throws === 1 ? '' : 's'}`, { team: 0, kind: key });
    this.endRep(key);
  }

  endRep(result, logged, more) {
    const where = this.holder != null ? this.players[this.holder] : this.disc;
    const rep = { result, throws: this.point.throws, time: this.t - this.began, gain: (where.y - this.at.y) / YD, ...more };
    this.reps.push(rep);
    if (logged) this.events[this.events.length - 1].text = `${this.reps.length}. Goal in ${rep.throws} throw${rep.throws === 1 ? '' : 's'}`;
    this.flight = null;
    this.pending = null;
    this.pivFor = null;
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
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const st = this.stats[0];
    return {
      reps: n,
      goals: count((r) => r.result === 'goal'),
      turnovers: { ...st.turnovers },
      stopped: count((r) => r.result === 'time'),
      throws: st.throws,
      completions: st.completions,
      perRep: mean(R.map((r) => r.throws)),
      time: mean(R.map((r) => r.time)),
      gain: mean(R.map((r) => r.gain)),
      counters: st.counters,
      opts: st.opts,
      ...(this.small ? this.resets(R) : {}),
    };
  }

  // The handler workshop's counts: resets caught, where, and when in the count.
  resets(R) {
    const ok = R.filter((r) => r.result === 'reset');
    const mean = (f) => (ok.length ? ok.reduce((a, r) => a + f(r), 0) / ok.length : 0);
    const n = (f) => ok.filter(f).length;
    return {
      small: this.small,
      resets: ok.length,
      resetGain: mean((r) => r.gain),
      resetSide: mean((r) => r.side),
      resetStall: mean((r) => r.stall),
      // where the disc went: upfield (3 yd or more gained), across to the break side (5 yd or more), across to the open side, or just back
      where: { up: n((r) => r.gain >= 3), brk: n((r) => r.gain < 3 && r.side >= 5), open: n((r) => r.gain < 3 && r.side <= -5), back: n((r) => r.gain < 3 && Math.abs(r.side) < 5) },
      late: n((r) => r.stall >= 8), // let go at stall 8 or later
    };
  }

  snapshot() {
    const s = super.snapshot();
    return { ...s, scored: this.phase === 'score' ? this.holder : null, drill: this.summary(), at: this.at };
  }
}

// Run n possessions headless and return the summary.
export function runSetReps(cfg, tables, n) {
  const G = new SetDrill(cfg, tables);
  const limit = n * 1400;
  for (let k = 0; G.reps.length < n && k < limit; k++) G.step();
  return G.summary();
}
