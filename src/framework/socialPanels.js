import { h } from './dom.js';

/**
 * The account and feedback dialogs. Text from other players is only ever added as text
 * nodes, never as HTML.
 */

const PANELS = { account: accountPanel, feedback: feedbackPanel };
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
    social.engine.release?.('social');
    if (social.engine.currentGame) document.activeElement?.blur(); // Space goes back to the game
  });

  current = dialog;
  previous?.close();
  document.body.append(dialog);
  social.engine.hold?.('social'); // the leaderboard page has no game to hold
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
  return { title: 'Join NoBurnout', subtitle: 'Save your scores and send feedback. Playing never needs an account.', body: [tabs, holder] };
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
          h('p', { class: 'social-note' }, 'This removes your account, scores and feedback for good.'),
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
// Feedback: a player's private conversation with the admin, or the admin's inbox
// ---------------------------------------------------------------------------
const POLL_MS = 10000;
const POLL_MAX_MS = 60000;

function feedbackPanel(social) {
  const holder = h('div', { class: 'fb-view' });
  let stop = null;
  const show = view => {
    stop?.();
    const { body, onclose } = view;
    stop = onclose;
    holder.replaceChildren(...body);
    holder.querySelector('[data-focus]')?.focus();
  };
  const inbox = () => show(inboxView(social, name => show(playerView(name))));
  const playerView = name => {
    const view = threadView(social, {
      path: `feedback?user=${encodeURIComponent(name)}`,
      send: text => ({ action: 'reply', to: name, text }),
      them: name, admin: true, placeholder: `Reply to ${name}`
    });
    const note = h('p', { class: 'social-note', role: 'status' });
    const mute = h('button', {
      type: 'button', class: 'social-mini', onclick: async () => {
        mute.disabled = true;
        try {
          await social.signedIn('feedback', { action: 'mute', name });
          note.textContent = `${name} can't send messages for a day.`;
        } catch (err) {
          mute.disabled = false;
          note.textContent = err.message;
        }
      }
    }, 'Mute for a day');
    view.body.unshift(h('div', { class: 'fb-bar' },
      h('button', { type: 'button', class: 'social-mini', onclick: inbox }, '← Inbox'), h('b', {}, name), mute), note);
    return view;
  };
  // Runs again if somebody signs in or out, or the session ends
  const start = () => {
    if (!social.user) return show({ body: [signInButton(social, 'feedback', 'Sign in to send feedback')] });
    if (social.user.admin) return inbox();
    show(threadView(social, {
      path: 'feedback', send: text => ({ action: 'send', text }),
      them: 'NoBurnout', admin: false, placeholder: 'What should we fix or add?',
      empty: 'Found a bug, or have an idea? Write to us and the reply will show up here.'
    }));
  };
  start();
  social.addEventListener('user', start);
  return {
    title: 'Feedback',
    subtitle: social.user?.admin ? 'Messages from players.' : 'Private: only you and the admin can read this.',
    body: [holder],
    onclose: () => {
      social.removeEventListener('user', start);
      stop?.();
    }
  };
}

/** Runs `load` now and then regularly while the page is visible, slowing down when it fails. */
function poll(load, status) {
  let timer = 0;
  let stopped = false;
  let failures = 0;
  let run = 0;
  const tick = async () => {
    clearTimeout(timer);
    if (stopped || document.hidden) return;
    const id = ++run;
    try {
      await load(() => !stopped && id === run);
      failures = 0;
    } catch (err) {
      if (stopped) return;
      failures++;
      status.textContent = err.message;
    }
    if (!stopped && id === run) timer = setTimeout(tick, Math.min(POLL_MAX_MS, POLL_MS * 2 ** failures));
  };
  document.addEventListener('visibilitychange', tick);
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', tick);
  };
}

function when(at) {
  const d = new Date(at * 1000);
  const time = { hour: 'numeric', minute: '2-digit' };
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], time)
    : d.toLocaleString([], { month: 'short', day: 'numeric', ...time });
}

/** One conversation. `admin` is which side we are on. */
function threadView(social, { path, send, them, admin, placeholder, empty = '' }) {
  const list = h('ol', { class: 'fb-list', role: 'log', 'aria-label': 'Messages', tabindex: '0' });
  const status = h('p', { class: 'social-note', role: 'status' }, 'Loading…');
  const rows = new Map(); // id -> <li>

  // Adds only what is new, so screen readers announce just that
  const add = messages => {
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    for (const m of messages) {
      if (rows.has(m.id)) continue;
      const own = m.admin === admin;
      const el = h('li', { class: own ? 'fb-msg own' : 'fb-msg' },
        h('div', { class: 'fb-meta' }, h('b', {}, own ? 'You' : them), h('time', {}, when(m.at))),
        h('p', {}, m.text));
      const next = [...rows].filter(([id]) => id > m.id).sort(([a], [b]) => a - b)[0];
      list.insertBefore(el, next ? next[1] : null);
      rows.set(m.id, el);
    }
    if (atEnd) list.scrollTop = list.scrollHeight;
  };

  const onclose = poll(async isCurrent => {
    const { messages } = await social.signedIn(path);
    if (!isCurrent()) return;
    add(messages);
    status.textContent = rows.size ? '' : empty;
    if (!admin) social.setUnread(false);
  }, status);

  const input = h('textarea', {
    name: 'text', rows: 2, maxlength: 1000, required: true, placeholder, 'aria-label': 'Message', 'data-focus': true,
    onkeydown: e => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      el.requestSubmit();
    }
  });
  const el = form({
    fields: [input],
    submit: 'Send',
    send: async ({ text }) => {
      const { message } = await social.signedIn('feedback', send(text));
      if (input.value === text) input.value = '';
      input.focus();
      status.textContent = '';
      list.scrollTop = list.scrollHeight;
      add([message]);
    }
  });
  el.className = 'fb-form';
  return { body: [list, status, el], onclose };
}

function inboxView(social, open) {
  const list = h('ul', { class: 'fb-list', 'aria-label': 'Conversations' });
  const status = h('p', { class: 'social-note', role: 'status' }, 'Loading…');
  let shown = '';
  const onclose = poll(async isCurrent => {
    const { threads } = await social.signedIn('feedback');
    if (!isCurrent()) return;
    status.textContent = threads.length ? '' : 'No feedback yet.';
    social.setUnread(threads.some(t => t.unread));
    const state = JSON.stringify(threads);
    if (state === shown) return; // keep the keyboard focus where it is
    shown = state;
    list.replaceChildren(...threads.map(t => h('li', {},
      h('button', { type: 'button', class: t.unread ? 'fb-thread unread' : 'fb-thread', onclick: () => open(t.name) },
        h('span', { class: 'fb-meta' }, h('b', {}, t.name), t.unread && h('em', {}, 'New'), h('time', {}, when(t.last.at))),
        h('span', { class: 'fb-preview' }, (t.last.admin ? 'You: ' : '') + t.last.text)))));
  }, status);
  return { body: [list, status], onclose };
}
