// Shared constants and small helpers for the 7-on-7 game.
import { FIELD, defaultAttrs, defaultConfig } from '../core/config.js';

export const W = FIELD.width;
export const L = FIELD.length;
export const EZ = FIELD.endzone;
export const PER_TEAM = 7;
export const STALL_MAX = 10;
export const MARK_DIST = 3; // the stall count runs while a defender is this close, m
export const OUT_MARGIN = 4; // how far past the lines a player can run, m
export const BODY = 0.7; // two players can't be closer than this, m
// Rain, on the disc (on the feet: FOOTING in move.js): a catch is dropped this many times as often, and a throw's
// aim error is this many times as large. For everyone.
export const WET_DISC = { drops: 2, aim: 1.2 };

// The value of field position, as the drill's thrower judges it.
export const VALUE_CFG = { value: defaultConfig().value };

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Everyone plays both ways, so a player has the drill's cutter and defender
// attributes together. `reactO` = how fast they react to a throw meant for them.
export function playerAttrs() {
  const c = defaultAttrs('cutter');
  return { ...defaultAttrs('defender'), catch: c.catch, reactO: c.reaction, mark: 0.5 };
}

// The drill's thrower, with a game thrower's patience: holding the disc is
// worth a little less than its position (any pass thrown later carries risk
// too), and early in the count only a pass rated at least pMin is thrown.
export function throwerAttrs() {
  return { ...defaultConfig().thrower, pMin: 0.75, margin: -0.06, brk: 0.5 };
}

export const inBounds = (x, y) => x >= 0 && x <= W && y >= 0 && y <= L;
