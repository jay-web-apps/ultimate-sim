// Wind in the 7-on-7 game: one steady wind for the field, and gusts.
//
// The disc model (src/core/flight.js) flies in wind already. What the game
// adds is here: the wind as a vector in field coordinates, the throw tables a
// thrower plans with (built for the wind along each throw's direction), and
// the size of a gust. Nothing here tells anyone what to do in wind.
import { buildThrowTable } from '../core/flight.js';
import { MPH } from '../core/config.js';

export const GUST = 0.2; // a gust's size per axis, as a share of the wind speed (the drill's number)
// How far a gust moves a disc, per axis: this many metres for each 1 m/s of
// gust, times the flight time to this power (the drill's fit from the disc model).
export const GUST_PUSH = [0.36, 1.44];
export const WIND_AIM = 0.02; // aim error added for each 1 m/s of wind (the drill's number)
// The disc model slows a disc more than a real one is slowed, so a wind moves it
// more: a full-power throw that goes 57 m in still air goes 24 m into 15 mph and
// 84 m with it. The game's disc therefore feels only this share of the wind that
// is set. The share is fitted to Jason's pulls into a 15 mph wind (70 yd from an
// elite puller, 60 from a very good one, 50 from a good one; pull.js has the
// three arms): at 0.6, the first guess, no arm got a pull past 43 m. A full throw
// now goes 57 m -> 49 m into 15 mph and 65 m with it. tools/windrange.mjs and
// tools/pulls.mjs print the distances.
export const FELT = 0.25;
const PARTS = 2; // tables are built for the wind along the throw in this many steps each way: full, half, none

// cfg.wind = { mph, dir, gust } (gust: a gust's size as a share of the wind, 0.2 if not given). dir in degrees: 0 = blowing toward +y (the way team 0
// attacks at the start of the game), 90 = toward +x, 180 = toward -y.
export function windVector(w) {
  const real = Math.max(0, Number(w && w.mph) || 0) * MPH;
  const speed = FELT * real; // what the disc feels
  const a = ((Number(w && w.dir) || 0) * Math.PI) / 180;
  return real > 0 ? { x: Math.sin(a) * speed, y: Math.cos(a) * speed, speed, real, gust: (w.gust ?? GUST) * speed } : { x: 0, y: 0, speed: 0, real: 0, gust: 0 };
}

// Throw tables for a wind: for the whole wind along the throw, half of it and none, both ways, all of
// them built when the wind is set (about half a second each) and kept. The
// crosswind part is dealt with when the throw is aimed. `calm` is the game's
// still-air tables; its downfield table is the one for no wind along the throw.
const cache = new Map();
function along(w, vMax, calm) {
  if (w === 0) return calm.forDir(0, 1);
  const key = `${w.toFixed(3)}|${vMax}`;
  if (!cache.has(key)) cache.set(key, buildThrowTable({ windY: w, vMax }));
  return cache.get(key);
}
// How far a table's throws reach: the longest distance any of its releases gets to at catching height, m.
const reaches = new WeakMap();
export function reachOf(table) {
  if (!reaches.has(table)) {
    let d = table.maxD;
    while (d > 2 && !table.byD[d].length) d--;
    reaches.set(table, d);
  }
  return reaches.get(table);
}
export function windTables(wind, calm) {
  const vMax = Math.floor(calm.power ?? 30);
  const step = wind.speed / PARTS;
  for (let k = -PARTS; k <= PARTS; k++) along(k * step, vMax, calm);
  const still = reachOf(calm.forDir(0, 1));
  return {
    maxD: calm.maxD,
    power: calm.power,
    // How hard a throw planned with `table` has to be thrown, against the same distance in still air:
    // the arm's reach in still air over its reach in this table's wind (more than 1 into the wind).
    effort(table) {
      return still / reachOf(table);
    },
    forDir(hx, hy) {
      return along(Math.max(-PARTS, Math.min(PARTS, Math.round((wind.x * hx + wind.y * hy) / step))) * step, vMax, calm);
    },
  };
}

// The wind one throw actually flies in: the steady wind and a gust. Draws from
// the game's random numbers only when there is wind.
export function gusty(wind, rng) {
  if (!wind.gust) return wind;
  return { x: wind.x + rng.gauss() * wind.gust, y: wind.y + rng.gauss() * wind.gust };
}
