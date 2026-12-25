import { CanvasGame, INK } from '../../framework/CanvasGame.js';
import { LENGTH, Run, TRIES, keyMarks, mark } from './logic.js';
import { CLASSIC, TECH } from './words.js';

const CELL = 86;
const ROW = 84;
const TILE = 74;
const BOARD_X = (600 - LENGTH * CELL) / 2 + CELL / 2; // centre of the first tile
const BOARD_Y = 60;
const FLIP = 0.3; // seconds one tile takes to turn over
const STAGGER = 0.16; // between one tile and the next
const REVEAL = STAGGER * (LENGTH - 1) + FLIP;
const FILL = { right: '#1fc79b', moved: '#ffcb2e', none: '#d8cbbb' };
const CHEERS = ['First try!', 'Brilliant!', 'Great!', 'Nice one!', 'Good work!', 'Just in time!'];

// On-screen keyboard: hit areas touch each other, the drawn keys are a little smaller
const KEYS = [];
const KEY_H = 92;
['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((row, r) => {
  [...row].forEach((id, i) => KEYS.push({ id, x: (600 - row.length * 60) / 2 + i * 60, y: 608 + r * KEY_H, w: 60 }));
});
KEYS.push({ id: 'Enter', x: 0, y: 608 + 2 * KEY_H, w: 90 }, { id: 'Backspace', x: 510, y: 608 + 2 * KEY_H, w: 90 });

export class CodeWordGame extends CanvasGame {
  constructor() {
    super({
      id: 'code-word',
      name: 'Code Word',
      subtitle: 'Crack the Five-Letter Code',
      description: 'Find the hidden five-letter word in six guesses. Every word you solve brings the next one, until you miss.',
      icon: '🔤',
      genre: 'Word Puzzle',
      modes: ['Classic', 'Tech'],
      width: 600,
      height: 890,
      background: ['#ff9f7a', '#ffe2b3']
    });
    this.run = null;
    this._onKey = this._onKey.bind(this);
  }

  async init(engine) {
    await super.init(engine);
    window.addEventListener('keydown', this._onKey);
  }

  destroy() {
    // A run left halfway still counts for the words it solved
    if (this.isRunning && !this.isOver && this.run?.solved) {
      this.saveBest(this.run.solved);
      this.reportScore(this.run.solved);
    }
    super.destroy();
    window.removeEventListener('keydown', this._onKey);
  }

  reset() {
    this.run = new Run(this.currentMode === 'Tech' ? TECH : CLASSIC);
    this.bestRun = this.best() ?? 0;
    this.pop = 0; // of the last typed letter
    this.nudge = 0; // of the row, when a guess is too short
    this.tapped = { id: '', t: 0 };
    this.startWord(this.currentMode === 'Tech' ? 'Guess the five-letter tech word' : 'Guess the five-letter word');
  }

  startWord(message) {
    this.keys = {};
    this.message = message;
    this.setPhase('play');
  }

  /** play > reveal > play, or > solved > play (next word), or > missed > result card */
  setPhase(phase) {
    this.phase = phase;
    this.phaseTime = 0;
    this.flipped = 0;
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------
  _onKey(e) {
    if (!this.accepting || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, textarea, select')) return;
    const letter = /^[a-z]$/i.test(e.key);
    if (!letter && e.key !== 'Enter' && e.key !== 'Backspace') return;
    if (letter) document.activeElement?.blur?.(); // a clicked navbar button would react to Enter
    else if (e.target.closest?.('button, a')) return;
    e.preventDefault();
    if (e.repeat && e.key !== 'Backspace') return;
    this.press(letter ? e.key.toLowerCase() : e.key);
  }

  pointerDown(p) {
    const key = KEYS.find(k => p.x >= k.x && p.x < k.x + k.w && p.y >= k.y && p.y < k.y + KEY_H);
    if (key) this.press(key.id);
    else if (this.phase === 'solved') this.press('Enter');
  }

  /** A letter, 'Enter' or 'Backspace', from either keyboard. */
  press(id) {
    this.tapped = { id, t: 0.14 };
    if (this.phase === 'solved') {
      if (id === 'Enter' && this.phaseTime > 0.4) this.nextWord();
    } else if (id === 'Enter') {
      this.submit();
    } else if (id === 'Backspace') {
      if (this.run.erase()) this.audio?.beep(260, 0.05, 'triangle', 0.12);
    } else if (this.run.type(id)) {
      this.pop = 0.12;
      this.audio?.click();
    }
  }

  submit() {
    if (this.phase !== 'play') return;
    if (!this.run.submit()) {
      this.nudge = 0.35;
      this.message = 'Type five letters first';
      this.audio?.beep(150, 0.12, 'square', 0.12);
      return;
    }
    this.message = '';
    this.setPhase('reveal');
  }

  // -------------------------------------------------------------------------
  // Round
  // -------------------------------------------------------------------------
  tick(dt) {
    this.phaseTime += dt;
    this.pop = Math.max(0, this.pop - dt);
    this.nudge = Math.max(0, this.nudge - dt);
    this.tapped.t -= dt;
    if (this.phase === 'reveal') this.tickReveal();
    else if (this.phase === 'solved' && this.phaseTime > 1.8) this.nextWord();
    else if (this.phase === 'missed' && this.phaseTime > 2.2) this.end(`The word was ${this.run.answer.toUpperCase()}`);
  }

  tickReveal() {
    const { run } = this;
    const row = run.guesses.length - 1;
    const marks = mark(run.guesses[row], run.answer);
    while (this.flipped < LENGTH && this.phaseTime > this.flipped * STAGGER + FLIP / 2) {
      this.audio?.beep({ right: 660, moved: 440, none: 220 }[marks[this.flipped]], 0.1, 'triangle', 0.18);
      this.flipped++;
    }
    if (this.phaseTime < REVEAL) return;
    this.keys = keyMarks(run.guesses, run.answer);
    if (run.state === 'guessing') {
      this.setPhase('play');
    } else if (run.state === 'solved') {
      this.setPhase('solved');
      this.message = `${CHEERS[row]} Here comes the next word`;
      this.audio?.chime();
      for (let i = 0; i < LENGTH; i++) this.burst(BOARD_X + i * CELL, BOARD_Y + row * ROW, i % 2 ? '#ffcb2e' : '#1fc79b', 8, 220);
      this.float('+1', 300, BOARD_Y + row * ROW, '#fff', 44);
    } else {
      this.setPhase('missed');
      this.message = `It was ${run.answer.toUpperCase()}`;
      this.shake(0.4);
      this.audio?.thump();
    }
  }

  nextWord() {
    if (this.run.next()) this.startWord(`Word ${this.run.solved + 1}`);
    else this.end('You solved every word!');
  }

  end(title) {
    const { solved } = this.run;
    if (!solved) {
      this.finish({ title, note: 'No word solved this time. Try a guess with lots of vowels first.' });
      return;
    }
    this.finish({ title, score: solved, note: solved === 1 ? 'word solved' : 'words solved in a row' });
  }

  stats() {
    const { run } = this;
    if (!run) return [];
    return [['Solved', run.solved], ['Best', Math.max(this.bestRun, run.solved)], ['Guess', `${Math.min(TRIES, run.guesses.length + (this.phase === 'play' ? 1 : 0))}/${TRIES}`]];
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  draw(g) {
    const { run } = this;
    if (!run) return;
    this.box(g, 60, 12, 480, 520, 30, INK);
    this.box(g, 60, 4, 480, 520, 30, '#fff8ec', INK, 5);
    for (let r = 0; r < TRIES; r++) this.drawRow(g, run, r);
    if (!run.solved && !run.guesses.length) this.drawLegend(g);

    if (this.message) {
      this.box(g, 40, 540, 520, 52, 26, INK);
      this.text(g, this.message, 300, 567, 28, '#fff', { maxWidth: 490 });
    }
    for (const k of KEYS) this.drawKey(g, k);
  }

  drawRow(g, run, r) {
    const guess = run.guesses[r];
    const current = r === run.guesses.length && this.phase !== 'solved' && this.phase !== 'missed';
    const letters = guess ?? (current ? run.typed : '');
    const revealing = this.phase === 'reveal' && r === run.guesses.length - 1;
    const marks = guess && mark(guess, run.answer);
    const wob = current && this.nudge ? Math.sin(this.nudge * 60) * 8 : 0;
    for (let i = 0; i < LENGTH; i++) {
      const flip = revealing ? Math.max(0, Math.min(1, (this.phaseTime - i * STAGGER) / FLIP)) : 1;
      let hop = 0;
      if (this.phase === 'solved' && r === run.guesses.length - 1) {
        hop = -16 * Math.max(0, Math.sin(Math.min(Math.PI, Math.max(0, this.phaseTime * 9 - i * 0.7))));
      }
      g.save();
      g.translate(BOARD_X + i * CELL + wob, BOARD_Y + r * ROW + hop);
      g.scale(1, Math.max(0.04, Math.abs(1 - flip * 2)));
      if (current && this.pop && i === letters.length - 1) g.scale(1 + this.pop, 1 + this.pop);
      this.drawTile(g, letters[i], marks && flip > 0.5 ? marks[i] : null, current && i === letters.length);
      g.restore();
    }
  }

  /** The shape tells the mark without colour: circle, diamond, small flat square. */
  drawTile(g, letter, m, next) {
    const half = TILE / 2;
    if (m === 'right') {
      this.disc(g, 0, 4, half + 1, INK);
      this.disc(g, 0, 0, half + 1, FILL.right, 4);
    } else if (m === 'moved') {
      this.diamond(g, 0, 4, 58, INK);
      this.diamond(g, 0, 0, 58, FILL.moved, 4);
    } else if (m === 'none') {
      this.box(g, -28, -28, 56, 56, 12, FILL.none);
    } else if (letter) {
      this.box(g, -half, -half, TILE, TILE, 18, '#fff', INK, 4);
    } else {
      this.box(g, -half, -half, TILE, TILE, 18, next ? '#fff' : '#f6e9d3', next ? INK : '#dfcbab', 3);
    }
    if (letter) this.text(g, letter.toUpperCase(), 0, 2, m === 'none' ? 34 : 42, m === 'none' ? '#665b4e' : INK, { weight: 700 });
  }

  disc(g, x, y, r, fill, line = 0) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
    if (!line) return;
    g.strokeStyle = INK;
    g.lineWidth = line;
    g.stroke();
  }

  diamond(g, x, y, side, fill, line = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    this.box(g, -side / 2, -side / 2, side, side, side / 6, fill, line ? INK : null, line);
    g.restore();
  }

  drawLegend(g) {
    this.box(g, 82, 270, 436, 236, 24, '#ffeccb', INK, 4);
    const rows = [
      ['right', 'Right letter, right spot'],
      ['moved', 'In the word, other spot'],
      ['none', 'Not in the word']
    ];
    rows.forEach(([m, label], i) => {
      const y = 312 + i * 76;
      g.save();
      g.translate(132, y);
      g.scale(0.72, 0.72);
      this.drawTile(g, 'a', m, false);
      g.restore();
      this.text(g, label, 178, y + 1, 27, INK, { align: 'left', maxWidth: 325 });
    });
  }

  drawKey(g, k) {
    const m = this.keys[k.id];
    const down = this.tapped.id === k.id && this.tapped.t > 0 ? 5 : 0;
    const x = k.x + 3;
    const w = k.w - 6;
    const h = KEY_H - 14;
    const y = k.y + down;
    const cx = k.x + k.w / 2;
    this.box(g, x, k.y + 6, w, h, 13, INK);
    const plain = k.id.length > 1 ? '#ffd9b8' : '#fff';
    this.box(g, x, y, w, h, 13, m ? FILL[m] : plain, INK, 3);
    if (k.id === 'Enter') {
      this.text(g, 'Enter', cx, y + h / 2, 27, INK);
    } else if (k.id === 'Backspace') {
      g.beginPath();
      g.moveTo(cx + 22, y + h / 2);
      g.lineTo(cx - 20, y + h / 2);
      g.moveTo(cx - 6, y + h / 2 - 14);
      g.lineTo(cx - 20, y + h / 2);
      g.lineTo(cx - 6, y + h / 2 + 14);
      g.strokeStyle = INK;
      g.lineWidth = 6;
      g.lineCap = g.lineJoin = 'round';
      g.stroke();
    } else {
      this.text(g, k.id.toUpperCase(), cx, y + h / 2 - (m ? 10 : 0), 32, m === 'none' ? '#665b4e' : INK);
      if (m === 'right') this.disc(g, cx, y + h - 17, 7, INK);
      else if (m === 'moved') this.diamond(g, cx, y + h - 17, 12, INK);
      else if (m === 'none') this.box(g, cx - 10, y + h - 19, 20, 5, 2, '#665b4e');
    }
  }

  getControlsGuide() {
    return [
      { label: 'Type a guess', keys: 'A to Z, or tap the letters' },
      { label: 'Enter the guess', keys: 'Enter' },
      { label: 'Fix a letter', keys: 'Backspace, or tap the arrow' },
      { label: 'Circle', keys: 'Right letter, right spot' },
      { label: 'Diamond', keys: 'In the word, other spot' },
      { label: 'Flat square', keys: 'Not in the word' }
    ];
  }
}
