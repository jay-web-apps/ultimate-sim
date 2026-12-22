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
    drill: { out: 45, across: 0 },
  };
}

// Where the disc starts, for a drill set up like this (openX = +1 or -1).
export function startSpot(drill, openX) {
  return { x: W / 2 + openX * clamp(drill.across, -1, 1) * (W / 2 - 4), y: clamp(L - EZ - drill.out * YD, EZ, L - EZ - 5) };
}

export class SetDrill extends Game {
  // Set up one possession (the game calls this where it would line up for a pull).
  lineUp() {
    this.reps ??= [];
    this.at = startSpot(this.cfg.drill, this.openX(0));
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
    super.live();
  }

  complete(p, s, how) {
    super.complete(p, s, how);
    if (this.phase === 'score') {
      // the base game logged the goal; count the possession
      this.endRep('goal', true);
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

  endRep(result, logged) {
    const where = this.holder != null ? this.players[this.holder] : this.disc;
    const rep = { result, throws: this.point.throws, time: this.t - this.began, gain: (where.y - this.at.y) / YD };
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
