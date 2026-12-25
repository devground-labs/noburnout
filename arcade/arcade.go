// Package arcade implements accounts, leaderboards and feedback.
//
//	/api/account  sign up, log in, log out, change password, delete account
//	/api/scores   per-game leaderboards
//	/api/feedback private conversations between a player and the admin
//
// Everything is stored in the Redis database the visitor counter already uses.
// Configuration (environment variables), on top of the counter package's:
//
//	ADMIN_USERS   optional comma-separated usernames that read and answer feedback, and may
//	              remove scores and mute people. These names cannot be signed up, so create the account first.
package arcade

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/devground-labs/noburnout/counter"
	"github.com/redis/go-redis/v9"
)

const (
	prefix  = "noburnout:"
	maxBody = 8 << 10
)

// ipLimit caps requests per IP per minute before Redis is touched. It is local to one
// serverless instance; the limits that matter for abuse (see allow) are kept in Redis.
var ipLimit = counter.NewLimiter(120, time.Minute)

// apiError is an error that is safe to show to the player.
type apiError struct {
	status int
	msg    string
	retry  int // seconds, for 429
}

func (e *apiError) Error() string { return e.msg }

func fail(status int, msg string) error { return &apiError{status: status, msg: msg} }

var (
	errSignedOut = fail(http.StatusUnauthorized, "Please sign in first.")
	errAdminOnly = fail(http.StatusForbidden, "Only admins can do that.")
)

type api struct {
	rdb *redis.Client
	w   http.ResponseWriter
	r   *http.Request
	ctx context.Context
}

// serve runs the checks every endpoint shares, then get or post.
func serve(w http.ResponseWriter, r *http.Request, rdb *redis.Client, get, post func(*api) (any, error)) {
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "no-store") // get may relax this for public data

	ctx, cancel := context.WithTimeout(r.Context(), 6*time.Second)
	defer cancel()
	a := &api{rdb: rdb, w: w, r: r, ctx: ctx}

	out, err := a.dispatch(get, post)
	status := http.StatusOK
	if err != nil {
		h.Set("Cache-Control", "no-store")
		var ae *apiError
		if !errors.As(err, &ae) {
			log.Printf("arcade: %s %s: %v", r.Method, r.URL.Path, err)
			ae = &apiError{status: http.StatusBadGateway, msg: "Something went wrong. Please try again."}
		}
		if ae.retry > 0 {
			h.Set("Retry-After", strconv.Itoa(ae.retry))
		}
		status, out = ae.status, map[string]string{"error": ae.msg}
	}
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(out)
}

func (a *api) dispatch(get, post func(*api) (any, error)) (any, error) {
	if a.rdb == nil {
		return nil, fail(http.StatusServiceUnavailable, "This feature is not available right now.")
	}
	if ok, wait := ipLimit.Allow(counter.ClientIP(a.r)); !ok {
		return nil, tooMany(wait)
	}
	switch a.r.Method {
	case http.MethodGet:
		return get(a)
	case http.MethodPost:
		if !sameOrigin(a.r) {
			return nil, fail(http.StatusForbidden, "Forbidden.")
		}
		return post(a)
	default:
		a.w.Header().Set("Allow", "GET, POST")
		return nil, fail(http.StatusMethodNotAllowed, "Method not allowed.")
	}
}

// decode reads a small JSON body into v.
func (a *api) decode(v any) error {
	if !strings.HasPrefix(a.r.Header.Get("Content-Type"), "application/json") {
		return fail(http.StatusUnsupportedMediaType, "Expected JSON.")
	}
	body, err := io.ReadAll(http.MaxBytesReader(a.w, a.r.Body, maxBody))
	if err != nil {
		return fail(http.StatusRequestEntityTooLarge, "Request too large.")
	}
	if json.Unmarshal(body, v) != nil {
		return fail(http.StatusBadRequest, "Invalid request.")
	}
	return nil
}

// sameOrigin is the CSRF check for requests that change something. Browsers always send
// Origin with a POST and pages cannot forge it. It backs up the SameSite=Strict cookie.
// A localhost page is accepted only by a localhost server (the Vite dev proxy).
func sameOrigin(r *http.Request) bool {
	u, err := url.Parse(r.Header.Get("Origin"))
	if err != nil || u.Host == "" {
		return false
	}
	if strings.EqualFold(u.Host, r.Host) || strings.EqualFold(u.Host, r.Header.Get("X-Forwarded-Host")) {
		return true
	}
	if isLocal(u.Host) && isLocal(r.Host) {
		return true
	}
	return inList(os.Getenv("ALLOWED_HOSTS"), u.Hostname())
}

func isLocal(host string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	return host == "localhost" || host == "127.0.0.1"
}

// inList reports whether name is in a comma-separated list, ignoring case.
func inList(list, name string) bool {
	for _, v := range strings.Split(list, ",") {
		if v = strings.TrimSpace(v); v != "" && strings.EqualFold(v, name) {
			return true
		}
	}
	return false
}

var hitScript = redis.NewScript(`
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('TTL', KEYS[1])}
`)

// allow counts one action against a limit shared by every server instance.
func (a *api) allow(kind, who string, limit int64, per time.Duration) error {
	res, err := hitScript.Run(a.ctx, a.rdb, []string{prefix + "limit:" + kind + ":" + who}, int(per.Seconds())).Int64Slice()
	if err != nil {
		return err
	}
	if res[0] > limit {
		return tooMany(time.Duration(res[1]) * time.Second)
	}
	return nil
}

func tooMany(wait time.Duration) error {
	secs := max(1, int(wait.Seconds()))
	when := strconv.Itoa(secs) + " seconds"
	if secs == 1 {
		when = "a second"
	} else if secs > 90 {
		when = strconv.Itoa((secs+59)/60) + " minutes"
	}
	return &apiError{http.StatusTooManyRequests, "Slow down a little. Try again in " + when + ".", secs}
}

// ipKey is the caller's hashed address; raw IPs are never stored.
func (a *api) ipKey() string { return counter.HashIP(counter.ClientIP(a.r)) }
