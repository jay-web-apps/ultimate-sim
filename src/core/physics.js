import { FIELD } from './config.js';

// Player motion: a point mass with a "friction circle".
//  - forward acceleration tapers to zero at top speed: aAcc * (1 - v/vmax)
//  - braking up to aBrake
//  - total acceleration (turning + braking) limited by aGrip
// Change of direction is therefore not a separate rule: it costs whatever the
// grip budget makes it cost at the current speed.
export function applyControl(p, ax, ay, A, dt) {
  const s = Math.hypot(p.vx, p.vy);
  let ux, uy;
  if (s > 1e-3) {
    ux = p.vx / s;
    uy = p.vy / s;
  } else {
    const m = Math.hypot(ax, ay);
    if (m < 1e-9) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return;
    }
    ux = ax / m;
    uy = ay / m;
  }
  let par = ax * ux + ay * uy;
  let qx = ax - par * ux;
  let qy = ay - par * uy;
  if (par > 0) par = Math.min(par, A.aAcc * Math.max(0, 1 - s / A.vmax));
  else par = Math.max(par, -A.aBrake);
  const lim = Math.sqrt(Math.max(0, A.aGrip * A.aGrip - par * par));
  const q = Math.hypot(qx, qy);
  if (q > lim) {
    qx *= lim / q;
    qy *= lim / q;
  }
  p.vx += (par * ux + qx) * dt;
  p.vy += (par * uy + qy) * dt;
  const s2 = Math.hypot(p.vx, p.vy);
  if (s2 > A.vmax) {
    p.vx *= A.vmax / s2;
    p.vy *= A.vmax / s2;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
}

export function steerVelocity(p, vx, vy, tau = 0.1) {
  return [(vx - p.vx) / tau, (vy - p.vy) / tau];
}

// Go to a point and arrive there (slow down in time).
export function steerArrive(p, tx, ty, A) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return steerVelocity(p, 0, 0);
  const vs = Math.min(A.vmax, Math.sqrt(2 * A.aBrake * 0.7 * Math.max(0, d - 0.1)));
  return steerVelocity(p, (dx / d) * vs, (dy / d) * vs);
}

// Sidestep stationary players (the stack) instead of running into them.
// gain > 1 for someone who is actively looking out for them.
export function avoidObstacles(p, obstacles, ax, ay, gain = 1) {
  for (const o of obstacles) {
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    if (dx > 1.8 || dx < -1.8 || dy > 1.8 || dy < -1.8) continue; // cheap reject
    const d = Math.hypot(dx, dy);
    if (d > 1.8 || d < 1e-6) continue;
    const approach = -(p.vx * dx + p.vy * dy) / d;
    if (approach <= 0) continue;
    let px = -dy / d;
    let py = dx / d;
    if (p.vx * px + p.vy * py < 0) {
      px = -px;
      py = -py;
    }
    const k = (gain * 6 * (1.8 - d)) / 1.8;
    ax += px * k * approach + (dx / d) * k * 0.5;
    ay += py * k * approach + (dy / d) * k * 0.5;
  }
  return [ax, ay];
}

export function avoidSidelines(p, ax, ay) {
  const m = 1.5;
  if (p.x < m && p.vx < 0) ax += (m - p.x) * 10;
  if (p.x > FIELD.width - m && p.vx > 0) ax -= (p.x - (FIELD.width - m)) * 10;
  return [ax, ay];
}

function collideStatic(p, ox, oy, rr) {
  const dx = p.x - ox;
  const dy = p.y - oy;
  if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) return; // cheap reject
  const d = Math.hypot(dx, dy);
  if (d >= rr || d < 1e-6) return;
  const nx = dx / d;
  const ny = dy / d;
  p.x = ox + nx * rr;
  p.y = oy + ny * rr;
  const vn = p.vx * nx + p.vy * ny;
  if (vn < 0) {
    p.vx -= vn * nx;
    p.vy -= vn * ny;
  }
}

// wa = share of the shove taken by a (0.5 = equal). A player who has position
// on the disc holds their ground; the one coming through them gives way.
function collidePair(a, b, rr, wa = 0.5) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const d = Math.hypot(dx, dy);
  if (d >= rr || d < 1e-6) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = rr - d;
  const wb = 1 - wa;
  a.x += nx * push * wa;
  a.y += ny * push * wa;
  b.x -= nx * push * wb;
  b.y -= ny * push * wb;
  const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (rel < 0) {
    a.vx -= rel * wa * nx;
    a.vy -= rel * wa * ny;
    b.vx += rel * wb * nx;
    b.vy += rel * wb * ny;
  }
}

function clampField(p) {
  const r = 0.3;
  if (p.x < r) { p.x = r; if (p.vx < 0) p.vx = 0; }
  if (p.x > FIELD.width - r) { p.x = FIELD.width - r; if (p.vx > 0) p.vx = 0; }
  if (p.y < r) { p.y = r; if (p.vy < 0) p.vy = 0; }
  if (p.y > FIELD.length - r) { p.y = FIELD.length - r; if (p.vy > 0) p.vy = 0; }
}

export function resolveCollisions(obstacles, a, b, wa = 0.5) {
  for (const o of obstacles) {
    collideStatic(a, o.x, o.y, 0.7);
    collideStatic(b, o.x, o.y, 0.7);
  }
  collidePair(a, b, 0.7, wa);
  clampField(a);
  clampField(b);
}

// Distance covered in time t, accelerating in a straight line from speed v0
// under the same taper model as applyControl.
export function dist1D(t, v0, A) {
  const vm = A.vmax;
  const k = A.aAcc / vm;
  if (v0 > vm) v0 = vm;
  return vm * t - ((vm - v0) * (1 - Math.exp(-k * t))) / k;
}

export function time1D(D, v0, A) {
  if (D <= 0) return 0;
  const vm = A.vmax;
  const k = A.aAcc / vm;
  if (v0 > vm) v0 = vm;
  let t = (D + (vm - v0) / k) / vm; // asymptote; Newton converges from here
  for (let i = 0; i < 4; i++) {
    const e = Math.exp(-k * t);
    const f = vm * t - ((vm - v0) * (1 - e)) / k - D;
    const fp = vm - (vm - v0) * e;
    t -= f / Math.max(fp, 0.5);
    if (t < 0) t = 0;
  }
  return t;
}

// Time-to-intercept in the style of Spearman's pitch-control model: keep the
// current velocity through a reaction delay, then turn and accelerate to the
// point. `reach` lets a player get a hand there without arriving exactly.
export function timeToReach(s, A, tx, ty, delay = 0, reach = 0) {
  const x = s.x + s.vx * delay;
  const y = s.y + s.vy * delay;
  const dx = tx - x;
  const dy = ty - y;
  const full = Math.hypot(dx, dy);
  let D = full - reach;
  if (D <= 0) return delay;
  const ux = dx / full;
  const uy = dy / full;
  let v0 = s.vx * ux + s.vy * uy;
  const vp = Math.abs(s.vx * uy - s.vy * ux);
  let t = delay + (0.6 * vp) / A.aGrip;
  if (v0 < 0) {
    t += -v0 / A.aBrake;
    D += (v0 * v0) / (2 * A.aBrake);
    v0 = 0;
  }
  return t + time1D(D, v0, A);
}
