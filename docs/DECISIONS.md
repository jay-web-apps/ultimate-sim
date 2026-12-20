# Decisions

Newest first within each table. "Jason" decisions come from his messages; the second table holds choices made
during implementation that he hasn't reviewed yet. When he confirms or changes one, move it to the first table.

## Jason's decisions

| Date | Decision |
|---|---|
| 2026-12-19 | Throwing gets a tilt angle, which matters especially in the wind; the user can set the tilt instead of drawing the curved path. Throwing power is separate from accuracy. The user can set how huck-happy the AI thrower is. |
| 2026-12-19 | Publish the height strip (side view of the throw), and build a 3D view as an option. |
| 2026-12-19 | Approved: a defender sprinting with their back to the throw has a harder time jumping for a disc that comes over their shoulder; the cutter keeps running to a clear catch rather than coming back to contest a long shot by the defender. Then tune to the huck targets. |
| 2026-12-19 | Huck targets: a 45 yd huck to a receiver with 4 yd of separation should be completed about 60% of the time by an average thrower, 70% good, 80% very good, 90% elite. (Met 2026-12-19: 59 / 71 / 81 / 89%.) |
| 2026-12-19 | A route editor for cutters: predefine a cut with movements, and the receiver runs that route until the disc is in the air. |
| 2026-12-19 | Disc reading is an important player attribute. Each player shows a circle in their colour (an eye icon) where they think the disc will land. |
| 2026-12-18 | Record decisions, plans and tests in the repo as they happen, so work survives resets. Propose good practices as additions to the shared Jay web apps template, for his approval. |
| 2026-12-18 | A dive shows an animation in the direction of movement and propels the player that way. |
| 2026-12-18 | Control pad is a continuous round thumbstick. Controls sit below the field, not on it. On a phone, controlling a player goes full screen. |
| 2026-12-18 | More arm movement: players looked too casual. |
| 2026-12-18 | Add defenders to the stack on the force side, so it's clear which flights aren't viable. |
| 2026-12-18 | Standing still is a disadvantage when jumping; a good jump needs a slow approach toward the disc, and timing is a skill (catch at a percentile of the player's reach). It is easier to get a hand to a disc a few inches higher to block it than to catch it. |
| 2026-12-18 | Cartoon figures in the style of a restroom-sign person, to show jumps, layouts and changes of direction. |
| 2026-12-18 | A defender running into another player is a pick: illegal. A box says "Pick" and the play resets. |
| 2026-12-18 | The defender keeps a target position relative to the receiver (covering stance), set like the starting stance but separately. |
| 2026-12-18 | User-controlled mode: a control pad with movement, jump and dive; drag and drop the starting positions and the covering spot; step through the action. The cutter also gets a stutter step (a slow-down faked as a change of direction). |
| 2026-12-18 | The receiver can run a route drawn by drag and drop before simulating. |
| 2026-12-18 | Thrower mode: first click a spot, then draw an arc for the disc's shape; more accurate throwers hit the spot and curve more closely. An upside-down option (hammer/scoober) goes up and comes down faster and higher. |
| 2026-12-17 | Show disc height in feet. Catch height is a player attribute from 8.5 ft (shorter, poor jumper) to 11 ft (tall, high jumper). |
| 2026-12-17 | Defenders can jump to knock the disc away; an underthrown disc to a deep cutter with the defender underneath should almost always be defended. Implement all seven proposed contest improvements. |
| 2026-12-17 | Player presets (avg, fast, very fast) that can be jumped to or slid between. |
| 2026-12-17 | Show a refresh banner when a new version is deployed, so a cached copy is never mistaken for the latest. |
| 2026-12-17 | Host on GitHub Pages: public repo jay-web-apps/ultimate-sim. |
| 2026-12-17 | A key player attribute is the thrower's estimate of their own throwing ability, in general and in specific conditions. |
| 2026-12-17 | First scenario: 1-on-1 cutting. Disc at midfield, cutter and defender behind a stationary vertical stack in a straight line. The cutter tries to get open under (closer, more reliable) or deep (longer, less reliable); the defender denies under, deep, or both. A force: the thrower only throws to the force side. Known results should emerge rather than be baked in. |
| 2026-12-17 | Long-term goal: a 2D ultimate app for creating plays, simulating strategies, and teaching. Agent-based players with attributes (speed, acceleration, change of direction, endurance, throwing, quick catch-and-release), wind and rain, disc flight with curve and height (disc drawn larger when higher). |

## Made for Jason, not yet reviewed

| Date | Choice | Why |
|---|---|---|
| 2026-12-19 | Tilt physics: the spin rolls the disc at ROLL_K · airspeed² / release speed · CM (Hummel's moment), with ROLL_K 0.0625, fitted so a calm flat 25 m/s throw rolls about 5°/s early. The AI thrower is right-handed and throws forehands when the open side is right, backhands when left. Upside-down throws don't roll. | Jason asked for tilt to matter in wind; precession is the physical reason it does. The size of the effect is a judgement: straight 30 yd backhand needs 6° hyzer in calm, ~29° into 15 mph. |
| 2026-12-19 | Arm power is the top release speed. Presets: average 26 m/s (58 mph), good 30 (67), very good 30, elite 32 (72); about 50 / 60 / 60 / 65 yd max in calm air. Good and very good share an arm because at 28–29 m/s the 45 yd huck test jumped around (see PLAN limitations). | Chosen to keep Jason's huck targets: now 63 / 69 / 81 / 92%. |
| 2026-12-19 | Huck appetite: 0–100%, default 50% (value alone). At the ends, throws over ~20 yd get ±0.2 net value and a ±0.25 shift in the minimum completion estimate; the cutter plans by the same preference. | Lets a team be huck-happy without changing the thrower's honest estimate (the HUD still shows real value). 50% does best against all three defenses, as it should. |
| 2026-12-19 | The AI thrower's release choice now counts a flight arriving above 1.9 m as worse (1 s of defender margin per metre); the AI cutter lets a high disc come down when it safely can. | Flat max-effort hucks arrived high and were dropped on jumping catches, even from a perfect thrower. |
| 2026-12-19 | The 3D view is an option, off by default. It starts at release and stays until the next rep; the camera is 24 m behind and 13 m above the thrower, looking at the ground 26 m in front of them, and swings down from overhead over 0.6 s. Width is fitted 14 m downfield of the thrower (30 m on tall screens), so the near sides crop. Players are drawn at true size (1.8 m). It is a separate drawing path for the flight only, so setup, routes and aiming stay in the flat view. | Jason asked for a 3D option; off by default keeps the flat view the norm. A full 3D rewrite of every overlay wasn't needed to see height. |
| 2026-12-19 | The height strip is on by default, shows only once a throw is in the air, spans the canvas width along the bottom, and places players by their distance along the release-to-landing line, fading those more than 1.5 m off it. Reach bars show the most a player could reach (standing, top of a good jump), not whether they get there in time. | Answers "how high is it compared with them?" at a glance; time-to-reach would clutter it. |
| 2026-12-19 | Over the shoulder: a jump at a disc travelling the way a player runs loses up to 70% of its quality, scaled by how directly it comes from behind and the share of top speed they are running at. Applies to both players. | Jason's rule; 70% is a guess that, with the rules below, takes trailing-defender blocks on a 45 yd huck from about half to about 1 in 10 for a good thrower. |
| 2026-12-19 | The cutter gives up a clear catch to contest early only when it judges the defender's play at least 50% likely to work; among catch points it takes the earliest the defender can't reach before the disc (0.15 s margin), else the one where the defender is latest. | Jason's "keep running"; the sim has no boxing out, so being there first isn't enough. |
| 2026-12-19 | The thrower picks the flight path allowing for the defender running on at their current speed until they react. | It was picking line drives that passed right over a trailing defender. |
| 2026-12-19 | Distance error matched to direction error (release-speed error 1.0 × aim error / distance, was 0.6). | Hucks fail mostly by overthrows; at 0.6 a 9 m aim error still completed 63%. |
| 2026-12-19 | Long-throw error from a 4th-power term (`sigmaPerM4` 3.9e-7): per-axis error 0.8 m at 15 m, 1.7 m at 25 m, 2.3 m at 30 m, 4.3 m at 41 m for a good thrower. | Fits the huck targets while leaving short throws nearly as they were; deny under still drops about 5 points. |
| 2026-12-19 | Thrower presets: average 0.7×, good 1×, very good 1.5× (new), elite 2.5× accuracy; release time 0.3 / 0.2 / 0.17 / 0.15 s. Accuracy slider 0.5–3×. | Fitted with `tools/huck.mjs` to 60 / 70 / 80 / 90% (got 59 / 71 / 81 / 89%). |
| 2026-12-19 | Route points carry a pace (sprint 100%, run 75%, jog 45% of top speed) and an optional wait (0.5–2 s, the cutter slows into it and stands). A point is either a wait or a stutter, not both. | Lets a cut be set up as jog, plant, explode; covers the moves the request named. |
| 2026-12-19 | Routes are stored relative to the cutter's start and mirror with the force side. | Dragging the cutter shouldn't leave the route behind. |
| 2026-12-19 | Six built-in cuts: under, deep, in-out, out-in, jog-stutter-deep, stand-then-explode-under. Saved cuts live in this browser only. | A starting library; sharing cuts would need a server or URL state. |
| 2026-12-19 | Disc-reading error = (1 − read) × (half the gap between a straight-line extrapolation of the disc's current velocity and the true landing spot + random error with sd 0.08 m per metre the disc still has to go). Default read 70% for both players. | Misreads come from the physics a person misjudges (curve, slowdown, distance), and shrink as the disc comes down. At 70% a cutter loses about 4 points of completion against deny under compared with perfect reading; at 30%, about 17. |
| 2026-12-19 | The eye shows only during the flight, for AI players, once they have reacted to the throw. Circle radius 0.4 m + 2 × (1 − read) × the random sd. | Shows when the player is actually reading the disc; a person playing reads it themselves. |
| 2026-12-18 | A dive adds speed along the dive (to about 3 m/s more than the speed already going that way, capped at top speed + 2 m/s), keeps 30% of momentum in other directions, spends 0.3 s in the air, then slides to a stop at 9 m/s². A person playing is back up after 1.2 s. | Gives 2.5–3 m from a run; diving back against your run barely moves you. |
| 2026-12-18 | With the stick centred, a dive goes the way the player is running (downfield from a standstill). | Keyboard players often dive without steering. |
| 2026-12-18 | Picks count only before the throw. Once the disc is in the air, running into someone just costs time. | Mid-flight collisions with the new stack defenders were ending 37% of deny-under reps as picks. |
| 2026-12-18 | Stack defenders stand 1 yd to the force side and 0.4 yd under their stack player. They block with 80% of a typical defender's block skill, react after 0.12 s, and can reach at standing or standing-jump height. | Close enough to the lane to matter, without walling it off. |
| 2026-12-18 | The thrower's read counts a miss that drifts out of bounds as a turnover. | Its reads were ignoring sideline misses. |
| 2026-12-18 | On phones the page's own full-screen layout is used, plus the browser's full screen where allowed (not on iPhone). | iPhone Safari has no full-screen API for pages. |
| 2026-12-17 | A turnover costs 0.6 of a possession's value; throw vs hold is compared on that net scale. | Keeps the thrower from forcing low-odds throws. |
| 2026-12-17 | Throw error grows with the square of distance (`sigmaPerM2` 0.0012). Since 2026-12-19 a 4th-power term is added on top (see above). | Hucks far less reliable than short passes. |
| 2026-12-17 | Stack of 5, first player 8 yd from the thrower, 3 yd apart. | Typical vertical stack spacing. |
