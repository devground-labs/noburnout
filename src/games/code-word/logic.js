export const LENGTH = 5;
export const TRIES = 6;

/**
 * Marks a guess: 'right' (this letter, this spot), 'moved' (in the word, other spot) or 'none'.
 * A letter is marked at most as often as the answer has it, right spots first.
 */
export function mark(guess, answer) {
  const marks = Array(guess.length).fill('none');
  const left = {};
  [...answer].forEach((c, i) => {
    if (guess[i] === c) marks[i] = 'right';
    else left[c] = (left[c] ?? 0) + 1;
  });
  [...guess].forEach((c, i) => {
    if (marks[i] === 'none' && left[c]) {
      marks[i] = 'moved';
      left[c]--;
    }
  });
  return marks;
}

const RANK = { none: 1, moved: 2, right: 3 };

/** The best mark known for every letter tried so far. */
export function keyMarks(guesses, answer) {
  const best = {};
  for (const guess of guesses) {
    mark(guess, answer).forEach((m, i) => {
      if (RANK[m] > (RANK[best[guess[i]]] ?? 0)) best[guess[i]] = m;
    });
  }
  return best;
}

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A run: words come from a shuffled deck, so none repeats, until one is missed or the deck is empty. */
export class Run {
  constructor(words, rng = Math.random) {
    this.deck = shuffle(words, rng);
    this.solved = 0;
    this.next();
  }

  /** Moves on to the next word. False when there are none left. */
  next() {
    this.guesses = [];
    this.typed = '';
    this.answer = this.deck.pop() ?? null;
    return this.answer !== null;
  }

  get state() {
    if (this.guesses.at(-1) === this.answer) return 'solved';
    return this.guesses.length === TRIES ? 'missed' : 'guessing';
  }

  type(ch) {
    if (this.state !== 'guessing' || this.typed.length === LENGTH || !/^[a-z]$/i.test(ch)) return false;
    this.typed += ch.toLowerCase();
    return true;
  }

  erase() {
    if (!this.typed) return false;
    this.typed = this.typed.slice(0, -1);
    return true;
  }

  /** Enters the typed word. Returns its marks, or null if it is too short. */
  submit() {
    if (this.state !== 'guessing' || this.typed.length < LENGTH) return null;
    this.guesses.push(this.typed);
    this.typed = '';
    if (this.state === 'solved') this.solved++;
    return mark(this.guesses.at(-1), this.answer);
  }
}
