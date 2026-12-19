# Plan and status

Read this first after any reset. Update it as work lands, not at the end.

## Where things stand (2026-12-19)

Live version 2026-12-18 13:21Z. The docs setup is done, and the template additions (1–9) were approved and pushed
to both Jay web app templates on 2026-12-19.

**Last finished (2026-12-19):** route editor (pace, waits, built-in and saved cuts, routes move with the cutter)
and disc reading (attribute, misread model, eye icons). See *Built*.

**Not done yet / open:** see *In progress* (huck calibration) and *Known limitations*.

**Next step:** waiting on Jason's answer about the trailing defender (see *In progress*).

## In progress: huck calibration (Jason's targets, 2026-12-19)

Target: 45 yd huck, receiver 4 yd clear of a trailing defender: average 60%, good 70%, very good 80%, elite 90%.
Measure with `node tools/huck.mjs [reps]` (cutter already sprinting deep, defender 4 yd behind, no stack defenders,
the thrower made to throw its best option once the cutter is 22 yd out).

- [x] Built `tools/huck.mjs`.
- [x] Found and fixed a disc-reading bug: a misread shifted the whole flight, including the part rising past the
      player, so cutters braked for phantom catches. With a perfect throw, 70% readers went from 12/40 to 39/40.
- [ ] Trailing defender: 38–47% at every accuracy, about half of reps blocked; a perfect thrower 9/40. Every huck the thrower can time to the cutter is a
      flat throw (apex about 3.2 m), so the disc passes over the trailing defender within jumping reach; the cutter
      sees the defender "beating" it there, stops its run and comes back to contest, and the defender blocks it.
      Asked Jason: should a defender sprinting with their back to the thrower get a harder time timing a jump on a disc
      coming over their shoulder, and should the cutter keep running when the catch ahead is clear?
- [ ] Then tune throw error (`sigmaBase`/`sigmaPerM`/`sigmaPerM2`) and thrower presets (add "very good") to the targets.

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
- Hucks look nearly hopeless to the thrower, so straight deep routes stall against every defense. Two causes: throw
  error per axis is about 3.4 m at 41 m (`sigmaPerM2`), and the trailing defender gets too many plays on hucks (see
  *In progress*).
- The thrower assumes the cutter reads the disc perfectly, so it is overconfident with a poor reader.
- Defender disc reading has no measurable effect yet (the AI thrower rarely gives the defender a play).
- No endurance, one cutter, mark has no body.
- Slowest sim step about 97 ms (was 70 ms before stack defenders).

## Next ideas (not agreed yet)

- More cutters and a moving stack (clearing, continuation cuts).
- Mark as a real body that blocks release angles.
- Fit the upside-down throw to data; calibrate huck confidence.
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
- Mid-flight "picks" were an artifact of collision rules, not cutter behaviour: check where a stat comes from before tuning around it.
