package counter

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

const site = "https://noburnout.test"

func live(t *testing.T, rdb *redis.Client, method, query, ip, origin string) (int, string) {
	t.Helper()
	req := httptest.NewRequest(method, "http://noburnout.test/api/live"+query, nil)
	req.Host = "noburnout.test"
	req.Header.Set("X-Forwarded-For", ip)
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	rec := httptest.NewRecorder()
	ServeLive(rec, req, rdb)
	return rec.Code, strings.TrimSpace(rec.Body.String())
}

func setupLive(t *testing.T, limit int) (*redis.Client, *time.Time) {
	t.Helper()
	rdb := setup(t)
	liveLimit = newLimiter(limit, time.Minute)
	now := time.Unix(1_800_000_000, 0)
	liveNow = func() time.Time { return now }
	t.Cleanup(func() { liveNow = time.Now })
	return rdb, &now
}

func TestLivePlayersComeAndGo(t *testing.T) {
	rdb, now := setupLive(t, 100)
	open := func(game, tab, ip, more string) {
		t.Helper()
		if code, body := live(t, rdb, http.MethodPost, "?game="+game+"&tab="+tab+more, ip, site); code != http.StatusNoContent {
			t.Fatalf("%s %s: %d %s", game, tab, code, body)
		}
	}
	want := func(body string) {
		t.Helper()
		if _, got := live(t, rdb, http.MethodGet, "", "9.9.9.9", ""); got != `{"live":`+body+`}` {
			t.Fatalf("got %s, want %s", got, body)
		}
	}

	want(`{}`)
	open("type-storm", "aaaaaaaa", "1.1.1.1", "")
	open("type-storm", "aaaaaaaa", "1.1.1.1", "") // opening it again is still one player
	open("type-storm", "bbbbbbbb", "1.1.1.1", "") // a colleague on the same network
	open("snake", "cccccccc", "2.2.2.2", "")
	want(`{"snake":1,"type-storm":2}`)

	*now = now.Add(6 * time.Minute)
	open("pinball", "bbbbbbbb", "1.1.1.1", "&from=type-storm") // moves over, not counted twice
	want(`{"pinball":1,"snake":1,"type-storm":1}`)

	*now = now.Add(5 * time.Minute) // the others opened their game eleven minutes ago
	want(`{"pinball":1}`)

	open("pinball", "bbbbbbbb", "1.1.1.1", "")
	if n := rdb.ZCard(context.Background(), liveKey).Val(); n != 1 {
		t.Fatalf("%d entries in Redis, want only the one still playing", n)
	}
}

func TestOneAddressCannotFakeACrowd(t *testing.T) {
	rdb, _ := setupLive(t, 100)
	for i := range 30 {
		live(t, rdb, http.MethodPost, fmt.Sprintf("?game=snake&tab=faketab%03d", i), "1.1.1.1", site)
	}
	live(t, rdb, http.MethodPost, "?game=snake&tab=realtab01", "2.2.2.2", site)
	if _, body := live(t, rdb, http.MethodGet, "", "3.3.3.3", ""); body != `{"live":{"snake":11}}` {
		t.Fatal(body)
	}
}

func TestLiveRefusesWhatItShould(t *testing.T) {
	rdb, _ := setupLive(t, 6)
	for _, c := range []struct {
		method, query, origin string
		want                  int
	}{
		{http.MethodPost, "?game=made-up&tab=aaaaaaaa", site, http.StatusBadRequest},
		{http.MethodPost, "?game=snake", site, http.StatusBadRequest},
		{http.MethodPost, "?game=snake&tab=a|b|c|d|e", site, http.StatusBadRequest},
		{http.MethodPost, "?game=snake&tab=aaaaaaaa", "https://evil.example", http.StatusForbidden},
		{http.MethodPost, "?game=snake&tab=aaaaaaaa", "", http.StatusForbidden},
		{http.MethodPut, "", site, http.StatusMethodNotAllowed},
		{http.MethodPost, "?game=snake&tab=aaaaaaaa", site, http.StatusTooManyRequests},
	} {
		if code, body := live(t, rdb, c.method, c.query, "4.4.4.4", c.origin); code != c.want {
			t.Errorf("%+v: got %d %s", c, code, body)
		}
	}
	if _, body := live(t, rdb, http.MethodGet, "", "5.5.5.5", ""); body != `{"live":{}}` {
		t.Fatal(body)
	}
}
