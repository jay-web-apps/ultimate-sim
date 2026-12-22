// The pull: a long, hanging throw from the pulling team's goal line. The
// release is found by trying a spread of launch angles with the puller's arm
// and keeping the one that goes far and hangs; how far it goes is the arm's
// doing, not a set distance.
import { simulateDisc, RELEASE_Z } from '../core/flight.js';

const DEG = Math.PI / 180;
const CALM = { x: 0, y: 0 };
const AIM_ERR = 0.13; // the puller's direction error, radians (about 7 m at 55 m)
const SPEED_ERR = 0.04;
const cache = new Map();

const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

function fly(S, speed, hx, hy, x, y) {
  return simulateDisc({ x, y, z: RELEASE_Z, speed, hx, hy, elev: S.el * DEG, pitch: (S.el + S.aoa) * DEG, roll: S.roll, spin: 1 }, CALM, 14);
}

// The best pulling release for an arm: [launch angle, nose angle, tilt].
function bestPull(power) {
  if (cache.has(power)) return cache.get(power);
  let best = null;
  for (const el of [12, 16, 20, 24, 28, 33]) {
    for (const aoa of [0, 4, 8]) {
      for (const roll of [0, -0.12, -0.25]) {
        const S = { el, aoa, roll };
        const T = fly(S, power, 0, 1, 0, 0);
        const e = T[T.length - 1];
        const range = Math.hypot(e.x, e.y);
        const score = range + 2.5 * e.t; // far, and hanging
        if (!best || score > best.score) best = { ...S, range, hang: e.t, score };
      }
    }
  }
  cache.set(power, best);
  return best;
}

// A pull from p aimed to land at (tx, ty), with the puller's error.
export function makePull(G, p, tx, ty) {
  const power = p.th.power;
  const S = bestPull(power);
  const want = Math.hypot(tx - p.x, ty - p.y);
  let speed = power;
  let [hx, hy] = [(tx - p.x) / want, (ty - p.y) / want];
  for (let i = 0; i < 4; i++) {
    const T = fly(S, speed, hx, hy, p.x, p.y);
    const e = T[T.length - 1];
    const got = Math.hypot(e.x - p.x, e.y - p.y);
    // turn the release by how far off line it came down, and take pace off if it is long
    const off = Math.atan2(ty - p.y, tx - p.x) - Math.atan2(e.y - p.y, e.x - p.x);
    [hx, hy] = rot(hx, hy, off);
    speed = Math.min(power, speed * Math.pow(want / Math.max(5, got), 0.6));
  }
  [hx, hy] = rot(hx, hy, G.rng.gauss() * AIM_ERR);
  speed = Math.min(power * 1.03, speed * (1 + G.rng.gauss() * SPEED_ERR));
  return { samples: fly(S, speed, hx, hy, p.x, p.y), roll: S.roll };
}
