// How often each game is played, for the "Popular games" section of the landing page.
//
// The backend (api/plays.go) counts each person once per game per day. Everything here fails
// quietly: without the API the section shows the featured game on its own.

const ENDPOINT = '/api/plays';

/**
 * The game in the big card. Our own pick for now; set it to null to let the most played game
 * take the spot.
 */
export const FEATURED = 'type-storm';

const ALSO_POPULAR = 4; // games listed next to the featured one
const MIN_PLAYS = 10; // with fewer plays than this, the order says nothing yet

/** Splits the games into the featured one and the most played of the rest, with their plays. */
export function pickPopular(games, plays = {}, featuredId = FEATURED) {
  const ranked = games
    .map(game => ({ game, plays: plays[game.id] || 0 }))
    .sort((a, b) => b.plays - a.plays); // equal counts keep the order of the lobby
  const featured = ranked.find(r => r.game.id === featuredId) || ranked[0];
  const others = ranked.filter(r => r !== featured && r.plays >= MIN_PLAYS).slice(0, ALSO_POPULAR);
  return { featured, others };
}

/** "1,234 plays", or nothing while there are too few to be worth showing. */
export function playsLabel(n) {
  return n >= MIN_PLAYS ? `${new Intl.NumberFormat('en').format(n)} plays` : '';
}

/** Resolves to { game id: plays }, or to {} if the API is unavailable. */
export async function fetchPlays() {
  try {
    const res = await fetch(ENDPOINT, { headers: { Accept: 'application/json' } });
    if (!res.ok) return {};
    return (await res.json()).plays || {};
  } catch {
    return {};
  }
}

const counted = new Set(); // the server counts once a day anyway; this saves the requests

/** Counts a play of this game. */
export async function countPlay(gameId) {
  if (counted.has(gameId)) return;
  counted.add(gameId);
  try {
    await fetch(`${ENDPOINT}?game=${encodeURIComponent(gameId)}`, { method: 'POST', keepalive: true });
  } catch {
    /* not worth bothering the player */
  }
}
