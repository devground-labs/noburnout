// Loop Snake rules. No DOM; randomness comes from the rng passed to createSnake().

export const COLS = 15;
export const ROWS = 20;
export const DIRECTIONS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
const START_LENGTH = 3;
export const BONUS_EVERY = 5; // fruits
export const BONUS_STEPS = 45;
export const FOOD_POINTS = 10;
export const WIN_POINTS = 1000;

const same = (a, b) => a.x === b.x && a.y === b.y;

export function createSnake({ cols = COLS, rows = ROWS, wrap = false, rng = Math.random } = {}) {
  const s = { cols, rows, wrap, rng, queue: [], started: false, status: 'play', score: 0, eaten: 0, bonus: null };
  layOut(s, 'right');
  // The first fruit keeps its distance, so the snake can start in any direction
  s.food = pick(s, freeCells(s).filter(c => Math.abs(c.x - s.body[0].x) + Math.abs(c.y - s.body[0].y) > START_LENGTH));
  return s;
}

/** Puts the starting snake in the middle, facing dir. */
function layOut(s, dir) {
  const { x, y } = DIRECTIONS[dir];
  const cx = Math.floor(s.cols / 2);
  const cy = Math.floor(s.rows / 2);
  s.dir = dir;
  s.body = Array.from({ length: START_LENGTH }, (_, i) => ({ x: cx - x * i, y: cy - y * i }));
  s.tail = s.body.at(-1); // where the tail was one step ago
}

/** Queues a turn (at most two). Returns whether it counts. The first one starts the round. */
export function turn(s, dir) {
  if (s.status !== 'play') return false;
  if (!s.started) {
    layOut(s, dir);
    s.started = true;
    return true;
  }
  const last = s.queue.at(-1) ?? s.dir;
  if (dir === last || dir === OPPOSITE[last] || s.queue.length >= 2) return false;
  s.queue.push(dir);
  return true;
}

function nextHead(s, dir) {
  const d = DIRECTIONS[dir];
  const x = s.body[0].x + d.x;
  const y = s.body[0].y + d.y;
  return s.wrap ? { x: (x + s.cols) % s.cols, y: (y + s.rows) % s.rows } : { x, y };
}

function hits(s, head) {
  if (head.x < 0 || head.y < 0 || head.x >= s.cols || head.y >= s.rows) return true;
  // The tail moves out of its cell in the same step, and fruit is never under it
  return s.body.slice(0, -1).some(c => same(c, head));
}

/** Whether the next step would end the round. */
export const inDanger = s => hits(s, nextHead(s, s.queue[0] ?? s.dir));

/** Moves one cell. Returns 'move', 'food', 'bonus', 'win' or 'dead'. */
export function advance(s) {
  if (s.status !== 'play') return s.status;
  s.dir = s.queue.shift() ?? s.dir;
  const head = nextHead(s, s.dir);
  if (hits(s, head)) return (s.status = 'dead');

  if (s.bonus && --s.bonus.left <= 0) s.bonus = null;
  const ate = same(head, s.food);
  s.tail = s.body.at(-1);
  s.body.unshift(head);
  if (!ate) s.body.pop();

  if (s.bonus && same(head, s.bonus)) {
    s.lastPoints = bonusPoints(s.bonus);
    s.score += s.lastPoints;
    s.bonus = null;
    return 'bonus';
  }
  if (!ate) return 'move';

  s.eaten++;
  s.lastPoints = FOOD_POINTS;
  s.score += FOOD_POINTS;
  if (s.body.length === s.cols * s.rows) {
    s.food = null;
    s.score += WIN_POINTS;
    return (s.status = 'win');
  }
  let free = freeCells(s);
  if (!free.length) {
    s.bonus = null; // the fruit needs the last cell
    free = freeCells(s);
  }
  s.food = pick(s, free);
  if (s.eaten % BONUS_EVERY === 0 && !s.bonus) {
    const spot = pick(s, freeCells(s));
    if (spot) s.bonus = { ...spot, left: BONUS_STEPS };
  }
  return 'food';
}

/** 50 points at first, 10 at the end. */
export const bonusPoints = b => 10 * Math.max(1, Math.ceil((5 * b.left) / BONUS_STEPS));

/** Seconds per step: from 0.18 down to 0.08 after about 55 fruits. */
export const stepTime = s => Math.max(0.08, 0.18 * 0.985 ** s.eaten);

function freeCells(s) {
  const taken = new Set([...s.body, s.food, s.bonus].filter(Boolean).map(c => c.y * s.cols + c.x));
  const free = [];
  for (let i = 0; i < s.cols * s.rows; i++) if (!taken.has(i)) free.push({ x: i % s.cols, y: Math.floor(i / s.cols) });
  return free;
}

const pick = (s, cells) => cells[Math.floor(s.rng() * cells.length)] ?? null;

/** The step from cell a to its neighbour b, the short way round when the edges wrap. */
export function delta(a, b) {
  let x = b.x - a.x;
  let y = b.y - a.y;
  if (Math.abs(x) > 1) x = -Math.sign(x);
  if (Math.abs(y) > 1) y = -Math.sign(y);
  return { x, y };
}
