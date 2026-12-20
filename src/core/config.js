// Units: metres, seconds, radians internally. The UI shows yards and mph.
export const YD = 0.9144;
export const MPH = 0.44704;
// A good thrower's top release speed (m/s): see thrower.power.
export const DEFAULT_POWER = 30;
export const FIELD = { width: 40 * YD, length: 110 * YD, endzone: 20 * YD };

// Defender stances. `under` = distance toward the thrower (negative = deep side),
// `open` = distance toward the open (force) side. These are the ONLY things a
// defensive strategy sets: where it sets up relative to the cutter, and (as
// `cover`) where it tries to stay once the cutter is moving. The presets use the
// same spot for both.
export const DEFENSE_PRESETS = {
  denyUnder: { label: 'Deny under', under: 1.5 * YD, open: 1.0 * YD },
  denyDeep: { label: 'Deny deep', under: -3.0 * YD, open: 0.5 * YD },
  denyBoth: { label: 'Deny both (level)', under: 0, open: 1.5 * YD },
};

export function defaultAttrs(role) {
  const base = {
    vmax: 8.0, // top speed, m/s
    aAcc: 8.5, // acceleration from standstill, m/s^2 (tapers toward top speed)
    aBrake: 8.0, // deceleration, m/s^2
    aGrip: 8.0, // total grip budget (turning + braking), m/s^2
    reach: 1.0, // horizontal reach, m
    standZ: 2.3, // highest point reachable without jumping, m
    jump: 0.6, // vertical jump with a good approach, m (standing still gets ~70% of it)
    layout: 1.0, // extra horizontal reach when laying out, m
    timing: 0.7, // 0..1, how well jumps are timed to peak as the disc arrives
    read: 0.7, // 0..1, disc reading: how well they judge where a disc in flight will come down
  };
  if (role === 'cutter') return { ...base, reaction: 0.12, catch: 0.98 };
  return {
    ...base,
    reaction: 0.25, // perception lag on the cutter's movement, s
    anticipation: 0.3, // 0..1, how much the defender extrapolates the cutter
    trackGain: 2.5, // how hard the defender corrects toward its stance spot
    throwReaction: 0.3, // delay before reacting to a released disc, s
    backTurned: 0.35, // extra delay when sprinting away from the thrower, s
    block: 0.85, // chance to get the D on a routine (standing, uncontested) play
    bite: 0.4, // 0..1, how much a fake (stutter step) fools them
  };
}

export function defaultConfig() {
  return {
    seed: 1,
    dt: 0.05,
    openSide: 1, // +1 = open side is to the right when facing downfield
    stallMax: 10,
    // The stack, and (defenders: true) a defender marking each stack player
    // from the force side. Both stand still; the stack defenders can block a
    // throw that passes within reach of them.
    stack: { count: 5, firstDepth: 8 * YD, spacing: 3 * YD, defenders: true, defOpen: 1.0 * YD, defUnder: 0.4 * YD },
    cutterStart: { depth: 23 * YD, lateral: 0 },
    thrower: {
      releaseDelay: 0.2, // decision -> release
      skill: 1.0,
      // Aim error (m, per axis) = base + perM * d + perM2 * d^2 + perM4 * d^4. The
      // higher terms make hucks much less reliable than short passes; perM4 is fitted
      // to Jason's huck targets (tools/huck.mjs: about 4.3 m at 41 m for skill 1)
      // while leaving throws under 25 m nearly as they were.
      sigmaBase: 0.15,
      sigmaPerM: 0.025,
      sigmaPerM2: 0.0012,
      sigmaPerM4: 3.9e-7,
      // Arm: top release speed, m/s. It sets how far they can throw (about 57 m at
      // 30 m/s in calm air) and how flat and fast a long throw can be: a weaker
      // arm has to float a huck, giving the defence time. Separate from accuracy.
      power: DEFAULT_POWER,
      // Huck appetite, 0..1. 0.5 judges long throws purely on value; higher
      // values put extra worth on throws over about 20 yd and accept them at
      // lower odds, lower values the reverse.
      huck: 0.5,
      maxRange: 80 * YD,
      margin: 0.02, // how much better than holding a throw must be, early in the stall
      pMin: 0.6, // minimum completion estimate early in the stall
      // Self-assessment: how the thrower judges their own accuracy. 1 = accurate;
      // skill > 1 = thinks they're more accurate than they are; wind/rain < 1 =
      // underrates how much the conditions hurt them.
      belief: { skill: 1, wind: 1, rain: 1 },
    },
    // What a possession is worth: chance it ends in a goal from `g` metres out.
    // turnCost: what the other team's possession is worth, on average, when this one eventually fails.
    value: { atGoal: 0.92, perM: 0.0068, turnCost: 0.6 },
    cutter: defaultAttrs('cutter'),
    defender: defaultAttrs('defender'),
    defense: { preset: 'denyBoth', under: 0, open: 1.5 * YD, coverUnder: 0, coverOpen: 1.5 * YD },
    // Who controls each player: 'ai', or for the cutter 'route' (runs cfg.route)
    // or 'pad', for the defender 'pad', for the thrower 'user'.
    control: { cutter: 'ai', defender: 'ai', thrower: 'ai' },
    // For control.cutter = 'route': points in field coordinates, run in order.
    // pace = share of top speed on the way there; wait = seconds to stand there; stutter = stutter step on arrival.
    route: [], // [{x, y, stutter, pace, wait}]
    cutterReadsDefender: true,
    weather: { windSpeed: 0, windDir: 0, rain: 0, gust: 0.2 }, // windDir: deg, 0 = blowing downfield; gust = gust sd / wind speed
    planner: { horizon: 2.4, replanEvery: 0.2, evalEvery: 0.2 },
  };
}

export function resolveDefense(def) {
  const p = DEFENSE_PRESETS[def.preset];
  if (p) return { under: p.under, open: p.open, cover: { under: p.under, open: p.open } };
  return { under: def.under, open: def.open, cover: { under: def.coverUnder ?? def.under, open: def.coverOpen ?? def.open } };
}

// Probability a possession at field position y (offense attacking +y) scores.
export function possessionValue(cfg, y) {
  const goal = FIELD.length - FIELD.endzone;
  const g = goal - y;
  if (g <= 0) return 1;
  return Math.max(0.3, Math.min(0.97, cfg.value.atGoal - cfg.value.perM * g));
}

// Net worth of having the disc at y: the chance of scoring, less what the
// other team gets from the possessions that don't. Throw and hold decisions
// compare like with like using this.
export function netValue(cfg, y) {
  const v = possessionValue(cfg, y);
  return v - (1 - v) * (cfg.value.turnCost ?? 0.6);
}

// Value to the OTHER team if they pick the disc up at y (they attack -y).
// A disc that dies in our attacking end zone comes out to their goal line.
export function opponentValue(cfg, y) {
  const yy = Math.min(Math.max(y, FIELD.endzone), FIELD.length - FIELD.endzone);
  const g = yy - FIELD.endzone;
  return Math.max(0.3, Math.min(0.97, cfg.value.atGoal - cfg.value.perM * g));
}

export function windVector(w) {
  const a = (w.windDir * Math.PI) / 180;
  return { x: Math.sin(a) * w.windSpeed, y: Math.cos(a) * w.windSpeed };
}

// Thrower's placement error (metres, per axis) for a throw of distance d, in calm dry air.
export function aimSigma(th, d) {
  return th.sigmaBase + th.sigmaPerM * d + (th.sigmaPerM2 || 0) * d * d + (th.sigmaPerM4 || 0) * d * d * d * d;
}
