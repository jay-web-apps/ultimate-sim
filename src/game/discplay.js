// The disc in the air, for 14 players: who goes for it, how they get there,
// and who makes the play. Generalised from the drill's two-player version
// (src/core/sim.js: intercept, goFor, resolveDisc), without disc misreads.
import { steerArrive, steerVelocity, timeToReach } from '../core/physics.js';
import { push } from './move.js';
import { sampleAt } from '../core/flight.js';
import { effort, reachFor, approach, airLift, AIR_TIME, BLOCK_EXTRA, overShoulder } from '../core/contest.js';

const BYSTANDER_REACT = 0.4; // a teammate the throw wasn't meant for notices it this late, s

// Speed a player runs into a jump (good timers gather and attack the disc).
const runIn = (A) => 3.5 * Math.min(1, Math.max(0.15, A.timing / 0.7));

// Earliest point on the rest of the flight the player can get to in time.
// allOut = willing to jump or lay out; otherwise a routine catch.
export function intercept(G, p, allOut, extra = 0) {
  const A = p.A;
  const S = G.flight.samples;
  const tf = G.t - G.flight.t0;
  const vIn = runIn(A);
  const zMax = (allOut ? A.standZ + A.jump * approach(vIn) - 0.03 : A.standZ) + extra;
  let best = null;
  let late = Infinity;
  for (let i = 0; i < S.length; i += 2) {
    const s = S[i];
    if (s.t < tf) continue;
    if (s.z > zMax || s.z < 0.15) continue;
    const hr = allOut ? reachFor(A, s.z - extra, vIn) : A.reach;
    const tt = timeToReach(p, A, s.x, s.y, 0, hr * 0.8);
    const slack = s.t - tf - tt;
    if (slack >= 0) return { x: s.x, y: s.y, z: s.z, t: s.t, slack };
    if (-slack < late) {
      late = -slack;
      best = { x: s.x, y: s.y, z: s.z, t: s.t, slack };
    }
  }
  const E = S[S.length - 1];
  return best || { x: E.x, y: E.y, z: 0, t: E.t, slack: -1 };
}

// Get to the disc: run through the catch point unless there's time to spare;
// for a disc above standing reach, gather and time the jump.
function goFor(G, p, ic, isDef) {
  const A = p.A;
  const dt = G.cfg.dt;
  const since = G.t - G.flight.t0;
  const extra = isDef ? BLOCK_EXTRA : 0;
  const dx = ic.x - p.x;
  const dy = ic.y - p.y;
  const dist = Math.hypot(dx, dy);
  const tLeft = ic.t - since;
  const speed = Math.hypot(p.vx, p.vy);
  let a;
  if (ic.z > A.standZ + extra && !p.attempted) {
    if (tLeft <= AIR_TIME / 2 + G.flight.jumpErr[p.id] && dist <= A.reach * 0.85 + speed * tLeft + 0.3) {
      const closing = dist > 1e-6 ? (p.vx * dx + p.vy * dy) / dist : 0;
      p.air = { t0: G.t, peak: A.jump * approach(closing) };
      p.vx *= 0.9;
      p.vy *= 0.9;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return;
    }
    const vIn = runIn(A);
    const dWant = vIn * Math.max(0, tLeft - AIR_TIME / 2) + 0.6;
    if (dist > dWant + 0.2) {
      const need = Math.min(A.vmax, Math.max(vIn, (dist - 0.6) / Math.max(0.05, tLeft - AIR_TIME / 2)));
      a = steerVelocity(p, (dx / dist) * need, (dy / dist) * need);
    } else if (dist > 1e-6) {
      const gx = ic.x - (dx / dist) * dWant;
      const gy = ic.y - (dy / dist) * dWant;
      a = tLeft - AIR_TIME / 2 < dist / Math.max(vIn, 0.5) ? steerVelocity(p, (dx / dist) * vIn, (dy / dist) * vIn) : steerArrive(p, gx, gy, A);
    } else a = steerVelocity(p, 0, 0);
  } else if (ic.slack > 0.3 || dist < 0.3) a = steerArrive(p, ic.x, ic.y, A);
  else a = steerVelocity(p, (dx / dist) * A.vmax, (dy / dist) * A.vmax);
  push(p, a, A, dt);
}

// Move the players who are going for the disc; add them to `skip` so the
// team AIs leave them alone this step.
export function flightMove(G, skip) {
  const F = G.flight;
  const since = G.t - F.t0;
  F.mustBid = false;
  for (const p of G.players) {
    if (p.busy || p.id === F.thrower) continue;
    const isDef = p.team !== F.team;
    if (isDef) {
      if (F.pull) continue; // the pulling team can't play its own pull
      if (since < F.defReact[p.id]) continue;
      const ic = intercept(G, p, true, BLOCK_EXTRA);
      // go if there's a play to be made, or it's your player's disc
      if (ic.slack < -0.15 && p.man !== F.receiver) continue;
      p.arms = 'out';
      goFor(G, p, ic, true);
      skip.add(p.id);
    } else if (p.id === F.receiver) {
      if (since < p.A.reactO) continue;
      let ic = intercept(G, p, false);
      if (ic.slack < 0) {
        F.mustBid = true;
        ic = intercept(G, p, true);
      }
      F.catchAt = ic;
      goFor(G, p, ic, false);
      skip.add(p.id);
    }
  }
}

// Can a player moving as they are take the disc below standing reach within
// the next 0.6 s? (Then there's no need to jump for it now.)
function laterCatch(G, ts, px, py, p) {
  const S = G.flight.samples;
  for (let d = 0.1; d <= 0.6 + 1e-9; d += 0.05) {
    const q = sampleAt(S, ts + d);
    if (q.t < ts + d - 1e-6) return false;
    if (q.z > p.A.standZ - 0.1 || q.z < 0.3) continue;
    if (Math.hypot(q.x - (px + p.vx * d), q.y - (py + p.vy * d)) <= 0.8 * p.A.reach) return true;
  }
  return false;
}

// Who makes a play on the disc this step. The disc covers up to a metre a
// step, so its path is checked in slices. Calls G.complete / G.turnover.
export function resolveDisc(G) {
  const F = G.flight;
  const dt = G.cfg.dt;
  const S = F.samples;
  const last = S[S.length - 1];
  const t1 = G.t - F.t0;
  const t0 = Math.max(0, t1 - dt);
  const N = 8;
  for (let j = 1; j <= N; j++) {
    const f = j / N;
    const ts = t0 + (t1 - t0) * f;
    if (ts > last.t) break;
    const tSim = F.t0 + ts;
    const s = sampleAt(S, ts);
    const spd = Math.hypot(s.vx, s.vy, s.vz);
    const tries = [];
    let defNear = Infinity;
    const at = (p) => [p.prev.x + (p.x - p.prev.x) * f, p.prev.y + (p.y - p.prev.y) * f];
    for (const p of G.players) {
      if (p.team === F.team || p.down) continue;
      const [px, py] = at(p);
      defNear = Math.min(defNear, Math.hypot(s.x - px, s.y - py));
    }
    for (const p of G.players) {
      if (p.id === F.thrower || p.attempted) continue;
      const isDef = p.team !== F.team;
      const mine = p.id === F.receiver;
      if (isDef && F.pull) continue;
      if (ts < (isDef ? F.defReact[p.id] : mine ? p.A.reactO : BYSTANDER_REACT)) continue;
      const diving = !!p.dive && tSim - p.dive.t0 < 0.35;
      if (p.down && !diving) continue;
      const [px, py] = at(p);
      const h = Math.hypot(s.x - px, s.y - py);
      if (h > 3.5) continue;
      const A = p.A;
      const closing = h > 1e-6 ? (p.vx * (s.x - px) + p.vy * (s.y - py)) / h : 0;
      const e = effort(A, h, s.z, { lift: airLift(p.air, tSim), def: isDef, closing, diving, behind: overShoulder(p, A, s.vx, s.vy) });
      if (!e) continue;
      if (!isDef) {
        if (!mine && e.kind !== 'stand') continue; // a bystander only takes what comes to them
        // the receiver lays out only when there's no routine catch coming
        if (mine && e.kind === 'layout' && !F.mustBid && defNear > 1.8) continue;
        if (mine && e.kind === 'jump' && !F.mustBid && defNear > 2.5 && laterCatch(G, ts, px, py, p)) continue;
      }
      tries.push({ p, e, isDef, pri: e.q * (1.2 - h / (A.reach + A.layout)) });
    }
    if (!tries.length) continue;
    tries.sort((a, b) => b.pri - a.pri);
    const contested = tries.some((x) => x.isDef) && tries.some((x) => !x.isDef);
    for (const tr of tries) {
      const p = tr.p;
      p.attempted = true;
      if (tr.e.kind === 'layout' && !p.down) G.startDive(p, s.x - p.x, s.y - p.y);
      if (tr.isDef) {
        const pb = p.A.block * tr.e.q * (1 - 0.012 * Math.max(0, spd - 12)) * (contested && !tries[0].isDef ? 0.5 : 1);
        if (G.rng() < pb) return G.turnover('block', s, p, tr.e.kind);
        if (G.rng() < 0.4) F.tipped = true;
      } else {
        let pc = p.A.catch * tr.e.q * (1 - 0.01 * Math.max(0, spd - 14)) * (F.tipped ? 0.45 : 1) * (contested ? 0.85 : 1);
        if (F.pull) pc = 1 - (1 - pc) * 0.25; // nobody near, all the time in the world
        if (G.rng() < pc) return G.complete(p, s, tr.e.kind);
        return G.turnover('drop', s, p, tr.e.kind);
      }
    }
  }
  if (t1 >= last.t) G.turnover('incomplete', last, null, null);
}
