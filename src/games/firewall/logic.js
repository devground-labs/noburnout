// Firewall rules: a tower defence simulation. Pure: no DOM and no randomness.
// Distances are in tiles and times in seconds. The middle of tile (c, r) is (c + 0.5, r + 0.5).

export const COLS = 8;
export const ROWS = 9;
export const STEP = 1 / 60;
export const LIVES = 20;
export const CREDITS = 160;
export const MAX_LEVEL = 3;
export const REST = 12; // seconds before the next wave comes by itself

export const TOWERS = {
  zapper: { name: 'Zapper', cost: 50, range: 1.9, reload: 0.3, damage: 7, tip: 'Fast, but weak against tanks and bosses' },
  blaster: { name: 'Blaster', cost: 80, range: 2.1, reload: 1.3, damage: 20, splash: 0.95, pierce: true, tip: 'Splash damage for tight groups' },
  freezer: { name: 'Freezer', cost: 60, range: 1.7, reload: 0.9, damage: 2, slow: 0.35, tip: 'Slows everything near it' },
  sniper: { name: 'Sniper', cost: 110, range: 4.2, reload: 1.7, damage: 55, pierce: true, tip: 'Long range, picks the strongest target' }
};
export const TOWER_KINDS = Object.keys(TOWERS);

const DAMAGE_BY_LEVEL = [1, 1.8, 3.2];
const UPGRADE_COST = [0.8, 1.5]; // of the price
const SLOW_BY_LEVEL = [0, 0.12, 0.22];
const SLOW_TIME = 1.4;

/** hp is multiplied by the wave's strength. `armour` is the share of damage that shots without pierce lose. */
export const ENEMIES = {
  virus: { name: 'Virus', plural: 'Viruses', hp: 24, speed: 1.35, reward: 4, bite: 1, size: 0.27, gap: 0.8 },
  runner: { name: 'Runner', plural: 'Runners', hp: 17, speed: 2.4, reward: 4, bite: 1, size: 0.23, gap: 0.6 },
  tank: { name: 'Tank', plural: 'Tanks', hp: 75, speed: 0.95, reward: 9, bite: 2, size: 0.34, gap: 1.5, armour: 0.5 },
  swarm: { name: 'Mite', plural: 'Mites', hp: 9, speed: 1.6, reward: 1, bite: 1, size: 0.17, gap: 0.26 },
  boss: { name: 'Boss', plural: 'Bosses', hp: 360, speed: 0.75, reward: 60, bite: 8, size: 0.46, gap: 5, armour: 0.4 }
};

export const MAPS = {
  Classic: { waves: 20, path: [[1, -1], [1, 2], [4, 2], [4, 0], [6, 0], [6, 4], [1, 4], [1, 7], [3, 7], [3, 6], [6, 6], [6, 8]] },
  Endless: { waves: Infinity, path: [[-1, 1], [2, 1], [2, 6], [0, 6], [0, 8], [4, 8], [4, 1], [7, 1], [7, 4], [6, 4], [6, 8]] }
};

// Ten waves that introduce the kinds one by one, then come back bigger
const WAVES = [
  { virus: 8 },
  { virus: 12 },
  { runner: 10 },
  { virus: 8, swarm: 12 },
  { tank: 5, virus: 4 },
  { swarm: 30 },
  { virus: 10, runner: 10 },
  { tank: 8, swarm: 10 },
  { runner: 14, swarm: 16 },
  { boss: 1, virus: 10 }
];

/** What comes in wave n, counted from 1: [{ kind, count }]. */
export function waveOf(n) {
  const lap = Math.floor((n - 1) / WAVES.length);
  return Object.entries(WAVES[(n - 1) % WAVES.length]).map(([kind, count]) => ({
    kind,
    count: kind === 'boss' ? Math.min(6, lap + 1) : Math.min(60, Math.round(count * (1 + lap * 0.5)))
  }));
}

/** How much tougher enemies are in wave n. */
export const strengthOf = n => (1 + 0.22 * (n - 1) + 0.045 * (n - 1) ** 2) * 1.02 ** Math.max(0, n - 20);

export function towerStats(kind, level) {
  const t = TOWERS[kind];
  return {
    ...t,
    range: t.range + (level - 1) * 0.25,
    damage: t.damage * DAMAGE_BY_LEVEL[level - 1],
    slow: t.slow ? t.slow + SLOW_BY_LEVEL[level - 1] : 0
  };
}

/** Price of the next level, or null at the top. */
export const upgradeCost = tower =>
  tower.level < MAX_LEVEL ? Math.round((TOWERS[tower.kind].cost * UPGRADE_COST[tower.level - 1]) / 5) * 5 : null;

export const sellValue = tower => Math.floor((tower.spent * 7) / 10);

/** Turns the corners of a path into straight runs, its length and the tiles it covers. */
export function makePath(corners) {
  const runs = [];
  const tiles = new Set();
  let length = 0;
  for (let i = 1; i < corners.length; i++) {
    const [c0, r0] = corners[i - 1];
    const [c1, r1] = corners[i];
    const n = Math.abs(c1 - c0) + Math.abs(r1 - r0);
    const dx = Math.sign(c1 - c0);
    const dy = Math.sign(r1 - r0);
    runs.push({ from: length, x: c0 + 0.5, y: r0 + 0.5, dx, dy });
    for (let k = 0; k <= n; k++) tiles.add(`${c0 + dx * k},${r0 + dy * k}`);
    length += n;
  }
  return { corners, runs, tiles, length };
}

export function pointOn(path, d) {
  let run = path.runs[0];
  for (const next of path.runs) {
    if (next.from > d) break;
    run = next;
  }
  return { x: run.x + run.dx * (d - run.from), y: run.y + run.dy * (d - run.from) };
}

/**
 * One round. Call step() at a fixed rate. Things worth showing or hearing are added to `events`,
 * which the caller empties.
 */
export class Defence {
  constructor({ path, waves }) {
    this.path = makePath(path);
    this.waves = waves;
    this.credits = CREDITS;
    this.lives = LIVES;
    this.wave = 0; // the last wave sent
    this.cleared = 0; // waves survived
    this.towers = [];
    this.enemies = [];
    this.shots = [];
    this.spawns = []; // { at, kind } still to come in this wave, by time
    this.waveTime = 0;
    this.rest = 0; // seconds until the next wave comes by itself
    this.over = null; // 'won' | 'lost'
    this.events = [];
  }

  // -------------------------------------------------------------------------
  // Building
  // -------------------------------------------------------------------------
  towerAt(c, r) {
    return this.towers.find(t => t.c === c && t.r === r) ?? null;
  }

  isFree(c, r) {
    return c >= 0 && r >= 0 && c < COLS && r < ROWS && !this.path.tiles.has(`${c},${r}`) && !this.towerAt(c, r);
  }

  build(kind, c, r) {
    const { cost } = TOWERS[kind];
    if (this.over || cost > this.credits || !this.isFree(c, r)) return null;
    this.credits -= cost;
    const tower = { kind, c, r, x: c + 0.5, y: r + 0.5, level: 1, spent: cost, wait: 0, angle: -Math.PI / 2 };
    this.towers.push(tower);
    return tower;
  }

  upgrade(tower) {
    const cost = upgradeCost(tower);
    if (this.over || cost === null || cost > this.credits) return false;
    this.credits -= cost;
    tower.spent += cost;
    tower.level++;
    return true;
  }

  sell(tower) {
    const i = this.towers.indexOf(tower);
    if (this.over || i < 0) return 0;
    this.towers.splice(i, 1);
    const value = sellValue(tower);
    this.credits += value;
    return value;
  }

  // -------------------------------------------------------------------------
  // Waves
  // -------------------------------------------------------------------------
  /** A wave can be sent once the one before has fully come in. */
  get canCall() {
    return !this.over && !this.spawns.length && this.wave < this.waves;
  }

  /** Credits for sending the next wave now instead of waiting. */
  get callBonus() {
    return this.wave ? Math.ceil(this.rest) * 2 : 0;
  }

  callWave() {
    if (!this.canCall) return false;
    this.credits += this.callBonus;
    this.wave++;
    this.waveTime = 0;
    this.rest = REST;
    waveOf(this.wave).forEach(({ kind, count }, group) => {
      for (let i = 0; i < count; i++) this.spawns.push({ at: 0.3 + group * 2 + i * ENEMIES[kind].gap, kind });
    });
    this.spawns.sort((a, b) => a.at - b.at);
    this.events.push({ type: 'wave', wave: this.wave, boss: this.spawns.some(s => s.kind === 'boss') });
    return true;
  }

  // -------------------------------------------------------------------------
  // Simulation
  // -------------------------------------------------------------------------
  step(dt = STEP) {
    if (this.over) return;
    this._spawn(dt);
    this._moveEnemies(dt);
    if (this.over) return;
    for (const tower of this.towers) this._runTower(tower, dt);
    this._moveShots(dt);
    this.enemies = this.enemies.filter(e => e.hp > 0);
    this._countCleared();
    // The countdown only runs while the path is clear, so nobody is rushed
    if (this.wave && this.canCall && !this.enemies.length) {
      this.rest = Math.max(0, this.rest - dt);
      if (!this.rest) this.callWave();
    }
  }

  _spawn(dt) {
    this.waveTime += dt;
    while (this.spawns.length && this.spawns[0].at <= this.waveTime) {
      const { kind } = this.spawns.shift();
      const hp = ENEMIES[kind].hp * strengthOf(this.wave);
      this.enemies.push({ kind, wave: this.wave, d: 0, ...pointOn(this.path, 0), hp, maxHp: hp, slow: 0, slowFor: 0 });
    }
  }

  _moveEnemies(dt) {
    for (const e of this.enemies) {
      e.slowFor -= dt;
      if (e.slowFor <= 0) e.slow = 0;
      e.d += ENEMIES[e.kind].speed * (1 - e.slow) * dt;
      Object.assign(e, pointOn(this.path, e.d));
      if (e.d < this.path.length) continue;
      e.hp = 0;
      this.lives = Math.max(0, this.lives - ENEMIES[e.kind].bite);
      this.events.push({ type: 'leak', x: e.x, y: e.y, kind: e.kind });
      if (!this.lives) {
        this.over = 'lost';
        return;
      }
    }
    this.enemies = this.enemies.filter(e => e.hp > 0);
  }

  _runTower(tower, dt) {
    tower.wait -= dt;
    if (tower.wait > 0) return;
    const stats = towerStats(tower.kind, tower.level);
    const near = this.enemies.filter(e => e.hp > 0 && Math.hypot(e.x - tower.x, e.y - tower.y) <= stats.range);
    if (!near.length) {
      tower.wait = 0;
      return;
    }
    tower.wait += stats.reload; // keeps the rate exact whatever the step
    if (tower.kind === 'freezer') {
      for (const e of near) {
        const slow = e.kind === 'boss' ? stats.slow / 2 : stats.slow;
        if (slow >= e.slow) {
          e.slow = slow;
          e.slowFor = SLOW_TIME;
        }
        this._hurt(e, stats);
      }
      this.events.push({ type: 'freeze', x: tower.x, y: tower.y, range: stats.range });
      return;
    }
    // The furthest along the path, except that a sniper picks the strongest
    const rank = tower.kind === 'sniper' ? e => e.hp : e => e.d;
    const target = near.reduce((a, b) => (rank(b) > rank(a) ? b : a));
    tower.angle = Math.atan2(target.y - tower.y, target.x - tower.x);
    this.events.push({ type: 'fire', kind: tower.kind, x: tower.x, y: tower.y, tx: target.x, ty: target.y });
    if (tower.kind === 'sniper') this._hurt(target, stats);
    else this.shots.push({ kind: tower.kind, x: tower.x, y: tower.y, tx: target.x, ty: target.y, target, stats });
  }

  _moveShots(dt) {
    this.shots = this.shots.filter(s => {
      if (s.target.hp > 0) {
        s.tx = s.target.x;
        s.ty = s.target.y;
      } else if (s.kind === 'zapper') return false;
      const dx = s.tx - s.x;
      const dy = s.ty - s.y;
      const left = Math.hypot(dx, dy);
      const move = (s.kind === 'zapper' ? 14 : 8) * dt;
      if (left > move) {
        s.x += (dx / left) * move;
        s.y += (dy / left) * move;
        return true;
      }
      if (s.stats.splash) {
        this.events.push({ type: 'boom', x: s.tx, y: s.ty, range: s.stats.splash });
        for (const e of this.enemies) {
          if (e.hp > 0 && Math.hypot(e.x - s.tx, e.y - s.ty) <= s.stats.splash) this._hurt(e, s.stats);
        }
      } else this._hurt(s.target, s.stats);
      return false;
    });
  }

  _hurt(enemy, { damage, pierce }) {
    const { armour = 0, reward } = ENEMIES[enemy.kind];
    enemy.hp -= pierce ? damage : damage * (1 - armour);
    if (enemy.hp > 0) return;
    this.credits += reward;
    this.events.push({ type: 'kill', x: enemy.x, y: enemy.y, kind: enemy.kind, reward });
  }

  _countCleared() {
    let oldest = this.spawns.length ? this.wave : this.wave + 1;
    for (const e of this.enemies) oldest = Math.min(oldest, e.wave);
    while (this.cleared < oldest - 1) {
      this.cleared++;
      const bonus = 12 + this.cleared * 2;
      this.credits += bonus;
      this.events.push({ type: 'clear', wave: this.cleared, bonus });
      if (this.cleared >= this.waves) this.over = 'won';
    }
  }
}
