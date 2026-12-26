// The thrower in the 7-on-7 game: an estimate, for each teammate, of whether a
// pass to them would be completed (against every defender and the mark) and
// what it is worth; the choice to throw or hold; and the release, with error.
// A simpler, many-player version of the drill's src/core/evaluate.js.
import { netValue, opponentValue, aimSigma } from '../core/config.js';
import { timeToReach, dist1D } from '../core/physics.js';
import { reachFor, throwReactionOf } from '../core/contest.js';
import { simulateDisc, sampleAt, RELEASE_Z } from '../core/flight.js';
import { W, L, STALL_MAX, VALUE_CFG, sigmoid, smooth } from './rules.js';
import { setOf } from './playbook.js';
import { GUST_PUSH, gusty } from './wind.js';
import { markerOf, markRead, ioRead, markCost, sideThreat, releasePoint, stepOf, blockOf, unsettled, bendRoom, bowOf, turned } from './mark.js';

const FRACS = [0.2, 0.4, 0.6, 0.8];
const FIRM = 15; // a firm pass's average speed, m/s
const TOUCH = 1.4; // the most a throw is floated: this times the firm flight time
const FRONT = 0.9; // "just in front of the receiver", m
const LEADS = [0.3, 0.6, 0.9, 1.2, 1.6, 2.0, 2.5, 3.0];
const LATE = 0.25; // a led pass may arrive this long after the receiver gets to the spot, s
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
// The inside-out is by nature a curved throw: a thrower who can put that edge on
// it does, unless the flat one is clearly the better throw. The curve costs at
// the mark (its line is nearer the marker), so it is the flat one that goes past
// a marker who is close to that line. Both are rated as whole throws.
// Jason (2026-12-24): the curve is "a small benefit under certain conditions": a
// longer throw to the break side, and a marker overplaying the around. So that
// preference holds only there; elsewhere the curved one has to be rated the better throw.
const IO_PREF = 0.03; // in those conditions the flat one is thrown only if it is rated this much likelier to be completed
const IO_FAR = 20; // "longer": from this far, m
const IO_FREE = 0.15; // "overplaying the around": the marker takes away less than this share of the flat inside-out
// A throw's error goes with how hard it has to be thrown, not only how far it
// goes (Jason: with the wind "hucks are easier to throw farther"). `hard` = the
// effort against the same distance in still air (wind.js effort): the terms of
// the error that grow faster than the distance (the strain of a long throw) are
// taken at the distance that effort would make in still air.
export function aimError(th, d, hard = 1) {
  if (hard === 1) return aimSigma(th, d);
  const e = d * hard;
  return aimSigma(th, e) - th.sigmaPerM * (e - d);
}
const RESET_MIN = 0.6; // from the set's count a reset rated this likely is taken
// A team that weighs long throws against keeping the disc (offense.shots = 'chain')
// goes by what its possessions come to from where the disc is: the chance that
// a possession scores with the disc 0-10, 10-20 ... 60+ m from the goal line.
// That is what the team knows of its own offense (the set's `ground`, measured:
// tools/ground.mjs), bent by how this game is going: every chance to the power
// k, with k fitted to the possessions so far (k > 1: going worse than usual,
// as in rain) and the set's own numbers counted in as GROUND_PRIOR possessions.
const GROUND_PRIOR = [30, 40]; // the set's own numbers count as this many possessions, from this far out (m)
const CHAIN_GAIN = 7; // a throw that gains no more than this is left to the ordinary rule, m
const CHAIN_FLOOR = 0.25; // a throw rated below this is not taken early in the count, whatever the sums say
// the chance of scoring from D metres out, by a set's table (1 on the goal line; straight lines between the middles of the bands)
export function scoreFrom(tab, D) {
  if (D <= 0) return 1;
  const u = (D - 5) / 10;
  if (u <= 0) return 1 + (tab[0] - 1) * (D / 5);
  const i = Math.min(tab.length - 2, Math.floor(u));
  const f = Math.min(1, u - i);
  return tab[i] + (tab[i + 1] - tab[i]) * f;
}
// states: [metres out, 1 if that possession scored] for every throw of the game so far
export function fitGround(tab, states, n0 = GROUND_PRIOR[0]) {
  const s0 = scoreFrom(tab, GROUND_PRIOR[1]);
  let scored = n0 * s0;
  for (const st of states) scored += st[1];
  let lo = 0.4;
  let hi = 3;
  for (let i = 0; i < 20; i++) {
    const k = (lo + hi) / 2;
    let exp = n0 * Math.pow(s0, k);
    for (const st of states) exp += Math.pow(scoreFrom(tab, st[0]), k);
    if (exp > scored) lo = k;
    else hi = k;
  }
  return (lo + hi) / 2;
}
export function groundOf(G, team) {
  const g = G.ground[team];
  const tab = setOf(G, team).ground;
  if (g.k == null) g.k = fitGround(tab, g.states);
  return { tab, k: g.k };
}
// How likely a throw has to be for the sums to take it: the possession's chance
// from where the disc is over its chance from where the catch would be (D =
// metres from the thrower to the goal line; a catch in the end zone is the goal
// itself). Null for a throw that gains too little (the ordinary rule decides those).
export function chainNeed(K, D, gain) {
  if (gain <= CHAIN_GAIN) return null;
  return Math.max(CHAIN_FLOOR, Math.pow(scoreFrom(K.tab, D) / scoreFrom(K.tab, D - gain), K.k));
}

// A pass from h to r, led L seconds along r's run (0 = to where they stand).
// `settle` = how long the thrower sets after the disc gets to the release point, beyond the least.
export function evalOption(G, h, r, L0, settle = 0) {
  const th = h.th;
  const A = r.A;
  const s = Math.hypot(r.vx, r.vy);
  const running = s >= 2.5 && L0 > 0;
  // A teammate knows a fake for what it is: nobody throws to a cutter who is still in the fake that starts their cut.
  if (r.oc && r.oc.state === 'cut' && r.oc.legs && r.oc.i < r.oc.legs.length - 1) return null;
  let Cx = r.x;
  let Cy = r.y;
  let Lc = 0;
  let stops = false; // led to where the receiver's cut ends
  let ux = 0;
  let uy = 0;
  if (running) {
    ux = r.vx / s;
    uy = r.vy / s;
    let dd = dist1D(L0, s, A);
    // a handler's cut ends at a spot where they stop and wait: the throw is not led past it
    const leg = r.role === 'reset' && r.oc && r.oc.state === 'cut' && r.oc.legs ? r.oc.legs[r.oc.i] : null;
    if (leg && leg.to && leg.sit) {
      const left = (leg.to.x - r.x) * ux + (leg.to.y - r.y) * uy;
      if (left > 0 && dd > left) {
        dd = left;
        stops = true;
      }
    }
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
  const hard = G.wind.speed ? G.tables.effort(table) : 1; // into the wind a throw is thrown harder, with it easier
  // The mark: which side the throw is released on, how long the pivot to it
  // takes, and where the marker will be by then.
  let read = markRead(G, h, Cx, Cy, settle);
  let rd = read.tRel; // decision -> release
  // A pass is thrown firm: about FIRM m/s on average (or as fast as the arm
  // allows on a long one), with a little touch at most. It is not floated to
  // hang until a far-off receiver arrives: every defender would get there too.
  const tFirm = Math.max(table.tMin[Math.min(table.maxD, Math.round(d))] || 0, d / FIRM);
  const Tdes = Math.max(Lc - rd, 0.9 * tFirm);
  let e = table.pick(d, Tdes);
  if (!e) return null;
  // To the break side, around the mark: it can be curved (released wider of the
  // marker, bending back), as far as the thrower's skill and this flight allow.
  const bx = -(Cx - h.x) * G.openX(h.team); // metres to the break side
  const breakSide = read.marker && bx > 1.5 && bx > 0.18 * d;
  let room = 0;
  if (breakSide) {
    room = bendRoom(th, e.t / tFirm, d);
    if (room > 0.01) {
      read = markRead(G, h, Cx, Cy, settle, room);
      if (read.bend && Math.abs(read.tRel - rd) > 0.02) {
        rd = read.tRel;
        e = table.pick(d, Math.max(Lc - rd, 0.9 * tFirm)) || e;
      }
    }
  }
  let out = rate(read, rd, e);
  if (out && room > 0.01 && read.off) {
    let cur = null; // the better of half the curve they have and all of it
    for (const share of [0.5, 1]) {
      const rb = ioRead(G, h, Cx, Cy, settle, share * room);
      if (!rb) break;
      const ob = rate(rb, rb.tRel, Math.abs(rb.tRel - rd) > 0.02 ? table.pick(d, Math.max(Lc - rb.tRel, 0.9 * tFirm)) || e : e);
      if (ob && (!cur || ob.p > cur.p)) cur = ob;
    }
    if (cur && cur.p >= out.p - (d >= IO_FAR || out.threat < IO_FREE ? IO_PREF : 0)) out = cur;
  }
  return out;

  // The throw as released this way: `read` = past the mark, rd = decision to release, e = the flight.
  function rate(read, rd, e) {
    if (e.t > TOUCH * tFirm + 0.2) return null; // would have to hang too long
    if (running && e.t < Lc - rd - 0.15) return null; // even with touch it beats the receiver there
    if (running && rd + e.t > Lc + LATE) return null; // the receiver would be past it by the time it got there
    const Tf = e.t;
    const tArr = rd + Tf;

    // Every defender: can they get a hand on it along the way, or at the catch?
    const own = G.players[r.man]; // the receiver's defender
    // A defender covering the receiver keeps following them while the disc is up,
    // so they can be near any point of the receiver's run a moment after the
    // receiver passes it (as in the drill's estimate).
    const runLen = Math.hypot(Cx - r.x, Cy - r.y);
    // (A defender who is in front of the receiver along the run is not following: they get to each point of
    // it before the receiver does, by as much as they are ahead.)
    const sep = Math.hypot(own.x - r.x, own.y - r.y);
    const ahead = running ? (own.x - r.x) * ux + (own.y - r.y) * uy : 0;
    const gap = (ahead > 0 ? Math.sqrt(Math.max(0, sep * sep - ahead * ahead)) - ahead : sep) / Math.max(s, 5) + 0.1;
    const shadowT = (Px, Py) => {
      let q = runLen > 0.1 ? ((Px - r.x) * (Cx - r.x) + (Py - r.y) * (Cy - r.y)) / (runLen * runLen) : 1;
      q = q < 0 ? 0 : q > 1 ? 1 : q;
      const off = Math.hypot(Px - (r.x + (Cx - r.x) * q), Py - (r.y + (Cy - r.y) * q));
      return Lc * q + gap + off / own.A.vmax;
    };
    // The last check on the path is just in front of the receiver: a defender who
    // gets there first has cut the throw off, whoever is standing at the catch.
    const fracs = [...FRACS, Math.max(0.85, 1 - FRONT / d)];
    // a curved throw's path: out to the side it leaves on, and back
    const sag = read.bend ? d * Math.tan(Math.abs(read.bend)) * bowOf(d) : 0;
    const sx = -ty * Math.sign(read.bend || 0) * sag;
    const sy = tx * Math.sign(read.bend || 0) * sag;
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
        const bow = f * (1 - f);
        let pi = sigmoid((rd + zt.t - reachT(h.x + dx * f + sx * bow, h.y + dy * f + sy * bow, hr)) / 0.12);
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
    // The chance of a hand block, and how much a tight window spoils the throw.
    const mc = markCost(h, read);
    const pMark = mc.pBlock;

    // The thrower's own error, and how far the receiver can adjust to a miss.
    const sFree = (aimError(th, d, hard) / th.skill) * (th.slip ?? 1); // slip: a wet disc
    const tau = 0.6 * Tf;
    const mx = running ? ux : tx;
    const my = running ? uy : ty;
    const free = Math.min(0.5 * A.aAcc * tau * tau, 0.6 * A.vmax * tau);
    const Rahead = A.reach + (running ? 1.0 * tau : free);
    const Rback = A.reach + (running ? 0.7 * s * tau : free);
    const Rside = A.reach + (running ? Math.min(0.25 * A.aGrip * tau * tau, 0.5 * s * tau + 0.5) : free);
    // a gust the thrower cannot plan for moves the disc more the longer it is in the air
    const sGust = G.wind.gust ? GUST_PUSH[0] * G.wind.gust * Math.pow(Tf, GUST_PUSH[1]) : 0;
    const accuracy = (sAim) => {
      const sAlong = sGust ? Math.hypot(0.8 * sAim, sGust) : 0.8 * sAim;
      const sSide = sGust ? Math.hypot(sAim, sGust) : sAim;
      let pa = 0;
      for (const [ma, ml, wt] of MISSES) {
        const ox = tx * ma * sAlong - ty * ml * sSide;
        const oy = ty * ma * sAlong + tx * ml * sSide;
        if (Cx + ox < 0.2 || Cx + ox > W - 0.2 || Cy + oy < 0.2 || Cy + oy > L - 0.2) continue; // out of bounds
        const da = ox * mx + oy * my;
        const dl = ox * my - oy * mx;
        const m = Math.hypot(da / (da >= 0 ? Rahead : Rback), dl / Rside);
        pa += wt * sigmoid((1 - m) / 0.15);
      }
      return pa;
    };
    const pAcc = accuracy(sFree * mc.wide);
    const spd = (1.1 * d) / Math.max(0.3, Tf);
    const pCatch = A.catch * (1 - 0.01 * Math.max(0, spd - 14));
    const p = pFree * (1 - pMark) * pAcc * pCatch;
    const yo = G.yOff(h.team, Cy);
    const win = netValue(VALUE_CFG, yo) + widthValue(Cx);
    const lose = opponentValue(VALUE_CFG, yo);
    const ev = p * win - (1 - p) * lose;
    // what it would be worth with no marker: what the thrower would like to throw
    const pOpen = pFree * (mc.wide > mc.rush + 0.001 ? accuracy(sFree * mc.rush) : pAcc) * pCatch;
    const evOpen = pOpen * win - (1 - pOpen) * lose;
    // A throw to the break side: around the mark (the natural release) or inside-out (across the body).
    const brk = breakSide ? (read.off ? 'io' : 'around') : null;
    return { to: r.id, Cx, Cy, L: Lc, d, Tf, sim: e.sim, tab: table, p, ev, pref: ev, commit: running && !stops ? [ux, uy] : null, gain: G.dir[h.team] * dy, side: read.side, off: read.off, brk, tRel: rd, threat: read.threat, u: read.u, pOpen, evOpen, hx: read.hx, hy: read.hy, bend: read.bend, pFree, hard };
  }
}

// The best throw as things stand (`best`), and the one the thrower would most
// like if the mark weren't there (`look`): that is the one they line up. They
// stay on a look rather than flit between two that are about as good.
const LOOK_MIN = 0.5; // a look has to be at least this likely with no marker
const LOOK_STICK = 0.04;
const SETTLES = [0.15, 0.3, 0.45]; // longer sets the thrower weighs when a release would be unsettled, s
const LOOK_PREF = 0.04; // how much the first position in the thrower's order of preference is favoured, in value
export function bestOption(G) {
  const h = G.players[G.holder];
  // The set's order of preference among positions: a nudge between throws that are about as good, not a script.
  const set = setOf(G, h.team);
  const looks = set.thrower.looks;
  const biasOf = (r) => {
    if (!looks.length) return 0;
    const i = looks.indexOf((set.positions[r.pos] || {}).id);
    return i < 0 ? 0 : LOOK_PREF * (1 - i / looks.length);
  };
  // a long throw that is worth more than keeping the disc, by what the team's possessions come to (teams that weigh it)
  const B = G.cfg.teams[h.team].offense.shots === 'chain' ? groundOf(G, h.team) : null;
  const D = G.toGoal(h.team, h.y);
  let shot = null;
  // the best throw to a handler, for a set whose thrower takes the reset from a stall count on
  const resetAt = G.resetFrom(h.team);
  let dump = null;
  let dumpLook = null; // and the handler they turn to from that count: the one most open with no marker
  const weigh = (o) => {
    if (o && resetAt != null && G.players[o.to].role === 'reset') {
      if (!dump || o.ev > dump.ev) dump = o;
      if (o.pOpen >= LOOK_MIN && (!dumpLook || o.evOpen > dumpLook.evOpen)) dumpLook = o;
    }
    if (B == null || !o) return;
    const need = chainNeed(B, D, o.gain);
    if (need != null && o.p >= need && (!shot || o.ev > shot.ev)) shot = o;
  };
  let best = null;
  let look = null;
  let kept = null;
  let chance = 0; // the likeliest throw on, with no marker (how open the best-placed receiver is)
  for (const r of G.teamPlayers(h.team)) {
    if (r === h || r.down || r.air) continue;
    if (G.throwOnlyTo != null && r.id !== G.throwOnlyTo) continue; // a called first look (a set play): this player or hold
    const running = Math.hypot(r.vx, r.vy) >= 2.5;
    const bias = biasOf(r);
    for (const L0 of running ? LEADS : [0]) {
      const o = evalOption(G, h, r, L0);
      if (!o) continue;
      o.bias = bias;
      weigh(o);
      if (o.pOpen > chance) chance = o.pOpen;
      if (!best || o.pref + bias > best.pref + best.bias) best = o;
      // straight off a pivot it would be wild: is it better to set first (the marker gets that long too)?
      if (o.u > 0.02)
        for (const st of SETTLES) {
          const w = evalOption(G, h, r, L0, st);
          if (w) w.bias = bias;
          weigh(w);
          if (w && w.pref + bias > best.pref + best.bias) best = w;
          if (!w || w.u < 0.02) break;
        }
      if (o.pOpen < LOOK_MIN) continue;
      if (!look || o.evOpen + bias > look.evOpen + look.bias) look = o;
      if (r.id === G.lookTo && (!kept || o.evOpen > kept.evOpen)) kept = o;
    }
  }
  if (kept && kept.evOpen + kept.bias > look.evOpen + look.bias - LOOK_STICK) look = kept;
  return { best, look, chance, shot, dump, dumpLook };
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

// A set can say: from this stall count the thrower turns to the reset and takes
// one that is open enough (RESET_MIN), without weighing it against keeping the
// disc (how a team that "looks to the dump at 4" plays).
export function takesReset(G, o, stall) {
  const from = G.resetFrom(G.players[G.holder].team);
  if (!o || from == null || stall < from) return false;
  const h = G.players[G.holder];
  const s = Math.min(1, stall / STALL_MAX);
  return o.p >= Math.min(RESET_MIN, h.th.pMin - (h.th.pMin - 0.35) * smooth(s, 0.6, 0.95));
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
// passes through it at catchable height, in the steady wind (the gust is not known).
const CALM = { x: 0, y: 0 };
export function aimedFlight(h, o, S, roll, spin, power, lift = 0, wind = CALM) {
  // h = where the disc leaves the hand
  let ax = o.Cx;
  let ay = o.Cy;
  let speed = Math.min(S.v, power);
  let traj = null;
  let miss = Infinity;
  let tClose = 0;
  for (let it = 0; it < 5; it++) {
    const hd = Math.hypot(ax - h.x, ay - h.y) || 1;
    const rel = { x: h.x, y: h.y, z: RELEASE_Z, speed, hx: (ax - h.x) / hd, hy: (ay - h.y) / hd, elev: S.elev + lift, pitch: S.pitch + lift, roll, spin };
    traj = simulateDisc(rel, wind);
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

const TILTS = [0.17, 0.35, 0.52, 0.65]; // release tilts tried for a curved throw, radians (10 to 37 degrees)
const LIFTS = [0, 0.05, 0.1]; // and extra elevation with them, radians

// Let it go. Returns {blocked: marker} if the mark got a hand on it, else
// {samples, roll} for the flight.
export function release(G) {
  const o = G.pending;
  const h = G.players[o.from];
  const th = h.th;
  const rng = G.rng;
  // Released a step out to one side: to the thrower's right is a right-hander's
  // forehand (spin -1), to the left a backhand (+1).
  const spin = -o.side;
  const ux = (o.Cx - h.x) / o.d;
  const uy = (o.Cy - h.y) / o.d;
  const bend = o.bend || 0;
  const [rx, ry] = releasePoint(h, bend ? o.hx : ux, bend ? o.hy : uy, o.side, 0.8 * stepOf(th));
  const from = { x: rx, y: ry };
  // the straight line from the release point to the target
  const cd = Math.hypot(o.Cx - rx, o.Cy - ry) || 1;
  const cx = (o.Cx - rx) / cd;
  const cy = (o.Cy - ry) / cd;
  let best = null;
  for (const c of o.tab.candidates(o.d, o.Tf, 3)) {
    const S = o.tab.sims[c.sim];
    const roll = (S.roll || 0) * spin; // the table's release roll is for a clockwise spin
    // A curved throw: tilt it (and lift it a little: a tilted disc carries less)
    // until the line it leaves on is as far off the straight one as wanted.
    for (const tilt of bend ? TILTS : [0])
      for (const lift of tilt ? LIFTS : [0]) {
        const traj = aimedFlight(from, o, S, roll + Math.sign(bend) * tilt, spin, th.power, lift, G.wind);
        if (!traj.rel) continue;
        const zc = sampleAt(traj, traj.tClose).z;
        const got = Math.atan2(cx * traj.rel.hy - cy * traj.rel.hx, cx * traj.rel.hx + cy * traj.rel.hy); // the line it leaves on, from the straight one
        const score = -2 * Math.max(0, traj.miss - 0.5) - Math.max(0, zc - 1.9) - 0.3 * Math.abs(traj.tClose - o.Tf) - (bend ? 1.5 * Math.max(0, 0.9 - zc) + 6 * Math.abs(got - bend) : 0);
        if (!best || score > best.score) best = { rel: traj.rel, score, got: bend ? got : 0 };
      }
  }
  if (!best) return null;
  // The mark, where the marker is now: the thrower is committed to the side they
  // chose, and to the line the disc leaves on (as curved as the flight allowed).
  const marker = markerOf(G, h);
  const [lx, ly] = bend ? turned(ux, uy, best.got) : [ux, uy];
  const threat = marker ? sideThreat(h, marker, lx, ly, o.side) : 0;
  if (marker && rng() < blockOf(marker.A) * threat) return { blocked: marker };
  const mc = markCost(h, { marker, threat, off: o.off, u: unsettled(G.pivMoved()), bend, d: o.d });
  const sigma = (aimError(th, o.d, o.hard) / th.skill) * (th.slip ?? 1) * mc.wide;
  const rel = { ...best.rel };
  const angErr = (rng.gauss() * sigma) / o.d;
  const ca = Math.cos(angErr);
  const sa = Math.sin(angErr);
  const hx = rel.hx * ca - rel.hy * sa;
  const hy = rel.hx * sa + rel.hy * ca;
  rel.hx = hx;
  rel.hy = hy;
  rel.speed *= 1 + ((rng.gauss() * sigma) / o.d) * SPEED_ERR;
  // flown in the wind there is at that moment: the steady wind and a gust
  return { samples: simulateDisc(rel, gusty(G.wind, rng)), roll: rel.roll, bend: best.got };
}
