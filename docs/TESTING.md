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

`node tools/game.mjs [games] [key=value ...]` plays seeded games (seeds 1000+) and prints the lines below. Keys:
`stance=level|under|deep`, `force=forehand|backhand`, `mark=balanced|around|io|shift`, `markskill=0..1`,
`break=0..1` (each also as `stance0=` / `stance1=` etc. for one team), `start=pull|brick`, `to=7`, `log=1`,
`set=vertical|horizontal|side` (`set0=` / `set1=`), `counters=0`, `go=1`, `opts=1` (the table of cuts, thrown to
and completed for each position's options), `play=example|file.json` (`play0=` / `play1=`: a set play off the
pull and off a turnover), `playon=pull` (off the pull only), `goalplay=` (`goalplay0=` / `goalplay1=`: the play off
a turnover within 20 yd of the goal line), `field=wet` (rain), `shots=sure` (`shots0=` / `shots1=`: long throws only when good enough on their own;
weighing them against the team's short game is the default since G4k), `reset=off|6`, `pull=vgood|elite`, `swap=1` (team 1 receives first in every other game), `wind=15 winddir=0`
(mph; 0 = along the field, 90 = across; `gust=0` for no gusts), `rated=1` (print the thrower's average rating).
It stops and prints `STUCK` if 45 s of game time pass with no pass, turnover or goal, and throws on a NaN position.
Run it after any change under `src/game/`. The drill's `smoke` and `batch 40` must be unchanged by game work (they
share `src/core/`): checked 2026-12-22, identical.

**2026-12-26 (G4l: what a weighing team sets a long throw against).** The thrower's sums now go by what the
set's possessions come to by distance from the goal line (`ground` in `src/game/playbook.js`), not by a count of
short passes. Every game with a weighing team moves (that is the default); a team on `shots=sure` plays exactly as
before, and the cutting drill and the break drill are untouched (`smoke` identical, `batch 40` 87 / 90 / 83,
`breakdrill 400` identical). New tool: `node tools/ground.mjs 80 [set=horizontal] [field=wet] [wind=15]` prints,
for games between two sure teams, how often a possession scored with the disc 0–10 … 60+ m from the goal line,
against the numbers stored for the preset. `tools/game.mjs` prints a `keeping the disc` line (the power the team
had bent its set's numbers by at the end of a game; 1 = as stored) and its `taken on the sums` line now counts
every throw the ordinary rule would not have made. No game was stuck.

Measured, 80 games each (these are the stored numbers):

| Set | 0–10 m | 10–20 | 20–30 | 30–40 | 40–50 | 50–60 | 60+ |
|---|---|---|---|---|---|---|---|
| Vertical stack | 0.79 | 0.66 | 0.51 | 0.37 | 0.31 | 0.26 | 0.19 |
| Horizontal stack | 0.84 | 0.75 | 0.66 | 0.56 | 0.51 | 0.43 | 0.36 |
| Side stack | 0.78 | 0.62 | 0.51 | 0.40 | 0.32 | 0.28 | 0.20 |
| Vertical stack, three handlers | 0.81 | 0.69 | 0.58 | 0.47 | 0.37 | 0.28 | 0.23 |

Weighing (team 0) against only when sure (team 1), `shots1=sure swap=1`, 40 games unless said:

| Setting | Games | Goals | Was (G4k) |
|---|---|---|---|
| Vertical stack (100 games) | 61–39 | 620 to 519 | 31–9, 258 to 207 (40) |
| Horizontal stack (100 games) | 46–54 | 569 to 590 | 14–26, 212 to 253 (40) |
| Vertical, three handlers | 22–18 | 234 to 223 | – |
| Side stack | 26–14 | 254 to 208 | – |
| Vertical, rain | 38–2 | 273 to 119 | 40–0, 280 to 104 |
| Horizontal, rain | 25–15 | 247 to 219 | – |
| Vertical, 15 mph | 34–6 | 266 to 161 | 34–6, 266 to 174 |
| Horizontal, 15 mph | 17–23 | 228 to 241 | – |

A 40-game head to head is good to about ±21 goals, a 100-game one to about ±34.

Both teams weighing, still air, 20 games each:

| Setting | Completion | Hucks | Inside-out, around | Per point: throws, turnovers, s | Goals per possession | Was (G4k) |
|---|---|---|---|---|---|---|
| Default (vertical) | 74.9% (1289/1722) | 138/238 (13.8% of throws) | 130/198, 67/96 | 7.6, 1.92, 36 | 34.2% | 76.3%, 6.9, 1.63, 31, 38.0% |
| set = horizontal | 84.1% (1171/1393) | 168/224 (16.1% of throws) | 90/112, 122/151 | 6.0, 0.96, 35 | 51.1% | 74.1%, 6.5, 1.69, 31, 37.1% |
| set = side | 77.9% (1283/1646) | 110/187 (11.4% of throws) | 146/214, 96/110 | 6.9, 1.54, 34 | 39.4% | 74.6%, 6.7, 1.72, 31, 36.8% |
| set = vertical3 | 75.3% (1255/1667) | 142/231 (13.9% of throws) | 167/224, 76/117 | 7.6, 1.89, 36 | 34.5% | 74.0%, 7.7, 2.00, 35, 33.4% |
| play0 = example | 79.0% (1329/1683) | 112/187 (11.1% of throws) | 211/265, 73/95 | 7.3, 1.55, 41 | 39.3% | 80.0%, 7.0, 1.41, 39, 41.6% |
| break = 0.8 | 76.4% (1259/1647) | 140/226 (13.7% of throws) | 142/215 (curved 69/105), 100/132 (curved 48/66) | 7.3, 1.72, 34 | 36.7% | 75.5%, 6.7, 1.64, 29, 37.9% |
| field = wet | 72.7% (1527/2101) | 85/178 (8.5% of throws) | 103/156, 93/113 | 8.8, 2.40, 48 | 29.4% | 73.4%, 7.8, 2.08, 42, 32.4% |

The vertical stack's own rows are down a little (34.2% of possessions scored against 38.0%; rain 29.4% against
32.4%): its bar for a 20 m gain from far out rose from 57% to about 65%. Twenty mirrored games are good to about
±3 points, and head to head it still beats a sure team by as much as before.

Workshops, 300 possessions: `setdrill` vertical 34% goals, 84% completion, 4.0 throws (was 34%, 81%, 3.4);
horizontal 54%, 87%, 3.5 (was 44%, 76%, 2.3); `playdrill` 52%, 87%, 3.6 (was 53%, 86%, 3.5). Handler workshop
(`on=2 count=2`): 97% caught, at stall 7.2 (unchanged).

Wind, both teams weighing:

| Wind (60 games, `swap=1`, unless said) | Completion | Hucks | Per point: throws, turnovers, s | Goals per possession | With the wind (possessions scored; completion; hucks; throws a possession) | Into it |
|---|---|---|---|---|---|---|
| 8 mph along | 76.8% (4091/5325) | 404/676 (12.7% of throws) | 7.7, 1.79, 37 | 35.3% | 35.5% of 1009; 74.0% of throws (rated 75.5%); hucks 214/369; 2.4 throws | 35.2% of 953; 79.1% of throws (rated 76.7%); hucks 190/307; 3.1 throws |
| 15 mph along | 75.8% (4627/6105) | 419/774 (12.7% of throws) | 8.6, 2.09, 43 | 31.9% | 36.1% of 1202; 72.6% of throws (rated 74.1%); hucks 274/516; 2.2 throws | 27.0% of 1019; 78.3% of throws (rated 76.8%); hucks 145/258; 3.4 throws |
| 22 mph along | 76.9% (4831/6282) | 226/443 (7.1% of throws) | 9.0, 2.07, 47 | 32.1% | 40.2% of 1254; 72.8% of throws (rated 75.0%); hucks 159/301; 2.1 throws | 21.2% of 931; 79.9% of throws (rated 76.5%); hucks 67/142; 3.9 throws |
| 15 mph across (40; the "with" column is across) | 72.5% (2777/3830) | 296/542 (14.2% of throws) | 8.4, 2.32, 40 | 29.7% | 29.7% of 1527; 72.5% of throws (rated 74.4%); hucks 296/542; 2.5 throws | – |


**2026-12-24 (G4k: the wind at 25%, pullers, long throws by effort, the dump from stall 4, weighing long throws
as the default, two fixes to the thrower's estimate).** Everything on the game side moves; the cutting drill does
not (`smoke` identical, `batch 40` 87 / 90 / 83) and the break drill's tables are identical (`breakdrill 400`, and
`skills=1`). New keys for `tools/game.mjs`: `shots=sure` (weighing is the default now), `reset=off|6` (`reset0=` /
`reset1=`), `pull=vgood|elite` (`pull0=` / `pull1=`); the output has a `resets` line (throws to a handler: completed,
share of throws, stall count, the thrower's rating, and how many were taken by the set's count). For
`tools/setdrill.mjs`: `shots=sure`, `reset=off|6`. No game was stuck in any run below.

Still air, 20 games each:

| Setting | Completion | Hucks | Inside-out, around | Per point: throws, turnovers, s | Goals per possession | Was (G4j) |
|---|---|---|---|---|---|---|
| Default (vertical; weighing long throws, the dump from 4) | 76.3% (1214/1591) | 146/245 (15.4% of throws) | 120/163, 51/61 | 6.9, 1.63, 31 | 38.0% | 79.5%, 9.1, 1.88, 47, 34.8% |
| shots = sure (the old way with long throws) | 80.8% (1544/1910) | 33/46 (2.4% of throws) | 125/163, 138/167 | 8.9, 1.71, 46 | 36.8% | (the row above) |
| reset = off (no count for the dump) | 76.8% (1226/1597) | 144/239 (15.0% of throws) | 114/159, 43/56 | 6.7, 1.56, 31 | 39.0% | – |
| set = horizontal | 74.1% (1082/1460) | 224/379 (26.0% of throws) | 138/201, 54/73 | 6.5, 1.69, 31 | 37.1% | 83.2%, 6.8, 1.15, 39, 46.5% |
| set = horizontal, shots = sure | 86.3% (1562/1809) | 87/110 (6.1% of throws) | 117/134, 165/203 | 7.2, 0.98, 44 | 50.4% | (the row above) |
| set = horizontal, reset = 4 (not the preset) | 73.7% (1044/1416) | 215/364 (25.7% of throws) | 139/195, 63/85 | 6.3, 1.67, 30 | 37.4% | – |
| set = side | 74.6% (1182/1584) | 151/260 (16.4% of throws) | 198/303, 58/78 | 6.7, 1.72, 31 | 36.8% | – |
| set = vertical3 | 74.0% (1215/1641) | 138/257 (15.7% of throws) | 137/203, 62/85 | 7.7, 2.00, 35 | 33.4% | 81.0%, 9.1, 1.73, 45, 36.6% |
| play0 = example | 80.0% (1273/1592) | 92/156 (9.8% of throws) | 205/263, 51/68 | 7.0, 1.41, 39 | 41.6% | 82.4%, 8.1, 1.43, 49, 41.1% |
| break = 0.8 | 75.5% (1146/1518) | 137/230 (15.2% of throws) | 123/189 (curved 62/101), 61/78 (curved 27/32) | 6.7, 1.64, 29 | 37.9% | 80.1%, 8.3, 1.67, 40, 37.5% |
| field = wet | 73.4% (1324/1805) | 85/192 (10.6% of throws) | 134/191, 71/86 | 7.8, 2.08, 42 | 32.4% | 79.7%, 14.8, 3.01, 98, 24.9% |

| Team 0 against team 1 (40 games, `swap=1`) | Games | Goals | Completion | Hucks |
|---|---|---|---|---|
| Weighing against sure, vertical stack (`shots1=sure`) | 31–9 | 258 to 207 | 74.0% / 79.4% | 131/253 / 42/65 |
| Weighing against sure, horizontal stack (`set=horizontal shots1=sure`) | 14–26 | 212 to 253 | 76.2% / 85.8% | 208/331 / 77/99 |
| Weighing against sure, vertical, rain (`field=wet shots1=sure`) | 40–0 | 280 to 104 | 73.4% / 80.0% | 102/199 / 0/0 |
| The dump from 4 against none, vertical (`reset1=off`) | 22–18 | 238 to 237 | 74.8% / 75.5% | 152/255 / 151/260 |
| Elite puller against good (`pull0=elite`) | 25–15 | 242 to 205 | 74.1% / 75.1% | 136/221 / 164/269 |

Read with care: rows where both teams play alike say how a game goes, not which way of playing wins. The
horizontal stack scores on fewer possessions when it weighs long throws (37.1% against 50.4%) and also loses head
to head; the vertical stack scores on about as many either way (38.0% against 36.8%) and wins head to head 31–9,
because a failed long throw leaves the other team a long field.

Throws to a handler (the `resets` line), default game: 87.1% completed (61/70), rated 90.1%, 4.4% of throws; before
the estimate fix, with the count on, 67.2% completed against a rating of 83.2% for a sure team. Horizontal stack,
sure team, the count forced to 4: 68–71% of 825–836 throws to handlers completed, rated 82%; without the count 85%
of 406, rated 87%.

Workshops, 300 possessions, 45 yd out: `setdrill` vertical 34% goals, 81% completion, 3.4 throws (was 34%, 83%,
3.8); horizontal 44%, 76%, 2.3 throws (was 52%, 87%, 3.6; with `shots=sure` now 52%, 87%, 3.6); `playdrill` 53%,
86%, 3.5 (was 57%, 87%, 3.4). Handler workshop, 300 resets, count from 2: vertical 2 on 2 97% caught, at stall 7.2
(with `reset=off` 98%, 7.3); horizontal 2 on 2 98%, 7.3, 163 of them upfield; horizontal 3 on 3 95%, 7.2 (with
`reset=4` 95%, 6.1); vertical3 3 on 3 96%, 7.2.

The inside-out's curve, strong throwers (`break=0.8`, then with `mark=io`, `mark=around`), curved of all
inside-outs: marker on the inside-out 64/151 (20 m+: 36/76), balanced 101/189 (65/106), on the around 155/243
(88/126).

Wind (this replaces the G4i rows below, which were at 60% of the wind and with sure teams):

| Wind (60 games, `swap=1`, unless said) | Completion | Hucks | Per point: throws, turnovers, s | Goals per possession | With the wind (possessions scored; completion; hucks; throws a possession) | Into it |
|---|---|---|---|---|---|---|
| Still air (20 games) | 76.3% (1214/1591) | 146/245 (15.4% of throws) | 6.9, 1.63, 31 | 38.0% | – | – |
| 8 mph along | 73.0% (3737/5118) | 470/841 (16.4% of throws) | 7.5, 2.04, 34 | 32.4% | 33.2% of 1078; 71.1% of throws (rated 70.9%); hucks 234/442; 2.2 throws | 31.5% of 1016; 74.7% of throws (rated 72.4%); hucks 236/399; 2.7 throws |
| 15 mph along | 73.3% (4377/5975) | 531/929 (15.5% of throws) | 8.8, 2.35, 41 | 29.4% | 31.3% of 1210; 68.6% of throws (rated 70.0%); hucks 304/557; 2.1 throws | 27.3% of 1101; 76.7% of throws (rated 73.2%); hucks 227/372; 3.1 throws |
| 22 mph along | 75.6% (4785/6331) | 251/493 (7.8% of throws) | 9.1, 2.23, 46 | 30.6% | 38.2% of 1292; 70.6% of throws (rated 72.5%); hucks 169/332; 2.0 throws | 20.7% of 990; 79.0% of throws (rated 75.8%); hucks 82/161; 3.8 throws |
| 15 mph across (40; the "with" column is across) | 71.2% (2577/3617) | 301/610 (16.9% of throws) | 8.1, 2.33, 36 | 29.6% | 29.6% of 1512; 71.2% of throws (rated 70.8%); hucks 301/610; 2.4 throws | – |
| 15 mph along, both teams `shots=sure` | 81.6% (7743/9491) | 94/150 (1.6% of throws) | 13.7, 2.54, 78 | 27.9% | 35.2% of 1394; 78.5% of throws (rated 85.1%); hucks 91/146; 2.9 throws | 18.5% of 1081; 83.9% of throws (rated 84.5%); hucks 3/4; 5.0 throws |
| 15 mph along, rain (40) | 71.5% (3382/4730) | 312/653 (13.8% of throws) | 10.1, 2.90, 60 | 25.4% | 30.4% of 997; 65.0% of throws (rated 65.5%); hucks 184/384; 1.9 throws | 19.5% of 843; 75.9% of throws (rated 69.9%); hucks 128/269; 3.3 throws |

| Team 0 against team 1 (40 games, `swap=1`) | Games | Goals | Completion | Hucks |
|---|---|---|---|---|
| Weighing against sure, 15 mph (`wind=15 shots1=sure`) | 34–6 | 266 to 174 | 74.5% / 82.0% | 137/260 / 34/44 |
| Weighing against sure, 22 mph | 37–3 | 276 to 173 | 76.0% / 81.0% | 77/148 / 26/43 |
| Elite puller against good, 15 mph (`wind=15 pull0=elite`) | 27–13 | 246 to 209 | 73.3% / 74.3% | 165/297 / 155/273 |

- In 22 mph along the field team 0 won 42 games to 18 with both teams alike: the wind blows the way team 0 attacks
  at the start of every game, so whoever receives first, team 0's first possession is downwind. A setup effect of
  the tool, not of the teams.
- The thrower's rating against what happened, 15 mph: with the wind rated 70.0%, completed 68.6%; into it rated
  73.2%, completed 76.7%.
- Reach of a 30 m/s arm (`tools/windrange.mjs`): 57 m still, 52 / 48 / 44 m into 8 / 15 / 22 mph, 61 / 64 / 67 m
  with it. Effort (still-air reach over reach in the wind): 1.09 / 1.21 / 1.35 into, 0.94 / 0.88 / 0.84 with.

Pulls, `node tools/pulls.mjs 60` (the game's own pull, aimed 2 m into the far end zone, 73 yd away). Jason's
numbers into 15 mph: good 50 yd, very good 60, elite 70. With the aim 100 yd away (`node tools/pulls.mjs 40 100`)
still-air pulls are 61 / 74 / 84 yd.

```
pull length, yd: average (shortest to longest), hang time; 60 pulls each, aimed 73 yd away
Good puller (29 m/s)
  still air       60 (55 to 63)   7.0 s   7 yd off line
  into 8 mph      54 (49 to 58)   6.5 s   6 yd off line
  into 15 mph     50 (43 to 55)   6.6 s   6 yd off line
  into 22 mph     44 (36 to 50)   5.9 s   6 yd off line
  with 8 mph      63 (57 to 68)   6.1 s   6 yd off line
  with 15 mph     67 (59 to 72)   6.0 s   7 yd off line
  with 22 mph     70 (60 to 76)   5.9 s   7 yd off line
  15 mph across   57 (50 to 63)   6.3 s   6 yd off line
Very good puller (36 m/s)
  still air       72 (66 to 77)   8.2 s   8 yd off line
  into 8 mph      66 (59 to 71)   8.4 s   7 yd off line
  into 15 mph     60 (51 to 67)   8.6 s   7 yd off line
  into 22 mph     53 (41 to 61)   8.0 s   7 yd off line
  with 8 mph      71 (64 to 79)   6.9 s   7 yd off line
  with 15 mph     71 (63 to 79)   6.4 s   7 yd off line
  with 22 mph     71 (62 to 80)   6.0 s   7 yd off line
  15 mph across   69 (59 to 77)   8.1 s   7 yd off line
Elite puller (50 m/s)
  still air       76 (69 to 81)   8.5 s   8 yd off line
  into 8 mph      72 (67 to 77)   7.4 s   8 yd off line
  into 15 mph     69 (61 to 76)   7.8 s   9 yd off line
  into 22 mph     63 (51 to 72)   7.8 s   9 yd off line
  with 8 mph      72 (64 to 81)   7.9 s   7 yd off line
  with 15 mph     72 (63 to 80)   7.3 s   7 yd off line
  with 22 mph     73 (61 to 82)   7.2 s   7 yd off line
  15 mph across   71 (60 to 81)   8.9 s   8 yd off line
```

**2026-12-24 (G4i: wind).** `node tools/game.mjs 60 wind=15 winddir=0 swap=1` (`wind=` mph; `winddir=` 0 along the
field the way team 0 attacks first, 90 across; `gust=0` a steady wind; `swap=1` so each team receives first in
half the games). New lines: the thrower's average rating of the throws made, and for possessions going with the
wind, into it and across it: share scored, completion (rating), hucks, throws a possession. When wind went in,
still-air games were unchanged to the digit. The rows below are on the released code (with G4j's handler change).
`node tools/windrange.mjs`: a full throw (30 m/s) goes 78 / 73 / 66 m with 22 / 15 / 8 mph, 57 m in still air,
46 / 35 / 27 m into 8 / 15 / 22 mph (the disc model with the whole wind: 92 / 84 / 71, 57, 37 / 24 / 13).

Both teams throwing only when sure:

| Wind | Completion (rated) | Hucks | Per point: throws, turnovers, s | Goals per possession | With the wind: scored, completion (rated), hucks | Into the wind: scored, completion (rated), hucks |
|---|---|---|---|---|---|---|
| Still air (20 games) | 79.5% (86%) | 36/55 | 9.1, 1.88, 47 | 34.8% | – | – |
| 8 mph along (60) | 79.9% (86.4%) | 74/109 | 11.1, 2.24, 57 | 30.4% | 27.4% of 1044, 77.8% (86.1%), 18/29 | 33.4% of 1091, 81.6% (86.6%), 56/80 |
| 15 mph along (60) | 81.5% (85.5%) | 21/33 | 11.1, 2.05, 62 | 32.3% | 34.7% of 1148, 80.2% (85.1%), 13/23 | 29.6% of 1022, 82.7% (85.8%), 8/10 |
| 22 mph along (60) | 82.5% (84.2%) | 7/9 | 12.8, 2.25, 80 | 30.4% | 34.5% of 1225, 80.8% (83.7%), 7/8 | 25.5% of 1044, 83.9% (84.6%), 0/1 |
| 15 mph across (40) | 82.2% (85.2%) | 11/16 | 13.1, 2.33, 76 | 29.6% | across it: 29.6% of 1553 | – |
| 15 mph along, rain (40, before G4j) | 81.0% (80%) | 0/1 | 22.0, 4.20, 167 | 19.1% | 23.4% of 1275, 81.6% (79.9%), 0/1 | 14.2% of 1115, 80.3% (80.1%), 0/0 |

One team weighing long throws against its short game (40 games a row; the weighing team's numbers first):

| Wind, who weighs | Wins | Goals | With the wind: scored, completion, hucks, throws a possession | Into the wind: scored, completion, hucks, throws a possession | Taken on the weighing (30 m+) |
|---|---|---|---|---|---|
| 15 mph, team 0 | 30–10 | 258–203 | 42.2% of 365, 73.5%, 43/84, 2.0 · other team 36.0% of 314, 80.6%, 4/6, 3.3 | 36.5% of 285, 78.2%, 3/5, 2.9 · other 29.4% of 306, 84.2%, 3/3, 4.5 | 191/279 (28) |
| 15 mph, team 1 | 26–14 | 250–225 | 40.7% of 324, 70.4%, 30/68, 2.0 · other 38.6% of 339, 81.8%, 8/8, 3.0 | 39.6% of 298, 78.2%, 10/12, 2.8 · other 31.6% of 297, 83.4%, 3/3, 4.1 | 190/285 (32) |
| 22 mph, team 0 | 30–10 | 262–194 | 33.3% of 474, 60.2%, 62/142, 1.6 · other 33.0% of 342, 81.4%, 1/4, 3.6 | 34.2% of 304, 78.3%, 0/0, 3.0 · other 20.0% of 406, 83.8%, 1/1, 4.9 | 215/351 (58) |

- Throws sorted by direction and length (8 mph, gusts off, 20 games, before G4j): with the wind 0–8 m 81% completed
  (rated 90%), 8–14 m 82% (87%), 14–22 m 76% (84%), 22–30 m 66% (80%), 30 m+ 54% of 13; into the wind 85% (91%),
  88% (87%), 79% (84%), 76% (80%), 83% of 29. The disc passes the target about 10 cm lower with the wind.
- Gusts off (40 games): 8 mph 80.0%, 11.1 throws, 30.9% scored; 15 mph 81.6%, 9.0 throws, 37.4%. So at these
  speeds most of what wind costs is the steady wind on the flight, not the gusts.
- Pulls (6 a setting): 8 mph, into it 41–48 m from the puller's line, with it 55–61 m; 15 mph, 26–37 m and
  55–64 m; 22 mph, 23–27 m and 52–61 m; 15 mph across, 38–57 m, one of six out of bounds. Still air 50–57 m.
- In the browser: choosing 15 mph in the Wind control saved it, drew the arrow with "Wind 15 mph" on the field,
  and the game carried on; changing "Wind blows" to across mid-game turned the arrow and the numbers table gained
  rows for possessions with, into and across the wind. No errors; no duplicate ids.

**2026-12-24 (G4j: the handler workshop; a throw to a handler not led past the end of their cut).** The lead
change moves games and the set and play drills; the cutting drill and the break drill are untouched (`smoke`,
`batch 40` 87 / 90 / 83, `breakdrill 400` identical). Baselines re-run, 20 games each, still air:

| Setting | Completion | Hucks | Inside-out, around | Per point: throws, turnovers, s | Goals per possession | Was (G4h) |
|---|---|---|---|---|---|---|
| Default (vertical) | 79.5% (1624/2043) | 36/55 | 146/186, 112/157 | 9.1, 1.88, 47 | 34.8% | 80.0%, 9.2, 1.85, 47, 35.1% |
| set = horizontal | 83.2% (1168/1404) | 22/29 | 79/96, 117/136 | 6.8, 1.15, 39 | 46.5% | 82.2%, 7.8, 1.38, 44, 41.9% |
| play0 = example | 82.4% (1476/1792) | 25/35 | 83/115, 110/143 | 8.1, 1.43, 49 | 41.1% | 82.4%, 8.2, 1.45, 50, 40.9% |
| break = 0.8 | 80.1% (1501/1875) | 36/49 | 136/185 (curved 53/69), 173/226 (curved 104/128) | 8.3, 1.67, 40 | 37.5% | 80.0%, 8.2, 1.65, 39, 37.7% |
| set = vertical3 (new preset) | 81.0% (1604/1980) | 35/48 | 158/200, 98/124 | 9.1, 1.73, 45 | 36.6% | – |

The handler workshop, headless: `node tools/setdrill.mjs 300 on=3 count=5 set=horizontal` (`on=2|3`, `count=`,
`reset=6` for the thrower taking an open reset from that count). 300 resets a row, the count from 5, the disc
45 yd out in the middle unless said:

| Set, size | Caught | Let go at stall (8 or later) | Blocked, dropped, thrown away | Upfield / to the break side / to the open side / straight back | Options thrown to |
|---|---|---|---|---|---|
| Vertical, 2 on 2 | 97% (291) | 8.2 (256) | 3, 6, 0 | 3 / 0 / 288 / 0 | up the line 81%, back 19% |
| Vertical, 2 on 2, reset from 6 | 94% (282) | 8.2 (240) | 12, 6, 0 | 1 / 0 / 281 / 0 | up the line 242 (93% caught), back 58 (all caught) |
| Horizontal, 2 on 2 | 89% (267) | 7.9 (97) | 22, 10, 1 | 41 / 0 / 226 / 0 | up the line 216 (96%), back 66 (62%) |
| Horizontal, 3 on 3 | 86% (257) | 7.9 (99) | 23, 16, 4 | 22 / 0 / 235 / 0 | open handler: up the line 249 (91%), back 38 (50%); break handler 0 |
| Horizontal, 3 on 3, reset from 6 | 83% (248) | 7.8 (74) | 26, 26, 0 | 22 / 0 / 226 / 0 | up the line 224 (87%), back 66 (65%); break handler 0 |
| Vertical, three handlers, 3 on 3 | 84% (252) | 8.0 (208) | 29, 15, 0 | 15 / 20 / 217 / 0 | – |
| Vertical, three handlers, reset from 6 | 80% (239) | 8.0 (178) | 39, 21, 0 | 12 / 15 / 212 / 0 | reset up the line 250 (85%); break handler up the line 35 (51%), swing 0 |
| Horizontal, 3 on 3, marker on the around | 86% (258) | 7.9 (95) | 21, 21, 0 | 21 / 0 / 237 / 0 | – |
| Horizontal, 3 on 3, disc on the open sideline | 95% (285) | 8.2 (285) | 1, 10, 3 | 8 / 45 / 0 / 232 | – |
| Horizontal, 3 on 3, disc on the break sideline | 80% (239) | 8.0 (110) | 41, 20, 0 | 26 / 0 / 203 / 10 | – |

- Before the lead change, horizontal 2 on 2 with the reset from 6: 65% caught, 67 thrown away (the back cut
  thrown to 255 times, 71% caught); 3 on 3: 77%, 22 thrown away. After: 89% and 1; 83% and 0.
- The set drill, all seven: `setdrill 300` is now goals 34%, completion 83%, 3.8 throws, 34 yd (an out-of-bounds
  catch was being counted as a goal as well as a turnover: 35% before; the lead change itself did not move this
  row). With the lead change: `setdrill 300 set=horizontal` goals 52%, completion 87%, 3.6 throws, 41 yd;
  `playdrill 300` goals 57%, completion 87%, 3.4 throws (58%, 88%, 3.5 before). `field=wet`, 20 games: 79.7%
  (2547/3194), 14.8 throws, 3.01 turnovers and 98 s a point, 24.9% of possessions scored (79.6%, 16.4, 3.36, 109 s).
- In the browser: "On the field" 3 on 3 with the count from 5 put three attackers and three defenders on the
  field, the count showing from 5, the reset rows filling and "Reset at stall …" lines in the log; the horizontal
  preset with "from stall 6" ran 13 possessions with no error. No duplicate ids.

**2026-12-24 (G4h: the inside-out thrown curved, long throws weighed against the short game).** Every row with
average throwers and teams that throw "only when sure" is unchanged to the digit (default 1647/2060, horizontal,
one team with the example play, rain 2883/3623; set drill, play drill; `smoke`, `batch 40` 87 / 90 / 83). New keys:
`shots=chain` (`shots0=` / `shots1=`), `swap=1` (team 1 receives first in every other game). New lines: break
throws of 20 m and more; each team's short game; throws taken on the weighing.

Curved inside-outs, 20 games each (these replace the G4g rows for good throwers):

| Setting | Completion | Inside-out (of them curved) | Around (of them curved) | Of 20 m+: inside-out (curved), around (curved) | Hucks | Per point: throws, turnovers, s |
|---|---|---|---|---|---|---|
| break = 0.8 | 80.0% (1451/1814) | 137/186 (54/70) | 165/211 (104/126) | 23/30 (10/15), 36/42 (19/21) | 36/48 | 8.2, 1.65, 39 |
| break = 0.8, mark = around | 81.3% (1430/1759) | 219/279 (115/154) | 97/121 (45/56) | 42/55 (24/33), 24/33 (11/14) | 27/42 | 7.6, 1.43, 36 |
| break = 0.8, mark = io | 79.5% (1469/1848) | 79/102 (25/28) | 267/324 (153/179) | 13/15 (6/7), 80/97 (47/53) | 48/63 | 8.2, 1.68, 40 |
| break = 1, markskill = 0.8 | 80.4% (1416/1762) | 108/139 (44/57) | 156/198 (100/123) | 22/34 (10/16), 54/73 (33/43) | 52/66 | 7.8, 1.54, 37 |
| break = 1, mark = around | 80.1% (1391/1736) | 202/259 (153/197) | 106/144 (64/86) | 58/75 (42/55), 33/53 (23/37) | 58/76 | 7.5, 1.50, 35 |

- Share of inside-outs thrown curved by strong throwers: 27% against a marker on the inside-out, 38% balanced, 55%
  against a marker on the around; of those 20 m and longer, 50% and 60%. Curved ones completed 77% (54/70) against
  72% for the flat ones in the default row: not a difference at this sample.
- Before the rule changed (curve only if it is 3 points likelier), with the longer curve already in: 7 of 198,
  none of the 35 long ones. The straight and curved ratings of each long inside-out, printed side by side,
  differed only in accuracy: the defenders' share was the same.
- What the flight allows, measured (`aimedFlight`, tilts to 37°, lift to 0.1 rad, the lesser of the two spins):
  firm pass 5–6° at 8 m, 7–11° at 12–16 m, 9–12° at 20 m, 12–13° at 25 m, 11–15° at 30 m, 16° at 35 m; floated
  (1.4 × the firm time) 10–15° at 8 m, 14–18° from 12 m. The bow at the middle against a parabola's: 0.7 at
  8–16 m, 0.78 at 20 m, 0.85 at 25 m, 0.93 at 30 m. The same release errors (speed 3%, heading 1.5°, tilt 4°,
  elevation 1°) move a throw bent 12° no more than a flat one: 0.19–0.21 m against 0.22 at 12 m, 0.34 against
  0.41 at 20 m, 0.52 against 0.64 at 30 m. A "flat" firm pass of 16–25 m already leaves 5° off its line.

Long throws weighed against the short game, 40 games a row, the weighing team receiving first in half
(`shots0=chain swap=1`, and `shots1=chain swap=1`):

| Weather, who weighs | Wins (weighing – sure) | Goals | Completion (weighing / sure) | Hucks completed/thrown (weighing / sure) | Taken on the weighing (30 m+) | Per point: throws, turnovers, s |
|---|---|---|---|---|---|---|
| Dry, team 0 | 27–13 | 243–203 | 74.4% / 79.1% | 132/209, 44/63 | 240/351 (91) | 7.8, 1.79, 37 |
| Dry, team 1 | 21–19 | 228–211 | 75.1% / 80.8% | 109/190, 26/42 | 220/327 (70) | 8.0, 1.74, 39 |
| Rain, team 0 | 33–7 | 268–160 | 70.9% / 80.0% | 84/177, 0/1 | 304/504 (115) | 11.1, 2.59, 68 |
| Rain, team 1 | 33–7 | 262–158 | 69.3% / 80.0% | 90/202, 1/3 | 313/515 (119) | 11.4, 2.71, 70 |

- The weighing team wins 48 of 80 dry and 66 of 80 in rain, with a lower completion rate both times.
- The short game it measures: dry 82.9% and 6.9 m a completed pass (both teams sure), in rain 79.7% and 6.4 m.
  So the rule asks about the same of a long throw in both (a 30 m gain: 44% dry, 35% in rain); the sure team's
  75% is what rain takes away.
- Rain with both teams sure, for reference (unchanged): 16.4 throws, 3.36 turnovers and 109 s a point.

**2026-12-23 (G4g: the inside-out's curve, rain on the disc).** Every row below without rain and without
throwers above average at breaking the mark is unchanged to the digit (default 1647/2060, horizontal 1511/1838,
one team with the example 1434/1740; set drill, play drill; `smoke`, `batch 40` 87 / 90 / 83). These three rows
replace theirs in the G4f table:

| Setting | Completion | Break throws: inside-out (of them curved), around (of them curved), share | Hucks | Offense scores the point (clean) | Per point: throws, turnovers, s | Goal per possession | Turnovers: block, hand block, drop, throwaway, out |
|---|---|---|---|---|---|---|---|
| break = 0.8 | 80.8% (1376/1703) | 149/180 (6/8), 153/193 (82/97), 21.9% | 42/56, 3.3% | 58.2% (34.9%) | 7.3, 1.41, 36 | 41.5% | 150, 23, 87, 56, 11 |
| break = 1, markskill = 0.8 | 78.2% (1457/1864) | 120/159 (3/4), 164/211 (110/138), 19.8% | 40/65, 3.5% | 60.6% (32.4%) | 8.6, 1.88, 41 | 34.7% | 194, 50, 102, 57, 4 |
| field = wet (now rain: wet field and wet disc) | 79.6% (2883/3623) | 197/270, 203/254, 14.5% | 0/2, 0.1% | 55.2% (17.2%) | 16.4, 3.36, 109 | 22.9% | 245, 34, 329, 131, 4 |

- The curved inside-out is rare: 8 of 180 inside-outs by strong throwers, 4 of 159 by elite ones against strong
  markers (9 of 160 against average ones). Too few to say whether they are completed more often. The other
  numbers in those two rows moved because one different throw changes the rest of a seeded game, not because of
  the curve: 20 games is one sample (7.3 throws a point here against 8.4 in the G4f run of the same setting).
- Rain against the wet field alone (the G4f row: 77.4%, 10.7 throws, 2.42 turnovers, 57 s a point, drops 173):
  completion per throw is no lower (79.6%), because the thrower knows the disc is wet and takes shorter throws;
  there are half as many again of them (16.4 a point), drops double (329), turnovers a point go to 3.36 and a
  point lasts 109 s. Hucks are gone (2 in 20 games). With strong throwers (`break=0.8`) the same rain gave 81.2%,
  12.5 throws, 2.35 turnovers and 76 s a point, so the spread between runs is wide.
- **This is not how teams play in rain** (they throw long and play defense). The thrower's rule takes a throw
  early in the count only if it is rated at least 75%; it does not reason that fifteen short passes in a row will
  not all be caught. See GAME-PLAN, weak spots (G4g).

Break drill, 2026-12-23 (G4g): every row of the G4f tables below is unchanged (average against average; the skill
grid; strong against strong; covered). Curved inside-outs in 400 reps a row: none, except 3 (all completed, 12°)
for an elite thrower with the cutter covered and the marker on the around then the inside-out from stall 2. With
the cutter not covered nothing is in the way downfield, so the curve never pays.

New column, the stall count when the thrower decides to throw (Jason, 2026-12-23: higher than 80% is fine
"especially if most come late in the stall"). **They do not come late.** 400 reps, how many before 2, from 2 to 4,
from 4 to 6, from 6 on, and the mean:

| Marker, thrower; mark | < 2 | 2–4 | 4–6 | 6+ | Mean |
|---|---|---|---|---|---|
| Average, average; inside-out then around from 4 (the 84% row) | 41 | 359 | 0 | 0 | 2.9 |
| Average, average; balanced | 312 | 88 | 0 | 0 | 1.8 |
| Average, average; take away the inside-out | 43 | 357 | 0 | 0 | 2.8 |
| Average, average, cutter covered; inside-out then around from 4 | 26 | 374 | 0 | 0 | 2.9 |
| Strong marker, average thrower; inside-out then around from 4 (74%) | 0 | 388 | 5 | 7 | 3.5 |
| Elite marker, average thrower; the same (43%) | 0 | 214 | 15 | 171 | 5.9 |
| Strong marker, weak thrower; the same (54%) | 0 | 217 | 6 | 177 | 5.9 |
| Elite marker, elite thrower; the same (90%) | 9 | 391 | 0 | 0 | 2.9 |

The cutter gets to the spot at about stall 1.5 to 2 and an average thrower has an 80% look within a second of
that; the marker's change at stall 4 comes after nearly every throw. Only against a strong or elite marker does
an average thrower have to wait into the high counts.

**Baselines, 2026-12-23 (G4f: the game's own running, the curved around, the read of a marker running in).** Every
number on the game pages moved; these replace the tables below, which are kept as the record of what was there
before. The drill is untouched: `smoke` the same outcomes, `batch 40` 87% / 90% / 83%. 20 games a row, stuck 0.

| Setting | Completion | Break throws: inside-out, around (of them curved), share of throws | Hucks: completed/thrown, share | Offense scores the point (clean) | Per point: throws, turnovers, s | Goal per possession | Counters a point | Turnovers: block, hand block, drop, throwaway, out |
|---|---|---|---|---|---|---|---|---|
| default | 80.0% (1647/2060) | 135/183, 105/144 (0/0), 15.9% | 36/56, 2.7% | 62.5% (36.2%) | 9.2, 1.85, 47 | 35.1% | 0.8 | 179, 44, 119, 67, 5 |
| break = 0.2 | 80.3% (1434/1786) | 86/114, 77/98 (0/0), 11.9% | 42/52, 2.9% | 54.9% (33.8%) | 8.4, 1.65, 46 | 37.7% | | 151, 48, 92, 56, 5 |
| break = 0.8 | 79.7% (1593/1998) | 166/213, 196/246 (116/134), 23.0% | 37/50, 2.5% | 59.2% (33.2%) | 8.4, 1.70, 40 | 37.0% | | 194, 29, 105, 70, 7 |
| break = 1, markskill = 0.8 | 79.7% (1488/1867) | 96/125, 171/221 (112/138), 18.5% | 46/65, 3.5% | 58.8% (37.2%) | 8.3, 1.68, 39 | 37.4% | | 181, 43, 101, 52, 2 |
| markskill = 0.8 | 80.5% (1634/2029) | 61/82, 93/104 (0/0), 9.2% | 41/53, 2.6% | 52.7% (30.9%) | 9.2, 1.80, 48 | 35.7% | | 169, 49, 126, 48, 4 |
| set = horizontal | 82.2% (1511/1838) | 110/140, 126/162 (0/0), 16.4% | 27/51, 2.8% | 44.3% (26.6%) | 7.8, 1.38, 44 | 41.9% | 5.5 | 157, 25, 97, 46, 3 |
| start = brick | 80.5% (1855/2303) | 184/258, 179/231 (0/0), 21.2% | 16/33, 1.4% | 56.1% (26.3%) | 10.1, 1.96, 48 | 33.7% | | 199, 43, 137, 62, 7 |
| field = wet | 77.4% (1844/2381) | 166/216, 122/170 (0/0), 16.2% | 10/13, 0.5% | 55.6% (26.9%) | 10.7, 2.42, 57 | 29.3% | 1.1 | 219, 30, 173, 115, 2 |
| play0 = example (team 0 only) | 82.4% (85.3%, 79.0%), wins 15–5 | 88/124, 117/150, 15.7% | 25/34, 2.0% | 55.9% (32.4%) | 8.2, 1.45, 50 | 40.9% | | plays 1.2 a point, lined up 99.2%, passes on the play 235/256 |
| play = example (both) | 85.0% (85.1%, 84.9%), wins 10–10 | 127/176, 133/167, 18.3% | 7/10, 0.5% | 55.1% (35.6%) | 8.3, 1.25, 56 | 44.5% | | plays 2.1 a point, lined up 98.8%, passes on the play 459/510 |

What moved, against the tables below, and why:
- The default hardly moved (79.1% → 80.0%, 1.99 → 1.85 turnovers a point): cutters turn sharper, but so does
  everyone going for a disc, and a defender was already sharing their grip.
- Curved arounds are completed more often than straight ones by the same throwers: 116/134 (87%) against 80/112
  (71%) for strong throwers; 112/138 (81%) against 59/83 (71%) for elite throwers against strong markers. (Before
  the read of a running marker was fixed, curved ones were 65%: the thrower was throwing into a marker still
  arriving.)
- A set play is worth less than it was against a plain set (one team with the example: 15–5, was 18–2), because
  the plain set's cuts got better.
- Wet: fewer completions, more turnovers (2.42 a point against 1.85), longer points, and almost no hucks (13
  against 56), more drops (173 against 119) and throwaways (115 against 67). Why the hucks go has not been
  looked into; my guess is that a deep cut needs the sharp turn to get clear.

`node tools/turns.mjs [wet]`: a runner comes 12 m into a corner, turns, runs 12 m out. The cost is the time lost
against running the same distance straight. "Before" = the rule the cuts used until 2026-12-23.

| Turn, from a sprint | Before: cost, slowest speed | Now, dry | Now, wet |
|---|---|---|---|
| 30° | 0.10 s, 7.2 m/s | 0.05 s, 7.7 m/s | 0.05 s, 7.7 m/s |
| 45° | 0.30 s, 5.9 m/s | 0.10 s, 7.3 m/s | 0.30 s, 6.3 m/s |
| 60° | 0.70 s, 4.1 m/s | 0.35 s, 5.6 m/s | 0.70 s, 4.6 m/s |
| 90° | 1.70 s, stopped | 0.80 s, 3.3 m/s | 1.25 s, 2.7 m/s |
| 135° | 1.95 s, stopped | 1.20 s, 1.2 m/s | 1.70 s, 1.0 m/s |
| 180° | 2.05 s, stopped | 1.30 s, stopped | 1.80 s, stopped |

Before, the runner also carried 2.6 m past the corner on any turn of 90° or more; now they stay within 0.8 m of
the path. At four steps a second the costs are roughly: under half a step for 45°, three steps for 90°, five for
a reversal.

What a tilted release bends a pass in the disc model (measured 2026-12-23; degrees the line it leaves on is off
the straight one, tilt 30°): firm passes of 6 to 16 m, 5–7°; floated ones (1.3 × the firm flight time), 8–14°.
At 30° of tilt the disc arrives 0.3 to 0.7 m lower, so a curved throw is given a little more height.

Baselines, 2026-12-22 (G4: the playbook), 20 games a row, both teams the same, everything not named the default
(vertical stack with counters, pull, balanced mark, level stance, forehand force, average skills). All: stuck 0.
The default moved from the G3b row below (78.5%, 55.2%) because the vertical stack now prefers the under cut and
counters; with `counters=0` it is close to it.

| Setting | Completion | Break throws: inside-out, around, share of throws | Hucks: completed/thrown, share | Offense scores the point (clean) | Per point: throws, turnovers, s | Counters a point | Turnovers: block, hand block, drop, throwaway, out |
|---|---|---|---|---|---|---|---|
| default | 79.1% (1727/2184) | 141/194, 96/144, 15.5% | 36/47, 2.2% | 61.3% (30.4%) | 9.5, 1.99, 47 | 0.9 | 207, 51, 133, 59, 7 |
| counters = 0 | 78.7% (1740/2210) | 175/223, 103/160, 17.3% | 38/54, 2.4% | 54.2% (27.6%) | 9.8, 2.09, 50 | 0 | 197, 66, 138, 67, 3 |
| go = 1 | 80.4% (1621/2017) | 148/191, 109/133, 16.1% | 30/39, 1.9% | 57.0% (37.3%) | 8.8, 1.74, 45 | 0.8 | 184, 45, 117, 49, 1 |
| set = horizontal | 84.1% (1257/1495) | 76/86, 161/199, 19.1% | 42/57, 3.8% | 44.1% (27.5%) | 7.1, 1.14, 39 | 3.9 | 86, 34, 91, 29, 0 |
| set = side | 80.5% (1643/2040) | 154/190, 132/179, 18.1% | 21/34, 1.7% | 50.4% (28.1%) | 9.1, 1.77, 49 | 0.9 | 188, 49, 119, 41, 0 |
| set0 = horizontal (against vertical) | 82.0% (1594/1944) | 131/151, 167/232, 19.7% | 52/71, 3.7% | 57.3% (34.5%) | 8.4, 1.52, 44 | 3.1 | 138, 57, 110, 45, 3 |
| stance = under | 75.6% (1399/1850) | 82/128, 93/143, 14.6% | 57/85, 4.6% | 53.3% (26.9%) | 8.7, 2.13, 48 | 1.3 | 214, 53, 109, 73, 2 |
| stance = deep | 79.8% (2280/2858) | 185/235, 121/177, 14.4% | 10/12, 0.4% | 48.7% (18.6%) | 12.6, 2.57, 54 | 1.4 | 234, 68, 190, 81, 7 |

Still emerging: covering under sends 4.6% of throws deep, covering deep 0.4% and 12.6 throws a point.
With `go=1`, 35 of 1542 throw-and-go runs were thrown to (2.3%), 30 completed.

Set plays in the game, 2026-12-23 (G4d), 20 games a row, the example play, everything else the default. With no
play set the default row above is unchanged (79.1%, 1727/2184: checked). All: stuck 0.

| Setting | Completion (team 0, team 1) | Wins | Offense scores the point (clean) | Per point: throws, turnovers, s | Goal per possession | Plays run a point, lined up in time | Passes while a play is on |
|---|---|---|---|---|---|---|---|
| no play (the default row) | 79.1% | 9–11 | 61.3% (30.4%) | 9.5, 1.99, 47 | 33.5% | – | – |
| play = example (both teams, every dead disc) | 84.2% (83.1%, 85.2%) | 8–12 | 57.0% (38.0%) | 8.5, 1.35, 58 | 42.5% | 2.3, 96.1% | 520/566 (91.9%) |
| play0 = example (team 0 only) | 81.8% (84.7%, 78.6%) | 18–2 | 57.8% (32.2%) | 9.4, 1.71, 56 | 36.9% | 1.4, 98.0% | 295/314 (93.9%) |
| play = example, playon = pull | 80.7% (81.8%, 79.5%) | 10–10 | 65.5% (37.1%) | 10.1, 1.94, 56 | 34.0% | 1.0, 95.7% | 232/266 (87.2%) |
| play0 = a line-up only (vertical stack, 2 s, no moves): the control | 80.4% (81.0%, 79.7%) | 9–11 | 49.8% (27.3%) | 10.4, 2.04, 61 | 32.9% | 1.5, 96.8% | 6/13 |
| start = brick, no play | 80.7% (1796/2225) | 10–10 | 47.9% (23.0%) | 10.4, 2.01, 49 | 33.2% | – | – |
| start = brick, play0 = example | 82.1% (1849/2251) | 12–8 | 51.8% (25.4%) | 10.0, 1.79, 54 | 35.8% | 1.4, 99.7% | 304/323 (94.1%) |

Since G4e (later the same day) a turnover within 20 yd of the goal line uses only the goal-line play. The rows
above are from before that; `play0=example goalplay0=example` reproduces the team-0-only row exactly (checked).
With no goal-line play, 20 games:

| Setting | Completion (team 0, team 1) | Wins | Offense scores the point (clean) | Per point: throws, turnovers, s | Goal per possession | Plays run a point, lined up in time | Passes while a play is on |
|---|---|---|---|---|---|---|---|
| play = example (both teams) | 84.3% (82.8%, 85.9%) | 5–15 | 60.9% (39.1%) | 8.9, 1.41, 59 | 41.4% | 2.3, 95.9% | 515/561 (91.8%) |
| play0 = example (team 0 only) | 81.8% (84.8%, 78.1%) | 18–2 | 59.4% (33.8%) | 9.3, 1.70, 55 | 37.0% | 1.3, 97.2% | 279/297 (93.9%) |
| play = example, playon = pull | 80.7% (81.8%, 79.5%) | 10–10 | 65.5% (37.1%) | 10.1, 1.94, 56 | 34.0% | 1.0, 95.7% | 232/266 (87.2%) |

The control row is why the 18–2 is put down to the play and not to taking time to line up. "Offense scores the
point" falls when both teams have the play off turnovers, because the defense scores off its turnovers more too.

**Set workshop, 2026-12-23 (G4f)**, 300 possessions, replacing the table below: vertical 35% goals, 83% completed
(3.8 throws, 19 s, 34 yd, 0.2 counters); horizontal 56%, 88% (3.8, 21, 41, 4.7 counters); side 63%, 87% (2.9, 17,
48, 0.2). Before: 30% / 82%, 48% / 83% (2.3 counters).

`node tools/setdrill.mjs [possessions] [set= counters= go= out= across= stance= force= mark=]` is the set workshop
headless (seed 500): one possession from a start, over and over. Baselines, 2026-12-22, 300 possessions:

| Set, start | Goals | Completion | Throws, s, yards a possession | Counters a possession |
|---|---|---|---|---|
| vertical, 45 yd out | 30% | 82% | 3.8, 19, 33 | 0.1 |
| horizontal, 45 yd out | 48% | 83% | 3.1, 17, 39 | 2.3 |
| side, 45 yd out | 59% | 88% | 3.3, 18, 45 | 0.3 |
| vertical, go = 1 | 23% | 80% | 3.8, 19, 31 | 0.1 |
| vertical, counters = 0 | 29% | 82% | 3.9, 19, 34 | 0 |
| vertical, 15 yd out | 64% | 82% | 2.0, 11, 19 | 0.1 |
| horizontal, 15 yd out | 81% | 89% | 1.7, 10, 20 | 0.6 |

`node tools/playdrill.mjs [possessions] [play=example|none|file.json looks=7:4,3@5 first=7 until=4 length= base= out= across= stance= force= mark=]`
is the play workshop headless (seed 500): one possession that starts with a set play, then the base set.
`looks=` is the list in order: `n:until` (to player n when open, until that time), `n@time` (thrown at that time),
`from>n...` for a look by another player; `first=7 until=4` is the same as `looks=7:4`. A "when open" look moves
on when covered unless it ends in `!` (`7:4!`).
**Play workshop, 2026-12-23 (G4f)**, 300 possessions, replacing the tables below:

| Play, looks | Goals | Completion | The looks: thrown, completed, left the hand; moved on |
|---|---|---|---|
| example, no looks | 58% | 88% | – (was 23%: the scripted cuts no longer slide past their turns) |
| example, `7:4` | 59% | 88% | 299, 290 (97%), 3.35 s (was 48%, 3.85 s) |
| example, `3:3,7:5` | 56% | 87% | deep: 0 thrown, not left; under: 297, 283 (95%), 3.35 s |
| example, `7@3.5` | 45% | 87% | 291, 285 (98%), 3.50 s (was 53%) |
| example, `7:3,5:5,2:6` | 47% | 88% | none thrown; the second left 299 times, at 4.15 s |
| a line-up only (`play=none`) | 29% | 83% | – (was 34%) |
| a line-up only, 15 yd out | 76% | 89% | – |

The example with no looks is now well ahead of no play at all (58% against 29%); before G4f it was behind (23%
against 34%). The deep look in `3:3,7:5` is no longer left early (0 times; it was 299): not looked into. The timed throw at 3.5 s is now worse than "when open", because the under cut is open at 3.35 s.

Baselines, 2026-12-22, 300 possessions, the example play (front of the stack deep, back of the stack under):

| Play, start | Goals | Completion | Throws, s, yards a possession | Ended on the play: turnovers | Player 7 during the play: thrown to, completed |
|---|---|---|---|---|---|
| example, 45 yd out | 23% | 80% | 3.8, 21, 27 | 8% | 296, 273 (92%) |
| example, thrower waits for 7 until 4 s | 48% | 86% | 3.7, 18, 44 | 3% | 298, 290 (97%) |
| example, thrower waits for 3 until 5 s | 40% | 85% | 4.0, 20, 41 | 0% | 0 |
| none (lined up in the vertical stack, the set from 2 s) | 34% | 84% | 4.1, 21, 36 | 0% | 0 |
| example, waits for 7 until 4 s, 30 yd out | 73% | 90% | 2.7, 13, 32 | 6% | 299, 282 (94%) |

Player 3 (the deep cut) was not thrown to during the play in any row.

The five rows above were identical after the play machinery moved into `game.js` (2026-12-23, G4d). Looks, the same
day, 300 possessions, the example from 45 yd out:

| Looks | Goals | Completion | Ended on the play: turnovers | The look: thrown, completed, left the hand (middle) |
|---|---|---|---|---|
| `7:4` (when open until 4 s) | 48% | 86% | 3% | 298, 290 (97%), 3.85 s |
| `7:4,3@5` | 48% | 86% | 3% | first as above; the second never came up (the first was thrown) |
| `7@3.5` (thrown at 3.5 s) | 53% | 86% | 4% | 300, 287 (96%), 3.50 s |
| `7@3` (200 possessions, from the page) | 10% | 41% | 81% | 200, 40 (20%), 3.0 s |
| `3@2.5` (the deep cut, thrown at 2.5 s) | 26% | 79% | 38% | 297, 196 (66%), 2.55 s |
| `7@3.5,7>5:6` (then player 7 to 5 when open) | 51% | 85% | 4% | 299, 286 (96%), 3.50 s; the second 0 thrown |
| `7:3,5:5,2:6` | 41% | 85% | 0% | none of the three thrown |

Since G4e (later the same day) a "when open" look moves on when covered, unless switched off. The `7:4` and
`7@3.5` rows are unchanged (298 thrown and none left; a timed throw has no switch). Rows that moved or are new:

| Looks, defense | Goals | Completion | The looks: thrown, completed, left the hand; moved on (covered) |
|---|---|---|---|
| `3:3,7:5` | 51% | 86% | deep: 0 thrown, left 299 times, at about 2.4 s; under: 299, 291 (97%), 3.85 s |
| `3:3!,7:5` (the deep look kept to its time) | 51% | 86% | the same: the under cut is not on before 3 s |
| `3:3,7:5`, stance = deep | 41% | 84% | deep: left 299 times, at about 2.35 s; under: 299, 290 (97%), 3.90 s |
| `7:3,5:5,2:6` | 38% | 84% | none thrown; the second left 265 times (was 41% with fixed windows) |
| `7:4,3:6`, stance = under | 40% | 83% | none thrown, none left (the under cut's chance is still climbing at 4 s) |
| no looks, stance = under | 24% | 77% | – |
| a line-up only (`play=none`), 15 yd out | 77% | 90% | – |

Earlier baselines, 2026-12-22 (G3b: unsettled throws, marking skill over a wider range, marking plans). The default and
the three markskill rows are from after the fake-reading change, the others from just before it (a different run
of random numbers; expect them to sit 1–2 points lower now). 20 games for the first row, 12 for the rest; everything not named is the default (pull, balanced mark, level stance, forehand force,
average skills).

| Setting | Completion | Break throws: inside-out, around (completed/thrown), share of throws | Hucks: completed, share | Offense scores the point | Per point: throws, turnovers, s | Hand blocks / all turnovers |
|---|---|---|---|---|---|---|
| default | 78.5% (1560/1986) | 131/182, 89/128, 15.6% | 60.7%, 2.8% | 55.2% | 8.9, 1.92, 46 | 47/428 |
| mark = around | 82.0% | 159/195, 35/40, 21.0% | 76.9%, 3.5% | 58.5% | 7.6, 1.37, 39 | 19/201 |
| mark = io | 80.8% | 31/38, 119/148, 16.4% | 69.6%, 2.0% | 61.9% | 8.5, 1.62, 46 | 24/217 |
| mark = shift | 80.3% | 85/105, 117/155, 19.4% | 64.3%, 2.1% | 59.2% | 9.4, 1.86, 50 | 26/264 |
| mark = io then = around at = 4 | 81.2% | 88/112, 62/82, 18.5% | 61.5%, 2.5% | 53.1% | 8.1, 1.52, 43 | 30/197 |
| markskill = 0.2 | 82.7% | 120/146, 69/90, 21.1% | 74.3%, 3.1% | 62.6% | 8.1, 1.40, 41 | 9/194 |
| markskill = 0.8 | 78.7% | 40/55, 41/66, 9.8% | 66.7%, 2.7% | 56.5% | 8.9, 1.91, 49 | 43/264 |
| markskill = 1 | 78.9% | 25/41, 37/60, 7.1% | 61.5%, 2.7% | 57.2% | 10.3, 2.18, 56 | 76/301 |
| break = 0.2 | 80.2% | 65/86, 50/78, 12.4% | 69.7%, 2.5% | 54.3% | 10.4, 2.06, 55 | 29/262 |
| break = 0.8 | 79.8% | 105/137, 69/103, 22.3% | 73.1%, 2.4% | 59.3% | 8.0, 1.62, 41 | 27/219 |
| start = brick | 79.9% | 131/176, 95/132, 19.6% | 66.7%, 1.3% | 50.7% | 11.1, 2.23, 53 | 35/316 |
| stance = under | 72.0% | 68/110, 44/63, 16.8% | 67.3%, 5.0% | 50.4% | 7.5, 2.12, 44 | 33/290 |
| stance = deep | 78.3% | 104/126, 56/85, 12.8% | 100%, 0.4% | 43.9% | 11.9, 2.58, 50 | 62/358 |

Against G3 (default then: 83.2%, breaks 18.0% of throws, 7.6 throws and 1.28 turnovers a point, hand blocks 27/305):
completion is down 3 points, hand blocks doubled, drops up from 83 to 121. Under stance fell from 76.4% to 72.0%,
deep from 83.3% to 78.3%. Marking skill now moves the share of throws that are breaks (21.1 / 15.6 / 9.8 / 7.1% for
weak / average / strong / elite) more than completion (82.7 / 78.5 / 78.7 / 78.9%): against a better mark the
thrower stops trying them. The thrower's estimate against results was not re-run
for G3b.

No stuck plays in any run; longest gap between events 15.7 s. About 0.1–0.2 ms a step.

What to look for after a change:
- The stance should decide the break: `mark=around` mostly inside-out, `mark=io` almost all around.
- Under stance: about twice the hucks of level; deep stance: about a third.
- Stronger marking: fewer breaks completed, more turnovers a point.

Pulls (136 in 12 games): 7.2 s in the air, 57 m, 1 out of bounds, 132 caught, 3 landed, 1 dropped; caught 15 yd
from the goal line on average; the marker arrives about 1.0 s after the catch.

Thrower's estimate against results, G3 (643 throws): 87% expected, 84% actual. Rated 90%+: 86%; 80–90%: 83%;
60–80%: 81%. A little overconfident at the top since the pivot went in. G2, for reference (1000 throws): 82%
expected, 83% actual; rated 90%+: 89%; 80–90%: 81%; 60–80%: 83%. By what the receiver was doing: under cut 79% expected / 87% actual; deep cut 82 / 79;
clearing 82 / 81; standing or jogging in the stack 84 / 79; reset 93 / 88.

Between-run noise: 12 games is about 140 points; "offense scores the point" moves ±6 points between seeds and the
two teams in one run differ by as much, so compare completion and the break split, not holds, at this sample size.

Checked by hand in the browser (2026-12-22): desktop pane and 375×812 phone; the pull, the fan at the thrower in
follow and whole-field views, mark stance changed mid-game, a game at 8×, the link from the drill; no console errors.

G2 baselines (2026-12-22, mark as a body that stands still, before the pivot), for reference:

| Setting | Completion | Break throws: inside-out, around (completed/thrown), share of throws | Hucks: completed, share | Offense scores the point | Per point: throws, turnovers, s | Hand blocks / all turnovers |
|---|---|---|---|---|---|---|
| default | 82.0% (1461/1782) | 118/150, 76/104, 14.3% | 64.5%, 4.3% | 53.1% | 7.9, 1.43, 47 | 27/324 |
| mark = around | 82.3% | 154/197, 38/57, 23.2% | 66.7%, 4.4% | 60.7% | 7.8, 1.39, 42 | 19/195 |
| mark = io | 81.8% | 4/6, 106/148, 14.1% | 63.6%, 4.0% | 61.0% | 8.0, 1.46, 49 | 23/199 |
| mark = shift | 81.6% | 48/55, 102/138, 18.6% | 61.0%, 3.9% | 59.0% | 7.8, 1.43, 45 | 32/191 |
| markskill = 0.8 | 79.3% | 40/67, 71/113, 13.5% | 55.8%, 3.9% | 51.8% | 9.5, 1.97, 59 | 57/278 |
| break = 0.8 | 80.7% | 78/107, 62/81, 17.8% | 73.9%, 4.4% | 62.2% | 7.8, 1.52, 44 | 17/205 |
| start = brick | 84.4% | 129/162, 74/95, 18.8% | 63.3%, 2.2% | 64.3% | 9.6, 1.49, 53 | 19/213 |
| stance = under | 77.0% | 59/99, 43/65, 15.1% | 70.5%, 7.2% | 69.3% | 7.3, 1.68, 46 | 20/252 |
| stance = deep | 83.6% | 78/101, 42/62, 12.2% | 73.7%, 1.4% | 58.6% | 10.0, 1.65, 50 | 21/219 |

G1 baseline (2026-12-21, brick start, the old angle rule for the mark), for reference: 83.9% completion, hand
blocks 50/326, level 3.8% hucks / under 7.4% / deep 1.1%.

## Break-mark drill (`break.html`)

`node tools/breakdrill.mjs [reps] [key=value ...]` runs the drill headless (seed 500) for each marking stance, then
for two-stage plans (inside-out then around, and the reverse, changing at stall 2 to 7), and prints how the reps
ended. Keys: `force=`, `markskill=0..1`, `break=0..1`, `covered=1`, `takes=0.8` (how good a look the thrower needs), `count=2` (the stall count a rep starts at),
`mark=` (one stance only; with `then=` and `at=` one plan), `skills=1` (also skill against skill, with the marker on
the inside-out and then on the around from stall 4), `log=1`. It prints `STUCK` if the reps don't finish and throws
on a NaN position. Run it after any change to `src/game/mark.js`, `throwing.js`, `defense.js` or `breakdrill.js`.

**2026-12-24 (G4k):** the tables below are unchanged to the digit (`breakdrill 400`, `skills=1`). The page now
opens with the marker on the inside-out and on the around from stall 6 (the 84% row), not from 4 (91%); the
drill's thrower stays on "only when sure" whatever a team's default is.

**Baselines, 2026-12-24 (G4h): the count starts at 2** (new setting, `count=`; `count=0` is the drill as it was,
and its average rows match the G4f/G4g tables below to the digit). 400 reps a row, average marker and thrower,
cutter not covered, an 80% look. Last column: the stall count at the throw, how many before 4, from 4 to 6, from 6
on, and the mean.

| Mark | Completed | Inside-out | Around | Hand blocks | Thrown away | Dropped | Cut to throw | Estimate / result | < 4, 4–6, 6+ (mean) |
|---|---|---|---|---|---|---|---|---|---|
| Balanced | 95% | 354/371 | 27/29 | 8 | 0 | 11 | 0.6 s | 83% / 95% | 312, 88, 0 (3.8) |
| Take away the around | 99% | 396/400 | 0/0 | 0 | 0 | 4 | 0.4 s | 84% / 99% | 333, 67, 0 (3.7) |
| Take away the inside-out | 88% | 0/0 | 352/400 | 13 | 14 | 21 | 1.9 s | 85% / 88% | 43, 357, 0 (4.8) |
| Shift | 87% | 0/0 | 348/400 | 25 | 4 | 23 | 1.8 s | 86% / 87% | 3, 397, 0 (4.7) |
| Inside-out, around from stall 2 or 3 | 99% | 396/400 | 0/0 | 0 | 0 | 4 | 0.4 s | 84% / 99% | 333, 67, 0 (3.7) |
| Inside-out, around from stall 4 (the page's default) | 91% | 95/101 | 267/299 | 11 | 7 | 20 | 1.9 s | 84% / 91% | 42, 351, 7 (5.0) |
| Inside-out, around from stall 5 | 86% | 15/18 | 330/382 | 19 | 8 | 28 | 1.8 s | 84% / 86% | 31, 350, 19 (4.9) |
| Inside-out, around from stall 6 | 84% | 0/0 | 336/400 | 36 | 15 | 13 | 1.9 s | 85% / 84% | 41, 359, 0 (4.9) |
| Inside-out, around from stall 7 | 88% | 0/0 | 352/400 | 13 | 14 | 21 | 1.9 s | 85% / 88% | 43, 357, 0 (4.8) |
| Around, inside-out from stall 2 | 87% | 0/0 | 348/400 | 12 | 21 | 19 | 1.9 s | 85% / 87% | 35, 364, 1 (4.9) |
| Around, inside-out from stall 3 | 86% | 3/3 | 340/397 | 20 | 12 | 25 | 1.8 s | 85% / 86% | 11, 388, 1 (4.8) |
| Around, inside-out from stall 4 | 96% | 373/387 | 11/13 | 9 | 1 | 6 | 0.4 s | 84% / 96% | 344, 56, 0 (3.7) |
| Around, inside-out from stall 5, 6 or 7 | 99% | 396/400 | 0/0 | 0 | 0 | 4 | 0.4 s | 84% / 99% | 333, 67, 0 (3.7) |

A plan row here is the old table's row two counts earlier (around from 4 here = around from 2 there), as it
should be: nothing in a rep changed but the count.

Skill against skill with the count from 2, the marker on the inside-out then the around from stall 4: completed
(hand blocks in 400), and the mean stall count at the throw. Strong and elite throwers' rows also carry the
inside-out thrown curved (G4h): with the count from 0 those rows are now 95 / 96% (weak marker), 94 / 95%
(average), 92 / 93% (strong), 81 / 92% (elite); weak and average throwers' rows there are unchanged.

| Marker \ thrower | Weak | Average | Strong | Elite |
|---|---|---|---|---|
| Weak | 92% (8), 4.8 | 96% (6), 3.9 | 95% (10), 3.8 | 95% (12), 3.7 |
| Average | 85% (14), 5.7 | 91% (11), 5.0 | 95% (10), 4.0 | 92% (22), 3.7 |
| Strong | 50% (184), 8.5 | 78% (62), 6.2 | 86% (36), 4.9 | 89% (34), 4.6 |
| Elite | 39% (233), 8.8 | 44% (216), 8.4 | 86% (42), 5.9 | 88% (40), 5.3 |

Against Jason's targets: elite marker against average thrower 44% (about 40% asked). Average against average is
91% at the page's default plan and 84% at the marker's best (change at 6): "about 80%" was set with the count
from 0. Not re-tuned; asked (Q23). Curved inside-outs in this grid: 67 of 95 for a strong thrower against a weak
marker, 17 of 235 against an average one, 46 of 158 for an elite thrower against a strong marker; all 6–8° off
the line. With the count from 4 every thrower except the weak has the inside-out at once (99%) against an
average marker: the marker leaves it as the rep starts.

**Baselines, 2026-12-23 (G4f)**, 400 reps a row, average marker and thrower, cutter not covered, an 80% look.
The cutter now gets to the spot about 0.7 s sooner (cut to throw 1.9 s, was 2.6 s), so every row's timing moved;
the tables below are what was there before.

| Mark | Completed | Inside-out | Around | Hand blocks | Thrown away | Dropped | Cut to throw | Pivots a rep | Estimate / result |
|---|---|---|---|---|---|---|---|---|---|
| Balanced | 95% | 354/371 | 27/29 | 8 | 0 | 11 | 0.6 s | 0.2 | 83% / 95% |
| Take away the around | 99% | 396/400 | 0/0 | 0 | 0 | 4 | 0.4 s | 0.0 | 84% / 99% |
| Take away the inside-out | 88% | 0/0 | 352/400 | 13 | 14 | 21 | 1.9 s | 2.1 | 85% / 88% |
| Shift | 87% | 0/0 | 348/400 | 25 | 4 | 23 | 1.8 s | 1.8 | 86% / 87% |
| Inside-out, around from stall 2 | 91% | 95/101 | 267/299 | 11 | 7 | 20 | 1.9 s | 2.1 | 84% / 91% |
| Inside-out, around from stall 3 | 86% | 15/18 | 330/382 | 19 | 8 | 28 | 1.8 s | 2.1 | 84% / 86% |
| Inside-out, around from stall 4 | 84% | 0/0 | 336/400 | 36 | 15 | 13 | 1.9 s | 2.1 | 85% / 84% |
| Inside-out, around from stall 5 | 88% | 0/0 | 352/400 | 13 | 14 | 21 | 1.9 s | 2.1 | 85% / 88% |
| Around, inside-out from stall 2 | 96% | 373/387 | 11/13 | 9 | 1 | 6 | 0.4 s | 0.1 | 84% / 96% |
| Around, inside-out from stall 3, 4 or 5 | 99% | 396/400 | 0/0 | 0 | 0 | 4 | 0.4 s | 0.0 | 84% / 99% |

Backhand force: 95 / 99 / 88 / 90%. Cutter covered: 90 / 97 / 92 / 90%. A strong thrower against a strong marker
(`break=0.8 markskill=0.8`): balanced 81% (around 277/347, of them curved 116/127), around 99%, inside-out 90%
(curved 348/371, 11° off the straight line), shift 94% (curved 374/399).

Skill against skill (completed, hand blocks in 400), the marker on the inside-out then the around from stall 4.
In brackets after it: what it was before G4f. Strong and elite throwers curve nearly every around, by 11–12°
(6° against a weak marker, where less is needed).

| Marker \ thrower | Weak | Average | Strong | Elite |
|---|---|---|---|---|
| Weak | 88% (8) [87] | 95% (5) [94] | 97% (5) [96] | 97% (5) [95] |
| Average | 78% (33) [71] | 84% (36) [80] | 95% (12) [94] | 94% (16) [96] |
| Strong | 54% (138) [50] | 74% (61) [73] | 91% (21) [86] | 88% (39) [81] |
| Elite | 43% (200) [39] | 43% (176) [43] | 87% (40) [75] | 90% (30) [88] |

Against Jason's targets: elite marker against average thrower 43% (about 40% asked). Average against average is
84% (about 80% asked; it was 80%): the rise is the cutter arriving sooner, so more throws go before the marker's
change at stall 4, not the curve, which an average thrower does not have. Not re-tuned. The curve shows where a
good thrower used to be short of an 80% look: strong against strong 86 → 91%, elite against strong 81 → 88%,
strong against elite 75 → 87%. Still out of order: elite thrower against a strong marker (88%) below against an
elite one (90%).

Baselines, 2026-12-22 (G3b), 400 reps a row, average marker and thrower, cutter not covered, thrower takes an 80% look.
The two rows that moved by more than a point with the fake-reading change are updated; the rest are within a point:

| Mark | Completed | Inside-out (completed/thrown) | Around | Thrown off a pivot | Hand blocks | Thrown away | Dropped | Cut to throw | Pivots a rep | Estimate / result |
|---|---|---|---|---|---|---|---|---|---|---|
| Balanced | 95% | 372/387 | 9/13 | 9/13 | 10 | 1 | 8 | 1.1 s | 0.1 | 82% / 95% |
| Take away the around | 98% | 393/400 | 0/0 | 0/0 | 0 | 0 | 7 | 1.0 s | 0.0 | 84% / 98% |
| Take away the inside-out | 87% | 0/0 | 348/400 | 348/400 | 19 | 13 | 20 | 2.6 s | 2.2 | 85% / 87% |
| Shift | 88% | 0/0 | 350/400 | 350/400 | 25 | 3 | 22 | 2.5 s | 1.6 | 84% / 88% |
| Inside-out, around from stall 2 | 93% | 188/192 | 184/208 | 193/217 | 5 | 7 | 16 | 2.1 s | 1.5 | 86% / 93% |
| Inside-out, around from stall 3 | 88% | 3/4 | 350/396 | 350/394 | 14 | 8 | 25 | 2.6 s | 2.2 | 84% / 88% |
| Inside-out, around from stall 4 | 80% | 0/0 | 319/400 | 316/396 | 43 | 14 | 24 | 2.6 s | 2.3 | 85% / 80% |
| Inside-out, around from stall 5 | 85% | 0/0 | 341/400 | 340/398 | 23 | 18 | 18 | 2.6 s | 2.3 | 85% / 85% |
| Around, inside-out from stall 2 | 92% | 269/293 | 98/107 | 98/107 | 19 | 2 | 12 | 1.4 s | 0.5 | 84% / 92% |
| Around, inside-out from stall 3, 4 or 5 | 98% | 393/400 | 0/0 | 0/0 | 0 | 0 | 7 | 1.0 s | 0.0 | 84% / 98% |

Backhand force: the same within 2 points (95 / 98 / 86 / 89%, plan from stall 4: 80%). With a defender on the
cutter (`covered=1`): balanced 92% (inside-out 216/224, around 152/176), around 98%, inside-out 89%, shift 87%,
plan from stall 4: 84%. A thrower who takes a 65% look (`takes=0.65`): balanced 94%, around 98%, inside-out 83% with
56 hand blocks, shift 82%, plan from stall 4: 83%; the estimate is 14 points under the result there.

Skill against skill (completed, and hand blocks in 400), the marker on the inside-out then the around from stall 4.
Rows are the marker, columns the thrower.

| Marker \ thrower | Weak | Average | Strong | Elite |
|---|---|---|---|---|
| Weak | 87% (17) | 94% (5) | 96% (4) | 95% (8) |
| Average | 71% (67) | 80% (43) | 94% (13) | 96% (8) |
| Strong | 50% (169) | 73% (74) | 86% (30) | 81% (65) |
| Elite | 39% (219) | 43% (206) | 75% (83) | 88% (36) |

Jason's targets (2026-12-22): about 80% for average against average, about 40% for elite marker against average
thrower. Still out of order: an elite thrower does better against an elite marker (88%) than a strong one (81%),
because they take the first 80% look against the strong marker at 2.2 s and wait until 2.9 s against the elite.
400 reps is ±2 points at 80%.

What to look for after a change:
- The stance should decide the throw: balanced and "around" give up the inside-out at once; "inside-out" and
  "shift" leave only the around, off a pivot.
- Inside-out then around from stall 4 should be the marker's best plan, by a few points.
- Down each column of the skill table completion should fall; along each row it should rise.
- The estimate should not be above the result by more than a few points.

Before G3b (2026-12-22, G3: the cutter cleared and came again, no limit on the throw, the marker's skill over a
narrower range): balanced 93%, around 90%, inside-out 91%, shift 95%; elite marker against average thrower 78%.

Checked by hand in the browser (2026-12-22, G3b): desktop pane and 375×812 phone; the status line naming what the
marker is on and the change at stall 4; the comparison table with its three plan rows; the plan controls on the game
page saved and applied mid-game; no console errors.
