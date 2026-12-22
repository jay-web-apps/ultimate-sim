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
    if (snap.cone && opts.cone) this.cone(snap);
    if (snap.target && opts.target) this.cross(snap.target, snap.inAir);
    if (snap.look && opts.look) this.look(snap);
    if (snap.show && opts.look) this.aim(snap);
    this.people(snap, opts);
    this.disc(snap);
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

  // where the throw is going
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

  people(snap, opts) {
    const g = this.g;
    const H = this.figH;
    const pv = snap.piv && snap.holder != null ? snap.piv : null;
    if (pv) {
      // the pivot foot stays where it is
      const h = snap.players[snap.holder];
      const [fx, fy] = this.P(h.x, h.y);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.beginPath();
      g.ellipse(fx, fy, H * 0.1, H * 0.06, 0, 0, Math.PI * 2);
      g.fill();
    }
    const list = snap.players.filter((p) => !p.off).map((p) => {
      // the thrower leans out toward where they hold the disc
      const lean = pv && p.id === snap.holder ? 0.45 : 0;
      const [sx, sy] = this.P(p.x + (pv ? pv.x * lean : 0), p.y + (pv ? pv.y * lean : 0));
      const [vx, vy] = this.V(p.vx, p.vy);
      const [ax, ay] = this.V(p.ax, p.ay);
      let dive = null;
      if (p.dive) {
        const [ux, uy] = this.V(p.dive.ux, p.dive.uy);
        dive = { age: p.dive.age, ux, uy: -uy };
      }
      // the thrower faces the way their team attacks
      let face;
      if (p.id === snap.holder) {
        face = this.wide ? snap.dir[p.team] : snap.openX;
        const out = pv ? this.V(pv.x, pv.y)[0] : 0;
        if (Math.abs(out) > 0.3) face = Math.sign(out); // toward the side the disc is on
      }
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
        face,
        col: TEAM_COL[p.team],
        id: `g${p.id}`,
        t: snap.t,
      };
    });
    list.sort((a, b) => a.sy - b.sy);
    for (const p of list) {
      if (p.id === `g${snap.holder}` || p.id === `g${snap.receiver}`) {
        // a ring under the thrower and the player the throw is for
        g.strokeStyle = p.id === `g${snap.holder}` ? 'rgba(255,255,255,0.9)' : 'rgba(255,240,150,0.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(p.sx, p.sy, H * 0.36, H * 0.14, 0, 0, Math.PI * 2);
        g.stroke();
      }
      this.figure(p);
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

  disc(snap) {
    const g = this.g;
    const d = snap.disc;
    const [sx, sy] = this.P(d.x, d.y);
    const r0 = Math.max(3, Math.min(0.34 * this.sc, Math.max(8, 0.16 * this.sc))); // drawn big on the whole field, to scale close up
    const lift = d.z * LIFT * this.sc;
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
    if (snap.piv && snap.holder != null && !snap.inAir) {
      // the thrower's arm, out to the disc
      const h = snap.players[snap.holder];
      const [hx, hy] = this.P(h.x + snap.piv.x * 0.45, h.y + snap.piv.y * 0.45);
      g.strokeStyle = '#e8c39e';
      g.lineWidth = Math.max(2, this.figH * 0.07);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(hx, hy - this.figH * 0.6);
      g.lineTo(sx, sy - lift);
      g.stroke();
      g.lineCap = 'butt';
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
