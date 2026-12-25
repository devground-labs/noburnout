// The behaviour every 2D game shares, run on just enough of a DOM.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class El extends EventTarget {
  constructor() {
    super();
    this.style = {};
    this.classes = new Set();
    this.classList = { add: c => this.classes.add(c), remove: c => this.classes.delete(c) };
    this.firstChild = {};
    this.children = [];
  }
  setAttribute() {}
  getContext() { return {}; }
  appendChild(el) { this.children.push(el); el.parent = this; }
  remove() { this.parent.children = this.parent.children.filter(c => c !== this); }
  blur() {}
}

const store = new Map();
globalThis.window = new EventTarget();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
globalThis.document = { createElement: () => new El(), getElementById: () => null };

const { CanvasGame } = await import('./CanvasGame.js');
const { InputManager } = await import('./InputManager.js');

class Sample extends CanvasGame {
  constructor() {
    super({ id: 'sample', name: 'Sample', subtitle: '', modes: ['A', 'B'], width: 100, height: 100 });
    this.log = [];
  }
  reset() { this.log.push('reset'); }
  tick(dt, input) { if (input.wasJustPressed('Enter')) this.log.push('enter'); }
}

let game, input, container, scores, hud;

/** Presses a key; `on` is the focused button, if any. */
const press = (code, on) => {
  const e = new Event('keydown');
  Object.defineProperties(e, { code: { value: code }, target: { value: on ? { closest: () => on } : {} } });
  input._onKeyDown(e);
  input._onKeyUp(e);
};
const frame = (dt = 0.016) => {
  game.update(dt, input);
  input.update();
};

beforeEach(async () => {
  store.clear();
  scores = [];
  container = new El();
  input = new InputManager();
  hud = Object.fromEntries(['bar', 'over', 'title', 'score', 'note', 'best', 'again'].map(n => [n, Object.assign(new El(), { dataset: { cg: n } })]));
  const engine = {
    input, container,
    renderer: { domElement: new El() },
    ui: { hudContainer: { querySelector: () => hud.over, querySelectorAll: () => Object.values(hud) } },
    onScore: s => scores.push(s)
  };
  game = new Sample();
  await game.init(engine);
  game.start('B');
  game.log = [];
});

test('a round reports its score once, for the mode being played', () => {
  game.finish({ score: 5 });
  game.finish({ score: 9 });
  assert.deepEqual(scores, [{ game: 'sample', mode: 'B', score: 5 }]);
  assert.equal(game.best(), 5);
});

test('a round without a score, or with zero, reports nothing', () => {
  game.finish({ title: 'You lost' });
  game._begin();
  game.finish({ score: 0 });
  assert.deepEqual(scores, []);
  assert.equal(game.best(), null);
});

test('the best score is kept in the right direction', () => {
  assert.equal(game.saveBest(30, true), true);
  assert.equal(game.saveBest(40, true), false);
  assert.equal(game.saveBest(20, true), true);
  assert.equal(game.best(), 20);
});

test('Enter plays, but not while a button has the focus', () => {
  press('Enter');
  frame();
  assert.deepEqual(game.log, ['enter']);
  press('Enter', new El());
  frame();
  assert.deepEqual(game.log, ['enter']);
});

test('Enter starts the next round after a moment, and is not a move in it', () => {
  game.finish({ score: 1 });
  press('Enter');
  frame();
  assert.equal(game.isOver, true, 'too soon');
  frame(0.6);
  press('Enter', new El());
  frame();
  assert.equal(game.isOver, true, 'pressed another button');
  press('Enter');
  frame();
  frame();
  assert.equal(game.isOver, false);
  assert.deepEqual(game.log, ['reset']);
});

test('Enter on the focused "Play again" button is not a move either', () => {
  game.finish({ score: 1 });
  press('Enter', hud.again);
  hud.again.dispatchEvent(new Event('click'));
  frame();
  assert.equal(game.isOver, false);
  assert.deepEqual(game.log, ['reset']);
});

test('destroy removes the canvas and shows the 3D one again', () => {
  assert.equal(container.children.length, 1);
  assert.equal(game.engine.renderer.domElement.style.visibility, 'hidden');
  game.destroy();
  assert.equal(container.children.length, 0);
  assert.equal(game.engine.renderer.domElement.style.visibility, '');
});
