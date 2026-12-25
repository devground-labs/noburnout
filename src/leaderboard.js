import { inject } from '@vercel/analytics';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import { h } from './framework/dom.js';
import { GAME_THEMES } from './framework/gameThemes.js';
import { Social, api, boards, findBoard, formatScore } from './framework/social.js';
import { toast } from './framework/toast.js';

/**
 * The leaderboard page: every game's top players at once. It loads none of the game code.
 */

inject();

const grid = document.getElementById('lb-grid');
const status = document.getElementById('lb-status');
const join = document.getElementById('lb-join');
const social = new Social({ ui: { toast } });
let request = 0;

function row(e, board, you) {
  return h('li', { class: `lb-row${you ? ' you' : ''}` },
    h('span', { class: 'lb-rank' }, `#${e.rank.toLocaleString('en')}`),
    h('span', { class: 'lb-name' }, e.name, you && ' (you)'),
    h('b', {}, formatScore(board, e.score)),
    social.user?.admin && h('button', {
      type: 'button', class: 'social-mini', 'aria-label': `Remove ${e.name}'s ${board.name} score`,
      onclick: async ev => {
        ev.currentTarget.disabled = true;
        try {
          await social.signedIn('scores', { action: 'remove', game: board.game, mode: board.mode, name: e.name });
          await load();
        } catch (err) {
          status.textContent = err.message;
        }
      }
    }, 'Remove'));
}

function card({ game, mode, top, total, you }) {
  const board = findBoard(game, mode);
  if (!board) return null; // the API is newer than this page
  const theme = GAME_THEMES[game] || GAME_THEMES.default;
  const icon = h('span', { class: 'lb-icon', 'aria-hidden': 'true' });
  icon.innerHTML = theme.icon; // our own SVG
  const severalModes = boards.filter(b => b.game === game).length > 1;
  const listed = top.some(e => e.name === you?.name);
  return h('section', { class: 'lb-card', style: `--accent: ${theme.accent}`, 'aria-label': `${board.name} ${mode}` },
    h('header', {},
      icon,
      h('div', {}, h('h2', {}, board.name), severalModes && h('p', {}, mode)),
      total > 0 && h('small', {}, `${total.toLocaleString('en')} ${total === 1 ? 'player' : 'players'}`)),
    total > 0
      ? h('ol', { class: 'lb-list' }, ...top.map(e => row(e, board, e.name === you?.name)), you && !listed && row(you, board, true))
      : h('p', { class: 'lb-empty' }, 'No scores yet. Yours could be the first.'));
}

async function load() {
  const id = ++request;
  try {
    if (social.user) await social.sendAll(); // anything that could not be saved earlier
    const data = await api(social.user ? 'scores?me=1' : 'scores');
    if (id !== request) return; // signed in or out meanwhile
    grid.replaceChildren(...data.boards.map(card).filter(Boolean));
    status.textContent = '';
  } catch (err) {
    if (id === request) status.textContent = err.message;
  }
}

social.ready.then(() => {
  const update = () => {
    join.hidden = !!social.user;
    load();
  };
  update();
  social.addEventListener('user', update);
  document.addEventListener('visibilitychange', () => !document.hidden && load()); // fresh after a game in another tab
});
