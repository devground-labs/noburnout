import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

// Small seeded generator, so runs repeat
const seeded = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const half = () => 0.5;

function playing(over = {}) {
  const s = L.createGame(half);
  L.step(s, 0, { launch: true });
  Object.assign(s.balls[0], over);
  return s;
}

test('levels: ten columns, something to break, and every brick can be reached around the steel', () => {
  assert.ok(L.LEVELS.length >= 8);
  for (const { name, rows } of L.LEVELS) {
    assert.ok(rows.every(r => /^[roygbpROYGBP#.]{10}$/.test(r)), name);
    assert.ok(rows.length <= 10, name);
    const open = (r, c) => r === rows.length || (rows[r]?.[c] ?? '#') !== '#';
    const seen = new Set([`${rows.length},0`]);
    const todo = [[rows.length, 0]];
    while (todo.length) {
      const [r, c] = todo.pop();
      for (const [a, b] of [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]]) {
        if (a < 0 || a > rows.length || b < 0 || b >= L.COLS || !open(a, b) || seen.has(`${a},${b}`)) continue;
        seen.add(`${a},${b}`);
        todo.push([a, b]);
      }
    }
    rows.forEach((row, r) => [...row].forEach((ch, c) => ch !== '#' && assert.ok(seen.has(`${r},${c}`), `${name} ${r},${c}`)));
  }
});

test('levels loop, and later loops are faster up to a cap', () => {
  assert.equal(L.levelInfo(L.LEVELS.length + 1), L.LEVELS[0]);
  assert.ok(L.baseSpeed(11) > L.baseSpeed(1));
  assert.equal(L.baseSpeed(500), L.baseSpeed(501));
});

test('the ball waits on the paddle until it is launched', () => {
  const s = L.createGame(half);
  L.step(s, 0.1, { x: 200 });
  assert.equal(s.phase, 'serve');
  assert.equal(s.balls[0].x, 200);
  L.step(s, 0.1, { launch: true });
  assert.equal(s.phase, 'play');
  assert.ok(s.balls[0].y < L.PADDLE_Y - L.BALL_R);
});

test('the bounce angle depends on where the ball meets the paddle', () => {
  const bounce = offset => {
    const s = playing({ x: 300 + offset, y: L.PADDLE_Y - L.BALL_R - 1, dx: 0, dy: 1 });
    L.step(s, 0.02);
    return s.balls[0];
  };
  assert.ok(bounce(-50).dx < -0.5);
  assert.ok(Math.abs(bounce(0).dx) < 0.05);
  assert.ok(bounce(50).dx > 0.5);
  assert.ok(bounce(20).dx < bounce(50).dx);
  for (const o of [-60, 0, 60]) assert.ok(bounce(o).dy < -0.4);
});

test('directions never get close to horizontal and stay unit length', () => {
  for (const [dx, dy] of [[1, 0], [-1, 0.01], [0.99, -0.1], [0, 1]]) {
    const b = { dx, dy };
    L.keepSteep(b);
    assert.ok(Math.abs(b.dy) >= L.MIN_DY);
    assert.ok(Math.abs(Math.hypot(b.dx, b.dy) - 1) < 1e-9);
  }
});

test('two-hit bricks crack first; steel never breaks and never blocks clearing', () => {
  const s = playing();
  const at = { x: 100, y: 100, w: 50, h: 27, color: 'r' };
  const tough = { ...at, tough: true, hits: 2 };
  const steel = { ...at, steel: true, hits: Infinity };
  s.bricks = [tough, steel];
  L.damage(s, tough);
  assert.equal(s.bricks.length, 2);
  L.damage(s, steel);
  assert.equal(s.bricks.length, 2);
  L.damage(s, tough);
  assert.deepEqual(s.bricks, [steel]);
  assert.equal(s.phase, 'clear');
  assert.equal(s.score, 20 + 100);
  for (let i = 0; i < 20; i++) L.step(s, 0.1);
  assert.equal(s.level, 2);
  assert.equal(s.phase, 'serve');
});

test('bricks in one flight are worth more, up to five times', () => {
  const s = playing();
  for (let i = 0; i < 7; i++) L.damage(s, s.bricks[0]);
  assert.equal(s.score, 10 * (1 + 2 + 3 + 4 + 5 + 5 + 5));
});

test('power-ups', () => {
  const s = playing({ x: 300, y: 500 });
  L.applyPower(s, 'multi');
  assert.equal(s.balls.length, 3);
  L.applyPower(s, 'multi');
  L.applyPower(s, 'multi');
  assert.equal(s.balls.length, 8);
  const fast = L.speed(s);
  L.applyPower(s, 'slow');
  assert.ok(L.speed(s) < fast);
  for (let i = 0; i < 5; i++) L.applyPower(s, 'life');
  assert.equal(s.lives, L.MAX_LIVES);
  L.applyPower(s, 'wide');
  L.step(s, 0.1);
  L.step(s, 0.1);
  assert.equal(s.paddle.w, L.WIDE_W);

  const z = playing({ x: 300, y: 600 });
  L.applyPower(z, 'laser');
  const before = z.bricks.length;
  for (let i = 0; i < 9; i++) L.step(z, 0.1, { x: 160 });
  assert.ok(z.bricks.length < before, 'bolts break bricks');
});

test('the rng picks every power', () => {
  const kinds = new Set(Array.from({ length: 100 }, (_, i) => L.pickPower(() => i / 100)));
  assert.deepEqual([...kinds].sort(), Object.keys(L.POWERS).sort());
});

test('losing every ball costs a life; losing the last life ends the game', () => {
  const s = L.createGame(half);
  for (let life = L.START_LIVES; life > 0; life--) {
    assert.equal(s.lives, life);
    L.step(s, 0, { launch: true });
    Object.assign(s.balls[0], { x: 40, y: L.PADDLE_Y + 40, dx: 0, dy: 1 });
    for (let i = 0; i < 10 && s.phase === 'play'; i++) L.step(s, 0.1);
  }
  assert.equal(s.phase, 'over');
});

test('a ball looping between steel bricks is nudged free', () => {
  const s = playing();
  const steel = y => ({ x: 200, y, w: 200, h: 27, color: '#', steel: true, hits: Infinity });
  s.bricks = [steel(200), steel(500), { x: 0, y: 0, w: 20, h: 20, color: 'r', hits: 1 }];
  Object.assign(s.balls[0], { x: 300, y: 350, dx: 0, dy: 1 });
  let free = false;
  for (let i = 0; i < 400 && !free; i++) {
    L.step(s, 0.1);
    free = !s.balls[0] || s.balls[0].y > 540 || s.balls[0].y < 190;
  }
  assert.ok(free);
});

test('a bot clears every level; balls never leave the field, tunnel or stall', () => {
  for (let level = 1; level <= L.LEVELS.length * 2; level++) {
    const rng = seeded(level);
    const s = L.createGame(rng);
    L.loadLevel(s, level);
    let t = 0;
    while (s.level === level && t < 900) {
      s.lives = 3;
      const dt = level % 2 ? 1 / 60 : 0.1;
      const low = s.balls.reduce((a, b) => (!a || b.y > a.y ? b : a), null);
      L.step(s, dt, { x: low ? low.x + (rng() - 0.5) * 90 : null, launch: true });
      t += dt;
      for (const b of s.balls) {
        assert.ok(b.x >= L.BALL_R && b.x <= L.WIDTH - L.BALL_R && b.y >= L.BALL_R, 'inside the walls');
        const inside = s.bricks.some(k => b.x > k.x && b.x < k.x + k.w && b.y > k.y && b.y < k.y + k.h);
        assert.ok(!inside, 'not inside a brick');
      }
    }
    assert.equal(s.level, level + 1, `level ${level} cleared in ${Math.round(t)}s`);
  }
});
