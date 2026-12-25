// How many people are playing each game right now, for the badges on the game cards.
//
// While a game is open its tab checks in once a minute (api/live.go), and the landing page asks
// for the counts every half minute. A tab in the background, or one nobody has touched for a few
// minutes, stays silent and drops out of the count. Everything here fails quietly: without the
// API the cards simply have no badge.

const ENDPOINT = '/api/live';
const BEAT = 60_000; // the server forgets a player after 2.5 of these
const LOOK = 30_000;
const IDLE = 3 * 60_000;

/** "3 playing", or nothing when nobody is. */
export const liveLabel = n => (n > 0 ? `${new Intl.NumberFormat('en').format(n)} playing` : '');

/** Is there still somebody at this tab? */
export const isPresent = (hidden, lastInput, now) => !hidden && now - lastInput < IDLE;

// Made up for each page load and never stored, so it says nothing about who is playing
const tab = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

let playing = null;
let beatTimer = 0;
let lastInput = 0;

function send(game, left = false) {
  const url = `${ENDPOINT}?game=${encodeURIComponent(game)}&tab=${tab}${left ? '&left=1' : ''}`;
  fetch(url, { method: 'POST', keepalive: true }).catch(() => {}); // keepalive: it may be the last thing the page does
}

function beat() {
  if (playing && isPresent(document.hidden, lastInput, Date.now())) send(playing);
}

/** Tells the server which game this tab is playing; null when it is back in the lobby. */
export function setPlaying(game) {
  if (game === playing) return;
  if (playing) send(playing, true);
  playing = game;
  clearInterval(beatTimer);
  if (!game) return;
  lastInput = Date.now();
  beat();
  beatTimer = setInterval(beat, BEAT);
}

async function fetchLive() {
  try {
    const res = await fetch(ENDPOINT, { headers: { Accept: 'application/json' } });
    if (!res.ok) return {};
    return (await res.json()).live || {};
  } catch {
    return {};
  }
}

/** Calls show({ game id: players }) now and then, while the landing page is on screen. */
export function initLive(show) {
  const touched = () => (lastInput = Date.now());
  ['keydown', 'pointerdown', 'pointermove'].forEach(type => {
    window.addEventListener(type, touched, { capture: true, passive: true });
  });
  window.addEventListener('pagehide', () => playing && send(playing, true));

  const look = async () => {
    if (playing || document.hidden) return;
    show(await fetchLive());
  };
  look();
  setInterval(look, LOOK);
  document.addEventListener('visibilitychange', () => {
    look();
    beat(); // back in the game
  });
}
