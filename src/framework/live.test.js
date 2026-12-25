import test from 'node:test';
import assert from 'node:assert/strict';
import { isPresent, liveLabel, setPlaying } from './live.js';

test('cards say how many are playing, and nothing when nobody is', () => {
  assert.equal(liveLabel(undefined), '');
  assert.equal(liveLabel(0), '');
  assert.equal(liveLabel(1), '1 playing');
  assert.equal(liveLabel(1234), '1,234 playing');
});

test('a hidden or untouched tab is not playing', () => {
  const min = 60_000;
  assert.equal(isPresent(false, 0, 2 * min), true);
  assert.equal(isPresent(false, 0, 4 * min), false);
  assert.equal(isPresent(true, 0, 1), false);
});

test('switching games leaves the old one, and the lobby leaves them all', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const sent = [];
  t.mock.method(globalThis, 'fetch', async url => sent.push(url.replace(/&tab=[a-z0-9]{12}(&|$)/, ' $1').trim()));
  globalThis.document = { hidden: false };
  t.after(() => delete globalThis.document);

  setPlaying('snake');
  setPlaying('snake'); // a restart is not a new visit
  t.mock.timers.tick(60_000);
  setPlaying('pinball');
  setPlaying(null);
  t.mock.timers.tick(600_000);
  assert.deepEqual(sent, [
    '/api/live?game=snake',
    '/api/live?game=snake',
    '/api/live?game=snake &left=1',
    '/api/live?game=pinball',
    '/api/live?game=pinball &left=1'
  ]);
});
