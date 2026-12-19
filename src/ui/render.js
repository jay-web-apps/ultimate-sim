import { FIELD, YD } from '../core/config.js';

const COL = {
  grass: '#5f9a5a',
  grass2: '#598f54',
  endzone: '#4f8a4c',
  line: 'rgba(255,255,255,0.9)',
  faint: 'rgba(255,255,255,0.22)',
  cut: '#2563c9',
  def: '#c8412f',
  stack: '#8f9592',
  thrower: '#3f7bd9',
  mark: '#e0897c',
  stackDef: '#d9867a',
  disc: '#fafafa',
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const LIFT = 0.55; // screen lift per metre of height, in field units (same as the disc)

export class Renderer {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.facing = new Map();
  }

  layout(sim) {
    const dpr = window.devicePixelRatio || 1;
    const w = this.c.clientWidth;
    const h = this.c.clientHeight;
    if (this.c.width !== Math.round(w * dpr) || this.c.height !== Math.round(h * dpr)) {
      this.c.width = Math.round(w * dpr);
      this.c.height = Math.round(h * dpr);
    }
    this.dpr = dpr;
    const pad = 18;
    this.yMax = FIELD.length;
    this.yMin = sim.T.y - 7;
    const sc = Math.min((w - 2 * pad) / FIELD.width, (h - 2 * pad) / (this.yMax - this.yMin));
    this.sc = sc;
    this.ox = (w - FIELD.width * sc) / 2;
    this.oy = (h - (this.yMax - this.yMin) * sc) / 2;
  }

  X(x) { return this.ox + x * this.sc; }
  Y(y) { return this.oy + (this.yMax - y) * this.sc; }
  // screen (CSS px) -> field
  toField(px, py) { return { x: (px - this.ox) / this.sc, y: this.yMax - (py - this.oy) / this.sc }; }
  // how big a figure is, in field metres of screen height
  get figH() { return clamp(1.5 * this.sc, 22, 46); }

  // opts: {heat, plan, trails, stance, route, aim, setup, reads}
  draw(sim, opts, heat) {
    this.layout(sim);
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.c.clientWidth, this.c.clientHeight);
    this.field(sim);
    if (opts.heat && heat) this.heatmap(heat);
    if (opts.trails) this.trails(sim);
    if (opts.plan && sim.phase === 'cut') this.plans(sim);
    if (opts.route && opts.route.length) this.route(sim, opts.route, opts.setup);
    const aiDef = !sim.control || sim.control.defender === 'ai';
    if (opts.setup && aiDef && sim.coverSpot) this.cover(sim.coverSpot, sim.cut);
    else if (opts.stance && aiDef && sim.phase !== 'flight' && sim.phase !== 'done') this.stance(sim);
    if (sim.disc) this.target(sim.disc.target);
    else if (sim.pending) this.target({ x: sim.pending.Cx, y: sim.pending.Cy });
    if (opts.aim) this.aim(sim, opts.aim);
    if (opts.reads && sim.phase === 'flight') this.reads(sim);
    this.people(sim);
    this.discDraw(sim);
    if (sim.outcome?.at && sim.outcome.type !== 'pick') this.mark(sim.outcome.at, sim.outcome.type === 'complete' ? '#1f6f5c' : '#c8412f');
    if (opts.heights && sim.disc && sim.discPath && sim.discPath.length > 1) this.heights(sim);
  }

  // Side view of the throw along the bottom of the field: the disc's height
  // against distance, and a bar for each player showing how high they can get a
  // hand (solid: standing; pale: at the top of a good jump), placed where they
  // are along the throw and faded the further they are off its line.
  heights(sim) {
    const g = this.g;
    const P = sim.discPath;
    const w = this.c.clientWidth;
    const h = this.c.clientHeight;
    const narrow = w < 520;
    const H = narrow ? 84 : clamp(h * 0.2, 96, 150);
    const x0 = 8;
    const x1 = w - 8;
    const y0 = h - H - 8;
    const padL = 34;
    const padR = 14;
    const padT = 18;
    const padB = 18;
    // distance travelled along the ground
    const s = [0];
    for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
    const Send = Math.max(5, s[s.length - 1]);
    const R = sim.reach || { cut: { stand: 2.3, top: 2.9 }, def: { stand: 2.4, top: 3.0 } };
    // Where a point on the ground is along the throw (distance from the release,
    // on the line from release to landing) and how far to the side of it.
    const L = P[P.length - 1];
    const cl = Math.hypot(L.x - P[0].x, L.y - P[0].y) || 1;
    const ux = (L.x - P[0].x) / cl;
    const uy = (L.y - P[0].y) / cl;
    const k0 = Send / cl; // a curved path is a little longer than its chord
    const along = (p) => {
      const a = (p.x - P[0].x) * ux + (p.y - P[0].y) * uy;
      return { s: Math.max(0, a) * k0, off: Math.abs((p.x - P[0].x) * uy - (p.y - P[0].y) * ux) };
    };
    // room for players beyond the landing spot
    let S = Send;
    for (const who of ['cut', 'def']) if (sim[who]) S = Math.max(S, along(sim[who]).s + 2);
    let zMax = Math.max(3.6, R.cut.top + 0.4, R.def.top + 0.4);
    for (const q of P) zMax = Math.max(zMax, q.z * 1.12);
    const SX = (d) => x0 + padL + (d / S) * (x1 - x0 - padL - padR);
    const base = y0 + H - padB;
    const SZ = (z) => base - (z / zMax) * (H - padT - padB);

    // panel
    g.fillStyle = 'rgba(250,250,248,0.97)';
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(x0, y0, x1 - x0, H, 8);
    g.fill();
    g.stroke();
    g.font = '11px system-ui, sans-serif';
    g.textBaseline = 'middle';
    // height lines every 5 ft
    const FT = 0.3048;
    for (let ft = 0; ft * FT <= zMax; ft += 5) {
      const y = SZ(ft * FT);
      g.strokeStyle = ft === 0 ? 'rgba(60,110,60,0.9)' : 'rgba(0,0,0,0.08)';
      g.lineWidth = ft === 0 ? 2 : 1;
      g.beginPath();
      g.moveTo(SX(0), y);
      g.lineTo(x1 - padR, y);
      g.stroke();
      g.fillStyle = '#666';
      g.textAlign = 'right';
      g.fillText(`${ft} ft`, x0 + padL - 5, y);
    }
    // distance marks every 10 yd
    g.textAlign = 'center';
    g.fillStyle = '#888';
    for (let yd = 10; yd * YD < S; yd += 10) g.fillText(`${yd} yd`, SX(yd * YD), base + 10);
    g.textAlign = 'left';
    g.fillStyle = '#444';
    g.fillText(narrow ? 'Side view' : 'Side view of the throw · height', SX(0), y0 + 10);

    // players' reach bars
    const pose = sim.pose || {};
    const notes = [];
    for (const [who, col, label] of [['def', COL.def, 'D'], ['cut', COL.cut, 'C']]) {
      const p = sim[who];
      if (!p) continue;
      const a = along(p);
      const x = SX(a.s);
      const fade = a.off < 1.5 ? 1 : Math.max(0.2, 1 - (a.off - 1.5) / 6);
      const r = R[who];
      g.globalAlpha = fade;
      g.fillStyle = col;
      g.globalAlpha = fade * 0.3;
      g.fillRect(x - 4, SZ(r.top), 8, SZ(r.stand) - SZ(r.top));
      g.globalAlpha = fade * 0.85;
      g.fillRect(x - 4, SZ(r.stand), 8, base - SZ(r.stand));
      const lift = pose[who]?.lift || 0;
      if (lift > 0.02) {
        // hand height right now, in the air
        g.fillRect(x - 7, SZ(r.stand + lift) - 1.5, 14, 3);
      }
      g.globalAlpha = Math.max(fade, 0.7);
      g.font = 'bold 11px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(label, x, SZ(r.top) - 8);
      g.globalAlpha = 1;
      notes.push(a.off >= 2 ? `${label} ${Math.round(a.off / YD)} yd ${narrow ? 'off' : 'to the side'}` : `${label} on the line`);
    }
    g.font = '10px system-ui, sans-serif';
    g.fillStyle = '#666';
    g.textAlign = 'right';
    g.fillText(notes.reverse().join(' · '), x1 - padR, y0 + 10);

    // the flight: still to come dashed, flown solid
    const now = sim.discNow();
    let k = 0;
    if (now) {
      let bd = Infinity;
      for (let i = 0; i < P.length; i++) {
        const dd = Math.hypot(P[i].x - now.x, P[i].y - now.y) + Math.abs(P[i].z - now.z);
        if (dd < bd) {
          bd = dd;
          k = i;
        }
      }
    }
    if (sim.outcome) k = P.length - 1;
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.setLineDash([4, 4]);
    g.beginPath();
    for (let i = k; i < P.length; i++) (i === k ? g.moveTo : g.lineTo).call(g, SX(s[i]), SZ(P[i].z));
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = '#333';
    g.beginPath();
    for (let i = 0; i <= k; i++) (i === 0 ? g.moveTo : g.lineTo).call(g, SX(s[i]), SZ(P[i].z));
    g.stroke();
    // the disc now (or where the play ended)
    let dx = s[k];
    let dz = P[k].z;
    if (sim.outcome?.at && sim.outcome.type !== 'incomplete') {
      dx = along(sim.outcome.at).s;
      dz = now ? now.z : dz;
    }
    g.fillStyle = COL.disc;
    g.strokeStyle = '#222';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(SX(dx), SZ(dz), 6, 3, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#222';
    g.textAlign = 'left';
    g.font = '11px system-ui, sans-serif';
    g.fillText(`${(dz / FT).toFixed(1)} ft`, SX(dx) + 9, SZ(dz) - 8);
  }

  field(sim) {
    const g = this.g;
    const W = FIELD.width;
    const top = this.Y(FIELD.length);
    const bot = this.Y(this.yMin);
    g.fillStyle = COL.grass;
    g.fillRect(this.X(0) - 12, top - 6, W * this.sc + 24, bot - top + 12);
    // mowing stripes every 5 yd
    for (let y = sim.T.y; y < FIELD.length - FIELD.endzone; y += 10 * YD) {
      g.fillStyle = COL.grass2;
      g.fillRect(this.X(0), this.Y(y + 5 * YD), W * this.sc, 5 * YD * this.sc);
    }
    g.fillStyle = COL.endzone;
    g.fillRect(this.X(0), top, W * this.sc, FIELD.endzone * this.sc);
    // open side tint
    const os = sim.cfg.openSide;
    g.fillStyle = 'rgba(255,255,210,0.07)';
    const x0 = os > 0 ? sim.T.x : 0;
    g.fillRect(this.X(x0), top, (W / 2) * this.sc, bot - top);
    g.strokeStyle = COL.line;
    g.lineWidth = 2;
    g.strokeRect(this.X(0), top, W * this.sc, bot - top + 20);
    g.beginPath();
    g.moveTo(this.X(0), this.Y(FIELD.length - FIELD.endzone));
    g.lineTo(this.X(W), this.Y(FIELD.length - FIELD.endzone));
    g.stroke();
    // yard markers relative to the disc
    g.font = '11px system-ui, sans-serif';
    g.textBaseline = 'middle';
    for (let yd = 5; yd <= 60; yd += 5) {
      const y = sim.T.y + yd * YD;
      if (y > FIELD.length) break;
      g.strokeStyle = COL.faint;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(this.X(0), this.Y(y));
      g.lineTo(this.X(W), this.Y(y));
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.textAlign = 'right';
      g.fillText(`${yd}`, this.X(0) - 4, this.Y(y));
    }
    g.textAlign = 'center';
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.font = '600 12px system-ui, sans-serif';
    g.fillText('END ZONE', this.X(W / 2), this.Y(FIELD.length - FIELD.endzone / 2));
    g.fillText(os > 0 ? 'open side →' : '← open side', this.X(W / 2 + os * W * 0.28), this.Y(sim.T.y - 3.5));
    if (sim.cfg.weather.windSpeed > 0) this.windArrow(sim);
  }

  windArrow(sim) {
    const g = this.g;
    const a = (sim.cfg.weather.windDir * Math.PI) / 180;
    const cx = this.X(FIELD.width) - 34;
    const cy = this.Y(sim.T.y - 3.5);
    const L = 16;
    const dx = Math.sin(a) * L;
    const dy = -Math.cos(a) * L;
    g.strokeStyle = '#fff';
    g.fillStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx - dx, cy - dy);
    g.lineTo(cx + dx, cy + dy);
    g.stroke();
    const ang = Math.atan2(dy, dx);
    g.beginPath();
    g.moveTo(cx + dx, cy + dy);
    g.lineTo(cx + dx - 7 * Math.cos(ang - 0.5), cy + dy - 7 * Math.sin(ang - 0.5));
    g.lineTo(cx + dx - 7 * Math.cos(ang + 0.5), cy + dy - 7 * Math.sin(ang + 0.5));
    g.fill();
    g.font = '11px system-ui';
    g.textAlign = 'center';
    g.fillText(`${Math.round(sim.cfg.weather.windSpeed / 0.44704)} mph`, cx, cy + 26);
  }

  heatmap(heat) {
    const g = this.g;
    const s = heat.cell * this.sc;
    for (const c of heat.cells) {
      if (c.p < 0.4) continue;
      const a = Math.min(0.55, (c.p - 0.4) * 1.1);
      g.fillStyle = c.accept ? `rgba(40,190,90,${a + 0.1})` : `rgba(255,255,255,${a * 0.5})`;
      g.fillRect(this.X(c.x) - s / 2, this.Y(c.y) - s / 2, s, s);
    }
  }

  trails(sim) {
    const g = this.g;
    const line = (pts, col) => {
      if (pts.length < 2) return;
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(this.X(pts[0].x), this.Y(pts[0].y));
      for (const p of pts) g.lineTo(this.X(p.x), this.Y(p.y));
      g.stroke();
    };
    line(sim.trail.def, 'rgba(200,65,47,0.45)');
    line(sim.trail.cut, 'rgba(37,99,201,0.55)');
  }

  plans(sim) {
    const g = this.g;
    const ps = sim.planPaths || [];
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      const best = i === 0;
      g.setLineDash(best ? [6, 4] : [3, 5]);
      g.lineWidth = best ? 2 : 1;
      g.strokeStyle = best ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.4)';
      g.beginPath();
      p.path.forEach((q, j) => (j ? g.lineTo(this.X(q.x), this.Y(q.y)) : g.moveTo(this.X(q.x), this.Y(q.y))));
      g.stroke();
      if (best) {
        g.strokeStyle = 'rgba(200,65,47,0.6)';
        g.lineWidth = 1.5;
        g.beginPath();
        p.dpath.forEach((q, j) => (j ? g.lineTo(this.X(q.x), this.Y(q.y)) : g.moveTo(this.X(q.x), this.Y(q.y))));
        g.stroke();
      }
    }
    g.setLineDash([]);
  }

  // The drawn route: numbered points, S marks a stutter step, a ring and a time
  // mark a wait. Each leg's line shows its pace: thick for a sprint, thin dots for a jog.
  route(sim, pts, editing) {
    const g = this.g;
    const done = editing ? 0 : sim.routeIdx || 0;
    const a = editing ? 0.95 : 0.6;
    let prev = editing || !sim.trail?.cut?.length ? sim.cut : sim.trail.cut[0];
    pts.forEach((p) => {
      const pace = p.pace ?? 1;
      g.lineWidth = pace > 0.9 ? 3 : pace > 0.6 ? 2 : 1.5;
      g.setLineDash(pace > 0.9 ? [8, 5] : pace > 0.6 ? [5, 5] : [2, 4]);
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.beginPath();
      g.moveTo(this.X(prev.x), this.Y(prev.y));
      g.lineTo(this.X(p.x), this.Y(p.y));
      g.stroke();
      prev = p;
    });
    g.setLineDash([]);
    pts.forEach((p, i) => {
      const x = this.X(p.x);
      const y = this.Y(p.y);
      if (p.wait > 0) {
        g.beginPath();
        g.arc(x, y, 12, 0, Math.PI * 2);
        g.strokeStyle = `rgba(255,211,77,${a})`;
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.9)';
        g.font = '600 10px system-ui';
        // left of the point: "covers here" sits to the right of the cutter
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.fillText(`wait ${p.wait} s`, x - 15, y);
      }
      g.beginPath();
      g.arc(x, y, 8, 0, Math.PI * 2);
      g.fillStyle = i < done ? 'rgba(255,255,255,0.4)' : p.stutter ? '#ffd34d' : '#ffffff';
      g.fill();
      g.strokeStyle = COL.cut;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = COL.cut;
      g.font = '700 10px system-ui';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(p.stutter ? 'S' : `${i + 1}`, x, y + 0.5);
    });
  }

  // Disc reads: a circle in the player's colour where they think the disc will
  // come down, as big as they are unsure, with an eye in the middle.
  reads(sim) {
    const g = this.g;
    for (const [who, col] of [['cut', COL.cut], ['def', COL.def]]) {
      const r = sim.reads?.[who];
      if (!r) continue;
      const x = this.X(r.x);
      const y = this.Y(r.y);
      const R = Math.max(7, r.r * this.sc);
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fillStyle = col + '22';
      g.fill();
      g.setLineDash([4, 3]);
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
      // the eye: an almond with a pupil
      const w = 9;
      const h = 5.5;
      g.beginPath();
      g.moveTo(x - w, y);
      g.quadraticCurveTo(x, y - 2 * h, x + w, y);
      g.quadraticCurveTo(x, y + 2 * h, x - w, y);
      g.closePath();
      g.fillStyle = '#ffffff';
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 1.8;
      g.stroke();
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
    }
  }

  // Covering spot, shown (and draggable) before the play starts.
  cover(c, cut) {
    const g = this.g;
    g.strokeStyle = 'rgba(200,65,47,0.6)';
    g.setLineDash([2, 3]);
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(this.X(cut.x), this.Y(cut.y));
    g.lineTo(this.X(c.x), this.Y(c.y));
    g.stroke();
    g.setLineDash([]);
    this.cross(c, 7, 2.5);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = '11px system-ui';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText('covers here', this.X(c.x) + 10, this.Y(c.y));
  }

  stance(sim) {
    if (sim.defTarget) this.cross(sim.defTarget, 4, 1.5);
  }

  cross(t, r, w) {
    const g = this.g;
    const x = this.X(t.x);
    const y = this.Y(t.y);
    g.strokeStyle = 'rgba(200,65,47,0.95)';
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x - r, y - r);
    g.lineTo(x + r, y + r);
    g.moveTo(x + r, y - r);
    g.lineTo(x - r, y + r);
    g.stroke();
  }

  target(t) {
    const g = this.g;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 1.5;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.arc(this.X(t.x), this.Y(t.y), 1.0 * this.sc, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }

  // The user's throw: target, the path they drew, and the flight they'll get.
  aim(sim, a) {
    const g = this.g;
    if (a.target) {
      const x = this.X(a.target.x);
      const y = this.Y(a.target.y);
      g.strokeStyle = '#ffd34d';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(x, y, 0.9 * this.sc, 0, Math.PI * 2);
      g.moveTo(x - 0.9 * this.sc - 4, y);
      g.lineTo(x + 0.9 * this.sc + 4, y);
      g.moveTo(x, y - 0.9 * this.sc - 4);
      g.lineTo(x, y + 0.9 * this.sc + 4);
      g.stroke();
    }
    if (a.pts && a.pts.length > 1) {
      g.strokeStyle = 'rgba(255,211,77,0.8)';
      g.lineWidth = 3;
      g.beginPath();
      a.pts.forEach((p, i) => (i ? g.lineTo(this.X(p.x), this.Y(p.y)) : g.moveTo(this.X(p.x), this.Y(p.y))));
      g.stroke();
    }
    if (a.preview && a.preview.length > 1) {
      // the expected flight, lifted by its height like the disc itself
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 1.5;
      g.setLineDash([4, 4]);
      g.beginPath();
      a.preview.forEach((p, i) => {
        const x = this.X(p.x);
        const y = this.Y(p.y) - p.z * LIFT * this.sc;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      a.preview.forEach((p, i) => (i ? g.lineTo(this.X(p.x), this.Y(p.y)) : g.moveTo(this.X(p.x), this.Y(p.y))));
      g.stroke();
    }
  }

  mark(at, col) {
    const g = this.g;
    g.strokeStyle = col;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(this.X(at.x), this.Y(at.y), 0.9 * this.sc, 0, Math.PI * 2);
    g.stroke();
  }

  // ---- people ----------------------------------------------------------------
  people(sim) {
    const list = [];
    const t = sim.t;
    for (const o of sim.obstacles) list.push({ x: o.x, y: o.y, col: COL.stack, arms: 'ready', id: 'stack', t });
    // the stack's defenders, on the force side
    for (const o of sim.stackDefs || []) list.push({ x: o.x, y: o.y, col: COL.stackDef, arms: 'mark', face: -sim.cfg.openSide, id: 'sdef', t });
    const throwing = sim.phase === 'windup';
    const thrown = sim.phase === 'flight' || (sim.phase === 'done' && sim.outcome?.thrown);
    list.push({ x: sim.T.x, y: sim.T.y, col: COL.thrower, arms: throwing ? 'cock' : thrown ? 'follow' : 'hold', face: sim.cfg.openSide, id: 'T', t });
    list.push({ x: sim.T.x - sim.cfg.openSide * 0.9, y: sim.T.y + 0.5, col: COL.mark, arms: 'mark', id: 'mark', t });
    const pd = sim.pose?.def || {};
    const pc = sim.pose?.cut || {};
    list.push({ ...sim.def, ...pd, col: COL.def, arms: 'out', id: 'def', t });
    list.push({ ...sim.cut, ...pc, col: COL.cut, arms: 'run', id: 'cut', t });
    // farther downfield first, so nearer figures overlap them
    list.sort((a, b) => b.y - a.y);
    for (const p of list) this.figure(p);
  }

  // A cartoon figure in the style of a restroom-sign person, standing on its
  // spot on the field. Runs, plants, stutters, jumps and lays out.
  figure(p) {
    const g = this.g;
    const H = this.figH;
    const gx = this.X(p.x);
    const gy = this.Y(p.y);
    const vx = p.vx || 0;
    const vy = -(p.vy || 0); // screen y is down
    const s = Math.hypot(vx, vy);
    const ax = p.ax || 0;
    const ay = -(p.ay || 0);
    // facing: left or right on screen; keep the last one when running up or down
    let face = p.face ?? this.facing.get(p.id) ?? 1;
    if (Math.abs(vx) > 0.6) face = Math.sign(vx);
    this.facing.set(p.id, face);
    const side = s > 0.3 ? Math.abs(vx) / s : 0; // 1 = running across the screen
    const run = clamp(s / 6, 0, 1);
    const lift = (p.lift || 0) * LIFT * this.sc;

    // shadow on the ground
    g.fillStyle = `rgba(0,0,0,${0.28 - Math.min(0.14, lift / 120)})`;
    g.beginPath();
    g.ellipse(gx, gy, H * (p.down ? 0.5 : 0.26), H * 0.09, 0, 0, Math.PI * 2);
    g.fill();

    const segs = [];
    const W = H * 0.15; // limb thickness
    const seg = (x1, y1, x2, y2, w = W) => segs.push([x1, y1, x2, y2, w]);
    let head;

    if (p.down) {
      // A dive, drawn along its direction: push off (tipping forward), fly
      // flat with arms reaching, then land and slide.
      const dv = p.dive || { age: 1, ux: face, uy: 0 };
      const age = dv.age;
      const um = Math.hypot(dv.ux, dv.uy) || 1;
      const dx = dv.ux / um;
      const dy = -dv.uy / um; // screen y is down
      // body lying that way, foreshortened when it points up or down the screen
      const fx = dx;
      const fy2 = dy * 0.7;
      const k = clamp(age / 0.16, 0, 1); // 0 upright -> 1 flat
      const ease = k * k * (3 - 2 * k);
      let axX = fx * ease;
      let axY = -(1 - ease) + fy2 * ease;
      const am = Math.hypot(axX, axY) || 1;
      const flatLen = Math.max(0.75, Math.hypot(fx, fy2)); // keep some length head-on
      const len = (1 - ease) + ease * flatLen;
      axX = (axX / am) * len;
      axY = (axY / am) * len;
      const air = age < 0.3 ? Math.sin((Math.PI * age) / 0.3) * 0.35 * this.sc : 0; // off the ground
      const up = air + ease * H * 0.08;
      // across the body, for spreading legs and arms
      const pxx = -axY / (Math.hypot(axX, axY) || 1);
      const pyy = axX / (Math.hypot(axX, axY) || 1);
      const feetX = gx - axX * H * 0.44 * ease;
      const feetY = gy - up - axY * H * 0.44 * ease;
      const hipX = feetX + axX * H * 0.44;
      const hipY2 = feetY + axY * H * 0.44;
      const nkX = hipX + axX * H * 0.32;
      const nkY = hipY2 + axY * H * 0.32;
      // legs trail, a little apart and kicked up in the air
      const kick = age < 0.35 ? H * 0.05 : 0;
      for (const kk of [1, -1]) seg(hipX, hipY2, feetX + kk * pxx * H * 0.06, feetY + kk * pyy * H * 0.06 - kick * (kk > 0 ? 1 : 0.4));
      seg(hipX, hipY2, nkX, nkY, H * 0.22); // body
      // arms stretched out past the head, reaching for the disc
      const reach = H * (0.3 + 0.16 * ease);
      for (const kk of [1, -1]) {
        seg(nkX + kk * pxx * H * 0.1, nkY + kk * pyy * H * 0.1, nkX + axX * reach + kk * pxx * H * 0.24, nkY + axY * reach + kk * pyy * H * 0.24, W * 0.7);
      }
      head = [nkX + axX * H * 0.17, nkY + axY * H * 0.17 - H * 0.05 * ease]; // head up, eyes on the disc
      // speed lines behind, while it's flying
      if (age < 0.6) {
        const fade = 1 - age / 0.6;
        g.strokeStyle = `rgba(255,255,255,${0.7 * fade})`;
        g.lineWidth = 2;
        g.lineCap = 'round';
        const bx = -dx;
        const by = -fy2 / (Math.hypot(dx, fy2) || 1) * Math.hypot(dx, fy2);
        const bm = Math.hypot(bx, by) || 1;
        for (const o of [-1, 0, 1]) {
          const sx0 = feetX + bx / bm * H * 0.12 + o * pxx * H * 0.14;
          const sy0 = feetY + by / bm * H * 0.12 + o * pyy * H * 0.14;
          g.beginPath();
          g.moveTo(sx0, sy0);
          g.lineTo(sx0 + bx / bm * H * (0.35 - 0.1 * Math.abs(o)), sy0 + by / bm * H * (0.35 - 0.1 * Math.abs(o)));
          g.stroke();
        }
      }
    } else {
      const fy = gy - lift; // feet
      const crouch = p.stutter ? 0.06 : p.lift ? 0.03 : 0;
      const hipY = fy - H * (0.44 - crouch);
      // lean: forward with speed across the screen, and into any hard change of direction
      const lean = clamp(face * 0.22 * run * side + ax / 45, -0.5, 0.5);
      const nx = gx + Math.sin(lean) * H * 0.3;
      const ny = hipY - Math.cos(lean) * H * 0.3;
      head = [nx + Math.sin(lean) * H * 0.15, ny - Math.cos(lean) * H * 0.15];
      // seen from the front, shoulders and hips are wide; side-on they line up
      const front = 1 - 0.85 * side;
      const sh = H * 0.13 * front;
      const hp = H * 0.065 * front;
      seg(gx, hipY, nx, ny + H * 0.03, H * 0.24); // torso
      // legs
      const L = H * 0.44;
      const phase = ((p.stride || 0) / (p.stutter ? 0.9 : 3.2)) * Math.PI * 2;
      const amp = p.stutter ? 0.25 : 0.6 * run;
      const sw = Math.sin(phase) * amp;
      const planting = Math.hypot(ax, ay) > 6 && !p.lift;
      const spread = planting ? H * 0.16 : 0;
      if (p.lift) {
        // knees tucked a little in the air
        seg(gx - hp, hipY, gx - hp - face * H * 0.06, hipY + L * 0.85);
        seg(gx + hp, hipY, gx + hp + face * H * 0.04, hipY + L * 0.8);
      } else {
        for (const k of [1, -1]) {
          const a = sw * k;
          // running at or away from the viewer: alternate knee lifts
          const knee = Math.max(0, Math.sin(phase) * k) * H * 0.26 * front * (p.stutter ? 0.6 : run);
          const hx = gx + k * hp;
          const fx = hx + face * Math.sin(a) * L * side + (planting ? k * spread : 0);
          seg(hx, hipY, fx, hipY + Math.cos(a) * L - knee);
        }
      }
      // arms, from the shoulders, bent at the elbow. Angles: 0 = hanging
      // straight down, +/- = swung toward screen right/left, pi = straight up.
      const sy = ny + H * 0.05;
      const U = H * 0.19; // upper arm
      const F = H * 0.18; // forearm
      const arm = (k, a1, a2) => {
        const sx = nx + k * sh;
        const ex = sx + Math.sin(a1) * U;
        const ey = sy + Math.cos(a1) * U;
        seg(sx, sy, ex, ey, W * 0.85);
        seg(ex, ey, ex + Math.sin(a2) * F, ey + Math.cos(a2) * F, W * 0.8);
      };
      const t = p.t || 0;
      const wob = (k, f, amp) => amp * Math.sin(t * f + k * 1.7 + (p.x || 0)); // a little life
      if (p.lift) {
        // reaching up for the disc, one hand a little higher
        arm(-1, -2.7, -2.95);
        arm(1, 2.55, 2.85);
      } else if (planting) {
        // flung out for balance through the cut
        arm(-1, -1.35, -1.75);
        arm(1, 1.35, 1.75);
      } else if (p.arms === 'cock') {
        arm(face, -face * 1.55, -face * 2.0); // disc taken back across the body
        arm(-face, -face * 0.5, face * 0.6);
      } else if (p.arms === 'follow') {
        arm(face, face * 1.6, face * 1.75); // follow-through toward the target
        arm(-face, -face * 0.6, -face * 0.2);
      } else if (p.arms === 'hold') {
        arm(face, face * 0.7, face * 1.6); // disc out in front, looking
        arm(-face, -face * 0.5, -face * 1.1);
      } else if ((p.arms === 'out' && s < 3) || p.arms === 'mark') {
        // marking: arms wide and busy
        for (const k of [1, -1]) arm(k, k * (1.2 + wob(k, 7, 0.18)), k * (2.15 + wob(k, 9, 0.35)));
      } else if (p.arms === 'ready' || s < 0.6) {
        // athletic ready position: elbows out, hands up in front
        for (const k of [1, -1]) arm(k, k * (0.45 + wob(k, 3, 0.05)), k * (1.5 + wob(k, 3, 0.1)));
      } else {
        // sprinting: big swing from the shoulder, elbow at about 90 degrees
        const sw2 = Math.sin(phase) * (p.stutter ? 0.5 : 1.25) * Math.max(0.35, run);
        for (const k of [1, -1]) {
          const swing = -sw2 * k; // opposite to the leg on that side
          // side-on: swings forward and back; front-on: elbows out, hand pumps up to the chest
          const lift = Math.max(0, swing);
          const a1 = face * swing * side + k * (0.3 + 0.25 * lift) * front;
          // the forward arm folds up tight, the trailing arm opens out behind
          const a2 = a1 + face * (swing > 0 ? 1.7 : 0.5) * side - k * (1.2 + 1.3 * lift) * front;
          arm(k, a1, a2);
        }
      }
    }
    // white outline, then the figure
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

  // Height is shown three ways: the disc grows as it rises, it lifts off its
  // shadow, and the shadow fades.
  discDraw(sim) {
    const g = this.g;
    let d = sim.discNow();
    if (!d) {
      if (sim.outcome) return;
      d = { x: sim.T.x + sim.cfg.openSide * 0.45, y: sim.T.y + 0.1, z: 1.0 };
    }
    if (sim.outcome && sim.outcome.at && sim.outcome.type !== 'incomplete' && sim.outcome.type !== 'pick') d = { ...sim.outcome.at, z: 1.0 };
    const r0 = Math.max(3.5, 0.32 * this.sc);
    const sx = this.X(d.x);
    const sy = this.Y(d.y);
    const lift = d.z * LIFT * this.sc;
    g.fillStyle = `rgba(0,0,0,${0.35 - Math.min(0.2, d.z * 0.05)})`;
    g.beginPath();
    g.ellipse(sx, sy, r0, r0 * 0.6, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx, sy - lift);
    g.stroke();
    const r = r0 * (1 + d.z / 2.2);
    g.fillStyle = COL.disc;
    g.strokeStyle = '#333';
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(sx, sy - lift, r, r * 0.85, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (sim.disc?.inverted) {
      // upside down: show the rim's inside
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.ellipse(sx, sy - lift, r * 0.7, r * 0.6, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
}
