// The play workshop page: script a set play for all seven players, half a
// second at a time, and run it. Editing: the field is paused on a moment of the
// play; the worker runs the real drill to that moment with the thrower holding
// the disc (worker.js, 'preview') and sends back the snapshot and everyone's
// path, so the defenders on screen are the ones the play would actually meet.
// Running: the play workshop's drill (playdrill.js) in the worker, as on the
// other game pages. Saved plays go in the browser (PLAY_KEY).
import { VERSION } from '../version.js';
import { FIELD, YD } from '../core/config.js';
import { MAN_STANCES, FORCES } from '../game/sets.js';
import { MARK_STANCES } from '../game/mark.js';
import { OFFENSE_SETS, BOOK_KEY, fillSet } from '../game/playbook.js';
import { PLAYS, PLAY_KEY, PACES, STEP, LONGEST, TIMED_FOR, MOST_LOOKS, fillPlay, playFromSet, playSpot, playAt, lookFrom, lookOn } from '../game/plays.js';
import { defaultPlayDrillConfig } from '../game/playdrill.js';
import { GameRenderer } from './render.js';

const $ = (id) => document.getElementById(id);
const KEY = 'ultimate-play-workshop-v1';
const W = FIELD.width;
const L = FIELD.length;
const LINE_UP = -STEP; // the time step before 0: where everyone starts
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- settings and saved plays ----------------------------------------------------
let S = { pick: 'ex:example', play: clone(PLAYS.example), sel: 6, ts: LINE_UP, out: 45, across: 0, force: 'forehand', stance: 'level', mark: 'balanced', speed: 1, view: 'set', seed: 1, opts: { cuts: true, look: true, cone: false, numbers: true } };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved) S = { ...S, ...saved, opts: { ...S.opts, ...(saved.opts || {}) } };
} catch {
  // unreadable settings: use the defaults
}
S.play = fillPlay(S.play);
S.edit = true; // the page opens on the editor
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {
    // private mode: settings just don't persist
  }
};
function readStore(key) {
  try {
    const b = JSON.parse(localStorage.getItem(key) || '{}');
    return b && typeof b === 'object' ? b : {};
  } catch {
    return {};
  }
}
function writePlays(b) {
  try {
    localStorage.setItem(PLAY_KEY, JSON.stringify(b));
  } catch {
    // private mode
  }
}

const fill = (sel, items, value) => {
  sel.innerHTML = Object.entries(items).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = value;
};
fill($('force'), FORCES, S.force);
fill($('stance'), MAN_STANCES, S.stance);
fill($('mark'), MARK_STANCES, S.mark);
$('out').value = String(S.out);
$('across').value = String(S.across);
$('speed').value = String(S.speed);
$('view').value = S.view;
$('oCuts').checked = S.opts.cuts;
$('oLook').checked = S.opts.look;
$('oCone').checked = S.opts.cone;
$('oNumbers').checked = S.opts.numbers;

const sec = (t) => `${t.toFixed(1)} s`;
const yd = (m) => Math.round(Math.abs(m) / YD);
const where = (at) => `${yd(at.fwd)} yd ${at.fwd >= 0 ? 'downfield' : 'back'}, ${yd(at.side)} yd to the ${at.side >= 0 ? 'open' : 'break'} side`;

// The play's own controls, drawn from S.play.
function showPlay() {
  const plays = readStore(PLAY_KEY);
  const names = Object.keys(plays).sort();
  $('playPick').innerHTML =
    `<optgroup label="A new play, lined up as">${Object.entries(OFFENSE_SETS).map(([k, v]) => `<option value="new:${k}">${v.label}</option>`).join('')}</optgroup>` +
    `<optgroup label="Examples">${Object.entries(PLAYS).map(([k, v]) => `<option value="ex:${k}">${esc(v.label)}</option>`).join('')}</optgroup>` +
    (names.length ? `<optgroup label="Saved here">${names.map((n) => `<option value="saved:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>` : '');
  $('playPick').value = S.pick;
  if ($('playPick').value !== S.pick) $('playPick').selectedIndex = -1;
  $('del').disabled = !S.pick.startsWith('saved:');
  $('playName').value = S.play.label;
  let o = '';
  for (let t = 2; t <= LONGEST; t += STEP) o += `<option value="${t}">${sec(t)}</option>`;
  $('pLen').innerHTML = o;
  $('pLen').value = String(S.play.length);
  const sets = Object.keys(readStore(BOOK_KEY)).sort();
  $('pBase').innerHTML =
    Object.entries(OFFENSE_SETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('') +
    (sets.length ? `<optgroup label="From the set workshop">${sets.map((n) => `<option value="saved:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>` : '');
  $('pBase').value = S.play.base;
  if ($('pBase').value !== S.play.base) $('pBase').value = 'vertical';
  $('tRange').max = String(S.play.length);
  showLooks();
  showTime();
  showWho();
}

// The looks, in order: who has the disc, who they throw to, and when.
const NO_LOOKS = new Set();
const lookText = (q) => `${q.from} to ${q.n}, ${q.at != null ? `at ${sec(q.at)}` : `${q.start != null ? q.start.toFixed(1) : ''}–${sec(q.until)}`}`;
function showLooks() {
  const P = S.play;
  const opt = (v, label, cur) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${label}</option>`;
  const who = (cur, not) => [1, 2, 3, 4, 5, 6, 7].filter((n) => n !== not).map((n) => opt(n, `player ${n}`, cur)).join('');
  $('looks').innerHTML = P.looks
    .map((q, k) => {
      const timed = q.at != null;
      let times = '';
      for (let t = STEP; t <= LONGEST - (timed ? TIMED_FOR : 0); t += STEP) times += opt(t, sec(t), timed ? q.at : q.until);
      const on = S.ts >= lookFrom(P, k) - 1e-6 && S.ts < q.until - 1e-6;
      return (
        `<li data-k="${k}" class="${on ? 'now' : ''}"><b>${k + 1}</b><select data-a="from" aria-label="Who has the disc">${who(q.from, q.n)}</select><span>to</span>` +
        `<select data-a="n" aria-label="Who they throw to">${who(q.n, q.from)}</select>` +
        `<select data-a="mode" aria-label="How">${opt('open', 'when open, until', timed ? 'at' : 'open')}${opt('at', 'thrown at', timed ? 'at' : 'open')}</select>` +
        `<select data-a="t" aria-label="Time">${times}</select><small>from ${sec(lookFrom(P, k))}</small>` +
        (timed ? '' : `<label><input type="checkbox" data-a="skip"${q.skip ? ' checked' : ''} /> move on if covered</label>`) +
        `<button data-a="del" title="Remove this look">✕</button></li>`
      );
    })
    .join('');
  $('addLook').disabled = P.looks.length >= MOST_LOOKS;
}

const PACE_OPTIONS = Object.entries(PACES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
// The chosen player's card: where they line up and their moves in order.
function showWho() {
  const P = S.play.players;
  $('pickPlayer').innerHTML = P.map((p, i) => `<button data-i="${i}" class="${i === S.sel ? 'on' : ''}${p.moves.length ? ' has' : ''}" title="Player ${i + 1}${p.moves.length ? `: ${p.moves.length} move${p.moves.length === 1 ? '' : 's'}` : ''}">${i + 1}</button>`).join('');
  const p = P[S.sel];
  const head = S.sel === 0 ? 'Player 1 has the disc.' : `Player ${S.sel + 1} lines up ${where(p.at)} of the disc.`;
  const rows = p.moves
    .map(
      (m, k) =>
        `<li data-k="${k}" class="${Math.abs(m.t - S.ts) < 1e-6 ? 'now' : ''}"><button data-a="goto" title="Go to this moment">${sec(m.t)}</button><span>to ${where(m.to)}</span>` +
        `<select data-a="pace" aria-label="Pace">${PACE_OPTIONS.replace(`value="${m.pace}"`, `value="${m.pace}" selected`)}</select><button data-a="del" title="Remove this move">✕</button></li>`,
    )
    .join('');
  $('who').innerHTML =
    `<p class="note">${head}${p.moves.length ? '' : ' No moves yet: they stay there.'}</p>` +
    (rows ? `<ol class="moves">${rows}</ol><div class="btnrow"><button data-a="clear">Remove all of player ${S.sel + 1}'s moves</button></div>` : '');
}

function showTime() {
  S.ts = clamp(S.ts, LINE_UP, S.play.length);
  $('tRange').value = String(S.ts);
  $('tNow').textContent = S.ts < 0 ? 'Line up' : sec(S.ts);
  $('tBack').disabled = S.ts <= LINE_UP;
  $('tLine').disabled = S.ts <= LINE_UP;
  $('tFwd').disabled = S.ts >= S.play.length;
  const k = S.ts < 0 ? -1 : lookOn(S.play, S.ts, 0, NO_LOOKS);
  const q = k < 0 ? null : S.play.looks[k];
  const look = !q ? '' : q.at == null ? ` · the thrower looks to player ${q.n}` : S.ts < q.at ? ` · the thrower holds it for player ${q.n} at ${sec(q.at)}` : ` · thrown to player ${q.n}`;
  // in the editor's run a throw set for a time may have ended the possession
  const E = PV && PV.ended && S.ts >= PV.ended.t - 1e-6 ? PV.ended : null;
  const end = E ? ` · in this run: ${E.text.charAt(0).toLowerCase()}${E.text.slice(1)} (${sec(E.t)})` : '';
  if (S.edit) $('status').textContent = S.ts < 0 ? 'Line up: drag players to where they start' : (S.ts > LONGEST - STEP ? `${sec(S.ts)}: the end of the play` : `${sec(S.ts)}: drag from a player to where they run from now`) + (E ? end : look);
}

// ---- the drill, in the worker ----------------------------------------------------
const R = new GameRenderer($('field'));
let worker = null;
let gen = 0;
let prev = null;
let cur = null;
let playing = false;
let toast = null;
let batchId = 0;
let PV = null; // the editor's picture: {snap, track, sub, at, length}
const pv = { busy: false, want: false, id: 0 };
const ox = () => (S.force === 'backhand' ? -1 : 1);
const FG = { dir: [1, -1], openX: () => ox() }; // enough of a game for the play's arithmetic

function config() {
  const cfg = defaultPlayDrillConfig();
  cfg.seed = S.seed;
  const b = S.play.base;
  const saved = b.startsWith('saved:') ? readStore(BOOK_KEY)[b.slice(6)] : null;
  cfg.teams[0].offense = { set: OFFENSE_SETS[b] ? b : 'vertical', custom: saved ? fillSet(saved) : null, go: false };
  cfg.teams[1].defense.force = S.force;
  cfg.teams[1].defense.stance = S.stance;
  cfg.teams[1].defense.mark = S.mark;
  cfg.drill = { out: S.out, across: S.across, play: S.play, hold: false };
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

// Ask for the editor's picture. One request at a time; while one is out, only the latest state is kept.
function requestPreview() {
  if (!S.edit) return;
  if (pv.busy) {
    pv.want = true;
    return;
  }
  pv.busy = true;
  pv.want = false;
  worker.postMessage({ type: 'preview', id: ++pv.id, cfg: config(), t: S.ts });
}

// Run the play (not editing): a fresh drill from possession 1.
function start() {
  save();
  gen++;
  prev = cur = null;
  toast = null;
  $('log').innerHTML = '';
  $('stats').innerHTML = '';
  $('lookTable').innerHTML = '';
  $('optTable').innerHTML = '';
  $('fatal').hidden = true;
  $('seedLabel').textContent = `run #${S.seed} · v${VERSION}`;
  worker.postMessage({ type: 'new', kind: 'play', gen, cfg: config() });
  worker.postMessage({ type: 'speed', speed: S.speed });
  setPlaying(true);
}

// Something about the play or the start changed.
function changed() {
  S.play = fillPlay(S.play);
  S.sel = clamp(S.sel, 0, 6);
  save();
  if (S.edit) requestPreview();
  else start();
}

// ---- undo ----------------------------------------------------------------------
// Every change to the play is remembered (this visit only): call remember() before making one.
const past = [];
const ahead = [];
const here = () => ({ play: clone(S.play), pick: S.pick });
function showUndo() {
  $('undo').disabled = !past.length;
  $('redo').disabled = !ahead.length;
}
function remember() {
  past.push(here());
  if (past.length > 200) past.shift();
  ahead.length = 0;
  showUndo();
}
function goBack(from, to) {
  if (!from.length || !S.edit) return;
  to.push(here());
  const was = from.pop();
  S.play = fillPlay(was.play);
  S.pick = was.pick;
  changed();
  showPlay();
  showUndo();
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');

function summaryRows(d) {
  const row = (label, v) => `<tr><td>${label}</td><td>${v}</td></tr>`;
  const t = d.turnovers;
  return (
    '<tbody>' +
    row('Possessions', d.reps) +
    row('Goals', `${d.goals} · ${pct(d.goals, d.reps)}`) +
    row('Goals straight off the play', `${d.play.goals} · ${pct(d.play.goals, d.reps)}`) +
    row('Turnovers on the play', `${d.play.turnovers} · ${pct(d.play.turnovers, d.reps)}`) +
    row('Passes completed', `${d.completions}/${d.throws} · ${pct(d.completions, d.throws)}`) +
    row('Throws a possession', d.reps ? d.perRep.toFixed(1) : '–') +
    row('Yards gained a possession', d.reps ? Math.round(d.gain) : '–') +
    row('Blocked downfield', t.block) +
    row('Hand-blocked by the mark', t.markBlock) +
    row('Dropped', t.drop) +
    row('Thrown away, or caught out', t.throwaway + t.out) +
    row('Stalled, or stopped at 45 s', t.stall + d.stopped) +
    '</tbody>'
  );
}

// Who got the disc while the play was on, and how often it was caught.
function optRows(d) {
  let body = '';
  for (let n = 1; n <= 7; n++) {
    const u = d.opts[`P${n}`] || [0, 0, 0];
    body += `<tr><td>Player ${n}</td><td>${u[1]}<small> ${pct(u[1], u[0])}</small></td><td>${u[2]}<small> ${pct(u[2], u[1])}</small></td></tr>`;
  }
  return `<thead><tr><th>During the play</th><th>Thrown to</th><th>Completed</th></tr></thead><tbody>${body}</tbody>`;
}

// Each look: how often it was thrown, caught, and when it left the hand.
function lookRows(d) {
  if (!d.looks || !d.looks.length) return '';
  const body = d.looks
    .map(
      (q, k) =>
        `<tr><td>${k + 1}. Player ${lookText(q)}</td><td>${q.thrown}<small> ${pct(q.thrown, d.reps)}</small></td><td>${q.completed}<small> ${pct(q.completed, q.thrown)}</small></td><td>${q.release == null ? '–' : `${q.release.toFixed(1)} s`}</td>` +
        `<td>${q.at != null || !q.skip ? '–' : `${q.skipped}${q.leftAt == null ? '' : `<small> at ${q.leftAt.toFixed(1)} s</small>`}`}</td></tr>`,
    )
    .join('');
  return `<thead><tr><th>Look</th><th>Thrown</th><th>Completed</th><th>Left the hand</th><th>Moved on (covered)</th></tr></thead><tbody>${body}</tbody>`;
}

function onMessage(m) {
  if (m.type === 'preview') {
    pv.busy = false;
    if (m.id === pv.id) PV = m;
    if (S.edit) showTime();
    if (pv.want) requestPreview();
    return;
  }
  if (m.type === 'batch') {
    if (m.id !== batchId) return;
    $('batch').disabled = false;
    $('batch').textContent = `Run ${m.reps} possessions`;
    $('batchStats').innerHTML = summaryRows(m.s);
    $('batchLooks').innerHTML = lookRows(m.s);
    $('batchTable').innerHTML = optRows(m.s);
    return;
  }
  if (m.type !== 'snap' || m.gen !== gen || S.edit) return;
  prev = cur;
  cur = { snap: m.snap, at: performance.now(), dt: m.dt, speed: m.speed };
  for (const e of m.events) {
    if (e.type !== 'goal' && e.type !== 'turnover') continue;
    const li = document.createElement('li');
    li.className = `${e.type} t${e.type === 'goal' ? 0 : 1}`;
    li.textContent = e.text;
    $('log').prepend(li);
    while ($('log').children.length > 200) $('log').lastChild.remove();
    toast = { text: e.text.replace(/^\d+\. /, ''), until: performance.now() + 1100 / Math.max(0.5, m.speed) };
  }
  const s = m.snap;
  stall(s);
  const on = s.playOn && s.tau < S.play.length;
  $('status').textContent = `Possession ${s.drill.reps + (s.phase === 'score' ? 0 : 1)} · ${s.phase === 'score' ? 'over' : s.tau < 0 ? 'lined up' : on ? `the play, ${s.tau.toFixed(1)} s` : 'the play is over: the set'}`;
  if (m.events.length || !$('stats').innerHTML) {
    $('stats').innerHTML = summaryRows(s.drill);
    $('lookTable').innerHTML = lookRows(s.drill);
    $('optTable').innerHTML = optRows(s.drill);
  }
}

function stall(s) {
  const n = s.counting ? Math.floor(s.stall) : 0;
  if ($('stall').dataset.n === String(n)) return;
  let pips = '';
  for (let i = 1; i <= 10; i++) pips += `<b class="${i <= n ? `on${n >= 7 ? ' hot' : ''}` : ''}"></b>`;
  $('stall').innerHTML = pips;
  $('stall').dataset.n = String(n);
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

// ---- the play on the field (editing) ------------------------------------------------
let handles = []; // the chosen player's move spots: {k, sx, sy}
let bodies = []; // the seven players where they are at this moment: {i, sx, sy}
let drag = null;
const YELLOW = '#ffe27a';

function arrow(g, a, b, col, wd, dash) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 16) return;
  const ux = dx / len;
  const uy = dy / len;
  g.strokeStyle = col;
  g.fillStyle = col;
  g.lineWidth = wd;
  g.setLineDash(dash || []);
  g.beginPath();
  g.moveTo(a[0] + ux * 9, a[1] + uy * 9);
  g.lineTo(b[0] - ux * 13, b[1] - uy * 13);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.moveTo(b[0] - ux * 10, b[1] - uy * 10);
  g.lineTo(b[0] - ux * 18 - uy * 5, b[1] - uy * 18 + ux * 5);
  g.lineTo(b[0] - ux * 18 + uy * 5, b[1] - uy * 18 - ux * 5);
  g.closePath();
  g.fill();
}

function drawPlay() {
  const g = R.g;
  const tr = PV.track;
  const sub = PV.sub;
  const last = tr.length - 1;
  const kOf = (t) => clamp(Math.round(t / sub), 0, last);
  const kNow = S.ts < 0 ? 0 : kOf(S.ts);
  const at = PV.at;
  const P = S.play.players;
  const spot = (to) => {
    const s = playSpot(FG, 0, at, to);
    const b = R.P(s.x, s.y);
    // a spot past the edge of the view: its handle waits at the edge
    return [clamp(b[0], 16, R.w - 16), clamp(b[1], 28, R.h - 16)];
  };
  handles = [];
  bodies = PV.snap.players.filter((p) => p.team === 0).map((p, i) => ({ i, sx: R.P(p.x, p.y)[0], sy: R.P(p.x, p.y)[1] }));
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // where everyone actually gets to: behind them solid, still to come dashed
  if (S.opts.cuts) {
    for (let i = 0; i < 7; i++) {
      const sel = i === S.sel;
      const line = (k0, k1, dash, col, wd) => {
        if (k1 <= k0) return;
        g.strokeStyle = col;
        g.lineWidth = wd;
        g.setLineDash(dash);
        g.beginPath();
        for (let k = k0; k <= k1; k++) {
          const [sx, sy] = R.P(tr[k][i][0], tr[k][i][1]);
          if (k === k0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke();
      };
      line(0, kNow, [], sel ? 'rgba(255,226,122,0.95)' : 'rgba(255,255,255,0.6)', sel ? 3 : 2);
      line(kNow, last, [2, 6], sel ? 'rgba(255,226,122,0.8)' : 'rgba(255,255,255,0.4)', sel ? 2.5 : 1.5);
      g.setLineDash([]);
      // the chosen player: a dot each half second, so speed can be read off the path
      if (sel) {
        g.fillStyle = 'rgba(255,226,122,0.95)';
        for (let k = 0; k <= last; k += Math.round(STEP / sub)) {
          const [sx, sy] = R.P(tr[k][i][0], tr[k][i][1]);
          g.beginPath();
          g.arc(sx, sy, 2.5, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }

  // moves the other players are given at this moment
  P.forEach((p, i) => {
    if (i === S.sel) return;
    const m = p.moves.find((q) => Math.abs(q.t - S.ts) < 1e-6);
    if (m) arrow(g, [bodies[i].sx, bodies[i].sy], spot(m.to), 'rgba(255,255,255,0.75)', 2);
  });

  // the chosen player's moves: an arrow from where they are when it starts to its spot
  P[S.sel].moves.forEach((m, k) => {
    const now = Math.abs(m.t - S.ts) < 1e-6;
    const from = tr[kOf(m.t)][S.sel];
    const b = spot(m.to);
    arrow(g, R.P(from[0], from[1]), b, now ? YELLOW : 'rgba(255,226,122,0.7)', now ? 3 : 2, now ? null : [6, 6]);
    g.fillStyle = now ? YELLOW : 'rgba(255,240,190,0.92)';
    g.strokeStyle = '#3a3320';
    g.lineWidth = now ? 2.5 : 1.5;
    g.beginPath();
    g.arc(b[0], b[1], now ? 13 : 11, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#3a3320';
    g.font = '700 10.5px system-ui, sans-serif';
    g.fillText(m.t.toFixed(1), b[0], b[1] + 0.5);
    handles.push({ k, sx: b[0], sy: b[1] });
  });

  // passes made so far in this run (throws set for a time are thrown while editing)
  for (const pass of PV.passes || []) {
    if (pass.t > S.ts + 1e-6) continue;
    const a = R.P(pass.x0, pass.y0);
    const b = R.P(pass.x1, pass.y1);
    g.strokeStyle = 'rgba(140,210,255,0.55)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
    g.fillStyle = 'rgba(205,235,255,0.95)';
    g.font = '700 10.5px system-ui, sans-serif';
    g.fillText(`${pass.from}→${pass.to} ${pass.t.toFixed(1)} s`, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 9);
  }

  // the looks that are on at this moment: from whoever would have the disc to who they throw to
  if (S.ts >= 0) {
    const BLUE = '#8cd2ff';
    S.play.looks.forEach((q, k) => {
      if (S.ts < lookFrom(S.play, k) - 1e-6 || S.ts >= q.until - 1e-6) return;
      if ((PV.passes || []).some((v) => v.from === q.from && v.to === q.n && v.t <= S.ts + 1e-6)) return; // thrown already
      const a = bodies[q.from - 1];
      const b = bodies[q.n - 1];
      if (!a || !b) return;
      const go = q.at != null && S.ts >= q.at - 1e-6; // a scripted throw, and its time has come
      arrow(g, [a.sx, a.sy], [b.sx, b.sy], go ? BLUE : 'rgba(140,210,255,0.75)', go ? 3.5 : 2, go ? null : q.at != null ? [2, 7] : [9, 6]);
      const mx = a.sx + (b.sx - a.sx) * 0.5;
      const my = a.sy + (b.sy - a.sy) * 0.5;
      g.fillStyle = BLUE;
      g.beginPath();
      g.arc(mx, my, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#10324a';
      g.font = '700 11px system-ui, sans-serif';
      g.fillText(String(k + 1), mx, my + 0.5);
    });
  }

  // who is chosen
  const c = bodies[S.sel];
  if (c) {
    g.strokeStyle = YELLOW;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(c.sx, c.sy, 17, 0, Math.PI * 2);
    g.stroke();
  }
  // lining up: everyone but the thrower can be picked up
  if (S.ts < 0) {
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.5;
    g.setLineDash([3, 4]);
    for (const b of bodies) {
      if (b.i === 0 || b.i === S.sel) continue;
      g.beginPath();
      g.arc(b.sx, b.sy, 15, 0, Math.PI * 2);
      g.stroke();
    }
    g.setLineDash([]);
  }
  g.restore();
}

function pointerAt(e) {
  const r = $('field').getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

function select(i) {
  if (S.sel === i) return;
  S.sel = i;
  showWho();
  save();
}

$('field').addEventListener('pointerdown', (e) => {
  if (!S.edit || !PV) return;
  const [px, py] = pointerAt(e);
  // a move's spot first (they sit on top), then a player
  let hit = null;
  let bd = 18;
  for (const h of handles) {
    const d = Math.hypot(h.sx - px, h.sy - py);
    if (d < bd) {
      bd = d;
      hit = { kind: 'move', i: S.sel, k: h.k };
    }
  }
  if (!hit) {
    bd = 24;
    for (const b of bodies) {
      const d = Math.hypot(b.sx - px, b.sy - py - 8); // a figure is drawn above its spot on the grass
      const d2 = Math.min(d, Math.hypot(b.sx - px, b.sy - py));
      if (d2 < bd) {
        bd = d2;
        hit = { kind: S.ts < 0 ? 'start' : 'new', i: b.i };
      }
    }
  }
  if (!hit) return;
  e.preventDefault();
  $('field').setPointerCapture(e.pointerId);
  select(hit.i);
  drag = { ...hit, moved: false, x0: px, y0: py };
});
$('field').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const [px, py] = pointerAt(e);
  if (!drag.moved && Math.hypot(px - drag.x0, py - drag.y0) < 6) return;
  const p = S.play.players[drag.i];
  if (!drag.moved) {
    if (drag.kind === 'start' && drag.i === 0) return (drag = null); // the disc's start is set in the panel
    if (drag.kind === 'new' && S.ts > LONGEST - STEP) return (drag = null); // no room for another move
    remember();
    if (drag.kind === 'new') {
      // this player's move at this moment: the one already there, or a new one at the pace they were on
      let m = p.moves.find((q) => Math.abs(q.t - S.ts) < 1e-6);
      if (!m) {
        const before = p.moves.filter((q) => q.t < S.ts).pop();
        m = { t: S.ts, to: { fwd: 0, side: 0 }, pace: before ? before.pace : 'sprint' };
        p.moves.push(m);
        p.moves.sort((a, b) => a.t - b.t);
      }
      drag.m = m;
    } else if (drag.kind === 'move') drag.m = p.moves[drag.k];
    drag.moved = true;
  }
  const [fx, fy] = R.unP(px, py);
  const to = playAt(FG, 0, PV.at, clamp(fx, 0, W), clamp(fy, 0, L));
  if (drag.kind === 'start') p.at = to;
  else drag.m.to = to;
  requestPreview();
});
const drop = () => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  if (!moved) return;
  changed();
  showPlay(); // a move near the end makes the play longer
};
$('field').addEventListener('pointerup', drop);
$('field').addEventListener('pointercancel', drop);

function setTime(t) {
  S.ts = clamp(Math.round(t / STEP) * STEP, LINE_UP, S.play.length);
  showTime();
  showWho();
  showLooks();
  save();
  requestPreview();
}

function setEdit(on) {
  S.edit = on;
  $('edit').textContent = on ? 'Run it' : 'Edit the play';
  $('field').classList.toggle('editing', on);
  $('transport').classList.toggle('editing', on);
  $('timebar').hidden = !on;
  $('banner').style.display = 'none';
  if (on) {
    setPlaying(false);
    $('stall').innerHTML = '';
    $('stall').dataset.n = '';
    $('seedLabel').textContent = `v${VERSION}`;
    showTime();
    requestPreview();
  } else start();
}

function loop(now) {
  const s = S.edit ? PV && PV.snap : blended(now);
  if (s) {
    try {
      // "The play": from behind the disc's start to well downfield of it, the full width
      const zoom = S.view === 'set' ? { x: W / 2, y: clamp(s.at.y + 17, 27, L - 27), len: 58, wid: W + 5 } : null;
      R.draw(s, { ...S.opts, cuts: S.opts.cuts && !S.edit, target: !S.edit, openSide: true, zoom, follow: S.view === 'follow', names: ['', ''] });
      if (S.edit) drawPlay();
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
$('tLine').onclick = () => setTime(LINE_UP);
$('tBack').onclick = () => setTime(S.ts - STEP);
$('tFwd').onclick = () => setTime(S.ts + STEP);
$('tRange').oninput = () => setTime(Number($('tRange').value));
for (const id of ['oCuts', 'oLook', 'oCone', 'oNumbers']) {
  $(id).onchange = () => {
    S.opts = { cuts: $('oCuts').checked, look: $('oLook').checked, cone: $('oCone').checked, numbers: $('oNumbers').checked };
    save();
  };
}
for (const id of ['out', 'across', 'force', 'stance', 'mark']) {
  $(id).onchange = () => {
    S.out = Number($('out').value);
    S.across = Number($('across').value);
    S.force = $('force').value;
    S.stance = $('stance').value;
    S.mark = $('mark').value;
    changed();
  };
}

// the play as a whole
$('playPick').onchange = () => {
  const v = $('playPick').value;
  const src = v.startsWith('saved:') ? readStore(PLAY_KEY)[v.slice(6)] : v.startsWith('ex:') ? PLAYS[v.slice(3)] : playFromSet(v.slice(4), 'My play');
  if (!src) return;
  remember();
  S.pick = v;
  S.play = fillPlay(clone(src));
  S.sel = 2;
  S.ts = LINE_UP;
  changed();
  showPlay();
};
$('playName').onchange = () => {
  S.play.label = $('playName').value.trim() || 'My play';
  save();
};
$('save').onclick = () => {
  const name = $('playName').value.trim() || 'My play';
  S.play.label = name;
  const plays = readStore(PLAY_KEY);
  plays[name] = clone(S.play);
  writePlays(plays);
  S.pick = `saved:${name}`;
  save();
  showPlay();
  $('save').textContent = 'Saved';
  setTimeout(() => ($('save').textContent = 'Save under this name'), 1200);
};
$('del').onclick = () => {
  if (!S.pick.startsWith('saved:')) return;
  const plays = readStore(PLAY_KEY);
  delete plays[S.pick.slice(6)];
  writePlays(plays);
  S.pick = '';
  save();
  showPlay();
};
for (const id of ['pLen', 'pBase']) {
  $(id).onchange = () => {
    remember();
    S.play.length = Number($('pLen').value);
    S.play.base = $('pBase').value;
    changed();
    showPlay();
  };
}

// the looks
$('addLook').onclick = () => {
  remember();
  const mine = S.play.looks.filter((q) => q.from === 1);
  const after = mine.length ? mine[mine.length - 1].until : 0;
  // to the chosen player, or else to someone the thrower does not look to yet; after the thrower's looks so far
  const n = [S.sel + 1, 7, 6, 5, 4, 3, 2].find((v) => v > 1 && !mine.some((q) => q.n === v)) || 7;
  S.play.looks.push({ from: 1, n, until: Math.min(LONGEST, after ? after + 1.5 : 3), at: null });
  changed();
  showPlay();
};
$('looks').addEventListener('click', (e) => {
  if (e.target.dataset.a !== 'del') return;
  remember();
  S.play.looks.splice(Number(e.target.closest('li').dataset.k), 1);
  changed();
  showPlay();
});
$('looks').addEventListener('change', (e) => {
  const li = e.target.closest('li');
  const a = e.target.dataset.a;
  if (!li || !a) return;
  remember();
  const q = S.play.looks[Number(li.dataset.k)];
  const v = e.target.value;
  if (a === 'from') q.from = Number(v);
  else if (a === 'skip') q.skip = e.target.checked;
  else if (a === 'n') q.n = Number(v);
  else if (a === 'mode') {
    // the same moment, as the other kind of look
    if (v === 'at') q.at = Math.min(q.until, LONGEST - TIMED_FOR);
    else {
      q.until = q.at;
      q.at = null;
    }
  } else if (q.at != null) q.at = Number(v);
  else q.until = Number(v);
  changed();
  showPlay();
});
$('reroll').onclick = () => {
  S.seed++;
  save();
  requestPreview();
};
$('undo').onclick = () => goBack(past, ahead);
$('redo').onclick = () => goBack(ahead, past);

// the players and their moves
$('pickPlayer').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) select(Number(b.dataset.i));
});
$('who').addEventListener('click', (e) => {
  const a = e.target.dataset && e.target.dataset.a;
  if (e.target.tagName !== 'BUTTON' || !a) return;
  const p = S.play.players[S.sel];
  const li = e.target.closest('li');
  if (a === 'goto') {
    if (!S.edit) setEdit(true);
    return setTime(p.moves[Number(li.dataset.k)].t);
  }
  if (a !== 'del' && a !== 'clear') return;
  remember();
  if (a === 'del') p.moves.splice(Number(li.dataset.k), 1);
  else p.moves = [];
  changed();
  showWho();
});
$('who').addEventListener('change', (e) => {
  if (e.target.dataset.a !== 'pace') return;
  remember();
  S.play.players[S.sel].moves[Number(e.target.closest('li').dataset.k)].pace = e.target.value;
  changed();
});

$('batch').onclick = () => {
  $('batch').disabled = true;
  $('batch').textContent = 'Running…';
  worker.postMessage({ type: 'batch', kind: 'play', id: ++batchId, reps: 200, cfg: { ...config(), seed: 500 } });
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (S.edit && (e.ctrlKey || e.metaKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    e.preventDefault();
    if (e.code === 'KeyY' || e.shiftKey) goBack(ahead, past);
    else goBack(past, ahead);
    return;
  }
  if (S.edit && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
    e.preventDefault();
    setTime(S.ts + (e.code === 'ArrowLeft' ? -STEP : STEP));
  } else if (!S.edit && e.code === 'Space') {
    e.preventDefault();
    setPlaying(!playing);
  }
});
window.addEventListener('error', (e) => fatal(e.message));

worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onmessage = (e) => onMessage(e.data);
worker.onerror = (e) => fatal(`${e.message || 'Worker error'}${e.filename ? `\n${e.filename}:${e.lineno}` : ''}`);
showPlay();
setEdit(true);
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
