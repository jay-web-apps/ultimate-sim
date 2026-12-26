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
| The mark and the pivot | `src/game/mark.js` | Where the marker stands and moves, what they take away, the thrower's release points and pivot, fakes. |
| Running | `src/game/move.js` | How the game's players use the drill's body: grip shared between braking and turning, turns a cutter knows about slowed for beforehand, the wet field. `tools/turns.mjs` measures a turn. |
| The pull | `src/game/pull.js` | One long hanging throw to start a point. |
| Break-mark drill | `src/game/breakdrill.js`, `break.html`, `src/gameui/breakmain.js`, `tools/breakdrill.mjs` | Extends `Game` with a scripted cut and reps. Same worker and renderer as the game. |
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

### G2. The mark, the pull, the link (Jason, 2026-12-22). Done 2026-12-22
- [x] The mark as a body (`src/game/mark.js`): where the marker actually stands decides what is covered. A throw
      is released a step out to one side of the pivot (0.75–1.25 m, longer with the thrower's *break* skill); the
      marker stops what passes within their cover of where they stand (1.15–1.85 m, wider with their *mark* skill).
      Through the edge of the cover a throw may be hand-blocked and is less accurate. Replaces G1's fixed angle rule.
- [x] The marker's stance per team: balanced (40° downfield of straight out to the break side), take away the
      around (20°), take away the inside-out (58°), or shift onto the line to the nearest break-side threat.
      A marker more than about 3 m away covers nothing.
- [x] The fan on the field: what the mark takes away right now, around the thrower (red), and what gets out (pale).
- [x] Mark and break skills per team (weak / average / strong / elite), stored per player. Break throws counted,
      inside-out and around separately.
- [x] Pull option (the default) with the brick-mark start kept: both teams on their goal lines, a pull thrown as far
      and as hanging as the puller's arm allows, the nearest receiver catches it; out of bounds = brick mark.
- [x] Link from the drill page to the game.
- [x] `tools/game.mjs` options (`mark=`, `markskill=`, `break=`, `start=`) and baselines; drill checks unchanged; docs.
- [x] **Checkpoint with Jason** (2026-12-22): answered Q7–Q11 and asked for the pivot and a break-mark drill (G3).

What the numbers say (`docs/TESTING.md` → Game): the stance decides which break is thrown, without any rule saying
so. Against a mark out to the side, 78% of break throws are inside-out; against a mark squarer in front, 4%.
Strong markers cut break throws from 78%/73% complete to 60%/63% and cost the offense half a turnover more a point.

### G3. The pivot, the mark that reacts, and the break-mark drill (Jason, 2026-12-22). Built 2026-12-22, waiting on Jason's checkpoint
Jason: throwers pivot to line up the throw they are looking at; that opens the window there until the mark shifts to
cover it. A break-mark drill to see whether the dynamics are right: a cut in on the break side, the inside-out early,
the around later, fakes to set them up. Fake pivots also set up throw-and-go (stage G4).
- [x] The thrower's disc has a place: it moves from one release point to another at a pivot speed (faster with the
      *break* skill). A throw leaves when the disc gets to its release point, so a throw from the other side of the
      body takes longer than one already lined up.
- [x] The thrower lines up the throw they would most like (the look), whether or not the mark has it covered. If the
      mark has both releases, they show the one that would leave the marker farther from the other (a fake).
- [x] The marker sees what is being lined up a reaction time late (shorter with the *mark* skill) and shuffles, up to
      0.6 m from where the team's stance puts them, to get their body to that throw if it is going to the break side.
      "Cover" is now arms and a lunge only; the shuffle is real movement.
- [x] The thrower's estimate uses where the marker will be when the disc leaves, not where they are now. A throw
      from the other side is on when the pivot beats the marker's recovery.
- [x] Counts: pivots, throws that followed one within a second.
- [x] `src/game/breakdrill.js`: thrower, marker, one cutter coming in on the break side from 19–22 m out to a spot
      8–10 m wide, waiting there, clearing and coming again; with or without a defender. One rep after another.
- [x] `break.html`: the drill page, the whole cut or close on the mark, with the fan, what the thrower has lined up
      (dashed when it is a fake), settings (force, mark, skills, covered, how good a look the thrower needs),
      results so far, and "run 300 reps for each mark".
- [x] `tools/breakdrill.mjs`: the same table headless. `tools/game.mjs` baselines again; drill checks unchanged.
- [x] Docs, release.
- [ ] **Checkpoint with Jason.**

What the numbers say (`docs/TESTING.md` → Break-mark drill): with average players and a thrower who waits for an
80% look, the break is completed 93% of the time, almost always off a pivot; two thirds are the inside-out, thrown
about 1.3 s into the cut, the rest the around about a second later. That order was not written in: it follows from
where the cutter is. A thrower who settles for a 65% look throws at 0.6 s and is hand-blocked on one rep in five.
The marker's skill matters mostly when they are better than the thrower (elite marker, weak thrower: 72%).

### G3b. After the G3 checkpoint (Jason, 2026-12-22): a marking plan by stall count, the unsettled throw, marking that bites. Done 2026-12-22
Jason, after watching the drill: a policy for where the marker denies the break at different stages of the stall
count (deny the inside-out, then shift to the around); a thrower, weaker ones most, is less accurate right after a
pivot; marking skill should be able to bring completion in the drill down a lot.
- [x] Marking plan: a team's mark is a first stance plus a list of stages (`defense.markPlan`, from stall N this
      stance). Both pages offer one later stage ("from stall", "the mark becomes"). The marker shuffles from one spot
      to the other when the count gets there.
- [x] The unsettled throw: how far the disc moved in the 0.6 s before release spoils the aim, more for a thrower weak
      at breaking the mark. The thrower can throw at once or set 0.15–0.45 s first; the estimate weighs each, with the
      marker getting back in the meantime.
- [x] Marking skill reaches further: reaction, how hard they push off, how far they will go, reach, how often a
      throw through their reach is blocked, and how steadily they respond to fakes all scale with it.
- [x] The thrower keeps the marker moving when nothing is on (goes to the other side after 0.6 s).
- [x] The drill changed so skill could show: the cutter waits at the spot until the rep ends (before: cleared out and
      came again, and a thrower who found nothing ended with a hopeless long throw or a stall); the thrower's longest
      throw is 16 m (before: some pairings threw 22 m to where the cutter started, before the cut).
- [x] `tools/breakdrill.mjs`: plans (`mark= then= at=`), the skill table run against the plan; `tools/game.mjs`
      `then= at=`; baselines again; the cutting drill's checks unchanged.
- [x] Pages (drill and game) have the plan controls; the drill's status line says what the marker is on. Docs, release.
- [x] **Checkpoint with Jason, 2026-12-22:** 80% for average against average and 40% for elite against average are
      about right; the elite marker should respond faster and anticipate fakes; the block rate stays (breaks are hard
      until you are elite); a plan that reads the cutter needs teammates calling the break threat (stage G5).
- [x] Elite marking to his numbers: the marker reads some fakes (2% of them weak, 11% average, 46% strong, 90%
      elite), goes 30% of the way for those and picks up what follows in 30% of their usual reaction time. Average
      against average 80%, elite marker against average thrower 43%. In the game a better marker now mostly removes
      the break throws (21 / 16 / 10 / 7% of throws for weak / average / strong / elite marks) and completion stays
      about 79% from average up: throwers stop trying breaks they would not complete.

What the numbers say (`docs/TESTING.md` → Break-mark drill), average thrower and marker, 400 reps:
- A balanced mark, or one on the around, gives up the inside-out the moment the cut starts: 95% and 98%.
- A mark on the inside-out leaves only the around: 85%.
- On the inside-out and then on the around from stall 4: 82%, the lowest. From stall 3 it is 88% and from stall 2
  93% (the marker leaves the inside-out while it is still there), from stall 5 it is 85% (too late to matter). So
  Jason's plan helps, and when to change matters as much as changing. Nothing tells the marker when the cutter is
  where; the stall count stands in for it because the drill's cut always takes about the same time.
- Skill, against that plan (after the checkpoint's change): weak marker 87–96%, average 71–96%, strong 50–86%,
  elite 39–88% (weak to elite thrower). Elite marker against an average thrower: 43%, 206 hand blocks in 400.

### G3c. The disc in the hand (Jason, 2026-12-22). Done 2026-12-22
- [x] The thrower is drawn around the disc on all three game views: pivot foot planted, a step out, the arm to the
      disc, a wind-up, a follow-through. Carried after a catch, held by the puller, held up after a goal.
      `src/gameui/render.js` only (plus three fields in the snapshot); the game's numbers are unchanged.
- Weak spot: on a wide screen the field lies sideways, so a step out is toward or away from the viewer and the body
  hides part of it. On a phone held upright the step is across the screen and reads best.

### G4. Offense playbook and the set workshop (Jason: first, before zones and poaches). Built 2026-12-22, waiting on Jason's checkpoint
Each position gets a place to stand and an ordered list of options: the preferred cut and its backups (counters).
How a possession flows comes from those lists, not from one hard-wired vertical-stack rule. Decided 2026-12-22:
options are named cuts with a spot you drag; a player moves to the backup when the option is covered or has timed
out; the thrower has a preference order, not a script; the workshop is its own page. 2026-12-22: "go ahead with the
playbook".

**The design** (`src/game/playbook.js` holds the data and the named cuts; `offense.js` runs any set):
- A **set** is six positions for the players without the disc, plus what the thrower does. A position has: a name,
  handler or cutter, where it stands (metres downfield of the disc and to the open side, measured from the disc or
  from the middle of the field), when it goes to work (its turn in the cutting order, or from a stall count), and
  its options in order of preference.
- An **option** is a named cut (under, deep, break-side under, up the line, back, swing, in) and the spot it goes
  to. The name sets how long the cut lasts, whether the cutter waits at the spot, and the fake. The fake goes toward
  the next option's spot, so a fake and its counter are the same movement.
- **Choosing**: a player takes the first option that has room, is not where a teammate is already cutting to, and
  is not taken away (their defender is clearly nearer the spot than they are). **Counter**: if the defender gets
  clearly ahead during the cut, or the cut times out without a throw, they go to the next option they have not
  tried; with none left they clear and go back to their place.
- **Who is in which position** is settled each time the disc changes hands: handlers to the handler positions,
  everyone else to whichever position is nearest (least total running).
- **The thrower**: an optional order of positions they prefer (a small bonus when two throws are about as good;
  never a script), and throw-and-go (Q12): after a short throw they run to a spot instead of standing.
- What is a rule: where positions are, the named cuts, the order of turns, when a cut counts as covered. What is
  not: whether a cut is open, whether it is thrown, whether the counter works.

**G4a. The engine and the presets**
- [x] `playbook.js`: the set format, the named cuts, presets: vertical stack (the G1 rules as data), horizontal
      stack, side stack. `sets.js` keeps defenses and team defaults.
- [x] `offense.js` runs a set: places, assignment, turns, choosing, counters, clearing. Check that the rewrite is
      sound: the vertical stack with counters off gives 78.7% completion, 9.8 throws and 2.09 turnovers a point
      (G3b: 78.5%, 8.9, 1.92).
- [x] Throw-and-go for the thrower's position (`thrower.go` in a set, or `offense.go` on a team for any set). Off in
      the presets.
- [x] Counts per position and option: cuts started, thrown to, completed. `tools/game.mjs set= counters= go= opts=1`.
- [x] The game page offers the three presets and a throw-and-go switch per team. Baselines in `docs/TESTING.md`;
      drill checks unchanged (`smoke` as before, `batch 40` 87% / 90% / 83%); break drill unchanged (80% at the
      stall-4 plan).

**G4b. The set workshop** (`set.html`, `src/game/setdrill.js`, `src/gameui/setmain.js`)
- [x] One possession from a chosen start (how far out, where across the field, force, covering, mark), run over and
      over. It ends at a goal, a turnover, or 45 s. `tools/setdrill.mjs` is the same thing headless.
- [x] The editor beside the field ("Edit the set" stops the drill at the start): drag a position, drag an option's
      spot (to the downfield edge for "as deep as the field goes"), add / remove / reorder options, handler or
      cutter, turn or stall count or stays put, counters on or off, throw-and-go, the thrower's order, how soon the
      next cut starts and how many cut at once.
- [x] Which options get used and how often each works, live and from a quick run of 200 possessions.
- [x] Sets saved in the browser under a name (`localStorage`, key `ultimate-playbook-v1`); the game page lists them
      for either team.
- [x] Docs, release.
- [ ] **Checkpoint with Jason.**

**What came out (2026-12-22, 20 games each, both teams the same; full table in `docs/TESTING.md`):**
- Counters help the vertical stack a little: the receiving team scores 61% of points with them, 54% without;
  completion 79.1% against 78.7%. About one counter a point.
- The horizontal stack completes more (84%, 7.1 throws and 1.14 turnovers a point against 9.5 and 1.99) and throws
  more hucks (3.8% of throws against 2.2%). The side stack sits between (80.5%); its isolated cutter is thrown to
  on 30% of their under cuts, twice any position in the vertical stack.
- In the workshop from 45 yd out the order is the same and wider: goals on 30% of possessions for the vertical
  stack, 48% horizontal, 59% side stack.
- Throw-and-go is rarely thrown to: 2.3% of the thrower's runs get the disc back, 86% of those completed. Over 20
  games the offense is a little better with it (completion 80.4%, clean holds 37% against 30%), but in the
  workshop from 45 yd the vertical stack scores less with it (23% against 30%). Not settled either way.

**Weak spots (G4):**
- Most cuts are never thrown to. In the horizontal stack there are 3.9 counters a point and a handler's swing cut
  gets the disc 2% of the time: players run their lists whether or not the thrower is looking. The thrower does not
  wait for a particular cut, and cutters do not time themselves off the thrower's eyes.
- With both teams in the horizontal stack the receiving team scores only 44% of points, though possessions score
  more often (47%) than in the vertical stack (34%). A turnover near your own goal line is cheap for the other
  team; not looked into further.
- "Taken away" is one distance test (the defender clearly nearer the spot). It does not know about the mark or a
  poacher in the lane.
- A set is places and lists for one start. There is no separate end-zone set, no set that changes after the first
  pass, and the positions are filled by whoever is nearest, not by named players (G7).
- The editor has no undo, and a set edited from a preset keeps the preset's name in the list until saved.
- The 200-possession run takes a few seconds and the field waits while it runs (one worker).

### G4c. The set play workshop (Jason, 2026-12-22). Done 2026-12-22; checkpoint answered 2026-12-23 (see G4d)
His words: "drag and drop custom cuts for each player to define set plays for all 7 players with a paused mode to
step through 0.5 sec at a time and pick players to move in different directions. This should be a special set play
workshop". A set (G4) is positions with lists to choose from; a **play** is a script: who runs where, and when.

**The design** (`src/game/plays.js` holds the format and runs it; `src/game/playdrill.js` is the drill;
`play.html` and `src/gameui/playmain.js` the page):
- A play is seven players. Player 1 has the disc. Each has a place to line up (metres downfield of the disc and to
  the open side) and a list of moves: at a time (a multiple of 0.5 s after the disc is checked in), run toward a
  spot at a pace. They run until they get there and wait, or until their next move turns them.
- The page is paused on a time step. "Line up" is the step before 0: drag players to where they start. On any later
  step, drag from a player to where they should run from that moment. Step on 0.5 s and the field shows where
  everyone has got to, *with the defense reacting* (the real simulation run to that time with the thrower holding
  the disc), so a cut can be timed off where the defender actually is.
- Run it: the play runs with the thrower free to throw. What is scripted: the offense's running. What is not: the
  defense, whether anyone is open, what the thrower throws, whether it is caught. Optional: the thrower waits for
  one named player until a time (a called first look).
- After the play's length the team carries on with an ordinary set (G4) until the possession ends.

- [x] `plays.js`: format, clean-up of a saved play, a play made from a set's formation, one example, the tick.
- [x] `playdrill.js` (extends the set drill): line up from the play, run it, hand over to the set; the hold mode for
      the editor; counts (thrown to and completed per player during the play, goals and turnovers on it).
      `tools/playdrill.mjs`.
- [x] Worker: `kind: 'play'`, a `preview` message (run to a time, send the snapshot and every player's path).
- [x] `play.html`: the time steps (buttons, a slider, arrow keys), drag to line up, drag from a player to give a
      move, drag a move's spot, select a player and see their moves, pace (sprint / run / jog), remove; play length;
      what the team runs afterwards; the thrower's first look; save by name in the browser.
- [x] Run mode with the counts, live and from a quick run of 200; links from the other game pages.
- [x] Checks: drill `smoke` and `batch 40` unchanged, `game.mjs 20` identical (79.1%, 1727/2184), set drill and
      break drill unchanged. Docs, release.
- [x] **Checkpoint with Jason** (2026-12-23): his answers are G4d below.

**What came out (2026-12-22, `tools/playdrill.mjs 300`, the example play from 45 yd out; `docs/TESTING.md`):**
- Timing matters, unscripted. The example sends the front of the stack deep and brings the back of the stack under.
  Left to themselves the thrower hits the under at about 4.5 s, as the cutter arrives and slows; goals on 23% of
  possessions (34% for the same team just running its vertical stack). Told to wait for that cutter, the thrower
  lets it go at about 3.9 s while they are still running; goals on 48%. Same first pass, half a second earlier.
- The deep cut in the example was never thrown to in 300 possessions: the defender trails by too little for the
  thrower to like the huck.
- A first version of the example sent the reset up the line into the same space as the under cut: the reset's
  defender followed and blocked 62 of 193 throws that the thrower rated at 89%. The thrower does not see a
  defender who is being led into the lane by their own player. A real weak spot in the thrower's estimate, and
  also what a play designer needs to be shown; the paths on the field make it visible.

**Weak spots (G4c):**
- A play is one script: no "if covered, then". Counters belong to sets (G4); a play with options is a next step.
- The script keeps running after a completed pass, on the clock, measured from where the disc started. A
  second pass can be designed in, but nothing waits for the catch.
- The thrower is free (or waits for one player). There is no order of looks, and no scripted throw.
- While editing, the thrower holds the disc, so what is shown after the first throw would have gone is the play
  with no throw. The defenders in the editor are from one run (the same seed each time); the next run differs a
  little.
- Plays are not in the 7-on-7 game yet: only this page runs them (Q15).
- No undo; no copy of a move from one player to another; spots far downfield need the whole-field view to drag.

### G4d. Ordered looks, timed throws, undo, and plays in the 7-on-7 game (Jason, 2026-12-23). Done 2026-12-23; checkpoint answered the same day (see G4e)
His words: "I want an ordered set of looks to be thrown to with the option of a scripted throw at a time. Add an
undo button. I like the suggestions for set plays on dead disks. Counters can be left to sets for now".

**The design:**
- **Looks.** A play's `first` (one player to wait for) becomes `looks`, a list in order. Each look: who has the
  disc (player 1 unless set otherwise), who they look to, and either *when open, until a time* (throw to that
  player if the thrower's own judgment says yes, else hold; then on to the next look) or *thrown at a time* (hold
  until then and throw it whatever the thrower thinks, as long as a throw is physically there; tried for up to a
  second). After the last look, or past stall 7, the thrower is free. A look for another player applies when that
  player has the disc, so a second pass can be designed in. Old saved plays (`first`) are read as one look.
- **Undo** (and redo) in the play workshop: every edit of the play (drags, paces, removals, looks, length, base,
  picking another play). Buttons, and Ctrl+Z / Ctrl+Y.
- **Plays in the game.** The play machinery moves from the play drill into `Game` (the drill then only supplies the
  play and the counts). A team may have a play (`offense.play`, from the game page: the example or one saved in the
  workshop) and when to run it (`offense.playOn`: after the pull only, or on every dead disc). On a dead disc the
  team runs to the play's line-up spots, measured from the disc; whoever has or is going to the disc is the play's
  player 1, the rest take the other six places in number order. A disc on the ground is not picked up until the
  team is lined up (or 10 s have passed); a caught pull waits for the line-up at most 3 s. Then the play runs as in
  the workshop, and at its end the team's set takes over.

- [x] `plays.js`: `looks` in the format (clean-up, old `first` read), which look is on, the run state (who is in
      which place), lining up, the tick by place rather than by shirt number.
- [x] `game.js`: a team's play on a dead disc (pull, brick, turnover), waiting for the line-up, the looks and the
      timed throw in `live()`, counts. No play set = no change: `game.mjs 20` must stay 79.1% (1727/2184).
- [x] `playdrill.js` on top of that; the example's baselines must not move (the one-look rows).
- [x] `play.html`: the looks list (add, remove, who, to whom, when open until / thrown at), the look drawn on the
      field, counts per look; undo and redo.
- [x] `game.html`: per team, the play and when to run it; status line and play-by-play say when a play is run.
- [x] `tools/playdrill.mjs looks=`, `tools/game.mjs play=`; baselines in `docs/TESTING.md`.
- [x] Checks (drill smoke and batch unchanged), docs, release.
- [x] **Checkpoint with Jason** (2026-12-23): his answers are G4e below.

**What came out (2026-12-23; `docs/TESTING.md`):**
- Nothing moved where no play is set: `game.mjs 20` is 79.1% (1727/2184) as before, the play drill's four old rows
  are identical, the set and break drills and the cutting drill's `smoke` and `batch 40` unchanged.
- A timed throw shows how narrow the window is. The example's under cut, 300 possessions from 45 yd: thrown at
  3.5 s it is caught 96% of the time and the possession scores 53%; left to the thrower's judgment until 4 s it
  goes at about 3.85 s, 97% and 48%; thrown at 3.0 s (200 possessions, in the page) it is caught 20%. The deep cut
  thrown at 2.5 s: caught 66%, the possession scores 26% (a catch on the goal line still has to be finished, and
  the offense near the goal line is weak: Q14).
- "When open" looks are only thrown if the thrower's own judgment accepts them: a list 7 until 3 s, 5 until 5 s,
  2 until 6 s threw none of them in 300 possessions (the under cut is not on before 3 s, the other two never are)
  and then scored 41% from the set.
- In the game (20 games to 7, the example play, vertical stack afterwards): one team with the play on every dead
  disc won 18 of 20 against the same team without it (84.7% of passes completed against 78.6%). Both teams with
  it: 84.2% completed, 1.35 turnovers a point (79.1% and 1.99 without), a goal on 42.5% of possessions (33.5%).
  After the pull only, both teams: 80.7%, the offense scores the point 65.5% of the time (61.3%).
  It is the play, not the pause: a control team whose "play" only lines up in the stack for 2 s (no moves) went
  9–11 against the same team without it, 81.0% against 79.7%.
- Teams were lined up in time on 96–98% of plays; a pass thrown while a play was on was completed 92–94% of the
  time off all dead discs, 87% off pulls only.

**Weak spots (G4d):**
- A team has one play and runs it on every dead disc it is set for, wherever the disc is. Near the goal line the
  places are squeezed onto the field and the play makes little sense. No choice of play by field position, no
  play called only now and then.
- Picking the disc up waits up to 10 s for the line-up, which also lets the defense set. Nothing models the
  defense being caught out by a quick pick-up, so taking the time is always right here.
- A look is a time window; nothing reads "the first look is covered, go to the second now". A scripted throw goes
  into any coverage. The editor still shows the play with nobody throwing.
- The second pass of a play (a look from another player) depends on the first being caught on time; the example
  has none, and none has been tuned or measured beyond checking that it runs.
- Undo covers the play only (not the start or the defense settings), lasts for the visit, and exists only in the
  play workshop (the set workshop has none).

### G4e. Looks that move on, plays by situation, throws in the editor (Jason, 2026-12-23). Built 2026-12-23, waiting on Jason's checkpoint
My three questions and his answers: should a look move on as soon as it is covered ("1 yes, move on"); should a
team hold different plays for the pull, a turnover and near the goal line ("2 yes"); should the editor show timed
throws being thrown, so a second pass can be stepped through ("3 yes").

**The design:**
- **Move on when covered.** A "when open" look has a switch (on unless turned off): the thrower leaves it for the
  next look as soon as they judge it covered. Their judgment is their own estimate: the chance of the likeliest
  throw to that receiver, the mark aside. It is watched from 0.7 s into the receiver's cut (the last move they
  start before the look ends; earlier moves are the fake). Covered = the chance has fallen 20 points from the best
  it has been, or has never reached 30% two seconds into the cut, and has stayed so for 0.15 s.
- **Plays by situation.** A team has three places for a play: off the pull (and the brick start), off a turnover,
  and off a turnover within 20 yd of the goal line it attacks. Each is a play or nothing; near the goal line only
  the third is used.
- **Throws in the editor.** While editing, throws set for a time are thrown (nothing else is), and the game plays
  them out: the flight, the catch or the block. If the possession ends, the picture stops there and the status
  line says how; "Another run" rolls the dice again. Passes made so far are drawn on the field.

- [x] `plays.js`, `game.js`, `throwing.js`: the covered test and the switch; plays by situation
      (`offense.plays`); the editor's mode (`onlyTimed`). No play set = no change: `game.mjs 20` is 79.1%
      (1727/2184).
- [x] `playdrill.js`: the preview with throws (passes, where it ended); counts of looks moved on from, and when.
- [x] `play.html`: the switch on each look, the passes and the ending in the editor, "Another run".
- [x] `game.html`: three play choices per team (settings from the day before are carried over).
- [x] Tools (`looks=7:4!` keeps a look to its time; `goalplay=`), baselines in `docs/TESTING.md`.
- [x] Checks, docs, release.
- [ ] **Checkpoint with Jason.**

**What came out (2026-12-23; `docs/TESTING.md`):**
- The first covered test was the one a set's cutter uses to counter (the defender 1.5 m nearer the spot). It does
  not match what the thrower sees: against a defense sitting under the cut the throw was never on and the look
  was never called covered, and a spot placed far past the turn makes "nearer the spot" mean little. Replaced by
  the thrower's own estimate (see Lessons).
- With the example and looks "deep cut until 3 s, then the under cut until 5 s", the thrower leaves the deep look
  in 299 of 300 possessions, at about 2.4 s (the deep cut is not on), and throws the under at about 3.85 s: 51% goals. The result
  is the same with the switch off, because in this play the under cut is not open before 3 s anyway. So the
  switch works, but the example does not show a gain from it; a play where the second look is open early and
  briefly would.
- One look that is thrown (the under cut until 4 s) is unchanged by the switch: 298 thrown, 0 left, 48%.
- Plays by situation: the old rows are reproduced exactly when the same play is also given for the goal line.
  With no goal-line play, one team with the example still beats the same team without it 18–2 (84.8% against
  78.1%); both teams with it 84.3% completed, 1.41 turnovers a point, a goal on 41.4% of possessions.
- Two quick goal-line plays of mine (from 15 yd out) did no better than the plain stack (82%, 62% and 81% goals
  against 77%), and none was thrown to during the play. No goal-line example is shipped.
- In the editor a two-pass play (to player 7 at 3.5 s, then 7 to 5 at 5.0 s) can be stepped through; in the run
  shown first the second pass left at 5.9 s (no throw was physically there until then) and was hand-blocked;
  in three of four other runs the possession did not end on it.

**Weak spots (G4e):**
- "Covered" is one rule with four numbers of mine (0.7 s, 20 points, 30% by 2 s, 0.15 s), untuned. It needs the
  receiver's cut to be the last move before the look ends; a play whose look is for an earlier move is judged on
  the wrong one. It has only been exercised on the example.
- The editor throws only what is set for a time. A "when open" look is not thrown there, so a second pass after
  one can only be seen by running the play. One run is one roll of the dice: "Another run" shows the spread.
- No goal-line example, and the plain set scores 77% from 15 yd in the drill, so a goal-line play has little
  room to help yet. Near the goal line a team with no goal-line play runs no play at all.
- The situation is all that chooses a play: no choice by field position beyond the 20 yd line, by score, or
  now and then.

### G4f. Cuts that plant, and the curved around break (Jason, 2026-12-23). Built 2026-12-23; checkpoint answered the same day (G4g)
His words are in `docs/GAME-DECISIONS.md`. Two things, both about the model and not the playbook.

**What was wrong with the running (measured before any change, `tools/turns.mjs`).** A cutter told to turn only
began to slow *after* the turn point, and the braking took the whole grip budget, so they went straight on until
nearly stopped and only then turned. From top speed a 90° cut slid 3.9 m past the corner, dropped to 0.4 m/s, and
cost 1.75 s against a straight run; a 180° cut cost 2.3 s. A 90° cut cost three quarters of a full reversal. The
grip number itself (8 m/s², stopping from a sprint in a second and 4 m) is an athlete's; the slide came from not
planning the turn.

**The design (game code only: a new `src/game/move.js`; `src/core` is not touched):**
- **Turning and braking share the grip**, in proportion to what is asked (as the defenders already do), instead of
  braking first.
- **A cutter plans the turn.** They know where (or when) their cut turns, so they slow *before* it to the speed
  the turn can be taken at, and turn on the spot. That speed follows from the grip and the angle: the fastest a
  player can round the corner while staying within 0.6 m of it. A shallow turn is taken at nearly full speed, a
  square one at a jog, a reversal from a stop. Nothing says "45° is cheap": it comes from the grip.
- **A wet field** lowers the grip (and so the braking, the corner speeds and the defenders' reactions alike).
  One setting on the game page. It changes footing only: not the throws or the catches.
- **The curved break.** A throw can be released with the disc tilted so it bends: it starts wider of the marker
  and comes back to the receiver. The marker stops (or not) the line the disc *leaves* on, so the bend gets it
  past them. How much bend a thrower has, and how much it costs their accuracy, follow their break-mark skill.
  The flight is the same disc model as every other throw, tilted at release; the path it takes is what the
  defenders have to reach. Only for the around break, as asked (the inside-out could get the same later).

- [x] `tools/turns.mjs`: what a 45/90/135/180° cut costs, before and after.
- [x] `move.js`: shared grip, planned turns; used by set cuts, play moves, the break drill's cutter; shared grip
      also for going to a disc and for the marker running in.
- [x] Wet field: `cfg.field`, the "Field" setting on the game page, `field=wet` in `tools/game.mjs`.
- [x] The curved around break: `mark.js` (`markRead` with a bend; the line the disc leaves on is what is shown
      to the marker), `throwing.js` (the choice, the cost, the path the defenders have to reach, the tilted
      release found by flying it). The pages draw the line a thrown disc is flying.
- [x] Baselines: every table re-run and recorded (`docs/TESTING.md`). Jason's targets checked; not re-tuned.
- [x] Drill untouched (`smoke`, `batch 40`: 87 / 90 / 83), browser check, docs, release.
- [x] **Checkpoint with Jason** (answered 2026-12-23: see G4g).

**What came out (2026-12-23; `docs/TESTING.md`):**
- A turn's cost from a sprint: 45° 0.10 s (was 0.30), 90° 0.80 s (was 1.70), 180° 1.30 s (was 2.05). Before, a
  90° cut cost 83% of a reversal; now 62%, and a 45° cut 8%. The runner stays within 0.8 m of the path (was 2.6 m
  past the corner).
- The game as a whole hardly moved: 80.0% completed (79.1%), 1.85 turnovers a point (1.99). Every player got the
  shared grip, and only the cutter's own known turns are planned.
- Scripted cuts gained most: the example play with no looks scores on 58% of possessions (23%), ahead of no play
  (29%) for the first time. A team with the example now beats one without 15–5 (18–2): the plain set got better.
- The curved around: strong and elite throwers curve nearly every around, by 11–12°. In the drill, strong against
  a strong marker 86 → 91%, elite against strong 81 → 88%, strong against elite 75 → 87%. In games the same
  throwers complete curved arounds more often than straight ones (87% against 71%; 81% against 71%).
- Found on the way: the thrower was rating arounds against a marker still running in as if the marker shuffled
  (rated 0.01 taken away, got 0.26). Fixed in the read; without it curved arounds were completed 65% of the time.
- Wet field: 77.4% completed, 2.42 turnovers a point, 57 s a point, hucks nearly gone (13 against 56 in 20 games).

**Weak spots (G4f):**
- Average against average in the break drill is 84%, above Jason's "about 80%" (it was 80%). The cutter gets
  there sooner, so fewer throws meet the marker's change at stall 4. Not re-tuned: say so and ask.
- Only turns the cutter knows about are planned. A counter is made from whatever speed they are at, and it drifts
  wide (a 90° turn from a sprint with no warning goes 5 m off the new line). A play's move is only rounded when
  the next move starts before the spot is reached; otherwise they stop on the spot, even for a shallow turn.
- The fake in a set cut is smaller than it was (the braking is inside its time). Whether the fakes still move
  the defender enough has not been looked at; the set drill's goals went up, not down (30 → 35%, 48 → 56%).
- The defender plans nothing and already shared the grip, so the change favours the offense on scripted cuts.
  That is the real asymmetry (the cutter knows where they are going), but its size is a consequence of 0.6 m
  and 80%, which are mine.
- The curve: only the around. The numbers for who can bend it how far, and what it costs, are mine. The thrower
  takes the first 80% look, so where they already had one the curve shows as a sooner throw (1.8 s against 2.2 s
  for elite against elite), not as more completions.
- The wet field changes footing only, and its two numbers are mine. The loss of hucks was not looked into.
- The disc's line on the page runs on past the target to where it would land.

### G4g. The inside-out's curve, and rain on the disc (Jason, 2026-12-23). Built 2026-12-23; checkpoint answered 2026-12-24 (G4h)

Jason's answers at the G4f checkpoint: the inside-out gets a curve too, "but it is at a disadvantage for breaking
the mark since the angle moves it closer to the mark"; the break drill's 84% for average against average is fine,
"especially if most come late in the stall"; rain should change the disc too.

**The inside-out's curve.** The inside-out is the across-the-body release (for a break-side target under a
forehand force: a forehand let go on the open side, passing the marker on their open-side hand). Curved, it leaves
on a line turned further toward the break side, which is toward the marker, and bends back. So the marker takes
away more of it than of the straight one: that is Jason's point, and it follows from the same geometry as the
around (same turn, other release point). What the curve buys is downfield: the disc's path bows to the break side,
away from a defender who is on the open side of the receiver or of the lane. So the thrower weighs it as a whole
throw: the inside-out rated straight and curved, the curved one thrown only when the estimate is better by a
margin. Nothing says "curve the inside-out"; where it is not better it is not thrown.
- Same thrower's limits as the around (none at average skill, the flight's room, the cost in accuracy).
- The release is found by flying it, as for the around; the mark check at release uses the line it left on.

**Rain on the disc.** The "Field" setting becomes "Weather: dry / rain". Rain is the wet field plus a wet disc:
more drops and less accurate throws, for everyone, and the thrower's estimate knows it. Wind is not in the game
yet; it joins this setting when it comes (G7 as planned, or sooner if Jason wants).

- [x] Decisions recorded; where in the stall count the break drill's throws come (a column in `tools/breakdrill.mjs`).
- [x] `mark.js` `ioRead`; `throwing.js` rates the inside-out straight and curved; release, show, counts
      (curved arounds and curved inside-outs apart), the drill's log.
- [x] Rain on the disc: `rules.js` `WET_DISC`, `setTeams`, the estimate and the release; the setting's name.
- [x] Baselines re-run (rows without good throwers or rain are unchanged to the digit); drill untouched;
      browser check; docs; release.
- [x] **Checkpoint with Jason** (answered 2026-12-24, see G4h).

**What came out (2026-12-23; `docs/TESTING.md`):**
- Curving the inside-out does what Jason said at the mark: for a target 6 m to the break side and 8 m upfield,
  against a marker on the inside-out, the marker takes away 0.15 of the straight one, 0.29 of one bent 6°, 0.45
  of one bent 12°.
- So it is thrown rarely: 8 of 180 inside-outs by strong throwers in 20 games, 4 of 159 by elite throwers against
  strong markers; in the break drill never with the cutter uncovered. A tilted forehand bends the same way and as
  far as a tilted backhand in the disc model (checked: 5–7° at 8 m, up to 13° at 12–16 m).
- Rain, with the disc: completion per throw stays about 80% (the thrower knows and throws shorter), but a point
  takes 16.4 throws and 109 s with 3.36 turnovers (dry: 9.2, 47 s, 1.85), drops go from 119 to 329 in 20 games,
  and hucks disappear.
- The break drill's throws leave at stall 2 to 4 (mean 2.9 for average against average), not late.

**Weak spots (G4g):**
- **Rain makes the teams play short, which is backwards.** The thrower takes a throw early in the count only if it
  is rated at least 75%, and rates each throw alone. In rain no long throw reaches 75%, so they dump and swing
  until someone drops it. A real team throws long and plays defense, because it knows the chain of short passes
  will not hold. Needs the thrower to weigh a throw against what holding the disc is really worth in the
  conditions (Q19); best done with wind.
- The inside-out's curve has one benefit in the model (the path's bow) and it is small. If it should be thrown
  more, the model is missing why throwers choose it.
- The rain numbers (drops × 2, aim × 1.2) are guesses, and 20 games is a noisy sample in rain (16.4 throws a point
  with average throwers, 12.5 with strong ones).
- The break drill's marking plan by stall count mostly acts after the throw has gone (Q20).

### G4h. What the inside-out's curve is for, long throws weighed against the short game, the drill's count (Jason, 2026-12-24). Built 2026-12-24; checkpoint answered the same day (G4k)

Jason's answers at the G4g checkpoint (in `docs/GAME-DECISIONS.md`): the inside-out's curve "helps for longer
distance throws to the break side and for when peopl overplay the around side when marking"; weighing a long throw
against the chain of short passes: "yes as a strategy"; the break drill's count: "yes, simulate starting at stall
2"; wind next, and a workshop for dump sets (stages G4i and G4j below).

**The inside-out's curve.** His two cases are the two places where the curve's cost (its line is nearer the
marker) is nothing: a long throw's line is far from the marker, and so is any inside-out's when the marker stands
flat to stop the around. So the cost side was already right; what was wrong was that the curve was thrown only for
a gain downfield, and there is seldom one (see below). Three changes:
- *What the flight allows follows the throw's length.* A curve needs time in the air; the rule so far gave every
  firm pass 6°. Measured in the disc model with the release tilts the game uses, both spins: a firm pass can
  leave about 6° off the straight line at 8–10 m, 10° at 20 m, 12° at 25 m, 14° at 30 m. Still capped by the
  thrower's skill. For both curves.
- *The bow the estimate uses is the measured one*: 0.7 of a parabola's on a short pass (0.5 m at the middle of a
  12 m pass bent 12°), rising to 0.95 by 32 m (1.9 m at 30 m). It was the parabola's. For both curves.
- *The inside-out is thrown curved unless the flat one is clearly better* (rated 3 points likelier). This is a
  **rule**, and it replaces the opposite one (curved only if 3 points likelier). The reason for it: "inside-out"
  names the edge the throw is released with; a thrower who has it uses it. Where it is thrown then follows from
  the marker: close to its line, the flat one wins. And the tilt's cost in accuracy fades with the throw's length
  for this curve (in full to 12 m, none from 25 m): it is the edge a long pass is thrown with anyway (the disc
  model's own long releases lean that way, against the disc's turn-over), and in the disc model a tilted release
  is no more sensitive to release errors than a flat one at any length.
- [x] `mark.js` `bendRoom` by length, `bowOf`, `bendCost` for the inside-out by length; `throwing.js` the rule.
      Break throws of 20 m and more counted apart (`game.js`, `tools/game.mjs`).

**Long throws against the short game ("as a strategy").** A team setting ("Long throws: only when sure / weighed
against the short game"), off by default. A team that has it keeps count, during the game, of its patient short
passes (under 20 m, taken by the ordinary rule): how often completed, how many metres each completed one gains.
It starts the game as if it had already seen 30 at an average dry game's numbers (82%, 7 m). A throw that gains
more than one such pass is then also taken when its chance is at least the chance of making that ground by short
passes: completion to the power of the number of passes replaced (never under 25%). Nothing in it mentions
weather or distance.
- [x] The count (`game.js` `short`), the rule (`throwing.js` `shortGame`, `chainNeed`, `bestOption`'s `shot`), the
      setting (`sets.js` `offense.shots`, game page, `tools/game.mjs shots=chain`, `swap=1`).
- [x] Measured: one team with it against one without, 80 games dry and 80 in rain, each receiving first in half.

**The break drill's count.** "The count starts at" 0, 2, 4 or 6; default 2, his words. The cut and the thrower
are as before, so everything happens 2 later in the count: the throw comes around stall 5.
- [x] `breakdrill.js`, the page, `tools/breakdrill.mjs count=`; at 0 the average rows match G4g to the digit.

- [x] Baselines (every row with average throwers and "only when sure" is unchanged to the digit); drill
      untouched (87 / 90 / 83); browser check through the controls; docs; release.
- [ ] **Checkpoint with Jason.**

**What came out (2026-12-24; `docs/TESTING.md`):**
- Curved inside-outs, strong throwers, 20 games: 70 of 186 against a balanced mark (was 8 of 180), **154 of 279
  against a marker on the around**, 28 of 102 against a marker on the inside-out. Of throws of 20 m and more: 15
  of 30 (balanced), 33 of 55 (marker on the around). Elite throwers against a marker on the around: 197 of 259.
  So both of his cases show, the marker's stance more strongly than the length.
- Weighing long throws: the team that does it won 48 of 80 dry games and **66 of 80 in rain** against the same
  team without it. In rain the sure team threw 4 hucks in 80 games; the weighing team 379, completing 46%.
  The short game is nearly the same in both weathers (80% and 6.5 m a pass in rain, 82% and 7.0 m dry), so the
  rule's thresholds hardly move with the weather. What changes is that in rain no long throw is "sure", so the
  team that needs sure throws never throws one.
- The break drill at its new default (count from 2, marker on the inside-out, around from 4): average against
  average 91% (it was 84% with the count from 0, which is now the "around from 6" row), throws at stall 5.0 on
  average. Elite marker against average thrower 44%. The marker's change by count now matters in plain sight:
  changing at 2 or 3 gives up 99%, at 4 91%, at 5 86%, at 6 84%, never 88%.

**Weak spots (G4h):**
- The curved inside-out's benefit downfield is still small in the model. When the curve was weighed only for
  that, long ones were never curved: the defender who decides a long throw is the receiver's own, at the catch,
  and a bowed path does not change the catch. So how often it is thrown now rests on the rule above, not on a
  measured advantage. Completion with it is no better or worse than can be told from 20 games.
- A "straight" pass of 16–25 m in the disc model already leaves about 5° off its line (the table's releases lean
  against the turn-over). The marker's check ignores that for throws the thrower did not choose to curve. Not
  changed: it would move every calibrated number in the break drill.
- The weighing team wins dry games too (60%). At 80% a pass that is what the sums say, and it matches what is
  said of teams that complete 80%; but the thrower's ratings of long throws are a little high (deep cuts were
  66% against 77% rated in G2), so the edge may be flattered. Its long throws completed 60% dry, 46% in rain.
- A team's count of its own short game starts from a dry average even in rain; it takes a few points to learn.
- With the count from 2, the old targets were set on a different timing: 84% is now the marker's best plan
  (change at 6), and the page's default plan (change at 4) gives 91%.

### G4i. Wind (Jason, 2026-12-24: next, before the defensive stage). Built 2026-12-24; checkpoint answered the same day (G4k)

One wind for the field: a speed (8, 15 or 22 mph) and a direction (along the field either way, across either
way, at an angle), fixed for the game; the teams change ends after each goal, so each goes into it half the
time. On the game page under Weather, with an arrow on the field. It can be changed mid-game.

What wind is in the model (nothing else: nobody is told to play differently in wind):
- **The flight.** Every throw and pull is flown in the wind. Into it a disc climbs, slows and hangs; with it,
  it drops sooner and runs; across it, it drifts.
- **What the thrower knows.** The throw tables (which releases reach a distance, and how long they take) are
  built for the wind along each throw's direction, in 2 m/s steps, when the wind is set (half a second each). At
  release the aim and pace are corrected for the steady wind.
- **What the thrower cannot know: gusts.** The wind a throw flies in differs from the steady one by a gust (per
  axis, 20% of the wind: the drill's number). A gust moves a disc more the longer it is in the air (the drill's
  fit from the disc model: 0.36 m × flight time^1.44 for each 1 m/s), and the thrower's rating includes that.
- **The hand.** Aim error is 2% larger for each 1 m/s of wind (the drill's number).
- **The pull** is chosen for the wind (far down the field, hanging no longer than the team needs to run under
  it, not carried off to the side) and flown in it.
- **How strong the wind is to the disc.** The disc model is slowed more by the air than a real disc, so wind
  moves it more: a full throw of 57 m in still air goes 24 m into 15 mph and 84 m with it. A real pull loses
  about a third into 15 mph. The game's disc therefore feels 60% of the wind that is set (35 m into 15 mph, 73 m
  with it; `node tools/windrange.mjs`). A calibration of the flight, not a rule of play; mine, to be checked (Q24).
- Not changed: running, catching, the marker. No wind setting on the drill pages yet.

Steps:
- [x] `src/game/wind.js` (the wind, the tables by wind along a throw, the gust); `game.js` `cfg.wind`, `setWind`,
      counts by whether the offense is going with the wind, into it or across it.
- [x] `throwing.js`: the rating (tables, gusts, aim), the aim at release, the gust in the flight. `pull.js`.
- [x] Still-air games unchanged to the digit when wind went in (no new random draws in still air).
- [x] The page: wind and direction under Weather, the arrow, the numbers by wind direction.
      `tools/game.mjs wind=15 winddir=0` (`gust=0` for a steady wind), `tools/windrange.mjs`.
- [x] Measured: 8, 15 and 22 mph along the field, 15 across, 15 with rain, and a team that weighs long throws
      (G4h) against one that does not.
- [x] Baselines; drill untouched; browser check; docs; release.
- [ ] **Checkpoint with Jason.**

**What came out (60 games a row along the field, 40 otherwise; `docs/TESTING.md`):**
- Wind costs goals: 34.8% of possessions scored in still air, 30.4% at 8 mph, 32.3% at 15, 30.4% at 22,
  29.6% in a 15 mph crosswind. Points take 11.1, 11.1, 12.8 and 13.1 throws (9.1 in still air).
  Long throws nearly vanish for teams that throw only when sure: 2.7% of throws in still air, 0.4% at 15 mph,
  0.1% at 22.
- **Going with the wind is better from 15 mph up, and worse in a light wind.** Possessions scored with it / into it: 27% / 33% at
  8 mph, 35% / 30% at 15, 35% / 26% at 22. In a light wind the model has it the wrong way round from what is
  usually said. Why: a pass thrown with the wind has less air over it, drops sooner, and is caught or lost low;
  such passes are completed 78% against a rating of 86%, passes into the wind 82% against 87%. The
  thrower does not see that difference. Gusts are not the cause (the same with gusts off).
- **The team that weighs long throws against its short game wins in wind**: 56 of 80 games at 15 mph (30–10 and
  26–14), 30 of 40 at 22 mph, against the same team throwing only when sure. It does it downwind: going with a
  15 mph wind it throws 2.0 passes a possession, about one in eight of them 30 m or longer (half completed),
  and scores 41% of possessions against the other team's 37%; at 22 mph it completes 60% of its passes with the
  wind and still scores as often as the careful team there (33%). Into the wind it also scores more (37% / 40%
  against 29% / 32% at 15 mph; 34% against 20% at 22): the other team starts further back after a long throw that
  failed. Nobody told it to huck downwind.
- Rain and a 15 mph wind together (run before the handler change of G4j): 22 throws and 4.2 turnovers a point,
  nearly three minutes a point, 19% of possessions scored; 23% with the wind, 14% into it.
- Pulls: into 15 mph they land 26–37 m from the pulling team's line, with it 55–64 m (the target is the far
  goal line); across it they drift but mostly stay in.

**Weak spots (G4i):**
- The light-wind result above (downwind worse than upwind at 8 mph). The thrower's rating does not
  know that a downwind pass drops sooner; a thrower who did would float it more or throw fewer of them. Asked (Q24).
- The "60% of the wind" is one number set from one fact (a pull's length into 15 mph). If it is wrong, every
  wind setting is stronger or weaker than its label.
- Throwers are rated 3–8 points higher than they complete, as in still air; a little worse downwind.
- Nobody changes what they do for wind except through the ratings: no upwind zone, no choice of which end to
  take, the marker and the cutters play the same. Wind is not on the drill pages.
- Changing the wind on the page stops the game for 2–3 seconds while the throws are worked out again.

### G4j. The handler workshop: dump sets, 2-on-2 and 3-on-3 (Jason, 2026-12-24). Built 2026-12-24; checkpoint answered the same day (G4k)

Jason: "i also want to workshop dump sets for 2v2 and 3v3 with vert and ho handler sets".

Built as a mode of the set workshop (`set.html`), so the same sets, cards, draggable spots and saved sets serve:
- **On the field**: all seven (as before), 3 on 3 (the thrower and the set's first two handler positions, each with
  a defender), or 2 on 2 (the first handler position). Nobody downfield. A possession is then one reset: it ends
  when a pass is caught, or lost.
- **The count starts at** 0, 2, 4, 5 or 6 (for any size).
- **The handler sets**: the vertical stack's reset (behind, on the open side: up the line, then back); the
  horizontal stack's two handlers (either side of the disc: up the line / back, and swing / up the line); and a
  new preset, **Vertical stack, three handlers** (the reset, and a second handler level with the disc on the break
  side for the swing; four in the stack), also offered in the game.
- **The thrower takes an open reset from stall N** (a set option, off unless set): from that count a reset rated
  open is thrown without weighing it against keeping the disc.
- Numbers: resets caught, the count they were let go at, how many at 8 or later, where the disc went (upfield,
  across to the break side, to the open side, straight back), yards upfield and across.

Steps:
- [x] `setdrill.js`: `drill.small`, `drill.count`, players off the field, the rep ending on the first catch, the
      counts. `game.js` `setAt`: a position nobody takes stays empty.
- [x] `playbook.js`: the three-handler vertical preset; `thrower.reset`. `throwing.js` `takesReset`.
- [x] The page (two selects, the reset option, the rows, the log line); `tools/setdrill.mjs on= count= reset=`.
- [x] Found with it and fixed: a throw to a handler was led past the spot where their cut ends (see below).
- [x] Baselines re-run (the fix moves games); drill untouched; browser check; docs; release.
- [ ] **Checkpoint with Jason.**

**What came out (300 resets a row, the count from 5, disc in the middle; `docs/TESTING.md`):**
- Caught: vertical 2 on 2 97%; horizontal 2 on 2 89%; horizontal 3 on 3 86%; three-handler vertical 3 on 3 84%.
  No stalls. What goes wrong is the reset's defender getting to it (20–30 in 300) and drops (10–20).
- **They are thrown late: at stall 7.9–8.2 on average.** Taking "an open reset from stall 6" changes almost
  nothing, because before 8 the reset is not rated open: the thrower wants 75% until stall 6 (less after), and
  a covered handler 5–10 m away is rated under that until the cut has won a step.
- **Almost every reset goes to the open side** (the up-the-line cut, 77–87% of throws). The break-side handler in
  the horizontal set was not thrown to once in 300; in the three-handler vertical 35 times, half completed.
  The swing to a handler level with the disc is an around break past the marker, and it is rated low.
- From the open sideline the picture changes: 95% caught, 232 of 285 straight back and 45 across the field.
  From the break sideline 80%.
- The fix: with the thrower told to take the reset from 6, a quarter of the horizontal set's dumps were thrown
  away (67 of 300): the throw was led 5 m past the spot where the handler's back cut ends, while the handler
  was already slowing to stop there. A throw to a handler is now led no further than the end of their cut.
  One thrown away in 300 after. In full games this moved the horizontal stack most (it has three handlers):
  46.5% of possessions scored, from 41.9%; the vertical default 34.8%, from 35.1%.
- Also found: an out-of-bounds catch in the set workshop was counted twice (as a turnover and as a goal). Fixed;
  the 300-possession row moved from 35% to 34% goals.

**Weak spots (G4j):**
- The reset comes at 8, later than teams that look for the dump at 5 or 6. What would make it earlier is the
  thrower's judgment (how good a reset has to look, and when it is preferred to waiting), not the handlers.
  Asked (Q25).
- The break-side handler is nearly unused. Either the swing is rated too low past the marker, or the handlers'
  spots and cuts in the presets are not what a real set uses (a deeper swing spot would be an easier throw).
  This is what the workshop is for: the spots can be dragged. Asked (Q26).
- The same end-of-cut lead applies to handlers only. Downfield under cuts also end at a spot, and are still led
  along the run; changing that moves every baseline and was left alone.
- The handlers' defenders play the same person-to-person stance as everyone else; there is no "front the
  up-line" or "take away the swing" choice yet (the defensive stage, G5).


### G4k. After the G4h–G4j checkpoint (Jason, 2026-12-24): pulls and the wind's strength, hucks with the wind, the dump from stall 4, weighing as the default. Built 2026-12-24; checkpoint answered 2026-12-26 (G4l)

Jason: "1 good pull still gets to the endzone 70 yards from an elite puller, more like 60 from very good or 50
from good / 2 hucks are easier to throw farther / 3 depends on the set, but often looking at stall 4 / 4 I will
workshop it / 5 sure / 6 yes probably / 7 it is a small benefit under certain conditions".

- [x] **The wind's strength, from his pull numbers** (read as into a 15 mph wind). `FELT` 0.6 → 0.25 in
  `src/game/wind.js`; at 0.6 no release speed got a pull past 43 m into 15 mph. Wind tables are now built for the
  whole wind along the throw, half of it and none, each way (five tables, about 2 s, for any wind), so each wind
  speed is planned with its own tables (per whole m/s, 15 and 22 mph shared theirs).
- [x] **A puller's level per team**: good / very good / elite (`skills.pull`, a select on the game page, `pull=` in
  the tool). A pull has its own release speed (29 / 36 / 50 m/s, `PULLERS` in `pull.js`). Aimed 2 m into the far end
  zone. `node tools/pulls.mjs`: into 15 mph 50 / 60 / 69 yd on average; still air, unlimited, 61 / 74 / 84 yd.
- [x] **Hucks with the wind**: a throw's error goes with how hard it is thrown (`aimError` in `throwing.js`,
  `effort` in `wind.js`): 1.21 into 15 mph, 0.88 with it (1.09 / 0.94 at 8 mph, 1.35 / 0.84 at 22).
- [x] **The dump from stall 4**: `thrower.reset: 4` and handlers cutting from 4 in the vertical stack, the side
  stack and the three-handler vertical; none in the horizontal stack. From the count the thrower's look is the
  handler, and a reset rated 60%+ is taken.
- [x] **Two faults in the thrower's estimate** found on the way and fixed (see results).
- [x] **Weighing long throws is the default** (`shots: 'chain'` in `sets.js`); saved settings move once (`rev`).
  The break drill's thrower stays on its own rule.
- [x] **Break drill page starts with the marker changing at 6**; a saved page on the old start moves once.
- [x] **The inside-out's curve, narrowed**: the preference only at 20 m+ or against a marker off the inside-out's
  line.
- [x] Checks, docs, release.

**Results** (20 games unless said; `docs/TESTING.md` has the tables). The drill's `smoke` and `batch 40` are
unchanged (87 / 90 / 83), and the break drill's tables are unchanged to the digit.

- **The default game** (vertical stack; now weighing long throws, the dump from 4, a good puller): 76.3% of passes
  completed, 6.9 throws and 1.63 turnovers a point, 31 s a point, 38.0% of possessions scored, 15% of throws 30 m+
  (146 of 245 caught). Yesterday's default (only when sure, no count): 79.5%, 9.1 throws, 1.88, 47 s, 34.8%, 3% long.
  Points are a third shorter.
- **Weighing against only-when-sure, head to head (40 games):** vertical stack: the weighing team wins 31–9 (258
  goals to 207), and 40–0 in rain. **Horizontal stack: the sure team wins 26–14 (253 to 212).** In the horizontal stack the weighing
  team throws a quarter of its passes 30 m+ and completes 59% of them; a sure team there scores on 50% of its
  possessions (the weighing one on 37%). So the default is right for the vertical stack and wrong for the
  horizontal one. Not changed: Jason said yes to the default on my claim that it won everywhere, which I had
  measured with the vertical stack only. Asked (Q27).
- **The dump from stall 4.** First try, as planned: it cost the sure team 3 points of scoring. Throws to a handler
  cutting back were rated about 70% and completed 44–55%, blocked by the handler's own defender, who was *ahead* of
  the handler on the cut while the estimate assumed a defender follows behind. With that fixed (throws to handlers
  rated 85%, completed 85%) and with no throws to a cutter still in their fake, the count makes no clear
  difference in the vertical stack: 38.0% of possessions scored with it, 39.0% without; head to head 22–18, 238
  goals to 237. In the **horizontal stack** it is costly even after the fixes (a sure team: 50% of possessions
  scored without it, 32–37% with it): the thrower, turned to the handlers from 4, throws 36% of passes to them
  (22% without) and completes 68–71% of those (85% without); up-the-line cuts are completed about half the time
  against a rating of 77%. So the horizontal preset has no count. In the handler workshop (2 on 2, count from 2)
  the reset still goes at stall 7.2 on average with the count at 4, 7.3 without: turning to the dump at 4 does
  not make it open at 4.
- **Pullers (40 games, elite against good):** the team with the elite puller wins 25–15, 242 goals to 205.
- **The inside-out's curve** (strong throwers, by where the marker stands: on the inside-out / balanced / on the
  around): curved 42% / 53% / 64% of inside-outs (was 27 / 38 / 55). More, not fewer, because teams now throw long
  far more often and the preference holds for long ones: of inside-outs under 20 m 37 / 43 / 57% are curved, of
  20 m+ 47 / 61 / 70%.
- **Break drill:** unchanged numbers; the page now opens on the marker's best plan (84% for average against average).
- **Workshops** (300 possessions, 45 yd out): vertical set 34% goals, 81% completion (unchanged from 34%, 83%);
  horizontal set 44% goals, 76% completion (was 52%, 87%: it now weighs long throws; with `shots=sure` it is 52%);
  example play 53%, 86% (was 57%, 87%).
- **Wind at a quarter strength** (60 games each, both teams weighing; still air 38.0% of possessions scored):

  | Wind along the field | Possessions scored | With the wind | Into it | Hucks with / into |
  |---|---|---|---|---|
  | 8 mph | 32.4% | 33.2% | 31.5% | 234/442, 236/399 |
  | 15 mph | 29.4% | 31.3% | 27.3% | 304/557, 227/372 |
  | 22 mph | 30.6% | 38.2% | 20.7% | 169/332, 82/161 |

  Downwind is now the better end at every speed (at 60% it was the worse one at 8 mph). Teams throw long more
  often with the wind without being told to (22% of throws at 15 mph, against 11% into it) and take 2 throws a
  possession downwind against 3 to 4 upwind. 15 mph across: 29.6%. With rain as well: 25.4%. Two sure teams in
  15 mph: 35.2% with the wind, 18.5% into it, 14 throws a point. The weighing team beats the sure team 34–6 at
  15 mph and 37–3 at 22 mph (vertical stack). An elite puller against a good one at 15 mph: 27–13.
- **Pulls** (`tools/pulls.mjs`, 60 each, yd): good 60 still, 50 into 15 mph, 67 with it; very good 72, 60, 71;
  elite 76, 69, 72 (the aim, 73 yd, holds the long ones back; unlimited they go 61 / 74 / 84 in still air).

**Weak spots (G4k):**
- Weighing long throws loses with the horizontal stack. Either its sums are off there (a horizontal stack's
  short game completes about 86%, better than the 82% the sums start from), or that set's deep cuts are thrown to too
  readily. Not looked into.
- Throws to a handler in mid-cut are still overrated when the thrower is turned to them (up the line: 77% rated,
  about 50% completed). The defender of a handler stands downfield of them and is first to anything up the line.
  It is why the horizontal stack has no count. Belongs with the defensive stage (how a dump is covered) and Jason's
  own work on the handler spots.
- The three pull speeds are fitted numbers. An elite pull's 50 m/s is not a real release speed.
- 25% of the wind is fitted to pulls only. Whether a 15 mph wind now moves passes too little is not checked
  against anything.
- The reset count is "the thrower turns and takes 60%": there is no called dump (handler and thrower agreeing a
  cut), and no rule for the thrower to turn back upfield.

**Lessons (G4k):**
- A claim that a setting "wins everywhere" has to be measured with each set before it is offered as a default. It
  was measured with one.
- Mirrored games (both teams the same) hide what a strategy is worth: per-possession scoring can fall while the
  strategy wins head to head (a failed long throw leaves the other team a long field). Compare strategies head to
  head with `swap=1`.
- A new rule that makes the thrower do more of something is a test of the estimate for that thing. The dump rule
  found two faults in it within an hour; break the outcome down by kind of throw (rated against completed, and who
  blocked it) before tuning the rule.
- A background `&` after `cd dir && var=... && cmd` backgrounds the whole chain: the next line runs in the old
  folder without the variable. Put `cd` and assignments on their own lines.
- Wind tables on a grid of whole m/s gave 15 and 22 mph the same tables once the wind's share dropped. Grid
  values should follow the thing being varied.

### G4l. Why weighing long throws loses with the horizontal stack (Jason, 2026-12-26: "investigate"). Built 2026-12-26, waiting on Jason's checkpoint

Jason's answers to the G4k checkpoint: "1 yes into the wind / 2 investigate / 3 I need to play with it and see",
and a link to the 2-on-2 handler workshop (`set.html?on=2`, released first).

Steps:
- [x] A link that opens the handler workshop: `set.html?on=2|3` (`set=`, `count=`). Released 2026-12-26.
- [x] Log every throw of head-to-head games (weighing against sure), horizontal and vertical: rating, length, gain,
  count, where on the field, result, who won the point. Value each throw against what holding the disc was worth
  there (how often a sure team with the disc at that distance wins the point).
- [x] Fix what that shows: the sums must measure what keeping the disc is worth for this team's offense, not assume it.
  First as one number per set (too coarse, below), then as the set's scoring chances by distance from the goal line.
- [x] Head to head again, both stacks, rain and wind; the other sets; docs; release.

**What was wrong.** The sums asked whether a long throw beat "making the same ground by short passes", and took
the short game to be the team's passes under 20 m: about 82% completed, 7 m each, for every set. By that a 30 m
throw is worth taking at 43%.

- That is about right for the vertical stack: a sure team with the disc got 30 m farther (or scored) 38% of the
  time, 40 m 30%; the sums said 38% and 28%.
- It is far too low for the horizontal stack: its sure team got 30 m farther 58% of the time and 40 m 49%; the sums
  said 46% and 35%. Its patient game runs on 10–30 m passes at 80–90%, not on short ones. With the disc 40–50 m
  out a horizontal stack's possession scores 49% of the time, a vertical stack's 31%.
- Every throw valued against holding the disc (60 games head to head; "worth" = how often a sure team with the disc
  there wins the point): the weighing team's throws rated under 75% early in the count, horizontal: 1001 throws,
  68% completed, each cost 5.5 points of a point (holding 74, the throw 68); from 40–60 m out 9.6 each; in the
  first second of the count 6.9. Vertical: 1249 such throws, +0.3 each. Break-even chance for those throws:
  horizontal 73% (69–78% by where on the field), vertical 54–63% between 20 and 50 m out.

So with a horizontal stack a long throw pays only at about the bar the "sure" rule already has (75%); the weighing
team was taking them at 45–65%.

**The fix.** A weighing team goes by what its possessions come to from where the disc is (`groundOf`,
`chainNeed` in `src/game/throwing.js`): the set's seven numbers (`ground` in `src/game/playbook.js`, measured
with `node tools/ground.mjs`), bent by one power fitted to the game so far. The count of short passes is gone.

| Weighing against sure, head to head | Before (G4k) | One number per set | The set's chances by distance (kept) |
|---|---|---|---|
| Horizontal stack | 14–26, 212 goals to 253 (40 games) | 44–56, 551 to 612 (100) | 46–54, 569 to 590 (100) |
| Vertical stack | 31–9, 258 to 207 (40) | 26–14, 244 to 192 (40) | 61–39, 620 to 519 (100) |
| Vertical, three handlers | – | 24–16, 245 to 213 | 22–18, 234 to 223 |
| Side stack | – | 26–14, 252 to 216 | 26–14, 254 to 208 |
| Vertical, rain | 40–0, 280 to 104 | 39–1, 276 to 131 | 38–2, 273 to 119 |
| Horizontal, rain | – | 26–14, 250 to 221 | 25–15, 247 to 219 |
| Vertical, 15 mph | 34–6, 266 to 174 | 32–8, 265 to 183 | 34–6, 266 to 161 |
| Horizontal, 15 mph | – | 20–20, 233 to 234 | 17–23, 228 to 241 |

From 50 yd out a 30 yd throw now needs 70% with a horizontal stack, 50% with a vertical one, 54% with a side
stack, 56% with three handlers (all were 43%). Two weighing teams with the horizontal stack now throw 30 m+ on 16% of
their passes (was 26%), complete 75% of them (was 59%) and score on 51.1% of possessions (was 37.1%; two sure
teams 50.4%).

**Weak spots.**
- With the horizontal stack weighing is level with sure, not better (dry: 49% of the goals over 100 games; 15 mph:
  49% over 40). A difference of 21 goals in 1159 points is inside the noise (about 34).
- The sums count a failed throw as a lost possession and nothing more. Where the disc is lost matters: after a
  failed long throw from 40–50 m out the horizontal team was worth 27% of the point, after an average lost
  possession 35%. That puts the true break-even (about 75%) above the bar the sums set (about 67–70%). Not built.
- The seven numbers are the model's own results fed back to the thrower. They are right for the presets as they
  are today; `tools/ground.mjs` prints measured against stored, and has to be run again when the model or a preset
  changes. A set of one's own starts from the vertical stack's numbers.
- The valuing of throws against holding does not explain why weighing wins with the vertical stack: by it those
  throws are neutral (+0.3), yet the team wins. A team that plays this way is worth more from every later spot too,
  which a one-throw accounting cannot see.

**Lessons.**
- A rule that models what the alternative is worth (passes, completion, metres) was right for the set it was
  tuned on and wrong for another. Measure the thing itself (what possessions come to) where it can be measured.
- To find which throws lose, value each against holding the disc, by kind (rating, length, where, when in the
  count). The overall completion and scoring numbers did not show where the loss was.
- A 40-game head to head is good to about ±21 goals. A close call needs 100 games or more.
- When several runs are going, do not edit a module the later ones will load.

### G5. Defensive sets and marks workshop
- [ ] Marking plans that go by where the break threat is as well as by the stall count, with teammates calling the
      threatening break angle to the marker (Jason, 2026-12-22): a call takes time and can be late or wrong.
- [ ] Which mark to set, when, and for how long (by stall count, by field position, by who has the disc); how far
      the marker moves for a fake (Q13); matchups; stance per role; forces (home / away, middle, straight up).
      Same workshop format as G4.
- [ ] Poachers: a defender's job can be a lane or a space instead of a player.

### G6. Zone defenses
- [ ] Cup zones (3-3-1, 2-3-2) as sets of zone jobs; a simple zone offense.

### G7. Players
- [ ] Skills per player on both teams (speed, throwing, marking, breaking, and the rest), rosters; wind and rain.

### G8. A person plays
- [ ] Take over any player on this device: thumbstick, jump, dive, throw (reuse the drill's controls).

### G9. People join
- [ ] One host runs the game; others join over the internet with a link or code and each drives a player. A free
      relay for the connection; the argoshell account if one is needed.

### G10. Strategy lab
- [ ] Many games in a worker: compare sets and defenses, like the drill's batch.

## Known simplifications and weak spots (G1)

- No fouls, picks, travels, time-outs, substitutions, fatigue, wind or rain. All 14 players are the same apart from
  their team's mark and break skills.
- The pull is one throw (the farthest, most hanging release the arm has), always aimed at the middle 6 m in front of
  the goal line, with a direction error. No roller pulls, no choice of side. The receiving team knows at once where
  it will land; the nearest player (a handler if it is close) catches it. Dropped pulls are rare (1 in 136).
- The mark and the pivot: height isn't modelled (no high releases over the mark, no low ones under it). The
  thrower's fake is always the other release of the same throw; there is no fake of a different throw (a pump fake
  of the huck), and nobody downfield reacts to one.
- The marking plan goes by the stall count only. The marker doesn't read where the cutter is (unless the mark is set
  to "shift"), so in the drill the best count to change at (4) is whatever matches the script's timing.
- A balanced mark gives up a 16 m inside-out at about 30° to the break side nearly every time (95%), whatever the
  marker's skill: the throw leaves 0.3 s after it is lined up, before any marker can move. Probably too easy; in a
  game the cutter's defender would be in that lane.
- Skill against skill is not smooth everywhere: a strong marker holds an elite thrower to 74% but an elite marker
  only to 86%, because the elite thrower takes the first 80% look against the strong marker (1.9 s, 92 hand blocks
  in 400) and waits for a better one against the elite (2.9 s). The thrower's estimate doesn't allow for the marker
  being quick this time.
- With a thrower who takes a 65% look, or against a strong or elite marker, the thrower's estimate and the result
  part company by 10–15 points in either direction (see the tables).
- The game got harder for the offense with G3b: completion 78.5% (83.2% before), hand blocks up (47 of 428
  turnovers at the default, against 27 of 305), drops up by half. Under stance: 72% (76% before). Jason, asked
  whether to bring the marker's block rate down: no, breaks are hard until you are elite.
- Break throws complete nearly as often as open-side ones in the game (about 75% against 80% overall) and are 17%
  of throws: the defenders downfield don't yet sit on the open side enough to leave the break side free in the way
  real person defense does, so this share may be off in either direction.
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

- Before adding a new condition (wind), measure the range of the thing it acts on in the borrowed model. The disc
  model's full throw lost 58% into 15 mph; games built on that looked plausible but every wind was half again too
  strong. One table (`tools/windrange.mjs`) showed it in a minute.
- A chooser that scores candidates on a raw distance will pick a throw blown sideways or backwards. The pull's
  "range" was a length, not distance down the field; into a 22 mph wind the best pull went 80 m off to the side.
- Split a new statistic by the condition (with the wind / into it) and put the thrower's rating next to the
  result from the start: the surprise (downwind worse) and its cause (rating the same, result not) were both in
  the first table.
- A small-sided drill finds faults the full game hides. The dump led past the end of its cut happened in games
  too, but rarely enough (a handful of resets a game, most thrown at stall 8) to pass for noise; with only
  handlers on the field it was a quarter of the reps. When a new workshop shows an ugly number, print the throws
  behind it before tuning anything.
- A page that extends another (`SetDrill` on `Game`) inherits its bookkeeping: an override that calls `super` and then
  checks a phase can count the same event twice (the out-of-bounds catch counted as a goal). Check the count of
  reps before and after `super`.
- When a new kind of throw is "rare", find out which term of the estimate decides it before adding room for it.
  Giving long inside-outs three times the curve changed nothing: printing the straight and curved ratings side
  by side for each one showed the defenders' share was the same for both (the receiver's own defender, at the
  catch) and only the accuracy cost differed. The question for Jason was then about the rule, not the physics.
- Two readings of a short answer: write down the one built and the one not ("simulate starting at stall 2" was
  built as "the count is at 2 when the rep starts"; "as a strategy" as "a team setting"), and say so in the reply.
- A rule that compares a throw with "what the team usually gets" needs its "usually" measured on throws the rule
  did not choose, or it feeds itself: the short-game count leaves out throws taken on the weighing.
- Look at how the teams play, not only at completion. Rain left completion at 80% and looked harmless; throws a
  point (9 → 16) and hucks (56 → 2) showed the teams had changed to a style no real team plays in rain. A condition
  that changes every throw's odds tests the thrower's decision rule, not only the throws.
- When Jason accepts a number with a condition ("fine, especially if most come late in the stall"), measure the
  condition before recording the acceptance. It was false here (mean stall 2.9).
- A new control's id can collide with an old one (`field` was the canvas). `getElementById` then returns the
  canvas, setting `.value` on it "works", and a test that sets the value by script passes. Check pages for
  duplicate ids, and test a control through the element the person would touch. Caught after the first push of
  G4f (the wet field did nothing from the page for a few minutes).
- "They look like they are on ice" was not too little grip. The grip (8 m/s²) is an athlete's. It was two rules:
  nobody slowed before a turn they knew was coming, and the drill's motion rule (`applyControl`) gives braking the
  whole grip before any turning, which the drill's planner works around and a "steer at the new direction" rule
  does not. Measure a turn in isolation (`tools/turns.mjs`) before touching numbers.
- When a new kind of throw completes less often than the thrower rates it, compare the rating's parts with what
  happened at release before blaming the throw. The curved around's 65% was the marker's position at release
  (0.20 taken away against 0.07 rated), and straight arounds had the same fault, larger.
- A skill threshold decides who the baseline tables are for: with the curve starting below average skill, the
  average-against-elite-marker row moved 5 points off Jason's target. "Good throwers" meant above average.
- "Is the cutter covered" has two meanings that do not agree. For the cutter (a set's counter) it is whether the
  defender is nearer the spot. For the thrower it is whether a throw is on, and that follows the thrower's
  estimate, which climbs through a cut (about 0 for a second, then 26% → 66% → 88% over the next second) whatever
  the defender's distance to the spot. A look's "covered" has to be the second. And the estimate of the *best*
  throw flickers (the best by value is not the likeliest): use the likeliest, and make a change hold for a moment.
- A thrower and a marker who each follow a fixed rule lock into a rhythm, and the result then depends on which side
  of a threshold the timing falls: elite marker against weak thrower 56%, elite against elite 96%, in the same
  table. Spread in the timings (0.7–1.3× on the marker's reaction, 0.5–3× on how long a fake is held) smoothed it.
- A marker who can stand between the two release points and reach both makes fakes pointless. The reach has to be
  shorter than the thrower's step for a fake to exist at all: cover about 1.15 m against a 1.25 m step.
- When the time from decision to release stopped being a constant (a pivot can take 0.6 s), led passes arrived after
  the receiver had run past the spot: completion to an in-cut fell to 54% against an estimate of 86%. A pass is now
  refused if it would get there more than 0.25 s after the receiver.
- A drill's own rules can hide the thing it is for. The break drill's "wait for the cut" test was also true while
  the cutter stood waiting for the throw, so no throw could go to a standing cutter and the time to the throw was
  measured from the wrong moment; and some pairings never threw the break at all, they threw 22 m to where the
  cutter started. Both showed up only in a per-rep list (target angle, distance, lead, stall count), not in the table.
- Modules under `src/` run in the browser: no `process.env` there. Tuning hooks read from the environment have to
  come out before the page is opened.
- Trace one rep step by step (what is lined up, where the disc is, the marker's angle, the best throw and its
  threat) before tuning anything: each of the three faults above was visible in one printout.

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
- A body in the way beats an angle rule. With the mark as a body plus a step-out, "around" and "inside-out" came out
  of the geometry and so did the stance trade-off; the fixed 20–55° rule could never show either. But the first
  numbers (cover 1.25 m against a 1 m step) gave a blocked wedge only 25° wide: print the cone as a table by throw
  direction (a few lines of script) before trusting a geometric model.
