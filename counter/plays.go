package counter

import (
	"context"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	playsKey     = "noburnout:plays" // hash: game id -> plays
	playedPrefix = "noburnout:played:"
)

// Games that can be counted. Anything else is refused, so nobody can fill Redis with made-up names.
// src/framework/plays.test.js checks this list against the games on the site.
var Games = []string{
	"astro-blaster",
	"beat-lanes",
	"bit-merge",
	"brick-breaker",
	"bug-sweeper",
	"code-word",
	"cyber-runner",
	"cyber-tanks",
	"firewall",
	"four-in-a-row",
	"gem-swap",
	"maze-paint",
	"overdrive",
	"pattern-recall",
	"pinball",
	"pocket-golf",
	"snake",
	"stack-tower",
	"type-storm",
}

// playScript counts a play unless the same IP hash already played this game in the last 24h.
var playScript = redis.NewScript(`
if redis.call('SET', KEYS[1], '1', 'NX', 'EX', ARGV[1]) then
  redis.call('HINCRBY', KEYS[2], ARGV[2], 1)
end
return 1
`)

// playLimit caps requests per IP per minute before Redis is touched.
var playLimit = newLimiter(30, time.Minute)

// ServePlays handles /api/plays using the given Redis client.
//
//	GET  /api/plays            -> {"plays": {"type-storm": N, ...}}
//	POST /api/plays?game=<id>  -> counts a play (once per game per 24h per anonymous IP hash), 204
func ServePlays(w http.ResponseWriter, r *http.Request, rdb *redis.Client) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")

	if rdb == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "play counts unavailable"})
		return
	}

	ip := clientIP(r)
	if ok, retry := playLimit.allow(ip); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(retry.Seconds())+1))
		writeJSON(w, http.StatusTooManyRequests, map[string]any{"error": "too many requests"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()

	switch r.Method {
	case http.MethodGet:
		all, err := rdb.HGetAll(ctx, playsKey).Result()
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": "play counts unavailable"})
			return
		}
		plays := make(map[string]int64, len(all))
		for game, v := range all {
			if n, err := strconv.ParseInt(v, 10, 64); err == nil {
				plays[game] = n
			}
		}
		// The order changes slowly, so the CDN can answer nearly every visitor.
		w.Header().Set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600")
		writeJSON(w, http.StatusOK, map[string]any{"plays": plays})

	case http.MethodPost:
		if !sameOrigin(r) {
			writeJSON(w, http.StatusForbidden, map[string]any{"error": "forbidden"})
			return
		}
		game := r.URL.Query().Get("game")
		if !slices.Contains(Games, game) {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "unknown game"})
			return
		}
		keys := []string{playedPrefix + hashIP(ip) + ":" + game, playsKey}
		if err := playScript.Run(ctx, rdb, keys, int(seenTTL.Seconds()), game).Err(); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": "play counts unavailable"})
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		w.Header().Set("Allow", "GET, POST")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
	}
}
