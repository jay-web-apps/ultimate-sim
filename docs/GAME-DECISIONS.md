# Game page: decisions

Same layout as `docs/DECISIONS.md`, for the 7-on-7 game page only. Newest first.

## Jason's decisions

| Date | Decision |
|---|---|
| 2026-12-22 | **Marking gets a body model**, and the page shows a throw cone for what is realistically open as the mark shifts to take away the inside-out break versus the around break. Marking and breaking the mark are player skills. |
| 2026-12-22 | **Running the offense:** each position has a list of preferred and backup options that defines how things flow. We will probably need specific additional drills to workshop that kind of UI and to define sets. The same goes for defensive sets and for which marks to set, when, and for how long. |
| 2026-12-22 | Q1: add an option for pulls, keep the brick-mark start as an option. |
| 2026-12-22 | Q2: people join over the internet through a free relay; use the argoshell account if an account is needed. (His words: "use argoshell at gome.of needed"; read as "if needed". Confirm when G9 starts.) |
| 2026-12-22 | Q3: first, be able to designate the handler positions and the cuts with their counters (read as counter cuts: the backup when the first option is covered). Before zones, poaches and more preset sets. |
| 2026-12-22 | Q4: the whole-field and follow-the-disc views are good for now. |
| 2026-12-22 | Q5: the drill page can link to the game. |
| 2026-12-22 | Q6: it should be possible to set skills for the two teams' players; that comes later. |
| 2026-12-21 | Make a game page separate from the drill: a full 7-on-7 AI-controlled game. Offensive and defensive sets from presets (vertical, horizontal stacks), then zone defenses and poachers. Build it incrementally and well planned, with visible results before progressing far. Start with man defense, then progress outward. Plan thoroughly, ask him for decisions along the way, and record them in the repo. In the end one or more people can join and control individual players, or the AIs run the whole thing. The AIs don't have to be advanced: simple choices, to get something running. If the game crashes and burns it must not affect the drill page. |

## Open questions for Jason

Q1–Q6 (2026-12-21) are answered above. Open now, for the offense playbook (stage G3):

| # | Question | Recommendation |
|---|---|---|
| Q7 | How is one option described: picked from named cuts (under, deep, break-side in, up the line, swing, give-and-go) with a spot you drag, or drawn point by point like the drill's route editor? | Named cuts with a draggable spot first; drawn routes later. |
| Q8 | What moves a player from the preferred option to the backup: a count (not thrown to by stall N, or N seconds into the cut), reading that the defender has it covered, or both? | Both: covered, or timed out. |
| Q9 | Does the thrower follow a list too (first look, second look, dump at stall 6), or keep choosing freely by value among whoever is open? | A look order that raises or lowers how willing they are, not a hard script. |
| Q10 | The workshop for sets: a third page that runs one possession from a chosen start (disc spot, force) over and over, like the drill, with the playbook editor beside it? | Yes, and the game page loads the sets saved there. |
| Q11 | "Cuts with counters": counter cuts (backups), or cuts on a count (timing)? | Read as counter cuts; say if it meant timing. |

## Made for Jason, not yet reviewed

| Date | Choice | Why |
|---|---|---|
| 2026-12-21 | The game reuses the drill's player physics, disc flight, throw error, and reach / jump / layout rules by importing them, and has its own simpler AI and its own multi-player version of the disc contest. | One model of the sport, two pages; nothing in the drill changes. |
| 2026-12-21 | One version stamp for the whole site: `tools/stamp.mjs` now also lists `game.html`. A game-only release makes open drill pages offer a refresh. | One release procedure; the alternative was a second stamp tool. |
| 2026-12-21 | A game is to 7, team 0 ("Blue") receives first, the team scored on receives next and the teams swap ends. A point starts with the disc at the receiving team's brick mark (20 yd out), both teams set, after a 1.5 s pause. | Enough rules for a game to make sense; the pull is Q1. |
| 2026-12-21 | Turnovers: the disc is played from where the play ended, brought in to the sideline and out of either end zone to the goal line; the nearest player picks it up with no stoppage. The stall count starts when the marker is within 3 m (or after 3 s) and a stall is at 10. | Standard rules, minus the walk to the disc. |
| 2026-12-21 | Vertical stack: front of the stack 10 yd downfield of the disc, 3 yd apart, in the middle of the field pulled 35% toward the disc; the reset 4 m behind and 5 m to the open side (the break side if there is no room). Players 1 and 2 of each team are the handlers. | Typical spacing; all in `src/game/sets.js`. |
| 2026-12-21 | Cutting rules: the player who has waited longest cuts, back of the stack first; the next goes 1.7 s later, at most two at once. A cut is a 0.4–0.8 s fake, then under (to a spot 6–11 m to the open side of the disc) or deep. The cutter goes away from the side the defender is on; with the defender level, 30% deep (70% if a teammate is already cutting under). An under cut waits at its spot until 2.6 s, a deep cut runs 3.6 s, then the cutter clears to the break side and rejoins the stack. The reset starts cutting at stall 4.5: up the line or back, away from its defender, after a short fake. | Simple, as asked. These are the scripted part; whether a cut is open and thrown to is not. |
| 2026-12-21 | Man defense: each defender covers the opponent with the same number. Stances: level (1.5 yd to the open side), under (1.5 yd under, 1 yd open), deep (3 yd deep, 0.5 yd open). A defender whose player is level with or behind the disc stands 1.5 m downfield of them. The marker stands 1.1 m from the thrower, 30° downfield of straight across, on the break side. | Same stances as the drill's deny both / under / deep. |
| 2026-12-21, replaced 2026-12-22 | ~~The mark: a throw within 20° of the marker's direction is hand-blocked 30% of the time, fading to none by 55°; the thrower treats it as 55%.~~ Replaced by the body model below. | |
| 2026-12-21 | Thrower: passes are firm (about 15 m/s average, floated to at most 1.4× that flight time). Early in the count only a pass rated 75%+ is thrown; holding is worth the disc's position less 0.06, falling from stall 3; in the last 1.2 s anything is thrown. The disc is worth up to 0.06 less near a sideline than in the middle. | Tuned so the thrower's estimate matches results (82% expected, 84% actual; throws it rates 90%+ complete 92%) and throws are spread through the count rather than piling up at stall 7. |
| 2026-12-21 | The page follows the disc when the whole field would be drawn smaller than 7.5 px per metre (phones, narrow panes), with more field shown ahead of the offense than behind; the field lies sideways when the canvas is wider than tall. Blue and red teams; the names can be edited. Settings are kept in the browser. | Q4. |
| 2026-12-22 | Mark geometry: the marker stands 1.1 m from the thrower. The release is a step to the side of the throw line: 0.75 m (weak at breaking) to 1.25 m (elite), 1.0 m average. The marker stops what passes within 1.15 m (weak) to 1.85 m (elite) of their body, 1.5 m average, fading over ±0.35 m. At full cover a throw is hand-blocked 15–35% of the time (25% average) and its aim error grows by up to 80% (average breaker). The across-the-body release (the inside-out) is used when it is clearly more open and costs 10% accuracy. | Chosen so an average mark takes away a wedge about 55° wide and an elite breaker shrinks it to about 25°. All guesses to be tuned against what Jason sees. |
| 2026-12-22 | Marking stances and their angles (downfield of straight out to the break side): balanced 40°, take away the around 20°, take away the inside-out 58°; "shift" goes onto the line to the nearest player on the break side (a moving one counts as 8 m nearer), between 15° and 68°. Default: balanced. | Four clear options to compare; G4 turns this into rules for which mark, when, and for how long. |
| 2026-12-22 | Skill levels shown as Weak / Average / Strong / Elite (0.2 / 0.5 / 0.8 / 1.0), set per team for now and stored on each player. | Jason: skills per player come later. |
| 2026-12-22 | A throw counts as a "break" when its target is at least 1.5 m to the break side of the thrower with a marker on; "around" if released on the natural side, "inside-out" if across the body. | Needed something countable to compare stances. |
| 2026-12-22 | The pull is the default way to start a point (Jason asked for the option; brick stays in the Game settings). The puller is the pulling team's player 4. Aim: the middle of the field, 6 m in front of the receiving goal line; direction error about 7°. A pull that lands in bounds untouched is played from where it lands (from the goal line if in the end zone); out of bounds, from the brick mark. | Pull as default reads more like a game; say if brick should be the default. |
| 2026-12-22 | The disc now leaves from the release point (a step to the side of the thrower), not from the thrower's centre. | Follows from the body model; makes the fan and the throw agree. |
