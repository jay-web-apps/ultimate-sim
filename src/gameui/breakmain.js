// The break-mark drill page. The drill runs in the game's worker (worker.js,
// kind 'break'); this page sends settings and draws the snapshots.
import { VERSION } from '../version.js';
import { MAN_STANCES, FORCES, SKILL_LEVELS } from '../game/sets.js';
import { MARK_STANCES } from '../game/mark.js';
import { defaultBreakConfig } from '../game/breakdrill.js';
import { GameRenderer } from './render.js';

const $ = (id) => document.getElementById(id);
const KEY = 'ultimate-break-drill-v2';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- settings ----------------------------------------------------------------
let S = { rev: 2, force: 'forehand', mark: 'io', markAt: 6, markThen: 'around', markskill: 0.5, brk: 0.5, covered: false, stance: 'level', takes: 0.8, count: 2, speed: 0.5, view: 'cut', seed: 1, opts: { cone: true, look: true, target: true, numbers: false } };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved) {
    S = { ...S, ...saved, opts: { ...S.opts, ...(saved.opts || {}) } };
    // the page's first plan was "on the around from stall 4"; since 2026-12-24 it is from 6 (Jason). Saved settings still on the old start move once.
    if (!saved.rev && saved.mark === 'io' && saved.markThen === 'around' && Number(saved.markAt) === 4) S.markAt = 6;
    S.rev = 2;
  }
} catch {
  // unreadable settings: use the defaults
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    // private mode: settings just don't persist
  }
};
const fill = (sel, items, value) => {
  sel.innerHTML = Object.entries(items).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = value;
};
const levels = Object.fromEntries(Object.entries(SKILL_LEVELS).map(([k, label]) => [k, { label }]));
fill($('force'), FORCES, S.force);
fill($('mark'), MARK_STANCES, S.mark);
fill($('markThen'), MARK_STANCES, S.markThen);
$('markAt').value = String(S.markAt);
fill($('markskill'), levels, String(S.markskill));
fill($('brk'), levels, String(S.brk));
fill($('stance'), MAN_STANCES, S.stance);
$('covered').value = S.covered ? '1' : '0';
$('takes').value = String(S.takes);
$('count0').value = String(S.count);
$('speed').value = String(S.speed);
$('view').value = S.view;
$('oCone').checked = S.opts.cone;
$('oLook').checked = S.opts.look;
$('oTarget').checked = S.opts.target;
$('oNumbers').checked = S.opts.numbers;

function readSettings() {
  S.force = $('force').value;
  S.mark = $('mark').value;
  S.markAt = Number($('markAt').value) || 0;
  S.markThen = $('markThen').value;
  $('markThen').disabled = !S.markAt;
  S.markskill = Number($('markskill').value) || 0.5;
  S.brk = Number($('brk').value) || 0.5;
  S.covered = $('covered').value === '1';
  S.stance = $('stance').value;
  S.takes = Number($('takes').value) || 0.8;
  S.count = Number($('count0').value) || 0;
  S.speed = Number($('speed').value);
  S.view = $('view').value;
  S.opts = { cone: $('oCone').checked, look: $('oLook').checked, target: $('oTarget').checked, numbers: $('oNumbers').checked };
  $('stance').disabled = !S.covered;
  save();
}

function config() {
  const cfg = defaultBreakConfig();
  cfg.seed = S.seed;
  cfg.teams[1].defense.force = S.force;
  cfg.teams[1].defense.mark = S.mark;
  cfg.teams[1].defense.markPlan = S.markAt ? [{ from: S.markAt, mark: S.markThen }] : [];
  cfg.teams[1].defense.stance = S.stance;
  cfg.teams[1].skills.mark = S.markskill;
  cfg.teams[0].skills.brk = S.brk;
  cfg.drill.covered = S.covered;
  cfg.drill.takes = S.takes;
  cfg.drill.count = S.count;
  return cfg;
}

// ---- the drill, in the worker ----------------------------------------------------
const R = new GameRenderer($('field'));
let worker = null;
let gen = 0;
let prev = null;
let cur = null;
let playing = true;
let toast = null;
let batchId = 0;

function fatal(msg) {
  $('fatal').hidden = false;
  $('fatal').textContent = `The drill stopped with an error. The other pages are separate and unaffected.\n\n${msg}\n\nVersion ${VERSION}.`;
}

function setPlaying(on) {
  playing = on;
  $('play').textContent = on ? 'Pause' : 'Play';
  worker.postMessage({ type: 'play', playing: on });
}

function start() {
  readSettings();
  gen++;
  prev = cur = null;
  toast = null;
  $('log').innerHTML = '';
  $('fatal').hidden = true;
  $('seedLabel').textContent = `run #${S.seed} · v${VERSION}`;
  worker.postMessage({ type: 'new', kind: 'break', gen, cfg: config() });
  worker.postMessage({ type: 'speed', speed: S.speed });
  setPlaying(true);
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const of = ([n, k]) => (n ? `${k} of ${n} · ${pct(k, n)}` : '–');

function onMessage(m) {
  if (m.type === 'batch') return showBatch(m);
  if (m.type !== 'snap' || m.gen !== gen) return;
  prev = cur;
  cur = { snap: m.snap, at: performance.now(), dt: m.dt, speed: m.speed };
  for (const e of m.events) {
    const li = document.createElement('li');
    li.className = `${e.type} t${e.type === 'pass' ? 0 : 1}`;
    li.textContent = e.text;
    $('log').prepend(li);
    while ($('log').children.length > 200) $('log').lastChild.remove();
    toast = { text: e.text.replace(/^\d+\. /, ''), until: performance.now() + 1100 / Math.max(0.5, m.speed) };
  }
  status(m.snap);
  if (m.events.length || !$('stats').innerHTML) stats(m.snap.drill);
}

function status(s) {
  const n = s.counting ? Math.floor(s.stall) : 0;
  if ($('stall').dataset.n !== String(n)) {
    let pips = '';
    for (let i = 1; i <= 10; i++) pips += `<b class="${i <= n ? `on${n >= 7 ? ' hot' : ''}` : ''}"></b>`;
    $('stall').innerHTML = pips;
    $('stall').dataset.n = String(n);
  }
  const side = (sd) => ((sd > 0) === (S.force === 'forehand') ? 'inside-out' : 'around');
  let st = `Rep ${s.drill.reps + (s.phase === 'score' ? 0 : 1)}`;
  if (s.phase === 'live' && s.marking) st += ` · marker ${MARK_STANCES[s.marking].short}`;
  if (s.phase === 'live' && s.show) st += ` · thrower ${s.show.fake ? 'faking the' : 'lined up for the'} ${side(s.show.side)}`;
  else if (s.phase === 'flight') st += ' · thrown';
  $('status').textContent = st;
}

function stats(d) {
  const row = (label, v) => `<tr><td>${label}</td><td>${v}</td></tr>`;
  const thrown = d.reps - d.stall;
  $('stats').innerHTML =
    '<tbody>' +
    row('Reps', d.reps) +
    row('Completed', `${d.complete} · ${pct(d.complete, d.reps)}`) +
    row('Inside-out', of(d.io)) +
    row('· of them curved', d.curvedIO && d.curvedIO[0] ? `${of(d.curvedIO)} · ${d.curvedIO[2].toFixed(0)}° off the straight line` : '–') +
    row('Around', of(d.around)) +
    row('· of them curved', d.curved && d.curved[0] ? `${of(d.curved)} · ${d.curved[2].toFixed(0)}° off the straight line` : '–') +
    row('Thrown off a pivot', of(d.pivot)) +
    row('Thrown without one', of(d.straight)) +
    row('Hand-blocked by the mark', d.handBlock) +
    row('Thrown away', d.throwaway) +
    row('Dropped, or blocked downfield', d.drop + d.block) +
    row('No throw (stalled)', d.stall) +
    row('From the cut to the throw', thrown ? `${d.held.toFixed(1)} s` : '–') +
    row('Pivots a rep', d.reps ? d.switches.toFixed(1) : '–') +
    row("Thrower's estimate / result", thrown ? `${Math.round(100 * d.expected)}% / ${pct(d.complete, thrown)}` : '–') +
    '</tbody>';
}

function showBatch(m) {
  if (m.id !== batchId) return;
  $('batch').disabled = false;
  $('batch').textContent = `Run ${m.reps} reps for each mark`;
  const cell = ([n, k]) => (n ? `${n}<small> ${pct(k, n)}</small>` : '–');
  $('batchTable').innerHTML =
    '<thead><tr><th></th><th>Done</th><th>Inside-out</th><th>Around</th><th>Hand blocks</th><th>To throw</th></tr></thead><tbody>' +
    m.rows.map((r) => `<tr><td>${r.label}</td><td>${pct(r.s.complete, r.s.reps)}</td><td>${cell(r.s.io)}</td><td>${cell(r.s.around)}</td><td>${r.s.handBlock}</td><td>${r.s.held.toFixed(1)} s</td></tr>`).join('') +
    '</tbody>';
}

// Draw between the last two snapshots, so 20 steps a second looks smooth.
function blended(now) {
  if (!cur) return null;
  const b = cur.snap;
  if (!prev) return b;
  const a = prev.snap;
  const gap = b.t - a.t;
  if (gap <= 0 || gap > 2.5 * cur.dt || (b.phase === 'setup' && a.phase !== 'setup') || !playing) return b;
  const k = clamp((now - cur.at) / ((cur.dt * 1000) / cur.speed), 0, 1);
  const mix = (p, q) => p + (q - p) * k;
  return {
    ...b,
    t: mix(a.t, b.t),
    disc: { x: mix(a.disc.x, b.disc.x), y: mix(a.disc.y, b.disc.y), z: mix(a.disc.z, b.disc.z) },
    piv: a.piv && b.piv && a.holder === b.holder ? { x: mix(a.piv.x, b.piv.x), y: mix(a.piv.y, b.piv.y) } : b.piv,
    players: b.players.map((p, i) => ({ ...p, x: mix(a.players[i].x, p.x), y: mix(a.players[i].y, p.y) })),
  };
}

function loop(now) {
  const s = blended(now);
  if (s) {
    try {
      // the thrower, the break side and the cut: 29 m of the field's length, 21 m of its width
      const ox = s.openX;
      const zoom = S.view === 'mark' ? { x: s.at.x - ox * 1.5, y: s.at.y + 2.5, len: 12, wid: 11 } : { x: s.at.x - ox * 4, y: s.at.y + 10, len: 30, wid: 22 };
      R.draw(s, { ...S.opts, openSide: true, zoom, names: ['', ''] });
    } catch (err) {
      fatal(err.stack || String(err));
      return;
    }
  }
  const b = $('banner');
  if (toast && now < toast.until) {
    if (b.textContent !== toast.text) b.textContent = toast.text;
    b.className = 'banner';
    b.style.display = 'block';
  } else if (b.style.display !== 'none') b.style.display = 'none';
  requestAnimationFrame(loop);
}

// ---- controls ----------------------------------------------------------------
$('play').onclick = () => setPlaying(!playing);
$('step').onclick = () => {
  setPlaying(false);
  worker.postMessage({ type: 'step' });
};
$('newgame').onclick = () => {
  S.seed++;
  start();
};
$('speed').onchange = () => {
  readSettings();
  worker.postMessage({ type: 'speed', speed: S.speed });
};
$('view').onchange = readSettings;
document.querySelector('.panel').addEventListener('change', (e) => {
  if (e.target.type === 'checkbox') return readSettings(); // what is drawn: no need to start again
  start();
});
$('batch').onclick = () => {
  readSettings();
  $('batch').disabled = true;
  $('batch').textContent = 'Running…';
  worker.postMessage({ type: 'batch', id: ++batchId, reps: 300, cfg: { ...config(), seed: 500 } });
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    setPlaying(!playing);
  }
});
window.addEventListener('error', (e) => fatal(e.message));

worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onmessage = (e) => onMessage(e.data);
worker.onerror = (e) => fatal(`${e.message || 'Worker error'}${e.filename ? `\n${e.filename}:${e.lineno}` : ''}`);
start();
requestAnimationFrame(loop);

// ---- version check (as on the other pages) ---------------------------------------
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
