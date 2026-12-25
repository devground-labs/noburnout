// The server refuses scores outside the limits in boards.json. Where a game has a
// best possible score, its limit has to move along with the game's content.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLASSIC, TECH } from './code-word/words.js';
import { SONGS, compose, maxScore } from './beat-lanes/logic.js';
import { BONUS_EVERY, BONUS_STEPS, COLS, FOOD_POINTS, ROWS, WIN_POINTS, bonusPoints, createSnake } from './snake/logic.js';
import { HOLES, MAX_STROKES } from './pocket-golf/logic.js';

const boards = JSON.parse(readFileSync(new URL('../../arcade/boards.json', import.meta.url)));
const board = (game, mode) => boards.find(b => b.game === game && b.mode === mode);

test('Code Word boards accept solving every word', () => {
  assert.equal(board('code-word', 'Classic').max, CLASSIC.length);
  assert.equal(board('code-word', 'Tech').max, TECH.length);
});

test('Beat Lanes boards accept a perfect song', () => {
  for (const mode of Object.keys(SONGS)) {
    assert.equal(board('beat-lanes', mode).max, maxScore(compose(mode)), mode);
  }
});

test('Pocket Golf accepts every possible round', () => {
  const { min, max } = board('pocket-golf', '9 Holes');
  assert.equal(min, HOLES.length);
  assert.equal(max, HOLES.length * MAX_STROKES);
});

test('Loop Snake boards accept a full board with every bonus', () => {
  const fruit = COLS * ROWS - createSnake().body.length;
  const best = fruit * FOOD_POINTS + Math.floor(fruit / BONUS_EVERY) * bonusPoints({ left: BONUS_STEPS }) + WIN_POINTS;
  for (const mode of ['Classic', 'Wrap']) assert.ok(board('snake', mode).max >= best, `${mode} needs ${best}`);
});
