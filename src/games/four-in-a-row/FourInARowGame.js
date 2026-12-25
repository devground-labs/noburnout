import { CanvasGame, DIRS, INK, pressed } from '../../framework/CanvasGame.js';
import { COLS, ROWS, Position, Search, easyMove, other } from './logic.js';

const CELL = 80;
const BOARD = { x: 20, y: 150, w: COLS * CELL, h: ROWS * CELL };
const DISC_R = 31;
const HOVER_Y = 104; // where a disc waits above the board
const GRAVITY = 5200;
const AI_PAUSE = 0.65; // seconds the computer takes at least, so its moves can be followed
const WIN_PAUSE = 1.7; // seconds to look at the winning line before the result card

const PLAYERS = [
  null,
  { colour: '#ffd23f', light: '#fff0ae', dark: '#e09a12', name: 'Yellow' },
  { colour: '#ff6fa5', light: '#ffc6dc', dark: '#cf3672', name: 'Pink' }
];

const colX = col => BOARD.x + (col + 0.5) * CELL;
const rowY = row => BOARD.y + (ROWS - 1 - row + 0.5) * CELL;

export class FourInARowGame extends CanvasGame {
  constructor() {
    super({
      id: 'four-in-a-row',
      name: 'Four in a Row',
      subtitle: 'Drop, Block, Line Up Four',
      description: 'Drop discs into the board and be the first to line up four, in any direction. Play the computer or a friend on the same screen.',
      icon: '🟡',
      genre: 'Board Game',
      players: '1-2 Players',
      modes: ['Easy AI', 'Hard AI', '2 Players'],
      width: 600,
      height: 720,
      background: ['#8fe6dc', '#2b9db3']
    });
    this.tally = [0, 0, 0]; // draws, player 1, player 2
    this.starter = 2;
    this._clear();
  }

  _clear() {
    this.pos = new Position();
    this.turn = this.starter;
    this.cursor = 3; // the chosen column
    this.hoverX = colX(3); // the waiting disc slides to it
    this.falling = null; // { col, row, player, t, landed }
    this.ai = null; // { t, move, search } while the computer thinks
    this.winCells = null;
    this.ending = 0; // seconds since the round was decided
    this.moved = false;
    this.bump = 0; // shakes the waiting disc over a full column
  }

  start(mode) {
    this.tally = [0, 0, 0];
    this.starter = 2; // reset() swaps it, so player 1 begins
    super.start(mode);
  }

  /** Clears the board. The tally stays and the other player starts. */
  reset() {
    this.starter = other(this.starter);
    this._clear();
    this._nextTurn(this.starter);
  }

  // -------------------------------------------------------------------------
  // Turns
  // -------------------------------------------------------------------------
  get isSolo() {
    return this.currentMode !== '2 Players';
  }

  get decided() {
    return !!this.winCells || this.pos.isFull;
  }

  /** Whether a person may drop a disc now. */
  get canDrop() {
    return !this.falling && !this.ai && !this.decided && !this.isOver;
  }

  _nextTurn(player) {
    this.turn = player;
    if (this.isSolo && player === 2) {
      const hard = this.currentMode === 'Hard AI';
      this.ai = { t: 0, move: hard ? null : easyMove(this.pos, 2), search: hard ? new Search(this.pos, 2) : null };
    }
  }

  /** Drops a disc for the player to move. Returns whether the column had room. */
  play(col) {
    if (this.falling || this.decided || !this.pos.canPlay(col)) return false;
    const row = this.pos.heights[col];
    this.pos.play(col, this.turn);
    this.falling = { col, row, player: this.turn, t: 0, landed: false };
    this.ai = null;
    this.cursor = col;
    this.moved = true;
    return true;
  }

  _dropAt(col) {
    if (!this.canDrop) return;
    this.cursor = col;
    if (this.play(col)) return;
    this.bump = 0.35;
    this.audio?.beep(150, 0.12, 'square', 0.12);
  }

  tick(dt, input) {
    this.bump = Math.max(0, this.bump - dt);
    this._readKeys(input);
    if (this.falling) this._fall(dt);
    else if (this.decided) this._end(dt);
    else if (this.ai) this._think(dt);
    this.hoverX += (colX(this.cursor) - this.hoverX) * (1 - Math.exp(-dt * 22));
  }

  _readKeys(input) {
    const act = pressed(input, ['Space', 'Enter', 'NumpadEnter', ...DIRS.down]);
    if (this.decided) {
      if (act && this.ending > 0.4) this.ending = WIN_PAUSE;
      return;
    }
    if (this.ai) return; // the computer is moving the waiting disc
    if (pressed(input, DIRS.left)) this.cursor = Math.max(0, this.cursor - 1);
    if (pressed(input, DIRS.right)) this.cursor = Math.min(COLS - 1, this.cursor + 1);
    if (act) this._dropAt(this.cursor);
    for (let col = 0; col < COLS; col++) {
      if (pressed(input, [`Digit${col + 1}`, `Numpad${col + 1}`])) this._dropAt(col);
    }
  }

  _think(dt) {
    const { ai } = this;
    ai.t += dt;
    if (ai.move === null) {
      // A few milliseconds a frame, so nothing stutters
      const until = performance.now() + 6;
      while (performance.now() < until) {
        if (ai.search.run(1000)) {
          ai.move = ai.search.move;
          break;
        }
      }
    }
    if (ai.move === null) return;
    if (ai.t > AI_PAUSE * 0.4) this.cursor = ai.move;
    if (ai.t > AI_PAUSE) this.play(ai.move);
  }

  /** Where a falling disc is, and whether it has landed and settled. It bounces once. */
  _fallState({ row, t }) {
    const drop = rowY(row) - HOVER_Y;
    const hit = Math.sqrt((2 * drop) / GRAVITY);
    if (t < hit) return { y: HOVER_Y + (GRAVITY * t * t) / 2, landed: false, settled: false };
    const speed = GRAVITY * hit * 0.2;
    const since = t - hit;
    const settled = since >= (2 * speed) / GRAVITY;
    return { y: rowY(row) - (settled ? 0 : speed * since - (GRAVITY * since * since) / 2), landed: true, settled };
  }

  _fall(dt) {
    const f = this.falling;
    f.t += dt;
    const { landed, settled } = this._fallState(f);
    if (landed && !f.landed) {
      f.landed = true;
      this.audio?.beep(200 + f.row * 45 + (f.player === 2 ? 25 : 0), 0.14, 'triangle', 0.4);
      this.audio?.click();
      this.burst(colX(f.col), rowY(f.row) + DISC_R, PLAYERS[f.player].light, 6, 90);
    }
    if (!settled) return;
    this.falling = null;
    this.winCells = this.pos.winningCells();
    if (this.winCells) this._celebrate(f.player);
    else if (this.pos.isFull) {
      this.tally[0]++;
      this.audio?.beep(330, 0.4, 'triangle', 0.25);
    } else this._nextTurn(other(f.player));
  }

  _celebrate(player) {
    this.tally[player]++;
    const lost = this.isSolo && player === 2;
    if (lost) this.audio?.beep(180, 0.5, 'triangle', 0.35);
    else this.audio?.victory();
    this.shake(lost ? 0.5 : 0.25);
    if (lost) return;
    for (const cell of this.winCells) {
      this.burst(colX(cell % COLS), rowY(Math.floor(cell / COLS)), PLAYERS[player].light, 14, 220);
    }
  }

  _end(dt) {
    this.ending += dt;
    if (this.ending < WIN_PAUSE) return;
    const winner = this.winCells ? this.turn : 0;
    const [draws, one, two] = this.tally;
    const names = this.isSolo ? ['You', 'Computer'] : [PLAYERS[1].name, PLAYERS[2].name];
    let title = 'It is a draw';
    if (winner) title = !this.isSolo ? `${PLAYERS[winner].name} wins!` : winner === 1 ? 'You win!' : 'The computer wins';
    const next = names[other(this.starter) - 1];
    this.finish({
      title,
      note: `${names[0]} ${one}, ${names[1]} ${two}, draws ${draws}. ${next} ${next === 'You' ? 'start' : 'starts'} next.`,
      button: 'Next round'
    });
  }

  // -------------------------------------------------------------------------
  // Pointer: press anywhere over a column, slide to change it, let go to drop
  // -------------------------------------------------------------------------
  _aim(p) {
    if (this.ai || this.decided || p.x < BOARD.x || p.x >= BOARD.x + BOARD.w) return false;
    this.cursor = Math.floor((p.x - BOARD.x) / CELL);
    return true;
  }

  pointerDown(p) {
    this._aim(p);
    if (this.decided && this.ending > 0.4) this.ending = WIN_PAUSE;
  }

  pointerMove(p) {
    this._aim(p);
  }

  pointerUp(p, e) {
    if (e.type === 'pointerup' && this.accepting && this._aim(p)) this._dropAt(this.cursor);
  }

  stats() {
    const [draws, one, two] = this.tally;
    const names = this.isSolo ? ['You', 'Computer'] : [PLAYERS[1].name, PLAYERS[2].name];
    return [[names[0], one], [names[1], two], ['Draws', draws]];
  }

  getControlsGuide() {
    return [
      { label: 'Choose a column', keys: 'Mouse, or drag a finger' },
      { label: 'Drop a disc', keys: 'Click, or lift your finger' },
      { label: 'Keyboard', keys: 'Left and right arrows, then Space or Enter' },
      { label: 'Drop straight into a column', keys: '1 to 7' },
      { label: 'Goal', keys: 'Four in a line: across, up or diagonal' }
    ];
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  draw(g) {
    this._drawStatus(g);
    this._drawStand(g);
    this.box(g, BOARD.x, BOARD.y, BOARD.w, BOARD.h, 20, '#3a2a8c');

    if (this.canDrop && this.pos.canPlay(this.cursor)) {
      this.box(g, BOARD.x + this.cursor * CELL, BOARD.y, CELL, BOARD.h, 0, 'rgba(255, 255, 255, 0.13)');
    }
    const f = this.falling;
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const player = this.pos.cells[row * COLS + col];
        if (player && !(f?.col === col && f.row === row)) this._disc(g, colX(col), rowY(row), player);
      }
    }
    if (f) this._disc(g, colX(f.col), this._fallState(f).y, f.player);
    else if (!this.decided) this._drawWaiting(g);

    this._drawFront(g);
    if (this.canDrop && this.pos.canPlay(this.cursor)) this._drawTarget(g);
    if (this.winCells) this._drawWin(g);
    else if (!this.moved) {
      this.text(g, 'Pick a column. Line up four to win!', 300, 696, 25, INK, { maxWidth: 560 });
    }
  }

  _statusText() {
    if (this.winCells) {
      if (!this.isSolo) return `${PLAYERS[this.turn].name} wins!`;
      return this.turn === 1 ? 'Four in a row!' : 'Four for the computer';
    }
    if (this.pos.isFull) return 'The board is full';
    if (!this.isSolo) return `${PLAYERS[this.turn].name} to play`;
    return this.turn === 1 ? 'Your turn' : 'Computer is thinking';
  }

  _drawStatus(g) {
    const player = PLAYERS[this.turn];
    const over = !this.winCells && this.pos.isFull;
    this.box(g, 130, 8, 340, 48, 24, over ? '#fff' : player.colour, INK, 4);
    this.text(g, this._statusText(), 300, 33, 26, INK, { maxWidth: 310 });
  }

  _drawStand(g) {
    const bottom = BOARD.y + BOARD.h;
    this.box(g, BOARD.x - 14, bottom - 60, 34, 90, 12, '#4c36b8', INK, 4);
    this.box(g, BOARD.x + BOARD.w - 20, bottom - 60, 34, 90, 12, '#4c36b8', INK, 4);
  }

  /** The face of the board: one shape with round holes, so discs show through and fall behind it. */
  _drawFront(g) {
    const { x, y, w, h } = BOARD;
    const face = g.createLinearGradient(0, y, 0, y + h);
    face.addColorStop(0, '#8a6cff');
    face.addColorStop(1, '#6445e0');
    g.beginPath();
    g.roundRect(x - 6, y - 4, w + 12, h + 10, 22);
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        g.moveTo(colX(col) + DISC_R - 1, rowY(row));
        g.arc(colX(col), rowY(row), DISC_R - 1, 0, Math.PI * 2);
      }
    }
    g.fillStyle = face;
    g.fill('evenodd');
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.stroke();
  }

  /** Each player has a colour and a mark, so they can be told apart without the colour. */
  _disc(g, x, y, player) {
    const { colour, light, dark } = PLAYERS[player];
    g.fillStyle = dark;
    g.beginPath();
    g.arc(x, y, DISC_R, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = colour;
    g.beginPath();
    g.arc(x, y - 2, DISC_R - 4, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    if (player === 1) {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 7 : 15;
        g.lineTo(x + Math.cos(a) * r, y - 1 + Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = light;
      g.fill();
    } else {
      g.arc(x, y - 2, 13, 0, Math.PI * 2);
      g.strokeStyle = light;
      g.lineWidth = 6;
      g.stroke();
    }
  }

  _drawWaiting(g) {
    const shiver = this.bump ? Math.sin(this.bump * 60) * 6 : 0;
    const x = this.hoverX + shiver;
    const y = HOVER_Y + Math.sin(this.time * 4) * 3;
    g.globalAlpha = this.pos.canPlay(this.cursor) ? 1 : 0.45;
    this._disc(g, x, y, this.turn);
    g.strokeStyle = INK;
    g.lineWidth = 3.5;
    g.beginPath();
    g.arc(x, y, DISC_R, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
  }

  /** A ring in the hole where the disc would land. */
  _drawTarget(g) {
    g.strokeStyle = PLAYERS[this.turn].colour;
    g.lineWidth = 5;
    g.globalAlpha = 0.6 + Math.sin(this.time * 5) * 0.25;
    g.beginPath();
    g.arc(colX(this.cursor), rowY(this.pos.heights[this.cursor]), DISC_R - 7, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
  }

  _drawWin(g) {
    const pulse = Math.sin(this.ending * 9);
    this.winCells.forEach((cell, i) => {
      const grow = Math.min(1, Math.max(0, this.ending * 8 - i * 0.6));
      g.strokeStyle = '#fff';
      g.lineWidth = 7 * grow;
      if (!grow) return;
      g.beginPath();
      g.arc(colX(cell % COLS), rowY(Math.floor(cell / COLS)), DISC_R + pulse * 2, 0, Math.PI * 2);
      g.stroke();
    });
  }
}
