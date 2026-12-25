// The game page: settings, scoreboard, play-by-play and the draw loop. The game
// itself runs in a worker (worker.js); this page only sends commands and draws
// the snapshots that come back.
import { VERSION } from '../version.js';
import { OFFENSE_SETS, MAN_STANCES, FORCES, SKILL_LEVELS, defaultGameConfig, fillTeam } from '../game/sets.js';
import { BOOK_KEY, fillSet } from '../game/playbook.js';
import { PLAYS, PLAY_KEY, fillPlay } from '../game/plays.js';
import { MARK_STANCES } from '../game/mark.js';
import { PULLERS } from '../game/pull.js';
import { GameRenderer } from './render.js';

const $ = (id) => document.getElementById(id);
const KEY = 'ultimate-game-settings-v1';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- settings ----------------------------------------------------------------
const base = defaultGameConfig();
let S = { teams: base.teams, gameTo: base.gameTo, start: base.start, field: 'dry', wind: { mph: 0, dir: 0 }, seed: 1, speed: 1, view: 'auto', rev: 2, opts: { numbers: true, look: true, target: true, openSide: true, cone: true, pauseOnGoal: false } };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved && saved.teams && saved.teams.length === 2) {
    S = { ...S, ...saved, opts: { ...S.opts, ...(saved.opts || {}) } };
    S.teams = S.teams.map(fillTeam);
    // settings saved before weighing long throws became a team's default (2026-12-24) move to it, once
    if (!saved.rev) for (const t of S.teams) t.offense.shots = 'chain';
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

// Sets saved in the set workshop, {name: set}: offered to either team as "saved:<name>".
let book = {};
try {
  const b = JSON.parse(localStorage.getItem(BOOK_KEY) || '{}');
  if (b && typeof b === 'object') book = b;
} catch {
  // unreadable: no saved sets
}
// Plays saved in the play workshop, {name: play}: offered to either team as "saved:<name>".
let playbook = {};
try {
  const b = JSON.parse(localStorage.getItem(PLAY_KEY) || '{}');
  if (b && typeof b === 'object') playbook = b;
} catch {
  // unreadable: no saved plays
}
// A team's set play for a situation (pull, turnover, goal): none, an example ("ex:<name>"), or a saved one handed over whole.
function setPlay(t, on, v) {
  const src = v.startsWith('saved:') ? playbook[v.slice(6)] : v.startsWith('ex:') ? PLAYS[v.slice(3)] : null;
  t.offense.playPicks[on] = src ? v : '';
  t.offense.plays[on] = src ? fillPlay(JSON.parse(JSON.stringify(src))) : null;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// The team's offense as the game wants it: a preset's name, or a saved set handed over whole.
function setOffense(t, v) {
  const saved = v.startsWith('saved:') ? book[v.slice(6)] : null;
  t.offense.set = saved || OFFENSE_SETS[v] ? v : 'vertical';
  t.offense.custom = saved ? fillSet(saved) : null;
}

const fill = (sel, items, value) => {
  sel.innerHTML = Object.entries(items).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = value;
};
for (const fs of document.querySelectorAll('.teamset')) {
  const t = S.teams[Number(fs.dataset.team)];
  fs.querySelector('[data-k="name"]').value = t.name;
  setOffense(t, t.offense.set || 'vertical'); // a saved set is read afresh: it may have been edited or deleted
  fill(fs.querySelector('[data-k="set"]'), OFFENSE_SETS, t.offense.set);
  const names = Object.keys(book).sort();
  if (names.length) fs.querySelector('[data-k="set"]').insertAdjacentHTML('beforeend', `<optgroup label="From the set workshop">${names.map((n) => `<option value="saved:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>`);
  fs.querySelector('[data-k="set"]').value = t.offense.set;
  fs.querySelector('[data-k="go"]').value = t.offense.go ? '1' : '0';
  fs.querySelector('[data-k="shots"]').value = t.offense.shots === 'sure' ? 'sure' : 'chain';
  // settings from the version with one play and "after a pull only / and after a turnover"
  const old = t.offense.playPick;
  if (old) t.offense.playPicks = { pull: old, turnover: t.offense.playOn === 'pull' ? '' : old, goal: '' };
  delete t.offense.play;
  delete t.offense.playPick;
  delete t.offense.playOn;
  t.offense.playPicks = { pull: '', turnover: '', goal: '', ...t.offense.playPicks };
  t.offense.plays = {};
  const saved = Object.keys(playbook).sort();
  for (const sel of fs.querySelectorAll('[data-k="play"]')) {
    setPlay(t, sel.dataset.on, t.offense.playPicks[sel.dataset.on] || ''); // read afresh, like a saved set
    sel.innerHTML =
      '<option value="">None</option>' +
      `<optgroup label="Examples">${Object.entries(PLAYS).map(([k, v]) => `<option value="ex:${k}">${esc(v.label)}</option>`).join('')}</optgroup>` +
      (saved.length ? `<optgroup label="From the play workshop">${saved.map((n) => `<option value="saved:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>` : '');
    sel.value = t.offense.playPicks[sel.dataset.on];
  }
  fill(fs.querySelector('[data-k="force"]'), FORCES, t.defense.force);
  fill(fs.querySelector('[data-k="stance"]'), MAN_STANCES, t.defense.stance);
  fill(fs.querySelector('[data-k="mark"]'), MARK_STANCES, t.defense.mark);
  const stage = (t.defense.markPlan || [])[0];
  fill(fs.querySelector('[data-k="markThen"]'), MARK_STANCES, stage ? stage.mark : 'around');
  fs.querySelector('[data-k="markAt"]').value = String(stage ? stage.from : 0);
  fs.querySelector('[data-k="markThen"]').disabled = !stage;
  const levels = Object.fromEntries(Object.entries(SKILL_LEVELS).map(([k, label]) => [k, { label }]));
  fill(fs.querySelector('[data-k="markskill"]'), levels, String(t.skills.mark));
  fill(fs.querySelector('[data-k="brk"]'), levels, String(t.skills.brk));
  fill(fs.querySelector('[data-k="pull"]'), PULLERS, PULLERS[t.skills.pull] ? t.skills.pull : 'good');
}
$('start').value = S.start;
$('footing').value = S.field === 'wet' ? 'wet' : 'dry';
S.wind = { mph: [8, 15, 22].includes(Number(S.wind && S.wind.mph)) ? Number(S.wind.mph) : 0, dir: [0, 45, 90, 180, 270].includes(Number(S.wind && S.wind.dir)) ? Number(S.wind.dir) : 0 };
$('wind').value = String(S.wind.mph);
$('windDir').value = String(S.wind.dir);
$('oCone').checked = S.opts.cone;
$('gameTo').value = String(S.gameTo);
$('seed').value = String(S.seed);
$('speed').value = String(S.speed);
$('view').value = S.view;
$('oNumbers').checked = S.opts.numbers;
$('oLook').checked = S.opts.look;
$('oTarget').checked = S.opts.target;
$('oOpen').checked = S.opts.openSide;
$('oPause').checked = S.opts.pauseOnGoal;

function readSettings() {
  for (const fs of document.querySelectorAll('.teamset')) {
    const t = S.teams[Number(fs.dataset.team)];
    t.name = fs.querySelector('[data-k="name"]').value.trim() || base.teams[Number(fs.dataset.team)].name;
    setOffense(t, fs.querySelector('[data-k="set"]').value);
    t.offense.go = fs.querySelector('[data-k="go"]').value === '1';
    t.offense.shots = fs.querySelector('[data-k="shots"]').value;
    for (const sel of fs.querySelectorAll('[data-k="play"]')) setPlay(t, sel.dataset.on, sel.value);
    t.defense.force = fs.querySelector('[data-k="force"]').value;
    t.defense.stance = fs.querySelector('[data-k="stance"]').value;
    t.defense.mark = fs.querySelector('[data-k="mark"]').value;
    const at = Number(fs.querySelector('[data-k="markAt"]').value) || 0;
    t.defense.markPlan = at ? [{ from: at, mark: fs.querySelector('[data-k="markThen"]').value }] : [];
    fs.querySelector('[data-k="markThen"]').disabled = !at;
    t.skills.mark = Number(fs.querySelector('[data-k="markskill"]').value) || 0.5;
    t.skills.brk = Number(fs.querySelector('[data-k="brk"]').value) || 0.5;
    t.skills.pull = fs.querySelector('[data-k="pull"]').value;
  }
  S.start = $('start').value;
  S.field = $('footing').value;
  S.wind = { mph: Number($('wind').value), dir: Number($('windDir').value) };
  S.gameTo = Number($('gameTo').value);
  S.seed = clamp(Math.round(Number($('seed').value) || 1), 1, 99999);
  S.speed = Number($('speed').value);
  S.view = $('view').value;
  S.opts = { numbers: $('oNumbers').checked, look: $('oLook').checked, target: $('oTarget').checked, openSide: $('oOpen').checked, cone: $('oCone').checked, pauseOnGoal: $('oPause').checked };
  save();
}

// ---- the game, in its worker ---------------------------------------------------
const R = new GameRenderer($('field'));
let worker = null;
let gen = 0;
let prev = null;
let cur = null;
let playing = true;
let nStats = 0;
let toast = null; // {text, big, until}

function fatal(msg) {
  $('fatal').hidden = false;
  $('fatal').textContent = `The game stopped with an error. The drill page is separate and unaffected.\n\n${msg}\n\nVersion ${VERSION}, game number ${S.seed}.`;
}

function startWorker() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => onSnap(e.data);
  worker.onerror = (e) => fatal(`${e.message || 'Worker error'}${e.filename ? `\n${e.filename}:${e.lineno}` : ''}`);
}

function setPlaying(on) {
  playing = on;
  $('play').textContent = on ? 'Pause' : 'Play';
  worker.postMessage({ type: 'play', playing: on });
}

function newGame() {
  readSettings();
  gen++;
  prev = cur = null;
  toast = null;
  $('log').innerHTML = '';
  $('fatal').hidden = true;
  $('seedLabel').textContent = `game #${S.seed} · v${VERSION}`;
  worker.postMessage({ type: 'new', gen, cfg: { seed: S.seed, dt: 0.05, gameTo: S.gameTo, start: S.start, field: S.field, wind: S.wind, teams: S.teams } });
  worker.postMessage({ type: 'speed', speed: S.speed });
  setPlaying(true);
}

const WIND_SIDE = { down: 'with the wind', up: 'into the wind', cross: 'across the wind' };
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function onSnap(m) {
  if (m.type !== 'snap' || m.gen !== gen) return;
  prev = cur;
  cur = { snap: m.snap, at: performance.now(), dt: m.dt, speed: m.speed };
  for (const e of m.events) {
    const li = document.createElement('li');
    li.className = `${e.type} t${e.team ?? ''}`;
    const tm = document.createElement('time');
    tm.textContent = clock(e.t);
    li.append(tm, document.createTextNode(e.type === 'goal' ? `${e.text} (${e.score.join('–')})` : e.text));
    $('log').prepend(li);
    while ($('log').children.length > 300) $('log').lastChild.remove();
    if (e.type === 'goal') {
      toast = { text: `${e.text} · ${e.score.join('–')}`, big: true, until: performance.now() + 2200 / m.speed };
      if (S.opts.pauseOnGoal) setPlaying(false);
    } else if (e.type === 'turnover') toast = { text: `Turnover: ${e.text}`, big: false, until: performance.now() + 1600 / Math.max(1, m.speed) };
    else if (e.type === 'over') toast = { text: e.text, big: true, until: Infinity };
  }
  scoreboard(m.snap);
  if (m.events.length || nStats++ % 20 === 0) stats(m.snap);
}

function scoreboard(s) {
  for (const i of [0, 1]) {
    const el = $(`sb${i}`);
    el.querySelector('.nm').textContent = S.teams[i].name;
    el.querySelector('.pts').textContent = s.score[i];
    el.querySelector('.dirn').textContent = R.wide ? (s.dir[i] > 0 ? '→' : '←') : s.dir[i] > 0 ? '↑' : '↓';
    el.classList.toggle('has', s.offense === i && s.phase !== 'over');
  }
  const n = s.counting ? Math.floor(s.stall) : 0;
  let pips = '';
  for (let i = 1; i <= 10; i++) pips += `<b class="${i <= n ? `on${n >= 7 ? ' hot' : ''}` : ''}"></b>`;
  if ($('stall').dataset.n !== String(n)) {
    $('stall').innerHTML = pips;
    $('stall').dataset.n = String(n);
  }
  const nm = (id) => `${S.teams[s.players[id].team].name} ${s.players[id].n}`;
  const off = S.teams[s.offense].name;
  let st = '';
  if (s.phase === 'setup') st = s.pull != null ? `${S.teams[1 - s.offense].name} pull to ${off}` : `${off} receive`;
  else if (s.phase === 'flight' && s.pull != null) st = 'The pull is up';
  else if (s.phase === 'live') st = `${nm(s.holder)} has it${n ? ` · stalling ${n}` : ''}`;
  else if (s.phase === 'flight') st = s.receiver != null ? `In the air to ${nm(s.receiver)}` : 'In the air';
  else if (s.phase === 'pickup') st = `${nm(s.picker)} going to the disc`;
  else if (s.phase === 'score') st = 'Goal';
  else if (s.phase === 'over') st = 'Game over';
  if (s.play && s.phase !== 'score' && s.phase !== 'over') st += s.play.on ? ' · running a play' : ' · lining up for a play';
  $('status').textContent = `${clock(s.t)} · ${st}`;
}

function stats(s) {
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  const T = s.stats;
  const turns = (t) => Object.values(t.turnovers).reduce((a, b) => a + b, 0);
  const row = (label, f) => `<tr><td>${label}</td><td>${f(T[0])}</td><td>${f(T[1])}</td></tr>`;
  $('stats').innerHTML =
    `<thead><tr><th></th><th>${S.teams[0].name}</th><th>${S.teams[1].name}</th></tr></thead><tbody>` +
    row('Passes completed', (t) => `${t.completions}/${t.throws} · ${pct(t.completions, t.throws)}`) +
    row('Long throws (33 yd+)', (t) => `${t.huckCompletions}/${t.hucks}`) +
    (T[0].chain + T[1].chain ? row('Taken as better than the short passes', (t) => `${t.chainCompletions}/${t.chain}`) : '') +
    row('Breaks: inside-out', (t) => `${t.breakCompletions.io}/${t.breaks.io}`) +
    row('· of them curved', (t) => `${t.curvedIOCompletions ?? 0}/${t.curvedIO ?? 0}`) +
    row('Breaks: around', (t) => `${t.breakCompletions.around}/${t.breaks.around}`) +
    row('· of them curved', (t) => `${t.curvedCompletions ?? 0}/${t.curved ?? 0}`) +
    row('Thrown off a pivot', (t) => `${t.pivotCompletions}/${t.pivotThrows}`) +
    row('Possessions', (t) => t.possessions) +
    (s.air ? ['down', 'up', 'cross'].map((k) => (T[0].byWind[k].poss + T[1].byWind[k].poss ? row(`· ${WIND_SIDE[k]}: goals / possessions`, (t) => `${t.byWind[k].goals}/${t.byWind[k].poss}`) + row(`· ${WIND_SIDE[k]}: passes (long ones)`, (t) => `${t.byWind[k].completions}/${t.byWind[k].throws} (${t.byWind[k].huckCompletions}/${t.byWind[k].hucks})`) : '')).join('') : '') +
    (T[0].plays.run + T[1].plays.run ? row('Set plays run (lined up in time)', (t) => `${t.plays.run} (${t.plays.set})`) + row('· passes on the play', (t) => `${t.plays.completions}/${t.plays.throws}`) + row('· turnovers on the play', (t) => t.plays.turnovers) : '') +
    row('Goals per possession', (t) => pct(t.goals, t.possessions)) +
    row('Turnovers', (t) => turns(t)) +
    row('· blocked', (t) => t.turnovers.block) +
    row('· hand-blocked by the mark', (t) => t.turnovers.markBlock) +
    row('· dropped', (t) => t.turnovers.drop) +
    row('· thrown away', (t) => t.turnovers.throwaway) +
    row('· caught out of bounds', (t) => t.turnovers.out) +
    row('· stalled', (t) => t.turnovers.stall) +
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
      R.draw(s, { ...S.opts, follow: S.view === 'auto' ? 'auto' : S.view === 'follow', names: S.teams.map((t) => t.name) });
    } catch (err) {
      fatal(err.stack || String(err));
      return;
    }
  }
  const b = $('banner');
  if (toast && now < toast.until) {
    if (b.textContent !== toast.text) b.textContent = toast.text;
    b.className = `banner${toast.big ? ' big' : ''}`;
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
  // a fresh game number each time, unless the user just typed one
  if (Number($('seed').value) === S.seed) $('seed').value = String(S.seed + 1);
  newGame();
};
$('speed').onchange = () => {
  readSettings();
  worker.postMessage({ type: 'speed', speed: S.speed });
};
$('view').onchange = readSettings;
$('seed').onchange = newGame;
document.querySelector('.panel').addEventListener('change', (e) => {
  if (e.target.id === 'seed') return;
  readSettings();
  // sets, defenses and the target score apply to the game in progress
  worker.postMessage({ type: 'teams', teams: S.teams, gameTo: S.gameTo, start: S.start, field: S.field, wind: S.wind });
  if (cur) scoreboard(cur.snap), stats(cur.snap);
});
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    setPlaying(!playing);
  }
});
window.addEventListener('error', (e) => fatal(e.message));

startWorker();
newGame();
requestAnimationFrame(loop);

// ---- version check (as on the drill page) --------------------------------------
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
