import * as THREE from 'three';
import { BaseGame } from '../../framework/BaseGame.js';
import { BoxBatch, FLOOR_H, addCity, addFloor, rand, styleFor } from './FloorModel.js';

// Stack Tower: a crane slides floors over the tower, one tap drops them, and any overhang is sliced off.

const SIZE = 11; // side of a full floor
const REACH = 14; // how far the crane travels either side of the tower
const HOVER = 0.7;
const PODIUM = 3; // storeys already built when a round starts
const GROW_AFTER = 3; // perfect drops in a row before the tower widens again
const RESTART_GUARD = 0.65; // seconds before a tap restarts, so a late tap doesn't skip the result
const MODES = {
  Classic: { snap: 0.5, speed: 12, ramp: 0.26, max: 25 },
  Zen: { snap: 0.8, speed: 10, ramp: 0.05, max: 13, endless: true }
};
const STORE = 'stack_tower_v1_best_';

// Sky by floor count: [floors, top, horizon, sunlight, sun strength, ambient strength]
const SKY = [
  [0, '#4fa3c7', '#fbe3c0', '#fff0d2', 2.9, 1.5],
  [20, '#d2706a', '#ffc98a', '#ffc387', 2.8, 1.25],
  [38, '#5a3b7c', '#ee8a86', '#ff9f85', 2.0, 1.15],
  [58, '#161b45', '#5f4a8f', '#aab8ff', 1.5, 1.1],
  [90, '#060918', '#1d2354', '#b9c6ff', 1.6, 1.0]
].map(([n, a, b, c, i, h]) => ({ n, top: new THREE.Color(a), low: new THREE.Color(b), sun: new THREE.Color(c), i, h }));

const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export class StackTowerGame extends BaseGame {
  constructor() {
    super({
      id: 'stack-tower',
      name: 'Stack Tower',
      subtitle: 'One Tap, One More Floor',
      description: 'A crane swings each floor over the tower. Tap to drop it, and anything hanging over the edge is sliced off. Line them up perfectly to widen the tower and climb into the stars.',
      icon: '🏗️',
      badge: '3D Arcade',
      genre: 'Arcade',
      players: '1 Player',
      modes: Object.keys(MODES)
    });
    this.hasCustomRender = true;
    this.root = null;
    this.els = {};
    this.still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------
  async init(engine) {
    await super.init(engine);

    // Own scene and camera, so nothing leaks into the shared ones
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 60, 180);
    this.camera = new THREE.PerspectiveCamera(26, 1, 1, 900);
    this.solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.glassMat = new THREE.MeshBasicMaterial({ vertexColors: true });

    this.hemi = new THREE.HemisphereLight(0xffffff, 0xb08a70, 1.4);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.8);
    this.sun.castShadow = true;
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    this.sun.shadow.mapSize.setScalar(isTouch ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.buildSky();
    const solid = new BoxBatch();
    const glass = new BoxBatch();
    addCity(solid, glass, SIZE, PODIUM);
    // The city has its own materials so it can fade into the sky as the tower leaves it behind
    this.cityMats = [this.solidMat, this.glassMat].map(m => m.clone());
    this.city = this.bake(solid, glass, ...this.cityMats);
    this.scene.add(this.city);
    this.buildCrane();

    this.root = document.createElement('div');
    this.root.className = 'st-root';
    this.root.innerHTML = `
      <div class="st-top">
        <div class="st-score" data-st="score" aria-label="Floors built">0</div>
        <div class="st-best" data-st="best"></div>
        <div class="st-pop" data-st="pop" role="status"></div>
      </div>
      <p class="st-hint" data-st="hint">Tap, click or press Space to drop the floor</p>
      <div class="st-card" data-st="card" hidden>
        <h2 data-st="title"></h2>
        <p data-st="sub"></p>
        <button type="button" class="st-btn" data-st="again">Build again</button>
      </div>`;
    this.root.querySelectorAll('[data-st]').forEach(el => (this.els[el.dataset.st] = el));
    this.root.addEventListener('pointerdown', e => {
      if (e.isPrimary && e.button === 0 && !e.target.closest('button')) this.tap();
    });
    this.els.again.addEventListener('click', () => this.reset());
    engine.container.appendChild(this.root);
    this.onResize(engine.container.clientWidth, engine.container.clientHeight);
  }

  start(mode) {
    super.start(mode);
    this.mode = MODES[mode] ? mode : 'Classic';
    this.rules = MODES[this.mode];
    try {
      this.best = Number(localStorage.getItem(STORE + this.mode)) || 0;
    } catch {
      this.best = 0;
    }
    this.reset();
  }

  reset() {
    [...(this.floors || []), ...(this.debris || []), ...(this.puffs || [])].forEach(o => this.discard(o.mesh));
    if (this.moving) this.discard(this.moving.mesh);
    this.floors = [];
    this.debris = [];
    this.puffs = [];
    this.top = { x: 0, z: 0, w: SIZE, d: SIZE };
    this.score = 0;
    this.combo = 0;
    this.over = false;
    this.overTime = 0;
    this.shake = 0;
    this.camY = 0;
    this.turn = 0;
    this.pull = 1;
    this.cityFade = 1;
    this.root.classList.remove('is-over');
    this.els.card.hidden = true;
    this.els.hint.hidden = false;
    this.spawn();
    this.refresh();
  }

  destroy() {
    super.destroy();
    clearTimeout(this.popTimer);
    this.root?.remove();
    this.root = null;
    this.scene?.traverse(o => {
      o.geometry?.dispose();
      if (o.material) o.material.dispose();
    });
    this.sun?.shadow.dispose();
    this.skyTex?.dispose();
  }

  onResize(w, h) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.engine.renderer.render(this.scene, this.camera);
  }

  // -------------------------------------------------------------------------
  // Scene
  // -------------------------------------------------------------------------
  bake(solid, glass, solidMat = this.solidMat, glassMat = this.glassMat) {
    const group = new THREE.Group();
    const walls = new THREE.Mesh(solid.geometry(), solidMat);
    walls.castShadow = walls.receiveShadow = true;
    group.add(walls, new THREE.Mesh(glass.geometry(), glassMat));
    return group;
  }

  floorMesh(w, d, level) {
    const solid = new BoxBatch();
    const glass = new BoxBatch();
    addFloor(solid, glass, { w, d, level, night: THREE.MathUtils.smoothstep(level, 15, 50) });
    return this.bake(solid, glass);
  }

  /** Removes a mesh the game spawned. Shared materials stay alive until destroy(). */
  discard(mesh) {
    this.scene.remove(mesh);
    mesh.traverse(o => {
      o.geometry?.dispose();
      if (o.material && o.material !== this.solidMat && o.material !== this.glassMat) o.material.dispose();
    });
  }

  buildSky() {
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 2;
    this.skyCanvas.height = 128;
    this.skyTex = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = this.skyTex;
    this.skyAt = -1;

    // Stars follow the camera; clouds sit at fixed heights and drift past as the tower climbs
    const pts = [];
    for (let i = 0; i < 260; i++) pts.push((rand(i) - 0.5) * 300, (rand(i + 400) - 0.5) * 190, -90 - rand(i + 800) * 40);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.scene.add(this.stars);

    this.clouds = [];
    const puff = new THREE.SphereGeometry(1, 14, 10);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8f8f9c, fog: false });
    this.cloudMat = mat;
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      for (const [x, y, s] of [[-2.4, -0.2, 1.2], [-0.9, 0.5, 1.8], [0.9, 0.2, 1.5], [2.3, -0.3, 1]]) {
        const m = new THREE.Mesh(puff, mat);
        m.position.set(x, y, 0);
        m.scale.set(s * 1.15, s * 0.8, s);
        g.add(m);
      }
      const back = 26 + rand(i + 5) * 26;
      const side = (rand(i + 9) - 0.5) * 80;
      g.position.set(-back + side * 0.7, 34 + i * 23 + rand(i) * 10, -back - side * 0.7);
      g.rotation.y = Math.PI / 4;
      g.scale.setScalar(1.1 + rand(i + 2) * 1.2);
      this.clouds.push(g);
      this.scene.add(g);
    }
  }

  paintSky(n) {
    let i = 0;
    while (i < SKY.length - 2 && n > SKY[i + 1].n) i++;
    const a = SKY[i];
    const b = SKY[i + 1];
    const t = THREE.MathUtils.clamp((n - a.n) / (b.n - a.n), 0, 1);
    const top = a.top.clone().lerp(b.top, t);
    const low = a.low.clone().lerp(b.low, t);
    this.sun.color.copy(a.sun).lerp(b.sun, t);
    this.sun.intensity = a.i + (b.i - a.i) * t;
    this.hemi.intensity = a.h + (b.h - a.h) * t;
    this.hemi.color.copy(top).lerp(new THREE.Color(0xffffff), 0.6);
    this.scene.fog.color.copy(low);
    this.cloudMat.color.copy(low).lerp(new THREE.Color(0xffffff), 0.55);
    this.cloudMat.emissive.copy(low).multiplyScalar(0.45);
    this.stars.material.opacity = THREE.MathUtils.smoothstep(n, 34, 62);
    const g = this.skyCanvas.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, top.getStyle());
    gr.addColorStop(0.85, low.getStyle());
    g.fillStyle = gr;
    g.fillRect(0, 0, 2, 128);
    this.skyTex.needsUpdate = true;
  }

  buildCrane() {
    const b = new BoxBatch();
    b.box(0, 5, 0, 1.5, 1, 1.5, '#f0b429');
    b.box(0, 5.35, 0, 1.56, 0.25, 1.56, '#3a3340');
    b.box(0, 6, 0, 0.9, 0.5, 0.9, '#3a3340');
    for (const s of [-0.25, 0.25]) b.box(s, 6.5, s, 0.09, 80, 0.09, '#3a3340');
    this.crane = new THREE.Group();
    const block = new THREE.Mesh(b.geometry(), this.solidMat);
    block.castShadow = true;
    this.slings = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3)),
      new THREE.LineBasicMaterial({ color: 0x3a3340 })
    );
    this.slings.frustumCulled = false;
    this.crane.add(block, this.slings);
    this.scene.add(this.crane);
  }

  // -------------------------------------------------------------------------
  // Play
  // -------------------------------------------------------------------------
  get topY() {
    return this.floors.length * FLOOR_H;
  }

  spawn() {
    const { w, d, x, z } = this.top;
    const level = this.floors.length + 1;
    const axis = level % 2 ? 'x' : 'z';
    const mesh = this.floorMesh(w, d, level);
    this.scene.add(mesh);
    this.moving = { mesh, w, d, x, z, axis, level, off: -REACH, dir: 1 };
    this.moving.speed = Math.min(this.rules.max, this.rules.speed + this.score * this.rules.ramp);

    const p = this.slings.geometry.attributes.position;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], i) => {
      p.setXYZ(i * 2, 0, 5, 0);
      p.setXYZ(i * 2 + 1, a * w * 0.42, FLOOR_H, b * d * 0.42);
    });
    p.needsUpdate = true;
    this.crane.visible = true;
    this.placeMoving();
  }

  placeMoving() {
    const m = this.moving;
    m[m.axis] = this.top[m.axis] + m.off;
    m.mesh.position.set(m.x, this.topY + HOVER, m.z);
    this.crane.position.copy(m.mesh.position);
  }

  tap() {
    if (!this.isRunning || this.isPaused) return;
    if (this.over) {
      if (this.overTime > RESTART_GUARD) this.reset();
    } else {
      this.drop();
    }
  }

  drop() {
    const m = this.moving;
    const t = this.top;
    const ax = m.axis;
    const side = ax === 'x' ? 'w' : 'd';
    const sign = Math.sign(m.off) || 1;
    const over = Math.abs(m.off);
    const left = t[side] - over;
    this.moving = null;
    this.els.hint.hidden = true;

    if (left <= 0) {
      this.fling(m.mesh, ax, sign);
      this.combo = 0;
      if (this.rules.endless) {
        this.pop('Missed, try again');
        this.audio?.thump();
        this.spawn();
      } else {
        this.finish();
      }
      return;
    }

    const next = { ...t };
    const perfect = over <= this.rules.snap;
    this.discard(m.mesh);
    if (perfect) {
      this.combo++;
      if (this.combo >= GROW_AFTER) {
        next.w = Math.min(SIZE, next.w + 0.8);
        next.d = Math.min(SIZE, next.d + 0.8);
      }
      this.pop(this.combo >= GROW_AFTER ? `Perfect ×${this.combo}` : 'Perfect');
      this.audio?.beep(392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(this.combo - 1, 7)] / 12), 0.35, 'triangle', 0.25);
    } else {
      this.combo = 0;
      next[side] = left;
      next[ax] = t[ax] + m.off / 2;
      const cut = { w: next.w, d: next.d, x: next.x, z: next.z, [side]: over };
      cut[ax] = next[ax] + (sign * (left + over)) / 2;
      const piece = this.floorMesh(cut.w, cut.d, m.level);
      piece.position.set(cut.x, this.topY + HOVER, cut.z);
      this.scene.add(piece);
      this.fling(piece, ax, sign);
      this.audio?.thump();
      if (!this.still) this.shake = 0.12;
    }

    const mesh = this.floorMesh(next.w, next.d, m.level);
    mesh.position.set(next.x, this.topY + HOVER, next.z);
    this.scene.add(mesh);
    if (perfect) this.ring(next, this.topY);
    this.floors.push({ mesh, y: this.topY, fall: HOVER, land: 0 });
    this.top = next;
    this.score++;
    if (this.score > this.best) this.best = this.score;
    this.spawn();
    this.refresh();
  }

  fling(mesh, axis, sign) {
    this.debris.push({ mesh, axis, sign, vy: 0, vs: sign * 3.5, spin: sign * (axis === 'x' ? -1 : 1) * 1.3 });
  }

  /** A bright outline that spreads from a perfect landing. */
  ring(f, y) {
    const w = f.w / 2;
    const d = f.d / 2;
    const s = new THREE.Shape([[-w - 0.45, -d - 0.45], [w + 0.45, -d - 0.45], [w + 0.45, d + 0.45], [-w - 0.45, d + 0.45]].map(p => new THREE.Vector2(...p)));
    s.holes.push(new THREE.Path([[-w, -d], [-w, d], [w, d], [w, -d]].map(p => new THREE.Vector2(...p))));
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(f.x, y + 0.1, f.z);
    this.scene.add(mesh);
    this.puffs.push({ mesh, t: 0 });
  }

  finish() {
    this.over = true;
    this.crane.visible = false;
    this.audio?.crash();
    let old = 0;
    try {
      old = Number(localStorage.getItem(STORE + this.mode)) || 0;
    } catch {
      // no saved best to compare with
    }
    this.saveBest();
    this.reportScore(this.score);
    this.els.title.textContent = `${this.score} ${this.score === 1 ? 'floor' : 'floors'}`;
    this.els.sub.textContent = this.score > old ? 'Your tallest tower yet.' : `Your tallest is ${this.best}.`;
    this.els.card.hidden = false;
    this.root.classList.add('is-over');
  }

  saveBest() {
    try {
      localStorage.setItem(STORE + this.mode, String(this.best));
    } catch {
      // Saving is a nicety; private mode must never break the game.
    }
  }

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------
  update(dt, input) {
    if (input.wasJustPressed('Space') || input.wasJustPressed('Enter') || input.wasJustPressed('ArrowDown')) this.tap();
    if (input.wasJustPressed('KeyR')) this.reset();

    if (this.moving) {
      const m = this.moving;
      m.off += m.dir * m.speed * dt;
      if (Math.abs(m.off) > REACH) {
        m.off = Math.sign(m.off) * REACH;
        m.dir = -Math.sign(m.off);
      }
      this.placeMoving();
    }

    const n = this.floors.length;
    this.floors.forEach((f, i) => {
      f.fall = Math.max(0, f.fall - dt * 9);
      if (!f.fall && f.land < 1) f.land = Math.min(1, f.land + dt * 5);
      const squash = this.still || f.land >= 1 ? 1 : 1 - Math.sin(f.land * Math.PI) * 0.07;
      f.mesh.position.y = f.y + f.fall;
      f.mesh.scale.y = squash;
      f.mesh.visible = this.over || i > n - 26; // floors far below the frame needn't be drawn
    });

    this.debris = this.debris.filter(p => {
      p.vy -= 42 * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position[p.axis] += p.vs * dt;
      p.mesh.rotation[p.axis === 'x' ? 'z' : 'x'] += p.spin * dt;
      const alive = p.mesh.position.y > this.topY - 60 && p.mesh.position.y > -PODIUM * FLOOR_H - 4;
      if (!alive) this.discard(p.mesh);
      return alive;
    });
    this.puffs = this.puffs.filter(p => {
      p.t += dt * 2;
      p.mesh.scale.setScalar(1 + p.t * 0.45);
      p.mesh.material.opacity = Math.max(0, 1 - p.t);
      if (p.t >= 1) this.discard(p.mesh);
      return p.t < 1;
    });

    this.moveCamera(dt);
  }

  moveCamera(dt) {
    const top = this.topY;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const aspect = this.camera.aspect;
    // Frame the tower top and the crane's swing; after a miss, pull back to show the whole tower
    const near = Math.max(17 / tan, 13.5 / (tan * aspect));
    const tall = (top + PODIUM * FLOOR_H + 14) / 2;
    const far = Math.max(near, (tall * 1.75) / tan, 13.5 / (tan * aspect));
    if (this.over) this.overTime += dt;
    this.pull = damp(this.pull, this.over ? far / near : 1, 2.2, dt);
    // Aim below the tower's middle at the end, which lifts it clear of the result card
    this.camY = damp(this.camY, this.over ? (top - PODIUM * FLOOR_H) / 2 - tall * 0.42 : top - 3.5, this.over ? 2.2 : 5, dt);
    if (this.over && !this.still) this.turn += dt * 0.12;

    const dist = near * this.pull;
    const a = Math.PI / 4 + this.turn;
    const tilt = 0.56;
    const flat = Math.cos(tilt) * dist;
    this.camera.position.set(Math.sin(a) * flat, this.camY + Math.sin(tilt) * dist, Math.cos(a) * flat);
    if (this.shake > 0) {
      this.shake -= dt;
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 5;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 5;
    }
    this.camera.far = dist * 5 + 100;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(0, this.camY, 0);
    this.scene.fog.near = dist * 1.05;
    this.scene.fog.far = dist * 1.05 + 130;

    // Light follows the action so shadows stay sharp near the top
    const ly = this.over ? this.camY + 6 : top;
    this.sun.target.position.set(0, ly, 0);
    this.sun.position.set(16, ly + 52, 44);

    const height = Math.max(0, this.camY / FLOOR_H);
    if (Math.abs(height - this.skyAt) > 0.05) {
      this.skyAt = height;
      this.paintSky(height);
    }
    const fade = this.over ? 1 : 1 - THREE.MathUtils.smoothstep(height, 11, 22);
    this.cityFade = this.over ? damp(this.cityFade, fade, 2.5, dt) : fade;
    this.city.visible = this.cityFade > 0.01;
    this.cityMats.forEach(m => {
      const see = this.cityFade < 0.99;
      if (m.transparent !== see) {
        m.transparent = see;
        m.needsUpdate = true;
      }
      m.opacity = this.cityFade;
    });
    this.stars.position.set(0, this.camY, 0);
    this.stars.quaternion.copy(this.camera.quaternion);
  }

  // -------------------------------------------------------------------------
  // HUD
  // -------------------------------------------------------------------------
  refresh() {
    this.els.score.textContent = this.score;
    this.els.best.textContent = this.best ? `Best ${this.best}` : '';
    if (this.rules.endless) this.saveBest(); // Zen never ends, so save as we go
  }

  pop(text) {
    const p = this.els.pop;
    p.textContent = text;
    p.classList.remove('on');
    void p.offsetWidth; // restart the animation
    p.classList.add('on');
    clearTimeout(this.popTimer);
    this.popTimer = setTimeout(() => p.classList.remove('on'), 900);
  }

  getControlsGuide() {
    return [
      { label: 'Drop the floor', keys: 'Tap / Click / SPACE' },
      { label: 'Widen the tower', keys: '3 perfect drops in a row' },
      { label: 'Restart', keys: 'R' },
      { label: 'Return to Lobby', keys: 'Lobby Button' }
    ];
  }
}
