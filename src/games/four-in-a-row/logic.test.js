import test from 'node:test';
import assert from 'node:assert/strict';
import { COLS, ROWS, Position, Search, easyMove, hardMove, other } from './logic.js';

/** A small repeatable random number generator. */
const seeded = seed => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

test('discs stack and full columns refuse more', () => {
  const p = new Position([2, 2, 2, 2, 2, 2]);
  assert.equal(p.cells[2], 1);
  assert.equal(p.cells[COLS + 2], 2);
  assert.equal(p.canPlay(2), false);
  for (const col of [-1, COLS, 1.5, NaN]) assert.equal(p.canPlay(col), false);
  assert.equal(p.canPlay(3), true);
});

test('finds wins in all four directions', () => {
  const across = new Position([0, 0, 1, 1, 2, 2]);
  assert.equal(across.winningCells(), null);
  assert.equal(across.play(3, 1), true);
  assert.deepEqual(across.winningCells().sort((a, b) => a - b), [0, 1, 2, 3]);

  const up = new Position([5, 6, 5, 6, 5, 6]);
  assert.equal(up.play(5, 1), true);

  const rising = new Position([0, 1, 1, 2, 2, 3, 2, 3, 3, 6]);
  assert.equal(rising.play(3, 1), true);
  assert.deepEqual(rising.winningCells().sort((a, b) => a - b), [0, 8, 16, 24]);

  const falling = new Position([6, 5, 5, 4, 4, 3, 4, 3, 3, 0]);
  assert.equal(falling.play(3, 1), true);
});

test('a line does not wrap round the edge of the board', () => {
  const p = new Position();
  for (const col of [4, 5, 6]) p.play(col, 1);
  p.play(0, 2);
  assert.equal(p.play(0, 1), false);
  assert.equal(p.winningCells(), null);
});

test('one disc can finish two lines', () => {
  const p = new Position();
  for (const col of [0, 1, 2, 4, 5, 6]) p.play(col, 1);
  assert.equal(p.play(3, 1), true);
  assert.equal(p.winningCells().length, 7);
});

test('undo restores everything', () => {
  const p = new Position([3, 3, 2, 4]);
  const before = JSON.stringify([p.cells, p.heights, p.count, p.value, p.discs]);
  p.play(5, 1);
  p.play(5, 2);
  p.undo(5);
  p.undo(5);
  assert.equal(JSON.stringify([p.cells, p.heights, p.count, p.value, p.discs]), before);
});

test('a full board without a line is a draw', () => {
  // Players alternate along each row, and swap over every two rows
  const p = new Position();
  let won = false;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) won = p.play(c, ((c + (r >> 1)) % 2) + 1) || won;
  }
  assert.equal(p.isFull, true);
  assert.equal(won, false);
  assert.equal(p.winningCells(), null);
});

test('both levels take a win that is there, before blocking', () => {
  // Both sides have three in a column
  const p = new Position([0, 6, 0, 6, 0, 6]);
  for (let seed = 1; seed < 30; seed++) {
    assert.equal(hardMove(p, 1, { rng: seeded(seed), maxNodes: 2000 }), 0);
    assert.equal(hardMove(p, 2, { rng: seeded(seed), maxNodes: 2000 }), 6);
    assert.equal(easyMove(p, 1, seeded(seed)), 0);
    assert.equal(easyMove(p, 2, seeded(seed)), 6);
  }
});

test('hard always blocks, easy sometimes forgets', () => {
  const p = new Position([0, 5, 0, 6, 0]);
  let missed = 0;
  for (let seed = 1; seed <= 100; seed++) {
    assert.equal(hardMove(p, 2, { rng: seeded(seed * 7919), maxNodes: 2000 }), 0);
    if (easyMove(p, 2, seeded(seed * 7919)) !== 0) missed++;
  }
  assert.ok(missed > 5 && missed < 60, `missed ${missed} of 100`);
});

test('hard still blocks one of two threats', () => {
  const p = new Position();
  for (const col of [2, 3, 4]) p.play(col, 1);
  assert.ok([1, 5].includes(hardMove(p, 2)));
});

test('hard stops an open pair before it becomes two threats', () => {
  const p = new Position();
  for (const col of [2, 3]) p.play(col, 1);
  p.play(3, 2);
  assert.ok([1, 4, 5].includes(hardMove(p, 2)));
  // and uses the same trick itself
  const search = new Search(p, 1);
  while (!search.run(1000));
  assert.ok([1, 4].includes(search.move));
  assert.ok(search.score > 90000, 'sees the forced win');
});

test('running the search in slices gives the same answer and leaves the board alone', () => {
  const p = new Position([3, 3, 3, 2, 4]);
  const before = [...p.cells];
  const options = () => ({ rng: () => 0, maxNodes: 60000 });
  const slow = new Search(p, 2, options());
  let slices = 0;
  while (!slow.run(37)) slices++;
  assert.ok(slices > 100);
  assert.equal(slow.move, hardMove(p, 2, options()));
  assert.deepEqual([...p.cells], before);
});

test('every move is legal until the board is full, and hard does not lose to easy', () => {
  for (let game = 0; game < 12; game++) {
    const rng = seeded(game + 1);
    const p = new Position();
    let player = (game % 2) + 1;
    let winner = 0;
    while (!winner && !p.isFull) {
      const col = player === 1 ? hardMove(p, 1, { rng, maxNodes: 15000 }) : easyMove(p, 2, rng);
      assert.ok(p.canPlay(col));
      if (p.play(col, player)) winner = player;
      player = other(player);
    }
    assert.notEqual(winner, 2);
  }
});
