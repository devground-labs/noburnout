package arcade

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/redis/go-redis/v9"
)

const (
	sessionTTL = 30 * 24 * time.Hour
	minPass    = 8
	maxPass    = 128
)

// ASCII only, so nobody can pass for someone else with look-alike letters.
var nameRule = regexp.MustCompile(`^[A-Za-z0-9_]{3,16}$`)

const reservedNames = "admin,administrator,moderator,mod,noburnout,official,system,support,staff,owner,root,anonymous,guest,null,undefined"

// user is a signed-in player. Accounts live in the hash user:<lowercase name> with the fields
// name, pw, epoch and created. A session is only good for the epoch it was made in, so
// changing epoch signs out every device at once.
type user struct {
	Name  string `json:"name"`
	Admin bool   `json:"admin"`
	// Unread is true when there is feedback, or a reply to it, that this user has not read.
	Unread bool `json:"unread"`
	epoch  string
}

func (u *user) id() string { return strings.ToLower(u.Name) }

func userKey(id string) string { return prefix + "user:" + id }

func newUser(name, epoch string) *user {
	return &user{Name: name, epoch: epoch, Admin: inList(os.Getenv("ADMIN_USERS"), name)}
}

// createScript claims a username, or returns 0 if it is taken.
var createScript = redis.NewScript(`
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('HSET', KEYS[1], 'name', ARGV[1], 'pw', ARGV[2], 'epoch', ARGV[3], 'created', ARGV[4])
return 1
`)

// passwordScript and deleteScript only act if the account has not changed since it was read.
var passwordScript = redis.NewScript(`
if redis.call('HGET', KEYS[1], 'epoch') ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'pw', ARGV[2], 'epoch', ARGV[3])
return 1
`)

var deleteScript = redis.NewScript(`
if redis.call('HGET', KEYS[1], 'epoch') ~= ARGV[1] then return 0 end
return redis.call('DEL', KEYS[1])
`)

// Account handles /api/account.
func Account(w http.ResponseWriter, r *http.Request, rdb *redis.Client) {
	serve(w, r, rdb, func(a *api) (any, error) {
		u, err := a.session()
		if u != nil {
			u.Unread, err = a.hasUnread(u)
		}
		return reply(u), err
	}, postAccount)
}

func reply(u *user) any { return map[string]*user{"user": u} }

func postAccount(a *api) (any, error) {
	var in struct{ Action, Name, Password, NewPassword string }
	if err := a.decode(&in); err != nil {
		return nil, err
	}
	switch in.Action {
	case "signup":
		return a.signup(in.Name, in.Password)
	case "login":
		return a.login(in.Name, in.Password)
	case "logout":
		return a.logout()
	case "password":
		return a.changePassword(in.Password, in.NewPassword)
	case "delete":
		return a.deleteAccount(in.Password)
	}
	return nil, fail(http.StatusBadRequest, "Unknown action.")
}

func checkNewPassword(name, password string) error {
	switch {
	case !utf8.ValidString(password) || utf8.RuneCountInString(password) < minPass:
		return fail(http.StatusBadRequest, "Use at least 8 characters for your password.")
	case utf8.RuneCountInString(password) > maxPass:
		return fail(http.StatusBadRequest, "Use at most 128 characters for your password.")
	case strings.EqualFold(password, name) || inList(commonPasswords, password):
		return fail(http.StatusBadRequest, "That password is too easy to guess. Please pick another.")
	}
	return nil
}

func (a *api) signup(name, password string) (any, error) {
	if !nameRule.MatchString(name) {
		return nil, fail(http.StatusBadRequest, "Usernames are 3 to 16 letters, numbers or underscores.")
	}
	if err := checkNewPassword(name, password); err != nil {
		return nil, err
	}
	if err := a.allow("signup", a.ipKey(), 10, time.Hour); err != nil {
		return nil, err
	}
	taken := fail(http.StatusConflict, "That username is taken.")
	if inList(reservedNames, name) || inList(os.Getenv("ADMIN_USERS"), name) {
		return nil, taken
	}
	pw, err := hashPassword(a.ctx, password)
	if err != nil {
		return nil, err
	}
	u := newUser(name, randomToken())
	ok, err := createScript.Run(a.ctx, a.rdb, []string{userKey(u.id())}, name, pw, u.epoch, time.Now().Unix()).Bool()
	if err != nil && err != redis.Nil {
		return nil, err
	}
	if !ok {
		return nil, taken
	}
	return reply(u), a.startSession(u)
}

func (a *api) login(name, password string) (any, error) {
	wrong := fail(http.StatusUnauthorized, "Wrong username or password.")
	if err := a.allow("login", a.ipKey(), 30, 10*time.Minute); err != nil {
		return nil, err
	}
	if !nameRule.MatchString(name) || len(password) > 4*maxPass {
		return nil, wrong
	}
	id := strings.ToLower(name)
	if err := a.allow("login-name", id, 50, time.Hour); err != nil {
		return nil, err
	}
	u, err := a.verify(id, password)
	if err != nil {
		return nil, err
	}
	if u == nil {
		return nil, wrong
	}
	if u.Unread, err = a.hasUnread(u); err != nil {
		return nil, err
	}
	return reply(u), a.startSession(u)
}

// verify returns the account if the password is right, or nil.
func (a *api) verify(id, password string) (*user, error) {
	acc, err := a.rdb.HGetAll(a.ctx, userKey(id)).Result()
	if err != nil {
		return nil, err
	}
	ok, err := checkPassword(a.ctx, password, acc["pw"])
	if err != nil || !ok {
		return nil, err
	}
	return newUser(acc["name"], acc["epoch"]), nil
}

func (a *api) logout() (any, error) {
	if _, token := a.cookie(); token != "" {
		if err := a.rdb.Del(a.ctx, sessionKey(token)).Err(); err != nil {
			return nil, err
		}
	}
	a.setCookie("", -1)
	return reply(nil), nil
}

// reauth checks the signed-in player's password again before a sensitive change.
func (a *api) reauth(password string) (*user, error) {
	u, err := a.requireUser()
	if err != nil {
		return nil, err
	}
	if err := a.allow("reauth", u.id(), 10, 10*time.Minute); err != nil {
		return nil, err
	}
	if len(password) > 4*maxPass {
		return nil, fail(http.StatusForbidden, "That is not your current password.")
	}
	ok, err := a.verify(u.id(), password)
	if err != nil {
		return nil, err
	}
	if ok == nil {
		return nil, fail(http.StatusForbidden, "That is not your current password.")
	}
	return ok, nil
}

func (a *api) changePassword(current, next string) (any, error) {
	u, err := a.reauth(current)
	if err != nil {
		return nil, err
	}
	if err := checkNewPassword(u.Name, next); err != nil {
		return nil, err
	}
	pw, err := hashPassword(a.ctx, next)
	if err != nil {
		return nil, err
	}
	old := u.epoch
	u.epoch = randomToken()
	n, err := passwordScript.Run(a.ctx, a.rdb, []string{userKey(u.id())}, old, pw, u.epoch).Int()
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errSignedOut
	}
	return reply(u), a.startSession(u)
}

func (a *api) deleteAccount(password string) (any, error) {
	u, err := a.reauth(password)
	if err != nil {
		return nil, err
	}
	n, err := deleteScript.Run(a.ctx, a.rdb, []string{userKey(u.id())}, u.epoch).Int()
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errSignedOut
	}
	a.setCookie("", -1)
	pipe := a.rdb.Pipeline()
	for _, b := range boards {
		pipe.ZRem(a.ctx, b.key(), u.Name)
	}
	if _, err := pipe.Exec(a.ctx); err != nil {
		return nil, err
	}
	return reply(nil), a.purgeFeedback(u.id())
}

// ---------------------------------------------------------------------------
// Sessions: the cookie holds "<user id>.<random token>"; Redis holds only the token's hash.
// ---------------------------------------------------------------------------

func randomToken() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err) // no safe way to continue without randomness
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

func sessionKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return prefix + "session:" + hex.EncodeToString(sum[:])
}

// The __Host- prefix makes browsers insist on Secure, this exact host and path "/".
// Safari refuses Secure cookies on plain-http localhost, so development goes without.
func (a *api) cookieName() string {
	if isLocal(a.r.Host) {
		return "noburnout_dev_session"
	}
	return "__Host-noburnout_session"
}

func (a *api) setCookie(value string, maxAge int) {
	http.SetCookie(a.w, &http.Cookie{
		Name: a.cookieName(), Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, Secure: !isLocal(a.r.Host), SameSite: http.SameSiteStrictMode,
	})
}

func (a *api) cookie() (id, token string) {
	c, err := a.r.Cookie(a.cookieName())
	if err != nil {
		return "", ""
	}
	id, token, _ = strings.Cut(c.Value, ".")
	if !nameRule.MatchString(id) || len(token) != 43 {
		return "", ""
	}
	return id, token
}

func (a *api) startSession(u *user) error {
	token := randomToken()
	if err := a.rdb.Set(a.ctx, sessionKey(token), u.id()+":"+u.epoch, sessionTTL).Err(); err != nil {
		return err
	}
	a.setCookie(u.id()+"."+token, int(sessionTTL.Seconds()))
	return nil
}

// session returns the signed-in player, or nil. It takes one round trip to Redis.
func (a *api) session() (*user, error) {
	id, token := a.cookie()
	if token == "" {
		return nil, nil
	}
	pipe := a.rdb.Pipeline()
	sess := pipe.Get(a.ctx, sessionKey(token))
	acc := pipe.HMGet(a.ctx, userKey(id), "name", "epoch")
	_, _ = pipe.Exec(a.ctx) // checked per command: a missing session is not an error
	if err := sess.Err(); err != nil && err != redis.Nil {
		return nil, err
	}
	if err := acc.Err(); err != nil {
		return nil, err
	}
	name, _ := acc.Val()[0].(string)
	epoch, _ := acc.Val()[1].(string)
	if epoch == "" || sess.Val() != id+":"+epoch {
		return nil, nil
	}
	return newUser(name, epoch), nil
}

func (a *api) requireUser() (*user, error) {
	u, err := a.session()
	if err == nil && u == nil {
		err = errSignedOut
	}
	return u, err
}
