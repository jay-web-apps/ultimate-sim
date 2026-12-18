// Disc flight: point-mass model with lift and drag from Hummel & Hubbard's
// frisbee coefficients (Ultra-Star class disc). The disc's attitude is held
// fixed during flight (gyroscopic stability); roll tilts the lift vector, which
// is what makes a throw curve. Wind enters through the air-relative velocity.
//   CL = CL0 + CLA * alpha        CD = CD0 + CDA * (alpha - A0)^2
export const DISC = { mass: 0.175, area: 0.0568, rho: 1.23, CL0: 0.33, CLA: 1.91, CD0: 0.18, CDA: 0.69, A0: (-4 * Math.PI) / 180 };
const G = 9.81;
const K = (0.5 * DISC.rho * DISC.area) / DISC.mass;
const DEG = Math.PI / 180;
export const RELEASE_Z = 1.0;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Disc normal for a heading (hx,hy), nose-up pitch and roll (positive roll
// tilts the lift to the right of the heading, curving the disc right).
export function discNormal(hx, hy, pitch, roll) {
  const sx = hy;
  const sy = -hx; // right-hand side of the heading
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  return [cp * sr * sx - sp * hx, cp * sr * sy - sp * hy, cp * cr];
}

function discAccel(vx, vy, vz, n, wx, wy) {
  const rx = vx - wx;
  const ry = vy - wy;
  const rz = vz;
  const s = Math.hypot(rx, ry, rz);
  if (s < 1e-6) return [0, 0, -G];
  const ux = rx / s;
  const uy = ry / s;
  const uz = rz / s;
  const nd = n[0] * ux + n[1] * uy + n[2] * uz;
  const alpha = -Math.asin(clamp(nd, -1, 1));
  const CL = clamp(DISC.CL0 + DISC.CLA * alpha, -0.8, 1.4);
  const da = alpha - DISC.A0;
  const CD = DISC.CD0 + DISC.CDA * da * da;
  let lx = n[0] - nd * ux;
  let ly = n[1] - nd * uy;
  let lz = n[2] - nd * uz;
  const lm = Math.hypot(lx, ly, lz) || 1;
  lx /= lm;
  ly /= lm;
  lz /= lm;
  const q = K * s * s;
  return [q * (CL * lx - CD * ux), q * (CL * ly - CD * uy), q * (CL * lz - CD * uz) - G];
}

// Full 3D flight. rel: {x,y,z,speed,hx,hy,elev,pitch,roll}. Returns samples
// every 0.02 s until the disc hits the ground.
export function simulateDisc(rel, wind, tmax = 8) {
  const dt = 0.01;
  const ce = Math.cos(rel.elev);
  const se = Math.sin(rel.elev);
  let x = rel.x;
  let y = rel.y;
  let z = rel.z;
  let vx = rel.hx * ce * rel.speed;
  let vy = rel.hy * ce * rel.speed;
  let vz = se * rel.speed;
  const n = discNormal(rel.hx, rel.hy, rel.pitch, rel.roll);
  // Upside down (hammer, scoober): the cambered side faces the ground, so the
  // lift pushes the disc down instead of holding it up.
  if (rel.inverted) {
    n[0] = -n[0];
    n[1] = -n[1];
    n[2] = -n[2];
  }
  const wx = wind.x;
  const wy = wind.y;
  const out = [{ t: 0, x, y, z, vx, vy, vz }];
  let t = 0;
  let k = 0;
  while (t < tmax) {
    const a1 = discAccel(vx, vy, vz, n, wx, wy);
    const mx = vx + (a1[0] * dt) / 2;
    const my = vy + (a1[1] * dt) / 2;
    const mz = vz + (a1[2] * dt) / 2;
    const a2 = discAccel(mx, my, mz, n, wx, wy);
    const pz = z;
    x += mx * dt;
    y += my * dt;
    z += mz * dt;
    vx += a2[0] * dt;
    vy += a2[1] * dt;
    vz += a2[2] * dt;
    t += dt;
    k++;
    if (z <= 0) {
      const f = pz / (pz - z);
      out.push({ t: t - dt + f * dt, x: x - mx * dt * (1 - f), y: y - my * dt * (1 - f), z: 0, vx, vy, vz });
      break;
    }
    if (k % 2 === 0) out.push({ t, x, y, z, vx, vy, vz });
  }
  return out;
}

// Interpolated disc state at time t along a sample list.
export function sampleAt(samples, t) {
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (samples[m].t <= t) lo = m;
    else hi = m;
  }
  const a = samples[lo];
  const b = samples[hi];
  const f = (t - a.t) / (b.t - a.t);
  return {
    t,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    z: a.z + (b.z - a.z) * f,
    vx: a.vx + (b.vx - a.vx) * f,
    vy: a.vy + (b.vy - a.vy) * f,
    vz: a.vz + (b.vz - a.vz) * f,
  };
}

// Precomputed table of flat (no roll, no wind) throws: for every distance, which
// releases put the disc at catchable height there, and how long they take.
// The thrower uses it to answer "can I get it there in time, and how?".
export function buildThrowTable({ maxD = 70, zLo = 0.4, zHi = 2.2, windY = 0 } = {}) {
  const sims = [];
  const byD = Array.from({ length: maxD + 1 }, () => []);
  const dt = 0.02;
  for (let v = 6; v <= 30; v++) {
    for (let el = -6; el <= 26; el += 2) {
      for (const aoa of [-6, -3, 0, 3, 6, 10]) {
        const elev = el * DEG;
        const pitch = (el + aoa) * DEG;
        const n = [0, -Math.sin(pitch), Math.cos(pitch)];
        const tAt = new Float32Array(maxD + 1).fill(NaN);
        const zAt = new Float32Array(maxD + 1).fill(NaN);
        let y = 0;
        let z = RELEASE_Z;
        let vy = v * Math.cos(elev);
        let vz = v * Math.sin(elev);
        let t = 0;
        let nextD = 1;
        while (t < 8 && z > 0 && nextD <= maxD) {
          const a1 = discAccel(0, vy, vz, n, 0, windY);
          const my = vy + (a1[1] * dt) / 2;
          const mz = vz + (a1[2] * dt) / 2;
          const a2 = discAccel(0, my, mz, n, 0, windY);
          const py = y;
          const pz = z;
          y += my * dt;
          z += mz * dt;
          vy += a2[1] * dt;
          vz += a2[2] * dt;
          t += dt;
          while (nextD <= maxD && y >= nextD) {
            const f = (nextD - py) / (y - py);
            tAt[nextD] = t - dt + f * dt;
            zAt[nextD] = pz + f * (z - pz);
            nextD++;
          }
          if (my <= 0) break;
        }
        const idx = sims.length;
        sims.push({ v, elev, pitch, tAt, zAt });
        for (let d = 2; d <= maxD; d++) {
          const zz = zAt[d];
          if (zz >= zLo && zz <= zHi) byD[d].push({ sim: idx, t: tAt[d], z: zz });
        }
      }
    }
  }
  const PICK_N = 401; // arrival times 0..8 s
  const pickMemo = [];
  const tMin = byD.map((l) => (l.length ? Math.min(...l.map((e) => e.t)) : NaN));
  const tMax = byD.map((l) => (l.length ? Math.max(...l.map((e) => e.t)) : NaN));
  return {
    windY,
    sims,
    byD,
    tMin,
    tMax,
    maxD,
    // The k best releases for distance d / arrival time Tdes.
    candidates(d, Tdes, k) {
      const di = Math.max(2, Math.min(maxD, Math.round(d)));
      return byD[di]
        .map((e) => ({ e, c: 3 * Math.max(0, Tdes - e.t) + Math.max(0, e.t - Tdes) + 0.25 * Math.abs(e.z - 1.3) }))
        .sort((a, b) => a.c - b.c)
        .slice(0, k)
        .map((x) => x.e);
    },
    // Best release to reach distance d at catch height, arriving about Tdes
    // after release. Called millions of times by the cutter's planner, so the
    // answer is memoised per (distance, arrival time to the nearest 0.02 s).
    pick(d, Tdes) {
      const di = Math.max(2, Math.min(maxD, Math.round(d)));
      const list = byD[di];
      if (!list.length) return null;
      const ti = Math.min(PICK_N - 1, Math.max(0, Math.round(Tdes * 50)));
      const memo = (pickMemo[di] ??= new Int16Array(PICK_N).fill(-1));
      let bi = memo[ti];
      if (bi < 0) {
        const Tq = ti / 50;
        let bc = Infinity;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          const c = 3 * Math.max(0, Tq - e.t) + Math.max(0, e.t - Tq) + 0.25 * Math.abs(e.z - 1.3);
          if (c < bc) {
            bc = c;
            bi = i;
          }
        }
        memo[ti] = bi;
      }
      return list[bi];
    },
    at(sim, dd) {
      const di = Math.max(1, Math.min(maxD, Math.round(dd)));
      const s = sims[sim];
      const t = s.tAt[di];
      if (Number.isNaN(t)) return null;
      return { t, z: s.zAt[di] };
    },
  };
}

// Throw tables for the scenario's wind. A table assumes wind straight along the
// throw, so we keep one per throw angle (0/20/40/60 degrees off downfield
// toward the open side) using the wind component along that line. Crosswind
// is handled when the throw is aimed at release.
const cache = new Map();
function tableAlong(windAlong) {
  const key = Math.round(windAlong * 4) / 4;
  if (!cache.has(key)) cache.set(key, buildThrowTable({ windY: key }));
  return cache.get(key);
}
const ANGLES = [0, 20, 40, 60].map((a) => (a * Math.PI) / 180);
export function tableFor(weather, openSide = 1) {
  const a = (weather.windDir * Math.PI) / 180;
  const wx = Math.sin(a) * weather.windSpeed;
  const wy = Math.cos(a) * weather.windSpeed;
  const tables = ANGLES.map((th) => tableAlong(wx * openSide * Math.sin(th) + wy * Math.cos(th)));
  return {
    maxD: tables[0].maxD,
    // Table for a throw heading (hx, hy).
    forDir(hx, hy) {
      const th = Math.atan2(Math.abs(hx), hy);
      let i = Math.round(th / ANGLES[1]);
      if (i < 0) i = 0;
      if (i > 3) i = 3;
      return tables[i];
    },
  };
}
