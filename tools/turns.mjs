// What a change of direction costs in the game's movement model (src/game/move.js),
// against the drill's rule used as it was before 2026-12-23 (brake first, no planning).
// A runner comes 12 m into a corner at a pace, turns, and runs 12 m out.
//   node tools/turns.mjs [wet]
import { applyControl, steerVelocity } from '../src/core/physics.js';
import { playerAttrs } from '../src/game/rules.js';
import { push, runToward, turnIn, setFooting } from '../src/game/move.js';

const field = process.argv[2] === 'wet' ? 'wet' : 'dry';
const base = playerAttrs();
const A = playerAttrs();
setFooting(A, base, field);
const dt = 0.05;
const IN = 12;
const OUT = 12;

function run(mode, deg, pace) {
  const th = (deg * Math.PI) / 180;
  const nx = Math.sin(th);
  const ny = Math.cos(th);
  const v = pace * A.vmax;
  const corner = { x: 0, y: 0 };
  const end = { x: nx * 40, y: ny * 40 };
  const p = { x: 0, y: -IN, vx: 0, vy: v };
  let leg = 0;
  let t = 0;
  let slowest = v;
  let wide = 0; // farthest from the two straight lines of the path
  let past = 0; // farthest carried on beyond the corner along the old line
  while (t < 12) {
    if (mode === 'before') {
      if (leg === 0 && Math.hypot(p.x, p.y) < 1.2) leg = 1; // as the cuts did: turn on reaching the spot
      const to = leg ? end : corner;
      const d = Math.hypot(to.x - p.x, to.y - p.y);
      const a = steerVelocity(p, ((to.x - p.x) / d) * v, ((to.y - p.y) / d) * v);
      applyControl(p, a[0], a[1], A, dt);
    } else {
      const r = runToward(p, A, leg ? end : corner, v, leg ? null : { next: end });
      if (leg === 0 && r[2] < turnIn(A, r[3])) leg = 1;
      push(p, r, A, dt);
    }
    t += dt;
    slowest = Math.min(slowest, Math.hypot(p.vx, p.vy));
    const dIn = p.y < 0 ? Math.abs(p.x) : Math.hypot(p.x, p.y);
    const al = p.x * nx + p.y * ny;
    const dOut = al > 0 ? Math.abs(p.x * ny - p.y * nx) : Math.hypot(p.x, p.y);
    wide = Math.max(wide, Math.min(dIn, dOut));
    if (deg < 179) past = Math.max(past, p.y - Math.max(0, al) * ny);
    else past = Math.max(past, p.y);
    if (leg && al >= OUT) break;
  }
  const free = (IN + OUT) / v;
  return { cost: t - free, slowest, wide, past };
}

console.log(`${field} field. A turn's cost in seconds against running the same distance straight; the slowest they get; how far off the path.`);
console.log('turn   pace    before: cost  slowest  off the path     now: cost  slowest  off the path');
for (const pace of [1, 0.8])
  for (const deg of [30, 45, 60, 90, 120, 135, 180]) {
    const a = run('before', deg, pace);
    const b = run('now', deg, pace);
    const f = (r) => `${r.cost.toFixed(2).padStart(5)} s  ${r.slowest.toFixed(1).padStart(4)} m/s  ${r.wide.toFixed(1).padStart(4)} m`;
    console.log(`${String(deg).padStart(3)}°   ${pace === 1 ? 'sprint' : 'run   '}  ${f(a)}          ${f(b)}`);
  }
