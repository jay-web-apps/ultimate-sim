# Game page: decisions

Same layout as `docs/DECISIONS.md`, for the 7-on-7 game page only. Newest first.

## Jason's decisions

| Date | Decision |
|---|---|
| 2026-12-21 | Make a game page separate from the drill: a full 7-on-7 AI-controlled game. Offensive and defensive sets from presets (vertical, horizontal stacks), then zone defenses and poachers. Build it incrementally and well planned, with visible results before progressing far. Start with man defense, then progress outward. Plan thoroughly, ask him for decisions along the way, and record them in the repo. In the end one or more people can join and control individual players, or the AIs run the whole thing. The AIs don't have to be advanced: simple choices, to get something running. If the game crashes and burns it must not affect the drill page. |

## Open questions for Jason

Put to him at the G1 checkpoint. Until he answers, the "for now" column is what is built.

| # | Question | For now | Recommendation |
|---|---|---|---|
| Q1 | How should a point start: both teams already set with the disc at the brick mark, or a real pull (thrown, caught or landing, defense running down)? | Set start at the brick mark. | Keep the set start until sets and defenses work; add the pull in G7. |
| Q2 | When people join: over the internet from their own phones, or everyone in the same room? And is a free third-party relay service acceptable (the site has no server of its own), or would he rather set up a small backend? | Not built. The core is written so either works. | Internet, phones, a peer-to-peer link with a free relay for the handshake. |
| Q3 | After man defense, which comes first: offensive sets (horizontal stack, side stack), or zone and poaches? | Plan says offensive sets (G2), then man in depth, editor, poaches, zone. | As planned. |
| Q4 | The view: the whole field at once (players are small on a phone), or a camera that follows the disc? | Whole field; sideways on wide screens. | Add a "follow the disc" option when a person plays (G8). |
| Q5 | Should the drill page link to the game page? | No (the drill is untouched). The game page links to the drill. | A small link once he is happy with the game. |
| Q6 | How long is a game, and should teams have different skill levels by default? | To 7, both teams identical. | Keep, with settings. |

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
| 2026-12-21 | The mark: a throw within 20° of the marker's direction is hand-blocked 30% of the time, fading to none by 55°. The thrower treats it as 55% (a throw squeezed past a mark is also a worse throw). | Makes the force matter without forbidding break throws. The numbers are guesses; hand blocks come out too common (see GAME-PLAN). |
| 2026-12-21 | Thrower: passes are firm (about 15 m/s average, floated to at most 1.4× that flight time). Early in the count only a pass rated 75%+ is thrown; holding is worth the disc's position less 0.06, falling from stall 3; in the last 1.2 s anything is thrown. The disc is worth up to 0.06 less near a sideline than in the middle. | Tuned so the thrower's estimate matches results (82% expected, 84% actual; throws it rates 90%+ complete 92%) and throws are spread through the count rather than piling up at stall 7. |
| 2026-12-21 | The page follows the disc when the whole field would be drawn smaller than 7.5 px per metre (phones, narrow panes), with more field shown ahead of the offense than behind; the field lies sideways when the canvas is wider than tall. Blue and red teams; the names can be edited. Settings are kept in the browser. | Q4. |
