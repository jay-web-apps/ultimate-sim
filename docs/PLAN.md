# Plan and status

Read this first after any reset. Update it as work lands, not at the end.

## Where things stand (2026-12-19)

The docs setup is done, and the template additions (1–9) were approved and pushed to both Jay web app templates.

**Last finished (2026-12-19):** huck calibration to Jason's targets (see *Huck calibration* below), on top of the
route editor and disc reading.

**Also finished (2026-12-19):** the height strip and an optional 3D view during the throw. Nothing in progress;
ask Jason what's next. See *Known limitations*.

## Huck calibration (Jason's targets, 2026-12-19): done

Target: 45 yd huck, receiver 4 yd clear of a trailing defender: average 60%, good 70%, very good 80%, elite 90%.
Measure with `node tools/huck.mjs [reps]`: the cutter starts sprinting deep with the defender 4 yd behind, no stack
defenders, and the thrower throws its own best option the first time that option is about 45 yd.

- [x] Built `tools/huck.mjs`.
- [x] Disc-reading bug: a misread shifted the whole flight, including the part rising past the player, so cutters
      braked for phantom catches. With a perfect throw, 70% readers went from 12/40 to 39/40.
- [x] Over the shoulder (Jason approved): a jump at a disc coming from behind a running player loses up to 70% of its
      quality (`overShoulder`, `SHOULDER` in contest.js; used in resolveDisc, the cutter's judgement and the thrower's
      estimate).
- [x] The cutter keeps running to a clear catch: it only gives one up to contest early when the defender's play is
      likely to work (`defChance` ≥ 0.5), and among catch points it prefers the earliest one the defender can't reach
      before the disc (`intercept(..., shy)`), else the one where the defender is latest.
- [x] When choosing the flight path, the thrower allows for the defender running on with the cutter, not standing.
- [x] Distance error raised to match direction error (`SPEED_ERR` 1.0, was 0.6): hucks fail by overthrows.
- [x] Long-throw error: `sigmaPerM4` 3.9e-7 (error about 4.3 m at 41 m for skill 1, nearly unchanged under 25 m).
      A squared or cubic term instead cost 10–13 points of completion against deny both.
- [x] Thrower presets: average 0.7, good 1.0, very good 1.5 (new), elite 2.5; accuracy slider now 0.5–3.
      Result (100 reps): 59 / 71 / 81 / 89%.
- [x] Docs, release.
## Built

| Area | What exists | Main files |
|---|---|---|
| Scenario | Thrower at midfield, 5-player vertical stack, a defender beside each stack player on the force side, one cutter, one defender, a mark. Throws only to the force side. | `src/core/sim.js`, `config.js` |
| Players | Friction-circle physics (accel taper, braking, grip), presets avg / fast / very fast and sliders. Catch height 8.5–11 ft, jump, layout, timing, block, bite-on-fakes attributes. | `physics.js`, `config.js` |
| Cutter AI | Searches 480 run plans plus 36 stutter plans every 0.2 s against a model of the defender; picks the run that earns the most valuable throw. Planner avoids runs that pick its defender. | `agents.js`, `sim.js` |
| Defender AI | Starting stance, then a covering stance relative to the cutter; reaction delay, anticipation, bites on stutters, steers around the stack. | `agents.js` |
| Thrower | Value model (possession value, turnover cost) with a self-assessed accuracy separate from actual error; picks lead passes; at release picks speed/angle/curve that keeps the disc away from the defender and the stack defenders. | `evaluate.js`, `sim.js` |
| Disc | Hummel lift/drag, roll curves the disc, wind and gusts, rain; upside-down throws (hammer/scoober) not fitted to real data. | `flight.js`, `aim.js` |
| Contest | Swept checks along the flight; stand / timed jump / layout; approach speed sets jump height; blocking reaches a little higher than catching; body position during flight; tips. Stack defenders block discs passing within reach. | `contest.js`, `sim.resolveDisc` |
| Picks | Running into a stack player or stack defender before the throw: "Pick" box, rep resets. | `sim.step`, `main.js` |
| Route editor | Built-in cuts plus saved ones (browser storage); points with pace (sprint/run/jog), wait or stutter; a table to edit them; routes relative to the cutter's start. The cutter runs it until the disc is thrown, then plays the disc. | `sim.routeLeg`, `main.js` (route editor), `render.route` |
| Height strip | Side view of the throw along the bottom of the field during and after a throw: flight height against distance, each player's standing and jumping reach where they are along the throw. Show → "Height strip". | `render.heights`, `sim-worker` (sends the flight path once per throw, and reach) |
| 3D view | Optional (Show, off by default): from release, a perspective camera swings from overhead to behind the thrower; field, trails, target, reads, players at true size in depth order, the disc at its real height with shadow, drop line and flight path. Flat again next rep. | `render.draw3d`, `render.camera3d`, `figure(p.at)` |
| Disc reading | `read` attribute; a misread = straight-line extrapolation + random error, both shrinking as the disc comes down; AI players chase the believed path; eye icons show each guess. | `sim.readOf`, `sim.intercept`, `render.reads` |
| Play it yourself | Cutter: AI, route, or thumbstick. Defender: AI or thumbstick. Thrower: click target, draw bend, upside-down option. Drag starts and the covering spot. Jump, dive (propels and animates in its direction), stutter. Phones go full screen. | `src/ui/main.js`, `index.html` |
| Drawing | Restroom-sign figures with elbows, running arm pump, marking arms, jumps, dives; disc grows with height. | `src/ui/render.js` |
| Batch | Many reps per defense in a worker, summary and insights. | `batch.js`, `batch-worker.js` |
| Release | Version stamp and refresh banner. | `tools/stamp.mjs` |

## Known limitations

- The AI defender rarely gets a play on AI throws (the thrower avoids it well); contests mostly show up with a person throwing.
- Against deny deep the AI now almost never throws deep (since the stack defenders and sideline-aware reads, 2026-12-18). Unclear which change caused it; worth checking with a real deny-deep setup.
- The thrower is overconfident on long throws (calibration: deep 84% estimated vs 67% actual, small n).
- The thrower's read checks stack defenders against a straight line, so throws bent around them are judged a little harshly.
- The bend the user draws is matched only approximately; strong bends come out shallower.
- Upside-down throw physics are a guess.
- Straight deep routes still stall against every defense. In this scenario a deep cut starts 23 yd out, so its huck
  is 50–55 yd and lands deep in the end zone; the thrower reads it at 10–22%, partly because its estimate still
  gives the trailing defender about a 40% chance at it (`pB`). Worth a look: the estimate of a trailing defender's
  chance, and a scenario with more deep space.
- The thrower is underconfident on hucks (estimates 45 / 61 / 71 / 85% for actual 59 / 71 / 81 / 89%) but
  overconfident on under throws against deny under (94% estimated, 74–82% actual).
- Since the huck fit, deny under completes about 5 points less (87% → 82% over 120 reps): its under throws are
  longer (25–30 m), where the throw error rose 10–15%.
- The thrower assumes the cutter reads the disc perfectly, so it is overconfident with a poor reader.
- Defender disc reading has no measurable effect yet (the AI thrower rarely gives the defender a play).
- No endurance, one cutter, mark has no body.
- 3D view: no heat map, cutter's options, stance spot or aiming (those are before the throw, in the flat view); the
  result box covers part of the field as in the flat view; dragging on the field isn't mapped through the 3D camera.
- Slowest sim step about 97 ms (was 70 ms before stack defenders).

## Next ideas (not agreed yet)

- More cutters and a moving stack (clearing, continuation cuts).
- Mark as a real body that blocks release angles.
- Fit the upside-down throw to data.
- 3D view: show each player's reach (a pale column?) and the eye icons as 3D markers; let the user orbit the camera.
- Endurance over a series of cuts.
- Save and share plays (URL state).

## Lessons

- Headless timing checks can fire before the worker answers: check outcomes after the play has run, not on a timer.
- Synthetic pointer events throw on `setPointerCapture`: wrap it in try/catch.
- Controls use delegated listeners: a scripted `change` event needs `bubbles: true`.
- The canvas's own pixel height can push the control strip off-screen: the stage needs `min-height: 0` and the canvas `flex: 1 1 0`.
- `tools/shots.mjs` must not pass a clip unless asked: a clip is in page coordinates, so on a scrolled phone page it
  captures blank space.
- `innerText` of a hidden element still returns its old text: check `style.display` before trusting the banner.
- Test a behaviour with a perfect thrower (`skill` 50) first: it separates accuracy from everything else. That is how
  the disc-reading bug and the trailing-defender problem showed up while calibrating hucks.
- `batch.mjs 40` swings about ±6 points between settings on its own: confirm a drop with 120 reps before acting on it.
- The local preview caches the ES modules: after editing, `fetch(file, {cache: 'reload'})` each changed file, then
  reload, or the page runs the old code with no error.
- A test that forces a throw at a fixed moment can force throws the thrower would never choose; let the thrower pick.
- Mid-flight "picks" were an artifact of collision rules, not cutter behaviour: check where a stat comes from before tuning around it.
