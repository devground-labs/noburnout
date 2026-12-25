import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const cells = (...list) => list.map(([x, y]) => ({ x, y }));
// A running snake with the given body; the fruit is parked out of the way
function make(body, dir, opts = {}) {
  const s = L.createSnake({ rng: () => 0, ...opts });
  return Object.assign(s, { body: cells(...body), tail: { x: body.at(-1)[0], y: body.at(-1)[1] }, dir, started: true, food: { x: 14, y: 19 } });
}

test('starts in any direction, with the body trailing behind', () => {
  for (const dir of Object.keys(L.DIRECTIONS)) {
    const s = L.createSnake();
    assert.ok(L.turn(s, dir));
    assert.equal(s.dir, dir);
    assert.ok(!s.body.some(c => c.x === s.food.x && c.y === s.food.y));
    assert.equal(L.advance(s), 'move');
    assert.equal(s.body.length, 3);
  }
});

test('turns: reversals and repeats are ignored, two are buffered', () => {
  const s = make([[5, 5], [4, 5], [3, 5]], 'right');
  assert.equal(L.turn(s, 'left'), false);
  assert.equal(L.turn(s, 'right'), false);
  assert.equal(L.turn(s, 'up'), true);
  assert.equal(L.turn(s, 'down'), false, 'reversal of the queued turn');
  assert.equal(L.turn(s, 'left'), true, 'a quick U-turn');
  assert.equal(L.turn(s, 'down'), false, 'the buffer is full');
  L.advance(s);
  L.advance(s);
  assert.deepEqual(s.body, cells([4, 4], [5, 4], [5, 5]));
  assert.equal(s.dir, 'left');
});

test('walls end Classic, Wrap goes through all four edges', () => {
  const edges = [
    ['left', [[0, 5], [1, 5], [2, 5]], [14, 5]],
    ['right', [[14, 5], [13, 5], [12, 5]], [0, 5]],
    ['up', [[5, 0], [5, 1], [5, 2]], [5, 19]],
    ['down', [[5, 19], [5, 18], [5, 17]], [5, 0]]
  ];
  for (const [dir, body, to] of edges) {
    const wall = make(body, dir);
    assert.ok(L.inDanger(wall));
    assert.equal(L.advance(wall), 'dead');
    assert.deepEqual(wall.body, cells(...body), 'the snake stays where it was');
    const wrap = make(body, dir, { wrap: true });
    assert.equal(L.inDanger(wrap), false);
    assert.equal(L.advance(wrap), 'move');
    assert.deepEqual(wrap.body[0], cells(to)[0]);
  }
});

test('the head may follow into the cell the tail is leaving, but not into the body', () => {
  const loop = make([[5, 5], [5, 6], [6, 6], [6, 5]], 'up');
  L.turn(loop, 'right');
  assert.equal(L.advance(loop), 'move');
  assert.deepEqual(loop.body[0], { x: 6, y: 5 });

  const bite = make([[5, 5], [5, 6], [6, 6], [6, 5], [6, 4]], 'up');
  L.turn(bite, 'right');
  assert.equal(L.advance(bite), 'dead');
});

test('fruit grows the snake by one and never lands on it', () => {
  const s = make([[5, 5], [4, 5], [3, 5]], 'right');
  s.food = { x: 6, y: 5 };
  assert.equal(L.advance(s), 'food');
  assert.equal(s.body.length, 4);
  assert.equal(s.score, L.FOOD_POINTS);
  assert.ok(!s.body.some(c => c.x === s.food.x && c.y === s.food.y));
});

test('every fifth fruit brings a bonus that is worth less the longer it waits, then goes', () => {
  const s = make([[5, 5], [4, 5], [3, 5]], 'right', { wrap: true });
  s.eaten = 4;
  s.food = { x: 6, y: 5 };
  L.advance(s);
  assert.ok(s.bonus);
  assert.equal(L.bonusPoints(s.bonus), 50);
  assert.equal(L.bonusPoints({ left: 1 }), 10);

  const eat = structuredClone({ ...s, rng: null });
  eat.bonus = { x: 7, y: 5, left: 45 };
  const before = eat.score;
  assert.equal(L.advance(eat), 'bonus');
  assert.equal(eat.score, before + 50);
  assert.equal(eat.body.length, 4, 'a bonus does not grow the snake');

  s.bonus = { x: 0, y: 19, left: L.BONUS_STEPS };
  for (let i = 0; i < L.BONUS_STEPS; i++) L.advance(s);
  assert.equal(s.bonus, null);
});

test('it speeds up gently to a limit', () => {
  let last = Infinity;
  for (let eaten = 0; eaten < 80; eaten++) {
    const t = L.stepTime({ eaten });
    assert.ok(t <= last && t >= 0.08);
    last = t;
  }
  assert.equal(last, 0.08);
});

test('filling the board wins, even when a bonus sits on the last cell', () => {
  for (const wrap of [false, true]) {
    // Follow a loop through every cell, which cannot fail
    const cols = 4;
    const rows = 6;
    const s = L.createSnake({ cols, rows, wrap });
    const path = [];
    for (let y = 0; y < rows; y++) path.push([0, y]);
    for (let y = rows - 1; y >= 0; y--) for (let i = 1; i < cols; i++) path.push([y % 2 ? i : cols - i, y]);
    const at = path.findIndex(([x, y]) => x === 2 && y === 3);
    s.body = [0, 1, 2].map(i => cells(path.at(at - i))[0]);
    s.started = true;
    s.food = { x: 0, y: 0 };
    let result = 'move';
    for (let i = 1; i < 2000 && s.status === 'play'; i++) {
      const [x, y] = path[(at + i) % path.length];
      const d = L.delta(s.body[0], { x, y });
      s.dir = Object.keys(L.DIRECTIONS).find(k => L.DIRECTIONS[k].x === d.x && L.DIRECTIONS[k].y === d.y);
      result = L.advance(s);
    }
    assert.equal(result, 'win');
    assert.equal(s.body.length, cols * rows);
    assert.ok(s.score >= (cols * rows - 3) * L.FOOD_POINTS + L.WIN_POINTS);
  }
});

test('delta takes the short way across an edge', () => {
  assert.deepEqual(L.delta({ x: 14, y: 3 }, { x: 0, y: 3 }), { x: 1, y: 0 });
  assert.deepEqual(L.delta({ x: 2, y: 0 }, { x: 2, y: 19 }), { x: 0, y: -1 });
  assert.deepEqual(L.delta({ x: 2, y: 2 }, { x: 2, y: 3 }), { x: 0, y: 1 });
});
