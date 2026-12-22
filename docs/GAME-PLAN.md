# Game page: plan and status

The 7-on-7 game is a **separate page** (`game.html`) from the cutting drill (`index.html`). Read this after any
reset, with `docs/GAME-DECISIONS.md` (what Jason decided, what was chosen for him, what is still open).

## What Jason asked for (2026-12-21)

A separate game page from the drill: a full 7-on-7, AI-controlled game. Offensive and defensive sets from presets
(vertical and horizontal stacks), then zone defenses and poachers. Built incrementally, well planned, with results
he can see before going far. Start with man defense, then work outward. Plan thoroughly, ask him for decisions
along the way, and record them in the repo. In the end one or more people can join and control individual players,
or the AIs run everything. The AIs can be simple. If the game page crashes and burns, the drill must not be hurt.

## Ground rules

1. **The drill is not touched.** The game lives in `game.html`, `css/game.css`, `src/game/` (headless core) and
   `src/gameui/` (page, renderer, worker). It may *import* from `src/core/` and `src/ui/render.js`, never edit them.
   If the game needs different behaviour from a shared module, it gets its own copy of that piece in `src/game/`.
   The only shared file changed is `tools/stamp.mjs` (it lists `game.html` so a refresh re-downloads it).
   After every game change, `node tools/smoke.mjs` and `node tools/batch.mjs 40` must be unchanged.
2. **Same honesty rule as the drill:** what is a rule (scripted) and what emerges is written down here.
3. **Each milestone ends with something Jason can watch**, the numbers from `tools/game.mjs`, and the open
   decisions put to him. No milestone starts before the previous one's checkpoint is recorded.
4. **Built for people joining later:** the core takes one input record per player per step and produces a plain
   snapshot. A player's controller is either an AI or an input record; the page never reaches into the core.

## Architecture

| Piece | File | Notes |
|---|---|---|
| Rules and state machine | `src/game/game.js` | Phases: `setup` → `live` ⇄ `flight`, `pickup` after a turnover, `score`, `over`. Seeded, no DOM, runs in Node and in a worker. `step(inputs)`, `snapshot()`. |
| Offense AI | `src/game/offense.js` | Roles (thrower, reset, stack), set positions, who cuts when, the cut itself, clearing. |
| Defense AI | `src/game/defense.js` | Each defender has a *job*. G1: `man` (cover an opponent, or mark the thrower). Later: `zone` spot, `poach` lane. |
| Throw choice and release | `src/game/throwing.js` | The thrower's estimate for every teammate against every defender; picks, aims, adds error. |
| Disc in the air | `src/game/discplay.js` | Who goes for it, jumps, layouts, catch or block. Generalised from the drill's two-player version. |
| Sets | `src/game/sets.js` | Offensive formations and defensive setups as data. |
| Reused from the drill | `src/core/physics.js`, `flight.js`, `contest.js`, `config.js`, `rng.js` | Player movement, disc flight and throw tables, reach / jump / layout rules, attributes, value of field position. |
| Page | `game.html`, `css/game.css`, `src/gameui/main.js`, `render.js`, `worker.js` | Renderer extends the drill's (reuses the figure drawing). Worker runs the game; page draws snapshots. |
| Checks | `tools/game.mjs` | Headless games: completion, turnovers by kind, holds, throws per point, stuck-play watchdog. |

### How a point runs (G1)

- **Start:** no pull yet. The receiving team has the disc at its brick mark (20 yd out from the goal line it
  defends), both teams set. After a goal the teams swap ends and the team scored on receives.
- **Live:** the thrower holds. The stall count runs while a defender is within 3 m; 10 is a turnover.
- **Throw:** released after a short wind-up, flies with the drill's flight model and the thrower's error.
- **Flight:** the intended receiver and any defender who can get there go for the disc. Catch, drop, block, or it
  lands. A catch in the attacking end zone is a goal; a catch out of bounds is a turnover.
- **Turnover:** the disc lies where the play ended (brought in to the sideline or goal line). The nearest player of
  the new offense picks it up; play goes on with no stoppage.
- **Not modelled yet:** the pull, fouls, picks, travels, time-outs, substitutions, fatigue, wind.

### The simple AIs (G1): what is a rule and what emerges

| Behaviour | Rule (scripted) | Emerges |
|---|---|---|
| Vertical stack | Where the stack and the reset stand relative to the disc; one cutter goes at a time; a cut is a fake then a break under or deep; after a few seconds without the disc the cutter clears and the next goes. | Which cuts get thrown to, which get covered, flow after a catch. |
| Under or deep | The cutter goes away from the side its defender is on. | Whether that works against each defensive stance. |
| Reset | From stall 5 the reset cuts up the line or back. | Late-count dumps, stall-outs when the reset is covered. |
| Thrower | Throws when a pass's expected value beats holding the disc; holding is worth less as the stall count rises. The estimate uses every defender's time to reach the flight path and the catch point, the thrower's accuracy, and the mark. | Shot selection, turnovers, when hucks happen. |
| The force | The marker stands on one side of the thrower. Throws close to the marker's direction are likely to be blocked. | Throws go to the open side; break throws are rare, not forbidden. |
| Man defense | Each defender holds a spot relative to its man (open side, and under / level / deep), seeing the man a reaction time late. | Separation on cuts, blocks, who gets beaten. |

## Milestones

Tick boxes as they land. Each ends with a checkpoint (watchable, numbers, decisions).

### G0. Plan and docs: done (2026-12-21)
- [x] This file, `docs/GAME-DECISIONS.md`, pointers from `CLAUDE.md` and `docs/PLAN.md`.

### G1. A game you can watch: vertical stack against man defense. Built 2026-12-21, waiting on Jason's checkpoint
- [x] Core: field, 14 players, phases, score, turnovers, stall count, ends swap after a goal.
- [x] Offense: vertical stack set, cut rotation (up to two cutters moving, the second complementing the first),
      reset with a fake, clearing on the break side, a continuation cut timed off the throw.
- [x] Defense: man, with the force (forehand / backhand) and stance (level / under / deep) per team.
- [x] Thrower: estimate against all defenders, the mark, release with error.
- [x] Disc in the air for many players: go for it, jump, lay out, catch / block / drop.
- [x] `tools/game.mjs`: stats and a stuck-play watchdog over many seeded games.
- [x] Page: whole field or follow-the-disc (turns sideways on wide screens), figures, scoreboard, stall count,
      play-by-play, live numbers, per-team settings that apply mid-game, play / pause / step / speed / new game,
      refresh banner, an error box that says the drill is unaffected.
- [x] Drill checks unchanged (`smoke`, `batch 40` identical to the 2026-12-19 baselines); docs; release.
- [ ] **Checkpoint with Jason:** watch it; open decisions Q1–Q6 in `GAME-DECISIONS.md`.

What the first numbers say (see `docs/TESTING.md` → Game): 84% of passes completed, 8.8 throws and 1.4 turnovers a
point, the offense scores 65% of points. That is a loose pickup game, not club ultimate (about 90%+). One known
result already emerges: against the *under* stance teams huck twice as much (7% of throws, 67% completed) and
points take 5.6 throws; against the *deep* stance they almost never huck (1%) and need 9.3 throws.

### G2. Offensive sets
- [ ] Horizontal stack (3 handlers, 4 cutters across) with its own cutting pattern; side stack.
- [ ] Per-team choice; sets as data in `sets.js` so new ones are cheap.
- [ ] Compare sets headlessly (holds, completion) and record baselines.

### G3. Man defense in depth
- [ ] Forces: forehand, backhand, home / away sideline, middle, straight up.
- [ ] Matchups chosen by the user; stance per role (handler defenders, last back).
- [ ] Switching on crossing cuts (optional).

### G4. Set editor
- [ ] Drag players to make an offensive or defensive set; name, save (browser), load; presets alongside.

### G5. Poachers
- [ ] A defender's job can be a lane or a space instead of a player (off the reset, in the lane, deep help).
- [ ] The offense's answer: the thrower already punishes an uncovered player; check it does.

### G6. Zone defenses
- [ ] Cup zones (3-3-1, 2-3-2) as sets of zone jobs; a simple zone offense (swing, poppers, crash).

### G7. The rest of the game
- [ ] A real pull and catching it; wind and rain (the flight model has them); per-player attributes and rosters.

### G8. A person plays
- [ ] Take over any player on this device: thumbstick, jump, dive, throw (reuse the drill's controls).

### G9. People join
- [ ] One host runs the game; others join with a link or code and each drives a player. Needs a decision on how
      devices connect (see Q2).

### G10. Strategy lab
- [ ] Many games in a worker: compare sets and defenses, like the drill's batch.

## Known simplifications and weak spots (G1)

- No pull; no fouls, picks, travels, time-outs, substitutions, fatigue, wind or rain. All 14 players identical.
- The mark has no body. A throw within 20° of the marker's direction is hand-blocked 30% of the time, fading to
  nothing by 55°. Hand blocks are about 15% of turnovers, which is too many: real marks get far fewer.
- Players read the disc perfectly (the drill's misreads aren't in the game yet).
- A thrower who catches going out of bounds or into the end zone just stops in bounds; no "momentum" rule.
- Throws to players who are jogging back to the stack (not cutting) are completed 77% of the time against an
  estimate of 83%; deep cuts 66% against 77%. The thrower is still a little overconfident there.
- Drops are about 5% of throws (30% of turnovers). Most are bids on throws led too far, or discs a defender tipped.
- The offense drifts to the open sideline (every under cut goes that way). The thrower values the middle of the
  field a little, and the reset moves to the break side when trapped, but there is no real swing or break offense.
- Cutters don't react to the thrower's eyes or to each other beyond "under vs deep"; two can run to the same space.
- The thrower's last-second rule (anything rather than a stall) means stalls never happen; it punts instead.
- On a turnover the nearest player picks up at once; there is no walking to the disc or setting up.
- The view has no zoom or pan; on a phone "Auto" follows the disc and shows about 65 yd of the field.

## Lessons (game)

- The drill's "lead pass timed to the receiver's arrival" does not carry over to 7-on-7 as it is: with leads up to
  3 s the table hands back floated throws (a 15 m pass hanging 2.6 s) and six other defenders run under them.
  Passes need a firm-speed rule (about 15 m/s, at most 1.4× that flight time). Completion went 69% → 74% from that
  alone, and the thrower's estimate became honest (77% expected, 74% actual).
- Checking defenders at fixed points along the throw (every 20%) misses one standing between the points. Check each
  defender at the point the throw passes closest to them too.
- A defender covering the receiver must be judged as following them (the drill's "shadow"), not as standing still
  until they react to the throw, or every pass to a covered cutter looks open.
- The drill's possession values make a thrower in their own half demand 93% for a 10 m gain if holding is free.
  Holding has to cost something from the start (any later throw carries risk too), or everything is thrown at
  stall 7.
- Break the numbers down by what the receiver was doing (cutting under, deep, clearing, standing) and by who made
  the block (the receiver's defender, the thrower's, someone else): each pointed at a different bug.
