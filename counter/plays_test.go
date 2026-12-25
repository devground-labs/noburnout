package counter

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func play(t *testing.T, rdb *redis.Client, method, query, ip, origin string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(method, "http://noburnout.test/api/plays"+query, nil)
	req.Host = "noburnout.test"
	req.Header.Set("X-Forwarded-For", ip)
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	rec := httptest.NewRecorder()
	ServePlays(rec, req, rdb)
	return rec.Code, strings.TrimSpace(rec.Body.String())
}

func TestCountsEachGameOncePerPersonPerDay(t *testing.T) {
	rdb := setup(t)
	playLimit = newLimiter(30, time.Minute)
	o := "https://noburnout.test"

	for _, p := range [][2]string{
		{"type-storm", "1.1.1.1"},
		{"type-storm", "1.1.1.1"}, // same person, same game: not counted again
		{"snake", "1.1.1.1"},
		{"type-storm", "2.2.2.2"},
	} {
		if code, body := play(t, rdb, http.MethodPost, "?game="+p[0], p[1], o); code != http.StatusNoContent {
			t.Fatalf("%v: %d %s", p, code, body)
		}
	}
	if code, body := play(t, rdb, http.MethodGet, "", "3.3.3.3", ""); code != 200 || body != `{"plays":{"snake":1,"type-storm":2}}` {
		t.Fatalf("get: %d %s", code, body)
	}
}

func TestPlaysRefusesWhatItShould(t *testing.T) {
	rdb := setup(t)
	playLimit = newLimiter(5, time.Minute)
	o := "https://noburnout.test"

	for _, c := range []struct {
		method, query, origin string
		want                  int
	}{
		{http.MethodPost, "?game=made-up", o, http.StatusBadRequest},
		{http.MethodPost, "", o, http.StatusBadRequest},
		{http.MethodPost, "?game=snake", "https://evil.example", http.StatusForbidden},
		{http.MethodPost, "?game=snake", "", http.StatusForbidden},
		{http.MethodPut, "?game=snake", o, http.StatusMethodNotAllowed},
		{http.MethodPost, "?game=snake", o, http.StatusTooManyRequests},
	} {
		if code, body := play(t, rdb, c.method, c.query, "4.4.4.4", c.origin); code != c.want {
			t.Errorf("%+v: got %d %s", c, code, body)
		}
	}
	if _, body := play(t, rdb, http.MethodGet, "", "5.5.5.5", ""); body != `{"plays":{}}` {
		t.Fatalf("refused plays must not count: %s", body)
	}
	if code, _ := play(t, nil, http.MethodGet, "", "5.5.5.5", ""); code != http.StatusServiceUnavailable {
		t.Fatalf("without Redis: %d", code)
	}
}
