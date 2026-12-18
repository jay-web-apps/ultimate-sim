import { defaultConfig, DEFENSE_PRESETS, YD, MPH } from '../core/config.js';
import { Renderer } from './render.js';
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

// The simulation runs in a worker; this thread only draws.
const simWorker = new Worker(new URL('./sim-worker.js', import.meta.url), { type: 'module' });
simWorker.onmessage = (e) => {
  const m = e.data;
  if (m.type !== 'snap' || m.gen !== gen) return;
  if (m.heat) heat = m.heat;
  m.planPaths ??= sim && sim.gen === m.gen ? sim.planPaths : [];
  if (m.outcome && !(sim && sim.outcome)) doneAt = performance.now();
  m.cfg = cfgNow;
  m.discNow = () => (m.disc ? m.disc.now : null);
  sim = m;
  dirty = true;
};

// ---- controls -> config ---------------------------------------------------
const fmt = {
  defUnder: (v) => (v === 0 ? 'level' : v > 0 ? `${v} yd under` : `${-v} yd deep`),
  defOpen: (v) => (v === 0 ? 'head-up' : v > 0 ? `${v} yd` : `${-v} yd to break side`),
  cSpeed: (v) => `${v} mph`, dSpeed: (v) => `${v} mph`,
  cAccel: (v) => `${v} m/s²`, dAccel: (v) => `${v} m/s²`,
  cCut: (v) => `${v} m/s²`, dCut: (v) => `${v} m/s²`,
  cCatch: (v) => `${Math.round(v * 100)}%`,
  cHigh: (v) => `${v} ft`, dHigh: (v) => `${v} ft`,
  dReact: (v) => `${v.toFixed(2)} s`, dAnt: (v) => `${Math.round(v * 100)}%`,
  tSkill: (v) => `${v.toFixed(2)}×`, tRelease: (v) => `${v.toFixed(2)} s`,
  bSkill: (v) => (Math.abs(v - 1) < 0.01 ? 'accurately' : v > 1 ? `${v.toFixed(2)}× (overrates)` : `${v.toFixed(2)}× (underrates)`),
  bWind: (v) => (Math.abs(v - 1) < 0.01 ? 'accurately' : v < 1 ? `${Math.round(v * 100)}% (too little)` : `${Math.round(v * 100)}% (too much)`),
  bRain: (v) => (Math.abs(v - 1) < 0.01 ? 'accurately' : v < 1 ? `${Math.round(v * 100)}% (too little)` : `${Math.round(v * 100)}% (too much)`),
  wind: (v) => `${v} mph`, gust: (v) => `±${Math.round(v * 100)}%`, rain: (v) => (v === 0 ? 'dry' : `${Math.round(v * 100)}%`),
};
const num = (id) => Number($(id).value);
const FT = 0.3048;

function syncStanceSliders() {
  const p = DEFENSE_PRESETS[$('defense').value];
  const custom = !p;
  $('defUnder').disabled = !custom;
  $('defOpen').disabled = !custom;
  if (p) {
    $('defUnder').value = (p.under / YD).toFixed(1);
    $('defOpen').value = (p.open / YD).toFixed(1);
  }
}

// Presets jump several sliders at once; the sliders still move freely between.
const PRESETS = {
  c: { avg: { cSpeed: 15, cAccel: 7, cCut: 6.5 }, fast: { cSpeed: 18, cAccel: 8.5, cCut: 8 }, vfast: { cSpeed: 20.5, cAccel: 10, cCut: 9.5 } },
  d: { avg: { dSpeed: 15, dAccel: 7, dCut: 6.5 }, fast: { dSpeed: 18, dAccel: 8.5, dCut: 8 }, vfast: { dSpeed: 20.5, dAccel: 10, dCut: 9.5 } },
  t: { avg: { tSkill: 0.8, tRelease: 0.3 }, good: { tSkill: 1, tRelease: 0.2 }, elite: { tSkill: 1.25, tRelease: 0.15 } },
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

function readConfig() {
  const cfg = defaultConfig();
  cfg.seed = seed;
  cfg.openSide = num('openSide');
  cfg.defense = { preset: $('defense').value, under: num('defUnder') * YD, open: num('defOpen') * YD };
  cfg.cutterReadsDefender = $('reads').checked;
  const c = cfg.cutter;
  c.vmax = num('cSpeed') * MPH;
  c.aAcc = num('cAccel');
  c.aBrake = c.aGrip = num('cCut');
  c.catch = num('cCatch');
  // Catch height is the highest point a player can reach with a running jump.
  // Their standing reach is that less their jump.
  c.standZ = num('cHigh') * FT - c.jump;
  cfg.defender.standZ = num('dHigh') * FT - cfg.defender.jump;
  const d = cfg.defender;
  d.vmax = num('dSpeed') * MPH;
  d.aAcc = num('dAccel');
  d.aBrake = d.aGrip = num('dCut');
  d.reaction = num('dReact');
  d.anticipation = num('dAnt');
  cfg.thrower.skill = num('tSkill');
  cfg.thrower.releaseDelay = num('tRelease');
  cfg.thrower.belief = { skill: num('bSkill'), wind: num('bWind'), rain: num('bRain') };
  cfg.weather = { windSpeed: num('wind') * MPH, windDir: num('windDir'), rain: num('rain'), gust: num('gust') };
  return cfg;
}

function restart() {
  cfgNow = readConfig();
  gen++;
  heat = null;
  simWorker.postMessage({ type: 'restart', cfg: cfgNow, gen });
  $('seedLabel').textContent = `rep #${seed} · v${VERSION}`;
  $('banner').style.display = 'none';
}

function setPlaying(p) {
  playing = p;
  $('play').textContent = p ? 'Pause' : 'Play';
  simWorker.postMessage({ type: 'play', playing: p });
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
  if (b) {
    html += `<br>Best pass on now: <b>${pct(b.p)}</b> to complete, ${Math.round(b.gain / YD)} yd`;
    html += `<div class="bar"><i style="width:${Math.round(b.p * 100)}%"></i></div>`;
    html += `Throw value ${(b.ev * 100).toFixed(0)} vs hold ${(sim.hold * 100).toFixed(0)} <span style="color:#66706b">(net value of the possession)</span>`;
  } else if (sim.phase === 'cut') {
    html += '<br>No pass on to the open side yet';
  }
  if (sim.disc) {
    const d = sim.discNow();
    html += `<br>Disc height ${(d.z / FT).toFixed(1)} ft${sim.disc.roll ? ` · curved ${sim.disc.roll > 0 ? 'right' : 'left'}` : ''}`;
  }
  if (html !== lastHud) $('hud').innerHTML = lastHud = html;
  const o = sim.outcome;
  if (o) {
    const sub = o.thrown
      ? `${o.depth === 'under' ? 'Under' : 'Deep'} throw at stall ${Math.floor(o.tThrow)} · thrower's read ${pct(o.pEst)}${o.type === 'complete' ? ` · +${Math.round(o.gain / YD)} yd` : ''}${o.turn > 90 ? ' · after a set-up move' : ''}`
      : 'No throw was on';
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
    if (playing && sim.outcome && sim.gen === gen && $('auto').checked && now - doneAt > 1800) {
      seed++;
      restart();
    }
    // Nothing new from the worker and nothing changed here: skip drawing.
    const c = $('field');
    const resized = c.clientWidth !== lastW || c.clientHeight !== lastH;
    if (dirty || resized) {
      lastW = c.clientWidth;
      lastH = c.clientHeight;
      dirty = false;
      const showHeat = $('showHeat').checked && sim.phase === 'cut';
      renderer.draw(sim, { heat: showHeat, plan: $('showPlan').checked, trails: $('showTrails').checked, stance: $('showStance').checked }, heat);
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
    h += `<li>Blocks / misses / stalls: ${done.map((k) => `${DEFENSE_PRESETS[k]?.label || 'Custom'} ${p(results[k].blocks)}/${p(results[k].misses)}/${p(results[k].stalls)}`).join(' · ')}</li></ul>`;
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
const SHOW = ['showHeat', 'showPlan', 'showTrails', 'showStance'];
for (const el of document.querySelectorAll('.panel input, .panel select')) {
  if (el.id === 'trials') continue;
  if (SHOW.includes(el.id)) {
    el.addEventListener('input', () => {
      dirty = true;
      if (el.id === 'showHeat') simWorker.postMessage({ type: 'heat', on: el.checked });
    });
    continue;
  }
  el.addEventListener('input', () => {
    if (el.id === 'defense') syncStanceSliders();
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
$('runBatch').onclick = runBatch;

syncStanceSliders();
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
