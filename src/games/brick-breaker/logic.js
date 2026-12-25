// Brick Breaker rules. No DOM; randomness comes from the rng passed to createGame().

export const WIDTH = 600;
export const HEIGHT = 880;
export const COLS = 10;
export const BRICK_W = 58;
export const BRICK_H = 30;
export const LEFT = 10;
export const TOP = 70;
const GAP = 1.5; // half of the space between bricks

export const BALL_R = 10;
export const PADDLE_Y = 790;
export const PADDLE_H = 20;
export const PADDLE_W = 112;
export const WIDE_W = 172;
const PADDLE_SPEED = 720;
const MAX_BOUNCE = (62 * Math.PI) / 180; // from vertical, at the very edge of the paddle
export const MIN_DY = 0.25; // a ball never travels flatter than this

export const START_LIVES = 3;
export const MAX_LIVES = 5;
const MAX_BALLS = 8;
const STEP = 1 / 240;
const CLEAR_TIME = 1.5;
const DROP_CHANCE = 0.17;
const DROP_SPEED = 165;
const BOLT_SPEED = 900;
const BOLT_EVERY = 0.38;
const MERCY = 22; // seconds without touching a brick before a free laser drops

export const POWERS = {
  wide: { weight: 3, time: 16 },
  multi: { weight: 3 },
  slow: { weight: 2, time: 10 },
  laser: { weight: 3, time: 7 },
  life: { weight: 1 }
};

// Lowercase: one hit. Uppercase: two hits. #: steel. The letter picks the colour.
export const LEVELS = [
  {
    name: 'Warm Up',
    rows: ['..........', '.rrrrrrrr.', '.oooooooo.', '.yyyyyyyy.', '.gggggggg.', '.bbbbbbbb.']
  },
  {
    name: 'Checkers',
    rows: ['r.r.r.r.r.', '.o.o.o.o.o', 'y.y.y.y.y.', '.g.g.g.g.g', 'b.b.b.b.b.', '.p.p.p.p.p', 'R.R.R.R.R.']
  },
  {
    name: 'Pyramid',
    rows: ['....YY....', '....oo....', '...oooo...', '...rrrr...', '..rrrrrr..', '..pppppp..', '.pppppppp.', '.BBB..BBB.']
  },
  {
    name: 'Smile',
    rows: ['..yyyyyy..', '.yyyyyyyy.', 'yybbyybbyy', 'yyBByyBByy', 'yyyyyyyyyy', 'yryyyyyyry', 'yyrrrrrryy', '.yyyyyyyy.', '..yyyyyy..']
  },
  {
    name: 'Space Bug',
    rows: ['..g....g..', '...g..g...', '..gggggg..', '.ggRggRgg.', 'gggggggggg', 'g.gggggg.g', 'g.g....g.g', '...GG.GG..']
  },
  {
    name: 'Fortress',
    rows: ['pppppppppp', 'pBBBBBBBBp', 'pBooooooBp', 'pBoYYYYoBp', '.b.oooo.b.', '..........', '##..##..##']
  },
  {
    name: 'Big Heart',
    rows: ['.rrr..rrr.', 'rRRRrrRRRr', 'rRpppppprr', 'rrpppppprr', '.rrpppprr.', '..rrpprr..', '...rrrr...', '....RR....', '#........#']
  },
  {
    name: 'Organ Pipes',
    rows: ['r.o.yy.o.r', 'r.o.yy.o.r', 'r.o.yy.o.r', 'R.O.YY.O.R', 'g.b.pp.b.g', 'g.b.pp.b.g', 'g.b.pp.b.g', 'G.B.##.B.G']
  },
  {
    name: 'Diamond Mine',
    rows: ['#...bb...#', '...bBBb...', '..bBggBb..', '.bBgYYgBb.', '.bBgYYgBb.', '..bBggBb..', '...bBBb...', '....bb....', '.##....##.']
  },
  {
    name: 'The Castle',
    rows: ['R.R.RR.R.R', 'RRRRRRRRRR', 'oo#oooo#oo', 'ooYooooYoo', 'ooooPPoooo', 'BBBPPPPBBB', 'bbbP..Pbbb', 'bbbp..pbbb', '#........#']
  }
];

export const levelInfo = level => LEVELS[(level - 1) % LEVELS.length];
export const baseSpeed = level => Math.min(680, 400 + 20 * (level - 1));

export function buildBricks(level) {
  const bricks = [];
  levelInfo(level).rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === '.') return;
      const steel = ch === '#';
      const color = ch.toLowerCase();
      bricks.push({
        x: LEFT + c * BRICK_W + GAP,
        y: TOP + r * BRICK_H + GAP,
        w: BRICK_W - GAP * 2,
        h: BRICK_H - GAP * 2,
        color,
        steel,
        tough: !steel && ch !== color,
        hits: steel ? Infinity : ch === color ? 1 : 2
      });
    });
  });
  return bricks;
}

export function createGame(rng = Math.random) {
  const s = {
    rng,
    score: 0,
    lives: START_LIVES,
    level: 1,
    paddle: { x: WIDTH / 2, w: PADDLE_W },
    drops: [],
    bolts: [],
    powers: { wide: 0, slow: 0, laser: 0 },
    events: [],
    acc: 0
  };
  loadLevel(s);
  return s;
}

export function loadLevel(s, level = s.level) {
  s.level = level;
  s.bricks = buildBricks(level);
  s.sinceHit = 0;
  serve(s);
}

/** Puts one ball back on the paddle, with no power-ups. */
function serve(s) {
  s.phase = 'serve';
  s.balls = [{ x: s.paddle.x, y: PADDLE_Y - BALL_R, dx: 0, dy: -1, idle: 0 }];
  s.drops = [];
  s.bolts = [];
  s.boltWait = 0;
  s.powers.wide = s.powers.slow = s.powers.laser = 0;
  s.combo = 0;
  s.rally = 0;
}

export function speed(s) {
  return (baseSpeed(s.level) + Math.min(s.rally * 5, 110)) * (s.powers.slow > 0 ? 0.65 : 1);
}

export const remaining = s => s.bricks.reduce((n, b) => n + (b.steel ? 0 : 1), 0);

/**
 * Advances the game. control = { x: where the paddle should go, or null, move: -1 | 0 | 1, launch }.
 * Returns what happened, for sound and effects.
 */
export function step(s, dt, { x = null, move = 0, launch = false } = {}) {
  s.events = [];
  if (x !== null) movePaddle(s, x);
  if (launch && s.phase === 'serve') {
    const a = (s.rng() - 0.5) * 0.7;
    s.balls[0].x = s.paddle.x;
    s.balls[0].dx = Math.sin(a);
    s.balls[0].dy = -Math.cos(a);
    s.phase = 'play';
    s.events.push({ type: 'launch' });
  }
  s.acc += dt;
  while (s.acc >= STEP) {
    s.acc -= STEP;
    substep(s, move);
  }
  return s.events;
}

function movePaddle(s, x) {
  const half = s.paddle.w / 2;
  s.paddle.x = Math.max(half, Math.min(WIDTH - half, x));
}

function substep(s, move) {
  const p = s.paddle;
  const goal = s.powers.wide > 0 ? WIDE_W : PADDLE_W;
  p.w += Math.max(-1.5, Math.min(1.5, goal - p.w));
  movePaddle(s, p.x + move * PADDLE_SPEED * STEP);

  if (s.phase === 'serve') s.balls[0].x = p.x;
  if (s.phase === 'clear') {
    s.clearLeft -= STEP;
    if (s.clearLeft <= 0) loadLevel(s, s.level + 1);
  }
  if (s.phase !== 'play') return;

  for (const k in s.powers) s.powers[k] = Math.max(0, s.powers[k] - STEP);
  s.sinceHit += STEP;
  if (s.sinceHit >= MERCY) {
    s.sinceHit = 0;
    s.drops.push({ kind: 'laser', x: 60 + s.rng() * (WIDTH - 120), y: TOP });
  }

  const dist = speed(s) * STEP;
  for (const b of s.balls) moveBall(s, b, dist);
  moveDrops(s);
  moveBolts(s);
  if (s.phase !== 'play') return; // a hit cleared the level

  s.balls = s.balls.filter(b => b.y < HEIGHT + BALL_R * 2);
  if (!s.balls.length) loseLife(s);
}

function loseLife(s) {
  s.lives--;
  s.events.push({ type: 'lost' });
  serve(s);
  if (s.lives <= 0) {
    s.phase = 'over';
    s.balls = [];
  }
}

// ---------------------------------------------------------------------------
// Ball
// ---------------------------------------------------------------------------
function moveBall(s, b, dist) {
  if (s.phase !== 'play') return;
  b.x += b.dx * dist;
  b.y += b.dy * dist;

  let wall = true;
  if (b.x < BALL_R) {
    b.x = BALL_R;
    b.dx = Math.abs(b.dx);
  } else if (b.x > WIDTH - BALL_R) {
    b.x = WIDTH - BALL_R;
    b.dx = -Math.abs(b.dx);
  } else wall = false;
  if (b.y < BALL_R) {
    b.y = BALL_R;
    b.dy = Math.abs(b.dy);
    wall = true;
  }
  if (wall) s.events.push({ type: 'wall', x: b.x, y: b.y });

  hitPaddle(s, b);
  hitBricks(s, b);
  if (s.phase !== 'play') return;

  // A ball that keeps bouncing between steel and walls gets nudged off its loop
  b.idle += STEP;
  if (b.idle > 5) {
    b.idle = 3;
    turn(b, (s.rng() < 0.5 ? -1 : 1) * (0.2 + s.rng() * 0.3));
  }
  keepSteep(b);
}

function turn(b, a) {
  const { dx, dy } = b;
  b.dx = dx * Math.cos(a) - dy * Math.sin(a);
  b.dy = dx * Math.sin(a) + dy * Math.cos(a);
}

/** Keeps the direction a unit vector that is never close to horizontal. */
export function keepSteep(b) {
  if (Math.abs(b.dy) < MIN_DY) b.dy = b.dy < 0 ? -MIN_DY : MIN_DY;
  b.dx = (b.dx < 0 ? -1 : 1) * Math.sqrt(Math.max(0, 1 - b.dy * b.dy));
}

function hitPaddle(s, b) {
  const p = s.paddle;
  if (b.dy <= 0 || b.y + BALL_R < PADDLE_Y || b.y > PADDLE_Y + PADDLE_H) return;
  if (Math.abs(b.x - p.x) > p.w / 2 + BALL_R * 0.8) return;
  const t = Math.max(-1, Math.min(1, (b.x - p.x) / (p.w / 2)));
  b.dx = Math.sin(t * MAX_BOUNCE);
  b.dy = -Math.cos(t * MAX_BOUNCE);
  b.y = PADDLE_Y - BALL_R;
  b.idle = 0;
  s.combo = 0;
  s.rally++;
  s.events.push({ type: 'paddle', x: b.x, y: PADDLE_Y });
}

function hitBricks(s, b) {
  // Only the deepest contact counts, so a row of bricks acts as one flat face
  let hit = null;
  let best = BALL_R;
  for (const k of s.bricks) {
    const nx = b.x - Math.max(k.x, Math.min(k.x + k.w, b.x));
    const ny = b.y - Math.max(k.y, Math.min(k.y + k.h, b.y));
    const d = Math.hypot(nx, ny);
    if (d < best) {
      best = d;
      hit = { k, nx, ny, d };
    }
  }
  if (!hit) return;
  let { k, nx, ny, d } = hit;
  if (d > 0) {
    nx /= d;
    ny /= d;
  } else {
    // The centre got inside: leave the way it came
    nx = 0;
    ny = b.dy > 0 ? -1 : 1;
    b.y = ny < 0 ? k.y : k.y + k.h;
  }
  b.x += nx * (BALL_R - d);
  b.y += ny * (BALL_R - d);
  const into = b.dx * nx + b.dy * ny;
  if (into >= 0) return;
  b.dx -= 2 * into * nx;
  b.dy -= 2 * into * ny;
  if (!k.steel) b.idle = 0;
  damage(s, k);
}

// ---------------------------------------------------------------------------
// Bricks and power-ups
// ---------------------------------------------------------------------------
export function damage(s, k) {
  const x = k.x + k.w / 2;
  const y = k.y + k.h / 2;
  if (k.steel) {
    s.events.push({ type: 'steel', x, y, brick: k });
    return;
  }
  s.sinceHit = 0;
  if (--k.hits > 0) {
    s.events.push({ type: 'crack', x, y, brick: k });
    return;
  }
  s.bricks.splice(s.bricks.indexOf(k), 1);
  s.combo++;
  const points = (k.tough ? 20 : 10) * Math.min(s.combo, 5);
  s.score += points;
  s.events.push({ type: 'break', x, y, brick: k, points, combo: s.combo });
  if (!remaining(s)) {
    s.score += 100;
    s.phase = 'clear';
    s.clearLeft = CLEAR_TIME;
    s.balls = [];
    s.drops = [];
    s.bolts = [];
    s.events.push({ type: 'clear' });
  } else if (s.rng() < DROP_CHANCE) {
    s.drops.push({ kind: pickPower(s.rng), x, y });
  }
}

export function pickPower(rng) {
  const kinds = Object.entries(POWERS);
  let roll = rng() * kinds.reduce((n, [, p]) => n + p.weight, 0);
  for (const [kind, p] of kinds) if ((roll -= p.weight) < 0) return kind;
  return 'wide';
}

function moveDrops(s) {
  const p = s.paddle;
  s.drops = s.drops.filter(d => {
    d.y += DROP_SPEED * STEP;
    const caught = d.y > PADDLE_Y - 14 && d.y < PADDLE_Y + PADDLE_H + 10 && Math.abs(d.x - p.x) < p.w / 2 + 24;
    if (caught) applyPower(s, d.kind);
    return !caught && d.y < HEIGHT + 30;
  });
}

export function applyPower(s, kind) {
  s.events.push({ type: 'power', kind });
  if (kind in s.powers) s.powers[kind] = POWERS[kind].time;
  else if (kind === 'life') s.lives = Math.min(MAX_LIVES, s.lives + 1);
  else {
    for (const b of [...s.balls]) {
      for (const a of [-0.4, 0.4]) {
        if (s.balls.length >= MAX_BALLS) break;
        const copy = { ...b, idle: 0 };
        turn(copy, a);
        keepSteep(copy);
        s.balls.push(copy);
      }
    }
  }
}

function moveBolts(s) {
  if (s.phase !== 'play') return;
  s.boltWait -= STEP;
  if (s.powers.laser > 0 && s.boltWait <= 0) {
    s.boltWait = BOLT_EVERY;
    for (const side of [-1, 1]) s.bolts.push({ x: s.paddle.x + side * (s.paddle.w / 2 - 12), y: PADDLE_Y - 6 });
    s.events.push({ type: 'laser' });
  }
  for (const bolt of [...s.bolts]) {
    bolt.y -= BOLT_SPEED * STEP;
    const k = s.bricks.find(k => bolt.x > k.x - 2 && bolt.x < k.x + k.w + 2 && bolt.y < k.y + k.h && bolt.y > k.y);
    if (k) damage(s, k);
    if (s.phase !== 'play') return;
    if (k || bolt.y < 0) s.bolts.splice(s.bolts.indexOf(bolt), 1);
  }
}
