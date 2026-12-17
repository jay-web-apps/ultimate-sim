# Ultimate cutting lab

A 1-on-1 cutting simulator: a thrower at midfield, a stationary vertical stack in front, and one cutter and one defender at the back of the stack. Throws go only to the open (force) side.

Live: https://jay-web-apps.github.io/ultimate-sim/

Run locally from this folder: `python -m http.server 8650`, then open http://localhost:8650.
Headless experiments: `node tools/batch.mjs 40 [wind=15 winddir=180 gust=0.2 rain=0.5 react=0.15 reads=0 bskill=1.3 bwind=0.5 preset=denyDeep]`.

## Deploying
Pushing to `main` redeploys the site. Run `node tools/stamp.mjs` before committing: it stamps a new version, and pages still running older files then show a "newer version available" banner whose Refresh button re-downloads every file. (GitHub Pages lets browsers keep files for 10 minutes.) The running version shows next to the rep number.

## What is set in place vs. what emerges

**Set in place (model inputs)**
- Player physics (`src/core/physics.js`): top speed, acceleration that tapers toward top speed, braking, and a grip budget shared by turning and braking. Change of direction costs whatever the grip budget makes it cost.
- Defender (`src/core/agents.js`): holds a stance relative to the cutter (toward the thrower / toward the open side), sees the cutter after a reaction delay, and anticipates a little.
- Disc flight (`src/core/flight.js`): Hummel and Hubbard lift and drag coefficients, with the disc's attitude held fixed. Roll makes the disc curve. Wind enters through the air-relative velocity.
- What a possession is worth (`config.js`, `possessionValue`): the chance of scoring from a field position. A turnover gives the other team that chance from where the disc ends up.
- The thrower's *belief* about their own accuracy (`evaluate.js`). It is separate from their actual execution error (`sim.release`), and the self-assessment sliders can make it over- or under-confident.

**Emerges (not scripted)**
- Where the cutter goes. Each 0.2 s the cutter tries 480 one- or two-part runs (12 directions, optional direction change or stop). It simulates the defender's response to each and keeps the run that gets the thrower to throw the most valuable pass soonest.
- When and where the thrower throws: lead passes along the cutter's line, thrown when the pass is worth more than holding the disc.
- How the throw flies: at release the thrower tries several throws (speed, angle, curve) in the real wind and picks the one the defender has the worst chance of reaching.

## Known limitations
- The hold-or-throw rule is a hand-set curve over the stall count. In strong wind it decides most of the outcome (late short dumps). A better model would learn what holding is worth from simulated outcomes.
- The thrower's completion estimates are calibrated overall in calm air, but are overconfident on hucks against a deep-side defender. The plan is to fit the "accurate" belief to the simulation's own outcomes, and then make self-assessment an offset from it.
- One cutter, an immobile stack, no mark body, no endurance, no layouts yet.
