import { BaseGame } from './BaseGame.js';

const BAR_H = 46; // css px kept free above the play area for the stats bar
const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Colours and fonts shared by the 2D games, so they look like one collection. */
export const INK = '#0b1230';
export const FONT = "'Fredoka', 'Plus Jakarta Sans', sans-serif";
export const MONO = "'JetBrains Mono', monospace";

/**
 * CanvasGame - base for small 2D games. It owns a canvas and works in logical units: a play area of
 * `width` x `height` that is scaled to fit under the navbar on any screen.
 *
 * A game implements:
 *   reset()                     set up a new round (called by start() and by "Play again")
 *   tick(dt, input)             advance the round; not called while the result card is up
 *   draw(ctx)                   draw the play area in logical units, (0, 0) to (width, height)
 * and optionally:
 *   pointerDown(p, e) / pointerMove(p, e) / pointerUp(p, e)   p = { x, y, id } in logical units
 *   stats()                     [['Score', 120], ...] for the bar at the top
 *
 * End a round with finish({ ... }), which keeps the best score and offers it to the leaderboard.
 */
export class CanvasGame extends BaseGame {
  constructor({ width, height, background = ['#1b2a55', '#0b1230'], ...metadata }) {
    super({ badge: '2D Arcade', players: '1 Player', ...metadata });
    this.hasCustomRender = true;
    this.width = width;
    this.height = height;
    this.background = background;
    this.canvas = null;
    this.ctx = null;
    this.view = { cssW: 0, cssH: 0, dpr: 0, navH: -1, scale: 1, ox: 0, oy: 0 };
    this.isOver = false;
    this.overTime = 0;
    this.time = 0; // seconds since the round began, for animation
    this._fx = [];
    this._shake = 0;
    this._down = new Set(); // pointers that went down on the canvas
    this._hud = null;
    this._statsShown = '';
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------
  async init(engine) {
    await super.init(engine);
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cg-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', `${this.name}: ${this.subtitle}`);
    this.ctx = this.canvas.getContext('2d');
    engine.container.appendChild(this.canvas);
    engine.renderer.domElement.style.visibility = 'hidden';

    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (!this.accepting) return;
      this._down.add(e.pointerId);
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // Capture only keeps a drag alive outside the canvas; the press still counts.
      }
      this.pointerDown(this.toLogical(e), e);
    });
    c.addEventListener('pointermove', e => {
      if (this.accepting) this.pointerMove(this.toLogical(e), e);
    });
    const up = e => {
      if (!this._down.delete(e.pointerId)) return;
      if (this.isRunning) this.pointerUp(this.toLogical(e), e);
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => c.addEventListener(t, up));
    c.addEventListener('contextmenu', e => e.preventDefault());
  }

  start(mode) {
    super.start(mode);
    this._begin();
  }

  destroy() {
    super.destroy();
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
    this._hud = null;
    this._down.clear();
    if (this.engine) this.engine.renderer.domElement.style.visibility = '';
  }

  _begin() {
    this.input.update(); // forget the key press that launched or restarted the round
    this.isOver = false;
    this.overTime = 0;
    this.time = 0;
    this._fx = [];
    this._shake = 0;
    this._down.clear();
    this._hudEls()?.over.classList.remove('show');
    this.reset();
  }

  /** Whether the player can act now. */
  get accepting() {
    return this.isRunning && !this.isPaused && !this.isOver;
  }

  update(dt, input) {
    // Enter on a focused button presses that button, and is not a move in the game
    if (input.buttonPressed) input.justPressed.Enter = input.justPressed.NumpadEnter = false;
    this._tickFx(dt);
    if (this.isOver) {
      this.overTime += dt;
      // A short wait, so a key still being hammered does not skip the result
      if (this.overTime > 0.5 && (input.wasJustPressed('Enter') || input.wasJustPressed('Space'))) this._begin();
      return;
    }
    this.time += dt;
    this.tick(dt, input);
  }

  // Overridden by games
  reset() {}
  tick() {}
  draw() {}
  pointerDown() {}
  pointerMove() {}
  pointerUp() {}
  stats() {
    return [];
  }

  // -------------------------------------------------------------------------
  // Results
  // -------------------------------------------------------------------------
  /** Best score of a mode, or null. */
  best(mode = this.currentMode) {
    try {
      const v = Number(localStorage.getItem(`${this.id}:best:${mode}`) ?? NaN);
      return Number.isFinite(v) ? v : null;
    } catch {
      return null; // storage is blocked
    }
  }

  /** Remembers a score if it beats the best one. Returns whether it did. */
  saveBest(score, lowerWins = false) {
    const best = this.best();
    if (best !== null && (lowerWins ? score >= best : score <= best)) return false;
    try {
      localStorage.setItem(`${this.id}:best:${this.currentMode}`, String(score));
    } catch {
      /* storage is blocked */
    }
    return true;
  }

  /**
   * Ends the round and shows the result card.
   *   title      'Game over', 'You win!'
   *   score      a number to keep as the best and offer to the leaderboard; leave out for no score
   *   lowerWins  true for times and strokes
   *   format     turns a score into text
   *   note       one line under the score
   *   button     label of the restart button
   */
  finish({ title = 'Game over', score = null, lowerWins = false, format = n => n.toLocaleString('en'), note = '', button = 'Play again' } = {}) {
    if (this.isOver) return;
    this.isOver = true;
    this.overTime = 0;
    let bestLine = '';
    if (score) { // zero is no achievement
      const isBest = this.saveBest(score, lowerWins);
      this.reportScore(score);
      const best = this.best();
      bestLine = isBest ? '★ New personal best' : best === null ? '' : `Best ${format(best)}`;
    }
    const hud = this._hudEls();
    if (!hud) return;
    hud.title.textContent = title;
    hud.score.textContent = score === null ? '' : format(score);
    hud.note.textContent = note;
    hud.best.textContent = bestLine;
    hud.again.firstChild.textContent = button;
    hud.over.classList.add('show');
  }

  // -------------------------------------------------------------------------
  // HUD (DOM, over the canvas)
  // -------------------------------------------------------------------------
  getHUDHtml() {
    this._hud = null;
    this._statsShown = '';
    return `
      <div class="cg-bar" data-cg="bar"></div>
      <div class="cg-over" data-cg="over">
        <div class="cg-card" role="status">
          <h1 data-cg="title"></h1>
          <div class="cg-score" data-cg="score"></div>
          <p class="cg-note" data-cg="note"></p>
          <p class="cg-best" data-cg="best"></p>
          <button type="button" class="cg-again" data-cg="again"><span>Play again</span> <kbd>Enter</kbd></button>
        </div>
      </div>`;
  }

  _hudEls() {
    if (this._hud) return this._hud;
    const root = this.engine?.ui?.hudContainer;
    if (!root?.querySelector('[data-cg="over"]')) return null;
    const els = {};
    root.querySelectorAll('[data-cg]').forEach(el => (els[el.dataset.cg] = el));
    els.again.addEventListener('click', () => {
      if (!this.isOver) return;
      els.again.blur(); // Space goes back to the game
      this._begin();
    });
    return (this._hud = els);
  }

  updateHUD() {
    const hud = this._hudEls();
    if (!hud) return;
    const stats = this.stats();
    const key = JSON.stringify(stats);
    if (key === this._statsShown) return;
    this._statsShown = key;
    hud.bar.replaceChildren(
      ...stats.map(([label, value]) => {
        const el = document.createElement('div');
        const small = document.createElement('small');
        const b = document.createElement('b');
        small.textContent = label;
        b.textContent = typeof value === 'number' ? value.toLocaleString('en') : value;
        el.append(small, b);
        return el;
      })
    );
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  toLogical(e) {
    const r = this.canvas.getBoundingClientRect();
    const { scale, ox, oy } = this.view;
    return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale, id: e.pointerId };
  }

  _resize() {
    const el = this.engine.container;
    const cssW = el.clientWidth || window.innerWidth;
    const cssH = el.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // The navbar appears after init and shrinks on small screens, so track it too
    const navH = document.getElementById('arcade-navbar')?.offsetHeight || 0;
    const v = this.view;
    if (cssW === v.cssW && cssH === v.cssH && dpr === v.dpr && navH === v.navH) return;
    const pad = 10;
    const top = navH + BAR_H;
    const scale = Math.max(0.1, Math.min((cssW - pad * 2) / this.width, (cssH - top - pad) / this.height));
    this.view = {
      cssW, cssH, dpr, navH, scale,
      ox: (cssW - this.width * scale) / 2,
      oy: top + Math.max(0, (cssH - top - pad - this.height * scale) / 2)
    };
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this._hudEls()?.bar.style.setProperty('--nav', `${navH}px`);
  }

  render() {
    if (!this.canvas) return;
    this._resize();
    const g = this.ctx;
    const { cssW, cssH, dpr, scale, ox, oy } = this.view;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = g.createLinearGradient(0, 0, 0, cssH);
    bg.addColorStop(0, this.background[0]);
    bg.addColorStop(1, this.background[1]);
    g.fillStyle = bg;
    g.fillRect(0, 0, cssW, cssH);

    const s = reduced ? 0 : this._shake * 8;
    const k = dpr * scale;
    g.setTransform(k, 0, 0, k, (ox + (Math.random() - 0.5) * s) * dpr, (oy + (Math.random() - 0.5) * s) * dpr);
    g.save();
    this.draw(g);
    g.restore();
    this._drawFx(g);
  }

  /** Rounded rectangle; fills, and outlines if a stroke colour is given. */
  box(g, x, y, w, h, r, fill, stroke = null, lineWidth = 3) {
    g.beginPath();
    g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = lineWidth;
      g.stroke();
    }
  }

  text(g, str, x, y, size, color = '#fff', { align = 'center', font = FONT, weight = 600, maxWidth } = {}) {
    g.font = `${weight} ${size}px ${font}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(str, x, y, maxWidth);
  }

  // -------------------------------------------------------------------------
  // Effects
  // -------------------------------------------------------------------------
  /** A burst of small particles. */
  burst(x, y, color, count = 12, speed = 160) {
    for (let i = 0; i < (reduced ? Math.min(3, count) : count) && this._fx.length < 400; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this._fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 3, color, t: 0, life: 0.35 + Math.random() * 0.35 });
    }
  }

  /** Text that floats up and fades. */
  float(str, x, y, color = '#fff', size = 22) {
    this._fx.push({ str, x, y, vx: 0, vy: -45, color, size, t: 0, life: 0.9 });
  }

  /** Shakes the play area. 1 is strong. */
  shake(amount) {
    this._shake = Math.max(this._shake, amount);
  }

  _tickFx(dt) {
    this._shake = Math.max(0, this._shake - dt * 3);
    for (const p of this._fx) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (!p.str) p.vy += 300 * dt;
    }
    this._fx = this._fx.filter(p => p.t < p.life);
  }

  _drawFx(g) {
    for (const p of this._fx) {
      g.globalAlpha = 1 - p.t / p.life;
      if (p.str) {
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(11, 18, 48, 0.8)';
        g.font = `700 ${p.size}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.strokeText(p.str, p.x, p.y);
        g.fillStyle = p.color;
        g.fillText(p.str, p.x, p.y);
      } else {
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }
}

/** Keys for each direction: arrows and WASD. */
export const DIRS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD']
};
export const pressed = (input, codes) => codes.some(c => input.wasJustPressed(c));
export const held = (input, codes) => codes.some(c => input.isDown(c));
