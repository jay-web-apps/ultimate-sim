# Ultimate cutting lab

A 1-on-1 ultimate frisbee cutting simulator for exploring offense and defense, and for teaching. Vanilla JS ES modules,
no build step. Live: https://jay-web-apps.github.io/ultimate-sim/ (GitHub Pages, deployed from `main`).

## Five pages

- `index.html`: the **drill** (1-on-1 cutting). Everything below is about it unless it says otherwise.
- `game.html`: the **7-on-7 game**, in `src/game/` (core), `src/gameui/` (page) and `css/game.css`. It imports from
  `src/core/` and `src/ui/render.js` but never edits them: the drill must not be affected by game work. Its plan,
  milestones and open questions are in `docs/GAME-PLAN.md` and `docs/GAME-DECISIONS.md`; read both before touching it.
  Its players run by `src/game/move.js` (planned turns, wet field), not by the drill's steering rules.
- `break.html`: the **break-mark drill** (thrower, marker, one cutter), part of the game's code: `src/game/breakdrill.js`
  extends the game, `src/gameui/breakmain.js` is its page. Same rules and docs as the game.
- `set.html`: the **set workshop** (edit an offensive set and run one possession of it over and over), also part of
  the game's code: `src/game/playbook.js` (the set format, named cuts, presets), `src/game/setdrill.js`,
  `src/gameui/setmain.js`. Same rules and docs as the game.
- `play.html`: the **play workshop** (script a set play for all seven players in 0.5 s steps, then run it):
  `src/game/plays.js` (the format, the looks, lining up and the tick; `game.js` runs a play for any team that has
  one, off a dead disc), `src/game/playdrill.js` (extends the set drill: supplies the play, keeps the counts),
  `src/gameui/playmain.js`. Same rules and docs as the game.

## Start here (every session, and after any reset or context compaction)

1. Read `docs/PLAN.md`: what is built, what is in progress, known limitations, next ideas.
2. Read `docs/DECISIONS.md`: what Jason has decided, and choices made for him that he hasn't reviewed.
3. Before changing behaviour, check the baselines in `docs/TESTING.md` so you can tell what your change moved.

## Keeping the docs current (part of every change, not an afterthought)

- **A decision from Jason** goes into `docs/DECISIONS.md` the same turn, dated, in his words where possible.
- **A choice you made for him** (a number, a rule, a trade-off he didn't specify) goes in the "Made for Jason, not yet
  reviewed" table, and gets mentioned in your reply so he can overrule it. Move it up once he confirms.
- **Plan before building** anything bigger than a small fix: add it to `docs/PLAN.md` under *In progress*, with the
  steps, before the first edit. Tick steps as they land, so a session that resets mid-task can pick up from there.
- **After checks**: update the baseline table in `docs/TESTING.md` when results move, with the date and why.
- **Lessons** (something that cost time and will again) go in `docs/PLAN.md` → *Lessons*.
- Commit the docs with the code they describe.

## Commands

- Serve locally: `python -m http.server 8650` in this folder (the desktop app's preview config `ultimate-sim` does this).
- `node tools/smoke.mjs`: every control mode runs to an outcome.
- `node tools/batch.mjs 40`: the three defenses compared (completion, value, thrower's read vs actual, picks).
- `node tools/calibdepth.mjs`: thrower's estimate vs result, under vs deep.
- `node tools/perf.mjs`: restart and step timing.
- `node tools/game.mjs 20`: the game page's check (completion, turnovers, holds, stuck plays). Options in `docs/TESTING.md`.
- `node tools/breakdrill.mjs 400`: the break-mark drill for each marking stance and plan (`skills=1` for skill against
  skill, `count=0` for the count starting at 0 instead of 2).
- `node tools/setdrill.mjs 300 set=horizontal`: the set workshop headless (goals, completion, which options get thrown to).
  `on=3 count=5` (or `on=2`) is the handler workshop: only the thrower and two (one) handlers, one reset a rep;
  `reset=off|6`: the stall count from which the thrower turns to the dump (4 in the vertical and side stacks).
- `node tools/playdrill.mjs 300 looks=7:4,3@5`: the play workshop headless (the example play, or `play=file.json`;
  looks: `n:until` when open (`!` = don't move on when covered), `n@time` thrown at a time, `from>n` for another
  thrower). `node tools/game.mjs 20 play0=example goalplay0=example` runs plays in the game.
- `node tools/turns.mjs [wet]`: what a 45°/90°/180° cut costs in the game's movement (`src/game/move.js`), against the
  rule before it. `node tools/game.mjs 20 field=wet` plays in the rain (wet field, wet disc).
  `node tools/game.mjs 40 shots1=sure swap=1`: weighing long throws against keeping the disc (the default) against a
  team that throws only when sure (100 games for a close call). `reset1=off`, `pull0=elite` likewise set one team
  apart. `node tools/ground.mjs 80`: what each preset's possessions come to by distance from the goal line, against
  the numbers stored for the thrower's sums (`ground` in `src/game/playbook.js`): run it again when the game's
  model or a preset changes.
  `node tools/game.mjs 60 wind=15 winddir=0 swap=1`: wind (mph; 0 = along the field, 90 = across), with the numbers
  by whether the offense is going with it or into it. `node tools/windrange.mjs`: how far a full throw goes by wind.
  `node tools/pulls.mjs`: pull length by puller (good, very good, elite) and wind, against Jason's numbers.
- `node tools/shots.mjs <url> <scratch dir> tools/scenes/<scene>.json`: headless screenshots (`MOBILE=1` for a phone).
  `tools/figures.html` draws every figure pose side by side.
- Release: `node tools/stamp.mjs`, commit, push to `main`, then check `version.json` on the live site (about 30–60 s).

## Rules

- Known ultimate results must **emerge** from the model (players' physics, perception, choices), never be scripted.
  If a result only appears because a rule forces it, say so.
- `src/core/` is the headless, deterministic sim (seeded RNG, no DOM): it runs in Node for the tools and in the
  workers (`src/ui/sim-worker.js`, `batch-worker.js`). `src/ui/` is canvas rendering and controls.
- Units: metres and seconds inside; yards, mph and feet on screen. Offense attacks +y.
- Git and gh act as **argoshell** on this machine. End commit messages with the Co-Authored-By line the session gives.
- Stamp before every push, or open pages won't offer the refresh.
- Report check results honestly, including what got worse.
