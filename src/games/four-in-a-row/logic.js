// Four in a Row rules and computer players. Pure: no DOM, randomness comes in as `rng`.
// A cell is row * COLS + col, with row 0 at the bottom. Players are 1 and 2; 0 is empty.

export const COLS = 7;
export const ROWS = 6;
const CELLS = COLS * ROWS;
const WIN = 100000;
const DECIDED = WIN - 1000; // scores past this mean a forced win or loss

/** Every line of four, and for each cell the lines that run through it. */
const LINES = [];
const LINES_AT = Array.from({ length: CELLS }, () => []);
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      const endC = c + dc * 3;
      if (endC < 0 || endC >= COLS || r + dr * 3 >= ROWS) continue;
      const line = [0, 1, 2, 3].map(i => (r + dr * i) * COLS + c + dc * i);
      line.forEach(cell => LINES_AT[cell].push(LINES.length));
      LINES.push(line);
    }
  }
}

// What a line is worth to player 1, by [discs of player 1][discs of player 2]. A line holding both is dead.
const LINE_VALUE = [0, 1, 5, 24, 0];
const VALUE = LINE_VALUE.map((mine, a) => LINE_VALUE.map((theirs, b) => (a && b ? 0 : mine - theirs)));

export const other = player => 3 - player;

/** A board with everything needed to play, undo and judge moves quickly. */
export class Position {
  /** `moves` is an optional list of columns, played in turn from player `first`. */
  constructor(moves = [], first = 1) {
    this.cells = new Int8Array(CELLS);
    this.heights = new Int8Array(COLS);
    this.count = 0;
    this.value = 0; // for player 1, from the lines still open
    this.discs = [null, new Int8Array(LINES.length), new Int8Array(LINES.length)];
    moves.forEach((col, i) => this.play(col, i % 2 ? other(first) : first));
  }

  clone() {
    const p = new Position();
    p.cells.set(this.cells);
    p.heights.set(this.heights);
    p.count = this.count;
    p.value = this.value;
    p.discs[1].set(this.discs[1]);
    p.discs[2].set(this.discs[2]);
    return p;
  }

  canPlay(col) {
    return Number.isInteger(col) && col >= 0 && col < COLS && this.heights[col] < ROWS;
  }

  get isFull() {
    return this.count === CELLS;
  }

  /** Drops a disc. Returns whether it wins. The column must have room. */
  play(col, player) {
    const cell = this.heights[col]++ * COLS + col;
    this.cells[cell] = player;
    this.count++;
    return this._add(cell, player, 1);
  }

  /** Takes back the top disc of a column. */
  undo(col) {
    const cell = --this.heights[col] * COLS + col;
    this._add(cell, this.cells[cell], -1);
    this.cells[cell] = 0;
    this.count--;
  }

  _add(cell, player, by) {
    const [, a, b] = this.discs;
    const mine = this.discs[player];
    let won = false;
    for (const i of LINES_AT[cell]) {
      this.value -= VALUE[a[i]][b[i]];
      mine[i] += by;
      this.value += VALUE[a[i]][b[i]];
      if (mine[i] === 4) won = true;
    }
    return won;
  }

  /** Columns that win at once for `player`. */
  winningMoves(player) {
    const found = [];
    for (let col = 0; col < COLS; col++) {
      if (!this.canPlay(col)) continue;
      if (this.play(col, player)) found.push(col);
      this.undo(col);
    }
    return found;
  }

  /** The cells of every finished line, or null. One move can finish more than one. */
  winningCells() {
    const cells = new Set();
    LINES.forEach((line, i) => {
      if (this.discs[1][i] === 4 || this.discs[2][i] === 4) line.forEach(cell => cells.add(cell));
    });
    return cells.size ? [...cells] : null;
  }
}

/** Plays like a casual person: sees its own win, often misses a threat, and picks roughly sensible spots. */
export function easyMove(position, player, rng = Math.random) {
  const pos = position.clone();
  const wins = pos.winningMoves(player);
  if (wins.length) return wins[0];
  const threats = pos.winningMoves(other(player));
  if (threats.length && rng() < 0.65) return threats[0];
  let best = -1;
  let bestValue = -Infinity;
  for (let col = 0; col < COLS; col++) {
    if (!pos.canPlay(col)) continue;
    pos.play(col, player);
    const value = (player === 1 ? pos.value : -pos.value) + rng() * 14;
    pos.undo(col);
    if (value > bestValue) {
      best = col;
      bestValue = value;
    }
  }
  return best;
}

/**
 * The strong player: alpha-beta search that looks one move deeper each round. It keeps its own stack
 * instead of recursing, so run() can stop anywhere and carry on in the next frame.
 *
 *   const search = new Search(position, player);
 *   while (!search.run(2000)) { ... }
 *   search.move
 */
export class Search {
  constructor(position, player, { rng = Math.random, maxNodes = 400000 } = {}) {
    this.pos = position.clone();
    this.player = player;
    this.nodesLeft = maxNodes;
    this.done = false;
    this.depth = 0;
    this.maxDepth = CELLS - position.count;
    // The middle is usually best, so look there first. Mirroring at random keeps games from repeating.
    const side = rng() < 0.5 ? 1 : -1;
    this.columns = [0, -1, 1, -2, 2, -3, 3].map(d => 3 + d * side);

    const wins = this.pos.winningMoves(player);
    const threats = this.pos.winningMoves(other(player));
    // Anything but a block loses at once, so a threat leaves nothing else to consider
    this.rootMoves = threats.length ? threats : this.columns.filter(col => this.pos.canPlay(col));
    this.move = wins[0] ?? this.rootMoves[0];
    this.score = 0;
    if (wins.length || this.rootMoves.length < 2) this.done = true;
    else this._deepen();
  }

  _deepen() {
    this.depth++;
    this.stack = [{ next: 0, col: -1, best: -Infinity, alpha: -Infinity, beta: Infinity }];
    this.bestCol = this.rootMoves[0];
  }

  /** Looks at up to `nodes` more positions. Returns whether the search is finished. */
  run(nodes) {
    while (nodes-- > 0 && !this.done) this._step();
    return this.done;
  }

  _step() {
    const { pos, stack } = this;
    const ply = stack.length - 1;
    const node = stack[ply];
    const moves = ply ? this.columns : this.rootMoves;
    if (node.next >= moves.length || node.alpha >= node.beta) {
      if (!ply) return this._finishDepth(node.best);
      stack.pop();
      const parent = stack[ply - 1];
      pos.undo(parent.col);
      return this._result(parent, ply - 1, -node.best);
    }
    const col = moves[node.next++];
    if (!pos.canPlay(col)) return;
    if (this.nodesLeft-- <= 0) {
      this.done = true; // this depth is unfinished, so the last full one stands
      return;
    }
    node.col = col;
    const player = ply % 2 ? other(this.player) : this.player;
    const won = pos.play(col, player);
    if (!won && !pos.isFull && ply + 1 < this.depth) {
      stack.push({ next: 0, col: -1, best: -Infinity, alpha: -node.beta, beta: -node.alpha });
      return;
    }
    // A sooner win scores higher, so it never dawdles and it puts off a loss
    const value = won ? WIN - ply : pos.isFull ? 0 : player === 1 ? pos.value : -pos.value;
    pos.undo(col);
    this._result(node, ply, value);
  }

  _result(node, ply, value) {
    if (value <= node.best) return;
    node.best = value;
    node.alpha = Math.max(node.alpha, value);
    if (!ply) this.bestCol = node.col;
  }

  _finishDepth(score) {
    this.move = this.bestCol;
    this.score = score;
    if (this.depth >= this.maxDepth || Math.abs(score) > DECIDED) {
      this.done = true;
      return;
    }
    // Start the next depth with the best move so far: it lets the search skip far more
    this.rootMoves = [this.move, ...this.rootMoves.filter(col => col !== this.move)];
    this._deepen();
  }
}

/** The strong player's move, all in one go. */
export function hardMove(position, player, options) {
  const search = new Search(position, player, options);
  while (!search.run(10000));
  return search.move;
}
