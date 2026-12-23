// The play workshop's drill: one possession that starts with a set play
// (plays.js), from a chosen start, over and over. It is the set drill with the
// offense on a script for the length of the play; after that the team carries
// on with its ordinary set until the possession ends.
//
// `cfg.drill.hold` is the editor's mode: the thrower keeps the disc, so the
// play can be looked at step by step with the defense reacting to it.
import { SetDrill, defaultSetDrillConfig } from './setdrill.js';
import { inBounds } from './rules.js';
import { PLAYS, fillPlay, lookFrom } from './plays.js';

const HOLD_STALL = 9; // in the editor's mode the count stops here, so nobody is stalled

export function defaultPlayDrillConfig() {
  const cfg = defaultSetDrillConfig();
  cfg.drill = { out: 45, across: 0, play: PLAYS.example, hold: false };
  return cfg;
}

// The game itself runs a play (game.js: lining up, the clock, the looks, the
// hand-over to the set). The drill supplies the play and keeps the counts.
export class PlayDrill extends SetDrill {
  get play() {
    return (this.filledPlay ??= fillPlay(this.cfg.drill.play));
  }

  // the offense always runs the drill's play
  playFor(team) {
    return team === 0 ? this.play : null;
  }

  lineUp() {
    super.lineUp();
    this.playT0 = this.liveAt; // the play's clock starts when the disc is checked in
    // each look: [thrown, completed, release times]
    this.lookTally ??= this.play.looks.map(() => ({ thrown: 0, completed: 0, skipped: 0, rel: [], left: [] }));
  }

  get tau() {
    return this.t - this.playT0;
  }

  lookSkipped(k) {
    this.lookTally[k].skipped++;
    this.lookTally[k].left.push(this.tau);
  }

  live() {
    // the editor's mode: the thrower holds the disc, except for a throw the play sets for a time
    const hold = !!this.cfg.drill.hold;
    this.onlyTimed = hold;
    if (hold && this.stallStart != null && this.stall > HOLD_STALL) this.stallStart = this.t - HOLD_STALL;
    super.live();
  }

  throwIt() {
    const k = this.run ? this.pending.look : null;
    if (k != null) {
      this.lookTally[k].thrown++;
      this.lookTally[k].rel.push(this.tau);
    }
    super.throwIt();
  }

  complete(p, s, how) {
    const T = this.lastThrow;
    if (T && T.look != null && inBounds(s.x, s.y)) this.lookTally[T.look].completed++;
    super.complete(p, s, how);
  }

  endRep(result, logged) {
    // did it end on the play: on a throw to a player who was on the script, or a stall before the play was over
    const T = this.lastThrow;
    const onPlay = result === 'time' ? false : result === 'stall' ? !!this.run : !!(T && /^P\d$/.test(T.key || ''));
    super.endRep(result, logged);
    this.reps[this.reps.length - 1].onPlay = onPlay;
  }

  summary() {
    const R = this.reps || [];
    const mid = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null);
    return {
      ...super.summary(),
      play: {
        goals: R.filter((r) => r.onPlay && r.result === 'goal').length,
        turnovers: R.filter((r) => r.onPlay && r.result !== 'goal').length,
      },
      // each look: how often it was thrown and caught, and when it left the hand (the middle one)
      looks: this.play.looks.map((q, k) => {
        const u = (this.lookTally || [])[k] || { thrown: 0, completed: 0, skipped: 0, rel: [], left: [] };
        return { ...q, start: lookFrom(this.play, k), thrown: u.thrown, completed: u.completed, skipped: u.skipped, release: mid(u.rel), leftAt: mid(u.left) };
      }),
    };
  }

  snapshot() {
    return { ...super.snapshot(), tau: this.tau, playOn: !!this.run && this.phase !== 'score' };
  }
}

// Run n possessions headless and return the summary.
export function runPlayReps(cfg, tables, n) {
  const G = new PlayDrill(cfg, tables);
  const limit = n * 1400;
  for (let k = 0; G.reps.length < n && k < limit; k++) G.step();
  return G.summary();
}

// For the editor: run the play to time `t` with the thrower holding the disc,
// except that throws the play sets for a time are thrown and played out.
// Returns the snapshot at that time (t < 0: lined up, before the disc is in),
// where every offensive player is each quarter second of the whole play, the
// passes made ({t, from, to, x0, y0, x1, y1}, players as the play numbers them),
// and, if the possession ended on the way, when and how.
export function previewPlay(cfg, tables, t) {
  const c = JSON.parse(JSON.stringify(cfg));
  c.drill.hold = true;
  const G = new PlayDrill(c, tables);
  const SUB = 0.25;
  const per = Math.round(SUB / c.dt);
  const n = Math.round(G.play.length / SUB);
  let snap = t < 0 ? G.snapshot() : null;
  for (let k = 0; k < 400 && G.t < G.playT0 - 1e-9; k++) G.step();
  const track = [];
  const passes = [];
  let seen = null;
  let ended = null;
  for (let k = 0; k <= n; k++) {
    track.push(G.teamPlayers(0).map((p) => [p.x, p.y]));
    if (!snap && k * SUB >= t - 1e-9) snap = G.snapshot();
    for (let j = 0; k < n && j < per && !ended; j++) {
      G.step();
      const T = G.lastThrow;
      if (T && T !== seen) {
        seen = T;
        const to = G.flight ? G.flight.target : G.players[T.to];
        passes.push({ t: T.at - G.playT0, from: T.from + 1, to: T.to + 1, x0: T.x0, y0: T.y0, x1: to.x, y1: to.y });
      }
      if (G.reps.length) ended = { t: G.tau, result: G.reps[0].result, text: G.events[G.events.length - 1].text.replace(/^\d+\. /, '') };
    }
  }
  return { snap: snap || G.snapshot(), track, passes, ended, sub: SUB, at: G.at, length: G.play.length };
}
