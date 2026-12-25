import boards from '../../arcade/boards.json';

/**
 * Accounts, leaderboards and chat: the signed-in player, score submission and the navbar buttons.
 * The dialogs live in socialPanels.js, which is only downloaded when one is opened.
 *
 * Everything here is optional. Games work the same when nobody is signed in or the API is down.
 */

const HINT_KEY = 'noburnout:signed-in'; // the session cookie is invisible to scripts, so remember to ask

export { boards };
export const findBoard = (game, mode) => boards.find(b => b.game === game && b.mode === mode);
const isBetter = (board, a, b) => b === undefined || (board.asc ? a < b : a > b);

/** Calls the API and returns the JSON, or throws an Error with a message fit to show. */
export async function api(path, body) {
  let res;
  let data = null;
  try {
    res = await fetch(`/api/${path}`, body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    data = await res.json();
  } catch {
    /* offline, or not our API answering */
  }
  if (!res?.ok || !data) {
    const err = new Error(data?.error || "Can't reach the server. Please try again.");
    err.status = data?.error ? res.status : 0;
    throw err;
  }
  return data;
}

export function formatScore(board, score) {
  if (board.unit === 'time') {
    const tenths = Math.floor(score / 100);
    return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
  }
  const n = score.toLocaleString('en');
  if (board.unit === 'points') return n;
  return `${n} ${score === 1 ? board.unit.slice(0, -1) : board.unit}`;
}

export class Social extends EventTarget {
  constructor(engine) {
    super();
    this.engine = engine;
    this.user = null; // { name, admin }
    this.best = new Map(); // board -> best score the server has confirmed or is being sent
    this.unsent = new Map(); // board -> best score still to send (signed out, or offline)
    this.invited = false;
    this.pausedGame = null;

    engine.onScore = s => this.report(s);
    document.querySelectorAll('[data-social]').forEach(btn => {
      btn.addEventListener('click', () => this.open(btn.dataset.social));
    });
    this.ready = this.refresh();
  }

  /** Asks the server who is signed in, but only if somebody was: other visitors cost no request. */
  async refresh() {
    try {
      if (!localStorage.getItem(HINT_KEY)) return;
    } catch {
      /* storage is blocked, so ask */
    }
    try {
      this.setUser((await api('account')).user);
    } catch {
      /* try again when a dialog opens */
    }
  }

  setUser(user) {
    if (user?.name !== this.user?.name) this.best.clear();
    this.user = user;
    try {
      if (user) localStorage.setItem(HINT_KEY, '1');
      else localStorage.removeItem(HINT_KEY);
    } catch {
      /* storage is blocked */
    }
    document.querySelectorAll('[data-social="account"]').forEach(btn => {
      const label = user ? `Account: ${user.name}` : 'Sign in or create an account';
      btn.title = label;
      btn.setAttribute('aria-label', label);
      btn.classList.toggle('is-signed-in', !!user);
    });
    this.dispatchEvent(new Event('user'));
    if (user) this.sendAll();
  }

  /** Signs in, signs up, signs out and so on; see api/account. */
  async account(body) {
    const { user } = await api('account', body);
    if (!user) this.unsent.clear();
    this.setUser(user);
  }

  /** Like account(), for changes that need a session. */
  async signedInAccount(body) {
    try {
      await this.account(body);
    } catch (err) {
      if (err.status === 401) this.setUser(null);
      throw err;
    }
  }

  /** For any call that needs an account: notices when the session has ended. */
  async signedIn(path, body) {
    try {
      return await api(path, body);
    } catch (err) {
      if (err.status === 401) this.setUser(null);
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Scores
  // ---------------------------------------------------------------------------
  async report({ game, mode, score }) {
    const board = findBoard(game, mode);
    score = Math.floor(score);
    if (!board || !(score >= board.min && score <= board.max)) return;
    if (!isBetter(board, score, this.unsent.get(board))) return;
    this.unsent.set(board, score);
    await this.ready;
    if (this.user) {
      this.sendAll();
    } else if (!this.invited) {
      this.invited = true;
      this.toast('LEADERBOARD', 'Sign in to save your scores');
    }
  }

  sendAll() {
    return Promise.all([...this.unsent].map(([board, score]) => this.send(board, score)));
  }

  async send(board, score) {
    this.unsent.delete(board);
    const before = this.best.get(board);
    if (!isBetter(board, score, before)) return;
    this.best.set(board, score); // so the same result is not sent twice
    try {
      const { game, mode } = board;
      const r = await this.signedIn('scores', { action: 'submit', game, mode, score });
      if (isBetter(board, r.best, this.best.get(board))) this.best.set(board, r.best);
      if (r.improved) this.toast('NEW BEST', `${formatScore(board, r.best)} · #${r.rank.toLocaleString('en')} on the leaderboard`, '#10b981');
    } catch (err) {
      if (this.best.get(board) === score) {
        if (before === undefined) this.best.delete(board);
        else this.best.set(board, before);
      }
      if (err.status === 400) return; // refused for good
      if (isBetter(board, score, this.unsent.get(board))) this.unsent.set(board, score);
      this.toast('SCORE NOT SAVED', err.status === 401 ? 'Sign in again to save it' : "We'll try again after your next game", '#ef4444');
    }
  }

  toast(title, message, color) {
    this.engine.ui?.toast(title, message, color);
  }

  // ---------------------------------------------------------------------------
  // Dialogs
  // ---------------------------------------------------------------------------
  async open(name) {
    if (this.opening) return;
    this.opening = true;
    try {
      const { openPanel } = await import('./socialPanels.js');
      if (!this.user) await (this.ready = this.refresh());
      openPanel(name, this);
    } catch (err) {
      console.warn('Could not open the dialog:', err);
      this.toast('OFFLINE', "Can't load this right now", '#ef4444');
    } finally {
      this.opening = false;
    }
  }

  /** Holds the current game while a dialog covers it. */
  pauseGame() {
    const game = this.engine.currentGame;
    if (!game || game.isPaused || this.pausedGame) return;
    game.pause();
    this.pausedGame = game;
  }

  resumeGame() {
    if (this.pausedGame && this.pausedGame === this.engine.currentGame) this.pausedGame.resume();
    this.pausedGame = null;
  }
}
