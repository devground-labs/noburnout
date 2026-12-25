import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS, CREDITS, Defence, ENEMIES, LIVES, MAPS, MAX_LEVEL, REST, ROWS, TOWERS, TOWER_KINDS,
  makePath, pointOn, sellValue, strengthOf, towerStats, upgradeCost, waveOf
} from './logic.js';

const run = (d, seconds) => {
  for (let i = 0; i < seconds * 60 && !d.over; i++) d.step();
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

/** A straight path along row 4, with lots of money. */
const rich = (waves = 20) => {
  const d = new Defence({ path: [[-1, 4], [7, 4]], waves });
  d.credits = 1e6;
  return d;
};
const addEnemy = (d, kind, at, hp = ENEMIES[kind].hp) => {
  const e = { kind, wave: 1, d: at, ...pointOn(d.path, at), hp, maxHp: hp, slow: 0, slowFor: 0 };
  d.enemies.push(e);
  return e;
};

test('maps run in straight lines, never cross themselves and end on the board', () => {
  for (const { path: corners } of Object.values(MAPS)) {
    for (let i = 1; i < corners.length; i++) {
      assert.ok((corners[i][0] === corners[i - 1][0]) !== (corners[i][1] === corners[i - 1][1]));
    }
    const path = makePath(corners);
    assert.equal(path.tiles.size, path.length + 1, 'no tile is walked twice');
    const [c, r] = corners.at(-1);
    assert.ok(c >= 0 && c < COLS && r >= 0 && r < ROWS);
    assert.deepEqual(pointOn(path, path.length), { x: c + 0.5, y: r + 0.5 });
  }
});

test('a walk along the path never jumps', () => {
  const path = makePath(MAPS.Classic.path);
  let last = pointOn(path, 0);
  assert.deepEqual(last, { x: 1.5, y: -0.5 });
  for (let d = 0.05; d <= path.length; d += 0.05) {
    const p = pointOn(path, d);
    assert.ok(Math.hypot(p.x - last.x, p.y - last.y) < 0.0501);
    last = p;
  }
});

test('towers go on free tiles only and cost credits', () => {
  const d = new Defence(MAPS.Classic);
  assert.equal(d.build('zapper', 1, 1), null, 'on the path');
  assert.equal(d.build('zapper', -1, 0), null);
  assert.equal(d.build('zapper', 0, ROWS), null);
  assert.ok(d.build('sniper', 0, 0));
  assert.equal(d.credits, CREDITS - TOWERS.sniper.cost);
  assert.equal(d.build('zapper', 0, 0), null, 'taken');
  assert.ok(d.build('zapper', 2, 0));
  assert.equal(d.build('zapper', 3, 0), null, 'no credits left');
  assert.equal(d.towers.length, 2);
});

test('two upgrades, each stronger, then no more', () => {
  const d = rich();
  for (const [i, kind] of TOWER_KINDS.entries()) {
    const tower = d.build(kind, i, 0);
    let before = towerStats(kind, 1);
    while (upgradeCost(tower) !== null) {
      const credits = d.credits;
      const cost = upgradeCost(tower);
      assert.equal(d.upgrade(tower), true);
      assert.equal(d.credits, credits - cost);
      const now = towerStats(kind, tower.level);
      assert.ok(now.damage > before.damage && now.range > before.range);
      before = now;
    }
    assert.equal(tower.level, MAX_LEVEL);
    assert.equal(d.upgrade(tower), false);
  }
});

test('selling returns 70% of everything spent, once', () => {
  const d = rich();
  for (const kind of TOWER_KINDS) {
    const before = d.credits;
    const tower = d.build(kind, 0, 0);
    d.upgrade(tower);
    const spent = before - d.credits;
    assert.equal(sellValue(tower), Math.floor((spent * 7) / 10));
    assert.equal(d.sell(tower), sellValue(tower));
    assert.equal(d.sell(tower), 0);
    assert.equal(d.credits, before - spent + sellValue(tower));
    assert.ok(d.isFree(0, 0));
  }
});

test('every wave has enemies, bosses come every ten, and strength only rises', () => {
  for (let n = 1; n <= 80; n++) {
    const wave = waveOf(n);
    assert.ok(wave.length && wave.every(g => ENEMIES[g.kind] && g.count > 0 && g.count <= 60));
    assert.equal(wave.some(g => g.kind === 'boss'), n % 10 === 0);
    assert.ok(strengthOf(n + 1) > strengthOf(n));
  }
  assert.equal(strengthOf(1), 1);
  assert.ok(waveOf(11)[0].count > waveOf(1)[0].count);
});

test('the first wave waits for the player, later ones come by themselves', () => {
  const d = new Defence(MAPS.Classic);
  run(d, 60);
  assert.equal(d.wave, 0);
  assert.equal(d.callBonus, 0);
  assert.equal(d.callWave(), true);
  assert.equal(d.credits, CREDITS);
  assert.equal(d.callWave(), false, 'still coming in');
  d.step();
  d.spawns = [];
  d.step();
  assert.equal(d.cleared, 1);
  run(d, REST - 1);
  assert.equal(d.wave, 1);
  run(d, 1.1);
  assert.equal(d.wave, 2);
});

test('calling early pays, and more the earlier it is', () => {
  const d = rich();
  d.callWave();
  d.spawns = [];
  const slowpoke = addEnemy(d, 'virus', 0);
  run(d, 2);
  assert.equal(d.callBonus, REST * 2, 'the countdown waits while enemies are out');
  slowpoke.hp = 0;
  run(d, 5);
  const bonus = d.callBonus;
  assert.ok(bonus > 0 && bonus < REST * 2);
  const { credits } = d;
  d.callWave();
  assert.equal(d.credits, credits + bonus);
});

test('a wave only counts once its last enemy is gone, even when waves overlap', () => {
  const d = rich();
  d.callWave();
  d.spawns = [];
  const last = addEnemy(d, 'virus', 0);
  d.callWave();
  d.spawns = [];
  d.step();
  assert.equal(d.cleared, 0);
  last.hp = 0;
  d.step();
  assert.equal(d.cleared, 2);
});

test('enemies that reach the server take lives, and the wave you fall in does not count', () => {
  const d = rich();
  d.callWave();
  d.spawns = [];
  addEnemy(d, 'tank', d.path.length - 0.001);
  addEnemy(d, 'virus', 0);
  d.step();
  assert.equal(d.lives, LIVES - ENEMIES.tank.bite);
  assert.equal(d.enemies.length, 1);
  d.lives = 1;
  d.enemies[0].d = d.path.length;
  d.step();
  assert.equal(d.lives, 0);
  assert.equal(d.over, 'lost');
  assert.equal(d.cleared, 0);
  assert.equal(d.build('zapper', 0, 0), null);
  assert.equal(d.callWave(), false);
});

test('surviving the last wave wins', () => {
  const d = rich(2);
  for (let n = 1; n <= 2; n++) {
    assert.equal(d.callWave(), true);
    d.spawns = [];
    d.step();
  }
  assert.equal(d.over, 'won');
  assert.equal(d.cleared, 2);
});

test('zapper: hits the enemy in front, half strength against tanks, not beyond its range', () => {
  const d = rich();
  const back = addEnemy(d, 'virus', 4);
  const front = addEnemy(d, 'virus', 5);
  d.build('zapper', 4, 3);
  run(d, 0.25);
  assert.equal(back.hp, back.maxHp);
  near(front.hp, front.maxHp - TOWERS.zapper.damage);

  const t = rich();
  const tank = addEnemy(t, 'tank', 5);
  const far = addEnemy(t, 'virus', 0);
  t.build('zapper', 4, 3);
  run(t, 0.25);
  near(tank.hp, tank.maxHp - TOWERS.zapper.damage / 2);
  assert.equal(far.hp, far.maxHp);
});

test('blaster: hurts everything in the blast, full strength against tanks', () => {
  const d = rich();
  const group = [addEnemy(d, 'tank', 5), addEnemy(d, 'tank', 4.6), addEnemy(d, 'tank', 5.3)];
  const apart = addEnemy(d, 'tank', 2);
  d.build('blaster', 4, 3);
  run(d, 0.5);
  for (const e of group) near(e.hp, e.maxHp - TOWERS.blaster.damage);
  assert.equal(apart.hp, apart.maxHp);
});

test('freezer: slows a group, bosses half as much, and it wears off', () => {
  const d = rich();
  const virus = addEnemy(d, 'virus', 5);
  const boss = addEnemy(d, 'boss', 5);
  const tower = d.build('freezer', 4, 3);
  d.step();
  near(virus.slow, TOWERS.freezer.slow);
  near(boss.slow, TOWERS.freezer.slow / 2);
  d.sell(tower);
  run(d, 1.5);
  assert.equal(virus.slow, 0);
});

test('sniper: picks the strongest target from far away', () => {
  const d = rich();
  const tank = addEnemy(d, 'tank', 2);
  const virus = addEnemy(d, 'virus', 6);
  d.build('sniper', 4, 3);
  d.step();
  near(tank.hp, tank.maxHp - TOWERS.sniper.damage);
  assert.equal(virus.hp, virus.maxHp);
});

test('a kill pays once, even with many shots in the air', () => {
  const d = rich();
  addEnemy(d, 'virus', 5, 1);
  for (let c = 3; c < 7; c++) d.build('zapper', c, 3);
  d.build('sniper', 5, 5);
  const { credits } = d;
  run(d, 1);
  assert.equal(d.enemies.length, 0);
  assert.equal(d.credits, credits + ENEMIES.virus.reward);
  assert.equal(d.shots.length, 0);
});

test('Classic can be won with sensible play, and lost by doing nothing', () => {
  const idle = new Defence(MAPS.Classic);
  idle.callWave();
  run(idle, 600);
  assert.equal(idle.over, 'lost');

  const d = new Defence(MAPS.Classic);
  const mix = ['zapper', 'blaster', 'zapper', 'freezer', 'sniper', 'blaster', 'sniper'];
  const cover = (c, r, range) => {
    let n = 0;
    for (let at = 0; at < d.path.length; at += 0.1) {
      const p = pointOn(d.path, at);
      if (Math.hypot(p.x - c - 0.5, p.y - r - 0.5) <= range) n++;
    }
    return n;
  };
  d.callWave();
  for (let i = 0; i < 60 * 1200 && !d.over; i++) {
    d.step();
    d.events.length = 0;
    if (i % 6) continue;
    const upgradable = d.towers.filter(t => upgradeCost(t) !== null).sort((a, b) => a.level - b.level);
    if (upgradable.length && d.towers.length >= 5 && d.towers.length * 1.3 > d.wave * 0.9) {
      d.upgrade(upgradable[0]);
      continue;
    }
    const kind = mix[d.towers.length % mix.length];
    if (d.credits < TOWERS[kind].cost) continue;
    let spot = null;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const score = d.isFree(c, r) ? cover(c, r, TOWERS[kind].range) : 0;
        if (score > (spot?.score ?? 0)) spot = { c, r, score };
      }
    }
    if (spot) d.build(kind, spot.c, spot.r);
  }
  assert.equal(d.over, 'won');
  assert.equal(d.cleared, 20);
});
