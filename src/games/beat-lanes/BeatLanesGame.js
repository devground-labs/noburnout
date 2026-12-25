import { CanvasGame, INK } from '../../framework/CanvasGame.js';
import { LANES, MAX_HEALTH, Performance, compose, multiplier } from './logic.js';

const TRACK_X = 40;
const LANE_W = 130;
const TRACK_TOP = 52;
const HIT_Y = 742;
const COLORS = ['#ff5d73', '#ffb21f', '#1cc6a0', '#3f8cff'];
const TINTS = ['#ffe6ea', '#fff2d3', '#dcf8f0', '#e2edff'];
const CODES = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3 };
const LABELS = ['D', 'F', 'J', 'K'];
const AHEAD = 0.15; // seconds the backing is handed to the sound card early, so that it keeps time
const laneX = lane => TRACK_X + (lane + 0.5) * LANE_W;

export class BeatLanesGame extends CanvasGame {
  constructor() {
    super({
      id: 'beat-lanes',
      name: 'Beat Lanes',
      subtitle: 'You Play the Tune',
      description: 'Notes fall down four lanes. Hit each one as it reaches the line, and the tune comes out of your fingers. Long combos multiply your score.',
      icon: '🎵',
      genre: 'Rhythm',
      modes: ['Chill', 'Groove', 'Rush'],
      width: 600,
      height: 880,
      background: ['#7657e8', '#ff9cc2']
    });
    this.play = null;
    this._onKey = this._onKey.bind(this);
  }

  async init(engine) {
    await super.init(engine);
    window.addEventListener('keydown', this._onKey);
  }

  destroy() {
    super.destroy();
    window.removeEventListener('keydown', this._onKey);
  }

  reset() {
    this.song = compose(this.currentMode);
    this.play = new Performance(this.song);
    this.nextBacking = 0;
    this.tickedAt = performance.now();
    this.fingers = new Map(); // pointer id > lane
    this.glow = Array(LANES).fill(0);
    this.verdict = { text: '', color: '', t: 9 };
  }

  // -------------------------------------------------------------------------
  // Input: judged at the moment of the event, not at the next frame
  // -------------------------------------------------------------------------
  _onKey(e) {
    const lane = CODES[e.code];
    if (lane === undefined || !this.accepting || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, textarea, select')) return;
    this.hit(lane, e.timeStamp);
  }

  pointerDown(p, e) {
    const lane = Math.max(0, Math.min(LANES - 1, Math.floor((p.x - TRACK_X) / LANE_W)));
    this.fingers.set(p.id, lane);
    this.hit(lane, e?.timeStamp);
  }

  pointerUp(p) {
    this.fingers.delete(p.id);
  }

  hit(lane, at = performance.now()) {
    const since = Math.max(-0.05, Math.min(0.1, (at - this.tickedAt) / 1000));
    const r = this.play.press(lane, this.play.t + since);
    if (r.type === 'stray') {
      this.voice(140, 0, 0.05, 'triangle', 0.08);
      return;
    }
    const perfect = r.type === 'perfect';
    this.voice(r.note.freq, 0, 0.45, 'triangle', perfect ? 0.26 : 0.19);
    this.voice(r.note.freq * 2, 0, 0.22, 'sine', perfect ? 0.1 : 0.05);
    this.glow[lane] = 1;
    this.verdict = { text: perfect ? 'Perfect' : 'Good', color: perfect ? '#7657e8' : '#0f8f73', t: 0 };
    this.burst(laneX(lane), HIT_Y, COLORS[lane], perfect ? 14 : 7, perfect ? 260 : 180);
    if (perfect) this.burst(laneX(lane), HIT_Y, '#ffffff', 5, 200);
    const { combo } = this.play;
    if (multiplier(combo) > multiplier(combo - 1)) this.float(`Combo! x${multiplier(combo)}`, 300, 400, '#ffe27a', 46);
  }

  // -------------------------------------------------------------------------
  // Round
  // -------------------------------------------------------------------------
  tick(dt) {
    const { play } = this;
    const missed = play.advance(dt);
    this.tickedAt = performance.now();
    this.playBacking();
    this.verdict.t += dt;
    this.glow = this.glow.map(v => Math.max(0, v - dt * 5));
    if (missed.length) {
      this.verdict = { text: 'Miss', color: '#c2334d', t: 0 };
      this.shake(0.15);
    }
    if (play.done) this.end();
  }

  end() {
    const { play, song } = this;
    const { accuracy, failed } = play;
    if (failed) this.audio?.crash();
    else this.audio?.victory();
    this.finish({
      title: failed ? 'The music stopped' : accuracy >= 95 ? 'Superb!' : 'Song complete!',
      score: play.score || null,
      note: failed
        ? `${Math.round((play.t / song.length) * 100)}% of the song · ${accuracy}% accurate. Hits bring your energy back.`
        : `${accuracy}% accurate · best combo ${play.bestCombo} · ${play.count.miss} missed`
    });
  }

  stats() {
    const { play } = this;
    if (!play) return [];
    return [['Score', play.score], ['Combo', play.combo], ['Bonus', `x${multiplier(play.combo)}`]];
  }

  // -------------------------------------------------------------------------
  // Sound
  // -------------------------------------------------------------------------
  /** Starts the drums and bass that are due soon, at their exact time on the song clock. */
  playBacking() {
    const { backing } = this.song;
    const ctx = this.audio?.ctx;
    const late = Math.min(0.1, ctx?.outputLatency || 0);
    while (backing[this.nextBacking]?.t < this.play.t + AHEAD) {
      const b = backing[this.nextBacking++];
      const wait = Math.max(0, b.t - this.play.t - late);
      if (b.kind === 'kick') this.voice(130, wait, 0.16, 'sine', 0.4, 45);
      else if (b.kind === 'bass') this.voice(b.freq, wait, b.dur, 'triangle', 0.24);
      else if (b.kind === 'count') this.voice(980, wait, 0.07, 'square', 0.08);
      else this.hiss(wait, b.kind === 'snare');
    }
  }

  /** A plucked note `wait` seconds from now, sliding to another pitch if asked. */
  voice(freq, wait, dur, type, vol, slideTo) {
    const a = this.audio;
    if (!a?.enabled || !a.ctx) return;
    const at = a.ctx.currentTime + wait;
    const osc = a.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    this.envelope(osc, at, dur, vol);
  }

  /** Snare or hi-hat. */
  hiss(wait, snare) {
    const a = this.audio;
    if (!a?.enabled || !a.ctx) return;
    const at = a.ctx.currentTime + wait;
    const dur = snare ? 0.13 : 0.04;
    const filter = a.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = snare ? 1400 : 6500;
    const noise = a._noise(dur);
    noise.connect(filter);
    this.envelope(filter, at, dur, snare ? 0.13 : 0.07, noise);
  }

  envelope(node, at, dur, vol, source = node) {
    const a = this.audio;
    const gain = a.ctx.createGain();
    gain.gain.setValueAtTime(vol, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
    node.connect(gain);
    gain.connect(a.masterGain);
    source.start(at);
    source.stop(at + dur);
  }

  // -------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------
  isHeld(lane) {
    if ([...this.fingers.values()].includes(lane)) return true;
    return Object.keys(CODES).some(c => CODES[c] === lane && this.input?.isDown(c));
  }

  noteY(t) {
    return HIT_Y - ((t - this.play.t) / this.song.approach) * (HIT_Y - TRACK_TOP + 30);
  }

  draw(g) {
    if (!this.play) return;
    this.drawBars(g);
    this.box(g, TRACK_X, TRACK_TOP + 8, LANE_W * LANES, 820, 28, INK);
    g.save();
    g.beginPath();
    g.roundRect(TRACK_X, TRACK_TOP, LANE_W * LANES, 820, 28);
    g.clip();
    this.drawTrack(g);
    this.drawWords(g);
    for (const n of this.play.notes) {
      const y = this.noteY(n.t);
      if (y < TRACK_TOP - 40) break;
      if (y < 910 && n.state !== 'perfect' && n.state !== 'good') this.drawNote(g, n, y);
    }
    g.restore();
    this.box(g, TRACK_X, TRACK_TOP, LANE_W * LANES, 820, 28, null, INK, 5);
    if (this.play.t < this.song.start && !this.isOver) this.drawHint(g);
  }

  /** Energy, and how far the song is. */
  drawBars(g) {
    const { play, song } = this;
    const k = play.health / MAX_HEALTH;
    this.box(g, TRACK_X, 4, 520, 26, 13, 'rgba(11, 18, 48, 0.5)');
    if (k > 0) this.box(g, TRACK_X, 4, Math.max(26, 520 * k), 26, 13, k > 0.5 ? '#3fe0ac' : k > 0.25 ? '#ffcb2e' : '#ff6b7f');
    this.box(g, TRACK_X, 4, 520, 26, 13, null, INK, 4);
    this.text(g, 'Energy', 300, 18, 21, k > 0.5 ? INK : '#fff');
    this.box(g, TRACK_X, 37, 520, 7, 3.5, 'rgba(255, 255, 255, 0.35)');
    this.box(g, TRACK_X, 37, Math.max(7, 520 * Math.min(1, play.t / song.length)), 7, 3.5, '#fff');
  }

  drawTrack(g) {
    const { play, song } = this;
    for (let lane = 0; lane < LANES; lane++) {
      const x = TRACK_X + lane * LANE_W;
      g.fillStyle = TINTS[lane];
      g.fillRect(x, TRACK_TOP, LANE_W, 820);
      const glow = Math.max(this.glow[lane], this.isHeld(lane) ? 0.35 : 0);
      if (glow) {
        const light = g.createLinearGradient(0, HIT_Y, 0, 260);
        light.addColorStop(0, COLORS[lane]);
        light.addColorStop(1, TINTS[lane]);
        g.globalAlpha = glow * 0.7;
        g.fillStyle = light;
        g.fillRect(x, 260, LANE_W, HIT_Y - 260);
        g.globalAlpha = 1;
      }
    }
    // A line for every beat rolls down with the notes
    g.fillStyle = 'rgba(11, 18, 48, 0.09)';
    for (let i = Math.floor((play.t - song.start) / song.beat); ; i++) {
      const y = this.noteY(song.start + i * song.beat);
      if (y < TRACK_TOP) break;
      g.fillRect(TRACK_X, y - (i % 4 ? 1.5 : 3), LANE_W * LANES, i % 4 ? 3 : 6);
    }
    for (let lane = 1; lane < LANES; lane++) g.fillRect(TRACK_X + lane * LANE_W - 2, TRACK_TOP, 4, 820);

    // The line to hit, swelling with the beat
    const swell = 1 - (((play.t / song.beat) % 1) + 1) % 1;
    this.box(g, TRACK_X - 10, HIT_Y - 6, LANE_W * LANES + 20, 12, 0, INK);
    for (let lane = 0; lane < LANES; lane++) {
      const held = this.isHeld(lane);
      const w = 116 + swell * 6 - (held ? 10 : 0);
      const h = 52 + swell * 4 - (held ? 8 : 0);
      this.box(g, laneX(lane) - w / 2, HIT_Y - h / 2, w, h, 26, held ? COLORS[lane] : '#fff', INK, 5);
      this.box(g, laneX(lane) - 27, 796 + (held ? 4 : 0), 54, 54, 14, held ? COLORS[lane] : '#fff', INK, 4);
      this.text(g, LABELS[lane], laneX(lane), 824 + (held ? 4 : 0), 30, INK, { weight: 700 });
    }
  }

  /** Combo and verdict, behind the notes. */
  drawWords(g) {
    const { play, verdict: v } = this;
    if (play.combo >= 5) {
      g.globalAlpha = 0.28;
      this.text(g, play.combo, 300, 330, 150, INK, { weight: 700 });
      this.text(g, 'combo', 300, 425, 40, INK);
      g.globalAlpha = 1;
    }
    if (v.t < 0.5) {
      g.globalAlpha = Math.min(1, (0.5 - v.t) * 5);
      this.text(g, v.text, 300, 590, 58 + 16 * Math.max(0, 1 - v.t * 10), v.color, { weight: 700 });
      g.globalAlpha = 1;
    }
  }

  drawNote(g, n, y) {
    const x = laneX(n.lane);
    const missed = n.state === 'miss';
    if (missed) g.globalAlpha = 0.35;
    this.box(g, x - 54, y - 18, 108, 44, 22, INK);
    this.box(g, x - 54, y - 23, 108, 44, 22, missed ? '#9aa3bd' : COLORS[n.lane], INK, 5);
    this.box(g, x - 36, y - 15, 72, 9, 4.5, 'rgba(255, 255, 255, 0.55)');
    g.globalAlpha = 1;
  }

  drawHint(g) {
    this.box(g, 66, 238, 468, 190, 28, INK);
    this.box(g, 66, 230, 468, 190, 28, '#fff', INK, 5);
    this.text(g, 'Hit each note on the line', 300, 272, 33, INK, { weight: 700, maxWidth: 440 });
    this.text(g, 'Tap the lanes, or press D F J K', 300, 318, 27, INK, { maxWidth: 440 });
    const beats = Math.ceil((this.song.start - this.play.t) / this.song.beat);
    this.text(g, beats > 4 ? 'Get ready' : beats, 300, 374, beats > 4 ? 32 : 54, '#7657e8', { weight: 700 });
  }

  getControlsGuide() {
    return [
      { label: 'Hit the four lanes', keys: 'D F J K, or the arrows ← ↓ ↑ →' },
      { label: 'Touch', keys: 'Tap a lane. Use both thumbs' },
      { label: 'Perfect or good', keys: 'The closer to the line, the more points' },
      { label: 'Energy', keys: 'Misses drain it, hits bring it back' }
    ];
  }
}
