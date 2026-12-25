// Pausing for dialogs. The rest of the engine needs WebGL, so only this part runs here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from './Engine.js';
import { BaseGame } from './BaseGame.js';

function setup() {
  const game = new BaseGame({ id: 'sample', name: 'Sample', modes: ['A'] });
  game.start();
  const engine = Object.assign(Object.create(Engine.prototype), {
    currentGame: game, _holds: new Set(), _heldGame: null, cleared: 0,
    input: { update: () => engine.cleared++ }
  });
  return { engine, game };
}

test('a dialog pauses the game, and closing it drops the key that did', () => {
  const { engine, game } = setup();
  engine.hold('help');
  assert.equal(game.isPaused, true);
  engine.release('help');
  assert.equal(game.isPaused, false);
  assert.equal(engine.cleared, 1);
});

test('the game goes on only when the last dialog closes', () => {
  const { engine, game } = setup();
  engine.hold('help');
  engine.hold('social');
  engine.release('help');
  assert.equal(game.isPaused, true);
  engine.release('social');
  assert.equal(game.isPaused, false);
});

test('a pause by the player outlasts a dialog', () => {
  const { engine, game } = setup();
  game.pause();
  engine.hold('help');
  engine.release('help');
  assert.equal(game.isPaused, true);
});

test('a game started from a dialog is left alone', () => {
  const { engine, game } = setup();
  engine.hold('games');
  const next = (engine.currentGame = new BaseGame({ id: 'next', name: 'Next', modes: ['A'] }));
  next.start();
  next.pause();
  engine.release('games');
  assert.equal(next.isPaused, true);
  assert.equal(game.isPaused, true);
  assert.equal(engine._heldGame, null);
});
