// How many people are playing each game right now, for the badges on the game cards.
//
// Opening a game makes one call (api/live.go), and showing the landing page makes one to read the
// counts. Nothing runs on a timer, so the server takes a player to be playing for ten minutes.
// Everything here fails quietly: without the API the cards simply have no badge.

const ENDPOINT = '/api/live';

/** "3 playing", or nothing when nobody is. */
export const liveLabel = n => (n > 0 ? `${new Intl.NumberFormat('en').format(n)} playing` : '');

// Made up for each page load and never stored, so it says nothing about who is playing
const tab = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

let last = null; // the game this tab opened before, which it is no longer playing

/** Tells the server, once, that this tab has opened a game. */
export async function startPlaying(game) {
  const from = last && last !== game ? `&from=${encodeURIComponent(last)}` : '';
  last = game;
  try {
    await fetch(`${ENDPOINT}?game=${encodeURIComponent(game)}&tab=${tab}${from}`, { method: 'POST', keepalive: true });
  } catch {
    /* not worth bothering the player */
  }
}

/** Resolves to { game id: players }, or to {} if the API is unavailable. */
export async function fetchLive() {
  try {
    const res = await fetch(ENDPOINT, { headers: { Accept: 'application/json' } });
    if (!res.ok) return {};
    return (await res.json()).live || {};
  } catch {
    return {};
  }
}
