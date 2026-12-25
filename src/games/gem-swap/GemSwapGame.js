import { CanvasGame, INK, DIRS, pressed, held } from '../../framework/CanvasGame.js';
import {
  MOVES, SIZE, adjacent, canSwap, clearMatches, collapse, createBoard, findMove, isCombo, pointsFor, shuffle, swapCells
} from './logic.js';

const PAD = 4;
const CELL = 74;
const W = SIZE * CELL + PAD * 2;
const SWAP_TIME = 0.17;
const CLEAR_TIME = 0.24;
const SHUFFLE_TIME = 0.3;
const GRAVITY = 62; // cells per second squared
const SQUASH = 0.12; // seconds a gem wobbles after landing
const HINT_AFTER = 6;
const STEPS = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
const PRAISE = ['', '', 'Nice!', 'Great!', 'Superb!', 'Amazing!'];
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // a pentatonic scale, so any chain sounds good

const COLORS = [
  ['#ff4568', '#ff8fa3'],
  ['#25b4f5', '#93dcff'],
  ['#ffc61a', '#ffe583'],
  ['#35cf78', '#9df0bd'],
  ['#ff8420', '#ffbd84'],
  ['#a35cf5', '#d2aeff']
];

const polygon = (n, r, turn = -90) =>
  Array.from({ length: n }, (_, k) => {
    const a = ((turn + (k * 360) / n) * Math.PI) / 180;
    const d = Array.isArray(r) ? r[k % r.length] : r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
// Outlines about one unit in radius. The first kind is a circle.
const SHAPES = [
  null,
  polygon(4, [1.06, 0.92]),
  polygon(4, 1.12, 45),
  polygon(3, 1.14).map(([x, y]) => [x * 1.02, y + 0.2]),
  polygon(6, 1),
  polygon(10, [1.12, 0.62]).map(([x, y]) => [x, y + 0.06])
];

const fallTime = rows => Math.sqrt((2 * rows) / GRAVITY);
const ease = t => t * t * (3 - 2 * t);

export class GemSwapGame extends CanvasGame {
  constructor() {
    super({
      id: 'gem-swap',
      name: 'Gem Swap',
      subtitle: 'Match Three or More',
      description: 'Swap neighbouring gems to line up three of a kind. Bigger matches make line gems and bombs. Score all you can in 25 moves, or relax in Zen.',
      icon: '💎',
      genre: 'Match Puzzle',
      modes: ['Classic', 'Zen'],
      width: W,
      height: 674,
      background: ['#ff8fb3', '#7b46c9']
    });
    this.grid = [];
    this.score = 0;
    this.movesLeft = MOVES;
  }

  get zen() {
    return this.currentMode === 'Zen';
  }

  reset() {
    this.grid = createBoard();
    this.score = 0;
    this.movesLeft = MOVES;
    this.gems = 0;
    this.chain = 0;
    this.bestChain = 0;
    this.hasMoved = false;
    this.selected = -1;
    this.cursor = SIZE * 3 + 3;
    this.showCursor = false;
    this.repeat = 0;
    this.drag = null;
    this.idleTime = 0;
    this.hint = null;
    this.pair = null; // the two cells of the current swap
    this.step = null; // what is being cleared
    this.drops = new Map(this.grid.map((_, i) => [i, SIZE + 1 + (i % SIZE) * 0.35]));
    this._enter('fall');
  }

  // -------------------------------------------------------------------------
  // Phases: idle, swap, back, clear, fall, shuffleOut, shuffleIn, end
  // -------------------------------------------------------------------------
  _enter(phase) {
    this.phase = phase;
    this.phaseTime = 0;
    this.idleTime = 0;
    this.hint = null;
    if (phase === 'fall') this.fallFor = fallTime(Math.max(...this.drops.values())) + SQUASH;
  }

  tick(dt, input) {
    this.phaseTime += dt;
    const t = this.phaseTime;
    if (this.phase === 'idle') {
      this.idleTime += dt;
      if (this.idleTime > HINT_AFTER && !this.hint) this.hint = findMove(this.grid);
      this._dragSwap();
    } else if (this.phase === 'swap' && t >= SWAP_TIME) {
      this._clear(this.pair, isCombo(this.grid, ...this.pair));
    } else if (this.phase === 'back' && t >= SWAP_TIME * 2) {
      this._enter('idle');
    } else if (this.phase === 'clear' && t >= CLEAR_TIME) {
      this.drops = collapse(this.grid);
      this._enter('fall');
    } else if (this.phase === 'fall' && t >= this.fallFor) {
      this._clear();
    } else if (this.phase === 'shuffleOut' && t >= SHUFFLE_TIME) {
      shuffle(this.grid);
      this._enter('shuffleIn');
    } else if (this.phase === 'shuffleIn' && t >= SHUFFLE_TIME) {
      this._enter('idle');
    } else if (this.phase === 'end' && t >= 0.8) {
      this.finish({
        title: 'Out of moves',
        score: this.score,
        note: this.bestChain > 1 ? `Longest chain: ${this.bestChain}` : 'Drop gems into new matches to build chains.'
      });
      return;
    }
    // The key press that launched the game is still there in the first frame
    if (this.time > 0.15) this._keys(dt, input);
  }

  /** Clears the matches on the board, or ends the move if there are none. */
  _clear(swapped = [], combo = false) {
    this.step = clearMatches(this.grid, swapped, combo);
    if (!this.step) return this._settle();
    this.chain++;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this._enter('clear');

    const { groups, cleared, blasts, created } = this.step;
    const points = pointsFor(this.step, this.chain);
    this.score += points;
    this.gems += cleared.length;
    for (const { i, gem } of cleared) this.burst(...this.centre(i), COLORS[gem.kind][0], 5, 190);

    const spots = groups.length ? groups[0].cells : swapped;
    const x = spots.reduce((sum, i) => sum + this.centre(i)[0], 0) / spots.length;
    const y = spots.reduce((sum, i) => sum + this.centre(i)[1], 0) / spots.length;
    this.float(`+${points}`, Math.max(60, Math.min(W - 60, x)), y, '#fff', 32 + Math.min(16, this.chain * 4));
    if (this.chain > 1) {
      const word = PRAISE[Math.min(this.chain, PRAISE.length - 1)];
      this.float(`${word} x${this.chain}`, W / 2, y > W / 2 ? 150 : W - 130, '#ffe583', 46);
    }

    const note = SCALE[Math.min(this.chain - 1, SCALE.length - 1)];
    this.audio?.beep(523 * 2 ** (note / 12), 0.16, 'triangle', 0.26);
    this.audio?.beep(784 * 2 ** (note / 12), 0.22, 'sine', 0.16);
    if (created.length) this.audio?.chime();
    if (blasts.length) {
      this.audio?.explosion(0.5);
      this.shake(Math.min(1, 0.35 + blasts.length * 0.15));
    }
  }

  _settle() {
    this.chain = 0;
    if (!this.zen && this.movesLeft === 0) return this._enter('end');
    if (findMove(this.grid)) return this._enter('idle');
    this._enter('shuffleOut');
    this.selected = -1;
    this.float('No moves left. Shuffling!', W / 2, W / 2, '#ffe583', 38);
    this.audio?.whoosh(0.5, 500, 2400, 0.25);
  }

  /** Swaps two neighbouring cells. Returns whether it was a valid move. */
  swap(a, b) {
    if (this.phase !== 'idle' || !adjacent(a, b)) return false;
    this.selected = -1;
    this.pair = [a, b];
    const ok = canSwap(this.grid, a, b);
    if (ok) {
      swapCells(this.grid, a, b);
      if (!this.zen) this.movesLeft--;
      this.hasMoved = true;
      this.audio?.whoosh(0.14, 700, 1700, 0.14);
    } else {
      this.audio?.beep(170, 0.14, 'triangle', 0.24);
    }
    this._enter(ok ? 'swap' : 'back');
    return ok;
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  centre(i) {
    return [PAD + ((i % SIZE) + 0.5) * CELL, PAD + (Math.floor(i / SIZE) + 0.5) * CELL];
  }

  /** The cell next to i in a direction, or -1 past the edge. */
  _next(i, [dr, dc]) {
    const r = Math.floor(i / SIZE) + dr;
    const c = (i % SIZE) + dc;
    return r < 0 || c < 0 || r >= SIZE || c >= SIZE ? -1 : r * SIZE + c;
  }

  /** Selects a gem, or swaps it with the one selected before. */
  _choose(i) {
    if (this.phase !== 'idle') return;
    this.idleTime = 0;
    this.hint = null;
    if (this.selected >= 0 && adjacent(this.selected, i)) {
      this.swap(this.selected, i);
      return;
    }
    this.selected = this.selected === i ? -1 : i;
    this.audio?.click();
  }

  pointerDown(p) {
    this.showCursor = false;
    const c = Math.floor((p.x - PAD) / CELL);
    const r = Math.floor((p.y - PAD) / CELL);
    if (this.drag || r < 0 || c < 0 || r >= SIZE || c >= SIZE) return;
    this.drag = { i: r * SIZE + c, x: p.x, y: p.y, dx: 0, dy: 0, id: p.id };
  }

  pointerMove(p) {
    if (!this.drag || this.drag.id !== p.id) return;
    this.drag.dx = p.x - this.drag.x;
    this.drag.dy = p.y - this.drag.y;
    this._dragSwap();
  }

  /** Swaps as soon as the drag is long enough, or once the board has settled. */
  _dragSwap() {
    const d = this.drag;
    if (!d || this.phase !== 'idle') return;
    const { dx, dy } = d;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < CELL * 0.4) return;
    const to = this._next(d.i, Math.abs(dx) > Math.abs(dy) ? [0, Math.sign(dx)] : [Math.sign(dy), 0]);
    this.drag = null;
    if (to >= 0) this.swap(d.i, to);
  }

  pointerUp(p, e) {
    const d = this.drag;
    if (!d || d.id !== p.id) return;
    this.drag = null;
    const still = Math.hypot(p.x - d.x, p.y - d.y) < CELL * 0.4;
    if (e.type === 'pointerup' && this.accepting && still) this._choose(d.i);
  }

  _keys(dt, input) {
    for (const [dir, step] of Object.entries(STEPS)) {
      const first = pressed(input, DIRS[dir]);
      if (first) this.repeat = 0.28;
      else if (held(input, DIRS[dir]) && (this.repeat -= dt) <= 0) this.repeat = 0.1;
      else continue;
      this.showCursor = true;
      this.idleTime = 0;
      const to = this._next(this.cursor, step);
      if (to < 0) continue;
      if (this.selected < 0) {
        this.cursor = to;
      } else if (first && this.phase === 'idle') {
        // With a gem picked up, an arrow swaps it that way
        const from = this.selected;
        const next = this._next(from, step);
        if (next >= 0 && this.swap(from, next)) this.cursor = next;
      }
    }
    if (pressed(input, ['Space', 'Enter'])) {
      this.showCursor = true;
      this._choose(this.cursor);
    }
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  stats() {
    if (this.zen) return [['Score', this.score], ['Gems', this.gems]];
    const best = this.best();
    return [['Moves', this.movesLeft], ['Score', this.score], ...(best === null ? [] : [['Best', best]])];
  }

  _message() {
    if (!this.hasMoved) return this.showCursor ? 'Space picks a gem, arrows swap it' : 'Drag a gem to line up 3 of a kind';
    if (!this.zen && this.movesLeft <= 5 && this.phase !== 'end') {
      if (this.movesLeft === 0) return 'Last move!';
      return this.movesLeft === 1 ? '1 move left' : `${this.movesLeft} moves left`;
    }
    return '4 make a line gem, 5 make a bomb';
  }

  draw(g) {
    this.box(g, -5, -5, W + 10, W + 10, 26, INK);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, W, W, 21);
    g.clip();
    g.fillStyle = '#fff3f9';
    g.fillRect(0, 0, W, W);
    g.fillStyle = '#ffdcec';
    for (let i = 0; i < this.grid.length; i++) {
      const [x, y] = this.centre(i);
      if ((i + Math.floor(i / SIZE)) % 2) g.fillRect(x - CELL / 2, y - CELL / 2, CELL, CELL);
    }

    if (this.selected >= 0) this._mark(g, this.selected, '#ffffff', INK);
    // The gem being swapped is drawn last, so it passes in front
    const front = this.phase === 'swap' ? this.pair[1] : this.phase === 'back' ? this.pair[0] : -1;
    this.grid.forEach((gem, i) => gem && i !== front && this._drawCell(g, gem, i));
    if (front >= 0) this._drawCell(g, this.grid[front], front);
    if (this.phase === 'clear') this._drawClear(g);
    if (this.showCursor && this.phase !== 'end') this._mark(g, this.cursor, null, INK, 9);
    if (this.showCursor && this.phase !== 'end') this._mark(g, this.cursor, null, '#ffd23f', 5);
    g.restore();

    this.box(g, 40, W + 18, W - 80, 52, 26, 'rgba(11, 18, 48, 0.55)');
    this.text(g, this._message(), W / 2, W + 45, 26, '#fff', { maxWidth: W - 110 });
  }

  _mark(g, i, fill, stroke, lineWidth = 5) {
    const [x, y] = this.centre(i);
    const s = CELL - 9;
    this.box(g, x - s / 2, y - s / 2, s, s, 16, fill, stroke, lineWidth);
  }

  _drawCell(g, gem, i) {
    let [x, y] = this.centre(i);
    let size = 1;
    let squash = 0;
    const t = this.phaseTime;
    const swapping = (this.phase === 'swap' || this.phase === 'back') && this.pair.includes(i);
    if (swapping) {
      const [ox, oy] = this.centre(this.pair[0] === i ? this.pair[1] : this.pair[0]);
      // How far the gem is towards the other cell: all the way to nothing, or halfway there and back
      const k = this.phase === 'swap' ? 1 - ease(Math.min(1, t / SWAP_TIME)) : 0.6 * Math.sin(Math.PI * Math.min(1, t / (SWAP_TIME * 2)));
      x += (ox - x) * k;
      y += (oy - y) * k;
    } else if (this.phase === 'fall' && this.drops.has(i)) {
      const rows = this.drops.get(i);
      y -= Math.max(0, rows - 0.5 * GRAVITY * t * t) * CELL;
      const landed = (t - fallTime(rows)) / SQUASH;
      if (landed > 0 && landed < 1) squash = Math.sin(landed * Math.PI) * 0.14;
    } else if (this.phase === 'clear' && this.step.created.includes(i)) {
      size = 1 + 0.35 * Math.sin(Math.PI * Math.min(1, t / CLEAR_TIME));
    } else if (this.phase === 'shuffleOut') {
      size = 1 - ease(Math.min(1, t / SHUFFLE_TIME));
    } else if (this.phase === 'shuffleIn') {
      size = ease(Math.min(1, t / SHUFFLE_TIME));
    } else if (this.phase === 'idle') {
      if (this.selected === i) size = 1.06 + Math.sin(this.time * 7) * 0.05;
      else if (this.drag?.i === i) size = 1.08;
      else if (this.hint?.includes(i)) size = 1 + Math.abs(Math.sin(this.time * 4)) * 0.14;
    }
    drawGem(g, gem, x, y + squash * CELL * 0.4, CELL * 0.34 * size, squash, this.time);
  }

  _drawClear(g) {
    const t = Math.min(1, this.phaseTime / CLEAR_TIME);
    for (const { i, power } of this.step.blasts) {
      const [x, y] = this.centre(i);
      if (power === 'bomb') {
        g.beginPath();
        g.arc(x, y, CELL * (0.4 + 1.3 * t), 0, Math.PI * 2);
        g.fillStyle = `rgba(255, 210, 63, ${0.6 * (1 - t)})`;
        g.fill();
        g.lineWidth = 10 * (1 - t) + 1;
        g.strokeStyle = '#fff';
        g.stroke();
        continue;
      }
      const thick = CELL * 0.75 * (1 - t);
      const beam = (w, color) => {
        if (power === 'row') this.box(g, 0, y - w / 2, W, w, w / 2, color);
        else this.box(g, x - w / 2, 0, w, W, w / 2, color);
      };
      beam(thick, '#ffd23f');
      beam(thick * 0.55, '#ffffff');
    }
    for (const { i, gem } of this.step.cleared) {
      const [x, y] = this.centre(i);
      const size = t < 0.3 ? 1 + t * 0.6 : 1.18 * (1 - (t - 0.3) / 0.7);
      if (size > 0.02) drawGem(g, gem, x, y, CELL * 0.34 * size, 0, this.time);
    }
  }

  getControlsGuide() {
    return [
      { label: 'Swap gems', keys: 'Drag, or tap two neighbours' },
      { label: 'Keyboard', keys: 'Arrows move, Space picks a gem, arrows swap it' },
      { label: 'Line gem', keys: 'Match 4: clears a row or column' },
      { label: 'Bomb', keys: 'Match 5, L or T: clears the gems around it' },
      { label: 'Swap two power gems', keys: 'Sets off both' }
    ];
  }
}

function trace(g, kind) {
  g.beginPath();
  if (!SHAPES[kind]) g.arc(0, 0, 0.98, 0, Math.PI * 2);
  else {
    SHAPES[kind].forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }
}

function drawGem(g, { kind, power }, x, y, r, squash, time) {
  const [color, light] = COLORS[kind];
  g.save();
  g.translate(x, y);
  g.scale(r * (1 + squash), r * (1 - squash));
  g.lineJoin = g.lineCap = 'round';
  // A thick outline of the same shape, then the gem over it, which rounds the corners
  trace(g, kind);
  g.strokeStyle = INK;
  g.lineWidth = 0.42;
  g.stroke();
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 0.16;
  g.stroke();
  g.fill();
  g.save();
  g.translate(0, -0.06);
  g.scale(0.6, 0.6);
  trace(g, kind);
  g.fillStyle = light;
  g.fill();
  g.restore();

  if (power === 'bomb') drawBomb(g, time);
  else if (power) drawArrows(g, power === 'col');
  g.restore();
}

// A double arrow along the line that the gem clears
function drawArrows(g, upright) {
  g.save();
  if (upright) g.rotate(Math.PI / 2);
  for (const [color, width] of [[INK, 0.56], ['#fff', 0.26]]) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(-0.8, 0);
    g.lineTo(0.8, 0);
    for (const side of [-1, 1]) {
      g.moveTo(side * 0.5, -0.34);
      g.lineTo(side * 0.88, 0);
      g.lineTo(side * 0.5, 0.34);
    }
    g.stroke();
  }
  g.restore();
}

function drawBomb(g, time) {
  g.strokeStyle = INK;
  g.lineWidth = 0.18;
  g.beginPath();
  g.moveTo(0.3, -0.35);
  g.quadraticCurveTo(0.45, -0.75, 0.75, -0.7);
  g.stroke();
  g.beginPath();
  g.arc(-0.02, 0.1, 0.56, 0, Math.PI * 2);
  g.fillStyle = INK;
  g.fill();
  g.beginPath();
  g.arc(-0.2, -0.1, 0.14, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.beginPath();
  g.arc(0.78, -0.7, 0.2 + Math.sin(time * 12) * 0.05, 0, Math.PI * 2);
  g.fillStyle = '#ffd23f';
  g.fill();
  g.lineWidth = 0.08;
  g.stroke();
}
