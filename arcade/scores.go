package arcade

import (
	_ "embed"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

const topSize = 10

// board is one leaderboard. The list is shared with the frontend (src/framework/social.js).
//
// Games run in the browser, so a determined player can send a made-up score. Min and Max
// reject impossible ones; admins can remove the rest.
type board struct {
	Game, Mode string
	Asc        bool // lower is better, as in race times
	Min, Max   int64
}

//go:embed boards.json
var boardsJSON []byte

var boards = func() (list []board) {
	if err := json.Unmarshal(boardsJSON, &list); err != nil {
		panic(err)
	}
	return list
}()

func (b *board) key() string { return prefix + "board:" + b.Game + ":" + b.Mode }

func findBoard(game, mode string) (*board, error) {
	for i := range boards {
		if boards[i].Game == game && boards[i].Mode == mode {
			return &boards[i], nil
		}
	}
	return nil, fail(http.StatusNotFound, "There is no leaderboard for that game.")
}

type entry struct {
	Rank  int64  `json:"rank"`
	Name  string `json:"name"`
	Score int64  `json:"score"`
}

// submitScript keeps a player's best score and returns {improved, best}, or nothing if the
// account is gone. best stays a string: servers differ in how they print large numbers.
var submitScript = redis.NewScript(`
if redis.call('EXISTS', KEYS[2]) == 0 then return {} end
local improved = redis.call('ZADD', KEYS[1], ARGV[3], 'CH', ARGV[1], ARGV[2])
return {tostring(improved), redis.call('ZSCORE', KEYS[1], ARGV[2])}
`)

// rank is 1 plus the number of players with a strictly better score, so ties share a rank.
func (a *api) rank(b *board, score int64) (int64, error) {
	lo, hi := "("+strconv.FormatInt(score, 10), "+inf"
	if b.Asc {
		lo, hi = "-inf", lo
	}
	ahead, err := a.rdb.ZCount(a.ctx, b.key(), lo, hi).Result()
	return ahead + 1, err
}

// Scores handles /api/scores.
func Scores(w http.ResponseWriter, r *http.Request, rdb *redis.Client) {
	serve(w, r, rdb, getScores, postScore)
}

// standing is one board as the leaderboard page shows it.
type standing struct {
	Game  string  `json:"game"`
	Mode  string  `json:"mode"`
	Top   []entry `json:"top"`
	Total int64   `json:"total"`
	You   *entry  `json:"you"`
}

// getScores returns the top of every board. The plain response is the same for everyone and
// cached by the CDN; with me=1 it adds the signed-in player's places and is not cached.
func getScores(a *api) (any, error) {
	personal := a.r.URL.Query().Get("me") == "1"
	var u *user
	if personal {
		var err error
		if u, err = a.session(); err != nil {
			return nil, err
		}
	}

	pipe := a.rdb.Pipeline()
	tops := make([]*redis.ZSliceCmd, len(boards))
	totals := make([]*redis.IntCmd, len(boards))
	mine := make([]*redis.FloatCmd, len(boards))
	for i := range boards {
		b := &boards[i]
		tops[i] = pipe.ZRangeArgsWithScores(a.ctx, redis.ZRangeArgs{Key: b.key(), Start: 0, Stop: topSize - 1, Rev: !b.Asc})
		totals[i] = pipe.ZCard(a.ctx, b.key())
		if u != nil {
			mine[i] = pipe.ZScore(a.ctx, b.key(), u.Name)
		}
	}
	_, _ = pipe.Exec(a.ctx) // checked per command: having no score on a board is not an error

	list := make([]standing, len(boards))
	for i := range boards {
		b := &boards[i]
		for _, err := range []error{tops[i].Err(), totals[i].Err()} {
			if err != nil {
				return nil, err
			}
		}
		st := standing{Game: b.Game, Mode: b.Mode, Top: ranked(tops[i].Val()), Total: totals[i].Val()}
		if u != nil {
			if err := mine[i].Err(); err != nil && err != redis.Nil {
				return nil, err
			} else if err == nil {
				if st.You, err = a.place(b, u.Name, int64(mine[i].Val()), st.Top); err != nil {
					return nil, err
				}
			}
		}
		list[i] = st
	}
	if !personal {
		a.w.Header().Set("Cache-Control", "public, max-age=0, s-maxage=10")
	}
	return map[string]any{"boards": list}, nil
}

// ranked numbers the players of a sorted board. Equal scores share a rank.
func ranked(zs []redis.Z) []entry {
	top := make([]entry, 0, len(zs))
	for i, z := range zs {
		e := entry{Rank: int64(i + 1), Name: z.Member.(string), Score: int64(z.Score)}
		if i > 0 && top[i-1].Score == e.Score {
			e.Rank = top[i-1].Rank
		}
		top = append(top, e)
	}
	return top
}

// place finds a player's rank, asking Redis only if they are not in the top list.
func (a *api) place(b *board, name string, score int64, top []entry) (*entry, error) {
	for i := range top {
		if top[i].Name == name {
			return &top[i], nil
		}
	}
	rank, err := a.rank(b, score)
	return &entry{Rank: rank, Name: name, Score: score}, err
}

func postScore(a *api) (any, error) {
	var in struct {
		Action, Game, Mode, Name string
		Score                    int64
	}
	if err := a.decode(&in); err != nil {
		return nil, err
	}
	b, err := findBoard(in.Game, in.Mode)
	if err != nil {
		return nil, err
	}
	u, err := a.requireUser()
	if err != nil {
		return nil, err
	}
	switch in.Action {
	case "submit":
		if in.Score < b.Min || in.Score > b.Max {
			return nil, fail(http.StatusBadRequest, "That score is not possible.")
		}
		if err := a.allow("score", u.id(), 30, time.Minute); err != nil {
			return nil, err
		}
		keep := "GT"
		if b.Asc {
			keep = "LT"
		}
		res, err := submitScript.Run(a.ctx, a.rdb, []string{b.key(), userKey(u.id())}, in.Score, u.Name, keep).StringSlice()
		if err != nil {
			return nil, err
		}
		if len(res) != 2 {
			return nil, errSignedOut
		}
		f, err := strconv.ParseFloat(res[1], 64)
		if err != nil {
			return nil, err
		}
		best := int64(f)
		rank, err := a.rank(b, best)
		return map[string]any{"improved": res[0] != "0", "best": best, "rank": rank}, err
	case "remove":
		if !u.Admin {
			return nil, errAdminOnly
		}
		return map[string]bool{"ok": true}, a.rdb.ZRem(a.ctx, b.key(), in.Name).Err()
	}
	return nil, fail(http.StatusBadRequest, "Unknown action.")
}
