import { CanvasGame, INK, DIRS, pressed, held } from '../../framework/CanvasGame.js';
import { LEVELS, chord, createBoard, formatTime, reveal, toggleFlag } from './logic.js';

const W = 600;
const STRIP_H = 50; // message line under the board
const BUTTON = { x: 100, w: 200, h: 78 }; // each half of the Open / Flag switch
const LONG_PRESS = 0.35;
const STEPS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const NUMBERS = ['', '#1767d6', '#12803c', '#d42645', '#6b2fc4', '#a84a12', '#0b7785', '#0b1230', '#5d6780'];
const YELLOW = '#ffd23f';

export class BugSweeperGame extends CanvasGame {
  constructor() {
    super({
      id: 'bug-sweeper',
      name: 'Bug Sweeper',
      subtitle: 'Find Every Bug',
      description: 'Open the safe tiles and use the numbers to work out where the bugs hide. Clear the board as fast as you can.',
      icon: '🐞',
      genre: 'Logic Puzzle',
      modes: Object.keys(LEVELS),
      width: W,
      height: 732,
      background: ['#2bb39c', '#0f6b80']
    });
    this.board = null;
  }

  async init(engine) {
    await super.init(engine);
    // CanvasGame only passes on the main button
    this.canvas.addEventListener('mousedown', e => {
      if (e.button !== 2 || !this.accepting) return;
      this.usedInput = 'mouse';
      const i = this.cellAt(this.toLogical(e));
      if (i >= 0) this.flag(i);
    });
    this.canvas.addEventListener('pointerleave', () => (this.hover = -1));
  }

  reset() {
    const level = LEVELS[this.currentMode] ?? LEVELS.Easy;
    this.board = createBoard(level);
    this.cell = W / level.cols;
    this.boardH = this.cell * level.rows;
    this.height = this.boardH + STRIP_H + BUTTON.h + 6;
    this.view.cssH = -1; // the height differs per mode, so scale again

    const n = level.cols * level.rows;
    this.showAt = new Float64Array(n).fill(Infinity); // when each cell turns over
    this.flagAt = new Float64Array(n);
    this.elapsed = 0;
    this.endAt = Infinity;
    this.pops = []; // bugs that show up one by one at the end
    this.flagMode = false;
    this.press = null;
    this.hover = -1;
    this.cursor = Math.floor(level.rows / 2) * level.cols + Math.floor(level.cols / 2);
    this.repeat = 0;
    this.usedInput = 'mouse';
    this.hasFlagged = false;
    this.hasChorded = false;
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  /** Opens a tile, or everything around an open number that has all its flags. */
  dig(i) {
    const b = this.board;
    if (this.endAt < Infinity) return;
    const wasOpen = b.open[i];
    const cells = wasOpen ? chord(b, i) : reveal(b, i);
    const x = i % b.cols;
    const y = Math.floor(i / b.cols);
    for (const c of cells) {
      this.showAt[c] = this.time + Math.hypot((c % b.cols) - x, Math.floor(c / b.cols) - y) * 0.03;
    }
    if (wasOpen && cells.length) this.hasChorded = true;
    if (b.state === 'lost') return this._lose();
    if (!cells.length) return;
    if (cells.length > 5) this.audio?.whoosh(0.25, 900, 2200, 0.12);
    else this.audio?.beep(480 + b.near[cells[0]] * 60, 0.07, 'triangle', 0.16);
    if (b.state === 'won') this._win();
  }

  flag(i) {
    if (this.endAt < Infinity || !toggleFlag(this.board, i)) return;
    this.flagAt[i] = this.time;
    const on = this.board.flag[i];
    if (on) this.hasFlagged = true;
    this.audio?.beep(on ? 880 : 440, 0.08, 'triangle', 0.18);
  }

  _lose() {
    const b = this.board;
    this.endAt = this.time + 2;
    this.showAt[b.hit] = this.time;
    this._popBugs(b.hit, i => i !== b.hit && !b.flag[i]);
    for (const { i, t } of this.pops) this.showAt[i] = t;
    this.audio?.crash();
    this.shake(1);
    this.burst(...this.centre(b.hit), '#ff5470', 26, 260);
  }

  _win() {
    const b = this.board;
    this.endAt = this.time + 1.8;
    this._popBugs(this.cursor, () => true);
    for (const { i, t } of this.pops) {
      if (b.flag[i]) continue;
      b.flag[i] = 1;
      b.flags++;
      this.flagAt[i] = t;
    }
    this.audio?.victory();
  }

  _popBugs(from, filter) {
    const b = this.board;
    const [fx, fy] = this.centre(from);
    const far = Math.hypot(W, this.boardH);
    this.pops = [...b.bug.keys()]
      .filter(i => b.bug[i] && filter(i))
      .map(i => {
        const [x, y] = this.centre(i);
        return { i, t: this.time + 0.3 + (Math.hypot(x - fx, y - fy) / far) * 1.1 };
      })
      .sort((p, q) => p.t - q.t);
  }

  _finish() {
    const b = this.board;
    if (b.state === 'won') {
      this.finish({
        title: 'All bugs found!',
        score: Math.max(1, Math.round(this.elapsed * 1000)),
        lowerWins: true,
        format: formatTime,
        note: `${this.currentMode} board cleared`
      });
    } else {
      const left = b.open.length - b.bugs - b.opened;
      this.finish({
        title: 'You hit a bug',
        note: left === 1 ? 'Only 1 safe tile was left!' : `${left} safe tiles were left.`,
        button: 'Try again'
      });
    }
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  cellAt({ x, y }) {
    if (x < 0 || y < 0 || x >= W || y >= this.boardH) return -1;
    return Math.min(this.board.rows - 1, Math.floor(y / this.cell)) * this.board.cols + Math.min(this.board.cols - 1, Math.floor(x / this.cell));
  }

  centre(i) {
    return [((i % this.board.cols) + 0.5) * this.cell, (Math.floor(i / this.board.cols) + 0.5) * this.cell];
  }

  pointerDown(p, e) {
    this.usedInput = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    const i = this.cellAt(p);
    if (i >= 0) {
      if (e.ctrlKey) this.flag(i); // the Mac's right click
      else if (!this.press) this.press = { i, x: p.x, y: p.y, id: p.id, t: 0, touch: this.usedInput === 'touch' };
      return;
    }
    const top = this.boardH + STRIP_H - 6;
    if (p.y >= top && p.x >= BUTTON.x && p.x < BUTTON.x + BUTTON.w * 2) {
      this.flagMode = p.x >= BUTTON.x + BUTTON.w;
      this.audio?.click();
    }
  }

  pointerMove(p, e) {
    this.hover = e.pointerType === 'mouse' ? this.cellAt(p) : -1;
    const d = this.press;
    if (d && d.id === p.id && Math.hypot(p.x - d.x, p.y - d.y) > Math.max(24, this.cell * 0.7)) this.press = null;
  }

  pointerUp(p, e) {
    const d = this.press;
    if (!d || d.id !== p.id) return;
    this.press = null;
    if (e.type !== 'pointerup' || !this.accepting) return;
    if (this.flagMode && !this.board.open[d.i]) this.flag(d.i);
    else this.dig(d.i);
  }

  tick(dt, input) {
    while (this.pops.length && this.pops[0].t <= this.time) {
      const won = this.board.state === 'won';
      this.burst(...this.centre(this.pops.shift().i), won ? YELLOW : '#ff5470', 7);
      if (!won) this.audio?.beep(150 + Math.random() * 90, 0.08, 'triangle', 0.2);
    }
    if (this.time >= this.endAt) this._finish();
    if (this.endAt < Infinity) return;

    if (this.board.state === 'playing') this.elapsed += dt;
    if (this.press?.touch && (this.press.t += dt) >= LONG_PRESS) {
      this.flag(this.press.i);
      this.press = null;
    }
    // The key press that launched the game is still there in the first frame
    if (this.time > 0.15) this._keys(dt, input);
  }

  _keys(dt, input) {
    const { cols, rows } = this.board;
    for (const [dir, [dx, dy]] of Object.entries(STEPS)) {
      if (pressed(input, DIRS[dir])) this.repeat = 0.28;
      else if (held(input, DIRS[dir]) && (this.repeat -= dt) <= 0) this.repeat = 0.07;
      else continue;
      this.usedInput = 'keys';
      const x = Math.max(0, Math.min(cols - 1, (this.cursor % cols) + dx));
      const y = Math.max(0, Math.min(rows - 1, Math.floor(this.cursor / cols) + dy));
      this.cursor = y * cols + x;
    }
    const open = pressed(input, ['Space', 'Enter']);
    if (!open && !input.wasJustPressed('KeyF')) return;
    this.usedInput = 'keys';
    if (open) this.dig(this.cursor);
    else this.flag(this.cursor);
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  stats() {
    const s = Math.floor(this.elapsed);
    const best = this.best();
    return [
      ['Bugs', this.board.bugs - this.board.flags],
      ['Time', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`],
      ...(best === null ? [] : [['Best', formatTime(best)]])
    ];
  }

  _message() {
    const { state } = this.board;
    if (state === 'lost') return 'That was a bug!';
    if (state === 'won') return 'Squeaky clean!';
    if (state === 'ready') return 'Open any tile. The first one is always safe.';
    if (!this.hasFlagged) {
      if (this.usedInput === 'touch') return 'Hold a tile to flag a bug';
      return this.usedInput === 'keys' ? 'Space opens a tile, F flags a bug' : 'Right-click a tile to flag a bug';
    }
    return this.hasChorded ? '' : 'Flagged every bug around a number? Press it!';
  }

  draw(g) {
    const n = this.board.open.length;
    this.box(g, -5, -5, W + 10, this.boardH + 10, 14, INK);
    // Hidden while paused, so the clock cannot be beaten by thinking during a pause
    for (let i = 0; i < n; i++) this._drawCell(g, i, this.isPaused);
    if (this.usedInput === 'keys' && this.endAt === Infinity) {
      const [x, y] = this.centre(this.cursor);
      const s = this.cell + 2 + Math.sin(this.time * 6) * 2;
      this.box(g, x - s / 2, y - s / 2, s, s, s * 0.2, null, INK, 9);
      this.box(g, x - s / 2, y - s / 2, s, s, s * 0.2, null, YELLOW, 5);
    }
    this.text(g, this._message(), W / 2, this.boardH + STRIP_H / 2 + 1, 24, '#fff', { maxWidth: W - 10 });
    this._drawSwitch(g);
  }

  _drawCell(g, i, hidden) {
    const b = this.board;
    const s = this.cell;
    const col = i % b.cols;
    const row = Math.floor(i / b.cols);
    const x = col * s;
    const y = row * s;
    const cx = x + s / 2;
    const cy = y + s / 2;
    const odd = (col + row) % 2;
    const age = this.time - this.showAt[i];

    if (hidden || age < 0) {
      const down = this.press?.i === i;
      const drop = down ? s * 0.07 : 0;
      const lit = this.hover === i && this.endAt === Infinity;
      this.box(g, x + 1.5, y + 1.5, s - 3, s - 3, s * 0.18, '#2f9f86');
      this.box(g, x + 1.5, y + 1.5 + drop, s - 3, s - 3 - s * 0.1, s * 0.18, lit ? '#c9ffe9' : odd ? '#86e8c6' : '#9cf2d3');
      const flagAge = this.time - this.flagAt[i];
      if (!hidden && b.flag[i] && flagAge >= 0) {
        drawFlag(g, cx, cy - s * 0.04 + drop, s * 0.7 * pop(flagAge));
        if (b.state === 'lost' && !b.bug[i]) drawCross(g, cx, cy, s * 0.33);
      }
      return;
    }

    g.fillStyle = i === b.hit ? '#ff5470' : odd ? '#fdeecb' : '#fff7e2';
    g.fillRect(x, y, s + 0.5, s + 0.5);
    const k = pop(age);
    if (b.bug[i]) {
      drawBug(g, cx, cy, s * 0.3 * k, i === b.hit ? '#ffd23f' : '#ff6b81');
    } else if (b.near[i]) {
      this.text(g, String(b.near[i]), cx, cy + s * 0.04, s * 0.66 * k, NUMBERS[b.near[i]], { weight: 700 });
    } else {
      // Clean tiles hold a line of tidy code
      const w = s * (0.25 + ((i * 7) % 5) * 0.07);
      this.box(g, x + s * 0.2, cy - s * 0.05, w, s * 0.1, s * 0.05, odd ? '#efd9a6' : '#f3e2b8');
    }
  }

  _drawSwitch(g) {
    const { x, w, h } = BUTTON;
    const y = this.boardH + STRIP_H;
    this.box(g, x, y + 5, w * 2, h - 5, 24, INK);
    this.box(g, x, y, w * 2, h - 6, 24, '#dff7f0', INK, 4);
    this.box(g, x + (this.flagMode ? w : 0) + 5, y + 5, w - 10, h - 16, 19, YELLOW, INK, 3);
    const cy = y + h / 2 - 3;
    this.box(g, x + 32, cy - 18, 36, 36, 8, '#fff7e2', INK, 3);
    this.text(g, '1', x + 50, cy + 1, 26, NUMBERS[1], { weight: 700 });
    this.text(g, 'Open', x + 84, cy + 1, 32, INK, { align: 'left' });
    drawFlag(g, x + w + 52, cy, 42);
    this.text(g, 'Flag', x + w + 84, cy + 1, 32, INK, { align: 'left' });
  }

  getControlsGuide() {
    return [
      { label: 'Open a tile', keys: 'Tap / Left click' },
      { label: 'Flag a bug', keys: 'Hold / Right click / Flag mode' },
      { label: 'Open around a number with all its flags', keys: 'Tap or click the number' },
      { label: 'Keyboard', keys: 'Arrows move, Space opens, F flags' }
    ];
  }
}

/** Grows from nothing with a small overshoot. */
function pop(age) {
  const t = Math.max(0, Math.min(1, age / 0.18));
  return t * (1 + 0.6 * Math.sin(t * Math.PI));
}

function drawFlag(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 0.12;
  g.beginPath();
  g.moveTo(-0.22, -0.42);
  g.lineTo(-0.22, 0.42);
  g.moveTo(-0.38, 0.44);
  g.lineTo(-0.02, 0.44);
  g.stroke();
  g.beginPath();
  g.moveTo(-0.22, -0.42);
  g.lineTo(0.4, -0.17);
  g.lineTo(-0.22, 0.1);
  g.closePath();
  g.fillStyle = '#ff4d79';
  g.fill();
  g.lineWidth = 0.08;
  g.stroke();
  g.restore();
}

function drawCross(g, x, y, r) {
  g.beginPath();
  g.moveTo(x - r, y - r);
  g.lineTo(x + r, y + r);
  g.moveTo(x + r, y - r);
  g.lineTo(x - r, y + r);
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = r * 0.26;
  g.stroke();
}

function drawBug(g, x, y, r, color) {
  g.save();
  g.translate(x, y);
  g.scale(r, r);
  g.lineCap = 'round';
  g.strokeStyle = g.fillStyle = INK;
  g.lineWidth = 0.17;
  g.beginPath();
  for (const side of [-1, 1]) {
    for (const [from, to] of [[-0.35, -0.7], [0.15, 0.2], [0.55, 1]]) {
      g.moveTo(side * 0.7, from);
      g.lineTo(side * 1.25, to);
    }
    g.moveTo(side * 0.2, -0.9);
    g.lineTo(side * 0.55, -1.35);
  }
  g.stroke();
  g.beginPath();
  g.arc(0, -0.72, 0.5, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(0, 0.15, 0.85, 0.95, 0, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(0, -0.75);
  g.lineTo(0, 1.05);
  g.stroke();
  g.fillStyle = INK;
  for (const [sx, sy] of [[-0.42, -0.1], [0.42, -0.1], [-0.4, 0.5], [0.4, 0.5]]) {
    g.beginPath();
    g.arc(sx, sy, 0.17, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
