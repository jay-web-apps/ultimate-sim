// Runs the 7-on-7 game off the main thread. The page sends commands; this
// posts plain snapshots (and new play-by-play events) for the page to draw.
// The same messages could come from other people's devices later: the game
// only ever sees commands in and snapshots out.
import { tableFor } from '../core/flight.js';
import { Game } from '../game/game.js';
import { BreakDrill, runBreakReps } from '../game/breakdrill.js';
import { SetDrill, runSetReps } from '../game/setdrill.js';
import { PlayDrill, runPlayReps, previewPlay } from '../game/playdrill.js';
import { MARK_STANCES } from '../game/mark.js';

let G = null;
let gen = 0;
let playing = false;
let speed = 1;
let acc = 0;
let last = performance.now();
let sent = 0; // events already posted
let tables = null;

function post() {
  const events = G.events.slice(sent);
  sent = G.events.length;
  self.postMessage({ type: 'snap', gen, snap: G.snapshot(), events, dt: G.cfg.dt, speed });
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'new') {
    // calm air for now, one arm strength: one throw table
    tables ??= tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
    gen = m.gen;
    G = m.kind === 'break' ? new BreakDrill(m.cfg, tables) : m.kind === 'set' ? new SetDrill(m.cfg, tables) : m.kind === 'play' ? new PlayDrill(m.cfg, tables) : new Game(m.cfg, tables);
    sent = 0;
    acc = 0;
    post();
  } else if (m.type === 'preview') {
    // the play workshop's editor: the play run to one moment with the thrower holding the disc (a separate game)
    tables ??= tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
    self.postMessage({ type: 'preview', id: m.id, t: m.t, ...previewPlay(m.cfg, tables, m.t) });
    last = performance.now();
  } else if (m.type === 'batch' && m.kind === 'play') {
    tables ??= tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
    self.postMessage({ type: 'batch', id: m.id, reps: m.reps, s: runPlayReps(m.cfg, tables, m.reps) });
    last = performance.now();
  } else if (m.type === 'batch' && m.kind === 'set') {
    // the set workshop: many possessions of the set as it stands (blocks this worker for a moment)
    tables ??= tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
    self.postMessage({ type: 'batch', id: m.id, reps: m.reps, s: runSetReps(m.cfg, tables, m.reps) });
    last = performance.now();
  } else if (m.type === 'batch') {
    // the break-mark drill, many reps for each marking stance (blocks this worker for a moment)
    tables ??= tableFor({ windSpeed: 0, windDir: 0 }, 1, 30);
    // each stance on its own, then the inside-out first and the around from a stall count
    const plans = Object.entries(MARK_STANCES).map(([k, v]) => ({ label: v.label, mark: k, plan: [] }));
    const c0 = (m.cfg.drill && m.cfg.drill.count) || 0;
    for (const at of [c0 + 2, c0 + 3, c0 + 4].filter((a) => a <= 8)) plans.push({ label: `Inside-out, then the around from stall ${at}`, mark: 'io', plan: [{ from: at, mark: 'around' }] });
    const rows = plans.map((p) => {
      const cfg = JSON.parse(JSON.stringify(m.cfg));
      cfg.teams[1].defense.mark = p.mark;
      cfg.teams[1].defense.markPlan = p.plan;
      return { label: p.label, s: runBreakReps(cfg, tables, m.reps) };
    });
    self.postMessage({ type: 'batch', id: m.id, reps: m.reps, rows });
    last = performance.now();
  } else if (m.type === 'play') {
    playing = m.playing;
    last = performance.now();
  } else if (m.type === 'speed') speed = m.speed;
  else if (m.type === 'teams' && G) {
    // sets and defenses can change while the game runs
    if (m.field) G.cfg.field = m.field; // footing changes at once
    if (m.wind && (m.wind.mph !== G.cfg.wind.mph || m.wind.dir !== G.cfg.wind.dir)) {
      G.cfg.wind = m.wind; // and so does the wind (the throws are worked out again: a few seconds)
      G.setWind();
      last = performance.now();
    }
    G.setTeams(m.teams);
    G.cfg.gameTo = m.gameTo;
    G.cfg.start = m.start; // from the next point
  } else if (m.type === 'step' && G && G.phase !== 'over') {
    G.step();
    post();
  }
};

setInterval(() => {
  const now = performance.now();
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!G || !playing || G.phase === 'over') return;
  acc += real * speed;
  const dt = G.cfg.dt;
  let stepped = false;
  // At most 8 steps a tick, so a slow device falls behind instead of freezing.
  for (let n = 0; n < 8 && acc >= dt && G.phase !== 'over'; n++) {
    G.step();
    acc -= dt;
    stepped = true;
  }
  if (acc > dt) acc = dt;
  if (stepped) post();
}, 16);
