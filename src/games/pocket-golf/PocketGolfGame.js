import { CanvasGame, INK, DIRS, held } from '../../framework/CanvasGame.js';
import * as L from './logic.js';

const W = 600;
const H = 900;
const DEAD_ZONE = 14; // a shorter drag cancels the putt
const FULL_DRAG = 210; // drag length past the dead zone for full power
const { HOLES, BALL_R } = L;

function resultName(strokes, par) {
  const d = strokes - par;
  if (strokes === 1) return 'Hole in one!';
  if (d < -1) return 'Eagle!';
  return { '-1': 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' }[d] ?? `${d} over par`;
}

const versusPar = d => (d === 0 ? 'level with par' : `${Math.abs(d)} ${d > 0 ? 'over' : 'under'} par`);

// Pocket Golf: nine small holes, as few putts as you can.
export class PocketGolfGame extends CanvasGame {
  constructor() {
    super({
      id: 'pocket-golf',
      name: 'Pocket Golf',
      subtitle: 'Nine Tiny Holes',
      description: 'Drag back, let go and putt your way around nine small holes. Bank shots off the walls and mind the sand, the water and the windmill.',
      icon: '⛳',
      genre: 'Sports',
      modes: ['9 Holes'],
      width: W,
      height: H,
      background: ['#ffd28a', '#f2875a']
    });
    this.round = null;
  }

  reset() {
    this.round = L.createRound();
    this.power = 0.5; // keyboard aim
    this.turning = 0; // seconds a turn key has been held
    this.keyAim = false;
    this.newHole();
  }

  newHole() {
    this.drag = null;
    this.intro = 0; // seconds since the hole appeared
    this.cardAge = 0;
    this.verdict = '';
    this.sunkAt = null;
    this.aimAtCup();
  }

  aimAtCup() {
    const { ball, hole } = this.round;
    const [x, y] = HOLES[hole].cup;
    this.angle = Math.atan2(y - ball.y, x - ball.x);
  }

  stats() {
    const s = this.round;
    const now = s.phase === 'card' || s.phase === 'done' ? 0 : s.strokes;
    return [
      ['Hole', `${s.hole + 1}/${HOLES.length}`],
      ['Par', HOLES[s.hole].par],
      ['Strokes', Math.min(s.strokes, L.MAX_STROKES)],
      ['Total', L.total(s) + Math.min(now, L.MAX_STROKES)]
    ];
  }

  getControlsGuide() {
    return [
      { label: 'Putt', keys: 'Drag back anywhere, then let go' },
      { label: 'Cancel a putt', keys: 'Drag back to where you started' },
      { label: 'Aim with keys', keys: '← → aim, ↑ ↓ power, Space putts' },
      { label: 'Water', keys: 'One extra stroke, back to your last spot' }
    ];
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  pointerDown(p) {
    if (this.round.phase === 'card') this.leaveCard();
    else if (!this.drag) this.drag = { id: p.id, from: p, to: p };
  }

  pointerMove(p) {
    if (this.drag?.id === p.id) this.drag.to = p;
  }

  pointerUp(p, e) {
    if (this.drag?.id !== p.id) return;
    if (e.type === 'pointerup') this.drag.to = p;
    const shot = this.dragShot();
    this.drag = null;
    if (shot && e.type === 'pointerup' && this.accepting) this.putt(shot.angle, shot.power);
  }

  /** The putt the current drag stands for, or null while it is too short. */
  dragShot() {
    const { from, to } = this.drag;
    const dx = from.x - to.x;
    const dy = from.y - to.y;
    const len = Math.hypot(dx, dy) - DEAD_ZONE;
    return len > 0 ? { angle: Math.atan2(dy, dx), power: Math.min(1, 0.03 + len / FULL_DRAG) } : null;
  }

  putt(angle, power) {
    if (!L.putt(this.round, angle, power)) return;
    this.audio?.beep(170 + power * 120, 0.09, 'triangle', 0.35);
    this.intro = 9;
  }

  leaveCard() {
    if (this.cardAge < 0.5) return;
    const s = this.round;
    L.nextHole(s);
    this.audio?.click();
    if (s.phase !== 'done') {
      this.newHole();
      return;
    }
    const score = L.total(s);
    this.finish({
      title: 'Round complete',
      score,
      lowerWins: true,
      format: n => `${n} strokes`,
      note: `You finished ${versusPar(score - L.parOf())}.`
    });
  }

  aimWithKeys(dt, input) {
    const turn = (held(input, DIRS.right) ? 1 : 0) - (held(input, DIRS.left) ? 1 : 0);
    const lift = (held(input, DIRS.up) ? 1 : 0) - (held(input, DIRS.down) ? 1 : 0);
    this.turning = turn ? this.turning + dt : 0;
    if (turn || lift) this.keyAim = true;
    // Slow at first for fine aiming, faster while held
    this.angle += turn * dt * Math.min(2.4, 0.25 + this.turning * 2.2);
    this.power = Math.max(0.05, Math.min(1, this.power + lift * dt * 0.55));
    if (!input.wasJustPressed('Space')) return;
    if (this.keyAim) this.putt(this.angle, this.power);
    this.keyAim = true; // the first press only shows the aim
  }

  // -------------------------------------------------------------------------
  // Round
  // -------------------------------------------------------------------------
  tick(dt, input) {
    const s = this.round;
    this.intro += dt;
    if (s.phase === 'card') {
      this.cardAge += dt;
      if (input.wasJustPressed('Space') || input.wasJustPressed('Enter')) this.leaveCard();
      return;
    }
    if (this.drag) this.keyAim = false;
    else if (s.phase === 'aim') this.aimWithKeys(dt, input);
    for (const e of L.step(s, dt)) this.react(e);
  }

  react(e) {
    const s = this.round;
    const { ball } = s;
    const a = this.audio;
    if (e.type === 'bounce') {
      a?.beep(420 + e.force * 200, 0.06, 'triangle', Math.min(0.3, 0.05 + e.force * 0.4));
      if (e.force > 0.25) this.burst(e.x, e.y, '#fff4dc', 4, 90);
    } else if (e.type === 'splash') {
      a?.whoosh(0.35, 1800, 300, 0.4);
      this.burst(e.x, e.y, '#4cc3ff', 22, 210);
      this.float('Splash! +1 stroke', Math.max(130, Math.min(W - 130, e.x)), e.y - 30, '#fff', 28);
    } else if (e.type === 'rest') {
      this.aimAtCup();
    } else if (e.type === 'limit') {
      this.verdict = 'Out of strokes';
      a?.thump();
    } else if (e.type === 'sunk') {
      const [x, y] = HOLES[s.hole].cup;
      this.verdict = s.strokes > L.MAX_STROKES ? 'In the cup' : resultName(s.strokes, HOLES[s.hole].par);
      this.sunkAt = this.time;
      this.sunkFrom = { x: ball.x, y: ball.y };
      if (s.strokes === 1) a?.victory();
      else a?.chime();
      for (const c of ['#ff5d73', '#ffd93d', '#3ba7ff']) this.burst(x, y, c, s.strokes === 1 ? 22 : 9, 230);
    }
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  draw(g) {
    const s = this.round;
    const h = HOLES[s.hole];
    g.lineCap = g.lineJoin = 'round';
    this.drawCourse(g, h);
    this.drawAim(g);
    this.drawBall(g);
    this.drawFlag(g, h);
    this.drawFooter(g, h);
    if (s.phase === 'card' || s.phase === 'done') this.drawCard(g);
    else this.drawBanner(g, h);
  }

  path(g, points, closed = true) {
    g.beginPath();
    points.forEach(([x, y]) => g.lineTo(x, y));
    if (closed) g.closePath();
  }

  drawCourse(g, h) {
    // Drop shadow, then the grass with everything that lies on it
    g.save();
    g.translate(0, 12);
    this.path(g, h.outline);
    g.fillStyle = g.strokeStyle = 'rgba(11, 18, 48, 0.28)';
    g.lineWidth = 18;
    g.fill();
    g.stroke();
    g.restore();

    g.save();
    this.path(g, h.outline);
    g.clip();
    g.fillStyle = '#62cf6b';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#72db78';
    for (let y = 0; y < H; y += 110) g.fillRect(0, y, W, 55);
    h.slopes?.forEach(z => this.drawSlope(g, z));
    for (const [x, y, rx, ry] of h.sand ?? []) {
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fillStyle = '#ffe2a0';
      g.fill();
      g.strokeStyle = '#eebf68';
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = '#e0ab52';
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const r = 0.25 + (i % 4) * 0.17;
        g.fillRect(x + Math.cos(a) * rx * r - 2, y + Math.sin(a) * ry * r - 2, 4, 4);
      }
    }
    for (const e of h.water ?? []) this.drawWater(g, e);
    this.drawCup(g, h.cup);
    g.restore();

    const lines = [h.outline, ...(h.blocks ?? [])].map(p => [p, true]).concat((h.walls ?? []).map(p => [p, false]));
    for (const p of h.blocks ?? []) {
      this.path(g, p);
      g.fillStyle = '#fff4dc';
      g.fill();
    }
    for (const [color, width] of [[INK, L.WALL * 2 + 3], ['#fff4dc', L.WALL * 2 - 5]]) {
      g.strokeStyle = color;
      g.lineWidth = width;
      for (const [points, closed] of lines) {
        this.path(g, points, closed);
        g.stroke();
      }
    }
    for (const m of h.movers ?? []) this.drawMover(g, m);
  }

  drawSlope(g, z) {
    const across = Math.abs(z.ax) > Math.abs(z.ay);
    const long = across ? z.w : z.h;
    const wide = across ? z.h : z.w;
    g.save();
    g.beginPath();
    g.rect(z.x, z.y, z.w, z.h);
    g.clip();
    g.fillStyle = 'rgba(16, 122, 72, 0.32)';
    g.fillRect(z.x, z.y, z.w, z.h);
    g.translate(z.x + z.w / 2, z.y + z.h / 2);
    g.rotate(Math.atan2(z.ay, z.ax));
    g.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    g.lineWidth = 6;
    g.beginPath();
    const shift = (this.time * 30) % 60;
    for (let u = -long / 2 - 60; u < long / 2 + 60; u += 60) {
      for (let v = -wide / 2 + 28; v < wide / 2; v += 56) {
        g.moveTo(u + shift - 7, v - 10);
        g.lineTo(u + shift + 5, v);
        g.lineTo(u + shift - 7, v + 10);
      }
    }
    g.stroke();
    g.restore();
  }

  drawWater(g, [x, y, rx, ry]) {
    g.save();
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = '#4cc3ff';
    g.fill();
    g.strokeStyle = '#e8f9ff';
    g.lineWidth = 6;
    g.stroke();
    g.clip();
    g.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    g.lineWidth = 4;
    g.beginPath();
    for (let i = 0, wy = y - ry + 26; wy < y + ry; wy += 34, i++) {
      const wx = x + Math.sin(this.time * 0.9 + i * 2) * rx * 0.35;
      g.moveTo(wx - 20, wy);
      g.quadraticCurveTo(wx - 10, wy - 8, wx, wy);
      g.quadraticCurveTo(wx + 10, wy + 8, wx + 20, wy);
    }
    g.stroke();
    g.restore();
  }

  drawCup(g, [x, y]) {
    g.beginPath();
    g.arc(x, y, L.CUP_R, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.stroke();
  }

  drawFlag(g, { cup: [x, y] }) {
    const { ball } = this.round;
    // See-through while the ball is close to it
    g.globalAlpha = Math.hypot(ball.x - x - 10, ball.y - y + 35) < 70 ? 0.35 : 1;
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - 74);
    g.stroke();
    const wave = Math.sin(this.time * 4) * 4;
    g.beginPath();
    g.moveTo(x, y - 74);
    g.quadraticCurveTo(x + 20, y - 74 + wave, x + 44, y - 58 + wave);
    g.quadraticCurveTo(x + 20, y - 50 - wave, x, y - 42);
    g.closePath();
    g.fillStyle = '#ff5d73';
    g.fill();
    g.lineWidth = 3;
    g.stroke();
    g.globalAlpha = 1;
  }

  drawMover(g, m) {
    const [a, b] = L.moverAt(m, this.round.clock);
    for (const [color, width] of [[INK, L.BAR * 2 + 3], ['#ff5d73', L.BAR * 2 - 5]]) {
      g.strokeStyle = color;
      g.lineWidth = width;
      this.path(g, [a, b], false);
      g.stroke();
    }
    const x = (a[0] + b[0]) / 2;
    const y = (a[1] + b[1]) / 2;
    g.beginPath();
    g.arc(x, y, m.spin ? 15 : 5, 0, Math.PI * 2);
    g.fillStyle = m.spin ? '#ffd93d' : '#fff4dc';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 4;
    if (m.spin) g.stroke();
  }

  /** The putt being lined up, by drag or by keyboard. */
  get shot() {
    if (this.round.phase !== 'aim') return null;
    if (this.drag) return this.dragShot();
    return this.keyAim ? { angle: this.angle, power: this.power } : null;
  }

  powerColor(power) {
    return power < 0.45 ? '#3ddc84' : power < 0.78 ? '#ffd93d' : '#ff5d73';
  }

  drawAim(g) {
    const { ball, phase } = this.round;
    if (phase !== 'aim') return;
    const { shot } = this;
    if (!shot) {
      // A pulse around the ball says it is your turn
      const k = (this.time * 0.9) % 1;
      g.strokeStyle = `rgba(255, 255, 255, ${0.9 * (1 - k)})`;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(ball.x, ball.y, BALL_R + 3 + k * 22, 0, Math.PI * 2);
      g.stroke();
      return;
    }
    const cos = Math.cos(shot.angle);
    const sin = Math.sin(shot.angle);
    const at = d => [ball.x + cos * d, ball.y + sin * d];
    if (this.drag) {
      // The rubber band behind the ball
      g.strokeStyle = 'rgba(11, 18, 48, 0.35)';
      g.lineWidth = 7;
      this.path(g, [at(0), at(-20 - shot.power * 80)], false);
      g.stroke();
    }
    const reach = 60 + shot.power * 200;
    const slide = (this.time * 40) % 24;
    for (const [color, grow] of [[INK, 3], [this.powerColor(shot.power), 0]]) {
      g.fillStyle = color;
      g.beginPath();
      for (let d = 24 + slide; d < reach - 12; d += 24) {
        const [x, y] = at(d);
        const r = 5.5 + grow;
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, Math.PI * 2);
      }
      g.fill();
    }
    const [tx, ty] = at(reach);
    g.save();
    g.translate(tx, ty);
    g.rotate(shot.angle);
    this.path(g, [[16, 0], [-8, -14], [-8, 14]]);
    g.fillStyle = this.powerColor(shot.power);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3.5;
    g.stroke();
    g.restore();
  }

  drawBall(g) {
    const s = this.round;
    if (s.phase === 'splash' || s.phase === 'card' || s.phase === 'done') return;
    let { x, y } = s.ball;
    let r = BALL_R;
    if (this.sunkAt !== null) {
      // Roll to the middle of the cup and drop
      const k = Math.min(1, (this.time - this.sunkAt) * 3.5);
      const [cx, cy] = HOLES[s.hole].cup;
      x = this.sunkFrom.x + (cx - this.sunkFrom.x) * k;
      y = this.sunkFrom.y + (cy - this.sunkFrom.y) * k;
      r *= 1 - k * 0.45;
      g.globalAlpha = 1 - k * 0.5;
    } else {
      g.fillStyle = 'rgba(11, 18, 48, 0.25)';
      g.beginPath();
      g.arc(x + 3, y + 5, r, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(x, y, r - 1, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.globalAlpha = 1;
  }

  drawFooter(g, h) {
    this.text(g, `${this.round.hole + 1}. ${h.name}`, 40, 872, 28, INK, { align: 'left', weight: 700, maxWidth: 235 });
    const power = this.shot?.power ?? 0;
    this.text(g, 'Power', 350, 872, 24, INK, { align: 'right' });
    this.box(g, 362, 857, 198, 30, 15, 'rgba(255, 255, 255, 0.55)');
    if (power > 0) this.box(g, 362, 857, Math.max(30, 198 * power), 30, 15, this.powerColor(power));
    this.box(g, 362, 857, 198, 30, 15, null, INK, 3.5);
  }

  drawBanner(g, h) {
    const s = this.round;
    if (this.verdict) {
      const k = 1 + Math.sin(Math.min(1, (L.SUNK_TIME - s.wait) * 4) * Math.PI) * 0.12;
      g.save();
      g.translate(W / 2, 420);
      g.scale(k, k);
      this.box(g, -205, -46, 410, 92, 30, '#ffd93d', INK, 5);
      this.text(g, this.verdict, 0, 2, 46, INK, { weight: 700, maxWidth: 380 });
      g.restore();
      return;
    }
    if (this.shot || s.strokes > 0) return;
    if (s.hole === 0) {
      this.box(g, 50, 480, 500, 112, 28, '#fff', INK, 4);
      this.text(g, 'Drag back anywhere, then let go', W / 2, 516, 31, INK, { maxWidth: 470 });
      this.text(g, 'or arrow keys to aim, Space to putt', W / 2, 556, 25, '#3f4d86', { maxWidth: 470 });
    } else if (this.intro < 2) {
      g.globalAlpha = Math.min(1, (2 - this.intro) * 2);
      this.box(g, 90, 400, 420, 112, 28, '#fff', INK, 4);
      this.text(g, `Hole ${s.hole + 1}: ${h.name}`, W / 2, 436, 33, INK, { weight: 700, maxWidth: 390 });
      this.text(g, `Par ${h.par}`, W / 2, 478, 27, '#3f4d86');
      g.globalAlpha = 1;
    }
  }

  drawCard(g) {
    const s = this.round;
    const slide = (1 - Math.min(1, this.cardAge * 4)) ** 2 * 60;
    const last = s.scores.length === HOLES.length;
    g.fillStyle = 'rgba(11, 18, 48, 0.45)';
    g.fillRect(-W, -H, W * 3, H * 3);
    g.translate(0, slide);
    this.box(g, 40, 60, 520, 780, 34, '#fffaf0', INK, 5);
    this.text(g, this.verdict, W / 2, 112, 42, '#c2255c', { weight: 700, maxWidth: 480 });
    const columns = (y, a, b, c, size, color, weight = 600) => {
      this.text(g, a, 80, y, size, color, { align: 'left', weight, maxWidth: 270 });
      this.text(g, b, 400, y, size, color, { weight });
      this.text(g, c, 495, y, size, color, { weight });
    };
    columns(168, 'Hole', 'Par', 'You', 24, '#5b678f');
    HOLES.forEach((h, i) => {
      const y = 212 + i * 52;
      const played = i < s.scores.length;
      const you = s.scores[i];
      if (i === s.hole) this.box(g, 62, y - 25, 476, 50, 14, '#ffefb8');
      if (played && you !== h.par) this.box(g, 465, y - 20, 60, 40, 20, you < h.par ? '#b6f2c9' : '#ffd3d9');
      columns(y, `${i + 1}. ${h.name}`, h.par, played ? you : '', 28, INK);
    });
    g.fillStyle = INK;
    g.fillRect(70, 658, 460, 4);
    columns(690, last ? 'Final score' : 'So far', L.parOf(s.scores.length), L.total(s), 32, INK, 700);
    const y = 772;
    this.box(g, 110, y - 33, 380, 66, 26, '#ffd93d', INK, 4);
    this.text(g, last ? 'Finish the round' : 'Next hole', W / 2, y + 1, 32, INK, { weight: 700 });
  }
}
