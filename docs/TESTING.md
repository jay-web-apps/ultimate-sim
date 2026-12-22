# Testing

There is no test framework: the tools in `tools/` run the headless sim in Node and print numbers, and
`tools/shots.mjs` takes headless Chrome screenshots. Run the checks below before every push that changes behaviour,
and update the baselines when they move (with the date and the reason).

## Before every push

1. `node tools/smoke.mjs`: every control mode reaches an outcome (no hangs, no exceptions).
2. `node tools/batch.mjs 30` (or 40): compare with the baseline below. Options include `cread=` / `dread=`
   (disc reading), `wind=`, `rain=`, `react=`, `preset=denyUnder`.
3. `node tools/calibdepth.mjs` when the thrower, flight or contest changed.
4. `node tools/perf.mjs` when the sim step got more work.
5. Visual changes: serve the folder, then `node tools/shots.mjs http://localhost:8650/ <scratch dir> tools/scenes/<scene>.json`
   (desktop) and with `MOBILE=1` for phone layout; open `tools/figures.html` for figure poses.
6. `node tools/stamp.mjs`, commit, push, check the live `version.json`.

## Baselines

### 2026-12-19, after tilt physics, arm power and huck appetite

`batch.mjs 40`: deny under 87% (value 0.627, read 94% → 87%, picks 3%), deny deep 90% (0.643, 95% → 90%), deny
both 83% (0.552, 96% → 83%). Why it moved: discs now roll in flight (forehand for the AI with the open side right),
default arm 30 m/s, AI release prefers catchable height. Misses vs deny under 13% (was 23%); vs deny both 15% (was 10%).

`calibdepth`: under estimated 95%, actual 91% (n 109); deep estimated 92%, actual 80% (n 10).

`huck.mjs 100` (each preset with its arm): 63 / 69 / 81 / 92% (targets 60 / 70 / 80 / 90; thrower expects 37 / 61 /
71 / 85%). Perfect thrower (skill 50) at 32 m/s: 38/40.

`huckappetite.mjs 30`, completion and share of throws 25+ yd at appetite 0 / 50 / 100%: deny under 80 / 86 / 70%
(0 / 45 / 93% long); deny deep 90 / 90 / 73% (0 / 0 / 100%); deny both 83 / 87 / 77% (0 / 10 / 53%).

`smoke`: as before plus user forehand with tilt and AI at huck appetite 100% reach outcomes. `routes.mjs 12`
unchanged. `perf`: step 7.4 ms average, 75 ms worst; tables 0.42 s first, 0.92 s for a crosswind (was about 0.1 s).

### Defenses (`batch.mjs 40`, default settings), 2026-12-19, after the huck fit

| Defense | Completion | Under thrown | Value | Read → actual | Picks |
|---|---|---|---|---|---|
| Deny under | 74% | 100% | 0.448 | 94% → 74% | 3% |
| Deny deep | 90% | 100% | 0.643 | 95% → 90% | 0% |
| Deny both | 88% | 93% | 0.619 | 95% → 88% | 0% |

Why it moved: more error on throws over 25 m (the huck fit) and distance error raised to match direction error.
40 reps is noisy here: over 120 reps deny under is 82% now vs 87% without the new long-throw term. Route cuts
unchanged (straight deep still stalls everywhere; out-in is the only cut thrown against deny under and deny both).
### Defenses (`batch.mjs 40`), 2026-12-19, after the misread fix (before the huck fit)

| Defense | Completion | Under thrown | Value | Read → actual | Picks |
|---|---|---|---|---|---|
| Deny under | 85% | 98% | 0.605 | 93% → 85% | 0% |
| Deny deep | 93% | 100% | 0.681 | 95% → 93% | 0% |
| Deny both | 90% | 93% | 0.660 | 95% → 90% | 0% |

Why it moved: a misread now bends only the part of the flight still to come, so players no longer brake for phantom
catches. Now close to perfect reading (87 / 93 / 90%). Route cuts unchanged.

Before that fix (same day, first disc-reading version): 83% / 93% / 85%, value 0.571 / 0.681 / 0.591.
Why that moved: players now misread the disc (default 70%), mostly showing as more misses (15% vs deny under). With
perfect reading (`cread=1 dread=1`, 30 reps) it is 87% / 93% / 90%; the rest of the gap to the old baseline is the
random stream changing (each throw now draws reading errors). Cutter reading 30%: deny under 70%, deny both 77%.
Defender reading 30% vs 70%: no difference.

Route cuts (`node tools/routes.mjs 12`): against deny under and deny both only out-in (fake deep, come under)
gets thrown (11/12 complete); against deny deep every cut except straight deep is thrown early; straight deep stalls
against all three.

### Defenses (`batch.mjs 30`), 2026-12-18, after stack defenders and dives

| Defense | Completion | Under thrown | Value | Read → actual | Picks |
|---|---|---|---|---|---|
| Deny under | 90% | 97% | 0.673 | 93% → 90% | 0% |
| Deny deep | 97% | 100% | 0.739 | 95% → 97% | 0% |
| Deny both | 93% | 90% | 0.709 | 95% → 93% | 0% |

Previous (2026-12-18 12:23Z, before stack defenders, 40 reps): deny under 89% (8% picks), deny deep 90%, deny both 95%.

### Thrower calibration (`calibdepth.mjs`), 2026-12-19

Under: estimated 95%, actual 92% (n 114; 94% after the misread fix, 97% before disc reading). Deep: estimated 95%,
actual 100% (n 6).

### Hucks (`huck.mjs 100`), 2026-12-19, after the huck fit

45 yd huck, receiver 4 yd clear. Target (Jason): 60 / 70 / 80 / 90% for average / good / very good / elite.
Now: 59 / 71 / 81 / 89% (thrower expects 45 / 61 / 71 / 85%). Blocks 9 / 10 / 3 / 0 of 100; the rest of the
failures are drops and overthrows. A perfect thrower (`skill` 50) completes 39/40.

Before the fit (same day): 38 / 45 / 47 / 40%, about half of all reps blocked by the trailing defender whatever the
accuracy. On a perfect throw the defender couldn't reach, a 70% reader catches 39/40 and a 30% reader 34/40.
### Smoke (`smoke.mjs`), 2026-12-19

AI 11/12 complete, 1 drop; route deep+stutter stalls; route fake-deep-then-under 11/12 complete; pad cutter standing
or running deep stalls; pad defender into the stack 12/12 picks; user thrower mostly blocked (10/12); user hammer 8/12 complete.

### Performance (`perf.mjs`), 2026-12-19

Sim step average 6.4 ms, worst 74 ms (2026-12-19, after the huck fit; was 10.9 / 97 ms).

## Debug tools

`pickdbg.mjs` (where picks happen), `missdbg2.mjs` (why throws miss), `contest.mjs` (does the defender get plays),
`huck.mjs` (45 yd huck by thrower level; its `huck()` takes a trace flag, a config tweak and an arm),
`huckappetite.mjs` (what huck appetite changes),
`trace.mjs` / `onethrow.mjs` (one throw in detail), `cushion.mjs` (deny-deep cushion sweep), `calib.mjs`, `readdbg.mjs`,
`gustfit.mjs`, `windchk.mjs`.

## Game page (7 on 7)

`node tools/game.mjs [games] [stance=level|under|deep] [force=forehand|backhand] [to=7] [log=1]` plays seeded games
(seeds 1000+) with both teams on the same settings and prints the lines below. It stops and prints `STUCK` if 45 s
of game time pass with no pass, turnover or goal, and throws on a NaN position. Run it after any change under
`src/game/`. The drill's `smoke` and `batch 40` must be unchanged by game work (they share `src/core/`).

Baselines, 2026-12-21 (G1: vertical stack, man defense):

| Setting | Games | Completion | Hucks (30 m+): completed, share of throws | Offense scores the point | Per point: throws, turnovers, seconds | Goals per possession |
|---|---|---|---|---|---|---|
| level, forehand | 20 | 83.9% (1700/2026) | 57%, 3.8% | 64.5% | 8.8, 1.41, 45 | 41.5% |
| under, forehand | 12 | 77.7% | 67%, 7.4% | 67.1% | 5.6, 1.26, 34 | 44.3% |
| deep, forehand | 12 | 83.7% | 71%, 1.1% | 66.0% | 9.3, 1.52, 42 | 39.7% |
| level, backhand | 12 | 84.0% | 54%, 2.3% | 56.5% | 8.5, 1.37, 44 | 42.3% |

Turnovers in the 20 level games: 145 blocks, 50 hand blocks by the mark, 98 drops, 28 throwaways, 5 caught out of
bounds, 0 stalls. No stuck plays in any run; longest gap between events 14.6 s. About 0.18 ms a step (270× real time).

Thrower's estimate against results (12 level games): all throws 82% expected, 84% actual; throws rated 90%+
complete 92%, 80–90% complete 84%, 60–80% complete 81%; under cuts 81% expected, 89% actual; resets 92% / 94%;
clearing players 81% / 84%; players standing or jogging in the stack 83% / 77%; deep cuts 77% / 66%.

Forehand and backhand force should be mirror images; the 8-point gap in "offense scores the point" over 12 games is
within what seeds do (the two teams in the same run differ by as much).

Checked by hand in the browser (2026-12-21): desktop pane and 375×812 phone; whole-field and follow views; a game at
8× with the covering stance changed mid-game; no console errors.
