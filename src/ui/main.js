import { defaultConfig, DEFENSE_PRESETS, YD, MPH, FIELD } from '../core/config.js';
import { Renderer } from './render.js';
import { simulateDisc } from '../core/flight.js';
import { VERSION } from '../version.js';

const $ = (id) => document.getElementById(id);
const renderer = new Renderer($('field'));

let seed = 1;
let sim = null; // latest snapshot from the sim worker, shaped like a Sim for the renderer
let gen = 0; // which restart a snapshot belongs to
let cfgNow = null;
let playing = false;
let heat = null;
let dirty = true; // something changed that needs a redraw
let doneAt = 0;

// Things set by dragging on the field rather than by sliders.
// The cutter's route, relative to where the cutter starts: a = metres toward the open side, b = metres downfield.
// So it moves with the cutter and mirrors when the force flips. pace = share of top speed on the way to the
// point; wait = seconds to stand there; stutter = stutter step on arrival.
let route = []; // [{a, b, pace, wait, stutter}]
let cutStart = null; // {depth, lateral} in metres, or null for the default
let aim = null; // the user's throw being set up: {target, pts, bend, preview}

// Route points <-> field coordinates.
function routeOrigin() {
  const cs = cutStart || defaultConfig().cutterStart;
  return { x: FIELD.width / 2 + cs.lateral * num('openSide'), y: FIELD.length / 2 + cs.depth, os: num('openSide') };
}
function routeAbs() {
  const o = routeOrigin();
  return route.map((p) => ({ x: o.x + p.a * o.os, y: o.y + p.b, stutter: !!p.stutter, pace: p.pace ?? 1, wait: p.wait || 0 }));
}
function toRel(f) {
  const o = routeOrigin();
  return { a: (f.x - o.x) * o.os, b: f.y - o.y };
}

// The simulation runs in a worker; this thread only draws.
const simWorker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
simWorker.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'preview') {
    if (aim && m.gen === gen && m.id === aim.id) {
      aim.preview = m.path;
      aim.sol = { bulge: m.bulge, speed: m.speed, tilt: m.tilt };
      showAimBar();
      dirty = true;
    }
    return;
  }
  if (m.type !== 'snap' || m.gen !== gen) return;
  if (m.heat) heat = m.heat;
  m.planPaths ??= sim && sim.gen === m.gen ? sim.planPaths : [];
  if (m.disc) m.discPath ??= sim && sim.gen === m.gen ? sim.discPath : null;
  if (m.outcome && !(sim && sim.outcome)) {
    doneAt = performance.now();
    if (m.outcome.type === 'pick') onPick();
  }
  m.cfg = cfgNow;
  m.discNow = () => (m.disc ? m.disc.now : null);
  sim = m;
  if (aim && sim.phase !== 'cut') clearAim();
  dirty = true;
};

// ---- controls -> config ---------------------------------------------------
const under = (v) => (v === 0 ? 'level' : v > 0 ? `${v} yd under` : `${-v} yd deep`);
const open = (v) => (v === 0 ? 'head-up' : v > 0 ? `${v} yd` : `${-v} yd to break side`);
const fmt = {
  defUnder: under, covUnder: under,
  defOpen: open, covOpen: open,
  cSpeed: (v) => `${v} mph`, dSpeed: (v) => `${v} mph`,
  cAccel: (v) => `${v} m/s²`, dAccel: (v) => `${v} m/s²`,
  cCut: (v) => `${v} m/s²`, dCut: (v) => `${v} m/s²`,
  cCatch: (v) => `${Math.round(v * 100)}%`,
  cHigh: (v) => `${v} ft`, dHigh: (v) => `${v} ft`,
  cTiming: (v) => `${Math.round(v * 100)}%`, dTiming: (v) => `${Math.round(v * 100)}%`,
  cRead: (v) => `${Math.round(v * 100)}%`, dRead: (v) => `${Math.round(v * 100)}%`,
  dBite: (v) => (v < 0.15 ? 'disciplined' : v > 0.7 ? `${Math.round(v * 100)}% (bites hard)` : `${Math.round(v * 100)}%`),
  dReact: (v) => `${v.toFixed(2)} s`, dAnt: (v) => `${Math.round(v * 100)}%`,
  tSkill: (v) => `${v.toFixed(2)}×`, tRelease: (v) => `${v.toFixed(2)} s`,
  tPower: (v) => `${Math.round(v / MPH)} mph · about ${rangeYd(v)} yd max`,
  tHuck: (v) => (Math.abs(v - 0.5) < 0.01 ? '50% (by value alone)' : v > 0.5 ? `${Math.round(v * 100)}% (loves the long ball)` : `${Math.round(v * 100)}% (keeps it short)`),
  throwTilt: (v) => (v === 0 ? 'flat' : v > 0 ? `${v}° hyzer` : `${-v}° inside-out`),
  bSkill: (v) => (Math.abs(v - 1) < 0.01 ? 'accurately' : v > 1 ? `${v.toFixed(2)}× (overrates)` : `${v.toFixed(2)}× (underrates)`),
  bWind: (v) => (Math.abs(v - 1) < 0.01 ? 'accurately' : v < 1 ? `${Math.round(v * 100)}% (too little)` : `${Math.round(v * 100)}% (too much)`),
  bRain: (v) => (Math.abs(v - 1) < 0.01 ? 'accurately' : v < 1 ? `${Math.round(v * 100)}% (too little)` : `${Math.round(v * 100)}% (too much)`),
  wind: (v) => `${v} mph`, gust: (v) => `±${Math.round(v * 100)}%`, rain: (v) => (v === 0 ? 'dry' : `${Math.round(v * 100)}%`),
};
const num = (id) => Number($(id).value);
// Farthest a release at this speed reaches catch height on the way down, in
// calm air (yards), for the arm slider's label.
const rangeMemo = new Map();
function rangeYd(v) {
  if (!rangeMemo.has(v)) {
    let best = 0;
    for (let el = 0; el <= 30; el += 2) {
      for (const roll of [0, -0.12, -0.24]) {
        const tr = simulateDisc({ x: 0, y: 0, z: 1, speed: v, hx: 0, hy: 1, elev: (el * Math.PI) / 180, pitch: ((el + 3) * Math.PI) / 180, roll, spin: 1 }, { x: 0, y: 0 });
        for (const q of tr) if (q.vz < 0 && q.z <= 1) { best = Math.max(best, Math.hypot(q.x, q.y)); break; }
      }
    }
    rangeMemo.set(v, Math.round(best / YD / 5) * 5);
  }
  return rangeMemo.get(v);
}
const FT = 0.3048;
const STANCE = ['defUnder', 'defOpen', 'covUnder', 'covOpen'];

// A preset sets all four stance sliders; touching any of them makes it custom.
function syncStanceSliders() {
  const p = DEFENSE_PRESETS[$('defense').value];
  if (!p) return;
  $('defUnder').value = $('covUnder').value = (p.under / YD).toFixed(1);
  $('defOpen').value = $('covOpen').value = (p.open / YD).toFixed(1);
}
function setStance(id, metres) {
  const el = $(id);
  const v = Math.round((metres / YD) * 2) / 2;
  el.value = Math.max(Number(el.min), Math.min(Number(el.max), v));
  $('defense').value = 'custom';
}

// Presets jump several sliders at once; the sliders still move freely between.
const PRESETS = {
  c: { avg: { cSpeed: 15, cAccel: 7, cCut: 6.5 }, fast: { cSpeed: 18, cAccel: 8.5, cCut: 8 }, vfast: { cSpeed: 20.5, cAccel: 10, cCut: 9.5 } },
  d: { avg: { dSpeed: 15, dAccel: 7, dCut: 6.5 }, fast: { dSpeed: 18, dAccel: 8.5, dCut: 8 }, vfast: { dSpeed: 20.5, dAccel: 10, dCut: 9.5 } },
  // Fitted to Jason's huck targets: 45 yd to a receiver 4 yd clear, 60 / 70 / 80 / 90%.
  // Arm (top release speed, m/s) is part of each preset: see tools/huck.mjs.
  t: {
    avg: { tSkill: 0.7, tRelease: 0.3, tPower: 26 },
    good: { tSkill: 1, tRelease: 0.2, tPower: 30 },
    vgood: { tSkill: 1.5, tRelease: 0.17, tPower: 30 },
    elite: { tSkill: 2.5, tRelease: 0.15, tPower: 32 },
  },
};

function showPresets() {
  for (const seg of document.querySelectorAll('.seg')) {
    for (const b of seg.children) {
      const vals = PRESETS[seg.dataset.who][b.dataset.preset];
      b.classList.toggle('on', Object.entries(vals).every(([id, v]) => Math.abs(num(id) - v) < 1e-6));
    }
  }
}

function showOutputs() {
  showPresets();
  for (const [id, f] of Object.entries(fmt)) {
    const out = $(`${id}Out`);
    if (out) out.textContent = f(num(id));
  }
}

const control = () => ({ cutter: $('ctlCut').value, defender: $('ctlDef').value, thrower: $('ctlThr').value });

function readConfig() {
  const cfg = defaultConfig();
  cfg.seed = seed;
  cfg.openSide = num('openSide');
  cfg.defense = {
    preset: $('defense').value,
    under: num('defUnder') * YD,
    open: num('defOpen') * YD,
    coverUnder: num('covUnder') * YD,
    coverOpen: num('covOpen') * YD,
  };
  cfg.cutterReadsDefender = $('reads').checked;
  cfg.control = control();
  cfg.route = routeAbs();
  if (cutStart) {
    cfg.cutterStart = { ...cutStart };
    cfg.exactStart = true;
  }
  if (cfg.defense.preset === 'custom') cfg.exactStart = cfg.exactStart || dragged;
  const c = cfg.cutter;
  c.vmax = num('cSpeed') * MPH;
  c.aAcc = num('cAccel');
  c.aBrake = c.aGrip = num('cCut');
  c.catch = num('cCatch');
  c.timing = num('cTiming');
  c.read = num('cRead');
  // Catch height is the highest point a player can reach with a good jump.
  // Their standing reach is that less their jump.
  c.standZ = num('cHigh') * FT - c.jump;
  const d = cfg.defender;
  d.standZ = num('dHigh') * FT - d.jump;
  d.vmax = num('dSpeed') * MPH;
  d.aAcc = num('dAccel');
  d.aBrake = d.aGrip = num('dCut');
  d.reaction = num('dReact');
  d.anticipation = num('dAnt');
  d.timing = num('dTiming');
  d.read = num('dRead');
  d.bite = num('dBite');
  cfg.thrower.skill = num('tSkill');
  cfg.thrower.releaseDelay = num('tRelease');
  cfg.thrower.power = num('tPower');
  cfg.thrower.huck = num('tHuck');
  cfg.thrower.belief = { skill: num('bSkill'), wind: num('bWind'), rain: num('bRain') };
  cfg.weather = { windSpeed: num('wind') * MPH, windDir: num('windDir'), rain: num('rain'), gust: num('gust') };
  return cfg;
}
let dragged = false; // the defender was placed by hand

function restart() {
  cfgNow = readConfig();
  gen++;
  heat = null;
  clearAim();
  simWorker.postMessage({ type: 'restart', cfg: cfgNow, gen });
  $('seedLabel').textContent = `rep #${seed} · v${VERSION}`;
  $('banner').style.display = 'none';
  $('pickbox').hidden = true;
}

function setPlaying(p) {
  playing = p;
  $('play').textContent = p ? 'Pause' : 'Play';
  simWorker.postMessage({ type: 'play', playing: p });
}

// ---- who plays ------------------------------------------------------------
function syncControl() {
  const c = control();
  // one person, one pad
  if (c.cutter === 'pad' && c.defender === 'pad') {
    if (document.activeElement === $('ctlCut')) $('ctlDef').value = 'ai';
    else $('ctlCut').value = 'ai';
  }
  const cc = control();
  const padWho = cc.cutter === 'pad' ? 'cut' : cc.defender === 'pad' ? 'def' : null;
  $('pad').hidden = !padWho;
  updateDock();
  // On a phone, playing a player goes full screen: field above, controls below.
  if ((padWho || cc.thrower === 'user') && phone()) setFullscreen(true);
  $('bStutter').hidden = padWho !== 'cut';
  $('routeEd').hidden = cc.cutter !== 'route';
  if (cc.cutter === 'route') renderRouteTable();
  syncThrowOpts();
  const help = [
    'Before you press Play, drag the cutter or the defender to set where they start, and drag the red × to set where the defender covers from.',
  ];
  if (cc.cutter === 'route') help.push('Route: pick a cut below, or click the field to add points for the cutter to run through. Drag a point to move it, double-click it for a stutter step (S), right-click to delete it. In the table, set how fast each leg is run and whether the cutter stops and waits at a point. The cutter runs the route until the disc is thrown, then plays the disc. The route moves with the cutter when you drag them.');
  if (padWho) {
    help.push(`Control pad (below the field): drag the round stick any way, or use the arrow keys / WASD (up = downfield), <b>Space</b> to jump, <b>Shift</b> to dive${padWho === 'cut' ? ', <b>F</b> to stutter-step (slow down as if cutting, then go)' : ''}. Jumps are best timed so you peak as the disc arrives, with a few steps of run-up. Try ½× speed, or pause and Step.`);
  }
  if (cc.thrower === 'user') help.push('Throw: during the play, click where the disc should go. Then either draw its path from the thrower to that spot to bend it, or (Shape it by: tilt) set the tilt at release: hyzer (outside edge down) curves it away from your body (left for a right-handed backhand, right for a forehand), inside-out the other way. Press Throw (or Enter). The dashed line shows the flight in the wind as you expect it. Into a headwind the disc turns over much more, so it needs more hyzer; downwind it hardly turns. Better throwers hit the spot and the shape more closely.');
  $('ctlHelp').innerHTML = help.map((h) => `<li>${h}</li>`).join('');
  if (padWho && num('speed') === 1) {
    $('speed').value = '0.5';
    simWorker.postMessage({ type: 'speed', speed: 0.5 });
  }
}

// ---- full screen and the control strip ------------------------------------------
const phone = () => matchMedia('(max-width: 900px), (pointer: coarse)').matches;
function updateDock() {
  $('dock').hidden = $('pad').hidden && $('aimbar').hidden;
  dirty = true; // the field's size changes
}
function setFullscreen(on) {
  document.body.classList.toggle('fs', on);
  $('fsBtn').textContent = on ? 'Exit full screen' : 'Full screen';
  const el = document.documentElement;
  try {
    // the real thing where the browser allows it (it hides the address bar);
    // the page's own full-screen layout works either way
    if (on && !document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch {
    // not supported: the layout alone will do
  }
  dirty = true;
}
document.addEventListener('fullscreenchange', () => {
  // leaving the browser's full screen (Esc, back gesture) leaves ours too
  if (!document.fullscreenElement && document.body.classList.contains('fs')) setFullscreen(false);
});
$('fsBtn').onclick = () => setFullscreen(!document.body.classList.contains('fs'));

// ---- thumbstick and keyboard ------------------------------------------------
// The thumbstick is continuous: push the knob any way, and further for faster.
const held = new Set(); // keys held
let stick = [0, 0]; // thumbstick, +y = downfield
let sticking = false;
const presses = { jump: 0, dive: 0, stutter: 0 };
function sendInput() {
  let x = stick[0];
  let y = stick[1];
  if (held.has('left')) x -= 1;
  if (held.has('right')) x += 1;
  if (held.has('up')) y += 1;
  if (held.has('down')) y -= 1;
  const m = Math.hypot(x, y);
  if (m > 1) {
    x /= m;
    y /= m;
  }
  simWorker.postMessage({ type: 'input', input: { pad: [x, y], ...presses } });
  // the knob shows the direction, whether from a thumb or the keys
  const R = ($('joy').clientWidth - $('knob').clientWidth) / 2;
  $('knob').style.transform = `translate(${x * R}px, ${-y * R}px)`;
}
function press(kind) {
  presses[kind]++;
  sendInput();
  const b = $({ jump: 'bJump', dive: 'bDive', stutter: 'bStutter' }[kind]);
  b.classList.add('on');
  setTimeout(() => b.classList.remove('on'), 150);
}
function stickFrom(e) {
  const r = $('joy').getBoundingClientRect();
  const R = (r.width - $('knob').clientWidth) / 2;
  let x = (e.clientX - (r.left + r.width / 2)) / R;
  let y = -(e.clientY - (r.top + r.height / 2)) / R;
  const m = Math.hypot(x, y);
  if (m > 1) {
    x /= m;
    y /= m;
  }
  stick = m < 0.12 ? [0, 0] : [x, y]; // small dead zone in the middle
  sendInput();
}
$('joy').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try {
    $('joy').setPointerCapture(e.pointerId);
  } catch {
    // not a real pointer
  }
  sticking = true;
  stickFrom(e);
});
$('joy').addEventListener('pointermove', (e) => sticking && stickFrom(e));
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  $('joy').addEventListener(ev, () => {
    if (!sticking) return;
    sticking = false;
    stick = [0, 0];
    sendInput();
  });
}
for (const [id, kind] of [['bJump', 'jump'], ['bDive', 'dive'], ['bStutter', 'stutter']]) {
  $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    press(kind);
  });
}
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const typing = () => {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA');
};
window.addEventListener('keydown', (e) => {
  if (typing()) return;
  if (aim && e.code === 'Enter') return doThrow();
  if (aim && e.code === 'Escape') return cancelAim();
  if ($('pad').hidden) return;
  const k = KEYS[e.code];
  if (k) {
    e.preventDefault();
    if (!held.has(k)) {
      held.add(k);
      sendInput();
    }
  } else if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) press('jump');
  } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (!e.repeat) press('dive');
  } else if (e.code === 'KeyF' && !$('bStutter').hidden) {
    if (!e.repeat) press('stutter');
  }
});
window.addEventListener('keyup', (e) => {
  const k = KEYS[e.code];
  if (k && held.delete(k)) sendInput();
  if (e.code === 'Space' && !$('pad').hidden) e.preventDefault();
});
window.addEventListener('blur', () => {
  held.clear();
  stick = [0, 0];
  sendInput();
});

// ---- the field: drag, route, aim -------------------------------------------
const canvas = $('field');
let drag = null; // {kind: 'cut'|'def'|'cover'|'route', i}
let down = null; // pointer-down info for telling a click from a draw
const atSetup = () => sim && sim.t < 1e-9 && sim.phase === 'cut' && !playing;
const fieldAt = (e) => {
  const r = canvas.getBoundingClientRect();
  return renderer.toField(e.clientX - r.left, e.clientY - r.top);
};
const near = (a, b, m) => a && b && Math.hypot(a.x - b.x, a.y - b.y) < m;

function hitTest(f) {
  const tol = Math.max(1.0, 12 / renderer.sc);
  if (atSetup()) {
    if (control().cutter === 'route') {
      const R = routeAbs();
      for (let i = R.length - 1; i >= 0; i--) if (near(f, R[i], tol)) return { kind: 'route', i };
    }
    const aiDef = sim.control?.defender === 'ai';
    if (aiDef && near(f, sim.coverSpot, tol)) return { kind: 'cover' };
    // figures stand above their spot, so the hit area reaches up a little
    const up = (p) => ({ x: p.x, y: p.y + (renderer.figH * 0.45) / renderer.sc });
    if (near(f, sim.cut, tol * 1.2) || near(f, up(sim.cut), tol * 1.2)) return { kind: 'cut' };
    if (near(f, sim.def, tol * 1.2) || near(f, up(sim.def), tol * 1.2)) return { kind: 'def' };
  }
  return null;
}

canvas.addEventListener('pointerdown', (e) => {
  if (!sim) return;
  const f = fieldAt(e);
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // not a real pointer (e.g. a synthetic event): fine without capture
  }
  down = { f, x: e.clientX, y: e.clientY, moved: false };
  drag = hitTest(f);
  if (drag) return;
  // drawing the path of a throw
  if (aim && aim.target && !byTilt()) aim.drawing = [sim.T, f];
});
canvas.addEventListener('pointermove', (e) => {
  if (!sim) return;
  const f = fieldAt(e);
  if (!down) {
    canvas.style.cursor = hitTest(f) ? 'grab' : aimAllowed() || routeEditing() ? 'crosshair' : 'default';
    return;
  }
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) down.moved = true;
  if (drag && down.moved) {
    // move things locally for instant feedback; the rep restarts on release
    if (drag.kind === 'route') route[drag.i] = { ...route[drag.i], ...toRel(f) };
    else if (drag.kind === 'cut') {
      const dx = f.x - sim.cut.x;
      const dy = f.y - sim.cut.y;
      sim.cut = { ...sim.cut, x: f.x, y: f.y };
      sim.def = { ...sim.def, x: sim.def.x + dx, y: sim.def.y + dy };
      if (sim.coverSpot) sim.coverSpot = { x: sim.coverSpot.x + dx, y: sim.coverSpot.y + dy };
    } else if (drag.kind === 'def') sim.def = { ...sim.def, x: f.x, y: f.y };
    else if (drag.kind === 'cover') sim.coverSpot = { x: f.x, y: f.y };
    dirty = true;
  } else if (aim && aim.drawing && down.moved) {
    aim.drawing.push(f);
    aim.pts = aim.drawing;
    dirty = true;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (!sim || !down) return;
  const f = fieldAt(e);
  const was = down;
  down = null;
  if (drag) {
    const d = drag;
    drag = null;
    if (!was.moved) return;
    const os = cfgNow.openSide;
    if (d.kind === 'cut') cutStart = { depth: sim.cut.y - sim.T.y, lateral: (sim.cut.x - sim.T.x) * os };
    else if (d.kind === 'route') routeEdited();
    else if (d.kind === 'def') {
      setStance('defUnder', sim.cut.y - sim.def.y);
      setStance('defOpen', (sim.def.x - sim.cut.x) * os);
      dragged = true;
    } else if (d.kind === 'cover') {
      setStance('covUnder', sim.cut.y - sim.coverSpot.y);
      setStance('covOpen', (sim.coverSpot.x - sim.cut.x) * os);
    }
    showOutputs();
    restart();
    return;
  }
  if (aim && aim.drawing && was.moved) {
    finishDrawing();
    return;
  }
  if (aim) aim.drawing = null;
  if (was.moved) return;
  // a plain click
  if (routeEditing()) {
    // a new point is run at the same pace as the one before it
    const prev = route[route.length - 1];
    route.push({ ...toRel(f), pace: prev ? prev.pace : 1, wait: 0, stutter: false });
    routeEdited();
  } else if (aimAllowed()) startAim(f);
});
canvas.addEventListener('dblclick', (e) => {
  if (!routeEditing()) return;
  const f = fieldAt(e);
  const tol = Math.max(1.0, 12 / renderer.sc);
  // the first click of the double-click added a point; take it back off
  let R = routeAbs();
  if (R.length && near(R[R.length - 1], f, 0.01)) route.pop();
  R = routeAbs();
  const i = R.findIndex((p) => near(f, p, tol));
  if (i >= 0) {
    route[i].stutter = !route[i].stutter;
    if (route[i].stutter) route[i].wait = 0;
  }
  routeEdited();
});
canvas.addEventListener('contextmenu', (e) => {
  if (!routeEditing()) return;
  const f = fieldAt(e);
  const tol = Math.max(1.0, 12 / renderer.sc);
  const i = routeAbs().findIndex((p) => near(f, p, tol));
  if (i >= 0) {
    e.preventDefault();
    route.splice(i, 1);
    routeEdited();
  }
});

// ---- the route editor: a table of the points, and a library of cuts ---------------
// Built-in cuts, in yards: a = toward the open side, b = downfield, from the cutter's start (behind the stack).
const CUTS = {
  under: { name: 'Under: straight in', pts: [{ a: 4, b: -4 }, { a: 9, b: -12 }] },
  deep: { name: 'Deep: go', pts: [{ a: 3, b: 5 }, { a: 8, b: 20 }] },
  inOut: { name: 'In-out: fake under, go deep', pts: [{ a: 5, b: -5 }, { a: 9, b: 12 }] },
  outIn: { name: 'Out-in: fake deep, come under', pts: [{ a: 3, b: 6 }, { a: 9, b: -8 }] },
  stutterDeep: { name: 'Jog in, stutter, go deep', pts: [{ a: 2, b: -3, pace: 0.45 }, { a: 3, b: -4, pace: 0.45, stutter: true }, { a: 8, b: 15 }] },
  holdUnder: { name: 'Stand, then explode under', pts: [{ a: 1, b: 1, pace: 0.45, wait: 1 }, { a: 9, b: -10 }] },
};
const PACES = [[1, 'Sprint'], [0.75, 'Run'], [0.45, 'Jog']];
const WAITS = [0, 0.5, 1, 1.5, 2];
const SAVED_KEY = 'ultimate-sim.routes';
const loadSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) || '{}');
  } catch {
    return {};
  }
};
const storeSaved = (s) => {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(s));
  } catch {
    // private mode or full: the route still works, it just isn't kept
  }
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function fillRouteLib(sel = '') {
  const saved = loadSaved();
  let h = '<option value="">Drawn on the field</option><optgroup label="Built-in cuts">';
  for (const [k, c] of Object.entries(CUTS)) h += `<option value="b:${k}">${esc(c.name)}</option>`;
  h += '</optgroup>';
  const names = Object.keys(saved).sort();
  if (names.length) h += `<optgroup label="Saved">${names.map((n) => `<option value="s:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>`;
  $('routeLib').innerHTML = h;
  $('routeLib').value = sel;
  $('routeDel').hidden = !sel.startsWith('s:');
}

function loadCut(key) {
  let pts = null;
  if (key.startsWith('b:')) pts = CUTS[key.slice(2)]?.pts.map((p) => ({ ...p, a: p.a * YD, b: p.b * YD }));
  else if (key.startsWith('s:')) pts = loadSaved()[key.slice(2)];
  if (!pts) return;
  route = pts.map((p) => ({ a: p.a, b: p.b, pace: p.pace ?? 1, wait: p.wait || 0, stutter: !!p.stutter }));
  $('routeDel').hidden = !key.startsWith('s:');
  renderRouteTable();
  restart();
}

// Any change to the route by hand: it is no longer the cut picked from the list.
function routeEdited() {
  if ($('routeLib').value) $('routeLib').value = '';
  $('routeDel').hidden = true;
  renderRouteTable();
  restart();
}

function renderRouteTable() {
  const t = $('routeTable');
  if (!route.length) {
    t.innerHTML = '<tr><td class="note">No points yet: pick a cut above, or click the field.</td></tr>';
    return;
  }
  const opts = (list, v, f) => list.map((x) => `<option value="${x}"${Math.abs(x - v) < 1e-6 ? ' selected' : ''}>${f(x)}</option>`).join('');
  t.innerHTML =
    '<thead><tr><th>#</th><th>Where</th><th>Pace there</th><th>Wait</th><th>Stutter</th><th></th></tr></thead><tbody>' +
    route
      .map((p, i) => {
        const where = `${Math.abs(Math.round(p.b / YD))} yd ${p.b < 0 ? 'in' : 'out'}, ${Math.abs(Math.round(p.a / YD))} yd ${p.a < 0 ? 'break' : 'open'}`;
        return `<tr data-i="${i}"><td>${i + 1}</td><td>${where}</td>
          <td><select data-k="pace">${PACES.map(([v, n]) => `<option value="${v}"${Math.abs(v - (p.pace ?? 1)) < 1e-6 ? ' selected' : ''}>${n}</option>`).join('')}</select></td>
          <td><select data-k="wait">${opts(WAITS, p.wait || 0, (w) => (w ? `${w} s` : '–'))}</select></td>
          <td><input type="checkbox" data-k="stutter"${p.stutter ? ' checked' : ''} aria-label="Stutter step at point ${i + 1}" /></td>
          <td><button type="button" data-k="del" aria-label="Delete point ${i + 1}">✕</button></td></tr>`;
      })
      .join('') +
    '</tbody>';
}

$('routeTable').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-i]');
  if (!tr) return;
  const p = route[Number(tr.dataset.i)];
  const k = e.target.dataset.k;
  if (k === 'pace') p.pace = Number(e.target.value);
  else if (k === 'wait') {
    p.wait = Number(e.target.value);
    if (p.wait) p.stutter = false;
  } else if (k === 'stutter') {
    p.stutter = e.target.checked;
    if (p.stutter) p.wait = 0;
  }
  routeEdited();
});
$('routeTable').addEventListener('click', (e) => {
  if (e.target.dataset.k !== 'del') return;
  route.splice(Number(e.target.closest('tr').dataset.i), 1);
  routeEdited();
});
$('routeLib').addEventListener('change', () => {
  const v = $('routeLib').value;
  if (v) loadCut(v);
  else $('routeDel').hidden = true;
});
$('routeSave').onclick = () => {
  if (!route.length) return;
  const cur = $('routeLib').value;
  const name = (prompt('Name this cut:', cur.startsWith('s:') ? cur.slice(2) : '') || '').trim().slice(0, 40);
  if (!name) return;
  const saved = loadSaved();
  saved[name] = route.map((p) => ({ ...p }));
  storeSaved(saved);
  fillRouteLib(`s:${name}`);
};
$('routeDel').onclick = () => {
  const cur = $('routeLib').value;
  if (!cur.startsWith('s:')) return;
  const saved = loadSaved();
  delete saved[cur.slice(2)];
  storeSaved(saved);
  fillRouteLib('');
};
fillRouteLib();

function routeEditing() {
  return atSetup() && control().cutter === 'route';
}

// ---- the user's throw ---------------------------------------------------------
let aimId = 0;
let resumeAfterAim = false;
function aimAllowed() {
  return sim && control().thrower === 'user' && sim.phase === 'cut' && !sim.outcome && !routeEditing();
}
function startAim(f) {
  resumeAfterAim = resumeAfterAim || playing;
  if (playing) setPlaying(false);
  aim = { target: f, pts: null, bend: 0, preview: null, id: ++aimId };
  requestPreview();
  showAimBar();
}
function finishDrawing() {
  const pts = aim.drawing;
  aim.drawing = null;
  const T = sim.T;
  const C = aim.target;
  const dx = C.x - T.x;
  const dy = C.y - T.y;
  const d = Math.hypot(dx, dy) || 1;
  // how far the drawn path bows to one side of the straight line (+ = right)
  let bend = 0;
  for (const p of pts) {
    const along = ((p.x - T.x) * dx + (p.y - T.y) * dy) / d;
    if (along < 0 || along > d) continue;
    const s = ((p.x - T.x) * dy - (p.y - T.y) * dx) / d;
    if (Math.abs(s) > Math.abs(bend)) bend = s;
  }
  aim.bend = Math.max(-0.4 * d, Math.min(0.4 * d, bend));
  aim.pts = pts;
  aim.id = ++aimId;
  requestPreview();
  showAimBar();
}
function requestPreview() {
  aim.preview = null;
  simWorker.postMessage({ type: 'preview', gen, id: aim.id, aim: aimMsg() });
  dirty = true;
}
const byTilt = () => $('throwShape').value === 'tilt' && $('throwType').value !== 'inv';
function aimMsg() {
  return { x: aim.target.x, y: aim.target.y, bend: aim.bend, tilt: byTilt() ? num('throwTilt') : null, type: $('throwType').value };
}
const TYPE_NAME = { bh: 'backhand', fh: 'forehand', inv: 'upside down' };
function showAimBar() {
  const yd = Math.round((aim.target.y - sim.T.y) / YD);
  const b = Math.round(Math.abs(aim.bend) / YD);
  const type = $('throwType').value;
  // what the release needs: the tilt (drawn path) or how it bends (set tilt)
  const sol = aim.sol;
  let need = '';
  if (sol && type !== 'inv') {
    if (byTilt()) {
      const bb = Math.round(Math.abs(sol.bulge) / YD);
      need = ` It will bend ${bb ? `${bb} yd ${sol.bulge > 0 ? 'right' : 'left'}` : 'hardly at all'}.`;
    } else if (aim.pts) {
      const t = Math.round(sol.tilt);
      need = ` Release: ${t === 0 ? 'flat' : t > 0 ? `${t}° hyzer` : `${-t}° inside-out`}.`;
    }
  }
  if (sol) need += ` ${Math.round(sol.speed / MPH)} mph.`;
  $('aimText').innerHTML = byTilt()
    ? `${yd} yd ${TYPE_NAME[type]}, ${fmt.throwTilt(num('throwTilt'))}.${need} Change the tilt, or click another spot.`
    : aim.pts
      ? `${yd} yd ${TYPE_NAME[type]}, bending ${b ? `${b} yd ${aim.bend > 0 ? 'right' : 'left'}` : 'straight'}.${need} Draw again to reshape.`
      : `Target set (${yd} yd ${TYPE_NAME[type]}). Now draw the disc's path from the thrower to the spot, or throw it straight.${need}`;
  $('aimbar').hidden = false;
  updateDock();
}
function doThrow() {
  if (!aim || !sim || sim.phase !== 'cut') return;
  simWorker.postMessage({ type: 'throw', gen, aim: aimMsg() });
  clearAim();
  setPlaying(true);
}
function cancelAim() {
  const r = resumeAfterAim;
  clearAim();
  if (r) setPlaying(true);
}
function clearAim() {
  aim = null;
  resumeAfterAim = false;
  $('aimbar').hidden = true;
  updateDock();
}
$('bThrow').onclick = doThrow;
$('bCancel').onclick = cancelAim;
function syncThrowOpts() {
  const user = control().thrower === 'user';
  for (const el of document.querySelectorAll('.userThrow')) el.style.display = user ? '' : 'none';
  $('tiltRow').style.display = user && byTilt() ? '' : 'none';
}
for (const id of ['throwType', 'throwShape', 'throwTilt']) {
  $(id).addEventListener('input', () => {
    showOutputs();
    syncThrowOpts();
    if (aim) {
      aim.id = ++aimId;
      requestPreview();
      showAimBar();
    }
  });
}

// ---- picks ------------------------------------------------------------------------
let pickTimer = 0;
function onPick() {
  $('pickbox').hidden = false;
  clearTimeout(pickTimer);
  pickTimer = setTimeout(() => {
    seed++;
    restart();
  }, 1800);
}

// ---- HUD ------------------------------------------------------------------
const pct = (x) => `${Math.round(x * 100)}%`;
const OUTCOME = {
  complete: 'Completed',
  block: 'Defender gets the D',
  drop: 'Dropped',
  incomplete: 'Incomplete',
  out: 'Caught out of bounds',
  stall: 'Stalled out',
};

let lastHud = '';
function hud() {
  const stall = Math.min(10, Math.floor(sim.t));
  const b = sim.phase === 'cut' ? sim.lastBest : sim.pending;
  let html = `<b>Stall ${stall}</b> · ${sim.phase === 'cut' ? 'cutting' : sim.phase === 'windup' ? 'throwing…' : sim.phase === 'flight' ? 'disc in the air' : 'play over'}`;
  if (b && !b.user) {
    html += `<br>${sim.phase === 'cut' ? 'Best pass on now' : 'Throwing'}: <b>${pct(b.p)}</b> to complete, ${Math.round(b.gain / YD)} yd`;
    html += `<div class="bar"><i style="width:${Math.round(b.p * 100)}%"></i></div>`;
    html += `Throw value ${(b.ev * 100).toFixed(0)} vs hold ${(sim.hold * 100).toFixed(0)} <span style="color:#66706b">(net value of the possession)</span>`;
  } else if (b && b.user) {
    html += `<br>Your throw, ${Math.round(b.gain / YD)} yd`;
  } else if (sim.phase === 'cut') {
    html += '<br>No pass on to the open side yet';
  }
  if (sim.disc) {
    const d = sim.discNow();
    html += `<br>Disc height ${(d.z / FT).toFixed(1)} ft${sim.disc.inverted ? ' · upside down' : sim.disc.roll && Math.abs(sim.disc.roll) > 0.05 ? ` · curving ${sim.disc.roll > 0 ? 'right' : 'left'}` : ''}`;
  }
  if (html !== lastHud) $('hud').innerHTML = lastHud = html;
  const o = sim.gen === gen ? sim.outcome : null; // ignore a snapshot from before a restart
  if (!o && $('banner').style.display !== 'none') $('banner').style.display = 'none';
  if (o && o.type !== 'pick') {
    const read = o.user ? `your ${TYPE_NAME[o.throwType] || (o.inverted ? 'upside-down' : '')} throw` : `thrower's read ${pct(o.pEst)}`;
    const sub = o.thrown
      ? `${o.depth === 'under' ? 'Under' : 'Deep'} throw at stall ${Math.floor(o.tThrow)} · ${read}${o.type === 'complete' ? ` · +${Math.round(o.gain / YD)} yd` : ''}${o.turn > 90 ? ' · after a set-up move' : ''}`
      : 'No throw was made';
    const how = o.how === 'jump' ? (o.type === 'block' ? ' (jumping)' : ' (jumping catch)') : o.how === 'layout' ? ' (layout)' : '';
    const bh = `${OUTCOME[o.type] || o.type}${['complete', 'block', 'drop'].includes(o.type) ? how : ''}<small>${sub}</small>`;
    if ($('banner').innerHTML !== bh || $('banner').style.display !== 'block') {
      $('banner').innerHTML = bh;
      $('banner').style.display = 'block';
    }
  }
}

// ---- loop -----------------------------------------------------------------
let lastW = 0;
let lastH = 0;
function frame(now) {
  if (sim) {
    if (playing && sim.outcome && sim.outcome.type !== 'pick' && sim.gen === gen && $('auto').checked && now - doneAt > 1800) {
      seed++;
      restart();
    }
    // Nothing new from the worker and nothing changed here: skip drawing.
    const c = $('field');
    const resized = c.clientWidth !== lastW || c.clientHeight !== lastH;
    if (dirty || resized || renderer.animating) {
      lastW = c.clientWidth;
      lastH = c.clientHeight;
      dirty = false;
      const showHeat = $('showHeat').checked && sim.phase === 'cut';
      renderer.draw(
        sim,
        {
          heat: showHeat,
          plan: $('showPlan').checked && control().cutter === 'ai',
          trails: $('showTrails').checked,
          stance: $('showStance').checked,
          route: control().cutter === 'route' ? routeAbs() : null,
          reads: $('showReads').checked,
          heights: $('showHeights').checked,
          view3d: $('view3d').checked,
          setup: atSetup(),
          aim,
        },
        heat,
      );
      hud();
    }
  }
}

// One requestAnimationFrame chain drives drawing. requestAnimationFrame stops
// in hidden tabs, so a slow timer steps in only when no frame has run lately.
let lastFrame = 0;
function loop(now) {
  lastFrame = now;
  frame(now);
  requestAnimationFrame(loop);
}
setInterval(() => {
  const now = performance.now();
  if (now - lastFrame > 250) frame(now);
}, 125);

// ---- batch ----------------------------------------------------------------
let worker = null;
function runBatch() {
  if (worker) worker.terminate();
  worker = new Worker(new URL('./batch-worker.js', import.meta.url), { type: 'module' });
  const cfg = readConfig();
  // players you control are played by the AI here; a drawn route is kept
  cfg.control = { cutter: cfg.control.cutter === 'route' && route.length ? 'route' : 'ai', defender: 'ai', thrower: 'ai' };
  const N = Math.max(5, Math.min(500, num('trials')));
  const keys = [...Object.keys(DEFENSE_PRESETS)];
  if ($('defense').value === 'custom') keys.push('custom');
  const results = {};
  $('runBatch').disabled = true;
  $('batchProg').hidden = false;
  $('batchProg').value = 0;
  $('batchOut').innerHTML = '<p class="note">Running…</p>';
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') $('batchProg').value = m.done / m.total;
    if (m.type === 'result') {
      results[m.key] = m.stats;
      renderResults(results, keys, cfg);
    }
    if (m.type === 'done') {
      $('runBatch').disabled = false;
      $('batchProg').hidden = true;
    }
  };
  worker.postMessage({ cfg, keys, N });
}

function renderResults(results, keys, cfg) {
  const p = (x) => (Number.isNaN(x) ? '–' : `${Math.round(x * 100)}%`);
  const done = keys.filter((k) => results[k]);
  const bestKey = done.length === keys.length ? done.reduce((a, k) => (results[k].value < results[a].value ? k : a), done[0]) : null;
  let h = '<table class="results"><thead><tr><th>Defense</th><th>Comp.</th><th>Thrown under</th><th>Under comp.</th><th>Deep comp.</th><th>Avg gain</th><th>Poss. value</th><th>Throw at</th><th>After set-up</th><th>Thrower&rsquo;s read → actual</th></tr></thead><tbody>';
  for (const k of done) {
    const s = results[k];
    const name = DEFENSE_PRESETS[k]?.label || 'Custom';
    h += `<tr class="${k === bestKey ? 'best' : ''}"><td>${name}</td><td>${p(s.completion)}</td><td>${p(s.underShare)}</td><td>${p(s.underComp)}</td><td>${p(s.deepComp)}</td><td>${s.avgGainYd.toFixed(1)} yd</td><td>${(s.value * 100).toFixed(1)}</td><td>${s.tThrow.toFixed(1)} s</td><td>${p(s.setup)}</td><td>${p(s.estComp)} → ${p(s.actComp)}</td></tr>`;
  }
  h += '</tbody></table>';
  if (bestKey) {
    const s = results[bestKey];
    h += `<ul class="insights"><li><b>${DEFENSE_PRESETS[bestKey]?.label || 'Custom'}</b> held the offense to the lowest possession value (${(s.value * 100).toFixed(1)}).</li>`;
    for (const k of done) {
      const r = results[k];
      const nm = DEFENSE_PRESETS[k]?.label || 'Custom';
      if (r.setup > 0.4) h += `<li>Against <b>${nm}</b>, ${p(r.setup)} of throws came after the cutter changed direction by more than 90° first.</li>`;
    }
    h += `<li>Blocks / misses / stalls: ${done.map((k) => `${DEFENSE_PRESETS[k]?.label || 'Custom'} ${p(results[k].blocks)}/${p(results[k].misses)}/${p(results[k].stalls)}`).join(' · ')}</li>`;
    if (done.some((k) => results[k].picks > 0)) h += `<li>Picks (replayed, not counted above): ${done.map((k) => `${DEFENSE_PRESETS[k]?.label || 'Custom'} ${p(results[k].picks)}`).join(' · ')}</li>`;
    h += '</ul>';
  }
  $('batchOut').innerHTML = h;
}

// ---- wire up --------------------------------------------------------------
// Labels update at once. The restart re-runs the cutter's planner (and, after a
// wind change, rebuilds throw tables), so it waits until the control settles
// instead of running on every slider tick or while a dropdown is closing.
let restartTimer = 0;
function restartSoon(ms) {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(restart, ms);
}
const SHOW = ['showHeat', 'showPlan', 'showTrails', 'showStance', 'showReads', 'showHeights', 'view3d'];
for (const el of document.querySelectorAll('.panel input, .panel select')) {
  if (['trials', 'routeLib', 'throwType', 'throwShape', 'throwTilt'].includes(el.id)) continue;
  if (SHOW.includes(el.id)) {
    el.addEventListener('input', () => {
      dirty = true;
      if (el.id === 'showHeat') simWorker.postMessage({ type: 'heat', on: el.checked });
    });
    continue;
  }
  el.addEventListener('input', () => {
    if (el.id === 'defense') syncStanceSliders();
    if (STANCE.includes(el.id)) $('defense').value = 'custom';
    if (el.id.startsWith('ctl')) syncControl();
    showOutputs();
    restartSoon(el.type === 'range' ? 140 : 30);
  });
}
for (const seg of document.querySelectorAll('.seg')) {
  seg.addEventListener('click', (e) => {
    const vals = PRESETS[seg.dataset.who]?.[e.target.dataset.preset];
    if (!vals) return;
    for (const [id, v] of Object.entries(vals)) $(id).value = v;
    showOutputs();
    restartSoon(30);
  });
}
$('play').onclick = () => {
  if (sim && sim.outcome) restart();
  setPlaying(!playing);
};
$('step').onclick = () => {
  setPlaying(false);
  simWorker.postMessage({ type: 'step' });
};
$('speed').oninput = () => simWorker.postMessage({ type: 'speed', speed: num('speed') });
$('reset').onclick = () => restart();
$('next').onclick = () => {
  seed++;
  restart();
};
$('clearRoute').onclick = () => {
  route = [];
  routeEdited();
};
$('resetSetup').onclick = () => {
  cutStart = null;
  dragged = false;
  if ($('defense').value === 'custom') $('defense').value = 'denyBoth';
  syncStanceSliders();
  showOutputs();
  restart();
};
$('runBatch').onclick = runBatch;
// Buttons shouldn't keep keyboard focus, or Space would press them again.
for (const b of document.querySelectorAll('.transport button')) b.addEventListener('mouseup', () => b.blur());

syncStanceSliders();
syncControl();
showOutputs();
restart();
requestAnimationFrame(loop);

// ---- version check --------------------------------------------------------
// GitHub Pages lets browsers keep each file for 10 minutes, so a visit soon
// after a deploy can run old code. version.json is always fetched fresh; if it
// names a newer version, offer a refresh that re-downloads every file first.
async function checkVersion() {
  try {
    const j = await (await fetch('version.json', { cache: 'no-store' })).json();
    if (j.version === VERSION) return;
    $('updateText').textContent = `A newer version is available (you have v${VERSION}, latest is v${j.version}).`;
    $('update').hidden = false;
    $('updateBtn').onclick = async () => {
      $('updateBtn').disabled = true;
      $('updateBtn').textContent = 'Updating…';
      await Promise.allSettled(j.files.map((f) => fetch(f, { cache: 'reload' })));
      location.reload();
    };
  } catch {
    // offline or no version file: nothing to offer
  }
}
checkVersion();
setInterval(checkVersion, 5 * 60 * 1000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkVersion());
