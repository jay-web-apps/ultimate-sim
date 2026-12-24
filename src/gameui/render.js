// Draws the 7-on-7 game. Extends the drill's renderer only to reuse its figure
// drawing; the field, camera and everything else here are the game's own.
// The field lies sideways on a wide canvas (length across the screen) and
// upright on a tall one. "Follow" keeps the disc in view and shows as much of
// the field's length as fits; otherwise the whole field is shown.
import { FIELD, YD } from '../core/config.js';
import { Renderer } from '../ui/render.js';

const W = FIELD.width;
const L = FIELD.length;
const EZ = FIELD.endzone;
const OUT = 3.5; // grass drawn past the lines, m
const LIFT = 0.55; // screen lift per metre of height (as in the drill)
const COL = {
  grass: '#5f9a5a',
  grass2: '#598f54',
  out: '#4c7f49',
  line: 'rgba(255,255,255,0.9)',
  faint: 'rgba(255,255,255,0.2)',
  disc: '#fafafa',
};
export const TEAM_COL = ['#2563c9', '#c8412f'];
const TEAM_TINT = ['rgba(37,99,201,0.22)', 'rgba(200,65,47,0.22)'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const WIND = 0.25; // the wind-up is drawn over the last part of the time to release, s
const WIND_BACK = 0.3; // how far the disc is drawn back in it, m
const TALL = 1.9; // a figure's height, m
const LOW = 0.7; // how much lower the disc is held at a full step out (a low release)
const FOLLOW = 0.5; // the follow-through is drawn this long after the release, s

export class GameRenderer extends Renderer {
  constructor(canvas) {
    super(canvas);
    this.cam = L / 2; // field y at the centre of the view
    this.cx = W / 2; // field x at the centre of the view
  }

  // opts.follow: true / false / 'auto' (follow when the whole field would be small)
  layout(snap, opts) {
    const dpr = window.devicePixelRatio || 1;
    const w = this.c.clientWidth;
    const h = this.c.clientHeight;
    if (this.c.width !== Math.round(w * dpr) || this.c.height !== Math.round(h * dpr)) {
      this.c.width = Math.round(w * dpr);
      this.c.height = Math.round(h * dpr);
    }
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.wide = w >= h;
    const along = this.wide ? w : h; // screen pixels along the field's length
    const across = this.wide ? h : w;
    this.cx = W / 2;
    this.zoomed = !!opts.zoom;
    if (opts.zoom) {
      // a fixed part of the field (the drill pages): centre and size in metres
      const z = opts.zoom;
      this.sc = Math.min(along / z.len, across / z.wid);
      this.cam = z.y;
      this.cx = z.x;
      this.following = true;
      this.span = along / this.sc;
      return;
    }
    const whole = Math.min(along / (L + 2 * OUT), across / (W + 2 * OUT));
    const fit = across / (W + 2 * OUT); // field's width fills the screen
    const follow = opts.follow === 'auto' ? whole < 7.5 : !!opts.follow;
    this.following = follow && fit > whole * 1.05;
    this.sc = this.following ? fit : whole;
    const span = along / this.sc; // metres of length in view
    if (this.following) {
      const lo = -OUT + span / 2;
      const hi = L + OUT - span / 2;
      // keep the disc in view, with more of the field ahead of the offense than behind
      const want = clamp(snap.disc.y + snap.dir[snap.offense] * 0.16 * span, lo, hi);
      // ease toward the disc; jump when it's far (a new point)
      this.cam = Math.abs(want - this.cam) > span ? want : this.cam + (want - this.cam) * 0.05;
      this.cam = clamp(this.cam, lo, hi);
    } else this.cam = L / 2;
    this.span = span;
  }

  // field -> screen (CSS px)
  P(x, y) {
    if (this.wide) return [this.w / 2 + (y - this.cam) * this.sc, this.h / 2 + (x - this.cx) * this.sc];
    return [this.w / 2 + (x - this.cx) * this.sc, this.h / 2 - (y - this.cam) * this.sc];
  }

  // screen (CSS px) -> field
  unP(sx, sy) {
    if (this.wide) return [this.cx + (sy - this.h / 2) / this.sc, this.cam + (sx - this.w / 2) / this.sc];
    return [this.cx + (sx - this.w / 2) / this.sc, this.cam - (sy - this.h / 2) / this.sc];
  }

  // a field direction or velocity -> screen (x right, y down)
  V(vx, vy) {
    return this.wide ? [vy, vx] : [vx, -vy];
  }

  get figH() {
    return clamp(1.9 * this.sc, 15, this.zoomed ? 110 : 44); // to scale when a drill page zooms in
  }

  rect(x0, y0, x1, y1) {
    const [ax, ay] = this.P(x0, y0);
    const [bx, by] = this.P(x1, y1);
    this.g.fillRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
  }

  line(x0, y0, x1, y1) {
    const g = this.g;
    const [ax, ay] = this.P(x0, y0);
    const [bx, by] = this.P(x1, y1);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
  }

  draw(snap, opts) {
    this.layout(snap, opts);
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this.field(snap, opts);
    this.held = this.hand(snap); // the disc in a player's hand, if it is
    this.heldDrawn = false;
    if (snap.cone && opts.cone) this.cone(snap);
    if (snap.path && opts.target) this.flightLine(snap.path);
    if (snap.target && opts.target) this.cross(snap.target, snap.inAir);
    if (snap.look && opts.look) this.look(snap);
    if (snap.show && opts.look) this.aim(snap);
    if (opts.cuts) this.cuts(snap);
    this.people(snap, opts);
    this.disc(snap);
    if (snap.air) this.windArrow(snap.air);
  }

  // The wind: an arrow the way it blows and its speed, in a corner of the picture.
  windArrow(air) {
    const g = this.g;
    const [vx, vy] = this.V(air.x, air.y);
    const m = Math.hypot(vx, vy) || 1;
    const ux = vx / m;
    const uy = vy / m;
    const cx = this.w - 44;
    const cy = 40;
    const r = 20;
    g.save();
    g.fillStyle = 'rgba(20,40,25,0.55)';
    g.beginPath();
    g.arc(cx, cy, r + 9, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff';
    g.fillStyle = '#fff';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - ux * r, cy - uy * r);
    g.lineTo(cx + ux * (r - 6), cy + uy * (r - 6));
    g.stroke();
    g.beginPath();
    g.moveTo(cx + ux * r, cy + uy * r);
    g.lineTo(cx + ux * (r - 11) - uy * 7, cy + uy * (r - 11) + ux * 7);
    g.lineTo(cx + ux * (r - 11) + uy * 7, cy + uy * (r - 11) - ux * 7);
    g.closePath();
    g.fill();
    g.font = '600 12px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.fillStyle = 'rgba(20,40,25,0.55)';
    const label = `Wind ${air.mph} mph`;
    const tw = g.measureText(label).width + 12;
    g.fillRect(cx - tw / 2, cy + r + 12, tw, 18);
    g.fillStyle = '#fff';
    g.fillText(label, cx, cy + r + 15);
    g.restore();
  }

  field(snap, opts) {
    const g = this.g;
    g.fillStyle = COL.out;
    this.rect(-OUT, -OUT, W + OUT, L + OUT);
    g.fillStyle = COL.grass;
    this.rect(0, 0, W, L);
    for (let y = EZ; y < L - EZ - 1; y += 10 * YD) {
      g.fillStyle = COL.grass2;
      this.rect(0, y, W, Math.min(y + 5 * YD, L - EZ));
    }
    // each end zone in the colour of the team attacking it
    for (const team of [0, 1]) {
      g.fillStyle = TEAM_TINT[team];
      if (snap.dir[team] > 0) this.rect(0, L - EZ, W, L);
      else this.rect(0, 0, W, EZ);
    }
    // the open side, for the team with the disc
    if (opts.openSide && (snap.phase === 'live' || snap.phase === 'setup')) {
      g.fillStyle = 'rgba(255,255,210,0.07)';
      const x = snap.disc.x;
      if (snap.openX > 0) this.rect(x, EZ, W, L - EZ);
      else this.rect(0, EZ, x, L - EZ);
    }
    g.strokeStyle = COL.faint;
    g.lineWidth = 1;
    for (let y = EZ + 10 * YD; y < L - EZ - 1; y += 10 * YD) this.line(0, y, W, y);
    g.strokeStyle = COL.line;
    g.lineWidth = 2;
    this.line(0, 0, W, 0);
    this.line(0, L, W, L);
    this.line(0, 0, 0, L);
    this.line(W, 0, W, L);
    this.line(0, EZ, W, EZ);
    this.line(0, L - EZ, W, L - EZ);
    // brick marks
    g.fillStyle = COL.line;
    for (const y of [EZ + 20 * YD, L - EZ - 20 * YD]) {
      const [sx, sy] = this.P(W / 2, y);
      g.fillRect(sx - 3, sy - 1, 6, 2);
      g.fillRect(sx - 1, sy - 3, 2, 6);
    }
    // which way each team is going, in its end zone
    g.font = `600 ${clamp(this.sc * 1.3, 10, 15)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const team of [0, 1]) {
      const y = snap.dir[team] > 0 ? L - EZ / 2 : EZ / 2;
      const [sx, sy] = this.P(W / 2, y);
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.save();
      g.translate(sx, sy);
      if (this.wide) g.rotate(-Math.PI / 2);
      g.fillText(`${opts.names[team]} score here`.toUpperCase(), 0, 0);
      g.restore();
    }
  }

  // What the mark takes away, as a fan around the thrower: red where a throw
  // would have to go through the marker (darker = more surely stopped), pale
  // where it gets out. It moves as the marker moves.
  cone(snap) {
    const g = this.g;
    const h = snap.players[snap.holder];
    if (!h) return;
    const n = snap.cone.length;
    const R = 6.5;
    const half = Math.PI / n;
    const [cx, cy] = this.P(h.x, h.y);
    for (let i = 0; i < n; i++) {
      const t = snap.cone[i];
      const a = 2 * half * i;
      const [ax, ay] = this.P(h.x + R * Math.cos(a - half), h.y + R * Math.sin(a - half));
      const [bx, by] = this.P(h.x + R * Math.cos(a + half), h.y + R * Math.sin(a + half));
      g.fillStyle = t > 0.06 ? `rgba(190,35,25,${(0.08 + 0.4 * t).toFixed(3)})` : 'rgba(255,255,255,0.09)';
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(ax, ay);
      g.lineTo(bx, by);
      g.closePath();
      g.fill();
    }
  }

  // What the thrower has lined up: a line from the disc the way it would go
  // (dashed when it is a fake).
  aim(snap) {
    const g = this.g;
    const d = snap.disc;
    const s = snap.show;
    const [ax, ay] = this.P(d.x, d.y);
    const [bx, by] = this.P(d.x + s.ux * 4, d.y + s.uy * 4);
    g.strokeStyle = s.fake ? 'rgba(255,225,120,0.9)' : 'rgba(255,255,255,0.8)';
    g.lineWidth = 2;
    g.setLineDash(s.fake ? [4, 5] : []);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
    g.setLineDash([]);
  }

  // where each cutter is going: a thin line to the spot of the cut they are on
  cuts(snap) {
    const g = this.g;
    g.lineWidth = 1.5;
    g.setLineDash([3, 4]);
    for (const p of snap.players) {
      if (!p.to || p.off) continue;
      const [ax, ay] = this.P(p.x, p.y);
      const [bx, by] = this.P(p.to.x, p.to.y);
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.beginPath();
      g.arc(bx, by, 3, 0, Math.PI * 2);
      g.fill();
    }
    g.setLineDash([]);
  }

  // where the throw is going
  // the line the disc in the air is flying, over the ground
  flightLine(path) {
    const g = this.g;
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 1.5;
    g.setLineDash([5, 5]);
    g.beginPath();
    path.forEach((q, i) => {
      const [sx, sy] = this.P(q[0], q[1]);
      if (i) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    g.stroke();
    g.setLineDash([]);
  }

  cross(t, inAir) {
    const g = this.g;
    const [sx, sy] = this.P(t.x, t.y);
    const r = Math.max(4, 0.6 * this.sc);
    g.strokeStyle = inAir ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(sx - r, sy - r);
    g.lineTo(sx + r, sy + r);
    g.moveTo(sx - r, sy + r);
    g.lineTo(sx + r, sy - r);
    g.stroke();
  }

  // the thrower's best look right now, and how they rate it
  look(snap) {
    const g = this.g;
    const h = snap.players[snap.holder];
    if (!h) return;
    const [ax, ay] = this.P(h.x, h.y);
    const [bx, by] = this.P(snap.look.x, snap.look.y);
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 1.5;
    g.setLineDash([5, 5]);
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
    g.setLineDash([]);
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const txt = `${Math.round(snap.look.p * 100)}%`;
    g.fillStyle = 'rgba(29,36,33,0.7)';
    g.fillRect(bx - 15, by - 19, 30, 14);
    g.fillStyle = '#fff';
    g.fillText(txt, bx, by - 12);
  }

  // Who has the disc in their hand, and where the hand is. Returns null when
  // the disc is in the air or on the ground. `under` is the screen point on the
  // ground below the hand, `lift` its height in px. A thrower who has stopped is
  // drawn around the disc (holderFigure); one still running carries it in front.
  hand(snap) {
    const H = this.figH;
    const carry = (p, face) => {
      const [sx, sy] = this.P(p.x, p.y);
      return { under: [sx + face * 0.36 * H, sy], lift: 0.55 * H };
    };
    if (snap.inAir) return null;
    if (snap.holder == null) {
      if (snap.pull == null || snap.phase !== 'setup') return null;
      const p = snap.players[snap.pull];
      const face = this.wide ? snap.dir[p.team] : 1;
      return { id: p.id, face, mode: 'carry', ...carry(p, face) };
    }
    const h = snap.players[snap.holder];
    const [fx, fy] = this.P(h.x, h.y);
    const [vx] = this.V(h.vx, h.vy);
    let face = this.wide ? snap.dir[h.team] : snap.openX;
    const out = this.V(snap.disc.x - h.x, snap.disc.y - h.y)[0];
    if (Math.abs(out) > 0.3) face = Math.sign(out); // toward the side the disc is on
    if (snap.scored === h.id) return { id: h.id, face, mode: 'raise', under: [fx + face * 0.1 * H, fy], lift: 1.14 * H };
    // the disc where the pivot has it, drawn back a little just before it is let go
    let dx = snap.disc.x;
    let dy = snap.disc.y;
    if (snap.wind && snap.show) {
      const t0 = Math.max(snap.wind.from, snap.wind.at - WIND);
      const k = clamp((snap.t - t0) / Math.max(0.05, snap.wind.at - t0), 0, 1);
      const back = WIND_BACK * Math.sin(Math.PI * Math.pow(k, 0.8));
      dx -= snap.show.ux * back;
      dy -= snap.show.uy * back;
    }
    // Its height is drawn at the figure's own scale (waist high, knee high on a long
    // step out), so it sits in the hand; the flight eases to the field's scale.
    const under = this.P(dx, dy);
    const reach = Math.hypot(under[0] - fx, under[1] - fy) / H;
    const piv = { under, lift: snap.disc.z * (H / TALL) * (1 - LOW * smooth(reach, 0.24, 0.62)) };
    const run = smooth(Math.hypot(h.vx, h.vy), 1.2, 2.4);
    if (run <= 0) return { id: h.id, face, mode: 'pivot', ...piv };
    if (Math.abs(vx) > 0.6) face = Math.sign(vx); // as the running figure faces
    const c = carry(h, face);
    const mix = (a, b) => a + (b - a) * run;
    return { id: h.id, face, mode: run > 0.5 ? 'carry' : 'pivot', under: [mix(piv.under[0], c.under[0]), mix(piv.under[1], c.under[1])], lift: mix(piv.lift, c.lift) };
  }

  // The thrower just after the release: the arm goes on along the throw, then
  // they come back up over the pivot foot.
  follow(snap) {
    const T = snap.threw;
    if (!T) return null;
    const ago = snap.t - T.t;
    if (ago < 0 || ago > FOLLOW) return null;
    const h = snap.players[T.id];
    const sw = smooth(ago, 0, 0.14);
    const back = 1 - smooth(ago, 0.25, FOLLOW);
    // from the release point, through, to pointing after the throw
    const rx = (T.piv.x * (1 - 0.6 * sw) + T.ux * 1.0 * sw) * back;
    const ry = (T.piv.y * (1 - 0.6 * sw) + T.uy * 1.0 * sw) * back;
    const out = this.V(rx, ry)[0];
    const H = this.figH;
    const under = this.P(h.x + rx, h.y + ry);
    // the hand comes through from the height it let go at, up to the shoulder
    const low = (H / TALL) * (1 - LOW * smooth(Math.hypot(T.piv.x, T.piv.y) * this.sc / H, 0.24, 0.62));
    const lift = low + (0.5 * H - low) * sw;
    return { id: h.id, face: Math.abs(out) > 0.3 ? Math.sign(out) : this.wide ? snap.dir[h.team] : snap.openX, mode: 'follow', under, lift };
  }

  people(snap, opts) {
    const g = this.g;
    const H = this.figH;
    const hold = this.held || this.follow(snap);
    const list = snap.players.filter((p) => !p.off).map((p) => {
      const [sx, sy] = this.P(p.x, p.y);
      const [vx, vy] = this.V(p.vx, p.vy);
      const [ax, ay] = this.V(p.ax, p.ay);
      let dive = null;
      if (p.dive) {
        const [ux, uy] = this.V(p.dive.ux, p.dive.uy);
        dive = { age: p.dive.age, ux, uy: -uy };
      }
      const mine = hold && hold.id === p.id ? hold : null;
      return {
        ...p,
        sx,
        sy,
        at: { sx, sy, s: this.sc, H },
        // the drill's figure takes field-style velocity (y up) and scales lift itself in 3D mode
        vx,
        vy: -vy,
        ax,
        ay: -ay,
        lift: p.lift * LIFT,
        dive,
        face: mine ? mine.face : undefined,
        arms: mine && mine.mode === 'carry' ? 'hold' : p.arms,
        hold: mine && mine.mode !== 'carry' && !p.down && !p.lift ? mine : null,
        col: TEAM_COL[p.team],
        id: `g${p.id}`,
        t: snap.t,
      };
    });
    list.sort((a, b) => a.sy - b.sy);
    for (const p of list) {
      if (p.id === `g${snap.holder}` || p.id === `g${snap.receiver}`) {
        // a ring under the thrower (at the pivot foot) and the player the throw is for
        g.strokeStyle = p.id === `g${snap.holder}` ? 'rgba(255,255,255,0.9)' : 'rgba(255,240,150,0.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(p.sx, p.sy, H * 0.36, H * 0.14, 0, 0, Math.PI * 2);
        g.stroke();
      }
      if (p.hold) {
        this.holderFigure(p, p.hold);
      } else this.figure(p);
    }
    if (opts.numbers) {
      g.font = `700 ${clamp(H * 0.42, 9, 13)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of list) {
        const y = p.sy + H * 0.22;
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.strokeText(String(p.n), p.sx, y);
        g.fillStyle = p.col;
        g.fillText(String(p.n), p.sx, y);
      }
    }
  }

  // The player with the disc, drawn around where the disc is: the pivot foot
  // stays on its spot, the other foot steps out toward the disc, the body leans
  // over it and the throwing arm goes to the disc. Same build and colours as
  // the drill's figure (which this page reuses for everyone else).
  holderFigure(p, hold) {
    const g = this.g;
    const H = p.at.H;
    const fx = p.sx;
    const fy = p.sy;
    const gx = hold.under[0] - fx;
    const gy = hold.under[1] - fy;
    const gl = Math.hypot(gx, gy);
    const face = hold.face || 1;
    const ux = gl > 1 ? gx / gl : face;
    const uy = gl > 1 ? gy / gl : 0;
    const raise = hold.mode === 'raise';
    const lunge = raise ? 0 : smooth(gl / H, 0.24, 0.62); // 0 standing, 1 a full step out
    const step = clamp(0.6 * gl, 0.13 * H, 0.56 * H);
    const k = Math.abs(ux) > 0.25 ? Math.sign(ux) : face; // the side of the body the disc is on, on screen
    const sx1 = fx + ux * step; // the stepping foot
    const sy1 = fy + uy * step;
    const hgx = fx + ux * step * 0.5; // the hips, on the ground
    const hgy = fy + uy * step * 0.5;
    const hipH = H * (0.44 - 0.13 * lunge);
    const lean = 0.8 * lunge;
    const T = H * 0.3;
    const hip = [hgx, hgy - hipH];
    const nk = [hgx + Math.sin(lean) * T * ux, hgy + Math.sin(lean) * T * uy - hipH - Math.cos(lean) * T];
    const head = [nk[0] + Math.sin(lean) * H * 0.15 * ux, nk[1] + Math.sin(lean) * H * 0.15 * uy - Math.cos(lean) * H * 0.15];

    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath();
    g.ellipse(hgx, hgy, H * 0.26 + Math.abs(ux) * step * 0.5, H * 0.09 + Math.abs(uy) * step * 0.5, 0, 0, Math.PI * 2);
    g.fill();

    const segs = [];
    const Wd = H * 0.15;
    const seg = (x1, y1, x2, y2, w = Wd) => segs.push([x1, y1, x2, y2, w]);
    const narrow = 1 - 0.5 * Math.abs(ux) * lunge; // turned side-on as they reach across the screen
    const sh = H * 0.12 * narrow;
    const hp = H * 0.06 * narrow;
    // legs: the pivot leg straight, the stepping leg bent over its foot
    seg(hip[0] - k * hp, hip[1], fx, fy);
    const hs = [hip[0] + k * hp, hip[1]];
    const kx = (hs[0] + sx1) / 2 + ((sx1 - ux * H * 0.03) - (hs[0] + sx1) / 2) * lunge;
    const ky = (hs[1] + sy1) / 2 + ((sy1 - H * 0.25) - (hs[1] + sy1) / 2) * lunge;
    seg(hs[0], hs[1], kx, ky);
    seg(kx, ky, sx1, sy1);
    seg(hip[0], hip[1], nk[0], nk[1] + H * 0.03, H * 0.24); // torso
    // the throwing arm, from the shoulder on that side to the disc
    const U = H * 0.19;
    const F = H * 0.18;
    const sy0 = nk[1] + H * 0.05;
    const S = [nk[0] + k * sh, sy0];
    const hx = hold.under[0];
    const hy = hold.under[1] - hold.lift;
    const d = Math.hypot(hx - S[0], hy - S[1]) || 1;
    let ex;
    let ey;
    if (d >= U + F - 0.5) {
      ex = S[0] + ((hx - S[0]) * U) / (U + F);
      ey = S[1] + ((hy - S[1]) * U) / (U + F);
    } else {
      const al = (U * U - F * F + d * d) / (2 * d);
      const off = Math.sqrt(Math.max(0, U * U - al * al));
      const dxn = (hx - S[0]) / d;
      const dyn = (hy - S[1]) / d;
      // the elbow drops below the line from shoulder to hand (above it when the disc is held up)
      const sgn = (dxn >= 0 ? 1 : -1) * (raise ? -1 : 1);
      ex = S[0] + dxn * al - dyn * off * sgn;
      ey = S[1] + dyn * al + dxn * off * sgn;
    }
    seg(S[0], S[1], ex, ey, Wd * 0.85);
    seg(ex, ey, hx, hy, Wd * 0.8);
    // the other arm: out behind for balance, or up with it after a goal
    const a1 = raise ? -k * 2.6 : -k * (0.55 + 0.45 * lunge);
    const a2 = raise ? -k * 2.9 : -k * (1.2 + 0.5 * lunge);
    const S2 = [nk[0] - k * sh, sy0];
    const e2 = [S2[0] + Math.sin(a1) * U, S2[1] + Math.cos(a1) * U];
    seg(S2[0], S2[1], e2[0], e2[1], Wd * 0.85);
    seg(e2[0], e2[1], e2[0] + Math.sin(a2) * F, e2[1] + Math.cos(a2) * F, Wd * 0.8);

    g.lineCap = 'round';
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? p.col : 'rgba(255,255,255,0.9)';
      for (const [x1, y1, x2, y2, w] of segs) {
        g.lineWidth = w + (pass ? 0 : 3);
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      }
      g.fillStyle = pass ? p.col : 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(head[0], head[1], H * 0.12 + (pass ? 0 : 1.5), 0, Math.PI * 2);
      g.fill();
    }
    g.lineCap = 'butt';
  }

  get discR() {
    return Math.max(3, Math.min(0.34 * this.sc, Math.max(8, 0.16 * this.sc))); // drawn big on the whole field, to scale close up
  }

  // The disc in a player's hand: where the figure's arm ends.
  heldDisc() {
    const g = this.g;
    const held = this.held;
    const r0 = this.discR;
    const [sx, sy] = held.under;
    const r = r0 * 1.45;
    this.heldDrawn = true;
    g.fillStyle = 'rgba(0,0,0,0.22)';
    g.beginPath();
    g.ellipse(sx, sy, r0, r0 * 0.6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = COL.disc;
    g.strokeStyle = '#333';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(sx, sy - held.lift, r, r * 0.8, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  disc(snap) {
    const g = this.g;
    const d = snap.disc;
    const r0 = this.discR;
    if (this.held) {
      if (!this.heldDrawn) this.heldDisc();
      return;
    }
    const [sx, sy] = this.P(d.x, d.y);
    let up = LIFT * this.sc;
    if (snap.inAir && snap.threw) {
      // just out of the hand: from the figure's scale to the field's
      const k = smooth(snap.t - snap.threw.t, 0, 0.3);
      up = (this.figH / TALL) * 0.82 * (1 - k) + up * k;
    }
    const lift = d.z * up;
    g.fillStyle = `rgba(0,0,0,${0.35 - Math.min(0.2, d.z * 0.05)})`;
    g.beginPath();
    g.ellipse(sx, sy, r0, r0 * 0.6, 0, 0, Math.PI * 2);
    g.fill();
    if (lift > 2) {
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx, sy - lift);
      g.stroke();
    }
    const r = r0 * (1 + Math.min(d.z, 4) / 2.2); // bigger when higher, up to a point (a pull goes very high)
    g.fillStyle = COL.disc;
    g.strokeStyle = '#333';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(sx, sy - lift, r, r * 0.85, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}
