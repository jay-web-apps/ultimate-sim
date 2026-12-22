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

### G4. Offense playbook and the set workshop (Jason: first, before zones and poaches)
Each position gets a place to stand and an ordered list of options: the preferred cut and its backups (counters).
How a possession flows comes from those lists, not from one hard-wired vertical-stack rule. Decided 2026-12-22:
options are named cuts with a spot you drag; a player moves to the backup when the option is covered or has timed
out; the thrower has a preference order, not a script; the workshop is its own page.
- [ ] Data model in `sets.js`: positions (handlers designated), each with options `{cut, spot, when, gives way to}`.
      The G1 vertical stack rewritten as one such set, giving the same numbers.
- [ ] Throw-and-go as a named option for the thrower's position (Q12), set up by the pivot of stage G3.
- [ ] A **set workshop** page (a drill): one possession from a chosen start (disc spot, force, defense), run over and
      over, with the playbook editor beside the field. Drag positions, pick and order options, see which options
      get used and how often each works.
- [ ] Horizontal stack and side stack as presets built with the same editor.
- [ ] The game page loads saved sets.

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
