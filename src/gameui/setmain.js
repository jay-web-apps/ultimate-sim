// The set workshop page: an editor for an offensive set (positions and their
// options) beside the field, and the drill that runs one possession of it over
// and over. The drill runs in the game's worker (worker.js, kind 'set'); this
// page sends the set and draws the snapshots. Saved sets go in the browser
// (BOOK), where the game page finds them.
import { VERSION } from '../version.js';
import { FIELD } from '../core/config.js';
import { MAN_STANCES, FORCES } from '../game/sets.js';
import { MARK_STANCES } from '../game/mark.js';
import { OFFENSE_SETS, CUTS, GO, BOOK_KEY as BOOK, fillSet, spotOf, formation } from '../game/playbook.js';
import { defaultSetDrillConfig, startSpot } from '../game/setdrill.js';
import { GameRenderer, TEAM_COL } from './render.js';

const $ = (id) => document.getElementById(id);
const KEY = 'ultimate-set-workshop-v1';
const W = FIELD.width;
const L = FIELD.length;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- settings and saved sets ---------------------------------------------------
let S = { pick: 'vertical', set: clone(OFFENSE_SETS.vertical), sel: 1, edit: false, out: 45, across: 0, small: 0, count: 0, force: 'forehand', stance: 'level', mark: 'balanced', speed: 1, view: 'set', seed: 1, opts: { cuts: true, look: true, cone: false, numbers: true } };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved) S = { ...S, ...saved, opts: { ...S.opts, ...(saved.opts || {}) }, edit: false };
  // a preset's copy saved before sets carried their scoring chances (2026-12-26) takes the preset's
  if (saved && S.set && !S.set.ground && OFFENSE_SETS[S.pick]) S.set.ground = OFFENSE_SETS[S.pick].ground;
} catch {
  // unreadable settings: use the defaults
}
// A link can open the handler workshop: set.html?on=2 (or 3, or 0 for all seven), with set=horizontal (a preset)
// and count=2 (where the count starts) if wanted. The address is cleaned afterwards, so a reload keeps what was
// edited since instead of applying the link again.
try {
  const q = new URLSearchParams(location.search);
  if (OFFENSE_SETS[q.get('set')]) {
    S.pick = q.get('set');
    S.set = clone(OFFENSE_SETS[S.pick]);
    S.sel = 1;
  }
  if (['0', '2', '3'].includes(q.get('on'))) S.small = Number(q.get('on'));
  if (['0', '2', '4', '5', '6'].includes(q.get('count'))) S.count = Number(q.get('count'));
  if ([...q.keys()].length) history.replaceState(null, '', location.pathname);
} catch {
  // no address to read: the saved settings stand
}
S.set = fillSet(S.set);
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    // private mode: settings just don't persist
  }
};
function readBook() {
  try {
    const b = JSON.parse(localStorage.getItem(BOOK) || '{}');
    return b && typeof b === 'object' ? b : {};
  } catch {
    return {};
  }
}
function writeBook(b) {
  try {
    localStorage.setItem(BOOK, JSON.stringify(b));
  } catch {
    // private mode
  }
}

const fill = (sel, items, value) => {
  sel.innerHTML = Object.entries(items).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = value;
};
function fillPick() {
  const book = readBook();
  const names = Object.keys(book).sort();
  $('setPick').innerHTML =
    `<optgroup label="Presets">${Object.entries(OFFENSE_SETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</optgroup>` +
    (names.length ? `<optgroup label="Saved here">${names.map((n) => `<option value="saved:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>` : '');
  $('setPick').value = S.pick;
  if ($('setPick').value !== S.pick) $('setPick').selectedIndex = -1; // an edited copy of something since deleted
  $('del').disabled = !S.pick.startsWith('saved:');
}
fill($('force'), FORCES, S.force);
fill($('stance'), MAN_STANCES, S.stance);
fill($('mark'), MARK_STANCES, S.mark);
$('out').value = String(S.out);
$('across').value = String(S.across);
$('small').value = String(S.small || 0);
$('count0').value = String(S.count || 0);
$('speed').value = String(S.speed);
$('view').value = S.view;
$('oCuts').checked = S.opts.cuts;
$('oLook').checked = S.opts.look;
$('oCone').checked = S.opts.cone;
$('oNumbers').checked = S.opts.numbers;

// The set's own controls, drawn from S.set.
function showSet() {
  fillPick();
  $('setName').value = S.set.label;
  $('fNext').value = String(S.set.flow.next);
  if ($('fNext').selectedIndex < 0) $('fNext').value = '1.7';
  $('fMost').value = String(S.set.flow.most);
  $('fCounters').checked = S.set.flow.counters;
  $('fGo').checked = !!S.set.thrower.go;
  $('fReset').value = S.set.thrower.reset == null ? '' : String(S.set.thrower.reset);
  showCards();
}

const CUT_OPTIONS = Object.entries(CUTS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
function showCards() {
  const set = S.set;
  const n = set.positions.length;
  $('positions').innerHTML = set.positions
    .map((p, i) => {
      const when = p.turn != null ? 'turn' : p.stall != null ? 'stall' : 'none';
      const rank = set.thrower.looks.indexOf(p.id) + 1;
      const ranks = ['no preference', '1st', '2nd', '3rd', '4th', '5th', '6th'].map((t, r) => `<option value="${r}"${r === rank ? ' selected' : ''}>${t}</option>`).join('');
      const opts = p.options
        .map(
          (o, k) =>
            `<li data-k="${k}"><span class="rk">${k === 0 ? 'First' : 'Then'}</span><select data-a="cut">${CUT_OPTIONS.replace(`value="${o.cut}"`, `value="${o.cut}" selected`)}</select>` +
            `<button data-a="up" title="Earlier"${k === 0 ? ' disabled' : ''}>↑</button><button data-a="down" title="Later"${k === p.options.length - 1 ? ' disabled' : ''}>↓</button><button data-a="del" title="Remove">✕</button></li>`,
        )
        .join('');
      return (
        `<div class="pos${i === S.sel ? ' sel' : ''}${p.handler ? ' handler' : ''}" data-i="${i}">` +
        `<div class="poshead"><b class="pid">${esc(p.id)}</b><input data-a="name" value="${esc(p.name)}" maxlength="28" aria-label="Position name" />` +
        `<select data-a="kind" aria-label="Handler or cutter"><option value="c"${p.handler ? '' : ' selected'}>Cutter</option><option value="h"${p.handler ? ' selected' : ''}>Handler</option></select></div>` +
        `<div class="posrow"><label>Goes <select data-a="when"><option value="turn"${when === 'turn' ? ' selected' : ''}>in turn</option><option value="stall"${when === 'stall' ? ' selected' : ''}>from stall</option><option value="none"${when === 'none' ? ' selected' : ''}>stays put</option></select></label>` +
        (when === 'none' ? '' : `<input type="number" data-a="whenN" min="${when === 'turn' ? 1 : 0}" max="${when === 'turn' ? n : 9}" step="${when === 'turn' ? 1 : 0.5}" value="${when === 'turn' ? p.turn : p.stall}" aria-label="${when === 'turn' ? 'Turn' : 'Stall count'}" />`) +
        `<label>Thrower prefers <select data-a="look">${ranks}</select></label></div>` +
        `<ol class="opts">${opts}</ol><button data-a="add">Add an option</button></div>`
      );
    })
    .join('');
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
const ox = () => (S.force === 'backhand' ? -1 : 1);

function config() {
  const cfg = defaultSetDrillConfig();
  cfg.seed = S.seed;
  cfg.teams[0].offense = { set: 'vertical', custom: S.set, go: false };
  cfg.teams[1].defense.force = S.force;
  cfg.teams[1].defense.stance = S.stance;
  cfg.teams[1].defense.mark = S.mark;
  cfg.drill = { out: S.out, across: S.across, small: S.small || 0, count: S.count || 0 };
  return cfg;
}

function fatal(msg) {
  $('fatal').hidden = false;
  $('fatal').textContent = `The workshop stopped with an error. The other pages are separate and unaffected.\n\n${msg}\n\nVersion ${VERSION}.`;
}

function setPlaying(on) {
  playing = on;
  $('play').textContent = on ? 'Pause' : 'Play';
  worker.postMessage({ type: 'play', playing: on });
}

function start() {
  save();
  gen++;
  prev = cur = null;
  toast = null;
  $('log').innerHTML = '';
  $('stats').innerHTML = '';
  $('optTable').innerHTML = '';
  $('fatal').hidden = true;
  $('seedLabel').textContent = `run #${S.seed} · v${VERSION}`;
  worker.postMessage({ type: 'new', kind: 'set', gen, cfg: config() });
  worker.postMessage({ type: 'speed', speed: S.speed });
  setPlaying(!S.edit); // editing: stand at the start so the positions can be seen and moved
}

// The set changed: tidy it, redraw its controls, run it afresh.
function changed(cards = true) {
  S.set = fillSet(S.set);
  S.sel = clamp(S.sel, 0, S.set.positions.length - 1);
  if (cards) showCards();
  start();
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');

function summaryRows(d) {
  const row = (label, v) => `<tr><td>${label}</td><td>${v}</td></tr>`;
  const t = d.turnovers;
  return (
    '<tbody>' +
    row('Possessions', d.reps) +
    (d.small
      ? row('Resets caught', `${d.resets} · ${pct(d.resets, d.reps)}`) +
        row('· let go at stall (average)', d.resets ? d.resetStall.toFixed(1) : '–') +
        row('· at stall 8 or later', d.late) +
        row('· caught upfield (3 yd or more gained)', d.where.up) +
        row('· across to the break side (5 yd or more)', d.where.brk) +
        row('· across to the open side', d.where.open) +
        row('· straight back', d.where.back) +
        row('Yards upfield, and to the break side (average)', d.resets ? `${d.resetGain >= 0 ? '+' : '−'}${Math.abs(d.resetGain).toFixed(1)}, ${d.resetSide >= 0 ? '+' : '−'}${Math.abs(d.resetSide).toFixed(1)}` : '–')
      : row('Goals', `${d.goals} · ${pct(d.goals, d.reps)}`)) +
    row('Passes completed', `${d.completions}/${d.throws} · ${pct(d.completions, d.throws)}`) +
    row('Throws a possession', d.reps ? d.perRep.toFixed(1) : '–') +
    row('Yards gained a possession', d.reps ? Math.round(d.gain) : '–') +
    row('Counter cuts a possession', d.reps ? (d.counters / d.reps).toFixed(1) : '–') +
    row('Blocked downfield', t.block) +
    row('Hand-blocked by the mark', t.markBlock) +
    row('Dropped', t.drop) +
    row('Thrown away, or caught out', t.throwaway + t.out) +
    row('Stalled, or stopped at 45 s', t.stall + d.stopped) +
    '</tbody>'
  );
}

// How often each position's options were cut, thrown to and completed, in the set's own order.
function optRows(d) {
  const set = S.set;
  let body = '';
  const line = (label, u) => `<tr><td>${label}</td><td>${u[0]}</td><td>${u[1]}<small> ${pct(u[1], u[0])}</small></td><td>${u[2]}<small> ${pct(u[2], u[1])}</small></td></tr>`;
  for (const p of set.positions) {
    const seen = new Set();
    p.options.forEach((o, k) => {
      if (seen.has(o.cut)) return;
      seen.add(o.cut);
      body += line(`${esc(p.id)} · ${k + 1}. ${CUTS[o.cut].label}`, d.opts[`${p.id}:${o.cut}`] || [0, 0, 0]);
    });
  }
  if (d.opts['T:go']) body += line('Thrower · throw and go', d.opts['T:go']);
  return `<thead><tr><th>Position · option</th><th>Cuts</th><th>Thrown to</th><th>Completed</th></tr></thead><tbody>${body}</tbody>`;
}

function onMessage(m) {
  if (m.type === 'batch') {
    if (m.id !== batchId) return;
    $('batch').disabled = false;
    $('batch').textContent = `Run ${m.reps} possessions`;
    $('batchStats').innerHTML = summaryRows(m.s);
    $('batchTable').innerHTML = optRows(m.s);
    return;
  }
  if (m.type !== 'snap' || m.gen !== gen) return;
  prev = cur;
  cur = { snap: m.snap, at: performance.now(), dt: m.dt, speed: m.speed };
  for (const e of m.events) {
    if (e.type !== 'goal' && e.type !== 'turnover' && e.type !== 'reset') continue;
    const li = document.createElement('li');
    li.className = `${e.type === 'reset' ? 'goal' : e.type} t${e.type === 'turnover' ? 1 : 0}`;
    li.textContent = e.text;
    $('log').prepend(li);
    while ($('log').children.length > 200) $('log').lastChild.remove();
    toast = { text: e.text.replace(/^\d+\. /, ''), until: performance.now() + 1100 / Math.max(0.5, m.speed) };
  }
  status(m.snap);
  if (m.events.length || !$('stats').innerHTML) {
    $('stats').innerHTML = summaryRows(m.snap.drill);
    $('optTable').innerHTML = optRows(m.snap.drill);
  }
}

function status(s) {
  const n = s.counting ? Math.floor(s.stall) : 0;
  if ($('stall').dataset.n !== String(n)) {
    let pips = '';
    for (let i = 1; i <= 10; i++) pips += `<b class="${i <= n ? `on${n >= 7 ? ' hot' : ''}` : ''}"></b>`;
    $('stall').innerHTML = pips;
    $('stall').dataset.n = String(n);
  }
  $('status').textContent = S.edit ? 'Editing: drag a position, or one of its option spots' : `Possession ${s.drill.reps + (s.phase === 'score' ? 0 : 1)}`;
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

// ---- the set on the field (editing) ------------------------------------------------
// The same arithmetic the game uses to place a set, given just the start.
const FG = { dir: [1, -1], openX: () => ox() };
const IN = 4;
const spotClamp = (s) => ({ x: clamp(s.x, IN, W - IN), y: clamp(s.y, IN, L - IN) });
let handles = []; // what can be dragged: {kind: 'pos' | 'opt', i, k, sx, sy}
let drag = null;

function layoutSet() {
  const ref = startSpot({ out: S.out, across: S.across }, ox());
  return { ref, F: formation(FG, 0, ref, S.set) };
}

function drawSet() {
  const g = R.g;
  const { ref, F } = layoutSet();
  const set = S.set;
  handles = [];
  g.save();
  g.lineCap = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const arrow = (a, b, col, wd, dash) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 14) return;
    const ux = dx / len;
    const uy = dy / len;
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = wd;
    g.setLineDash(dash || []);
    g.beginPath();
    g.moveTo(a[0] + ux * 11, a[1] + uy * 11);
    g.lineTo(b[0] - ux * 12, b[1] - uy * 12);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(b[0] - ux * 9, b[1] - uy * 9);
    g.lineTo(b[0] - ux * 17 - uy * 5, b[1] - uy * 17 + ux * 5);
    g.lineTo(b[0] - ux * 17 + uy * 5, b[1] - uy * 17 - ux * 5);
    g.closePath();
    g.fill();
  };
  // every position's first option, faintly: the shape of the set
  set.positions.forEach((p, i) => {
    if (i === S.sel || !p.options.length) return;
    const s = spotClamp(spotOf(FG, 0, ref, set, p.options[0].to, F[i].flip));
    arrow(R.P(F[i].x, F[i].y), R.P(s.x, s.y), 'rgba(255,255,255,0.3)', 1.5);
  });
  // the chosen position's options, numbered in order
  const sp = set.positions[S.sel];
  if (sp) {
    const a = R.P(F[S.sel].x, F[S.sel].y);
    sp.options.forEach((o, k) => {
      const s = spotClamp(spotOf(FG, 0, ref, set, o.to, F[S.sel].flip));
      const b = R.P(s.x, s.y);
      // a spot past the edge of the view (a deep cut): its handle waits at the edge
      const far = b[0] < 18 || b[0] > R.w - 18 || b[1] < 30 || b[1] > R.h - 18;
      b[0] = clamp(b[0], 18, R.w - 18);
      b[1] = clamp(b[1], 30, R.h - 18);
      arrow(a, b, k === 0 ? '#ffe27a' : 'rgba(255,226,122,0.75)', k === 0 ? 3 : 2, k === 0 ? null : [6, 6]);
      g.fillStyle = '#ffe27a';
      g.strokeStyle = '#3a3320';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(b[0], b[1], 10, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#3a3320';
      g.font = '700 12px system-ui, sans-serif';
      g.fillText(String(k + 1), b[0], b[1] + 0.5);
      g.font = '600 11px system-ui, sans-serif';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(0,0,0,0.55)';
      const label = CUTS[o.cut].label.split(',')[0] + (far ? ' (farther on)' : '');
      g.strokeText(label, b[0], b[1] - 17);
      g.fillStyle = '#fff';
      g.fillText(label, b[0], b[1] - 17);
      handles.push({ kind: 'opt', i: S.sel, k, sx: b[0], sy: b[1] });
    });
  }
  // the positions
  set.positions.forEach((p, i) => {
    const [sx, sy] = R.P(F[i].x, F[i].y);
    const sel = i === S.sel;
    g.fillStyle = sel ? '#fff' : 'rgba(255,255,255,0.88)';
    g.strokeStyle = sel ? '#ffe27a' : TEAM_COL[0];
    g.lineWidth = sel ? 3.5 : 2;
    g.beginPath();
    if (p.handler) g.rect(sx - 11, sy - 11, 22, 22);
    else g.arc(sx, sy, 12, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = TEAM_COL[0];
    g.font = '700 10.5px system-ui, sans-serif';
    g.fillText(p.id, sx, sy + 0.5);
    handles.push({ kind: 'pos', i, sx, sy });
  });
  // the disc's start
  const [dx, dy] = R.P(ref.x, ref.y);
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.setLineDash([3, 3]);
  g.beginPath();
  g.arc(dx, dy, 15, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function pointerAt(e) {
  const r = $('field').getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

function nearest(px, py) {
  let best = null;
  let bd = 20;
  // option spots are on top of positions when they overlap
  for (const h of [...handles].reverse()) {
    const d = Math.hypot(h.sx - px, h.sy - py) - (h.kind === 'opt' ? 3 : 0);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}

// Put a position, or an option's spot, where the pointer is: back into metres
// downfield of the disc and to the open side, in that place's own frame.
function moveTo(h, px, py) {
  const { ref, F } = layoutSet();
  const set = S.set;
  const [fx, fy] = R.unP(px, py);
  const x = clamp(fx, 1, W - 1);
  const y = clamp(fy, 1, L - 1);
  const pos = set.positions[h.i];
  const at = h.kind === 'pos' ? pos.at : pos.options[h.k].to;
  const x0 = spotOf(FG, 0, ref, set, { fwd: 0, side: 0, from: at.from }).x;
  const flip = at.from === 'mid' ? 1 : F[h.i].flip;
  const half = (v) => Math.round(v * 2) / 2;
  at.side = half((x - x0) * ox() * flip);
  at.fwd = half(y - ref.y);
  // dragged to the downfield edge of the view, or the back of the end zone: as deep as the field goes
  const seen = Math.max(R.unP(0, 0)[1], R.unP(R.w, R.h)[1]);
  if (h.kind === 'opt' && (y > L - IN - 1.5 || fy > seen - 2.5)) at.fwd = 99;
}

$('field').addEventListener('pointerdown', (e) => {
  if (!S.edit) return;
  const [px, py] = pointerAt(e);
  const h = nearest(px, py);
  if (!h) return;
  e.preventDefault();
  $('field').setPointerCapture(e.pointerId);
  drag = { ...h, moved: false, x0: px, y0: py };
  if (h.kind === 'pos' && S.sel !== h.i) {
    S.sel = h.i;
    showCards();
    $('positions').children[S.sel].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
});
$('field').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const [px, py] = pointerAt(e);
  if (!drag.moved && Math.hypot(px - drag.x0, py - drag.y0) < 4) return;
  drag.moved = true;
  moveTo(drag, px, py);
});
const drop = () => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  if (moved) changed(false);
  else save();
};
$('field').addEventListener('pointerup', drop);
$('field').addEventListener('pointercancel', drop);

function setEdit(on) {
  S.edit = on;
  $('edit').textContent = on ? 'Run it' : 'Edit the set';
  $('field').classList.toggle('editing', on);
  if (on && S.view !== 'set') {
    S.view = 'set';
    $('view').value = 'set';
  }
  start();
}

function loop(now) {
  const s = blended(now);
  if (s) {
    try {
      // "The set": from behind the disc to well downfield of it, the full width
      const zoom = S.view === 'set' ? { x: W / 2, y: clamp(s.at.y + 17, 27, L - 27), len: 58, wid: W + 5 } : null;
      R.draw(s, { ...S.opts, target: true, openSide: true, zoom, follow: S.view === 'follow', names: ['', ''] });
      if (S.edit) drawSet();
    } catch (err) {
      fatal(err.stack || String(err));
      return;
    }
  }
  const b = $('banner');
  if (toast && now < toast.until && !S.edit) {
    if (b.textContent !== toast.text) b.textContent = toast.text;
    b.className = 'banner';
    b.style.display = 'block';
  } else if (b.style.display !== 'none') b.style.display = 'none';
  requestAnimationFrame(loop);
}

// ---- controls ----------------------------------------------------------------
$('edit').onclick = () => setEdit(!S.edit);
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
  S.speed = Number($('speed').value);
  save();
  worker.postMessage({ type: 'speed', speed: S.speed });
};
$('view').onchange = () => {
  S.view = $('view').value;
  save();
};
for (const id of ['oCuts', 'oLook', 'oCone', 'oNumbers']) {
  $(id).onchange = () => {
    S.opts = { cuts: $('oCuts').checked, look: $('oLook').checked, cone: $('oCone').checked, numbers: $('oNumbers').checked };
    save();
  };
}
for (const id of ['out', 'across', 'small', 'count0', 'force', 'stance', 'mark']) {
  $(id).onchange = () => {
    S.out = Number($('out').value);
    S.across = Number($('across').value);
    S.small = Number($('small').value);
    S.count = Number($('count0').value);
    S.force = $('force').value;
    S.stance = $('stance').value;
    S.mark = $('mark').value;
    start();
  };
}

// the set as a whole
$('setPick').onchange = () => {
  const v = $('setPick').value;
  const src = v.startsWith('saved:') ? readBook()[v.slice(6)] : OFFENSE_SETS[v];
  if (!src) return;
  S.pick = v;
  S.set = fillSet(clone(src));
  S.sel = 1;
  showSet();
  start();
};
$('setName').onchange = () => {
  S.set.label = $('setName').value.trim() || 'My set';
  save();
};
$('save').onclick = () => {
  const name = $('setName').value.trim() || 'My set';
  S.set.label = name;
  const book = readBook();
  book[name] = clone(S.set);
  writeBook(book);
  S.pick = `saved:${name}`;
  save();
  showSet();
  $('save').textContent = 'Saved';
  setTimeout(() => ($('save').textContent = 'Save under this name'), 1200);
};
$('del').onclick = () => {
  if (!S.pick.startsWith('saved:')) return;
  const book = readBook();
  delete book[S.pick.slice(6)];
  writeBook(book);
  S.pick = '';
  save();
  fillPick();
};
for (const id of ['fNext', 'fMost', 'fCounters', 'fGo', 'fReset']) {
  $(id).onchange = () => {
    S.set.flow.next = Number($('fNext').value);
    S.set.flow.most = Number($('fMost').value);
    S.set.flow.counters = $('fCounters').checked;
    S.set.thrower.go = $('fGo').checked ? S.set.thrower.go || { ...GO.to } : null;
    S.set.thrower.reset = $('fReset').value === '' ? null : Number($('fReset').value);
    changed(false);
  };
}

// the positions' cards
const cardOf = (el) => el.closest('.pos');
$('positions').addEventListener('pointerdown', (e) => {
  const card = cardOf(e.target);
  if (!card) return;
  const i = Number(card.dataset.i);
  if (i === S.sel) return;
  S.sel = i;
  for (const c of $('positions').children) c.classList.toggle('sel', c === card);
  save();
});
$('positions').addEventListener('change', (e) => {
  const card = cardOf(e.target);
  if (!card) return;
  const p = S.set.positions[Number(card.dataset.i)];
  const a = e.target.dataset.a;
  const li = e.target.closest('li');
  if (a === 'name') {
    p.name = e.target.value.trim() || p.id;
    return save();
  }
  if (a === 'kind') p.handler = e.target.value === 'h';
  else if (a === 'when') {
    const v = e.target.value;
    const turns = S.set.positions.filter((q) => q.turn != null).length;
    p.turn = v === 'turn' ? (p.turn ?? turns + 1) : null;
    p.stall = v === 'stall' ? (p.stall ?? 4) : null;
  } else if (a === 'whenN') {
    if (p.turn != null) p.turn = clamp(Math.round(Number(e.target.value) || 1), 1, 6);
    else p.stall = clamp(Number(e.target.value) || 0, 0, 9);
  } else if (a === 'look') {
    // each position's rank, back into one ordered list
    const want = Number(e.target.value);
    const rest = S.set.thrower.looks.filter((id) => id !== p.id);
    if (want > 0) rest.splice(Math.min(want - 1, rest.length), 0, p.id);
    S.set.thrower.looks = rest;
  } else if (a === 'cut' && li) {
    const o = p.options[Number(li.dataset.k)];
    o.cut = e.target.value;
    o.to = { ...CUTS[o.cut].to }; // a different cut starts from its usual spot
  } else return;
  changed();
});
$('positions').addEventListener('click', (e) => {
  const a = e.target.dataset && e.target.dataset.a;
  if (e.target.tagName !== 'BUTTON' || !a) return;
  const card = cardOf(e.target);
  const p = S.set.positions[Number(card.dataset.i)];
  const li = e.target.closest('li');
  const k = li ? Number(li.dataset.k) : -1;
  if (a === 'add') {
    // the first named cut this position doesn't have yet
    const cut = Object.keys(CUTS).find((c) => !p.options.some((o) => o.cut === c)) || 'under';
    p.options.push({ cut, to: { ...CUTS[cut].to } });
  } else if (a === 'del') p.options.splice(k, 1);
  else if (a === 'up' && k > 0) p.options.splice(k - 1, 0, p.options.splice(k, 1)[0]);
  else if (a === 'down' && k < p.options.length - 1) p.options.splice(k + 1, 0, p.options.splice(k, 1)[0]);
  else return;
  changed();
});

$('batch').onclick = () => {
  $('batch').disabled = true;
  $('batch').textContent = 'Running…';
  worker.postMessage({ type: 'batch', kind: 'set', id: ++batchId, reps: 200, cfg: { ...config(), seed: 500 } });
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
showSet();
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
