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

// Feedback is a private conversation between one player and the admin. Players only ever reach
// their own thread: its key comes from their session, never from the request.
const (
	feedbackSeqKey   = prefix + "feedback:seq"
	feedbackInboxKey = prefix + "feedback:inbox"        // sorted set: player id, scored by their thread's last message id
	feedbackLastKey  = prefix + "feedback:last"         // hash: player id -> the thread's last message, for the inbox
	unreadByAdminKey = prefix + "feedback:unread-admin" // set: player ids the admin has not read
	unreadByUserKey  = prefix + "feedback:unread-user"  // set: player ids with a reply they have not read

	threadKept    = 200 // messages stored per player; older ones are dropped
	inboxShown    = 100
	feedbackMax   = 1000 // characters
	perMinute     = 5    // messages a player may send in any 60 seconds
	muteFor       = 24 * time.Hour
	perMinuteText = "You can send 5 messages a minute. "
)

func threadKey(id string) string { return prefix + "feedback:thread:" + id }

// message is stored in the thread's sorted set as "<id>:<json>", scored by id. Admin is all a
// player learns about who replied, so the admin's username stays private.
type message struct {
	ID    int64  `json:"id"`
	Admin bool   `json:"admin"`
	Text  string `json:"text"`
	At    int64  `json:"at"` // unix seconds
}

// thread is one line of the admin's inbox.
type thread struct {
	Name   string  `json:"name"`
	Unread bool    `json:"unread"`
	Last   message `json:"last"`
}

// sendScript appends to a player's thread and marks it unread for the other side.
// It returns 0 if the player's account is gone.
var sendScript = redis.NewScript(`
local name = redis.call('HGET', KEYS[1], 'name')
if not name then return 0 end
local id = redis.call('INCR', KEYS[2])
redis.call('ZADD', KEYS[3], id, id .. ':' .. ARGV[2])
redis.call('ZREMRANGEBYRANK', KEYS[3], 0, -1 - tonumber(ARGV[3]))
redis.call('ZADD', KEYS[4], id, ARGV[1])
redis.call('HSET', KEYS[5], ARGV[1], name .. ':' .. id .. ':' .. ARGV[2])
redis.call('SADD', KEYS[6], ARGV[1])
return id
`)

// recentScript allows ARGV[1] messages in any ARGV[2] milliseconds. Unlike allow, whose window
// starts with the first message, it cannot be doubled by sending around the end of a window.
// It returns 0, or how many milliseconds to wait.
var recentScript = redis.NewScript(`
local limit, window, now = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3])
local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
if oldest and now - tonumber(oldest) < window then return window - (now - tonumber(oldest)) end
redis.call('LPUSH', KEYS[1], ARGV[3])
redis.call('LTRIM', KEYS[1], 0, limit - 1)
redis.call('PEXPIRE', KEYS[1], window)
return 0
`)

var now = time.Now // replaced in tests

// Feedback handles /api/feedback.
func Feedback(w http.ResponseWriter, r *http.Request, rdb *redis.Client) {
	serve(w, r, rdb, getFeedback, postFeedback)
}

// getFeedback returns a player their own thread. An admin gets the inbox, or one player's thread
// with ?user=name. Reading a thread marks it read.
func getFeedback(a *api) (any, error) {
	u, err := a.requireUser()
	if err != nil {
		return nil, err
	}
	if !u.Admin {
		return a.thread(u.id(), unreadByUserKey)
	}
	name := a.r.URL.Query().Get("user")
	if name == "" {
		return a.inbox()
	}
	if !nameRule.MatchString(name) {
		return nil, errNoPlayer
	}
	return a.thread(strings.ToLower(name), unreadByAdminKey)
}

var errNoPlayer = fail(http.StatusNotFound, "That player no longer exists.")

func (a *api) thread(id, unreadKey string) (any, error) {
	pipe := a.rdb.Pipeline()
	raw := pipe.ZRange(a.ctx, threadKey(id), 0, -1)
	pipe.SRem(a.ctx, unreadKey, id)
	if _, err := pipe.Exec(a.ctx); err != nil {
		return nil, err
	}
	list := make([]message, 0, len(raw.Val()))
	for _, s := range raw.Val() {
		if m, ok := parseMessage(s); ok {
			list = append(list, m)
		}
	}
	return map[string]any{"messages": list}, nil
}

func (a *api) inbox() (any, error) {
	ids, err := a.rdb.ZRevRange(a.ctx, feedbackInboxKey, 0, inboxShown-1).Result()
	if err != nil {
		return nil, err
	}
	list := make([]thread, 0, len(ids))
	if len(ids) == 0 {
		return map[string]any{"threads": list}, nil
	}
	pipe := a.rdb.Pipeline()
	last := pipe.HMGet(a.ctx, feedbackLastKey, ids...)
	unread := pipe.SMembersMap(a.ctx, unreadByAdminKey)
	if _, err := pipe.Exec(a.ctx); err != nil {
		return nil, err
	}
	for i, v := range last.Val() {
		s, _ := v.(string)
		name, rest, _ := strings.Cut(s, ":")
		if m, ok := parseMessage(rest); ok {
			_, isUnread := unread.Val()[ids[i]]
			list = append(list, thread{Name: name, Unread: isUnread, Last: m})
		}
	}
	return map[string]any{"threads": list}, nil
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

func postFeedback(a *api) (any, error) {
	var in struct{ Action, Text, To, Name string }
	if err := a.decode(&in); err != nil {
		return nil, err
	}
	u, err := a.requireUser()
	if err != nil {
		return nil, err
	}
	switch in.Action {
	case "send":
		return a.sendFeedback(u, in.Text)
	case "reply":
		if !u.Admin {
			return nil, errAdminOnly
		}
		if !nameRule.MatchString(in.To) {
			return nil, errNoPlayer
		}
		text, err := checkText(in.Text)
		if err != nil {
			return nil, err
		}
		if err := a.allow("reply", u.id(), 60, time.Minute); err != nil {
			return nil, err
		}
		return a.append(strings.ToLower(in.To), message{Admin: true, Text: text}, unreadByUserKey)
	case "mute":
		if !u.Admin {
			return nil, errAdminOnly
		}
		if !nameRule.MatchString(in.Name) {
			return nil, errNoPlayer
		}
		return map[string]bool{"ok": true}, a.rdb.Set(a.ctx, muteKey(in.Name), "1", muteFor).Err()
	}
	return nil, fail(http.StatusBadRequest, "Unknown action.")
}

func muteKey(name string) string { return prefix + "mute:" + strings.ToLower(name) }

func (a *api) sendFeedback(u *user, text string) (any, error) {
	if u.Admin {
		return nil, fail(http.StatusBadRequest, "Open a player's conversation to reply.")
	}
	text, err := checkText(text)
	if err != nil {
		return nil, err
	}
	muted, err := a.rdb.Exists(a.ctx, muteKey(u.Name)).Result()
	if err != nil {
		return nil, err
	}
	if muted == 1 {
		return nil, fail(http.StatusForbidden, "You can't send messages right now. Please try again tomorrow.")
	}
	wait, err := recentScript.Run(a.ctx, a.rdb, []string{prefix + "limit:feedback:" + u.id()},
		perMinute, time.Minute.Milliseconds(), now().UnixMilli()).Int64()
	if err != nil {
		return nil, err
	}
	if wait > 0 {
		secs := int(wait/1000) + 1
		return nil, &apiError{http.StatusTooManyRequests, perMinuteText + "Try again in " + strconv.Itoa(secs) + "s.", secs}
	}
	return a.append(u.id(), message{Text: text}, unreadByAdminKey)
}

func (a *api) append(id string, m message, unreadKey string) (any, error) {
	m.At = now().Unix()
	body, err := json.Marshal(m)
	if err != nil {
		return nil, err
	}
	keys := []string{userKey(id), feedbackSeqKey, threadKey(id), feedbackInboxKey, feedbackLastKey, unreadKey}
	m.ID, err = sendScript.Run(a.ctx, a.rdb, keys, id, body, threadKept).Int64()
	if err != nil {
		return nil, err
	}
	if m.ID == 0 {
		return nil, errNoPlayer
	}
	return map[string]message{"message": m}, nil
}

// hasUnread reports whether the feedback button should show a dot.
func (a *api) hasUnread(u *user) (bool, error) {
	if u.Admin {
		n, err := a.rdb.SCard(a.ctx, unreadByAdminKey).Result()
		return n > 0, err
	}
	return a.rdb.SIsMember(a.ctx, unreadByUserKey, u.id()).Result()
}

// purgeFeedback removes a deleted account's conversation.
func (a *api) purgeFeedback(id string) error {
	pipe := a.rdb.Pipeline()
	pipe.Del(a.ctx, threadKey(id))
	pipe.ZRem(a.ctx, feedbackInboxKey, id)
	pipe.HDel(a.ctx, feedbackLastKey, id)
	pipe.SRem(a.ctx, unreadByAdminKey, id)
	pipe.SRem(a.ctx, unreadByUserKey, id)
	_, err := pipe.Exec(a.ctx)
	return err
}

func checkText(s string) (string, error) {
	s = cleanText(s)
	if s == "" {
		return "", fail(http.StatusBadRequest, "Write a message first.")
	}
	if utf8.RuneCountInString(s) > feedbackMax {
		return "", fail(http.StatusBadRequest, "Messages can be up to 1,000 characters.")
	}
	return s, nil
}

// cleanText tidies spacing, keeping at most one blank line in a row, and drops invisible
// characters that could reorder or hide text. It keeps the joiner emoji need, and limits
// stacked accents.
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
		case r == '\n':
			b.WriteByte('\n')
		case unicode.IsSpace(r) || unicode.IsControl(r):
			b.WriteByte(' ')
		case r != '\u200d' && unicode.Is(unicode.Cf, r):
		default:
			b.WriteRune(r)
		}
	}
	var lines []string
	for _, line := range strings.Split(b.String(), "\n") {
		line = strings.Join(strings.Fields(line), " ")
		if line == "" && (len(lines) == 0 || lines[len(lines)-1] == "") {
			continue
		}
		lines = append(lines, line)
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}
