import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, chord, createBoard, formatTime, neighbours, placeBugs, reveal, setBugs, toggleFlag } from './logic.js';

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// '*' is a bug
function board(...rows) {
  const b = createBoard({ cols: rows[0].length, rows: rows.length, bugs: 0 });
  setBugs(b, [...rows.join('')].flatMap((ch, i) => (ch === '*' ? [i] : [])));
  return b;
}

test('neighbours stay on the board', () => {
  const b = createBoard({ cols: 4, rows: 3, bugs: 0 });
  assert.deepEqual(neighbours(b, 0), [1, 4, 5]);
  assert.deepEqual(neighbours(b, 7), [2, 3, 6, 10, 11]);
  assert.equal(neighbours(b, 5).length, 8);
});

test('every level places all its bugs away from any first cell', () => {
  const rng = seeded(7);
  for (const level of Object.values(LEVELS)) {
    for (let first = 0; first < level.cols * level.rows; first++) {
      const b = createBoard(level);
      const opened = reveal(b, first, rng);
      assert.equal(b.bug.reduce((a, v) => a + v), level.bugs);
      assert.equal(b.near[first], 0);
      assert.ok(opened.length >= 4);
      assert.ok(opened.every(i => !b.bug[i]));
    }
  }
});

test('near counts the bugs around each cell', () => {
  const b = createBoard(LEVELS.Medium);
  placeBugs(b, 0, seeded(3));
  b.near.forEach((n, i) => assert.equal(n, neighbours(b, i).filter(j => b.bug[j]).length));
});

test('flood fill opens the empty area and its numbered edge, once each', () => {
  const b = board('.....', '.....', '***..', '.*...');
  const cells = reveal(b, 0);
  assert.equal(new Set(cells).size, cells.length);
  assert.deepEqual([...cells].sort((x, y) => x - y), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 13, 14, 18, 19]);
  assert.equal(b.opened, 14);
  assert.equal(b.state, 'playing');
});

test('flood fill leaves flags alone, and flagged cells cannot be opened', () => {
  const b = board('....', '....', '...*');
  toggleFlag(b, 1);
  assert.ok(!reveal(b, 0).includes(1));
  assert.deepEqual(reveal(b, 1), []);
  assert.equal(b.state, 'playing');
  toggleFlag(b, 1);
  reveal(b, 1);
  assert.equal(b.state, 'won');
});

test('opening a bug loses and stops the round', () => {
  const b = board('*..', '...');
  reveal(b, 0);
  assert.equal(b.state, 'lost');
  assert.equal(b.hit, 0);
  assert.deepEqual(reveal(b, 2), []);
  assert.equal(toggleFlag(b, 2), false);
});

test('opening every safe cell wins without any flags', () => {
  const b = board('*.*', '...');
  [1, 3, 4].forEach(i => reveal(b, i));
  assert.equal(b.state, 'playing');
  reveal(b, 5);
  assert.equal(b.state, 'won');
});

test('chording needs the exact number of flags', () => {
  const b = board('*..', '...', '..*');
  reveal(b, 4);
  assert.equal(b.near[4], 2);
  toggleFlag(b, 0);
  assert.deepEqual(chord(b, 4), []);
  toggleFlag(b, 8);
  assert.equal(chord(b, 4).length, 6);
  assert.equal(b.state, 'won');
});

test('chording around a wrong flag hits the bug', () => {
  const b = board('*..', '...', '...');
  reveal(b, 4);
  toggleFlag(b, 1);
  chord(b, 4);
  assert.equal(b.state, 'lost');
  assert.equal(b.hit, 0);
});

test('chording does nothing on closed cells', () => {
  const b = board('*..', '...');
  assert.deepEqual(chord(b, 4), []);
  assert.equal(b.opened, 0);
});

test('flags can be set before the first reveal and are counted', () => {
  const b = createBoard(LEVELS.Easy);
  assert.equal(toggleFlag(b, 80), true);
  assert.equal(b.flags, 1);
  reveal(b, 0, seeded(1));
  assert.equal(b.flag[80], 1);
  assert.equal(b.open[80], 0);
  toggleFlag(b, 80);
  assert.equal(b.flags, 0);
  assert.equal(toggleFlag(b, 0), false);
});

test('times never round up to 60 seconds', () => {
  assert.equal(formatTime(9876), '9.87 s');
  assert.equal(formatTime(59999), '59.99 s');
  assert.equal(formatTime(60000), '1:00.00');
  assert.equal(formatTime(125430), '2:05.43');
});
