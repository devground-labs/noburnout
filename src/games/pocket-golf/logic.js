// Pocket Golf rules and physics. No DOM and no randomness: the same putts always give the same round.
import { HOLES } from './holes.js';

export { HOLES };
export const BALL_R = 11;
export const CUP_R = 20;
export const WALL = 8; // half the thickness of a wall
export const BAR = 11; // half the thickness of a moving bar
export const MAX_STROKES = 10;
export const MAX_SPEED = 1000;
const STEP = 1 / 240; // the ball moves at most about 4 units a step, so it cannot skip a wall
const BOUNCE = 0.78;
const DRAG = 0.5;
const GRASS = 230; // rolling friction, stronger than any slope, so the ball always stops
const SAND = 950;
const CUP_SPEED = 380; // a faster ball rolls over the cup
const TIRED = 9; // seconds after which a roll is slowed down more and more
const LONGEST = 16; // and when it ends for sure
const SPLASH_TIME = 0.9;
export const SUNK_TIME = 1.1;

const pairs = (pts, closed) => pts.slice(closed ? 0 : 1).map((p, i) => (closed ? [p, pts[(i + 1) % pts.length]] : [pts[i], p]));

/** Every fixed wall of a hole, as segments [a, b]. */
export const segments = h => [
  ...pairs(h.outline, true),
  ...(h.walls ?? []).flatMap(w => pairs(w, false)),
  ...(h.blocks ?? []).flatMap(b => pairs(b, true))
];

const SEGMENTS = HOLES.map(segments);

/** Where a moving bar is at time t, as a segment. */
export function moverAt(m, t) {
  let [x, y] = m.center ?? m.from;
  let a = m.angle ?? 0;
  if (m.spin) a += m.spin * t;
  else {
    const k = 0.5 - 0.5 * Math.cos((t * Math.PI * 2) / m.period);
    x += (m.to[0] - m.from[0]) * k;
    y += (m.to[1] - m.from[1]) * k;
  }
  const dx = (Math.cos(a) * m.len) / 2;
  const dy = (Math.sin(a) * m.len) / 2;
  return [[x - dx, y - dy], [x + dx, y + dy]];
}

export const inEllipse = ([cx, cy, rx, ry], x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;

/** Closest point of segment ab, as { x, y, u } with u from 0 at a to 1 at b. */
export function closest([a, b], x, y) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return { x: a[0] + dx * u, y: a[1] + dy * u, u };
}

export function createRound() {
  const s = { hole: 0, scores: [], clock: 0, acc: 0, events: [] };
  teeUp(s, 0);
  return s;
}

/**
 * Phases: 'aim' (at rest), 'roll', 'splash' (in the water), 'sunk' (in the cup, or out of strokes),
 * 'card' (waiting for nextHole), 'done'.
 */
export function teeUp(s, hole) {
  const [x, y] = HOLES[hole].tee;
  Object.assign(s, { hole, strokes: 0, phase: 'aim', wait: 0, clock: 0, last: { x, y }, ball: { x, y, vx: 0, vy: 0 }, rolling: 0 });
}

/** Hits the ball. power is 0 to 1. */
export function putt(s, angle, power) {
  if (s.phase !== 'aim' || !(power > 0)) return false;
  const v = Math.min(1, power) * MAX_SPEED;
  s.last = { x: s.ball.x, y: s.ball.y };
  s.ball.vx = Math.cos(angle) * v;
  s.ball.vy = Math.sin(angle) * v;
  s.strokes++;
  s.phase = 'roll';
  s.rolling = 0;
  return true;
}

/** Advances time and returns what happened: bounce, splash, sunk, limit, rest, card. */
export function step(s, dt) {
  s.events = [];
  s.acc += dt;
  while (s.acc >= STEP) {
    s.acc -= STEP;
    substep(s);
  }
  return s.events;
}

function substep(s) {
  s.clock += STEP;
  if (s.phase === 'aim' || s.phase === 'roll') moveBall(s);
  else if (s.phase === 'splash' && (s.wait -= STEP) <= 0) {
    Object.assign(s.ball, s.last, { vx: 0, vy: 0 });
    settle(s);
  } else if (s.phase === 'sunk' && (s.wait -= STEP) <= 0) {
    s.scores.push(Math.min(s.strokes, MAX_STROKES));
    s.phase = 'card';
    s.events.push({ type: 'card' });
  }
}

/** The ball is at rest: aim again, or move on when the strokes are used up. */
function settle(s) {
  s.ball.vx = s.ball.vy = 0;
  if (s.strokes >= MAX_STROKES) {
    s.phase = 'sunk';
    s.wait = SUNK_TIME;
    s.events.push({ type: 'limit' });
  } else {
    s.phase = 'aim';
    s.events.push({ type: 'rest' });
  }
}

/** Goes to the next hole. After the last one the round is done. */
export function nextHole(s) {
  if (s.phase !== 'card') return;
  if (s.hole === HOLES.length - 1) s.phase = 'done';
  else teeUp(s, s.hole + 1);
}

export const total = s => s.scores.reduce((a, b) => a + b, 0);
export const parOf = (holes = HOLES.length) => HOLES.slice(0, holes).reduce((n, h) => n + h.par, 0);

// ---------------------------------------------------------------------------
// Physics
// ---------------------------------------------------------------------------
function moveBall(s) {
  const h = HOLES[s.hole];
  const b = s.ball;
  if (s.phase === 'roll') {
    s.rolling += STEP;
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    for (const seg of SEGMENTS[s.hole]) collide(s, seg, WALL);
  }
  for (const m of h.movers ?? []) {
    const now = moverAt(m, s.clock);
    if (!collide(s, now, BAR, moverAt(m, s.clock - STEP))) continue;
    if (s.phase === 'aim') {
      s.phase = 'roll'; // a bar pushed the resting ball: no stroke
      s.rolling = 0;
    }
  }
  if (s.phase === 'aim') return;

  if (h.water?.some(e => inEllipse(e, b.x, b.y))) {
    s.strokes++;
    s.phase = 'splash';
    s.wait = SPLASH_TIME;
    s.events.push({ type: 'splash', x: b.x, y: b.y });
    return;
  }

  for (const z of h.slopes ?? []) {
    if (b.x < z.x || b.x > z.x + z.w || b.y < z.y || b.y > z.y + z.h) continue;
    b.vx += z.ax * STEP;
    b.vy += z.ay * STEP;
  }
  const speed = Math.hypot(b.vx, b.vy);
  const overCup = Math.hypot(b.x - h.cup[0], b.y - h.cup[1]) < CUP_R;
  if (overCup && speed < CUP_SPEED) {
    b.vx = b.vy = 0;
    s.phase = 'sunk';
    s.wait = SUNK_TIME;
    s.events.push({ type: 'sunk' });
    return;
  }
  const sandy = overCup || h.sand?.some(e => inEllipse(e, b.x, b.y));
  const tired = 1 + Math.max(0, s.rolling - TIRED);
  const slower = speed - ((sandy ? SAND : GRASS) + speed * DRAG) * tired * STEP;
  if (slower <= 0 || s.rolling > LONGEST) {
    settle(s);
    return;
  }
  b.vx *= slower / speed;
  b.vy *= slower / speed;
}

/** Pushes the ball out of a bar and bounces it. before = the bar one step ago, if it moves. */
function collide(s, seg, half, before = seg) {
  const b = s.ball;
  const c = closest(seg, b.x, b.y);
  let nx = b.x - c.x;
  let ny = b.y - c.y;
  const d = Math.hypot(nx, ny);
  const reach = BALL_R + half;
  if (d >= reach) return false;
  if (d < 1e-6) {
    nx = -(seg[1][1] - seg[0][1]);
    ny = seg[1][0] - seg[0][0];
    const n = Math.hypot(nx, ny);
    nx /= n;
    ny /= n;
  } else {
    nx /= d;
    ny /= d;
  }
  b.x = c.x + nx * reach;
  b.y = c.y + ny * reach;
  // Velocity of the bar at the point of contact
  const at = i => seg[0][i] - before[0][i] + (seg[1][i] - before[1][i] - (seg[0][i] - before[0][i])) * c.u;
  const mx = at(0) / STEP;
  const my = at(1) / STEP;
  const into = (b.vx - mx) * nx + (b.vy - my) * ny;
  if (into >= 0) return true;
  b.vx -= (1 + BOUNCE) * into * nx;
  b.vy -= (1 + BOUNCE) * into * ny;
  if (into < -25) s.events.push({ type: 'bounce', x: c.x, y: c.y, force: -into / MAX_SPEED });
  return true;
}
