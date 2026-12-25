package arcade

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/redis/go-redis/v9"
)

const (
	chatKey    = prefix + "chat"
	chatSeqKey = prefix + "chat:seq"
	chatShown  = 50  // messages returned
	chatKept   = 200 // messages stored; older ones are dropped
	chatMaxLen = 280
	muteFor    = 24 * time.Hour
)

// message is stored in a sorted set as "<id>:<json>", scored by id.
type message struct {
	ID   int64  `json:"id"`
	User string `json:"user"`
	Text string `json:"text"`
	At   int64  `json:"at"` // unix seconds
}

var sendScript = redis.NewScript(`
local id = redis.call('INCR', KEYS[2])
redis.call('ZADD', KEYS[1], id, id .. ':' .. ARGV[1])
redis.call('ZREMRANGEBYRANK', KEYS[1], 0, -1 - tonumber(ARGV[2]))
return id
`)

// Chat handles /api/chat.
func Chat(w http.ResponseWriter, r *http.Request, rdb *redis.Client) {
	serve(w, r, rdb, getChat, postChat)
}

// getChat returns the latest messages. The response is the same for everyone, so the CDN
// answers nearly all polling and Redis sees about one read every two seconds per region.
func getChat(a *api) (any, error) {
	raw, err := a.rdb.ZRange(a.ctx, chatKey, -chatShown, -1).Result()
	if err != nil {
		return nil, err
	}
	list := make([]message, 0, len(raw))
	for _, s := range raw {
		if m, ok := parseMessage(s); ok {
			list = append(list, m)
		}
	}
	a.w.Header().Set("Cache-Control", "public, max-age=0, s-maxage=2")
	return map[string]any{"messages": list}, nil
}

func parseMessage(s string) (m message, ok bool) {
	id, body, _ := strings.Cut(s, ":")
	if json.Unmarshal([]byte(body), &m) != nil {
		return m, false
	}
	n, err := strconv.ParseInt(id, 10, 64)
	m.ID = n
	return m, err == nil
}

func postChat(a *api) (any, error) {
	var in struct {
		Action, Text, Name string
		ID                 int64
	}
	if err := a.decode(&in); err != nil {
		return nil, err
	}
	u, err := a.requireUser()
	if err != nil {
		return nil, err
	}
	switch in.Action {
	case "send":
		return a.send(u, in.Text)
	case "delete":
		return a.deleteMessage(u, in.ID)
	case "mute":
		if !u.Admin {
			return nil, fail(http.StatusForbidden, "Only admins can do that.")
		}
		if !nameRule.MatchString(in.Name) {
			return nil, fail(http.StatusBadRequest, "Unknown player.")
		}
		return map[string]bool{"ok": true}, a.rdb.Set(a.ctx, muteKey(in.Name), "1", muteFor).Err()
	}
	return nil, fail(http.StatusBadRequest, "Unknown action.")
}

func muteKey(name string) string { return prefix + "mute:" + strings.ToLower(name) }

func (a *api) send(u *user, text string) (any, error) {
	text = cleanText(text)
	if text == "" {
		return nil, fail(http.StatusBadRequest, "Write a message first.")
	}
	if utf8.RuneCountInString(text) > chatMaxLen {
		return nil, fail(http.StatusBadRequest, "Messages can be up to 280 characters.")
	}
	muted, err := a.rdb.Exists(a.ctx, muteKey(u.Name)).Result()
	if err != nil {
		return nil, err
	}
	if muted == 1 {
		return nil, fail(http.StatusForbidden, "You can't post right now. Please try again tomorrow.")
	}
	if err := a.allow("chat", u.id(), 5, 15*time.Second); err != nil {
		return nil, err
	}
	if err := a.allow("chat-ip", a.ipKey(), 60, time.Minute); err != nil {
		return nil, err
	}
	m := message{User: u.Name, Text: text, At: time.Now().Unix()}
	body, err := json.Marshal(m)
	if err != nil {
		return nil, err
	}
	m.ID, err = sendScript.Run(a.ctx, a.rdb, []string{chatKey, chatSeqKey}, body, chatKept).Int64()
	return map[string]message{"message": m}, err
}

func (a *api) deleteMessage(u *user, id int64) (any, error) {
	at := strconv.FormatInt(id, 10)
	found, err := a.rdb.ZRangeByScore(a.ctx, chatKey, &redis.ZRangeBy{Min: at, Max: at}).Result()
	if err != nil {
		return nil, err
	}
	if len(found) > 0 {
		if m, _ := parseMessage(found[0]); m.User != u.Name && !u.Admin {
			return nil, fail(http.StatusForbidden, "You can only delete your own messages.")
		}
		if err := a.rdb.ZRemRangeByScore(a.ctx, chatKey, at, at).Err(); err != nil {
			return nil, err
		}
	}
	return map[string]bool{"ok": true}, nil // already gone counts as deleted
}

// purgeMessages removes everything a deleted account posted.
func (a *api) purgeMessages(name string) error {
	raw, err := a.rdb.ZRange(a.ctx, chatKey, 0, -1).Result()
	if err != nil {
		return err
	}
	var gone []any
	for _, s := range raw {
		if m, ok := parseMessage(s); ok && m.User == name {
			gone = append(gone, s)
		}
	}
	if len(gone) == 0 {
		return nil
	}
	return a.rdb.ZRem(a.ctx, chatKey, gone...).Err()
}

// cleanText puts a message on one line and drops invisible characters that could reorder or
// hide text. It keeps the joiner emoji need, and limits stacked accents.
func cleanText(s string) string {
	var b strings.Builder
	marks := 0
	for _, r := range strings.ToValidUTF8(s, "") {
		if unicode.Is(unicode.Mn, r) || unicode.Is(unicode.Me, r) {
			if marks++; marks > 3 {
				continue
			}
		} else {
			marks = 0
		}
		switch {
		case unicode.IsSpace(r) || unicode.IsControl(r):
			b.WriteByte(' ')
		case r != '\u200d' && unicode.Is(unicode.Cf, r):
		default:
			b.WriteRune(r)
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}
