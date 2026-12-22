// The thrower in the 7-on-7 game: an estimate, for each teammate, of whether a
// pass to them would be completed (against every defender and the mark) and
// what it is worth; the choice to throw or hold; and the release, with error.
// A simpler, many-player version of the drill's src/core/evaluate.js.
import { netValue, opponentValue, aimSigma } from '../core/config.js';
import { timeToReach, dist1D } from '../core/physics.js';
import { reachFor, throwReactionOf } from '../core/contest.js';
import { simulateDisc, sampleAt, RELEASE_Z } from '../core/flight.js';
import { W, L, STALL_MAX, VALUE_CFG, sigmoid, smooth } from './rules.js';
import { MARK_OFF } from './defense.js';

const FRACS = [0.2, 0.4, 0.6, 0.8];
const FIRM = 15; // a firm pass's average speed, m/s
const TOUCH = 1.4; // the most a throw is floated: this times the firm flight time
const FRONT = 0.9; // "just in front of the receiver", m
const LEADS = [0.3, 0.6, 0.9, 1.2, 1.6, 2.0, 2.5, 3.0];
// Where the throw might come down, in units of the thrower's error:
// [along the throw, across it, weight].
const MISSES = [
  [0, 0, 0.4],
  [-1.6, 0, 0.15],
  [1.6, 0, 0.15],
  [0, -1.6, 0.15],
  [0, 1.6, 0.15],
];
const SPEED_ERR = 1.0; // release-speed error as a share of aim error / distance (as in the drill)
// The mark: a throw straight at the marker is hand-blocked MARK_BLOCK of the
// time; the chance falls to nothing by MARK_WIDE degrees away from them. The
// thrower respects the mark more than that (MARK_RESPECT): a throw squeezed
// past a marker is also a worse throw.
export const MARK_BLOCK = 0.3;
const MARK_RESPECT = 0.55;
const MARK_NEAR = 20;
const MARK_WIDE = 55;

export function markerOf(G, h) {
  const m = G.players[h.man]; // man defense is symmetric: my defender is the player I'd cover
  if (!m || m.down || Math.hypot(m.x - h.x, m.y - h.y) > MARK_OFF + 1.2) return null;
  return m;
}

// 0..1: how much a throw from h toward (Cx, Cy) goes through the marker.
export function markThreat(G, h, Cx, Cy) {
  const m = markerOf(G, h);
  if (!m) return 0;
  const ax = Cx - h.x;
  const ay = Cy - h.y;
  const bx = m.x - h.x;
  const by = m.y - h.y;
  const c = (ax * bx + ay * by) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(bx, by) || 1));
  const ang = (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
  return 1 - smooth(ang, MARK_NEAR, MARK_WIDE);
}

// A pass from h to r, led L seconds along r's run (0 = to where they stand).
export function evalOption(G, h, r, L0) {
  const th = h.th;
  const A = r.A;
  const s = Math.hypot(r.vx, r.vy);
  const running = s >= 2.5 && L0 > 0;
  let Cx = r.x;
  let Cy = r.y;
  let Lc = 0;
  let ux = 0;
  let uy = 0;
  if (running) {
    ux = r.vx / s;
    uy = r.vy / s;
    const dd = dist1D(L0, s, A);
    Cx += ux * dd;
    Cy += uy * dd;
    Lc = L0;
  }
  if (Cx < 1 || Cx > W - 1 || Cy < 1 || Cy > L - 1) return null;
  const dx = Cx - h.x;
  const dy = Cy - h.y;
  const d = Math.hypot(dx, dy);
  if (d < 3 || d > th.maxRange || d >= G.tables.maxD) return null;
  const tx = dx / d;
  const ty = dy / d;
  const table = G.tables.forDir(tx, ty);
  const rd = th.releaseDelay;
  // A pass is thrown firm: about FIRM m/s on average (or as fast as the arm
  // allows on a long one), with a little touch at most. It is not floated to
  // hang until a far-off receiver arrives: every defender would get there too.
  const tFirm = Math.max(table.tMin[Math.min(table.maxD, Math.round(d))] || 0, d / FIRM);
  const Tdes = Math.max(Lc - rd, 0.9 * tFirm);
  const e = table.pick(d, Tdes);
  if (!e) return null;
  if (e.t > TOUCH * tFirm + 0.2) return null; // would have to hang too long
  if (running && e.t < Lc - rd - 0.15) return null; // even with touch it beats the receiver there
  const Tf = e.t;
  const tArr = rd + Tf;

  // Every defender: can they get a hand on it along the way, or at the catch?
  const marker = markerOf(G, h);
  const own = G.players[r.man]; // the receiver's defender
  // A defender covering the receiver keeps following them while the disc is up,
  // so they can be near any point of the receiver's run a moment after the
  // receiver passes it (as in the drill's estimate).
  const runLen = Math.hypot(Cx - r.x, Cy - r.y);
  const gap = Math.hypot(own.x - r.x, own.y - r.y) / Math.max(s, 5) + 0.1;
  const shadowT = (Px, Py) => {
    let q = runLen > 0.1 ? ((Px - r.x) * (Cx - r.x) + (Py - r.y) * (Cy - r.y)) / (runLen * runLen) : 1;
    q = q < 0 ? 0 : q > 1 ? 1 : q;
    const off = Math.hypot(Px - (r.x + (Cx - r.x) * q), Py - (r.y + (Cy - r.y) * q));
    return Lc * q + gap + off / own.A.vmax;
  };
  // The last check on the path is just in front of the receiver: a defender who
  // gets there first has cut the throw off, whoever is standing at the catch.
  const fracs = [...FRACS, Math.max(0.85, 1 - FRONT / d)];
  let pFree = 1;
  for (const q of G.teamPlayers(1 - h.team)) {
    if (q.down) continue;
    const D = q.A;
    const qs = Math.hypot(q.vx, q.vy);
    const delay = rd + throwReactionOf(D, q, h);
    const reachT = (Px, Py, hr) => {
      const td = timeToReach(q, D, Px, Py, delay, hr);
      return q === own ? Math.min(td, shadowT(Px, Py) - hr / D.vmax) : td;
    };
    let pb = 0;
    // also where the throw passes closest to this defender, now and once they've reacted
    const along = (x, y) => Math.min(0.97, Math.max(0.08, ((x - h.x) * tx + (y - h.y) * ty) / d));
    const mine = [along(q.x, q.y), along(q.x + q.vx * delay, q.y + q.vy * delay)];
    for (let i = 0; i < fracs.length + 2; i++) {
      const f = i < fracs.length ? fracs[i] : mine[i - fracs.length];
      const zt = table.at(e.sim, d * f);
      if (!zt) continue;
      const hr = reachFor(D, Math.max(0.3, zt.z - 0.25), qs);
      if (hr <= 0) continue;
      let pi = sigmoid((rd + zt.t - reachT(h.x + dx * f, h.y + dy * f, hr)) / 0.12);
      if (zt.z > D.standZ) pi *= 0.7;
      if (pi > pb) pb = pi;
    }
    const hrEnd = reachFor(D, e.z, qs);
    if (hrEnd > 0) {
      const td = reachT(Cx, Cy, hrEnd);
      let pd = sigmoid((tArr - td) / 0.12);
      pd *= 1 - 0.75 * sigmoid((td - Lc - 0.15) / 0.12); // the receiver is there first and has position
      if (pd > pb) pb = pd;
    }
    pFree *= 1 - D.block * pb;
  }
  const pMark = MARK_RESPECT * markThreat(G, h, Cx, Cy);

  // The thrower's own error, and how far the receiver can adjust to a miss.
  const sAim = aimSigma(th, d) / th.skill;
  const sAlong = 0.8 * sAim;
  const tau = 0.6 * Tf;
  const mx = running ? ux : tx;
  const my = running ? uy : ty;
  const free = Math.min(0.5 * A.aAcc * tau * tau, 0.6 * A.vmax * tau);
  const Rahead = A.reach + (running ? 1.0 * tau : free);
  const Rback = A.reach + (running ? 0.7 * s * tau : free);
  const Rside = A.reach + (running ? Math.min(0.25 * A.aGrip * tau * tau, 0.5 * s * tau + 0.5) : free);
  let pAcc = 0;
  for (const [ma, ml, wt] of MISSES) {
    const ox = tx * ma * sAlong - ty * ml * sAim;
    const oy = ty * ma * sAlong + tx * ml * sAim;
    if (Cx + ox < 0.2 || Cx + ox > W - 0.2 || Cy + oy < 0.2 || Cy + oy > L - 0.2) continue; // out of bounds
    const da = ox * mx + oy * my;
    const dl = ox * my - oy * mx;
    const m = Math.hypot(da / (da >= 0 ? Rahead : Rback), dl / Rside);
    pAcc += wt * sigmoid((1 - m) / 0.15);
  }
  const spd = (1.1 * d) / Math.max(0.3, Tf);
  const pCatch = A.catch * (1 - 0.01 * Math.max(0, spd - 14));
  const p = pFree * (1 - pMark) * pAcc * pCatch;
  const yo = G.yOff(h.team, Cy);
  const ev = p * (netValue(VALUE_CFG, yo) + widthValue(Cx)) - (1 - p) * opponentValue(VALUE_CFG, yo);
  return { to: r.id, Cx, Cy, L: Lc, d, Tf, sim: e.sim, tab: table, p, ev, pref: ev, commit: running ? [ux, uy] : null, gain: G.dir[h.team] * dy };
}

export function bestOption(G) {
  const h = G.players[G.holder];
  let best = null;
  for (const r of G.teamPlayers(h.team)) {
    if (r === h || r.down || r.air) continue;
    const running = Math.hypot(r.vx, r.vy) >= 2.5;
    for (const L0 of running ? LEADS : [0]) {
      const o = evalOption(G, h, r, L0);
      if (o && (!best || o.pref > best.pref)) best = o;
    }
  }
  return best;
}

// The disc is worth a little less near a sideline than in the middle of the
// field (fewer throws are on from there): up to SIDE of a possession's value.
const SIDE = 0.06;
function widthValue(x) {
  const u = (x - W / 2) / (W / 2);
  return -SIDE * u * u;
}

// What holding the disc is worth: its position, less the growing risk of a stall.
export function holdValue(G, h, stall) {
  const s = Math.min(1, stall / STALL_MAX);
  return netValue(VALUE_CFG, G.yOff(h.team, h.y)) + widthValue(h.x) + h.th.margin - 0.45 * smooth(s, 0.3, 0.95);
}

export function accepts(G, o, stall) {
  if (!o) return false;
  const h = G.players[G.holder];
  if (stall >= STALL_MAX - 1.2) return true; // last second: anything beats a stall
  const s = Math.min(1, stall / STALL_MAX);
  const pMin = h.th.pMin - (h.th.pMin - 0.35) * smooth(s, 0.6, 0.95);
  return o.p >= pMin && o.pref >= holdValue(G, h, stall);
}

// Aim one release at the target: adjust heading and speed until the flight
// passes through it at catchable height. Calm air (no wind in the game yet).
function aimedFlight(h, o, S, roll, spin, power) {
  const CALM = { x: 0, y: 0 };
  let ax = o.Cx;
  let ay = o.Cy;
  let speed = Math.min(S.v, power);
  let traj = null;
  let miss = Infinity;
  let tClose = 0;
  for (let it = 0; it < 5; it++) {
    const hd = Math.hypot(ax - h.x, ay - h.y) || 1;
    const rel = { x: h.x, y: h.y, z: RELEASE_Z, speed, hx: (ax - h.x) / hd, hy: (ay - h.y) / hd, elev: S.elev, pitch: S.pitch, roll, spin };
    traj = simulateDisc(rel, CALM);
    traj.rel = rel;
    let bi = -1;
    let bd = Infinity;
    for (let i = 0; i < traj.length; i++) {
      const q = traj[i];
      if (q.z > 2.4 || q.t < 0.25 * o.Tf) continue;
      const dd = Math.hypot(q.x - o.Cx, q.y - o.Cy);
      if (dd < bd) {
        bd = dd;
        bi = i;
      }
    }
    miss = bd;
    if (bi < 0) break;
    const q = traj[bi];
    tClose = q.t;
    if (bd < 0.3) break;
    const reached = Math.hypot(q.x - h.x, q.y - h.y);
    ax -= q.x - o.Cx;
    ay -= q.y - o.Cy;
    speed *= Math.min(1.15, Math.max(0.87, Math.pow(o.d / Math.max(1, reached), 0.35)));
    speed = Math.min(Math.max(speed, S.v * 0.7), S.v * 1.4, power);
  }
  traj.miss = miss;
  traj.tClose = tClose;
  return traj;
}

// Let it go. Returns {blocked: marker} if the mark got a hand on it, else
// {samples, roll} for the flight.
export function release(G) {
  const o = G.pending;
  const h = G.players[o.from];
  const th = h.th;
  const rng = G.rng;
  // Right-handed: a target to the thrower's right (facing downfield) is a
  // forehand (spin -1), to the left a backhand (+1).
  const spin = (o.Cx - h.x) * G.dir[h.team] > 0 ? -1 : 1;
  let best = null;
  for (const c of o.tab.candidates(o.d, o.Tf, 3)) {
    const S = o.tab.sims[c.sim];
    const roll = (S.roll || 0) * spin; // the table's release roll is for a clockwise spin
    const traj = aimedFlight(h, o, S, roll, spin, th.power);
    if (!traj.rel) continue;
    const zc = sampleAt(traj, traj.tClose).z;
    const score = -2 * Math.max(0, traj.miss - 0.5) - Math.max(0, zc - 1.9) - 0.3 * Math.abs(traj.tClose - o.Tf);
    if (!best || score > best.score) best = { rel: traj.rel, score };
  }
  if (!best) return null;
  const marker = markerOf(G, h);
  if (marker && rng() < MARK_BLOCK * markThreat(G, h, o.Cx, o.Cy)) return { blocked: marker };
  const sigma = aimSigma(th, o.d) / th.skill;
  const rel = { ...best.rel };
  const angErr = (rng.gauss() * sigma) / o.d;
  const ca = Math.cos(angErr);
  const sa = Math.sin(angErr);
  const hx = rel.hx * ca - rel.hy * sa;
  const hy = rel.hx * sa + rel.hy * ca;
  rel.hx = hx;
  rel.hy = hy;
  rel.speed *= 1 + ((rng.gauss() * sigma) / o.d) * SPEED_ERR;
  return { samples: simulateDisc(rel, { x: 0, y: 0 }), roll: rel.roll };
}
