// The pull: a long, hanging throw from the pulling team's goal line. The
// release is found by trying a spread of launch angles with the puller's arm
// and keeping the one that goes far and hangs; how far it goes is the arm's
// doing, not a set distance. In wind it is chosen and flown in the wind.
import { simulateDisc, RELEASE_Z } from '../core/flight.js';
import { gusty } from './wind.js';

const DEG = Math.PI / 180;
const CALM = { x: 0, y: 0 };
const AIM_ERR = 0.13; // the puller's direction error, radians (about 7 m at 55 m)
const SPEED_ERR = 0.04;
const RUN_DOWN = 7; // how fast a team covers a pull, m/s
// A pull is a different throw from a pass (a run-up, the whole body): its release
// speed is the puller's own, m/s. Fitted to Jason's pulls into a 15 mph wind:
// 50 yd from a good puller, 60 from a very good one, 70 from an elite one
// (tools/pulls.mjs). In still air they go about 60, 70 and 85 yd.
export const PULLERS = { good: { label: 'Good', speed: 29 }, vgood: { label: 'Very good', speed: 36 }, elite: { label: 'Elite', speed: 50 } };
export const pullSpeed = (level) => (PULLERS[level] || PULLERS.good).speed;
const cache = new Map();

const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

function fly(S, speed, hx, hy, x, y, wind = CALM) {
  return simulateDisc({ x, y, z: RELEASE_Z, speed, hx, hy, elev: S.el * DEG, pitch: (S.el + S.aoa) * DEG, roll: S.roll, spin: 1 }, wind, 14);
}

// The best pulling release for an arm: [launch angle, nose angle, tilt], in the
// steady wind, pulling toward +y (hy = 1) or -y.
function bestPull(power, wind = CALM, hy = 1) {
  const key = wind.x || wind.y ? `${power}|${wind.x}|${wind.y}|${hy}` : power;
  if (cache.has(key)) return cache.get(key);
  let best = null;
  const windy = !!(wind.x || wind.y);
  // in wind a puller also has lower launches and more edge to choose from
  for (const el of windy ? [6, 9, 12, 16, 20, 24, 28, 33] : [12, 16, 20, 24, 28, 33]) {
    for (const aoa of [0, 4, 8]) {
      for (const roll of windy ? [0.12, 0, -0.12, -0.25, -0.4] : [0, -0.12, -0.25]) {
        const S = { el, aoa, roll };
        const T = fly(S, power, 0, windy ? hy : 1, 0, 0, wind);
        const e = T[T.length - 1];
        // far, and hanging; in wind, far down the field, and not carried off to the side
        const range = windy ? e.y * hy : Math.hypot(e.x, e.y);
        // (hang is worth having only while the pulling team is still running down under it)
        const score = windy ? range + 2.5 * Math.min(e.t, range / RUN_DOWN) - Math.abs(e.x) : range + 2.5 * e.t;
        if (!best || score > best.score) best = { ...S, range, hang: e.t, score };
      }
    }
  }
  cache.set(key, best);
  return best;
}

// A pull from p aimed to land at (tx, ty), with the puller's error.
export function makePull(G, p, tx, ty) {
  const power = p.th.pull ?? p.th.power;
  const wind = G.wind || CALM;
  const S = bestPull(power, wind, ty >= p.y ? 1 : -1);
  const want = Math.hypot(tx - p.x, ty - p.y);
  let speed = power;
  let [hx, hy] = [(tx - p.x) / want, (ty - p.y) / want];
  for (let i = 0; i < 4; i++) {
    const T = fly(S, speed, hx, hy, p.x, p.y, wind);
    const e = T[T.length - 1];
    const got = Math.hypot(e.x - p.x, e.y - p.y);
    // turn the release by how far off line it came down, and take pace off if it is long
    let off = Math.atan2(ty - p.y, tx - p.x) - Math.atan2(e.y - p.y, e.x - p.x);
    if (off > Math.PI) off -= 2 * Math.PI;
    else if (off < -Math.PI) off += 2 * Math.PI;
    if (wind.x || wind.y) off = Math.max(-0.5, Math.min(0.5, off)); // a wind can carry it a long way off: turn a step at a time
    [hx, hy] = rot(hx, hy, off);
    speed = Math.min(power, speed * Math.pow(want / Math.max(5, got), 0.6));
  }
  [hx, hy] = rot(hx, hy, G.rng.gauss() * AIM_ERR);
  speed = Math.min(power * 1.03, speed * (1 + G.rng.gauss() * SPEED_ERR));
  return { samples: fly(S, speed, hx, hy, p.x, p.y, gusty(wind, G.rng)), roll: S.roll };
}
