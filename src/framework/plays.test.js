import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FEATURED, pickPopular, playsLabel } from './plays.js';

const games = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => ({ id }));
const ids = list => list.map(r => r.game.id);

test('the server counts exactly the games on the site', () => {
  const go = readFileSync(new URL('../../counter/plays.go', import.meta.url), 'utf8');
  const listed = [...go.match(/var Games = \[\]string\{([^}]*)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const root = new URL('../games/', import.meta.url);
  const onSite = readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => {
      const file = readdirSync(new URL(`${d.name}/`, root)).find(f => /Game\.js$/.test(f));
      return readFileSync(new URL(`${d.name}/${file}`, root), 'utf8').match(/super\(\{\s*id: '([^']+)'/)[1];
    });
  assert.deepEqual(listed.toSorted(), onSite.toSorted());
  assert.ok(FEATURED === null || onSite.includes(FEATURED));
});

test('the pick leads whatever the counts, and the rest follow by plays', () => {
  const { featured, others } = pickPopular(games, { a: 50, b: 900, c: 12, d: 70, e: 60, f: 9 }, 'g');
  assert.equal(featured.game.id, 'g');
  assert.deepEqual(ids(others), ['b', 'd', 'e', 'a']);
});

test('without a pick the most played game leads', () => {
  const { featured, others } = pickPopular(games, { a: 50, b: 900 }, null);
  assert.equal(featured.game.id, 'b');
  assert.deepEqual(ids(others), ['a']);
});

test('games with too few plays are not called popular', () => {
  assert.deepEqual(pickPopular(games, { a: 9 }, 'g').others, []);
  assert.deepEqual(pickPopular(games, undefined, 'g').others, []);
  assert.equal(playsLabel(9), '');
  assert.equal(playsLabel(1234), '1,234 plays');
});
