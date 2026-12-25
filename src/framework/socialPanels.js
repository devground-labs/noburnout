import { api, boards, findBoard, formatScore } from './social.js';

/**
 * The account, leaderboard and chat dialogs. Text from other players is only ever added as text
 * nodes, never as HTML.
 */

/** Creates an element: h('button', { class: 'x', onclick: fn }, 'text', childNode) */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...children.filter(c => c != null && c !== false));
  return el;
}

const PANELS = { account: accountPanel, leaderboard: leaderboardPanel, chat: chatPanel };
let current = null; // the open <dialog>

/** Opens a dialog. `then` is the dialog to go on to after signing in. */
export function openPanel(name, social, then = null) {
  const previous = current;
  const { title, subtitle, body, onclose } = PANELS[name](social, then);
  const heading = h('h2', { class: 'modal-title', id: 'social-title' }, title);
  const dialog = h('dialog', { class: `social social-${name}`, 'aria-labelledby': 'social-title' },
    h('div', { class: 'modal-header' },
      h('div', {}, heading, subtitle && h('p', { class: 'modal-subtitle' }, subtitle)),
      h('button', { type: 'button', class: 'modal-close-btn', 'aria-label': 'Close', onclick: () => dialog.close() }, '×')),
    ...body);

  // Typing and clicking here must not reach the game, which listens on the window. Key releases
  // still go through, so a key held while the dialog opened does not stay stuck.
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('mousedown', e => e.stopPropagation());
  dialog.addEventListener('click', e => e.target === dialog && dialog.close()); // the backdrop
  dialog.addEventListener('close', () => {
    onclose?.();
    dialog.remove();
    if (current !== dialog) return; // replaced by another dialog
    current = null;
    social.resumeGame();
    if (social.engine.currentGame) document.activeElement?.blur(); // Space goes back to the game
  });

  current = dialog;
  previous?.close();
  document.body.append(dialog);
  social.pauseGame();
  dialog.showModal();
  dialog.querySelector('[data-focus]')?.focus();
}

/** A form that shows errors, and cannot be sent twice. `send` gets the field values. */
function form({ fields, submit, danger, send }) {
  const error = h('p', { class: 'social-error', role: 'alert' });
  const button = h('button', { class: `action-btn social-submit${danger ? ' danger' : ''}` }, submit);
  const el = h('form', {
    onsubmit: async e => {
      e.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      error.textContent = '';
      try {
        await send(Object.fromEntries(new FormData(el)));
      } catch (err) {
        error.textContent = err.message;
      }
      button.disabled = false;
    }
  }, ...fields, error, button);
  return el;
}

function field(label, props, hint) {
  return h('label', { class: 'social-field' }, h('span', {}, label), h('input', { required: true, ...props }), hint && h('small', {}, hint));
}

const passwordField = (label, name, isNew) => field(label, {
  type: 'password', name, maxlength: 128, minlength: isNew ? 8 : null,
  autocomplete: isNew ? 'new-password' : 'current-password'
}, isNew && 'At least 8 characters');

const signInButton = (social, then, text) =>
  h('button', { type: 'button', class: 'action-btn social-submit', onclick: () => openPanel('account', social, then) }, text);

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------
function accountPanel(social, then) {
  return social.user ? profilePanel(social) : signInPanel(social, then);
}

function signInPanel(social, then) {
  const holder = h('div');
  const tabs = h('div', { class: 'social-tabs', role: 'group', 'aria-label': 'New or returning player' });

  const show = isNew => {
    tabs.replaceChildren(...[[true, 'Create account'], [false, 'Sign in']].map(([v, label]) =>
      h('button', { type: 'button', class: 'mode-chip', 'aria-pressed': String(v === isNew), onclick: () => show(v) }, label)));
    holder.replaceChildren(form({
      fields: [
        field('Username', {
          name: 'name', 'data-focus': true, minlength: 3, maxlength: 16, pattern: '[A-Za-z0-9_]+',
          title: 'Letters, numbers and underscores', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false'
        }, isNew && 'Everyone can see this. Letters, numbers and underscores.'),
        passwordField('Password', 'password', isNew),
        isNew && h('p', { class: 'social-note' }, 'We never ask for an email, so a forgotten password cannot be reset. Save it somewhere safe.')
      ].filter(Boolean),
      submit: isNew ? 'Create account' : 'Sign in',
      send: async values => {
        await social.account({ action: isNew ? 'signup' : 'login', ...values });
        if (then) openPanel(then, social);
        else current?.close();
        social.toast('WELCOME', `Signed in as ${social.user.name}`, '#10b981'); // names are only letters, numbers and _
      }
    }));
    holder.querySelector('[data-focus]').focus();
  };
  show(true);
  return { title: 'Join NoBurnout', subtitle: 'Save your scores and join the chat. Playing never needs an account.', body: [tabs, holder] };
}

function profilePanel(social) {
  const section = (title, content) => h('details', { class: 'social-details' }, h('summary', {}, title), content);
  const closeWith = message => {
    current?.close();
    social.toast('ACCOUNT', message);
  };
  return {
    title: social.user.name,
    subtitle: social.user.admin ? 'You are signed in as an admin.' : 'You are signed in. Your best scores save themselves.',
    body: [
      section('Change password', form({
        fields: [passwordField('Current password', 'password', false), passwordField('New password', 'newPassword', true)],
        submit: 'Change password',
        send: async values => {
          await social.signedInAccount({ action: 'password', ...values });
          closeWith('Password changed. Other devices are signed out.');
        }
      })),
      section('Delete account', form({
        fields: [
          h('p', { class: 'social-note' }, 'This removes your account, scores and chat messages for good.'),
          passwordField('Password', 'password', false)
        ],
        submit: 'Delete my account',
        danger: true,
        send: async values => {
          await social.signedInAccount({ action: 'delete', ...values });
          closeWith('Your account is deleted.');
        }
      })),
      form({
        fields: [],
        submit: 'Sign out',
        send: async () => {
          await social.account({ action: 'logout' });
          closeWith('Signed out.');
        }
      })
    ]
  };
}

// ---------------------------------------------------------------------------
// Leaderboard
// ---------------------------------------------------------------------------
function leaderboardPanel(social) {
  const { registry, currentGame } = social.engine;
  const label = b => {
    const game = registry.get(b.game);
    return game.modes.length > 1 ? `${game.name} · ${b.mode}` : game.name;
  };
  const initial = (currentGame && (findBoard(currentGame.id, currentGame.currentMode) || boards.find(b => b.game === currentGame.id))) || boards[0];
  const select = h('select', { 'aria-label': 'Game', onchange: () => load() },
    ...boards.map((b, i) => h('option', { value: i, selected: b === initial }, label(b))));
  const list = h('ol', { class: 'lb-list' });
  const status = h('p', { class: 'social-note', role: 'status' });
  let request = 0;

  const row = (e, board, you) => h('li', { class: `lb-row${you ? ' you' : ''}` },
    h('span', { class: 'lb-rank' }, `#${e.rank.toLocaleString('en')}`),
    h('span', { class: 'lb-name' }, e.name, you && ' (you)'),
    h('b', {}, formatScore(board, e.score)),
    social.user?.admin && h('button', {
      type: 'button', class: 'social-mini', 'aria-label': `Remove ${e.name}'s score`,
      onclick: async ev => {
        ev.currentTarget.disabled = true;
        try {
          await social.signedIn('scores', { action: 'remove', game: board.game, mode: board.mode, name: e.name });
          load();
        } catch (err) {
          status.textContent = err.message;
        }
      }
    }, 'Remove'));

  async function load() {
    const id = ++request;
    const board = boards[select.value];
    status.textContent = 'Loading…';
    list.replaceChildren();
    try {
      const params = new URLSearchParams({ game: board.game, mode: board.mode });
      if (social.user) {
        await social.sendAll(); // anything that could not be saved earlier
        params.set('me', '1');
      }
      const { top, total, you } = await api(`scores?${params}`);
      if (id !== request) return; // another game was picked meanwhile
      const me = you?.name;
      list.replaceChildren(...top.map(e => row(e, board, e.name === me)));
      if (you && !top.some(e => e.name === me)) list.append(row(you, board, true));
      status.textContent = !total ? 'No scores yet. Yours could be the first.'
        : total > top.length ? `Top ${top.length} of ${total.toLocaleString('en')} players` : '';
    } catch (err) {
      if (id === request) status.textContent = err.message;
    }
  }
  load();

  return {
    title: 'Leaderboard',
    subtitle: 'All-time bests',
    body: [
      select, list, status,
      !social.user && signInButton(social, 'leaderboard', 'Sign in to join the leaderboard')
    ].filter(Boolean)
  };
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
const POLL_MS = 4000;
const POLL_QUIET_MS = 12000; // when nothing has been said for a while
const POLL_MAX_MS = 30000;

function chatPanel(social) {
  const list = h('ol', { class: 'chat-list', role: 'log', 'aria-label': 'Messages', tabindex: '0' });
  const status = h('p', { class: 'social-note', role: 'status' }, 'Loading…');
  const rows = new Map(); // id -> <li>
  const removed = new Set(); // ids deleted here that a cached reply may still contain
  let mine = []; // sent here, not in the server's (briefly cached) reply yet
  let server = [];
  let timer = 0;
  let closed = false;
  let quiet = 0;
  let failures = 0;

  const row = m => {
    const own = m.user === social.user?.name;
    const act = (text, label, run) => h('button', {
      type: 'button', class: 'social-mini', 'aria-label': label,
      onclick: async e => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          await run();
        } catch (err) {
          btn.disabled = false;
          status.textContent = err.message;
        }
      }
    }, text);
    return h('li', { class: own ? 'chat-msg own' : 'chat-msg' },
      h('div', { class: 'chat-meta' },
        h('b', {}, m.user),
        h('time', {}, new Date(m.at * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
        (own || social.user?.admin) && act('Delete', `Delete message from ${m.user}`, async () => {
          await social.signedIn('chat', { action: 'delete', id: m.id });
          removed.add(m.id);
          render();
        }),
        !own && social.user?.admin && act('Mute', `Mute ${m.user} for a day`, async () => {
          await social.signedIn('chat', { action: 'mute', name: m.user });
          status.textContent = `${m.user} is muted for a day.`;
        })),
      h('p', {}, m.text));
  };

  // Adds and removes only what changed, so screen readers announce just the new messages
  function render() {
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    const newest = server.at(-1)?.id || 0;
    mine = mine.filter(m => m.id > newest);
    const shown = [...server, ...mine].filter(m => !removed.has(m.id)).sort((a, b) => a.id - b.id);
    const ids = new Set(shown.map(m => m.id));
    rows.forEach((el, id) => {
      if (ids.has(id)) return;
      el.remove();
      rows.delete(id);
    });
    shown.forEach((m, i) => {
      if (rows.has(m.id)) return;
      const el = row(m);
      rows.set(m.id, el);
      list.insertBefore(el, list.children[i] || null);
    });
    if (atEnd) list.scrollTop = list.scrollHeight;
    return shown.length;
  }

  async function poll() {
    clearTimeout(timer);
    if (closed || document.hidden) return;
    const last = server.at(-1)?.id;
    try {
      const data = await api('chat');
      if (closed) return;
      server = data.messages;
      const count = render();
      if (failures || status.textContent === 'Loading…' || count) status.textContent = count ? '' : 'Nobody has said anything yet. Say hi!';
      failures = 0;
      quiet = server.at(-1)?.id === last ? quiet + 1 : 0;
    } catch (err) {
      if (closed) return;
      failures++;
      status.textContent = err.message;
    }
    clearTimeout(timer);
    timer = setTimeout(poll, failures ? Math.min(POLL_MAX_MS, POLL_MS * 2 ** failures) : quiet > 30 ? POLL_QUIET_MS : POLL_MS);
  }
  const onVisible = () => !document.hidden && poll();
  document.addEventListener('visibilitychange', onVisible);

  // Signing out elsewhere, or an ended session, swaps the message box for the sign-in button
  const footer = h('div');
  const showFooter = () => {
    if (!social.user) return footer.replaceChildren(signInButton(social, 'chat', 'Sign in to chat'));
    const input = h('input', { name: 'text', maxlength: 280, required: true, autocomplete: 'off', placeholder: 'Say something nice', 'aria-label': 'Message', 'data-focus': true });
    const el = form({
      fields: [input],
      submit: 'Send',
      send: async ({ text }) => {
        const { message } = await social.signedIn('chat', { action: 'send', text });
        input.value = '';
        input.focus();
        mine.push(message);
        quiet = 0;
        list.scrollTop = list.scrollHeight;
        render();
        status.textContent = '';
      }
    });
    el.className = 'chat-form';
    footer.replaceChildren(el);
  };
  showFooter();
  social.addEventListener('user', showFooter);
  poll();

  return {
    title: 'Chat',
    subtitle: 'One room, everyone here. Be kind.',
    body: [list, status, footer],
    onclose: () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      social.removeEventListener('user', showFooter);
    }
  };
}
