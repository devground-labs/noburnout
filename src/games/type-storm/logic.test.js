import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASSIC, CODE } from './words.js';
import { MAX_HEALTH, WIDTH, accuracy, createStorm, inputDiff, multiplier, release, step, typeChar, typingSpeed, waveSpec, wordWidth } from './logic.js';

const seeded = (n = 1) => () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
const withWords = (...texts) => {
  const s = createStorm('Classic', seeded());
  s.breakTime = 0;
  s.toSpawn = 0;
  s.words = texts.map(text => ({ text, x: 300, p: 0, typed: 0 }));
  return s;
};
const type = (s, text) => [...text].map(c => typeChar(s, c)).at(-1);
const run = (s, seconds, each = () => {}) => {
  const events = [];
  for (let t = 0; t < seconds; t += 0.05) {
    events.push(...step(s, 0.05));
    each();
  }
  return events;
};

test('word lists are clean', () => {
  for (const [list, ok, max] of [[CLASSIC, /^[a-z]+$/, 14], [CODE, /^[a-z][\w.();]*$/i, 15]]) {
    assert.equal(new Set(list).size, list.length);
    assert.ok(list.length > 150);
    for (const w of list) {
      assert.match(w, ok);
      assert.ok(w.length >= 2 && w.length <= max && wordWidth(w) < WIDTH / 2, w);
    }
    assert.ok(new Set(list.map(w => w[0].toLowerCase())).size > 20, 'enough first letters');
  }
});

test('the first letter locks a word and finishing it scores', () => {
  const s = withWords('cat', 'dog');
  assert.equal(typeChar(s, 'd').word.text, 'dog');
  assert.equal(typeChar(s, 'c').type, 'miss', 'other words are out of reach while locked');
  assert.equal(s.locked.typed, 1, 'a typo keeps the progress');
  const r = type(s, 'og');
  assert.deepEqual([r.type, r.points, s.score, s.locked], ['word', 30, 30, null]);
  assert.deepEqual(s.words.map(w => w.text), ['cat']);
});

test('letters match in either case, symbols exactly', () => {
  const s = withWords('getUser();');
  assert.equal(type(s, 'GETuser();').type, 'word');
});

test('releasing a word starts it over', () => {
  const s = withWords('cat', 'dog');
  type(s, 'ca');
  assert.equal(release(s), true);
  assert.equal(release(s), false);
  assert.equal(type(s, 'dog').type, 'word');
  assert.equal(type(s, 'cat').type, 'word');
});

test('a typo resets the streak and lowers accuracy; typing at an empty sky does neither', () => {
  const s = withWords('cat');
  s.streak = 20;
  typeChar(s, 'x');
  assert.equal(s.streak, 0);
  type(s, 'cat');
  assert.equal(accuracy(s), 75);
  assert.equal(typeChar(s, 'q'), null);
  assert.equal(accuracy(s), 75);
  assert.equal(accuracy(createStorm()), 0);
});

test('multiplier grows with the streak and is capped', () => {
  assert.deepEqual([0, 7, 8, 16, 24, 500].map(multiplier), [1, 1, 2, 3, 4, 4]);
});

test('a landed word costs health, frees the lock, and the fifth ends the round', () => {
  const s = withWords('cat');
  typeChar(s, 'c');
  s.words[0].p = 0.999;
  assert.equal(step(s, 0.1)[0].type, 'hit');
  assert.deepEqual([s.health, s.locked], [MAX_HEALTH - 1, null]);

  const idle = createStorm('Classic', seeded());
  const events = run(idle, 60);
  assert.equal(events.filter(e => e.type === 'hit').length, MAX_HEALTH);
  assert.equal(events.at(-1).type, 'over');
  assert.equal(typeChar(idle, 'a'), null);
});

test('no two falling words share a first letter, at any point of a long game', () => {
  for (const mode of ['Classic', 'Code']) {
    const s = createStorm(mode, seeded(7));
    let wave = 0;
    run(s, 400, () => {
      const firsts = s.words.map(w => w.text[0].toLowerCase());
      assert.equal(new Set(firsts).size, firsts.length);
      for (const w of s.words) assert.ok(w.x - wordWidth(w.text) / 2 >= 0 && w.x + wordWidth(w.text) / 2 <= WIDTH);
      s.health = MAX_HEALTH;
      wave = s.wave;
    });
    assert.ok(wave >= 5, `${mode} reached wave ${wave}`);
  }
});

test('waves get harder and a cleared wave pays a bonus', () => {
  for (let w = 1; w < 40; w++) {
    const [a, b] = [waveSpec(w), waveSpec(w + 1)];
    assert.ok(b.charTime < a.charTime && b.fall <= a.fall && b.count >= a.count);
    assert.ok(a.minLen < a.maxLen);
  }
  const s = withWords('cat');
  type(s, 'cat');
  const [e] = step(s, 0.01);
  assert.deepEqual([e.type, e.bonus, s.wave, s.score], ['wave', 50, 2, 80]);
});

test('a steady typist at the asked speed clears the first waves unharmed', () => {
  const s = createStorm('Classic', seeded(3));
  let budget = 0;
  run(s, 90, () => {
    budget = Math.min(budget + 0.05 / 0.4, 2); // 30 words a minute
    while (budget >= 1) {
      budget--;
      const w = s.locked ?? [...s.words].sort((a, b) => b.p - a.p)[0];
      if (w) typeChar(s, w.text[w.typed]);
    }
  });
  assert.ok(s.wave >= 3);
  assert.equal(s.health, MAX_HEALTH);
  assert.ok(Math.abs(typingSpeed(s) - 30) <= 4, `speed ${typingSpeed(s)}`);
});

test('inputDiff', () => {
  assert.deepEqual(inputDiff('', 'a'), { removed: 0, added: 'a' });
  assert.deepEqual(inputDiff('ab', 'abc'), { removed: 0, added: 'c' });
  assert.deepEqual(inputDiff('abc', 'ab'), { removed: 1, added: '' });
  assert.deepEqual(inputDiff('teh', 'the '), { removed: 2, added: 'he ' });
});
