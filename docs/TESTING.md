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

### Defenses (`batch.mjs 40`, default settings), 2026-12-19, after the misread fix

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

Under: estimated 95%, actual 94% (n 116; 92% before the misread fix, 97% before disc reading). Deep: estimated 84%,
actual 67% (n 3).

### Hucks (`huck.mjs 60`), 2026-12-19, after the misread fix

45 yd huck, receiver 4 yd clear. Target (Jason): 60 / 70 / 80 / 90% for average / good / very good / elite.
Now (46 yd, 4.1 yd separation): average 38%, good 45%, very good 47%, elite 40%; the thrower expects 17–19%. About
half of all reps are blocks by the trailing defender, whatever the accuracy. A perfect thrower (`skill` 50) picks a
slightly longer throw and completes 9/40 (20 blocks). On a perfect 45 yd throw the defender couldn't reach (an earlier version of the test, seeds 9000+), a 70% reader catches 39/40 and a 30% reader 34/40.

### Smoke (`smoke.mjs`), 2026-12-19

AI 11/12 complete, 1 drop; route deep+stutter stalls; route fake-deep-then-under 11/12 complete; pad cutter standing
or running deep stalls; pad defender into the stack 12/12 picks; user thrower mostly blocked (9/12); user hammer mixed.

### Performance (`perf.mjs`), 2026-12-19

Sim step average 10.9 ms, worst 97 ms (unchanged by disc reading).

## Debug tools

`pickdbg.mjs` (where picks happen), `missdbg2.mjs` (why throws miss), `contest.mjs` (does the defender get plays),
`huck.mjs` (45 yd huck by thrower level; its `huck()` takes a trace flag and a config tweak),
`trace.mjs` / `onethrow.mjs` (one throw in detail), `cushion.mjs` (deny-deep cushion sweep), `calib.mjs`, `readdbg.mjs`,
`gustfit.mjs`, `windchk.mjs`.
