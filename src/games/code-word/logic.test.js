import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASSIC, TECH } from './words.js';
import { Run, TRIES, keyMarks, mark, shuffle } from './logic.js';

const seeded = (n = 1) => () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
const short = (guess, answer) => mark(guess, answer).map(m => ({ right: 'R', moved: 'm', none: '.' })[m]).join('');
const enter = (run, word) => {
  for (const c of word) run.type(c);
  return run.submit();
};

test('word lists are clean and big enough', () => {
  assert.ok(CLASSIC.length >= 300);
  assert.ok(TECH.length >= 100);
  for (const list of [CLASSIC, TECH]) {
    assert.equal(new Set(list).size, list.length);
    for (const w of list) assert.match(w, /^[a-z]{5}$/);
  }
});

test('marks', () => {
  assert.equal(short('cache', 'cache'), 'RRRRR');
  assert.equal(short('plumb', 'array'), '.....');
  assert.equal(short('react', 'trace'), 'mmRRm');
});

test('repeated letters are marked no more often than the answer has them', () => {
  assert.equal(short('eerie', 'crepe'), 'm.m.R'); // the answer has two of the three
  assert.equal(short('allow', 'label'), 'mmm..');
  assert.equal(short('sheep', 'steel'), 'R.RR.');
  assert.equal(short('array', 'cigar'), '.m.R.'); // one a and one r, right spots first
  assert.equal(short('geese', 'these'), '..RRR');
  assert.equal(short('eagle', 'enter'), 'R...m'); // both have a match
});

test('the keyboard keeps the best mark of a letter', () => {
  const k = keyMarks(['react', 'trace'], 'trace');
  assert.deepEqual(k, { r: 'right', e: 'right', a: 'right', c: 'right', t: 'right' });
  assert.equal(keyMarks(['trace', 'crust'], 'trust').t, 'right', 'a right spot is not taken back');
  assert.deepEqual(keyMarks([], 'trace'), {});
});

test('typing, erasing and entering', () => {
  const run = new Run(['cache'], seeded());
  assert.equal(run.erase(), false);
  for (const c of 'CAC1 h') run.type(c);
  assert.equal(run.typed, 'cach');
  assert.equal(run.submit(), null, 'too short');
  run.type('x');
  assert.equal(run.type('y'), false, 'the row is full');
  run.erase();
  run.type('e');
  assert.deepEqual(run.submit(), Array(5).fill('right'));
  assert.deepEqual([run.state, run.solved, run.typed], ['solved', 1, '']);
  assert.equal(run.type('a'), false);
  assert.equal(run.next(), false, 'no words left');
});

test('a word is missed after six wrong guesses, and solved on the sixth right one', () => {
  const lost = new Run(['cache']);
  for (let i = 0; i < TRIES; i++) {
    assert.equal(lost.state, 'guessing');
    enter(lost, 'zzzzz');
  }
  assert.deepEqual([lost.state, lost.solved, lost.submit()], ['missed', 0, null]);

  const won = new Run(['cache']);
  for (let i = 0; i < TRIES - 1; i++) enter(won, 'zzzzz');
  enter(won, 'cache');
  assert.deepEqual([won.state, won.solved], ['solved', 1]);
});

test('no word repeats within a run', () => {
  const run = new Run(TECH, seeded(5));
  const seen = new Set();
  do {
    assert.ok(!seen.has(run.answer));
    seen.add(run.answer);
    enter(run, run.answer);
  } while (run.next());
  assert.equal(run.solved, TECH.length);
  assert.equal(seen.size, TECH.length);
});

test('shuffle keeps the words and the original list', () => {
  const list = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = shuffle(list, seeded(3));
  assert.deepEqual(list, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.notDeepEqual(out, list);
  assert.deepEqual([...out].sort(), list);
});
