// The play workshop's drill: one possession that starts with a set play
// (plays.js), from a chosen start, over and over. It is the set drill with the
// offense on a script for the length of the play; after that the team carries
// on with its ordinary set until the possession ends.
//
// `cfg.drill.hold` is the editor's mode: the thrower keeps the disc, so the
// play can be looked at step by step with the defense reacting to it.
import { SetDrill, defaultSetDrillConfig } from './setdrill.js';
import { assignRoles } from './offense.js';
import { PLAYS, fillPlay, playSpot, playTick } from './plays.js';

const HOLD_STALL = 9; // in the editor's mode the count stops here, so nobody is stalled

export function defaultPlayDrillConfig() {
  const cfg = defaultSetDrillConfig();
  cfg.drill = { out: 45, across: 0, play: PLAYS.example, hold: false };
  return cfg;
}

export class PlayDrill extends SetDrill {
  get play() {
    return (this.filledPlay ??= fillPlay(this.cfg.drill.play));
  }

  lineUp() {
    super.lineUp();
    this.playT0 = this.liveAt; // the play's clock starts when the disc is checked in
    this.playOver = false;
    for (let n = 1; n <= 7; n++) (this.stats[0].opts[`P${n}`] ??= [0, 0, 0])[0]++;
  }

  // The offense where the play lines them up (player 1 has the disc), the defense on them.
  setAt(receiving, ref) {
    super.setAt(receiving, ref);
    this.teamPlayers(receiving).forEach((p, i) => {
      if (!i) return;
      const s = playSpot(this, receiving, ref, this.play.players[i].at);
      p.x = s.x;
      p.y = s.y;
    });
    this.coverUp(receiving, ref);
  }

  get tau() {
    return this.t - this.playT0;
  }

  moveOffense(skip) {
    if (!this.playOver && this.tau < this.play.length - 1e-9) return playTick(this, skip, this.play, this.playT0, this.at);
    if (!this.playOver) {
      // the play has run: from here the team's set takes over, from wherever everyone is
      this.playOver = true;
      for (const p of this.teamPlayers(0)) {
        p.oc = { state: 'hold' };
        p.lastCut = -1e9;
      }
      assignRoles(this);
      this.off[0].nextCutAt = this.t;
    }
    super.moveOffense(skip);
  }

  live() {
    const hold = !!this.cfg.drill.hold;
    this.noThrow = hold;
    if (hold && this.stallStart != null && this.stall > HOLD_STALL) this.stallStart = this.t - HOLD_STALL;
    // a called first look: until its time the thrower who started with the disc throws to that player or holds
    // (not past stall 7: a call is not worth a stall)
    const f = this.play.first;
    const O = this.teamPlayers(0);
    this.throwOnlyTo = f && !this.playOver && this.tau < f.until && this.holder === O[0].id && this.stall < 7 ? O[f.n - 1].id : null;
    super.live();
  }

  endRep(result, logged) {
    // did it end on the play: on a throw to a player who was on the script, or a stall before the play was over
    const T = this.lastThrow;
    const onPlay = result === 'time' ? false : result === 'stall' ? !this.playOver : !!(T && /^P\d$/.test(T.key || ''));
    super.endRep(result, logged);
    this.reps[this.reps.length - 1].onPlay = onPlay;
  }

  summary() {
    const R = this.reps || [];
    return {
      ...super.summary(),
      play: {
        goals: R.filter((r) => r.onPlay && r.result === 'goal').length,
        turnovers: R.filter((r) => r.onPlay && r.result !== 'goal').length,
      },
    };
  }

  snapshot() {
    return { ...super.snapshot(), tau: this.tau, playOn: !this.playOver && this.phase !== 'score' };
  }
}

// Run n possessions headless and return the summary.
export function runPlayReps(cfg, tables, n) {
  const G = new PlayDrill(cfg, tables);
  const limit = n * 1400;
  for (let k = 0; G.reps.length < n && k < limit; k++) G.step();
  return G.summary();
}

// For the editor: run the play to time `t` with the thrower holding the disc.
// Returns the snapshot at that time (t < 0: lined up, before the disc is in)
// and where every offensive player is each quarter second of the whole play.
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
  for (let k = 0; k <= n; k++) {
    track.push(G.teamPlayers(0).map((p) => [p.x, p.y]));
    if (!snap && k * SUB >= t - 1e-9) snap = G.snapshot();
    if (k < n) for (let j = 0; j < per; j++) G.step();
  }
  return { snap: snap || G.snapshot(), track, sub: SUB, at: G.at, length: G.play.length };
}
