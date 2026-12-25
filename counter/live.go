package counter

import (
	"context"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	liveKey = "noburnout:live" // sorted set: "<game>|<IP hash>|<tab>" -> when it last checked in

	// The page checks in every minute (src/framework/live.js); two missed ones and the player is gone.
	liveFor = 150 * time.Second

	// Most players counted per game from one address: enough for an office, too few to fake a crowd.
	livePerIP = 10
)

// liveLimit caps requests per IP per minute before Redis is touched. An office shares one IP.
var liveLimit = newLimiter(60, time.Minute)

// A random id the page makes up for each tab, so colleagues behind one IP count separately.
var tabID = regexp.MustCompile(`^[a-z0-9]{8,16}$`)

var liveNow = time.Now // replaced in tests

// ServeLive handles /api/live using the given Redis client.
//
//	GET  /api/live                          -> {"live": {"type-storm": N, ...}}, games being played now
//	POST /api/live?game=<id>&tab=<tab>      -> this tab is playing the game, 204
//	POST /api/live?game=<id>&tab=<tab>&left=1 -> this tab has left the game, 204
func ServeLive(w http.ResponseWriter, r *http.Request, rdb *redis.Client) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")

	if rdb == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "live counts unavailable"})
		return
	}

	ip := clientIP(r)
	if ok, retry := liveLimit.allow(ip); !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(retry.Seconds())+1))
		writeJSON(w, http.StatusTooManyRequests, map[string]any{"error": "too many requests"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	now := liveNow()
	oldest := strconv.FormatInt(now.Add(-liveFor).Unix(), 10)

	switch r.Method {
	case http.MethodGet:
		members, err := rdb.ZRangeByScore(ctx, liveKey, &redis.ZRangeBy{Min: oldest, Max: "+inf"}).Result()
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": "live counts unavailable"})
			return
		}
		// One answer from the CDN serves everybody on the landing page for half a minute.
		w.Header().Set("Cache-Control", "public, s-maxage=30, stale-while-revalidate=30")
		writeJSON(w, http.StatusOK, map[string]any{"live": countLive(members)})

	case http.MethodPost:
		if !sameOrigin(r) {
			writeJSON(w, http.StatusForbidden, map[string]any{"error": "forbidden"})
			return
		}
		q := r.URL.Query()
		game, tab := q.Get("game"), q.Get("tab")
		if !slices.Contains(Games, game) || !tabID.MatchString(tab) {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "unknown game or tab"})
			return
		}
		member := game + "|" + hashIP(ip) + "|" + tab
		var err error
		if q.Get("left") != "" {
			_, err = rdb.Pipelined(ctx, func(p redis.Pipeliner) error {
				p.ZRem(ctx, liveKey, member)
				p.ZRemRangeByScore(ctx, liveKey, "-inf", "("+oldest) // and those who left without a word
				return nil
			})
		} else {
			err = rdb.ZAdd(ctx, liveKey, redis.Z{Score: float64(now.Unix()), Member: member}).Err()
		}
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": "live counts unavailable"})
			return
		}
		w.WriteHeader(http.StatusNoContent)

	default:
		w.Header().Set("Allow", "GET, POST")
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"error": "method not allowed"})
	}
}

// countLive adds up the players of each game, taking at most livePerIP from one address.
func countLive(members []string) map[string]int {
	live := map[string]int{}
	perIP := map[string]int{}
	for _, m := range members {
		cut := strings.LastIndexByte(m, '|')
		if cut < 0 {
			continue
		}
		who := m[:cut] // "<game>|<IP hash>"
		if perIP[who]++; perIP[who] > livePerIP {
			continue
		}
		game, _, _ := strings.Cut(who, "|")
		live[game]++
	}
	return live
}
