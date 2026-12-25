import { CanvasGame, INK, DIRS, held } from '../../framework/CanvasGame.js';
import * as L from './logic.js';

const COLORS = {
  r: '#ff5d73',
  o: '#ff9f43',
  y: '#ffd93d',
  g: '#3ddc84',
  b: '#3ba7ff',
  p: '#a77bff',
  '#': '#9aa7c2'
};
const POWER_LOOK = {
  wide: { color: '#3ba7ff', label: 'Wide paddle' },
  multi: { color: '#ff9f43', label: 'More balls' },
  slow: { color: '#3ddc84', label: 'Slow ball' },
  laser: { color: '#ff5d73', label: 'Laser' },
  life: { color: '#ff7ab8', label: 'Extra life' }
};
const { WIDTH: W, HEIGHT: H, PADDLE_Y, PADDLE_H, BALL_R } = L;

// Brick Breaker: bounce the ball off the paddle until every brick is gone.
export class BrickBreakerGame extends CanvasGame {
  constructor() {
    super({
      id: 'brick-breaker',
      name: 'Brick Breaker',
      subtitle: 'Bounce, Smash, Repeat',
      description: 'Bounce the ball off your paddle and smash every brick. Catch the capsules that fall for lasers, extra balls and more.',
      icon: '🧱',
      genre: 'Classic',
      modes: ['Classic'],
      width: W,
      height: H,
      background: ['#5b6cf0', '#2b2f86']
    });
    this.world = null;
  }

  reset() {
    this.world = L.createGame();
    this.target = null; // where the pointer last asked the paddle to go
    this.launching = false;
    this.squash = 0; // paddle bounce animation, 1 to 0
    this.intro = 0; // seconds since the level appeared
  }

  stats() {
    const { score, level, lives } = this.world;
    return [['Score', score], ['Level', level], ['Lives', lives]];
  }

  getControlsGuide() {
    return [
      { label: 'Move the paddle', keys: 'Mouse, drag, ← → or A D' },
      { label: 'Launch the ball', keys: 'Tap, click or Space' },
      { label: 'Aim', keys: 'Hit the ball near the edge of the paddle' }
    ];
  }

  // -------------------------------------------------------------------------
  // Input and rules
  // -------------------------------------------------------------------------
  pointerDown(p) {
    this.target = p.x;
    this.launching = true;
  }

  pointerMove(p) {
    this.target = p.x;
  }

  tick(dt, input) {
    const w = this.world;
    const level = w.level;
    const move = (held(input, DIRS.right) ? 1 : 0) - (held(input, DIRS.left) ? 1 : 0);
    const launch = this.launching || input.wasJustPressed('Space') || input.wasJustPressed('ArrowUp');
    const events = L.step(w, dt, { x: this.target, move, launch });
    this.target = null;
    this.launching = false;
    this.squash = Math.max(0, this.squash - dt * 6);
    this.intro += dt;
    for (const e of events) this.react(e);
    if (w.level !== level) this.intro = 0;
    if (w.phase === 'over') {
      this.audio?.crash();
      this.finish({ title: 'Out of balls', score: w.score, note: `You reached level ${w.level}, ${L.levelInfo(w.level).name}.` });
    }
  }

  react(e) {
    const a = this.audio;
    switch (e.type) {
      case 'launch':
        a?.whoosh(0.18, 700, 1800, 0.2);
        break;
      case 'wall':
        a?.beep(300, 0.04, 'sine', 0.07);
        break;
      case 'steel':
        a?.beep(1250, 0.06, 'triangle', 0.12);
        e.brick.hitAt = this.time;
        this.burst(e.x, e.y, '#ffffff', 3, 90);
        break;
      case 'crack':
        a?.beep(240, 0.07, 'square', 0.1);
        e.brick.hitAt = this.time;
        this.burst(e.x, e.y, COLORS[e.brick.color], 5, 110);
        break;
      case 'break':
        a?.beep(380 + Math.min(e.combo, 10) * 55, 0.09, 'triangle', 0.24);
        this.burst(e.x, e.y, COLORS[e.brick.color], 12, 190);
        if (e.points >= 30) this.float(`+${e.points}`, e.x, e.y, '#fff', 22);
        break;
      case 'paddle':
        a?.beep(190, 0.08, 'triangle', 0.25);
        this.squash = 1;
        break;
      case 'power':
        a?.chime();
        this.float(POWER_LOOK[e.kind].label, Math.max(90, Math.min(W - 90, this.world.paddle.x)), PADDLE_Y - 40, '#fff', 28);
        this.burst(this.world.paddle.x, PADDLE_Y, POWER_LOOK[e.kind].color, 14, 180);
        break;
      case 'laser':
        a?.laser(1100, 0.08);
        break;
      case 'lost':
        a?.thump();
        this.shake(0.7);
        this.burst(this.world.paddle.x, PADDLE_Y, '#ffffff', 16, 200);
        break;
      case 'clear':
        a?.victory();
        for (const c of 'roygbp') this.burst(60 + Math.random() * (W - 120), 160 + Math.random() * 260, COLORS[c], 18, 260);
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  draw(g) {
    const w = this.world;
    this.drawField(g);
    for (const k of w.bricks) this.drawBrick(g, k);
    for (const b of w.bolts) this.box(g, b.x - 4, b.y - 12, 8, 24, 4, '#ff5d73', INK, 2);
    for (const d of w.drops) this.drawDrop(g, d);
    this.drawPaddle(g);
    for (const b of w.balls) this.drawBall(g, b);
    this.drawPowers(g);
    this.drawMessage(g);
    g.restore(); // the field clip set by drawField
    g.save();
    this.box(g, -3, -3, W + 6, H + 6, 24, null, INK, 6);
  }

  drawField(g) {
    g.beginPath();
    g.roundRect(0, 0, W, H, 22);
    g.clip();
    g.fillStyle = '#dff1ff';
    g.fillRect(0, 0, W, H);
    // Soft drifting circles, like confetti behind glass
    const tints = ['#c9e6ff', '#d5dcff', '#ffe6ee'];
    for (let i = 0; i < 9; i++) {
      g.fillStyle = tints[i % 3];
      g.beginPath();
      g.arc((i * 173) % W, ((i * 241 + this.time * 9) % (H + 160)) - 80, 42 + (i % 4) * 14, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(255, 93, 115, 0.18)';
    g.fillRect(0, H - 14, W, 14);
  }

  drawBrick(g, k) {
    // Bricks drop in row by row when a level appears, and wobble when hit
    const wait = Math.min(1, Math.max(0, this.intro * 3.2 - (k.y - L.TOP) / 220));
    const y = k.y - (1 - wait) ** 2 * 500;
    const x = k.x + Math.sin((this.time - (k.hitAt ?? -9)) * 60) * Math.max(0, 4 - (this.time - (k.hitAt ?? -9)) * 22);
    this.box(g, x, y, k.w, k.h, 8, COLORS[k.color], INK, 3);
    g.fillStyle = 'rgba(255, 255, 255, 0.45)';
    g.beginPath();
    g.roundRect(x + 7, y + 5, k.w - 14, 5, 2.5);
    g.fill();
    if (k.steel) {
      g.fillStyle = INK;
      for (const rx of [10, k.w - 10]) {
        g.beginPath();
        g.arc(x + rx, y + k.h / 2 + 2, 3, 0, Math.PI * 2);
        g.fill();
      }
    } else if (k.hits > 1) {
      this.box(g, x + 14, y + 13, k.w - 28, 8, 4, '#fff', INK, 2);
    } else if (k.tough) {
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(x + 18, y + 1);
      g.lineTo(x + 25, y + 11);
      g.lineTo(x + 21, y + 17);
      g.lineTo(x + 31, y + 26);
      g.moveTo(x + 25, y + 11);
      g.lineTo(x + 37, y + 8);
      g.stroke();
    }
  }

  drawPaddle(g) {
    const { paddle, powers } = this.world;
    const s = Math.sin(this.squash * Math.PI) * 4;
    const w = paddle.w + s * 2;
    const x = paddle.x - w / 2;
    const y = PADDLE_Y + s;
    if (powers.laser > 0) {
      for (const cx of [x + 12, x + w - 12]) this.box(g, cx - 7, y - 12, 14, 18, 4, '#ffd93d', INK, 3);
    }
    this.box(g, x, y, w, PADDLE_H, 10, '#fff', INK, 3.5);
    this.box(g, x + 1.5, y + 1.5, 26, PADDLE_H - 3, 8, '#ff5d73');
    this.box(g, x + w - 27.5, y + 1.5, 26, PADDLE_H - 3, 8, '#ff5d73');
    g.fillStyle = 'rgba(11, 18, 48, 0.12)';
    g.fillRect(x + 28, y + PADDLE_H - 7, w - 56, 5);
  }

  drawBall(g, b) {
    if (this.world.phase === 'play') {
      g.fillStyle = '#ff9f43';
      for (let i = 4; i > 0; i--) {
        g.globalAlpha = 0.34 - i * 0.07;
        g.beginPath();
        g.arc(b.x - b.dx * i * 9, b.y - b.dy * i * 9, BALL_R - i, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.arc(b.x, b.y, BALL_R - 1.5, 0, Math.PI * 2);
    g.fillStyle = '#ff9f43';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = 'rgba(255, 255, 255, 0.8)';
    g.beginPath();
    g.arc(b.x - 3, b.y - 3, 2.6, 0, Math.PI * 2);
    g.fill();
  }

  drawDrop(g, d) {
    const y = d.y + Math.sin(this.time * 8 + d.x) * 2;
    this.box(g, d.x - 30, y - 17, 60, 34, 17, POWER_LOOK[d.kind].color, INK, 3);
    this.drawIcon(g, d.kind, d.x, y);
  }

  /** A white power-up symbol about 22 units high. */
  drawIcon(g, kind, x, y) {
    g.save();
    g.translate(x, y);
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    if (kind === 'wide') {
      g.moveTo(-14, 0);
      g.lineTo(14, 0);
      g.moveTo(-8, -6);
      g.lineTo(-14, 0);
      g.lineTo(-8, 6);
      g.moveTo(8, -6);
      g.lineTo(14, 0);
      g.lineTo(8, 6);
      g.stroke();
    } else if (kind === 'multi') {
      for (const [cx, cy] of [[-9, 4], [0, -5], [9, 4]]) {
        g.moveTo(cx + 5, cy);
        g.arc(cx, cy, 5, 0, Math.PI * 2);
      }
      g.fill();
    } else if (kind === 'slow') {
      g.arc(0, 0, 10, 0, Math.PI * 2);
      g.moveTo(0, -5);
      g.lineTo(0, 0);
      g.lineTo(4, 2);
      g.lineWidth = 3;
      g.stroke();
    } else if (kind === 'laser') {
      g.moveTo(3, -12);
      g.lineTo(-7, 2);
      g.lineTo(-1, 2);
      g.lineTo(-3, 12);
      g.lineTo(7, -2);
      g.lineTo(1, -2);
      g.fill();
    } else {
      g.moveTo(0, 10);
      g.bezierCurveTo(-18, -2, -9, -14, 0, -5);
      g.bezierCurveTo(9, -14, 18, -2, 0, 10);
      g.fill();
    }
    g.restore();
  }

  /** Power-ups in use, with the time each has left. */
  drawPowers(g) {
    let x = 18;
    for (const [kind, left] of Object.entries(this.world.powers)) {
      if (left <= 0) continue;
      this.box(g, x, H - 52, 120, 34, 17, 'rgba(11, 18, 48, 0.2)');
      this.box(g, x, H - 52, 34 + 86 * (left / L.POWERS[kind].time), 34, 17, POWER_LOOK[kind].color, INK, 3);
      this.drawIcon(g, kind, x + 18, H - 35);
      x += 132;
    }
  }

  drawMessage(g) {
    const w = this.world;
    if (w.phase === 'clear') {
      this.text(g, 'Level clear!', W / 2, 420, 60, INK, { weight: 700 });
      this.text(g, '+100', W / 2, 480, 36, '#c2255c', { weight: 700 });
    } else if (w.phase === 'serve') {
      this.text(g, `Level ${w.level}`, W / 2, 480, 52, INK, { weight: 700 });
      this.text(g, L.levelInfo(w.level).name, W / 2, 530, 32, '#3f4d86');
      const y = 640 + Math.sin(this.time * 4) * 4;
      this.box(g, W / 2 - 215, y - 30, 430, 60, 30, '#ffd93d', INK, 3.5);
      this.text(g, 'Tap or press Space to launch', W / 2, y + 1, 28, INK);
      if (w.level === 1 && w.score === 0) this.text(g, 'Move with the mouse, a finger or ← →', W / 2, 705, 24, '#3f4d86');
    }
  }
}
