// Runs the live simulation off the main thread, so the page's controls never
// wait on the cutter's planner or on throw-table builds. The page sends
// commands; this posts back plain snapshots for the renderer.
import { tableFor } from '../core/flight.js';
import { Sim } from '../core/sim.js';
import { evalCatchPoint, holdValue, throwerAccepts } from '../core/evaluate.js';
import { timeToReach } from '../core/physics.js';

let sim = null;
let gen = 0;
let playing = false;
let speed = 1;
let showHeat = true;
let acc = 0;
let last = performance.now();
let heatK = -99;
let planStart = -1;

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
      cells.push({ x, y, p: r.p, accept: r.ev >= hv && throwerAccepts(env, r, sim.t) });
    }
  }
  return { cell, cells };
}

const lite = (b) => (b ? { Cx: b.Cx, Cy: b.Cy, p: b.p, gain: b.gain, ev: b.ev } : null);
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
    cut: pt(s.cut),
    def: pt(s.def),
    trail: s.trail,
    defTarget: s.defTarget ? { x: s.defTarget.x, y: s.defTarget.y } : null,
    lastBest: lite(s.lastBest),
    pending: lite(s.pending),
    hold: holdValue(s.env, s.t),
    disc: s.disc ? { target: s.disc.target, now: s.discNow(), roll: s.disc.roll } : null,
    outcome: s.outcome,
  };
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
  sim = new Sim(cfg, tableFor(cfg.weather, cfg.openSide));
  sim.recordPlans = true;
  sim.replan(); // show the cutter's options before the first step
  acc = 0;
  heatK = -99;
  planStart = -1;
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
