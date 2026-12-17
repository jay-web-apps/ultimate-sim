import { FIELD, YD } from '../core/config.js';

const COL = {
  grass: '#5f9a5a',
  grass2: '#598f54',
  endzone: '#4f8a4c',
  line: 'rgba(255,255,255,0.9)',
  faint: 'rgba(255,255,255,0.22)',
  cut: '#2563c9',
  def: '#c8412f',
  stack: '#9aa09d',
  thrower: '#2563c9',
  disc: '#fafafa',
};

export class Renderer {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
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

  draw(sim, opts, heat) {
    this.layout(sim);
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.c.clientWidth, this.c.clientHeight);
    this.field(sim);
    if (opts.heat && heat) this.heatmap(heat);
    if (opts.trails) this.trails(sim);
    if (opts.plan && sim.phase === 'cut') this.plans(sim);
    this.stack(sim);
    this.thrower(sim);
    if (opts.stance && sim.phase !== 'flight' && sim.phase !== 'done') this.stance(sim);
    if (sim.disc) this.target(sim.disc.target);
    else if (sim.pending) this.target({ x: sim.pending.Cx, y: sim.pending.Cy });
    this.player(sim.def, COL.def);
    this.player(sim.cut, COL.cut);
    this.discDraw(sim);
    if (sim.outcome?.at) this.mark(sim.outcome.at, sim.outcome.type === 'complete' ? '#1f6f5c' : '#c8412f');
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

  stack(sim) {
    for (const o of sim.obstacles) this.dot(o.x, o.y, 0.45, COL.stack, '#ffffff');
  }

  thrower(sim) {
    const g = this.g;
    this.dot(sim.T.x, sim.T.y, 0.45, COL.thrower, '#fff');
    // the mark, on the break side
    const mx = sim.T.x - sim.cfg.openSide * 0.9;
    this.dot(mx, sim.T.y + 0.5, 0.4, '#e9a99f', '#fff');
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.font = '11px system-ui';
    g.textAlign = 'center';
    g.fillText('mark', this.X(mx), this.Y(sim.T.y + 0.5) + 16);
  }

  stance(sim) {
    const g = this.g;
    const t = sim.defTarget;
    if (!t) return;
    const x = this.X(t.x);
    const y = this.Y(t.y);
    g.strokeStyle = 'rgba(200,65,47,0.9)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - 4, y - 4);
    g.lineTo(x + 4, y + 4);
    g.moveTo(x + 4, y - 4);
    g.lineTo(x - 4, y + 4);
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

  mark(at, col) {
    const g = this.g;
    g.strokeStyle = col;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(this.X(at.x), this.Y(at.y), 0.9 * this.sc, 0, Math.PI * 2);
    g.stroke();
  }

  player(p, col) {
    const g = this.g;
    this.dot(p.x, p.y, 0.5, col, '#fff');
    const s = Math.hypot(p.vx, p.vy);
    if (s > 0.3) {
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(this.X(p.x), this.Y(p.y));
      g.lineTo(this.X(p.x + p.vx * 0.35), this.Y(p.y + p.vy * 0.35));
      g.stroke();
    }
  }

  dot(x, y, r, fill, stroke) {
    const g = this.g;
    g.beginPath();
    g.arc(this.X(x), this.Y(y), Math.max(4, r * this.sc), 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = stroke;
    g.stroke();
  }

  // Height is shown three ways: the disc grows as it rises, it lifts off its
  // shadow, and the shadow fades.
  discDraw(sim) {
    const g = this.g;
    let d = sim.discNow();
    if (!d) {
      if (sim.outcome) return;
      d = { x: sim.T.x + sim.cfg.openSide * 0.35, y: sim.T.y + 0.2, z: 1.0 };
    }
    if (sim.outcome && sim.outcome.at && sim.outcome.type !== 'incomplete') d = { ...sim.outcome.at, z: 1.0 };
    const r0 = Math.max(3.5, 0.32 * this.sc);
    const sx = this.X(d.x);
    const sy = this.Y(d.y);
    const lift = d.z * 0.55 * this.sc;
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
  }
}
