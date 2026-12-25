import { CLASSIC, CODE } from './words.js';

export const WIDTH = 600;
export const MAX_HEALTH = 5;
export const MAX_ON_SCREEN = 10;
export const CHAR_W = 17; // one letter of the word labels, in logical units
const PAD = 34;
const GAP = 8;

export const wordWidth = text => text.length * CHAR_W + PAD;

/** How hard a wave is. The gap after a word depends on its length, so the speed asked for is a steady one. */
export function waveSpec(wave, code = false) {
  const wpm = (22 + (wave - 1) * 6) * (code ? 0.75 : 1);
  return {
    count: Math.min(24, 6 + wave * 2),
    charTime: 12 / wpm, // seconds per character, at five characters a word
    fall: Math.max(2.5, 12.5 - wave * 0.5), // seconds from the top to the server
    minLen: Math.min(5, 2 + Math.ceil(wave / 3)),
    maxLen: (code ? 6 : 4) + wave
  };
}

export function createStorm(mode = 'Classic', rng = Math.random) {
  const s = {
    rng,
    code: mode === 'Code',
    words: [], // { text, x (centre), p (0 top, 1 server), typed }
    locked: null,
    recent: [],
    health: MAX_HEALTH,
    score: 0,
    streak: 0, // words in a row without a typo
    destroyed: 0,
    keys: 0,
    correct: 0,
    typedInWord: 0, // letters after the first one of each word, and the time they took
    typingTime: 0,
    over: false
  };
  startWave(s, 1);
  return s;
}

function startWave(s, wave) {
  s.wave = wave;
  s.spec = waveSpec(wave, s.code);
  s.toSpawn = s.spec.count;
  s.breakTime = wave === 1 ? 0.8 : 1.8;
  s.spawnIn = 0;
}

/** A word whose first letter is not on screen yet, or null if every letter is taken. */
export function pickWord(s) {
  const taken = new Set(s.words.map(w => w.text[0].toLowerCase()));
  const free = (s.code ? CODE : CLASSIC).filter(t => !taken.has(t[0].toLowerCase()));
  const fits = free.filter(t => t.length >= s.spec.minLen && t.length <= s.spec.maxLen);
  const fresh = fits.filter(t => !s.recent.includes(t));
  const pool = [fresh, fits, free].find(p => p.length);
  return pool ? pool[Math.floor(s.rng() * pool.length)] : null;
}

function spawn(s) {
  const text = pickWord(s);
  if (!text) return false;
  const half = wordWidth(text) / 2;
  // Of a few random places, take the one with the most room around it
  let x = WIDTH / 2;
  let bestRoom = -Infinity;
  for (let i = 0; i < 8; i++) {
    const cx = half + GAP + s.rng() * (WIDTH - 2 * (half + GAP));
    const room = Math.min(...s.words.filter(w => w.p < 0.25).map(w => Math.abs(w.x - cx) - half - wordWidth(w.text) / 2), 1e3);
    if (room > bestRoom) [x, bestRoom] = [cx, room];
  }
  s.words.push({ text, x, p: 0, typed: 0 });
  s.recent = [...s.recent.slice(-30), text];
  s.toSpawn--;
  s.spawnIn = (text.length + 1) * s.spec.charTime;
  return true;
}

/** Moves time on. Returns what happened: { type: 'hit' | 'wave' | 'over', ... }. */
export function step(s, dt) {
  const events = [];
  if (s.over) return events;
  if (s.locked) s.typingTime += dt;
  for (const w of s.words) w.p += dt / s.spec.fall;
  for (const w of s.words.filter(w => w.p >= 1)) {
    s.words.splice(s.words.indexOf(w), 1);
    if (s.locked === w) s.locked = null;
    s.streak = 0;
    s.health--;
    events.push({ type: 'hit', word: w });
    if (s.health <= 0) {
      s.over = true;
      events.push({ type: 'over' });
      return events;
    }
  }
  if (s.breakTime > 0) {
    s.breakTime -= dt;
    return events;
  }
  s.spawnIn -= dt;
  if (!s.words.length) s.spawnIn = Math.min(s.spawnIn, 0.35); // fast typists need not wait
  if (s.toSpawn && s.spawnIn <= 0 && s.words.length < MAX_ON_SCREEN) spawn(s);
  if (!s.toSpawn && !s.words.length) {
    const bonus = s.wave * 50;
    s.score += bonus;
    events.push({ type: 'wave', wave: s.wave, bonus });
    startWave(s, s.wave + 1);
  }
  return events;
}

export const multiplier = streak => Math.min(4, 1 + Math.floor(streak / 8));

/** One typed character. Returns { type: 'letter' | 'word' | 'miss', word, points } or null if there was nothing to type. */
export function typeChar(s, ch) {
  if (s.over || !s.words.length) return null;
  const c = ch.toLowerCase();
  const word = s.locked ?? s.words.find(w => w.text[0].toLowerCase() === c);
  s.keys++;
  if (!word || word.text[word.typed].toLowerCase() !== c) {
    s.streak = 0;
    return { type: 'miss', word: word ?? null };
  }
  s.correct++;
  if (s.locked) s.typedInWord++;
  s.locked = word;
  word.typed++;
  if (word.typed < word.text.length) return { type: 'letter', word };
  s.locked = null;
  s.words.splice(s.words.indexOf(word), 1);
  s.streak++;
  s.destroyed++;
  const points = word.text.length * 10 * multiplier(s.streak);
  s.score += points;
  return { type: 'word', word, points };
}

/** Lets go of the locked word, which has to be typed from its start again. */
export function release(s) {
  if (!s.locked) return false;
  s.locked.typed = 0;
  s.locked = null;
  return true;
}

export const accuracy = s => (s.keys ? Math.round((s.correct / s.keys) * 100) : 0);
export const typingSpeed = s => (s.typedInWord ? Math.round(s.typedInWord / 5 / (Math.max(s.typingTime, 0.5) / 60)) : 0);

/** What changed in a text field: how many characters went from the end, and which came in. */
export function inputDiff(before, after) {
  let same = 0;
  while (same < before.length && before[same] === after[same]) same++;
  return { removed: before.length - same, added: after.slice(same) };
}
