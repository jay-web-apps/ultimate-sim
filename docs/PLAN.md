# Plan and status

Read this first after any reset. Update it as work lands, not at the end.

## Where things stand (2026-12-18)

Live version 2026-12-18 13:21Z. Working tree clean after each push.

**In progress:** setting up these docs (DECISIONS, PLAN, TESTING, CLAUDE.md) and proposing additions to the shared
Jay web apps template. Template changes wait for Jason's approval; nothing in the templates has been edited.

**Not done yet / open:** see *Known limitations* and *Next ideas* below.

**Next step that needs no approval:** none queued. Ask Jason what's next.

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
| Play it yourself | Cutter: AI, drawn route (with stutter points), or thumbstick. Defender: AI or thumbstick. Thrower: click target, draw bend, upside-down option. Drag starts and the covering spot. Jump, dive (propels and animates in its direction), stutter. Phones go full screen. | `src/ui/main.js`, `index.html` |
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
- Mid-flight "picks" were an artifact of collision rules, not cutter behaviour: check where a stat comes from before tuning around it.
