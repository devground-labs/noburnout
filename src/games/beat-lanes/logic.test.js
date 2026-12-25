import test from 'node:test';
import assert from 'node:assert/strict';
import { GOOD, LANES, MAX_HEALTH, PERFECT, Performance, SONGS, compose, maxScore, multiplier } from './logic.js';

const modes = Object.keys(SONGS);
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('songs are the same every time, 60 to 75 seconds long, and get busier by mode', () => {
  let rate = 0;
  for (const mode of modes) {
    const song = compose(mode);
    assert.deepEqual(song, compose(mode));
    assert.ok(song.length >= 60 && song.length <= 75, `${mode} is ${song.length}s`);
    const r = song.notes.length / (song.notes.at(-1).t - song.start);
    assert.ok(r > rate, `${mode} ${r.toFixed(2)} notes a second`);
    rate = r;
  }
});

test('charts are playable', () => {
  for (const mode of modes) {
    const { notes, start, length, approach, beat, form, levels } = compose(mode);
    assert.equal(form.length, levels.length);
    assert.ok(near(notes[0].t, start) && start > approach, 'the first note can be seen coming');
    assert.ok(notes.at(-1).t + 1 < length);
    const last = Array(LANES).fill(-1);
    const used = new Set();
    for (const [i, n] of notes.entries()) {
      assert.ok(Number.isInteger(n.lane) && n.lane >= 0 && n.lane < LANES);
      assert.ok(n.freq > 200 && n.freq < 1400, `${n.freq}`);
      assert.ok(i === 0 || n.t >= notes[i - 1].t, 'in order');
      assert.ok(n.t - last[n.lane] > GOOD * 2, 'windows of a lane never overlap');
      assert.ok(notes.filter(m => near(m.t, n.t)).length <= 2, 'two fingers are enough');
      assert.ok(near(((n.t - start) / beat) * 2, Math.round(((n.t - start) / beat) * 2)), 'on the grid');
      last[n.lane] = n.t;
      used.add(n.lane);
    }
    assert.equal(used.size, LANES);
  }
});

test('backing is sorted and stays within the song', () => {
  for (const mode of modes) {
    const { backing, length } = compose(mode);
    backing.forEach((b, i) => assert.ok(b.t >= (i ? backing[i - 1].t : 0) && b.t < length));
  }
});

test('timing windows', () => {
  const song = compose('Chill');
  const first = song.notes[0];
  for (const [off, type] of [[0, 'perfect'], [PERFECT - 0.001, 'perfect'], [0.001 - PERFECT, 'perfect'], [PERFECT + 0.01, 'good'], [-GOOD + 0.001, 'good'], [GOOD + 0.01, 'stray'], [-GOOD - 0.01, 'stray']]) {
    assert.equal(new Performance(song).press(first.lane, first.t + off).type, type, `${off}`);
  }
  const p = new Performance(song);
  assert.equal(p.press((first.lane + 1) % LANES, first.t).type === 'stray' || song.notes[1].t === first.t, true);
  p.press(first.lane, first.t);
  assert.equal(p.press(first.lane, first.t).type, 'stray', 'a note counts once');
});

test('perfect play gives the highest score and full accuracy, at any frame rate', () => {
  for (const mode of modes) {
    for (const dt of [0.1, 1 / 144]) {
      const song = compose(mode);
      const p = new Performance(song);
      let i = 0;
      while (!p.done) {
        while (i < song.notes.length && song.notes[i].t <= p.t + dt) p.press(song.notes[i].lane, song.notes[i++].t);
        assert.equal(p.advance(dt).length, 0);
      }
      assert.deepEqual([p.score, p.accuracy, p.bestCombo, p.failed], [maxScore(song), 100, song.notes.length, false]);
    }
  }
});

test('missing breaks the combo, drains health and ends the song', () => {
  const song = compose('Groove');
  const p = new Performance(song);
  p.press(song.notes[0].lane, song.notes[0].t);
  assert.equal(p.combo, 1);
  const missed = [];
  while (!p.done) missed.push(...p.advance(1 / 60));
  assert.ok(p.failed && p.t < song.length);
  assert.equal(p.combo, 0);
  assert.equal(missed.length, p.count.miss);
  assert.equal(p.count.miss, Math.ceil(MAX_HEALTH / song.miss));
});

test('health recovers with hits and is capped', () => {
  const song = compose('Chill');
  const p = new Performance(song);
  p.health = 50;
  p.press(song.notes[0].lane, song.notes[0].t);
  assert.equal(p.health, 53);
  p.heal(500);
  assert.equal(p.health, MAX_HEALTH);
});

test('drumming on every lane fails, trying lanes before the song is free', () => {
  const song = compose('Rush');
  const p = new Performance(song);
  for (let i = 0; i < 20; i++) p.press(i % LANES, 0.5);
  assert.equal(p.health, MAX_HEALTH);
  while (!p.done) {
    p.advance(0.1);
    for (let l = 0; l < LANES; l++) p.press(l);
  }
  assert.ok(p.failed);
});

test('multiplier steps', () => {
  assert.deepEqual([0, 9, 10, 24, 25, 49, 50, 999].map(multiplier), [1, 1, 2, 2, 3, 3, 4, 4]);
});
