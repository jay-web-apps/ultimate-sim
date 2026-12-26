// Offensive sets as data: the playbook. A set is six positions for the players
// without the disc, plus what the thrower does. Each position has a place to
// stand and an ordered list of options: the preferred cut first, then its
// backups (counters). src/game/offense.js runs any set written this way.
//
// Distances are metres. `fwd` = downfield of the disc (the way the offense
// attacks). `side` = toward the open (force) side, measured `from` the disc
// ('disc') or from the middle of the field ('mid'; the set's `pull` moves that
// line part of the way toward the disc).
import { YD } from '../core/config.js';
import { W, L, clamp } from './rules.js';

// The named cuts. The name sets how long the cut lasts after the fake (`hold`),
// whether the cutter waits at the spot (`sit`), how long the fake is, how much
// room it needs, and where a new option of this kind starts out (`to`); the
// spot itself belongs to each option and can be moved.
export const CUTS = {
  under: { label: 'Under, open side', hold: 2.6, sit: true, fake: [0.4, 0.8], room: 4, spread: 2.5, to: { fwd: 6, side: 8.5, from: 'disc' } },
  deep: { label: 'Deep', hold: 3.6, sit: false, fake: [0.4, 0.8], room: 13, maxFrom: 32, spread: 3, to: { fwd: 99, side: 4, from: 'mid' } },
  break: { label: 'Under, break side', hold: 2.6, sit: true, fake: [0.4, 0.8], room: 4, spread: 2, to: { fwd: 6, side: -8, from: 'disc' } },
  in: { label: 'Straight in', hold: 2.4, sit: true, fake: [0.4, 0.7], room: 4, spread: 1.5, to: { fwd: 5, side: 0, from: 'mid' } },
  upline: { label: 'Up the line', hold: 2.0, sit: true, fake: [0.35, 0.55], room: 3, spread: 0, to: { fwd: 8, side: 4, from: 'disc' } },
  back: { label: 'Back (the dump)', hold: 2.0, sit: true, fake: [0.35, 0.55], room: 3, spread: 0, to: { fwd: -8, side: 10, from: 'disc' } },
  swing: { label: 'Swing, across the field', hold: 2.4, sit: true, fake: [0.35, 0.55], room: 3, spread: 1, to: { fwd: -2, side: -13, from: 'disc' } },
};
// Throw-and-go: what the thrower does after a short throw.
// `to`: metres downfield of where the throw is going, and to the thrower's side of it.
export const GO = { label: 'Throw and go', hold: 3, maxThrow: 18, to: { fwd: 7, side: 4 } };

// Jason (2026-12-24): when the thrower turns to the dump "depends on the set, but often looking at stall 4".
// The vertical and side stacks say 4 (thrower.reset; null = only when a reset beats holding on), and their handlers start their cut then.
const RESET_AT = 4;

// What a team knows of its own offense, for weighing a long throw against keeping the disc (throwing.js groundOf):
// the chance that a possession scores with the disc 0-10, 10-20, 20-30, 30-40, 40-50, 50-60 and 60+ m from the goal
// line. Measured from games between two teams that throw only when sure, `node tools/ground.mjs`; measure again
// when the model changes. A set of one's own starts from the vertical stack's numbers and learns from the game.
const GROUND = {
  vertical: [0.79, 0.66, 0.51, 0.37, 0.31, 0.26, 0.19],
  horizontal: [0.84, 0.75, 0.66, 0.56, 0.51, 0.43, 0.36],
  side: [0.78, 0.62, 0.51, 0.4, 0.32, 0.28, 0.2],
  vertical3: [0.81, 0.69, 0.58, 0.47, 0.37, 0.28, 0.23],
};

const opt = (cut, to) => ({ cut, to: { ...CUTS[cut].to, ...to } });
const stackUnder = (fwd) => clamp(fwd - 9, 4, 22); // an under comes about 9 m back toward the disc

function verticalStack() {
  const positions = [
    { id: 'R', name: 'Reset', handler: true, at: { fwd: -4, side: 5, from: 'disc' }, flip: true, stall: 4, options: [opt('upline'), opt('back')] },
  ];
  for (let i = 0; i < 5; i++) {
    const fwd = (10 + 3 * i) * YD;
    positions.push({
      id: `S${i + 1}`,
      name: i === 0 ? 'Stack 1 (front)' : i === 4 ? 'Stack 5 (back)' : `Stack ${i + 1}`,
      at: { fwd, side: 0, from: 'mid' },
      turn: 5 - i, // the back of the stack goes first
      options: [opt('under', { fwd: stackUnder(fwd) }), opt('deep')],
      clear: { side: -3.5, from: 'mid' }, // out on the break side of the stack, then back in
    });
  }
  return { label: 'Vertical stack', handlers: 2, pull: 0.35, ground: GROUND.vertical, flow: { next: 1.7, most: 2, counters: true }, thrower: { looks: [], go: null, reset: RESET_AT }, positions };
}

function horizontalStack() {
  const lanes = [-13, -4.5, 4.5, 13];
  const turns = [4, 2, 1, 3]; // the inside cutter on the open side first
  const positions = [
    { id: 'HO', name: 'Handler, open side', handler: true, at: { fwd: -2, side: 9, from: 'disc' }, stall: 3.5, options: [opt('upline', { fwd: 8, side: 6 }), opt('back', { fwd: -6, side: 12 })] },
    { id: 'HB', name: 'Handler, break side', handler: true, at: { fwd: -2, side: -9, from: 'disc' }, stall: 3.5, options: [opt('swing', { fwd: 0, side: -13 }), opt('upline', { fwd: 8, side: -6 })] },
  ];
  lanes.forEach((side, i) => {
    const inside = Math.abs(side) < 8;
    const under = opt('in', { fwd: 5.5, side, from: 'mid' });
    const deep = opt('deep', { side, from: 'mid' });
    positions.push({ id: `C${i + 1}`, name: `Cutter ${i + 1}${i === 0 ? ' (break side)' : i === 3 ? ' (open side)' : ''}`, at: { fwd: 14, side, from: 'mid' }, turn: turns[i], options: inside ? [under, deep] : [deep, under] });
  });
  // (no count for turning to the reset here: this set's two handlers are at work from stall 3.5 and are thrown to
  // as part of its flow; with the count at 4 the thrower forces passes to them mid-cut and the set scores far less)
  return { label: 'Horizontal stack', handlers: 3, pull: 0, ground: GROUND.horizontal, flow: { next: 1.4, most: 2, counters: true }, thrower: { looks: [], go: null, reset: null }, positions };
}

function sideStack() {
  const positions = [
    { id: 'R', name: 'Reset', handler: true, at: { fwd: -4, side: 5, from: 'disc' }, flip: true, stall: 4, options: [opt('upline'), opt('back')] },
    { id: 'I', name: 'Isolated cutter', at: { fwd: 14, side: 3, from: 'mid' }, turn: 1, options: [opt('under', { fwd: 5, side: 7 }), opt('deep', { side: 5 })] },
  ];
  for (let i = 0; i < 4; i++) {
    const fwd = (9 + 3 * i) * YD;
    positions.push({
      id: `S${i + 1}`,
      name: `Side stack ${i + 1}${i === 0 ? ' (front)' : i === 3 ? ' (back)' : ''}`,
      at: { fwd, side: -12, from: 'mid' },
      turn: 2 + i,
      options: [opt('under', { fwd: stackUnder(fwd) + 2, side: 6 }), opt('deep', { side: 4 })],
    });
  }
  return { label: 'Side stack', handlers: 2, pull: 0, ground: GROUND.side, flow: { next: 1.9, most: 2, counters: true }, thrower: { looks: [], go: null, reset: RESET_AT }, positions };
}

// A vertical stack with three handlers: the reset behind on the open side, a
// second handler level with the disc on the break side for the swing, four in the stack.
function verticalThree() {
  const v = verticalStack();
  const positions = [
    v.positions[0],
    { id: 'HB', name: 'Handler, break side', handler: true, at: { fwd: -1, side: -10, from: 'disc' }, stall: 4, options: [opt('swing', { fwd: -1, side: -14 }), opt('upline', { fwd: 8, side: -6 })] },
    ...v.positions.slice(2).map((p, i) => ({ ...p, id: `S${i + 1}`, name: i === 0 ? 'Stack 1 (front)' : i === 3 ? 'Stack 4 (back)' : `Stack ${i + 1}`, turn: 4 - i })),
  ];
  return { ...v, label: 'Vertical stack, three handlers', handlers: 3, ground: GROUND.vertical3, positions };
}

// Where the workshop keeps saved sets in the browser, {name: set}; the game page reads it.
export const BOOK_KEY = 'ultimate-playbook-v1';

export const OFFENSE_SETS = { vertical: verticalStack(), horizontal: horizontalStack(), side: sideStack(), vertical3: verticalThree() };

// A set with anything missing filled in and anything unusable dropped (sets
// are saved in the browser and edited by hand).
export function fillSet(set) {
  const base = OFFENSE_SETS.vertical;
  if (!set || !Array.isArray(set.positions) || set.positions.length !== 6) return base;
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
  const at = (a, d) => ({ fwd: num(a && a.fwd, d.fwd), side: num(a && a.side, d.side), from: a && a.from === 'mid' ? 'mid' : a && a.from === 'disc' ? 'disc' : d.from });
  const positions = set.positions.map((p, i) => {
    const b = base.positions[i];
    const options = (Array.isArray(p.options) ? p.options : []).filter((o) => o && CUTS[o.cut]).map((o) => ({ cut: o.cut, to: at(o.to, CUTS[o.cut].to) }));
    const out = { id: String(p.id || b.id), name: String(p.name || p.id || b.name), handler: !!p.handler, at: at(p.at, b.at), options };
    if (p.flip) out.flip = true;
    if (p.turn != null && p.turn !== '') out.turn = num(p.turn, 1);
    if (p.stall != null && p.stall !== '') out.stall = num(p.stall, 4.5);
    if (p.clear) out.clear = { side: num(p.clear.side, -3.5), from: p.clear.from === 'disc' ? 'disc' : 'mid' };
    return out;
  });
  const nH = positions.filter((p) => p.handler).length;
  const flow = set.flow || {};
  const th = set.thrower || {};
  const ids = new Set(positions.map((p) => p.id));
  return {
    label: String(set.label || 'My set'),
    handlers: nH + 1, // the handler positions, and one for the disc
    pull: clamp(num(set.pull, 0), 0, 1),
    ground: Array.isArray(set.ground) && set.ground.length === 7 && set.ground.every((v) => v > 0 && v <= 1) ? set.ground.map(Number) : GROUND.vertical,
    flow: { next: clamp(num(flow.next, 1.7), 0.3, 6), most: clamp(Math.round(num(flow.most, 2)), 1, 4), counters: flow.counters !== false },
    thrower: { looks: (Array.isArray(th.looks) ? th.looks : []).filter((id) => ids.has(id)), go: th.go ? { fwd: num(th.go.fwd, GO.to.fwd), side: num(th.go.side, GO.to.side) } : null, reset: th.reset != null && th.reset !== '' ? clamp(num(th.reset, 6), 0, 9) : null },
    positions,
  };
}

// The set a team is running: one it was given whole (from the workshop), or a preset by name.
// `go` on the team (the game page's switch) adds throw-and-go to a set that has none.
export function setOf(G, team) {
  const o = G.cfg.teams[team].offense;
  if (o.filled) return o.filled;
  let set = o.custom ? fillSet(o.custom) : OFFENSE_SETS[o.set] || OFFENSE_SETS.vertical;
  if (o.go && !set.thrower.go) set = { ...set, thrower: { ...set.thrower, go: { ...GO.to } } };
  Object.defineProperty(o, 'filled', { value: set, enumerable: false }); // worked out once; not copied or saved with the settings
  return set;
}

// A place {fwd, side, from} on the field, with the disc at `ref`. `flip` = -1
// mirrors a place measured from the disc onto the other side of it.
export function spotOf(G, team, ref, set, at, flip = 1) {
  const x0 = at.from === 'mid' ? clamp(W / 2 + (set.pull || 0) * (ref.x - W / 2), W / 2 - 7, W / 2 + 7) : ref.x;
  return { x: x0 + G.openX(team) * at.side * (at.from === 'mid' ? 1 : flip), y: ref.y + G.dir[team] * at.fwd };
}

// Where every position stands with the disc at `ref`: squeezed up when the
// back of the end zone is close, and kept on the field. A position marked
// `flip` goes to the other side of the disc when its own side has no room.
export function formation(G, team, ref, set) {
  const d = G.dir[team];
  const back = d > 0 ? L - 3 : 3;
  const room = d * (back - ref.y);
  let maxF = 0;
  for (const p of set.positions) if (p.at.fwd > maxF) maxF = p.at.fwd;
  const k = maxF > 0 ? clamp((room - 0.5) / maxF, 0.25, 1) : 1;
  const out = [];
  for (const p of set.positions) {
    const at = p.at.fwd > 0 ? { ...p.at, fwd: p.at.fwd * k } : p.at;
    let flip = 1;
    let s = spotOf(G, team, ref, set, at);
    if (p.flip && at.from === 'disc' && (s.x < 2 || s.x > W - 2)) {
      flip = -1;
      s = spotOf(G, team, ref, set, at, flip);
    }
    const x = clamp(s.x, 2, W - 2);
    // squeezed against a sideline next to the disc: drop in behind it instead
    if (at.from === 'disc' && Math.abs(x - ref.x) < 0.5 * Math.abs(at.side) && Math.abs(x - ref.x) < 4) s.y -= d * 4;
    out.push({ x, y: clamp(s.y, 1.5, L - 1.5), flip });
  }
  return out;
}
