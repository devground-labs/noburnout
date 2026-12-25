export const LANES = 4;
export const PERFECT = 0.055; // seconds either side of a note
export const GOOD = 0.125;
export const MAX_HEALTH = 100;
const MIN_GAP = 0.3; // between two notes of a lane, so their windows never overlap
const TAIL = 1.6;
const LANE_OF = [0, 0, 1, 1, 2, 3, 3, 3]; // higher notes further right

/**
 * One song per mode. `form` names a theme for every four bars and `levels` how busy it is, so themes
 * come back and the song has quiet and loud parts. Chords are steps of the scale.
 */
export const SONGS = {
  Chill: {
    bpm: 88, lead: 6, approach: 2.1, miss: 4, seed: 16, root: 60, scale: [0, 2, 4, 5, 7, 9, 11],
    chords: [0, 5, 3, 4], form: 'ABACBA', levels: [0, 0, 1, 0, 1, 1], kick: 'x...x...', bass: 'x...x.x.'
  },
  Groove: {
    bpm: 112, lead: 8, approach: 1.7, miss: 5, seed: 38, root: 57, scale: [0, 2, 3, 5, 7, 9, 10],
    chords: [0, 3, 6, 4], form: 'ABACBACA', levels: [0, 1, 2, 2, 1, 2, 2, 2], kick: 'x.x.x.x.', bass: 'x..xx.x.'
  },
  Rush: {
    bpm: 144, lead: 8, approach: 1.35, miss: 6, seed: 28, root: 62, scale: [0, 2, 3, 5, 7, 8, 10],
    chords: [0, 5, 2, 6], form: 'ABACABCBA', levels: [1, 1, 2, 3, 1, 2, 3, 2, 3], kick: 'x.x.x.x.', bass: 'xxxxxxxx'
  }
};

// Eighth notes of one bar, from easy to busy
const RHYTHMS = [
  ['x...x...', 'x...x.x.', 'x.x.x...'],
  ['x.x.x.x.', 'x..x..x.', 'x.x.x.xx', 'xx..x.x.'],
  ['x.xxx.x.', 'xx.xx.x.', 'x.xx..xx', 'x..xx.xx'],
  ['xxxxx.x.', 'x.xxx.xx', 'xxx.xxx.', 'xx.xxxxx']
];

const seeded = n => () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
const frequency = midi => 440 * 2 ** ((midi - 69) / 12);

/** A two-bar tune: its rhythm and its steps above the chord. */
function makeTheme(rng, level) {
  const pick = list => list[Math.floor(rng() * list.length)];
  const rhythm = pick(RHYTHMS[level]) + pick(RHYTHMS[level]);
  let step = pick([0, 2, 4]);
  return [...rhythm].map((c, i) => {
    if (c !== 'x') return null;
    // Chord notes on the beat, a neighbour in between
    step = i % 2 ? step + pick([-1, 1]) : pick([0, 2, 4, 7].filter(s => Math.abs(s - step) <= 4));
    return (step = Math.max(0, Math.min(7, step)));
  });
}

/** Writes a mode's song. The same mode always gives the same song. */
export function compose(mode) {
  const spec = SONGS[mode];
  const rng = seeded(spec.seed);
  const beat = 60 / spec.bpm;
  const start = spec.lead * beat;
  const bars = spec.form.length * 4;
  const themes = {};
  const notes = [];
  const backing = [];
  const laneFree = Array(LANES).fill(-1); // when each lane had its last note
  const pitch = degree => frequency(spec.root + spec.scale[degree % 7] + 12 * Math.floor(degree / 7));
  const add = (t, wanted, degree) => {
    for (const d of [0, 1, -1, 2, -2, 3, -3]) {
      const lane = wanted + d;
      if (lane < 0 || lane >= LANES || t - laneFree[lane] < MIN_GAP) continue;
      laneFree[lane] = t;
      notes.push({ t, lane, freq: pitch(degree) });
      return;
    }
  };

  for (let i = 1; i <= 4; i++) backing.push({ t: start - i * beat, kind: 'count' });
  for (let bar = 0; bar < bars; bar++) {
    const part = Math.floor(bar / 4);
    const level = spec.levels[part];
    const name = spec.form[part] + level;
    const theme = (themes[name] ??= makeTheme(rng, level));
    const chord = spec.chords[bar % 4];
    const last = bar === bars - 1;
    for (let i = 0; i < 8; i++) {
      const t = start + (bar * 4 + i / 2) * beat;
      const step = last ? (i ? null : 0) : theme[(bar % 2) * 8 + i];
      if (step !== null) {
        const lane = LANE_OF[step];
        const degree = last ? 7 : chord + step;
        add(t, lane, degree);
        // Two at once on the first beat of a bar in busy parts
        if (i === 0 && (last || level >= 2 || (level === 1 && bar % 4 === 0))) add(t, (lane + 2) % LANES, degree + 2);
      }
      if (last && i) continue;
      if (spec.kick[i] === 'x') backing.push({ t, kind: 'kick' });
      if (i === 2 || i === 6) backing.push({ t, kind: 'snare' });
      if (i % 2 && level) backing.push({ t, kind: 'hat' });
      if (spec.bass[i] === 'x') backing.push({ t, kind: 'bass', freq: pitch(last ? 0 : chord) / 4, dur: beat * 0.45 });
    }
  }
  backing.sort((a, b) => a.t - b.t);
  return { ...spec, beat, start, notes, backing, length: start + bars * 4 * beat - 3 * beat + TAIL };
}

export const multiplier = combo => (combo >= 50 ? 4 : combo >= 25 ? 3 : combo >= 10 ? 2 : 1);

/** One run through a song. Time only moves through advance(), so a paused game stands still. */
export class Performance {
  constructor(song) {
    this.song = song;
    this.notes = song.notes.map(n => ({ ...n, state: null })); // 'perfect' | 'good' | 'miss'
    this.t = 0;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.health = MAX_HEALTH;
    this.count = { perfect: 0, good: 0, miss: 0 };
  }

  get failed() {
    return this.health <= 0;
  }

  get done() {
    return this.failed || this.t >= this.song.length;
  }

  /** Moves the song on. Returns the notes that went by unplayed. */
  advance(dt) {
    this.t += dt;
    const missed = [];
    for (const n of this.notes) {
      if (n.t + GOOD >= this.t) break;
      if (n.state || this.failed) continue;
      n.state = 'miss';
      this.count.miss++;
      this.combo = 0;
      this.heal(-this.song.miss);
      missed.push(n);
    }
    return missed;
  }

  /** A lane is hit at a time. Returns { type: 'perfect' | 'good' | 'stray', note, points }. */
  press(lane, t = this.t) {
    const note = this.notes.find(n => n.lane === lane && !n.state && Math.abs(n.t - t) <= GOOD);
    if (!note) {
      // Costs a little, or drumming on every lane would win. Trying the lanes before the song is free.
      if (t > this.song.start - 1 && t < this.notes.at(-1).t) this.heal(-2);
      return { type: 'stray', note: null, points: 0 };
    }
    const type = Math.abs(note.t - t) <= PERFECT ? 'perfect' : 'good';
    note.state = type;
    this.count[type]++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.heal(type === 'perfect' ? 3 : 1.5);
    const points = (type === 'perfect' ? 100 : 50) * multiplier(this.combo);
    this.score += points;
    return { type, note, points };
  }

  heal(amount) {
    this.health = Math.max(0, Math.min(MAX_HEALTH, this.health + amount));
  }

  /** 0 to 100, over the notes so far. */
  get accuracy() {
    const { perfect, good, miss } = this.count;
    const all = perfect + good + miss;
    return all ? Math.round(((perfect + good * 0.6) / all) * 100) : 0;
  }
}

/** The score of a run with nothing but perfect hits. */
export function maxScore(song) {
  let sum = 0;
  for (let combo = 1; combo <= song.notes.length; combo++) sum += 100 * multiplier(combo);
  return sum;
}
