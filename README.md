# Ultimate cutting lab

A 1-on-1 cutting simulator: a thrower at midfield, a stationary vertical stack in front, and one cutter and one defender at the back of the stack. Throws go only to the open (force) side.

Live: https://jay-web-apps.github.io/ultimate-sim/

Run locally from this folder: `python -m http.server 8650`, then open http://localhost:8650.
Headless experiments: `node tools/batch.mjs 40 [wind=15 winddir=180 gust=0.2 rain=0.5 react=0.15 reads=0 bskill=1.3 bwind=0.5 preset=denyDeep]`.

## The 7-on-7 game (`game.html`)

A second page, separate from the drill: two AI teams play a full game on the whole field. So far: an offensive set
(vertical, horizontal or side stack, or one made in the set workshop), optionally set plays off a dead disc
(from the play workshop: one for the pull, one for a turnover, one near the goal line), a choice per team of weighing
long throws against keeping the disc (the default) or taking them only when sure, each team's puller (good, very good or elite), and the weather (rain; a wind of 8, 15 or 22 mph
along or across the field), against person-to-person defense; the force, the covering stance and the mark (where the marker stands, and how good the teams
are at marking and at breaking it) set per team and changeable mid-game; points start with a pull. It uses
the drill's player physics, disc flight and contest rules, with simple decision rules on top. What is scripted and
what emerges, the staged plan (sets, poaches, zones, people joining) and the open questions are in
`docs/GAME-PLAN.md` and `docs/GAME-DECISIONS.md`. Check it with `node tools/game.mjs 20`.

### Break the mark (`break.html`)

A drill that belongs to the game: a thrower with a marker on and one cutter coming in on the break side. The thrower
pivots to line up a release, the marker shuffles to stop it, and the throw comes from the other side if the pivot
beats the marker back. Settings for the force, the mark and a change of mark at a stall count, both skills and how
good a look the thrower waits for.
Check it with `node tools/breakdrill.mjs 400`.

### The set workshop (`set.html`)

Where an offense is built. A set is six positions; each has a place to stand and an ordered list of named cuts (the
one it wants, then its counters). The page runs one possession of the set over and over from a start you choose,
shows which options get thrown to and how often they work, and lets you drag positions and cut spots on the field.
Sets saved there can be run by either team in the game. Check it with `node tools/setdrill.mjs 300`. With **On the field** set to 3 on 3 or 2 on 2 it is the handler workshop: only the thrower and the set's handlers, each
covered, the count starting late, one reset (dump) a possession.

### The play workshop (`play.html`)

Where a set play is scripted for all seven players. The field is paused on a moment of the play; step half a second
at a time, drag players to where they line up, and drag from a player to where they run from that moment. The
defenders shown are the simulation's, reacting to the play so far. Then run it and see who gets the disc and how
often it works. The thrower throws what they judge best, unless the play has looks: an ordered list of who the disc
goes to, each either when open until a time (moving on sooner if the thrower judges it covered) or thrown at a set
time. While editing, throws set for a time are thrown and played out, so a second pass can be stepped through. Undo
and redo cover every edit. A saved play can be given to a team in the game for one of three situations: off the
pull, off a turnover, and off a turnover near the goal line.
Check it with `node tools/playdrill.mjs 300 looks=7:4,3@5`.

## Deploying
Pushing to `main` redeploys the site. Run `node tools/stamp.mjs` before committing: it stamps a new version, and pages still running older files then show a "newer version available" banner whose Refresh button re-downloads every file. (GitHub Pages lets browsers keep files for 10 minutes.) The running version shows next to the rep number.

## What is set in place vs. what emerges

**Set in place (model inputs)**
- Player physics (`src/core/physics.js`): top speed, acceleration that tapers toward top speed, braking, and a grip budget shared by turning and braking. Change of direction costs whatever the grip budget makes it cost.
- Defender (`src/core/agents.js`): sets up on a starting stance and, once the cutter moves, holds a covering stance relative to the cutter (toward the thrower / toward the open side). It matches the cutter's velocity rather than chasing them, sees the cutter after a reaction delay, and anticipates a little. A stutter step looks like a plant to cut back; how much the defender reads it that way is its "bites on fakes" attribute. It steers around stack players: running into one is a pick, which stops play and resets the rep.
- Disc flight (`src/core/flight.js`): Hummel and Hubbard lift and drag coefficients, with the disc's attitude held fixed. Roll makes the disc curve. Wind enters through the air-relative velocity.
- What a possession is worth (`config.js`, `possessionValue`): the chance of scoring from a field position. A turnover gives the other team that chance from where the disc ends up.
- The thrower's *belief* about their own accuracy (`evaluate.js`). It is separate from their actual execution error (`sim.release`), and the self-assessment sliders can make it over- or under-confident.

**Emerges (not scripted)**
- Where the cutter goes. Each 0.2 s the cutter tries 480 one- or two-part runs (12 directions, optional direction change or stop). It simulates the defender's response to each and keeps the run that gets the thrower to throw the most valuable pass soonest.
- When and where the thrower throws: lead passes along the cutter's line, thrown when the pass is worth more than holding the disc.
- How the throw flies: at release the thrower tries several throws (speed, angle, tilt) in the real wind and picks the one the defender has the worst chance of reaching, preferring ones that arrive at a catchable height.
- Tilt and wind: the disc's spin turns its pitching moment into a slow roll (Hummel & Hubbard's Ultra-Star data): a throw turns over early and fades late. The roll grows with airspeed, so into a headwind a throw turns over much more and needs more hyzer; downwind it hardly turns. A straight 30 yd backhand needs about 6° of hyzer in calm air and about 29° into 15 mph. The AI thrower is right-handed and throws the open side's throw (forehand when the open side is right).
- Arm: the thrower's top release speed, separate from accuracy. It sets range and how flat a long throw can be; a weaker arm has to float a huck, which gives the defender time.
- Huck appetite: how much the AI thrower likes the long ball, beyond its value. 50% judges hucks on value alone; higher throws them at worse odds, and the cutter, playing to the thrower, runs deep more.

## The stack's defenders
Each stack player has a defender standing on their force side. They don't move, but any throw that passes within their reach, at standing or standing-jump height, can be knocked down. The thrower's read allows for them (with its own aim error), and the AI thrower picks curves and heights that keep clear of them. Running into one before the throw is a pick, just like running into a stack player. Once the disc is in the air a collision only costs time: the pass stands.

## Contesting the disc (`src/core/contest.js`, `sim.resolveDisc`)
- The disc's path is checked in slices each step, so it cannot skip past a player's reach.
- Players can make a standing play, a jump or a layout. Catch height (8.5 to 11 ft) is the top of a jump with a good approach. Standing still gets only about 70% of the jump; a few steps into it at 2.5 to 5 m/s gets all of it; a flat-out sprint a little less.
- A jump is timed: the player takes off and rises and falls over 0.55 s, and only reaches the disc if it arrives near the top. AI players gather and take off to peak as the disc arrives, off by a random error that shrinks with their jump-timing attribute. Catching at full stretch is less sure than a chest-high grab; a defender can get a hand to a disc a few inches higher than they could catch it.
- When both players are there, the one with better position on the disc plays it first; a failed block can still tip it.
- During the flight, whoever is nearer the landing spot holds their ground and the other cannot run through them.
- A defender sprinting away from the thrower reacts to the release later than one who can see it.
- The thrower's read considers short, long and wide misses separately, and assumes the defender keeps shadowing the cutter and can jump at a disc passing overhead.
- Throw error grows with distance, steeply past about 25 m, so hucks are far less reliable than short passes; it is fitted so a 45 yd huck to a receiver 4 yd clear is caught about 60 / 70 / 80 / 90% of the time for average / good / very good / elite throwers (`node tools/huck.mjs`). Throw and hold are compared on the same net-value scale.
- A jump at a disc coming over the shoulder of a running player is much less sure, so a trailing defender rarely gets a hand on a well-led huck, and the cutter keeps running to a clear catch rather than coming back to contest it.

## Seeing height
The disc is drawn larger and lifted off its shadow as it rises. During and after a throw, the **height strip** along the bottom of the field shows the flight from the side (height in feet against distance in yards), with a bar for each player at their distance along the throw: solid up to their standing reach, pale up to the top of a good jump, faded the further they are to the side of the disc's line. Turn it off under Show.

**3D view** (Show → "3D view once the disc is thrown", off by default): when the disc is released the camera swings down from overhead to behind the thrower over 0.6 s. Players are drawn at true size for their distance, and the disc at its real height with its shadow, a dashed line down to the ground and the whole flight path in the air (flown part solid, the rest dashed). The next rep starts flat again, so dragging players and drawing routes work as before.

## Reading the disc
Disc reading (0–100%, cutter and defender) is how well a player judges where a disc in the air will come down. A poor reader's guess is off in two ways: they partly extrapolate the disc's current flight in a straight line, missing its curve and the way it slows, and they misjudge it at random by an amount that grows with how far the disc still has to go. Both errors shrink to nothing as the disc comes down. AI players chase the path they believe in, so a misread shows up by itself: arriving late, overrunning, or having to jump or lay out. During the flight each AI player shows an eye in their colour where they think the disc will land, inside a circle as wide as they are unsure. A player you control shows none; you read it yourself.

Diagnostics: `tools/contest.mjs` (does the defender get plays on the disc), `tools/calibdepth.mjs` (thrower's read vs results), `tools/cushion.mjs` (deny-deep cushion sweep).

## Playing it yourself ("Who plays")
- On a phone, choosing to play a player goes full screen with the field on top and the controls below; the Full screen button does the same anywhere.
- Cutter: AI, a route, or you on the control pad.
- Routes: pick a built-in cut (under, deep, in-out, out-in, jog-stutter-deep, stand-then-explode-under) or click points on the field. Drag a point to move it, double-click for a stutter step, right-click to delete. The table under the menu sets each leg's pace (sprint, run, jog) and a wait at a point (the cutter slows into it and stands). The cutter runs the route until the disc is thrown, then plays the disc. Routes are kept relative to the cutter's start, so they move when you drag the cutter and mirror when the force flips. "Save as…" keeps a cut in this browser.
- Defender: AI, or you on the control pad. The pad is a round thumbstick below the field (push it any way, further for faster), or arrows / WASD, Space jump, Shift dive, F stutter (cutter only). A dive goes the way the stick is pushed (or the way you're running, with the stick centred): the player launches off the ground for about 0.3 s, adding speed that way, then lands and slides to a stop, about 2.5–3 m from a run. Momentum the other way can't be turned in one push, so diving back against your run only gets you about half a metre. You're back up after 1.2 s. The AI lays out toward the disc the same way.
- Thrower: AI, or you. Pick backhand, forehand or upside down (hammer / scoober), click the target, then either draw the path to bend it (the bar says what release tilt that needs) or set the tilt yourself (the bar says how it will bend), then Throw. The dashed preview is the flight in the wind as expected; the thrower's accuracy sets how close the spot and the shape come out.
- Before Play, drag the cutter and defender to set their starts and the red × to set the covering spot.
- `tools/figures.html` shows every figure pose.

## Known limitations
- The defender only holds a stance and follows. A cutter who takes several seconds of set-up moves usually shakes them completely, so with the default presets the defender almost never gets a play on the disc. The defender needs its own decision-making (when to give ground, when to commit, when to poach the lane).
- The hold-or-throw rule is a hand-set curve over the stall count. In strong wind it decides most of the outcome (late short dumps). A better model would learn what holding is worth from simulated outcomes.
- The thrower's completion estimates are calibrated overall in calm air, but are overconfident on hucks against a deep-side defender. The plan is to fit the "accurate" belief to the simulation's own outcomes, and then make self-assessment an offset from it.
- One cutter, an immobile stack and stack defenders, no mark body, no endurance.
- The thrower's read checks the stack defenders against a straight line to the target; a throw curved around them is judged a little more harshly than it really is.
- The thrower judges a pass as if the cutter reads the disc perfectly, so with a poor-reading cutter the thrower is overconfident. Disc reading barely matters for the defender yet, because the AI thrower rarely gives them a play.
- Hucks are judged nearly hopeless (a 45–50 yd throw to a cutter 4 yd clear: about 10%), so a deep route is almost never thrown to. This comes from the throw-error setting for long throws, which hasn't been checked against real hucks.
- The upside-down throw uses the right-way-up disc coefficients with the lift reversed and no roll in flight. It goes up and comes down steeply as it should, but it isn't fitted to real hammer data.
- The size of the in-flight roll is a judgement fitted to typical flights, not measured; the spin rate is assumed to grow with release speed.
