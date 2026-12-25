import test from 'node:test';
import assert from 'node:assert/strict';
import { liveLabel, startPlaying } from './live.js';

test('cards say how many are playing, and nothing when nobody is', () => {
  assert.equal(liveLabel(undefined), '');
  assert.equal(liveLabel(0), '');
  assert.equal(liveLabel(1), '1 playing');
  assert.equal(liveLabel(1234), '1,234 playing');
});

test('opening a game is one call, which also takes the player out of the game before', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const sent = [];
  t.mock.method(globalThis, 'fetch', async url => sent.push(url.replace(/&tab=[a-z0-9]{12}/, '')));
  await startPlaying('snake');
  t.mock.timers.tick(3_600_000);
  await startPlaying('pinball');
  await startPlaying('pinball');
  assert.deepEqual(sent, ['/api/live?game=snake', '/api/live?game=pinball&from=snake', '/api/live?game=pinball']);
});
