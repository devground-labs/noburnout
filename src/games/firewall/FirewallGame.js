import { CanvasGame, DIRS, FONT, INK, pressed } from '../../framework/CanvasGame.js';
import {
  COLS, Defence, ENEMIES, MAPS, MAX_LEVEL, ROWS, STEP, TOWERS, TOWER_KINDS,
  pointOn, sellValue, towerStats, upgradeCost, waveOf
} from './logic.js';

const TILE = 75;
const MAP_W = COLS * TILE;
const MAP_H = ROWS * TILE;
const CARD = { y: MAP_H + 15, h: 106, w: 138 };
const INFO_Y = 816;
const NEXT = { x: 12, y: 836, w: 386, h: 74 };
const SPEED = { x: 410, y: 836, w: 178, h: 74 };
const UPGRADE = { x: 202, y: CARD.y, w: 206, h: CARD.h };
const SELL = { x: 420, y: CARD.y, w: 168, h: CARD.h };
const END_PAUSE = 1.5; // seconds between the end of the fight and the result card

const COLOURS = { zapper: '#ffd23f', blaster: '#ff7a45', freezer: '#5bc8ff', sniper: '#a98bff' };
const ENEMY_COLOURS = { virus: '#b04be8', runner: '#ff9a2e', tank: '#8292b8', swarm: '#ff5f9e', boss: '#f0394d' };
const YELLOW = '#ffd23f';

const cardX = i => 12 + i * (CARD.w + 8);
const inside = (p, b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const waves = n => `${n} ${n === 1 ? 'wave' : 'waves'}`;

export class FirewallGame extends CanvasGame {
  constructor() {
    super({
      id: 'firewall',
      name: 'Firewall',
      subtitle: 'Build Towers, Save the Server',
      description: 'Malware is marching on your server. Build towers beside the path, upgrade them, and stop every wave.',
      icon: '🛡️',
      genre: 'Strategy',
      modes: ['Classic', 'Endless'],
      width: MAP_W,
      height: 920,
      background: ['#b5e3ff', '#5796ec']
    });
    this.reset();
  }

  reset() {
    this.sim = new Defence(MAPS[this.currentMode]);
    this.speed = 1;
    this.lag = 0; // game time not simulated yet
    this.armed = null; // the tower kind being placed
    this.chosen = null; // the tower whose panel is open
    this.spot = null; // a tile picked before its tower
    this.hover = null; // the tile under the pointer
    this.cursor = { c: 3, r: 5 };
    this.keys = false; // whether the keyboard cursor shows
    this.press = null; // { id, hit } while a pointer is down
    this.flashes = []; // beams and rings
    this.played = {}; // when each sound was last heard
    this.serverHurt = 0;
    this.endTime = 0;
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  /** Picks a tower to place, or puts it straight on a tile that was picked first. */
  arm(kind) {
    this.chosen = null;
    if (this.spot) {
      this._build(kind, this.spot.c, this.spot.r);
      return;
    }
    this.armed = this.armed === kind ? null : kind;
    this.audio?.click();
  }

  _build(kind, c, r) {
    const x = (c + 0.5) * TILE;
    const y = (r + 0.5) * TILE;
    const missing = TOWERS[kind].cost - this.sim.credits;
    if (missing > 0) return this._refuse(`Need ${missing} more`, x, y);
    if (!this.sim.build(kind, c, r)) return;
    this.spot = null;
    this.audio?.thump();
    this.burst(x, y, COLOURS[kind], 12, 150);
    if (this.sim.credits < TOWERS[kind].cost) this.armed = null;
  }

  _refuse(message, x, y) {
    this.float(message, Math.min(MAP_W - 100, Math.max(100, x)), Math.max(24, y), '#fff', 24);
    this.audio?.beep(150, 0.12, 'square', 0.12);
  }

  useTile(c, r) {
    const tower = this.sim.towerAt(c, r);
    this.spot = null;
    if (tower) {
      this.chosen = tower === this.chosen && !this.keys ? null : tower;
      this.armed = null;
      this.audio?.click();
      return;
    }
    this.chosen = null;
    if (!this.sim.isFree(c, r)) {
      if (this.armed) this._refuse('Keep the path clear', (c + 0.5) * TILE, (r + 0.5) * TILE);
    } else if (this.armed) this._build(this.armed, c, r);
    else if (this.keys) this._refuse('Press 1 to 4 for a tower', (c + 0.5) * TILE, (r + 0.5) * TILE);
    else this.spot = { c, r };
  }

  upgradeChosen() {
    const tower = this.chosen;
    if (!tower) return;
    const cost = upgradeCost(tower);
    const x = tower.x * TILE;
    const y = tower.y * TILE;
    if (cost === null) return this._refuse('Top level', x, y);
    if (!this.sim.upgrade(tower)) return this._refuse(`Need ${cost - this.sim.credits} more`, x, y);
    this.audio?.chime();
    this.burst(x, y, YELLOW, 18, 190);
  }

  sellChosen() {
    const tower = this.chosen;
    if (!tower) return;
    const value = this.sim.sell(tower);
    this.chosen = null;
    if (!value) return;
    this.float(`+${value}`, tower.x * TILE, tower.y * TILE, YELLOW, 28);
    this.audio?.beep(420, 0.12, 'triangle', 0.25);
  }

  nextWave() {
    const bonus = this.sim.callBonus;
    if (this.sim.callWave() && bonus) this.float(`+${bonus}`, 200, NEXT.y - 6, YELLOW, 28);
  }

  toggleSpeed() {
    this.speed = this.speed === 1 ? 2 : 1;
    this.audio?.click();
  }

  // -------------------------------------------------------------------------
  // Pointer. Everything acts on release, so a finger can slide to the right tile first,
  // or drag a tower from its card onto the map.
  // -------------------------------------------------------------------------
  _hit(p) {
    if (p.x >= 0 && p.x < MAP_W && p.y >= 0 && p.y < MAP_H) {
      return { type: 'tile', c: Math.floor(p.x / TILE), r: Math.floor(p.y / TILE) };
    }
    if (inside(p, NEXT)) return { type: 'next' };
    if (inside(p, SPEED)) return { type: 'speed' };
    if (this.chosen) {
      if (inside(p, UPGRADE)) return { type: 'upgrade' };
      return inside(p, SELL) ? { type: 'sell' } : null;
    }
    const i = TOWER_KINDS.findIndex((_, k) => inside(p, { x: cardX(k), ...CARD }));
    return i < 0 ? null : { type: 'card', kind: TOWER_KINDS[i] };
  }

  _pointAt(p) {
    const hit = this._hit(p);
    this.keys = false;
    this.hover = hit?.type === 'tile' ? hit : null;
  }

  pointerDown(p) {
    if (this.press) return;
    this.press = { id: p.id, hit: this._hit(p) };
    this._pointAt(p);
  }

  pointerMove(p, e) {
    if (this.press ? this.press.id === p.id : e.pointerType === 'mouse') this._pointAt(p);
  }

  pointerUp(p, e) {
    if (this.press?.id !== p.id) return;
    const from = this.press.hit;
    const to = this._hit(p);
    this.press = null;
    if (e.pointerType !== 'mouse') this.hover = null;
    if (e.type !== 'pointerup' || !this.accepting || this.sim.over || !from || !to) return;
    if (to.type === 'tile') {
      if (from.type === 'card') this.armed = from.kind;
      if (from.type === 'card' || from.type === 'tile') this.useTile(to.c, to.r);
    } else if (to.type === from.type && to.kind === from.kind) {
      if (to.type === 'card') this.arm(to.kind);
      if (to.type === 'upgrade') this.upgradeChosen();
      if (to.type === 'sell') this.sellChosen();
      if (to.type === 'next') this.nextWave();
      if (to.type === 'speed') this.toggleSpeed();
    }
  }

  _readKeys(input) {
    const dx = pressed(input, DIRS.right) - pressed(input, DIRS.left);
    const dy = pressed(input, DIRS.down) - pressed(input, DIRS.up);
    if (dx || dy) {
      const { cursor } = this;
      if (this.keys) {
        cursor.c = Math.min(COLS - 1, Math.max(0, cursor.c + dx));
        cursor.r = Math.min(ROWS - 1, Math.max(0, cursor.r + dy));
      }
      this.keys = true; // the first press only shows the cursor
      this.spot = null;
      this.chosen = this.sim.towerAt(cursor.c, cursor.r);
    }
    TOWER_KINDS.forEach((kind, i) => {
      if (pressed(input, [`Digit${i + 1}`, `Numpad${i + 1}`])) this.arm(kind);
    });
    if (pressed(input, ['Enter', 'NumpadEnter', 'Space'])) {
      if (this.keys) this.useTile(this.cursor.c, this.cursor.r);
      this.keys = true;
    }
    if (this.keys && !this.chosen && pressed(input, ['KeyU', 'KeyX'])) this.chosen = this.sim.towerAt(this.cursor.c, this.cursor.r);
    if (pressed(input, ['KeyU'])) this.upgradeChosen();
    if (pressed(input, ['KeyX'])) this.sellChosen();
    if (pressed(input, ['KeyN'])) this.nextWave();
    if (pressed(input, ['KeyF'])) this.toggleSpeed();
  }

  // -------------------------------------------------------------------------
  // Round
  // -------------------------------------------------------------------------
  tick(dt, input) {
    const { sim } = this;
    this.serverHurt = Math.max(0, this.serverHurt - dt * 2.5);
    this.flashes = this.flashes.filter(f => (f.t += dt) < f.life);
    if (sim.over) {
      this.endTime += dt;
      if (this.endTime > END_PAUSE) this._finish();
      return;
    }
    this._readKeys(input);
    this.lag += dt * this.speed;
    while (this.lag >= STEP && !sim.over) {
      sim.step();
      this.lag -= STEP;
    }
    for (const event of sim.events.splice(0)) this._show(event);
    if (sim.over) this._ended();
  }

  _ended() {
    const server = pointOn(this.sim.path, this.sim.path.length);
    this.armed = this.spot = this.chosen = null;
    this.lag = 0;
    if (this.sim.over === 'won') {
      this.audio?.victory();
      for (const colour of Object.values(COLOURS)) this.burst(server.x * TILE, server.y * TILE, colour, 20, 340);
    } else {
      this.audio?.crash();
      this.shake(1);
      this.burst(server.x * TILE, server.y * TILE, '#ff7a45', 40, 320);
    }
  }

  _finish() {
    const { over, cleared, lives, wave } = this.sim;
    const won = over === 'won';
    this.finish({
      title: won ? 'Server saved!' : 'The server is down',
      score: cleared || null,
      format: waves,
      note: won ? `All waves stopped with ${lives} health left.` : `Wave ${wave} got through. Mix your towers and upgrade the best spots.`
    });
  }

  /** Plays a sound unless it was heard a moment ago: with many towers they would pile up. */
  _sound(name, gap, play) {
    if (!this.audio || this.time - (this.played[name] ?? -1) < gap) return;
    this.played[name] = this.time;
    play(this.audio);
  }

  _show(e) {
    const x = e.x * TILE;
    const y = e.y * TILE;
    if (e.type === 'fire') {
      if (e.kind === 'sniper') {
        this.flashes.push({ type: 'beam', x, y, tx: e.tx * TILE, ty: e.ty * TILE, t: 0, life: 0.22 });
        this._sound('sniper', 0.12, a => a.beep(1250, 0.1, 'sawtooth', 0.07));
      } else if (e.kind === 'zapper') this._sound('zapper', 0.09, a => a.beep(880, 0.05, 'square', 0.035));
      else this._sound('blaster', 0.12, a => a.beep(170, 0.12, 'triangle', 0.2));
    } else if (e.type === 'boom') {
      this.flashes.push({ type: 'boom', x, y, r: e.range * TILE, t: 0, life: 0.28 });
      this._sound('boom', 0.15, a => a.explosion(0.3));
    } else if (e.type === 'freeze') {
      this.flashes.push({ type: 'freeze', x, y, r: e.range * TILE, t: 0, life: 0.45 });
      this._sound('freeze', 0.25, a => a.beep(1500, 0.14, 'sine', 0.05));
    } else if (e.type === 'kill') {
      const boss = e.kind === 'boss';
      this.burst(x, y, ENEMY_COLOURS[e.kind], boss ? 40 : 7, boss ? 300 : 130);
      if (e.reward > 1) this.float(`+${e.reward}`, x, y - 14, YELLOW, boss ? 34 : 20);
      this._sound('kill', 0.06, a => (boss ? a.explosion(1) : a.beep(520, 0.06, 'triangle', 0.14)));
    } else if (e.type === 'leak') {
      this.serverHurt = 1;
      this.shake(0.5);
      this.float(`-${ENEMIES[e.kind].bite}`, x, y - 40, '#ff8f9c', 32);
      this._sound('leak', 0.1, a => a.hit());
    } else if (e.type === 'wave') {
      this.float(e.boss ? 'Boss wave!' : `Wave ${e.wave}`, MAP_W / 2, 330, '#fff', 52);
      this._sound('wave', 0.1, a => (e.boss ? a.beep(110, 0.6, 'sawtooth', 0.2) : a.beep(392, 0.2, 'triangle', 0.25)));
    } else if (e.type === 'clear') {
      this.float(`Wave ${e.wave} stopped! +${e.bonus}`, MAP_W / 2, 280, YELLOW, 32);
      this._sound('clear', 0.1, a => a.chime());
    }
  }

  stats() {
    const { wave, waves: total, credits, lives } = this.sim;
    return [['Wave', total === Infinity ? wave : `${wave}/${total}`], ['Credits', credits], ['Health', lives]];
  }

  getControlsGuide() {
    return [
      { label: 'Build', keys: 'Tap a tower, then a green tile. Or drag it there' },
      { label: 'Upgrade or sell', keys: 'Tap a tower on the map' },
      { label: 'Keyboard: choose a tower', keys: '1 to 4' },
      { label: 'Keyboard: move and build', keys: 'Arrows, then Enter or Space' },
      { label: 'Keyboard: upgrade, sell', keys: 'U, X' },
      { label: 'Next wave (early pays a bonus)', keys: 'N, or the button' },
      { label: 'Speed', keys: 'F, or the button' }
    ];
  }

  // -------------------------------------------------------------------------
  // Drawing: map
  // -------------------------------------------------------------------------
  draw(g) {
    g.save();
    g.beginPath();
    g.roundRect(0, 0, MAP_W, MAP_H, 22);
    g.clip();
    this._drawGround(g);
    this._drawPath(g);
    this._drawPlacing(g);
    if (this.chosen) this._drawRange(g, this.chosen.x, this.chosen.y, towerStats(this.chosen.kind, this.chosen.level).range);
    for (const t of this.sim.towers) {
      const { reload } = TOWERS[t.kind];
      this._drawTower(g, t.kind, t.x * TILE, t.y * TILE, { ...t, kick: Math.max(0, 1 - (reload - t.wait) / 0.14) });
    }
    for (const e of this.sim.enemies) this._drawEnemy(g, e);
    this._drawServer(g);
    for (const s of this.sim.shots) this._drawShot(g, s);
    for (const f of this.flashes) this._drawFlash(g, f);
    if (this.keys) {
      const { c, r } = this.cursor;
      this.box(g, c * TILE + 3, r * TILE + 3, TILE - 6, TILE - 6, 16, null, INK, 8);
      this.box(g, c * TILE + 3, r * TILE + 3, TILE - 6, TILE - 6, 16, null, YELLOW, 4);
    }
    g.restore();
    this.box(g, 0, 0, MAP_W, MAP_H, 22, null, INK, 5);
    this._drawPanel(g);
  }

  _drawGround(g) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        g.fillStyle = (c + r) % 2 ? '#86e3a4' : '#7ad99a';
        g.fillRect(c * TILE, r * TILE, TILE, TILE);
        if ((c * 5 + r * 3) % 7) continue;
        // A few circuit tracks, so the board looks like a board
        g.strokeStyle = g.fillStyle = '#5fc583';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(c * TILE + 18, r * TILE + 56);
        g.lineTo(c * TILE + 18, r * TILE + 34);
        g.lineTo(c * TILE + 34, r * TILE + 18);
        g.lineTo(c * TILE + 54, r * TILE + 18);
        g.stroke();
        this._dot(g, c * TILE + 18, r * TILE + 58, 6);
        this._dot(g, c * TILE + 57, r * TILE + 18, 6);
      }
    }
  }

  _drawPath(g) {
    const { path } = this.sim;
    g.beginPath();
    path.corners.forEach(([c, r]) => g.lineTo((c + 0.5) * TILE, (r + 0.5) * TILE));
    g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = INK;
    g.lineWidth = 66;
    g.stroke();
    g.strokeStyle = '#ffeccb';
    g.lineWidth = 58;
    g.stroke();
    g.strokeStyle = '#f0c988';
    g.lineWidth = 6;
    for (let d = (this.time * 0.6) % 1; d < path.length - 0.6; d++) {
      const p = pointOn(path, d);
      const q = pointOn(path, d + 0.02);
      g.save();
      g.translate(p.x * TILE, p.y * TILE);
      g.rotate(Math.atan2(q.y - p.y, q.x - p.x));
      g.beginPath();
      g.moveTo(-6, -11);
      g.lineTo(5, 0);
      g.lineTo(-6, 11);
      g.stroke();
      g.restore();
    }
  }

  /** The tile that was picked, and a preview of the tower being placed. */
  _drawPlacing(g) {
    if (this.spot) {
      const { c, r } = this.spot;
      const grow = Math.sin(this.time * 6) * 2;
      this.box(g, c * TILE + 6 - grow, r * TILE + 6 - grow, TILE - 12 + grow * 2, TILE - 12 + grow * 2, 16, 'rgba(255, 255, 255, 0.55)', INK, 4);
      this.box(g, (c + 0.5) * TILE - 13, (r + 0.5) * TILE - 3, 26, 6, 3, INK);
      this.box(g, (c + 0.5) * TILE - 3, (r + 0.5) * TILE - 13, 6, 26, 3, INK);
    }
    const kind = this.armed ?? this.press?.hit?.kind;
    if (!kind) return;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.sim.isFree(c, r)) this.box(g, c * TILE + 8, r * TILE + 8, TILE - 16, TILE - 16, 14, null, 'rgba(255, 255, 255, 0.6)', 3);
      }
    }
    const at = this.keys ? this.cursor : this.hover;
    if (!at || this.sim.towerAt(at.c, at.r)) return;
    if (!this.sim.isFree(at.c, at.r)) {
      this.box(g, at.c * TILE + 6, at.r * TILE + 6, TILE - 12, TILE - 12, 14, 'rgba(240, 57, 77, 0.5)');
      return;
    }
    this._drawRange(g, at.c + 0.5, at.r + 0.5, TOWERS[kind].range);
    g.globalAlpha = 0.75;
    this._drawTower(g, kind, (at.c + 0.5) * TILE, (at.r + 0.5) * TILE);
    g.globalAlpha = 1;
  }

  _drawRange(g, x, y, range) {
    g.beginPath();
    g.arc(x * TILE, y * TILE, range * TILE, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255, 255, 255, 0.28)';
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.stroke();
  }

  _dot(g, x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  _ball(g, x, y, r, fill, lineWidth = 3.5) {
    g.fillStyle = fill;
    g.strokeStyle = INK;
    g.lineWidth = lineWidth;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  _drawTower(g, kind, x, y, { level = 1, angle = -Math.PI / 4, kick = 0, scale = 1 } = {}) {
    const colour = COLOURS[kind];
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    this.box(g, -30, -30, 60, 60, 16, '#eef3ff', INK, 3.5);
    if (kind === 'freezer') {
      this._ball(g, 0, -2, 20 + kick * 3, colour);
      g.strokeStyle = '#fff';
      g.lineWidth = 4.5;
      g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        g.moveTo(Math.cos(a) * -12, -2 + Math.sin(a) * -12);
        g.lineTo(Math.cos(a) * 12, -2 + Math.sin(a) * 12);
      }
      g.stroke();
    } else {
      g.save();
      g.translate(0, -2);
      g.rotate(angle);
      const back = -kick * 6;
      if (kind === 'zapper') {
        this.box(g, 6 + back, -12, 22, 9, 4, '#fff', INK, 3);
        this.box(g, 6 + back, 3, 22, 9, 4, '#fff', INK, 3);
      } else if (kind === 'blaster') this.box(g, 4 + back, -11, 25, 22, 7, '#4a5578', INK, 3.5);
      else this.box(g, 4 + back, -5, 36, 10, 4, '#4a5578', INK, 3);
      this._ball(g, 0, 0, 17, colour);
      g.fillStyle = 'rgba(255, 255, 255, 0.75)';
      this._dot(g, -5, -5, 5);
      g.restore();
    }
    for (let i = 1; i < level; i++) this._ball(g, -30 + i * 14, 27, 6.5, YELLOW, 3);
    g.restore();
  }

  _drawEnemy(g, enemy) {
    const { speed, size } = ENEMIES[enemy.kind];
    // Drawn a little ahead of the last step, so movement is smooth at any refresh rate
    const d = enemy.d + speed * (1 - enemy.slow) * this.lag;
    const at = pointOn(this.sim.path, d);
    const ahead = pointOn(this.sim.path, d + 0.15);
    const angle = Math.atan2(ahead.y - at.y, ahead.x - at.x);
    const r = size * TILE;
    const colour = ENEMY_COLOURS[enemy.kind];
    g.save();
    g.translate(at.x * TILE, at.y * TILE + Math.sin(d * 9) * 2);
    if (enemy.slow) {
      g.fillStyle = 'rgba(91, 200, 255, 0.6)';
      this._dot(g, 0, 0, r + 9);
    }
    if (enemy.kind === 'tank') {
      this.box(g, -r, -r, r * 2, r * 2, 11, colour, INK, 4);
      this.box(g, -r + 6, r - 13, r * 2 - 12, 7, 3, '#c9d4ef');
    } else if (enemy.kind === 'runner') {
      g.save();
      g.rotate(angle);
      g.fillStyle = colour;
      g.strokeStyle = INK;
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
      g.lineTo(-r * 1.7, 0);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    } else {
      const spikes = enemy.kind === 'swarm' ? 0 : 7;
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * Math.PI * 2 + d * 1.5;
        this._ball(g, Math.cos(a) * r, Math.sin(a) * r, r * 0.24, colour, 3);
      }
      this._ball(g, 0, 0, r, colour);
    }
    this._eyes(g, r, Math.cos(angle), Math.sin(angle), enemy.kind === 'boss');
    if (enemy.hp < enemy.maxHp) {
      const w = Math.max(30, r * 2);
      this.box(g, -w / 2 - 2, -r - 17, w + 4, 11, 5, INK);
      this.box(g, -w / 2, -r - 15, Math.max(3, (w * enemy.hp) / enemy.maxHp), 7, 3, '#5df08b');
    }
    g.restore();
  }

  _eyes(g, r, lookX, lookY, angry = false) {
    for (const side of [-1, 1]) {
      const x = side * r * 0.38 + lookX * r * 0.15;
      const y = -r * 0.12 + lookY * r * 0.15;
      g.fillStyle = '#fff';
      this._dot(g, x, y, r * 0.32);
      g.fillStyle = INK;
      this._dot(g, x + lookX * r * 0.12, y + lookY * r * 0.12, r * 0.17);
      if (!angry) continue;
      g.strokeStyle = INK;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(x - side * r * 0.3, y - r * 0.22);
      g.lineTo(x + side * r * 0.3, y - r * 0.48);
      g.stroke();
    }
  }

  _drawServer(g) {
    const at = pointOn(this.sim.path, this.sim.path.length);
    const down = this.sim.over === 'lost';
    g.save();
    g.translate(at.x * TILE + Math.sin(this.serverHurt * 30) * this.serverHurt * 5, at.y * TILE);
    this.box(g, -30, -34, 60, 68, 14, down ? '#7b86a8' : this.serverHurt > 0.4 ? '#ff8f9c' : '#4f8dff', INK, 4);
    this.box(g, -21, -26, 42, 24, 7, '#fff', INK, 3);
    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = 3;
    this._dot(g, -9, -17, 3.5);
    this._dot(g, 9, -17, 3.5);
    g.beginPath();
    if (down) g.arc(0, -4, 6, Math.PI * 1.15, Math.PI * 1.85);
    else g.arc(0, -13, 6, Math.PI * 0.15, Math.PI * 0.85);
    g.stroke();
    for (let i = 0; i < 3; i++) {
      g.fillStyle = down ? '#4a5578' : Math.sin(this.time * 5 + i * 2) > 0 ? '#8dffb0' : YELLOW;
      this._dot(g, -14 + i * 14, 10, 4);
    }
    this.box(g, -18, 20, 36, 6, 3, INK);
    g.restore();
  }

  _drawShot(g, s) {
    const big = s.kind === 'blaster';
    this._ball(g, s.x * TILE, s.y * TILE, big ? 9 : 5.5, big ? '#4a5578' : '#fff27a', 3);
  }

  _drawFlash(g, f) {
    const k = f.t / f.life;
    g.globalAlpha = 1 - k;
    if (f.type === 'beam') {
      g.lineCap = 'round';
      for (const [colour, width] of [['#7a4dff', 10], ['#fff', 4]]) {
        g.strokeStyle = colour;
        g.lineWidth = width * (1 - k);
        g.beginPath();
        g.moveTo(f.x, f.y);
        g.lineTo(f.tx, f.ty);
        g.stroke();
      }
    } else {
      const boom = f.type === 'boom';
      g.beginPath();
      g.arc(f.x, f.y, f.r * (boom ? 0.4 + 0.6 * k : k), 0, Math.PI * 2);
      if (boom) {
        g.fillStyle = 'rgba(255, 176, 46, 0.7)';
        g.fill();
      }
      g.strokeStyle = boom ? '#ff7a45' : '#c9efff';
      g.lineWidth = 6;
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // -------------------------------------------------------------------------
  // Drawing: panel
  // -------------------------------------------------------------------------
  /** A button with a hard shadow. It sinks while it is pressed. */
  _button(g, { x, y, w, h }, fill, isPressed) {
    this.box(g, x, y + 4, w, h - 4, 18, INK);
    const top = y + (isPressed ? 3 : 0);
    this.box(g, x + 2, top + 2, w - 4, h - 8, 16, fill, INK, 4);
    return top + (h - 4) / 2;
  }

  /** A coin and an amount, centred on x. */
  _price(g, amount, x, y, size, colour = INK) {
    g.font = `700 ${size}px ${FONT}`;
    const w = g.measureText(amount).width;
    this._ball(g, x - w / 2 - 3, y, size * 0.36, YELLOW, 3);
    this.text(g, amount, x + size * 0.36 + 3, y + 1, size, colour, { weight: 700 });
  }

  _drawPanel(g) {
    if (this.chosen) this._drawChosen(g);
    else TOWER_KINDS.forEach((kind, i) => this._drawCard(g, kind, i));
    this.text(g, this._info(), MAP_W / 2, INFO_Y, 22, INK, { maxWidth: 576 });

    const { sim } = this;
    const held = this.press?.hit?.type;
    const ready = sim.canCall;
    const pulse = !sim.wave && sim.towers.length ? 0.5 + Math.sin(this.time * 6) * 0.5 : 0;
    if (pulse) this.box(g, NEXT.x - 5, NEXT.y - 5, NEXT.w + 10, NEXT.h + 10, 22, `rgba(255, 255, 255, ${pulse * 0.8})`);
    const y = this._button(g, NEXT, ready ? '#5df08b' : '#c3d3ee', held === 'next' && ready);
    const middle = NEXT.x + NEXT.w / 2;
    if (!sim.wave) this.text(g, 'Start wave 1', middle, y, 30, INK);
    else if (ready) {
      const waiting = !sim.enemies.length;
      this.text(g, waiting ? `Next wave in ${Math.ceil(sim.rest)}s` : 'Next wave now', middle - 48, y, 27, INK, { maxWidth: 260 });
      this._price(g, `+${sim.callBonus}`, NEXT.x + NEXT.w - 56, y, 27);
    } else this.text(g, sim.spawns.length ? `Wave ${sim.wave} is coming in` : 'This is the last wave', middle, y, 27, INK, { maxWidth: 350 });

    const sy = this._button(g, SPEED, this.speed === 2 ? YELLOW : '#fff', held === 'speed');
    g.fillStyle = INK;
    for (let i = 0; i < this.speed; i++) {
      const x = SPEED.x + 34 + i * 22;
      g.beginPath();
      g.moveTo(x, sy - 13);
      g.lineTo(x + 20, sy);
      g.lineTo(x, sy + 13);
      g.fill();
    }
    this.text(g, `${this.speed}x`, SPEED.x + 122, sy, 30, INK);
  }

  _info() {
    const { sim } = this;
    if (this.chosen) {
      const { kind, level } = this.chosen;
      if (level === MAX_LEVEL) return `${TOWERS[kind].name} is at its top level`;
      const now = towerStats(kind, level);
      const next = towerStats(kind, level + 1);
      const change = now.slow
        ? `slows by ${Math.round(next.slow * 100)}% instead of ${Math.round(now.slow * 100)}%`
        : `damage ${Math.round(now.damage)} to ${Math.round(next.damage)}`;
      return `Upgrade: ${change}, longer range`;
    }
    const kind = this.armed ?? this.press?.hit?.kind;
    if (kind) return TOWERS[kind].tip;
    if (this.spot) return 'Now pick a tower for this tile';
    if (!sim.towers.length) return 'Protect the server! Pick a tower, then a green tile';
    if (sim.wave >= sim.waves) return 'Hold on, this is the last wave!';
    const coming = waveOf(sim.wave + 1).map(w => `${w.count} ${ENEMIES[w.kind][w.count === 1 ? 'name' : 'plural']}`);
    return `Next: ${coming.join(' and ')}`;
  }

  _drawCard(g, kind, i) {
    const { name, cost } = TOWERS[kind];
    const x = cardX(i);
    const affordable = this.sim.credits >= cost;
    const down = this.press?.hit?.kind === kind;
    if (!this.sim.towers.length && !this.armed) {
      this.box(g, x - 4, CARD.y - 4, CARD.w + 8, CARD.h + 8, 22, `rgba(255, 255, 255, ${0.4 + Math.sin(this.time * 5 - i * 0.8) * 0.4})`);
    }
    const top = this._button(g, { x, ...CARD }, this.armed === kind ? YELLOW : affordable ? '#fff' : '#c3d3ee', down) - 51;
    g.globalAlpha = affordable ? 1 : 0.55;
    this._drawTower(g, kind, x + 35, top + 38, { scale: 0.8 });
    g.globalAlpha = 1;
    this._price(g, cost, x + 97, top + 38, 24, affordable ? INK : '#b4126b');
    this.text(g, name, x + CARD.w / 2, top + 82, 23, INK, { maxWidth: CARD.w - 16 });
  }

  _drawChosen(g) {
    const tower = this.chosen;
    const held = this.press?.hit?.type;
    const cost = upgradeCost(tower);
    this.box(g, 12, CARD.y + 2, 180, CARD.h - 6, 18, 'rgba(255, 255, 255, 0.75)', INK, 4);
    this._drawTower(g, tower.kind, 52, CARD.y + 51, { scale: 0.86, level: tower.level });
    this.text(g, TOWERS[tower.kind].name, 136, CARD.y + 36, 24, INK, { maxWidth: 100 });
    this.text(g, `Level ${tower.level}`, 136, CARD.y + 68, 22, INK, { maxWidth: 100 });

    const affordable = cost !== null && this.sim.credits >= cost;
    const up = this._button(g, UPGRADE, affordable ? '#5df08b' : '#c3d3ee', held === 'upgrade' && affordable);
    const middle = UPGRADE.x + UPGRADE.w / 2;
    this.text(g, cost === null ? 'Top level' : 'Upgrade', middle, cost === null ? up : up - 17, 27, INK);
    if (cost !== null) this._price(g, cost, middle, up + 18, 25, affordable ? INK : '#b4126b');

    const sell = this._button(g, SELL, '#ffb3c4', held === 'sell');
    this.text(g, 'Sell', SELL.x + SELL.w / 2, sell - 17, 27, INK);
    this._price(g, `+${sellValue(tower)}`, SELL.x + SELL.w / 2, sell + 18, 25);
  }
}
