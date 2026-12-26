// Defensive setups and a team's settings, as data. Distances in metres.
import { YD } from '../core/config.js';

// The offensive sets (the playbook) are in playbook.js.
export { OFFENSE_SETS } from './playbook.js';

// Man defense: where a defender stands relative to the player they cover.
// `under` = toward the disc's end of the field (negative = deep side),
// `open` = toward the open side.
export const MAN_STANCES = {
  level: { label: 'Level, open side', under: 0, open: 1.5 * YD },
  under: { label: 'Under (take away the in cut)', under: 1.5 * YD, open: 1.0 * YD },
  deep: { label: 'Deep (take away the huck)', under: -3 * YD, open: 0.5 * YD },
};

// Which way the mark sends the throw. Forehand / backhand are for a
// right-handed thrower facing downfield.
export const FORCES = {
  forehand: { label: 'Forehand' },
  backhand: { label: 'Backhand' },
};

export function defaultTeam(name) {
  return {
    name,
    // set: a preset's name (playbook.js). custom: a whole set from the workshop, used instead when present.
    // go: throw-and-go switched on for a set that doesn't have it.
    // shots: 'chain' (the default since 2026-12-24, Jason) = a long throw is also taken when it beats what
    // keeping the disc is worth, by what the team's possessions come to (throwing.js groundOf); 'sure' = a throw is taken only when it is
    // good enough on its own.
    // plays: set plays (plays.js) to run off a dead disc, each a play or null: off the pull, off a turnover,
    // and off a turnover near the goal line being attacked. playPicks: the game page's names for them.
    offense: { set: 'vertical', custom: null, go: false, shots: 'chain', plays: { pull: null, turnover: null, goal: null }, playPicks: { pull: '', turnover: '', goal: '' } },
    // mark: where the marker stands. markPlan: later stages, [{from: stall count, mark}] in order.
    defense: { type: 'man', force: 'forehand', stance: 'level', mark: 'balanced', markPlan: [] },
    // 0..1, 0.5 = average. Every player on the team for now (per player later).
    // pull: the team's puller, 'good' | 'vgood' | 'elite' (pull.js PULLERS).
    skills: { mark: 0.5, brk: 0.5, pull: 'good' },
  };
}

export function defaultGameConfig() {
  return {
    seed: 1,
    dt: 0.05,
    gameTo: 7,
    start: 'pull', // how a point starts: 'pull', or 'brick' = the offense set at its brick mark
    field: 'dry', // or 'wet' (rain): less grip, so longer stops and slower turns (src/game/move.js), and a wet disc (WET_DISC in rules.js)
    teams: [defaultTeam('Blue'), defaultTeam('Red')],
  };
}

// A team's settings with anything missing filled in (settings saved by an older version).
export function fillTeam(t, i) {
  const b = defaultTeam(i ? 'Red' : 'Blue');
  return { name: (t && t.name) || b.name, offense: { ...b.offense, ...(t && t.offense) }, defense: { ...b.defense, ...(t && t.defense) }, skills: { ...b.skills, ...(t && t.skills) } };
}

export const SKILL_LEVELS = { 0.2: 'Weak', 0.5: 'Average', 0.8: 'Strong', 1: 'Elite' };
