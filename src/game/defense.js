// Defense AI for the 7-on-7 game. Each defender has a job. G1 has one job,
// `man`: hold a spot relative to your player (open side; under, level or deep),
// seeing them a reaction time late; if your player has the disc, mark them on
// the side that sends the throw to the force.
import { steerArrive, steerVelocity, applyControl } from '../core/physics.js';
import { MAN_STANCES } from './sets.js';

export const MARK_OFF = 1.1; // how far the marker stands from the thrower, m
const C30 = Math.cos(Math.PI / 6);
const S30 = Math.sin(Math.PI / 6);

// Where the marker stands: on the break side, a little downfield, so the open
// side and straight downfield are free and the break side is covered.
export function markSpot(G, at) {
  const o = G.offense;
  return { x: at.x - G.openX(o) * C30 * MARK_OFF, y: at.y + G.dir[o] * S30 * MARK_OFF };
}

// The spot a man defender wants, for their player seen at (px, py).
export function coverSpot(G, px, py, ref, stance) {
  const o = G.offense;
  const d = G.dir[o];
  // A player level with or behind the disc (a handler): stay downfield of them.
  if (d * (py - ref.y) < 2) return { x: px + Math.sign(ref.x - px || 1) * 0.5, y: py + d * 1.5 };
  return { x: px + G.openX(o) * stance.open, y: py - d * stance.under };
}

export function defenseTick(G, skip) {
  const team = 1 - G.offense;
  const stance = MAN_STANCES[G.cfg.teams[team].defense.stance] || MAN_STANCES.level;
  const ref = G.ref();
  const dt = G.cfg.dt;
  // Who gets marked: the thrower, or the player about to pick the disc up.
  let marked = G.holder != null ? G.players[G.holder] : null;
  let at = marked;
  if (!marked && G.phase === 'pickup' && G.picker != null) {
    const pk = G.players[G.picker];
    if (Math.hypot(pk.x - G.disc.x, pk.y - G.disc.y) < 5) {
      marked = pk;
      at = G.disc;
    }
  }
  for (const q of G.teamPlayers(team)) {
    if (skip.has(q.id) || q.busy) continue;
    const A = q.A;
    q.arms = 'out';
    if (marked && q.man === marked.id) {
      const s = markSpot(G, at);
      const a = steerArrive(q, s.x, s.y, A);
      applyControl(q, a[0], a[1], A, dt);
      q.arms = 'mark';
      continue;
    }
    const man = G.players[q.man];
    const per = G.perceived(man, A.reaction);
    const look = A.reaction * A.anticipation;
    const s = coverSpot(G, per.x + per.vx * look, per.y + per.vy * look, ref, stance);
    let vx = per.vx + (s.x - q.x) * A.trackGain;
    let vy = per.vy + (s.y - q.y) * A.trackGain;
    const sp = Math.hypot(vx, vy);
    if (sp > A.vmax) {
      vx *= A.vmax / sp;
      vy *= A.vmax / sp;
    }
    let [ax, ay] = steerVelocity(q, vx, vy, 0.12);
    const m = Math.hypot(ax, ay);
    if (m > A.aGrip) {
      ax *= A.aGrip / m;
      ay *= A.aGrip / m;
    }
    applyControl(q, ax, ay, A, dt);
  }
}
