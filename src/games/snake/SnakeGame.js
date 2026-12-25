import { CanvasGame, INK, DIRS, pressed } from '../../framework/CanvasGame.js';
import * as L from './logic.js';

const C = 40; // cell size
const W = L.COLS * C;
const H = L.ROWS * C;
const SWIPE = 20; // css px before a drag counts as a turn
const GRACE = 0.07; // extra seconds to turn away right before a crash
const SKIN = '#8b5cf6';
const mid = v => (v + 0.5) * C;

// Loop Snake: eat, grow, and keep out of your own way.
export class SnakeGame extends CanvasGame {
  constructor() {
    super({
      id: 'snake',
      name: 'Loop Snake',
      subtitle: 'Eat, Grow, Do Not Bite',
      description: 'Steer the snake to the fruit and grow without hitting yourself. Classic has walls. In Wrap you leave one side and come back on the other.',
      icon: '🐍',
      genre: 'Classic',
      modes: ['Classic', 'Wrap'],
      width: W,
      height: H,
      background: ['#38c172', '#0f6b4f']
    });
    this.snake = null;
  }

  reset() {
    this.snake = L.createSnake({ wrap: this.currentMode === 'Wrap' });
    this.clock = 0; // seconds since the last step
    this.swipe = null;
    this.foodAge = 0;
    this.gulp = 0; // eating animation, 1 to 0
    this.endedFor = 0;
    this.record = this.best() ?? 0;
  }

  stats() {
    const { score, body } = this.snake;
    return [['Score', score], ['Length', body.length], ['Best', Math.max(score, this.record)]];
  }

  getControlsGuide() {
    return [
      { label: 'Steer', keys: 'Arrow keys or W A S D' },
      { label: 'Touch', keys: 'Swipe anywhere, no need to lift your finger' },
      { label: 'Golden star', keys: 'Bonus points, more if you are quick' }
    ];
  }

  // -------------------------------------------------------------------------
  // Input and rules
  // -------------------------------------------------------------------------
  pointerDown(p) {
    this.swipe = p;
  }

  pointerMove(p) {
    if (this.swipe?.id !== p.id) return;
    const dx = p.x - this.swipe.x;
    const dy = p.y - this.swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) * this.view.scale < SWIPE) return;
    this.swipe = p; // the next turn is measured from here
    this.steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  }

  pointerUp(p) {
    if (this.swipe?.id === p.id) this.swipe = null;
  }

  steer(dir) {
    if (L.turn(this.snake, dir)) this.audio?.beep(330, 0.04, 'sine', 0.08);
  }

  tick(dt, input) {
    const s = this.snake;
    this.foodAge += dt;
    this.gulp = Math.max(0, this.gulp - dt * 5);
    if (s.status !== 'play') {
      this.endedFor += dt;
      if (this.endedFor > 1.1) this.showResult();
      return;
    }
    for (const dir in DIRS) if (pressed(input, DIRS[dir])) this.steer(dir);
    if (!s.started && input.wasJustPressed('Space')) this.steer('right');
    if (!s.started) return;

    this.clock += dt;
    while (s.status === 'play' && this.clock >= L.stepTime(s) + (L.inDanger(s) ? GRACE : 0)) {
      this.clock = Math.min(this.clock - L.stepTime(s), dt);
      this.react(L.advance(s));
    }
  }

  react(result) {
    const s = this.snake;
    const x = mid(s.body[0].x);
    const y = mid(s.body[0].y);
    if (result === 'food' || result === 'win') {
      this.gulp = 1;
      this.foodAge = 0;
      this.audio?.beep(440 + (s.eaten % 5) * 90, 0.1, 'triangle', 0.28);
      this.burst(x, y, '#ff5d73', 10, 150);
      this.float(`+${s.lastPoints}`, x, y - 20, '#fff', 24);
    } else if (result === 'bonus') {
      this.gulp = 1;
      this.audio?.chime();
      this.burst(x, y, '#ffd93d', 20, 220);
      this.float(`+${s.lastPoints}`, x, y - 20, '#ffd93d', 32);
    }
    if (result === 'win') {
      this.audio?.victory();
      s.body.forEach((c, i) => i % 8 === 0 && this.burst(mid(c.x), mid(c.y), '#ffd93d', 6, 200));
    } else if (result === 'dead') {
      this.audio?.crash();
      this.shake(1);
      this.burst(x, y, SKIN, 18, 220);
    }
  }

  showResult() {
    const s = this.snake;
    this.finish({
      title: s.status === 'win' ? 'You filled the board!' : 'Game over',
      score: s.score,
      note: `Your snake grew to ${s.body.length} cells.`
    });
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  draw(g) {
    const s = this.snake;
    g.save();
    g.beginPath();
    g.roundRect(0, 0, W, H, 18);
    g.clip();
    g.fillStyle = '#d3f58a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#c5ec74';
    for (let y = 0; y < L.ROWS; y++) for (let x = y % 2; x < L.COLS; x += 2) g.fillRect(x * C, y * C, C, C);

    if (s.food) this.drawFruit(g, mid(s.food.x), mid(s.food.y));
    if (s.bonus) this.drawBonus(g, s.bonus);
    this.drawSnake(g);
    if (!s.started) this.drawHint(g);
    g.restore();

    // Walls are solid; an open edge is dashed
    if (s.wrap) {
      g.setLineDash([22, 18]);
      g.lineDashOffset = -this.time * 24;
      this.box(g, -2, -2, W + 4, H + 4, 20, null, '#fff', 6);
      g.setLineDash([]);
    } else {
      this.box(g, -4, -4, W + 8, H + 8, 22, null, INK, 10);
      this.box(g, -4, -4, W + 8, H + 8, 22, null, '#ff9f43', 4);
    }
  }

  drawFruit(g, x, y) {
    const pop = Math.min(1, this.foodAge * 5);
    const k = (pop + Math.sin(pop * Math.PI) * 0.35) * (1 + Math.sin(this.time * 5) * 0.05);
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.fillStyle = '#ff5d73';
    g.beginPath();
    g.arc(0, 2, 12.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(2, -16);
    g.stroke();
    g.fillStyle = '#22a55a';
    g.beginPath();
    g.ellipse(7, -14, 6, 3.5, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255, 255, 255, 0.7)';
    g.beginPath();
    g.arc(-4.5, -2, 3, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  drawBonus(g, bonus) {
    const left = bonus.left / L.BONUS_STEPS;
    g.save();
    g.translate(mid(bonus.x), mid(bonus.y));
    g.globalAlpha = 0.4 + 0.6 * left;
    g.strokeStyle = '#e8590c';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
    g.stroke();
    g.rotate(Math.sin(this.time * 4) * 0.25);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 ? 8 : 17;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.lineJoin = 'round';
    g.fillStyle = '#ffd93d';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  }

  /**
   * Calls visit(x0, y0, x1, y1) for the way from cell a towards its neighbour b, covering the
   * fraction f of it. Across an open edge it is called for both sides; the clip hides the rest.
   */
  span(a, b, f, visit) {
    const d = L.delta(a, b);
    const go = (x, y) => visit(mid(x), mid(y), mid(x + d.x * f), mid(y + d.y * f));
    go(a.x, a.y);
    if (a.x + d.x !== b.x || a.y + d.y !== b.y) go(b.x - d.x, b.y - d.y);
  }

  drawSnake(g) {
    const s = this.snake;
    const { body } = s;
    const t = s.started && s.status === 'play' ? Math.min(1, this.clock / L.stepTime(s)) : 1;
    const dead = s.status === 'dead';
    const skin = dead && Math.floor(this.endedFor * 8) % 2 ? '#c4b5fd' : SKIN;

    g.beginPath();
    const line = (x0, y0, x1, y1) => {
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
    };
    for (let i = body.length - 1; i > 0; i--) this.span(body[i], body[i - 1], i === 1 ? t : 1, line);
    this.span(body.at(-1), s.tail, 1 - t, line);
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.lineWidth = 34;
    g.stroke();
    g.strokeStyle = skin;
    g.lineWidth = 27;
    g.stroke();

    // Spots travel with the body
    g.fillStyle = '#c4b5fd';
    g.beginPath();
    for (let i = 2; i < body.length - 1; i += 2) {
      this.span(body[i + 1], body[i], t, (x0, y0, x, y) => {
        g.moveTo(x + 6, y);
        g.arc(x, y, 6, 0, Math.PI * 2);
      });
    }
    g.fill();
    this.span(body[1], body[0], t, (x0, y0, x, y) => this.drawHead(g, x, y, skin, dead));
  }

  drawHead(g, x, y, skin, dead) {
    const s = this.snake;
    const d = L.DIRECTIONS[s.dir];
    const near = s.food && Math.abs(s.food.x - s.body[0].x) + Math.abs(s.food.y - s.body[0].y) <= 2;
    const r = 18 + Math.sin(this.gulp * Math.PI) * 5;
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(d.y, d.x));
    g.lineWidth = 3;
    g.strokeStyle = INK;
    // Tongue
    if (!dead && this.time % 1.6 < 0.35) {
      g.strokeStyle = '#ff5d73';
      g.beginPath();
      g.moveTo(r - 2, 0);
      g.lineTo(r + 9, 0);
      g.stroke();
      g.strokeStyle = INK;
    }
    g.fillStyle = skin;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (near && !dead) {
      g.fillStyle = '#7a1f3d';
      g.beginPath();
      g.ellipse(r - 6, 0, 4, 6, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (const side of [-1, 1]) {
      const ey = side * 9;
      if (dead) {
        g.beginPath();
        g.moveTo(-2, ey - 4);
        g.lineTo(6, ey + 4);
        g.moveTo(6, ey - 4);
        g.lineTo(-2, ey + 4);
        g.stroke();
        continue;
      }
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(2, ey, 6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(4, ey, 3.2, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  drawHint(g) {
    const y = 545 + Math.sin(this.time * 4) * 4;
    this.box(g, 60, y - 50, W - 120, 100, 28, '#fff', INK, 4);
    this.text(g, 'Swipe or press an arrow key', W / 2, y - 16, 30, INK);
    this.text(g, this.snake.wrap ? 'The edges are open. Go through!' : 'Eat the fruit. Avoid the walls.', W / 2, y + 20, 25, '#3f4d86');
  }
}
