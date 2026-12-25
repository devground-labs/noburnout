import { CanvasGame, INK, MONO } from '../../framework/CanvasGame.js';
import { MAX_HEALTH, WIDTH, accuracy, createStorm, inputDiff, multiplier, release, step, typeChar, typingSpeed, wordWidth } from './logic.js';

const HEIGHT = 760;
const TOP = 34; // where words appear
const WORD_H = 46;
const SERVER_H = 96;
const PASTELS = ['#ffffff', '#fff3c9', '#ffe0ea', '#dcf7e6', '#e8e2ff'];

export class TypeStormGame extends CanvasGame {
  constructor() {
    super({
      id: 'type-storm',
      name: 'Type Storm',
      subtitle: 'Zap Words Before They Land',
      description: 'Words rain down on your server. Type them to zap them before they land, and keep your streak clean for more points.',
      icon: '⌨️',
      genre: 'Typing',
      modes: ['Classic', 'Code'],
      width: WIDTH,
      height: HEIGHT,
      background: ['#4f7be0', '#cfe6ff']
    });
    this.storm = null;
    this.field = null; // real text field, so that phones show their keyboard
    this._onKey = this._onKey.bind(this);
  }

  async init(engine) {
    await super.init(engine);
    this.played = false;
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    const f = (this.field = document.createElement('input'));
    f.type = 'text';
    f.tabIndex = -1;
    f.setAttribute('aria-label', 'Type the falling words here');
    for (const [k, v] of Object.entries({ autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false' })) f.setAttribute(k, v);
    // Near the top, so the page does not scroll to it; 16px, so iOS does not zoom in
    f.style.cssText = 'position:absolute;top:110px;left:50%;width:2px;height:20px;padding:0;border:0;font-size:16px;opacity:0;pointer-events:none';
    f.addEventListener('input', e => this._onInput(e));
    engine.container.appendChild(f);
    this.canvas.addEventListener('click', () => this._focusField());
    window.addEventListener('keydown', this._onKey);
  }

  destroy() {
    super.destroy();
    window.removeEventListener('keydown', this._onKey);
    this.field?.remove();
    this.field = null;
  }

  reset() {
    this.storm = createStorm(this.currentMode);
    this.hardKeys = false; // whether real keys were used on a touch device
    this.sawKeyboard = false; // some keyboards never show up in the page's measurements
    this.bolts = [];
    this.wobble = 0; // of the locked word, after a typo
    this.ouch = 0; // of the server, after a hit
    this.banner = 1.6;
    this.field.value = this.fieldText = '';
    // Only from the second round on, which starts with a tap: iOS shows no keyboard without one
    if (this.played) this._focusField();
    this.played = true;
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  _focusField() {
    if (!this.touch || !this.accepting) return;
    // A keyboard that was put away leaves the field focused, and only a new focus brings it back
    if (!this.keyboardUp) this.field.blur();
    this.field.focus({ preventScroll: true });
  }

  /** Whether a phone's keyboard covers part of the page. */
  get keyboardUp() {
    const vv = window.visualViewport;
    return !!vv && vv.height <= window.innerHeight * 0.85;
  }

  /** On touch devices the storm waits until the keyboard is up, also after it was put away. */
  get waiting() {
    if (!this.touch || this.hardKeys) return false;
    if (document.activeElement !== this.field) return true;
    if (this.keyboardUp) this.sawKeyboard = true;
    return this.sawKeyboard && !this.keyboardUp;
  }

  _onKey(e) {
    if (!this.accepting || e.ctrlKey || e.metaKey || e.altKey) return;
    const inField = e.target === this.field;
    if (!inField && e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Backspace' || e.key === 'Escape') {
      this.letGo();
      return;
    }
    // Phone keyboards that report no key here are read from the field instead
    if (e.key.length !== 1 || e.key === ' ') return;
    e.preventDefault();
    if (inField && this.sawKeyboard && !this.keyboardUp) this.hardKeys = true;
    if (!inField) {
      this.hardKeys = true;
      document.activeElement?.blur?.(); // a clicked navbar button would react to later keys
    }
    if (!e.repeat) this.typeKey(e.key);
  }

  _onInput(e) {
    const { removed, added } = inputDiff(this.fieldText, this.field.value);
    this.fieldText = this.field.value;
    if (!this.accepting) return;
    if (removed) this.letGo();
    for (const ch of added) if (ch.trim()) this.typeKey(ch);
    if (this.fieldText.length > 60 && !e.isComposing) this.field.value = this.fieldText = '';
  }

  letGo() {
    if (release(this.storm)) this.audio?.click();
  }

  typeKey(ch) {
    const r = typeChar(this.storm, ch);
    if (!r) return;
    if (r.type === 'miss') {
      this.wobble = 0.25;
      this.audio?.beep(130, 0.1, 'square', 0.12);
      return;
    }
    const { word } = r;
    const y = this.wordY(word);
    this.bolts.push({ x: word.x, y: y + WORD_H / 2, t: 0, big: r.type === 'word', seed: Math.random() * 9 });
    if (r.type === 'letter') {
      this.audio?.beep(420 + word.typed * 45, 0.07, 'triangle', 0.16);
      return;
    }
    this.burst(word.x, y, '#ffd23f', 14, 220);
    this.burst(word.x, y, '#ffffff', 8, 160);
    this.float(`+${r.points}`, word.x, y - 6, '#ffe27a', 28);
    this.audio?.beep(880, 0.12, 'triangle', 0.2);
    this.audio?.whoosh(0.16, 1800, 700, 0.12);
    const s = this.storm;
    if (multiplier(s.streak) > multiplier(s.streak - 1)) {
      this.float(`Streak! x${multiplier(s.streak)}`, WIDTH / 2, this.height * 0.42, '#ffffff', 40);
      this.audio?.chime();
    }
  }

  // -------------------------------------------------------------------------
  // Round
  // -------------------------------------------------------------------------
  tick(dt) {
    this.wobble = Math.max(0, this.wobble - dt);
    this.ouch = Math.max(0, this.ouch - dt);
    for (const b of this.bolts) b.t += dt;
    this.bolts = this.bolts.filter(b => b.t < 0.14);
    if (this.waiting) return;
    this.banner = Math.max(0, this.banner - dt);

    const s = this.storm;
    for (const e of step(s, dt)) {
      if (e.type === 'hit') {
        this.ouch = 0.5;
        this.shake(0.8);
        this.burst(e.word.x, this.height - SERVER_H, '#ff6b6b', 20, 240);
        this.audio?.thump();
      } else if (e.type === 'wave') {
        this.banner = 1.7;
        this.float(`Wave bonus +${e.bonus}`, WIDTH / 2, this.height * 0.52, '#ffe27a', 28);
        this.audio?.chime();
      } else {
        this.audio?.crash();
        this.field.blur(); // closes the phone's keyboard, so the result has room
        this.finish({
          title: 'Server down!',
          score: s.score || null,
          note: `${typingSpeed(s)} words a minute · ${accuracy(s)}% accurate · wave ${s.wave}`
        });
      }
    }
  }

  stats() {
    const s = this.storm;
    if (!s) return [];
    return [['Score', s.score], ['Wave', s.wave], ['Streak', s.streak], ['Bonus', `x${multiplier(s.streak)}`]];
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  /** Fits the play area above the phone's keyboard, which covers the page without resizing it. */
  _resize() {
    super._resize();
    const v = this.view;
    const vv = window.visualViewport;
    const bottom = Math.min(v.cssH, vv ? vv.offsetTop + vv.height : v.cssH);
    const top = v.navH + 46;
    const w = v.cssW - 20;
    const h = Math.max(120, bottom - top - 10);
    // Narrow screens use the height they have, and stay wide enough to read
    this.height = v.cssW < 700 ? Math.max(480, Math.min(900, (h / w) * WIDTH)) : HEIGHT;
    v.scale = Math.min(w / WIDTH, h / this.height);
    v.ox = (v.cssW - WIDTH * v.scale) / 2;
    v.oy = top + (h - this.height * v.scale) / 2;
  }

  wordY(w) {
    return TOP + w.p * (this.height - SERVER_H - TOP - WORD_H / 2);
  }

  draw(g) {
    const s = this.storm;
    if (!s) return;
    this.drawClouds(g);
    this.drawServer(g, s);
    for (const b of this.bolts) this.drawBolt(g, b);
    for (const w of s.words) if (w !== s.locked) this.drawWord(g, w, false);
    if (s.locked) this.drawWord(g, s.locked, true);

    const mid = this.height * 0.42;
    if (this.waiting && !this.isOver) {
      this.box(g, 90, mid - 66, 420, 132, 28, '#ffd23f', INK, 5);
      this.text(g, 'Tap to type', 300, mid - 20, 42, INK, { weight: 700 });
      this.text(g, 'The storm waits for your keyboard', 300, mid + 28, 23, INK);
      return;
    }
    if (this.banner > 0 && !this.isOver) {
      g.globalAlpha = Math.min(1, this.banner * 3);
      this.text(g, `Wave ${s.wave}`, 300, mid - 40, 64, INK, { weight: 700 });
      g.globalAlpha = 1;
    }
    if (!s.destroyed && !this.isOver) this.text(g, 'Type a word to zap it before it lands', 300, mid + 24, 28, INK);
  }

  drawClouds(g) {
    g.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let i = 0; i < 4; i++) {
      const x = ((i * 217 + this.time * (7 + i * 3)) % 760) - 80;
      const y = this.height * (0.12 + i * 0.19);
      g.beginPath();
      g.ellipse(x, y, 74, 24, 0, 0, Math.PI * 2);
      g.ellipse(x - 20, y - 18, 32, 26, 0, 0, Math.PI * 2);
      g.ellipse(x + 22, y - 14, 26, 20, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  drawWord(g, w, locked) {
    const width = wordWidth(w.text);
    const wob = locked && this.wobble ? Math.sin(this.wobble * 70) * 7 : 0;
    const x = w.x - width / 2 + wob;
    const y = this.wordY(w) - WORD_H / 2;
    const near = w.p > 0.78 && Math.sin(this.time * 14) > 0;
    g.globalAlpha = Math.min(1, w.p * 30 + 0.2);
    this.box(g, x, y + 5, width, WORD_H, 16, INK);
    const fill = locked ? '#ffd23f' : near ? '#ffb3b3' : PASTELS[w.text.length % PASTELS.length];
    this.box(g, x, y, width, WORD_H, 16, fill, INK, locked ? 5 : 3.5);
    const opts = { align: 'left', font: MONO, weight: 700 };
    const tx = x + (width - w.text.length * 16.8) / 2; // 28px JetBrains Mono is 16.8 wide
    const ty = y + WORD_H / 2 + 1;
    const done = w.text.slice(0, w.typed);
    if (done) this.text(g, done, tx, ty, 28, '#b58a10', opts);
    this.text(g, w.text.slice(w.typed), tx + (done ? g.measureText(done).width : 0), ty, 28, INK, opts);
    g.globalAlpha = 1;
  }

  drawBolt(g, b) {
    const y0 = this.height - SERVER_H - 14;
    g.beginPath();
    g.moveTo(300, y0);
    for (let i = 1; i < 6; i++) {
      const k = i / 6;
      const off = Math.sin(b.seed + i * 2.4) * 16;
      g.lineTo(300 + (b.x - 300) * k + off, y0 + (b.y - y0) * k);
    }
    g.lineTo(b.x, b.y);
    g.lineJoin = g.lineCap = 'round';
    g.globalAlpha = 1 - b.t / 0.14;
    g.strokeStyle = INK;
    g.lineWidth = b.big ? 13 : 8;
    g.stroke();
    g.strokeStyle = '#fff3a8';
    g.lineWidth = b.big ? 7 : 4;
    g.stroke();
    g.globalAlpha = 1;
  }

  drawServer(g, s) {
    const y = this.height - SERVER_H;
    const down = s.health <= 0;
    // Antenna the lightning comes from
    this.box(g, 294, y - 14, 12, 22, 4, INK);
    this.box(g, 20, y + 6, 560, SERVER_H - 8, 24, INK);
    this.box(g, 20, y, 560, SERVER_H - 8, 24, this.ouch || down ? '#ff8f8f' : '#3ecf9b', INK, 5);
    // Vents
    for (let i = 0; i < 3; i++) {
      this.box(g, 48, y + 24 + i * 16, 90, 8, 4, 'rgba(11, 18, 48, 0.35)');
    }
    // Face
    const blink = this.time % 3.4 < 0.12;
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.lineCap = 'round';
    for (const x of [268, 332]) {
      if (this.ouch || down) {
        g.beginPath();
        g.moveTo(x - 9, y + 24);
        g.lineTo(x + 9, y + 42);
        g.moveTo(x + 9, y + 24);
        g.lineTo(x - 9, y + 42);
        g.stroke();
      } else this.box(g, x - 7, blink ? y + 32 : y + 22, 14, blink ? 5 : 22, 7, INK);
    }
    g.beginPath();
    if (this.ouch || down) g.arc(300, y + 72, 11, Math.PI * 1.15, Math.PI * 1.85);
    else g.arc(300, y + 48, 14, Math.PI * 0.15, Math.PI * 0.85);
    g.stroke();
    // One lamp for each hit left
    for (let i = 0; i < MAX_HEALTH; i++) {
      const on = i < s.health;
      g.beginPath();
      g.arc(420 + i * 32, y + 44, 11, 0, Math.PI * 2);
      g.fillStyle = on ? '#fff3a8' : 'rgba(11, 18, 48, 0.45)';
      g.fill();
      g.lineWidth = 4;
      g.stroke();
    }
  }

  getControlsGuide() {
    return [
      { label: 'Zap a word', keys: 'Type it. The first letter locks on' },
      { label: 'Let go of a word', keys: 'Backspace or Escape' },
      { label: 'Capitals', keys: 'Not needed' },
      { label: 'Touch', keys: 'Tap the game to open your keyboard' }
    ];
  }
}
