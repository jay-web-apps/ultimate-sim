// Runs the live simulation off the main thread, so the page's controls never
// wait on the cutter's planner or on throw-table builds. The page sends
// commands; this posts back plain snapshots for the renderer.
import { tableFor } from '../core/flight.js';
import { Sim } from '../core/sim.js';
import { evalCatchPoint, holdValue, throwerAccepts } from '../core/evaluate.js';
import { timeToReach } from '../core/physics.js';
import { stanceSpot } from '../core/agents.js';
import { solveThrow, tiltForRoll } from '../core/aim.js';
import { BLOCK_EXTRA } from '../core/contest.js';

let sim = null;
let gen = 0;
let playing = false;
let speed = 1;
let showHeat = true;
let acc = 0;
let last = performance.now();
let heatK = -99;
let planStart = -1;
let pathT0 = -1;
let inputNow = { pad: [0, 0], jump: 0, dive: 0, stutter: 0 };

// For every spot on the open side: if the cutter ran there right now and the
// thrower threw it, would it be completed?
function computeHeat() {
  const env = sim.env;
  const cell = 1.6;
  const cells = [];
  const hv = holdValue(env, sim.t);
  const sep = Math.hypot(sim.cut.x - sim.def.x, sim.cut.y - sim.def.y);
  for (let y = sim.T.y + 2; y < 100.5; y += cell) {
    for (let x = cell / 2; x < 36.6; x += cell) {
      if ((x - sim.T.x) * sim.cfg.openSide < 1.5) continue;
      const Lc = timeToReach(sim.cut, sim.cutA, x, y, 0, 0);
      if (Lc > 3.6) continue;
      const hx = x - sim.cut.x;
      const hy = y - sim.cut.y;
      const hd = Math.hypot(hx, hy) || 1;
      const r = evalCatchPoint(env, x, y, Lc, sim.def, { ux: hx / hd, uy: hy / hd, s: 0.8 * sim.cutA.vmax, sep, x: sim.cut.x, y: sim.cut.y });
      if (!r) continue;
      cells.push({ x, y, p: r.p, accept: (r.pref ?? r.ev) >= hv && throwerAccepts(env, r, sim.t) });
    }
  }
  return { cell, cells };
}

const lite = (b) => (b ? { Cx: b.Cx, Cy: b.Cy, p: b.p, gain: b.gain, ev: b.ev, user: !!b.user } : null);
const pt = (p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy });

function post(force) {
  const s = sim;
  const snap = {
    type: 'snap',
    gen,
    t: s.t,
    phase: s.phase,
    T: s.T,
    obstacles: s.obstacles,
    stackDefs: s.stackDefs,
    cut: pt(s.cut),
    def: pt(s.def),
    trail: s.trail,
    defTarget: s.defTarget ? { x: s.defTarget.x, y: s.defTarget.y } : null,
    lastBest: lite(s.lastBest),
    pending: lite(s.pending),
    hold: holdValue(s.env, s.t),
    disc: s.disc ? { target: s.disc.target, now: s.discNow(), roll: s.disc.roll, inverted: s.disc.inverted } : null,
    outcome: s.outcome,
    control: s.control,
    pose: { cut: s.pose('cut'), def: s.pose('def') },
    // where the defender will try to stay once the cutter moves
    coverSpot: s.strat.cover ? stanceSpot(s.T, s.cfg.openSide, s.cut.x, s.cut.y, s.strat.cover) : null,
    routeIdx: s.routeIdx,
    // where each AI player thinks the disc will come down
    reads: s.reads,
    // how high each player can get a hand: standing, and at the top of a good jump
    reach: {
      cut: { stand: s.cutA.standZ, top: s.cutA.standZ + s.cutA.jump },
      def: { stand: s.defA.standZ + BLOCK_EXTRA, top: s.defA.standZ + s.defA.jump + BLOCK_EXTRA },
    },
  };
  // The whole flight, once per throw (for the height strip).
  if (s.disc && (force || s.disc.t0 !== pathT0)) {
    pathT0 = s.disc.t0;
    snap.discPath = s.disc.samples.filter((q, i) => i % 3 === 0).map((q) => ({ x: q.x, y: q.y, z: q.z, t: q.t }));
  }
  // The bulky parts only go when they change.
  if (s.plan && (force || s.plan.start !== planStart)) {
    planStart = s.plan.start;
    snap.planPaths = s.planPaths;
  }
  if (showHeat && s.phase === 'cut' && (force || s.k - heatK >= 2)) {
    heatK = s.k;
    snap.heat = computeHeat();
  }
  self.postMessage(snap);
}

function restart(cfg, g) {
  gen = g;
  sim = new Sim(cfg, tableFor(cfg.weather, cfg.openSide, cfg.thrower.power));
  sim.recordPlans = true;
  // carry the pad over, but not presses made before this rep
  sim.setInput({ ...inputNow });
  sim.seen = { jump: inputNow.jump, dive: inputNow.dive, stutter: inputNow.stutter };
  if (sim.control.cutter === 'ai') sim.replan(); // show the cutter's options before the first step
  acc = 0;
  heatK = -99;
  planStart = -1;
  pathT0 = -1;
  post(true);
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'restart') restart(m.cfg, m.gen);
  else if (m.type === 'play') {
    playing = m.playing;
    last = performance.now();
  } else if (m.type === 'speed') speed = m.speed;
  else if (m.type === 'heat') {
    showHeat = m.on;
    if (sim) post(true);
  } else if (m.type === 'step' && sim && !sim.outcome) {
    sim.step();
    post(false);
  } else if (m.type === 'input') {
    inputNow = { ...inputNow, ...m.input };
    if (sim) sim.setInput(inputNow);
  } else if (m.type === 'throw' && sim && m.gen === gen) {
    if (sim.userThrow(m.aim)) post(false);
  } else if (m.type === 'preview' && sim && m.gen === gen) {
    // The flight the thrower is going for, in the wind they expect.
    const sol = solveThrow(sim.T, { x: m.aim.x, y: m.aim.y }, { type: m.aim.type || (m.aim.inverted ? 'inv' : 'bh'), bend: m.aim.bend, tilt: m.aim.tilt }, sim.wind, sim.cfg.thrower.power);
    const path = sol ? sol.traj.filter((q, i) => i % 3 === 0 && q.t <= sol.tArrive + 0.3).map((q) => ({ x: q.x, y: q.y, z: q.z })) : [];
    self.postMessage({ type: 'preview', gen, id: m.id, path, at: sol ? { x: sol.at.x, y: sol.at.y } : null, tArrive: sol ? sol.tArrive : null, roll: sol ? sol.roll : 0, tilt: sol ? tiltForRoll(sol.type, sol.roll) : 0, bulge: sol ? sol.bulge : 0, speed: sol ? sol.rel.speed : 0 });
  }
};

setInterval(() => {
  const now = performance.now();
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!sim || !playing || sim.outcome) return;
  acc += real * speed;
  let stepped = false;
  // At most 4 steps a tick, so a slow device falls behind instead of freezing.
  for (let n = 0; n < 4 && acc >= sim.cfg.dt && !sim.outcome; n++) {
    sim.step();
    acc -= sim.cfg.dt;
    stepped = true;
  }
  if (acc > sim.cfg.dt) acc = sim.cfg.dt;
  if (stepped) post(false);
}, 16);
