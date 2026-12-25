import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from './logic.js';

const run = (s, max = 60, dt = 1 / 60) => {
  let t = 0;
  while (['roll', 'splash', 'sunk'].includes(s.phase) && t < max) {
    L.step(s, dt);
    t += dt;
  }
  return t;
};
const onHole = i => {
  const s = L.createRound();
  L.teeUp(s, i);
  return s;
};
const place = (s, x, y) => {
  Object.assign(s.ball, { x, y, vx: 0, vy: 0 });
  s.last = { x, y };
};
function inside(points, x, y) {
  let odd = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  });
  return odd;
}
const wallGap = (hole, x, y) =>
  Math.min(...L.segments(L.HOLES[hole]).map(seg => Math.hypot(L.closest(seg, x, y).x - x, L.closest(seg, x, y).y - y)));

test('nine holes; tee and cup are on clear grass', () => {
  assert.equal(L.HOLES.length, 9);
  L.HOLES.forEach((h, i) => {
    for (const [x, y] of [h.tee, h.cup]) {
      assert.ok(inside(h.outline, x, y), h.name);
      assert.ok(wallGap(i, x, y) > L.CUP_R + L.WALL, h.name);
      assert.ok(![...(h.water ?? []), ...(h.sand ?? [])].some(e => L.inEllipse(e, x, y)), h.name);
    }
  });
});

test('moving bars always leave the ball room, so it cannot be squeezed through a wall', () => {
  L.HOLES.forEach((h, i) => {
    for (const m of h.movers ?? []) {
      for (let t = 0; t < 12; t += 0.02) {
        for (const [x, y] of L.moverAt(m, t)) assert.ok(wallGap(i, x, y) - L.WALL - L.BAR >= L.BALL_R * 2, `${h.name} at ${t}`);
      }
    }
  });
});

test('slopes are weaker than the grass, so a ball at rest stays at rest', () => {
  for (const i of [4, 8]) {
    const z = L.HOLES[i].slopes[0];
    const s = onHole(i);
    place(s, z.x + z.w / 2 - 20, z.y + 40);
    L.putt(s, 0, 0.001);
    run(s);
    const { x, y } = s.ball;
    for (let k = 0; k < 30; k++) L.step(s, 0.1);
    assert.deepEqual([s.ball.x, s.ball.y, s.phase], [x, y, 'aim']);
  }
});

// Known good rounds, found by search. If a hole or the physics changes, find new ones.
const SOLUTIONS = [
  [[4.0841, 0.9]],
  [[4.6077, 1], [0.6283, 0.5]],
  [[4.0317, 1]],
  [[4.3459, 1]],
  [[3.8746, 1], [0, 0.7]],
  [[4.7124, 0.9]],
  [[5.9167, 1], [5.7596, 1], [0, 1]],
  [[5.1313, 1]],
  [[4.5029, 1], [1.5184, 0.8], [5.236, 1]]
];

test('every hole can be finished within par', () => {
  SOLUTIONS.forEach((shots, i) => {
    const s = onHole(i);
    for (const [angle, power] of shots) {
      assert.ok(L.putt(s, angle, power), `hole ${i + 1}`);
      run(s);
    }
    assert.equal(s.phase, 'card', `hole ${i + 1}`);
    assert.equal(s.scores[0], shots.length);
    assert.ok(shots.length <= L.HOLES[i].par);
  });
  assert.equal(SOLUTIONS.length, 9);
});

test('from any putt the ball stays on the course and comes to rest', () => {
  L.HOLES.forEach((h, i) => {
    for (let k = 0; k < 90; k++) {
      const s = onHole(i);
      for (let n = 0; n < 4 && s.phase === 'aim'; n++) {
        for (let w = 0; w < (k * 7) % 5; w++) L.step(s, 0.1); // bars move on while the player aims
        L.putt(s, k * 0.7 + n * 1.9, 0.4 + ((k + n) % 4) * 0.2);
        let t = 0;
        while (s.phase === 'roll' && t < 30) {
          const dt = k % 2 ? 0.1 : 1 / 60;
          L.step(s, dt);
          t += dt;
          assert.ok(inside(h.outline, s.ball.x, s.ball.y), `${h.name}: still inside`);
          assert.ok(wallGap(i, s.ball.x, s.ball.y) > L.WALL + L.BALL_R - 3, `${h.name}: not in a wall`);
        }
        assert.notEqual(s.phase, 'roll', `${h.name}: at rest`);
        run(s);
      }
    }
  });
});

test('a fast ball rolls over the cup, a gentle one drops', () => {
  const s = onHole(0);
  place(s, 300, 250);
  L.putt(s, -Math.PI / 2, 0.35);
  run(s);
  assert.equal(s.phase, 'card');
  assert.deepEqual(s.scores, [1]);

  const fast = onHole(0);
  place(fast, 300, 250);
  L.putt(fast, -Math.PI / 2, 1);
  while (fast.ball.vy < 0) L.step(fast, 1 / 240);
  assert.equal(fast.phase, 'roll');
  assert.ok(fast.ball.y < 100, 'it reached the back wall');
});

test('water costs a stroke and returns the ball to where it was hit from', () => {
  const s = onHole(3);
  place(s, 300, 640);
  L.putt(s, -Math.PI / 2, 0.6);
  run(s);
  assert.equal(s.phase, 'aim');
  assert.equal(s.strokes, 2);
  assert.deepEqual([s.ball.x, s.ball.y], [300, 640]);
});

test('sand stops the ball sooner', () => {
  const roll = (hole, x) => {
    const s = onHole(hole);
    place(s, x, 420);
    L.putt(s, -Math.PI / 2, 0.45);
    run(s);
    return 420 - s.ball.y;
  };
  assert.ok(roll(2, 150) < roll(0, 260) - 50);
});

test('a hole ends at ten strokes, even when the last one lands in the water', () => {
  const s = onHole(0);
  for (let i = 0; i < L.MAX_STROKES; i++) {
    assert.equal(s.phase, 'aim');
    L.putt(s, Math.PI / 2, 0.05);
    run(s);
  }
  assert.equal(s.phase, 'card');
  assert.deepEqual(s.scores, [10]);

  const wet = onHole(3);
  wet.strokes = 9;
  place(wet, 300, 640);
  L.putt(wet, -Math.PI / 2, 0.6);
  run(wet);
  assert.equal(wet.phase, 'card');
  assert.deepEqual(wet.scores, [10]);
});

test('a bar pushes a resting ball without costing a stroke', () => {
  const s = onHole(7);
  place(s, 300, 350);
  for (let i = 0; i < 60; i++) L.step(s, 0.1);
  assert.notDeepEqual([s.ball.x, s.ball.y], [300, 350]);
  assert.equal(s.strokes, 0);
  assert.equal(s.phase, 'aim');
});

test('putts only count when the ball is at rest; a round is the sum of nine holes', () => {
  const s = L.createRound();
  assert.equal(L.putt(s, 0, 0), false);
  assert.equal(L.putt(s, 0, 0.5), true);
  assert.equal(L.putt(s, 0, 0.5), false);
  for (let i = 0; i < 9; i++) {
    L.teeUp(s, i);
    const [x, y] = L.HOLES[i].cup;
    place(s, x, y);
    L.putt(s, 0, 0.01);
    run(s);
    assert.equal(s.phase, 'card');
    L.nextHole(s);
  }
  assert.equal(s.phase, 'done');
  assert.equal(L.total(s), 9);
  assert.equal(L.parOf(), L.HOLES.reduce((n, h) => n + h.par, 0));
});
