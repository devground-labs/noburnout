import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KINDS, SIZE, adjacent, blastCells, canSwap, clearMatches, collapse, createBoard, findMatches, findMove, isCombo, pointsFor, shuffle, swapCells
} from './logic.js';

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// A board without matches or moves: every row repeats 0 1 2 3, shifted by two on each second row
function quietBoard() {
  return Array.from({ length: SIZE * SIZE }, (_, i) => ({ kind: ((i % SIZE) + Math.floor(i / SIZE) * 2) % 4, power: null }));
}

function withKind(grid, kind, cells) {
  for (const i of cells) grid[i] = { kind, power: null };
  return grid;
}

const sorted = list => [...list].sort((a, b) => a - b);

test('adjacent does not wrap around the edge', () => {
  assert.ok(adjacent(0, 1));
  assert.ok(adjacent(0, 8));
  assert.ok(!adjacent(7, 8));
  assert.ok(!adjacent(0, 9));
  assert.ok(!adjacent(3, 3));
});

test('new boards have no matches and always a move', () => {
  const rng = seeded(11);
  for (let n = 0; n < 300; n++) {
    const grid = createBoard(rng);
    assert.ok(grid.every(g => g.kind >= 0 && g.kind < KINDS && g.power === null));
    assert.equal(findMatches(grid).length, 0);
    const [a, b] = findMove(grid);
    assert.ok(canSwap(grid, a, b));
  }
});

test('finds no move on a dead board and does not change it', () => {
  const grid = quietBoard();
  assert.equal(findMatches(grid).length, 0);
  assert.equal(findMove(grid), null);
  assert.deepEqual(grid, quietBoard());
});

test('runs do not wrap from one row to the next', () => {
  assert.equal(findMatches(withKind(quietBoard(), 5, [6, 7, 8, 9])).length, 0);
});

test('match 3 leaves nothing behind', () => {
  const grid = withKind(quietBoard(), 5, [16, 17, 18]);
  const step = clearMatches(grid);
  assert.deepEqual(sorted(step.cleared.map(c => c.i)), [16, 17, 18]);
  assert.deepEqual(step.created, []);
  assert.equal(grid[17], null);
  assert.equal(pointsFor(step, 1), 30);
  assert.equal(pointsFor(step, 3), 90);
});

test('match 4 makes a line gem where the player moved', () => {
  const across = withKind(quietBoard(), 5, [16, 17, 18, 19]);
  assert.deepEqual(clearMatches(across, [26, 18]).created, [18]);
  assert.deepEqual(across[18], { kind: 5, power: 'row' });
  const down = withKind(quietBoard(), 5, [3, 11, 19, 27]);
  clearMatches(down);
  assert.deepEqual(down[19], { kind: 5, power: 'col' });
});

test('match 5 and L or T shapes make one bomb', () => {
  for (const cells of [[16, 17, 18, 19, 20], [16, 17, 18, 24, 32], [16, 17, 18, 25, 33], [18, 25, 26, 27, 34]]) {
    const grid = withKind(quietBoard(), 5, cells);
    const groups = findMatches(grid);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].power, 'bomb');
    assert.deepEqual(sorted(groups[0].cells), cells);
    const step = clearMatches(grid);
    assert.equal(step.created.length, 1);
    assert.equal(grid[step.created[0]].power, 'bomb');
    assert.equal(grid.filter(g => !g).length, 4);
  }
});

test('separate matches of the same kind stay separate', () => {
  assert.equal(findMatches(withKind(quietBoard(), 5, [0, 1, 2, 16, 17, 18])).length, 2);
});

test('power gems set each other off', () => {
  const grid = withKind(quietBoard(), 5, [16, 17, 18]);
  grid[16].power = 'row';
  grid[22].power = 'col';
  grid[62].power = 'bomb';
  const step = clearMatches(grid);
  assert.deepEqual(step.blasts.map(b => b.power), ['row', 'col', 'bomb']);
  const expected = new Set([...blastCells(16, 'row'), ...blastCells(22, 'col'), ...blastCells(62, 'bomb')]);
  assert.deepEqual(sorted(step.cleared.map(c => c.i)), sorted(expected));
});

test('bombs stay inside the board', () => {
  assert.deepEqual(blastCells(0, 'bomb'), [0, 1, 8, 9]);
  assert.equal(blastCells(9, 'bomb').length, 9);
  assert.deepEqual(blastCells(15, 'bomb'), [6, 7, 14, 15, 22, 23]);
});

test('two power gems can be swapped without a match', () => {
  const grid = quietBoard();
  grid[27].power = 'row';
  assert.equal(canSwap(grid, 27, 28), false);
  grid[28].power = 'col';
  assert.ok(isCombo(grid, 27, 28));
  assert.deepEqual(findMove(grid), [27, 28]);
  swapCells(grid, 27, 28);
  const step = clearMatches(grid, [27, 28], true);
  assert.equal(step.cleared.length, 15);
  assert.equal(clearMatches(quietBoard()), null);
});

test('gems fall straight down and gaps are refilled', () => {
  const grid = quietBoard();
  const top = grid[8];
  const still = grid[40];
  grid[16] = grid[32] = null;
  const drops = collapse(grid, seeded(5));
  assert.ok(grid.every(Boolean));
  assert.equal(grid[24], top);
  assert.equal(grid[40], still);
  assert.deepEqual([...drops.keys()].sort((a, b) => a - b), [0, 8, 16, 24, 32]);
  assert.deepEqual([0, 8, 16, 24, 32].map(i => drops.get(i)), [2, 2, 2, 2, 1]);
});

test('shuffle keeps the gems and makes the board playable', () => {
  const rng = seeded(21);
  for (let n = 0; n < 100; n++) {
    const grid = quietBoard();
    grid[5].power = 'bomb';
    const before = [...grid];
    shuffle(grid, rng);
    assert.deepEqual(new Set(grid), new Set(before));
    assert.equal(findMatches(grid).length, 0);
    assert.ok(findMove(grid));
  }
});

test('shuffle deals new gems when the old ones cannot work', () => {
  const grid = Array.from({ length: SIZE * SIZE }, () => ({ kind: 0, power: null }));
  shuffle(grid, seeded(2));
  assert.equal(findMatches(grid).length, 0);
  assert.ok(findMove(grid));
});

test('long games always settle and always have a move', () => {
  const rng = seeded(99);
  const grid = createBoard(rng);
  for (let move = 0; move < 400; move++) {
    const found = findMove(grid);
    if (!found) {
      shuffle(grid, rng);
      continue;
    }
    const combo = isCombo(grid, ...found);
    swapCells(grid, ...found);
    let step = clearMatches(grid, found, combo);
    assert.ok(step);
    for (let chain = 1; step; chain++) {
      assert.ok(chain < 100);
      collapse(grid, rng);
      assert.ok(grid.every(Boolean));
      step = clearMatches(grid);
    }
  }
});
