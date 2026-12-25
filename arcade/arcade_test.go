package arcade

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/devground-labs/noburnout/counter"
	"github.com/redis/go-redis/v9"
)

func init() { argonMemory = 64 }

const site = "https://noburnout.test"

type env struct {
	*testing.T
	mr  *miniredis.Miniredis
	rdb *redis.Client
}

// client is one browser: it keeps its cookie between requests.
type client struct {
	env
	ip     string
	cookie *http.Cookie
}

type res struct {
	code   int
	body   map[string]any
	header http.Header
}

func setup(t *testing.T) env {
	t.Helper()
	ipLimit = counter.NewLimiter(100000, time.Minute)
	mr := miniredis.RunT(t)
	t.Setenv("REDIS_URL", "redis://"+mr.Addr())
	return env{t, mr, redis.NewClient(&redis.Options{Addr: mr.Addr()})}
}

func (e env) client(ip string) *client { return &client{env: e, ip: ip} }

func (c *client) do(method, path, body string, edit ...func(*http.Request)) res {
	c.Helper()
	r := httptest.NewRequest(method, site+path, strings.NewReader(body))
	r.Header.Set("X-Forwarded-For", c.ip)
	if method == http.MethodPost {
		r.Header.Set("Origin", site)
		r.Header.Set("Content-Type", "application/json")
	}
	if c.cookie != nil {
		r.AddCookie(c.cookie)
	}
	for _, f := range edit {
		f(r)
	}
	h := map[string]func(http.ResponseWriter, *http.Request, *redis.Client){
		"/api/account": Account, "/api/scores": Scores, "/api/chat": Chat,
	}[r.URL.Path]
	rec := httptest.NewRecorder()
	h(rec, r, c.rdb)
	for _, ck := range rec.Result().Cookies() {
		if c.cookie = ck; ck.MaxAge < 0 {
			c.cookie = nil
		}
	}
	out := res{code: rec.Code, header: rec.Header()}
	if err := json.Unmarshal(rec.Body.Bytes(), &out.body); err != nil {
		c.Fatalf("%s %s: bad JSON %q", method, path, rec.Body)
	}
	return out
}

func (c *client) post(path string, kv ...any) res {
	c.Helper()
	m := map[string]any{}
	for i := 0; i < len(kv); i += 2 {
		m[kv[i].(string)] = kv[i+1]
	}
	b, _ := json.Marshal(m)
	return c.do(http.MethodPost, path, string(b))
}

func (c *client) want(code int, r res) res {
	c.Helper()
	if r.code != code {
		c.Fatalf("want %d, got %d %v", code, r.code, r.body)
	}
	return r
}

func (c *client) signup(name string) *client {
	c.Helper()
	c.want(200, c.post("/api/account", "action", "signup", "name", name, "password", "correct horse"))
	return c
}

func (c *client) me() any {
	c.Helper()
	return c.want(200, c.do("GET", "/api/account", "")).body["user"]
}

func (c *client) submit(game, mode string, score any) res {
	c.Helper()
	return c.post("/api/scores", "action", "submit", "game", game, "mode", mode, "score", score)
}

// --- Accounts -------------------------------------------------------------

func TestSignupLoginLogout(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("Ada_L")
	ck := a.cookie
	if !ck.HttpOnly || !ck.Secure || ck.SameSite != http.SameSiteStrictMode || ck.Name != "__Host-noburnout_session" {
		t.Fatalf("weak cookie: %+v", ck)
	}
	if u := a.me().(map[string]any); u["name"] != "Ada_L" || u["admin"] != false {
		t.Fatalf("me: %v", u)
	}
	// The same name in another case is the same account.
	b := e.client("2.2.2.2")
	b.want(409, b.post("/api/account", "action", "signup", "name", "ada_l", "password", "another pass"))
	b.want(401, b.post("/api/account", "action", "login", "name", "ada_l", "password", "wrong pass"))
	b.want(401, b.post("/api/account", "action", "login", "name", "nobody", "password", "wrong pass"))
	b.want(200, b.post("/api/account", "action", "login", "name", "ADA_L", "password", "correct horse"))

	old := a.cookie
	a.want(200, a.post("/api/account", "action", "logout"))
	a.cookie = old // a stolen cookie must be dead too
	if a.me() != nil {
		t.Fatal("logout must end the session on the server")
	}
	if b.me() == nil {
		t.Fatal("logout must not end other devices")
	}
}

func TestNothingSecretIsStored(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	_, token, _ := strings.Cut(a.cookie.Value, ".")
	dump := e.mr.Dump()
	for _, secret := range []string{"correct horse", token, "1.1.1.1"} {
		if strings.Contains(dump, secret) {
			t.Fatalf("%q is stored in plain text", secret)
		}
	}
}

func TestSignupRules(t *testing.T) {
	e := setup(t)
	t.Setenv("ADMIN_USERS", "boss")
	bad := []struct {
		name, pass string
		code       int
	}{
		{"ab", "correct horse", 400}, {strings.Repeat("a", 17), "correct horse", 400},
		{"a b c", "correct horse", 400}, {"аda", "correct horse", 400} /* Cyrillic а */, {"<b>x</b>", "correct horse", 400},
		{"ada\n", "correct horse", 400}, {"ada", "short", 400}, {"ada", "Password123", 400}, {"ada_lovelace", "ADA_lovelace", 400},
		{"ada", strings.Repeat("x", 129), 400}, {"Admin", "correct horse", 409}, {"BOSS", "correct horse", 409},
	}
	for i, tc := range bad {
		c := e.client(fmt.Sprint("9.9.9.", i))
		if r := c.post("/api/account", "action", "signup", "name", tc.name, "password", tc.pass); r.code != tc.code {
			t.Errorf("%q/%q: want %d, got %d %v", tc.name, tc.pass, tc.code, r.code, r.body)
		}
	}
}

func TestConcurrentSignupHasOneWinner(t *testing.T) {
	e := setup(t)
	var wg sync.WaitGroup
	codes := make([]int, 8)
	for i := range codes {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = e.client(fmt.Sprint("1.1.1.", i)).post("/api/account", "action", "signup", "name", "ada", "password", "correct horse").code
		}()
	}
	wg.Wait()
	wins := 0
	for _, c := range codes {
		if c == 200 {
			wins++
		} else if c != 409 {
			t.Fatalf("unexpected %d", c)
		}
	}
	if wins != 1 {
		t.Fatalf("%d signups won", wins)
	}
}

func TestPasswordChangeSignsOutOtherDevices(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	b := e.client("2.2.2.2")
	b.want(200, b.post("/api/account", "action", "login", "name", "ada", "password", "correct horse"))
	a.want(403, a.post("/api/account", "action", "password", "password", "nope nope", "newPassword", "battery staple"))
	a.want(400, a.post("/api/account", "action", "password", "password", "correct horse", "newPassword", "short"))
	a.want(200, a.post("/api/account", "action", "password", "password", "correct horse", "newPassword", "battery staple"))
	if a.me() == nil || b.me() != nil {
		t.Fatal("only the device that changed the password stays signed in")
	}
	b.want(401, b.post("/api/account", "action", "login", "name", "ada", "password", "correct horse"))
	b.want(200, b.post("/api/account", "action", "login", "name", "ada", "password", "battery staple"))
}

func TestDeleteAccountRemovesEverything(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	old := a.cookie
	a.want(200, a.submit("pinball", "Classic", 500))
	a.want(200, a.post("/api/chat", "action", "send", "text", "hello"))
	a.want(403, a.post("/api/account", "action", "delete", "password", "nope nope"))
	a.want(200, a.post("/api/account", "action", "delete", "password", "correct horse"))
	if n := len(a.do("GET", "/api/scores?game=pinball&mode=Classic", "").body["top"].([]any)); n != 0 {
		t.Fatal("scores remain")
	}
	if n := len(a.do("GET", "/api/chat", "").body["messages"].([]any)); n != 0 {
		t.Fatal("messages remain")
	}
	// Someone else takes the name: the old cookie must not open the new account.
	e.client("2.2.2.2").signup("ada")
	a.cookie = old
	if a.me() != nil {
		t.Fatal("old session works on a re-registered name")
	}
}

func TestSessionsExpireAndTamperedCookiesFail(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	e.client("2.2.2.2").signup("bob")
	good := *a.cookie
	_, token, _ := strings.Cut(good.Value, ".")
	for _, v := range []string{"bob." + token, "ada." + strings.Repeat("A", 43), "ada.", token, "", "ada:x." + token} {
		a.cookie = &http.Cookie{Name: good.Name, Value: v}
		if a.me() != nil {
			t.Fatalf("cookie %q was accepted", v)
		}
	}
	a.cookie = &good
	if a.me() == nil {
		t.Fatal("valid cookie refused")
	}
	e.mr.FastForward(sessionTTL + time.Second)
	if a.me() != nil {
		t.Fatal("session outlived its limit")
	}
}

func TestLoginLimits(t *testing.T) {
	e := setup(t)
	e.client("1.1.1.1").signup("ada")
	a := e.client("6.6.6.6")
	for i := 0; i < 30; i++ { // malformed names are cheap: they never reach the password check
		a.want(401, a.post("/api/account", "action", "login", "name", "!", "password", "x"))
	}
	r := a.want(429, a.post("/api/account", "action", "login", "name", "ada", "password", "correct horse"))
	if r.header.Get("Retry-After") == "" {
		t.Fatal("429 without Retry-After")
	}
	b := e.client("7.7.7.7")
	b.want(200, b.post("/api/account", "action", "login", "name", "ada", "password", "correct horse"))
	e.mr.FastForward(11 * time.Minute)
	a.want(200, a.post("/api/account", "action", "login", "name", "ada", "password", "correct horse"))
	// Guessing one account from many addresses is capped as well.
	e.mr.Set(prefix+"limit:login-name:ada", "50")
	c := e.client("8.8.8.8")
	c.want(429, c.post("/api/account", "action", "login", "name", "ada", "password", "guess guess"))
}

// --- Request checks shared by every endpoint ---------------------------------

func TestCrossSiteAndMalformedRequests(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	send := `{"action":"send","text":"hi"}`
	for name, tc := range map[string]struct {
		body string
		edit func(*http.Request)
		code int
	}{
		"cross-site":       {send, func(r *http.Request) { r.Header.Set("Origin", "https://evil.example") }, 403},
		"null origin":      {send, func(r *http.Request) { r.Header.Set("Origin", "null") }, 403},
		"no origin":        {send, func(r *http.Request) { r.Header.Del("Origin") }, 403},
		"localhost origin": {send, func(r *http.Request) { r.Header.Set("Origin", "http://localhost:5173") }, 403},
		"form post":        {send, func(r *http.Request) { r.Header.Set("Content-Type", "text/plain") }, 415},
		"not json":         {"{", func(*http.Request) {}, 400},
		"wrong type":       {`{"action":"send","text":5}`, func(*http.Request) {}, 400},
		"huge":             {`{"action":"send","text":"` + strings.Repeat("a", 5000) + `"}`, func(*http.Request) {}, 413},
		"unknown action":   {`{"action":"drop"}`, func(*http.Request) {}, 400},
	} {
		if r := a.do("POST", "/api/chat", tc.body, tc.edit); r.code != tc.code {
			t.Errorf("%s: want %d, got %d %v", name, tc.code, r.code, r.body)
		}
	}
	a.want(405, a.do("DELETE", "/api/chat", ""))
	if n := len(a.do("GET", "/api/chat", "").body["messages"].([]any)); n != 0 {
		t.Fatal("a rejected request posted a message")
	}
}

func TestLocalDevelopment(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1")
	local := func(r *http.Request) { r.Host = "localhost:8787"; r.Header.Set("Origin", "http://localhost:5173") }
	a.want(200, a.do("POST", "/api/account", `{"action":"signup","name":"ada","password":"correct horse"}`, local))
	if a.cookie.Secure || strings.HasPrefix(a.cookie.Name, "__Host-") {
		t.Fatal("localhost needs a plain cookie")
	}
}

func TestRedisProblems(t *testing.T) {
	e := setup(t)
	none := &client{env: env{t, nil, nil}, ip: "1.1.1.1"}
	none.want(503, none.do("GET", "/api/chat", ""))
	a := e.client("1.1.1.1").signup("ada")
	e.mr.SetError("LOADING secret-host")
	for _, r := range []res{
		a.do("GET", "/api/account", ""), a.do("GET", "/api/chat", ""), a.submit("pinball", "Classic", 5),
		a.do("GET", "/api/scores?game=pinball&mode=Classic&me=1", ""),
	} {
		if r.code != 502 || strings.Contains(fmt.Sprint(r.body), "secret") || r.header.Get("Cache-Control") != "no-store" {
			t.Fatalf("got %d %v %v", r.code, r.body, r.header)
		}
	}
}

func TestIPLimitComesBeforeRedis(t *testing.T) {
	e := setup(t)
	ipLimit = counter.NewLimiter(1, time.Minute)
	a := e.client("1.1.1.1")
	a.want(200, a.do("GET", "/api/chat", ""))
	a.want(429, a.do("GET", "/api/chat", ""))
}

// --- Leaderboards -----------------------------------------------------------

func TestScoresKeepTheBestAndShareRanks(t *testing.T) {
	e := setup(t)
	a, b, c := e.client("1.1.1.1").signup("ada"), e.client("2.2.2.2").signup("bob"), e.client("3.3.3.3").signup("cyd")
	a.want(200, a.submit("pinball", "Classic", 300))
	b.want(200, b.submit("pinball", "Classic", 300))
	c.want(200, c.submit("pinball", "Classic", 100))
	r := c.want(200, c.submit("pinball", "Classic", 50)).body
	if r["improved"] != false || r["best"] != 100.0 || r["rank"] != 3.0 {
		t.Fatalf("worse score: %v", r)
	}
	got := c.want(200, c.do("GET", "/api/scores?game=pinball&mode=Classic&me=1", ""))
	if s := fmt.Sprint(got.body["top"]); s != "[map[name:bob rank:1 score:300] map[name:ada rank:1 score:300] map[name:cyd rank:3 score:100]]" {
		t.Fatalf("top: %s", s)
	}
	if s := fmt.Sprint(got.body["you"], got.body["total"]); s != "map[name:cyd rank:3 score:100] 3" {
		t.Fatalf("you: %s", s)
	}
	if got.header.Get("Cache-Control") != "no-store" {
		t.Fatal("a personal response must not be cached")
	}
	pub := c.do("GET", "/api/scores?game=pinball&mode=Classic", "")
	if pub.body["you"] != nil || !strings.HasPrefix(pub.header.Get("Cache-Control"), "public") {
		t.Fatalf("public response: %v %v", pub.body, pub.header)
	}
}

func TestRaceTimesRankLowestFirst(t *testing.T) {
	e := setup(t)
	a, b := e.client("1.1.1.1").signup("ada"), e.client("2.2.2.2").signup("bob")
	a.want(200, a.submit("overdrive", "Rush Race", 70000))
	if r := b.want(200, b.submit("overdrive", "Rush Race", 60000)).body; r["rank"] != 1.0 {
		t.Fatalf("faster time: %v", r)
	}
	if r := a.want(200, a.submit("overdrive", "Rush Race", 80000)).body; r["best"] != 70000.0 || r["improved"] != false {
		t.Fatalf("slower time replaced the best: %v", r)
	}
	if r := a.want(200, a.submit("overdrive", "Rush Race", 65000)).body; r["best"] != 65000.0 || r["improved"] != true || r["rank"] != 2.0 {
		t.Fatalf("better time: %v", r)
	}
	if y := a.do("GET", "/api/scores?game=overdrive&mode=Rush+Race&me=1", "").body["you"]; fmt.Sprint(y) != "map[name:ada rank:2 score:65000]" {
		t.Fatalf("you: %v", y)
	}
}

func TestScoreRules(t *testing.T) {
	e := setup(t)
	out := e.client("1.1.1.1")
	out.want(401, out.submit("pinball", "Classic", 5))
	a := e.client("2.2.2.2").signup("ada")
	for _, b := range boards {
		a.want(400, a.submit(b.Game, b.Mode, b.Min-1))
		a.want(400, a.submit(b.Game, b.Mode, b.Max+1))
		a.want(200, a.submit(b.Game, b.Mode, b.Max))
	}
	a.want(400, a.submit("pinball", "Classic", 1.5))
	a.want(404, a.submit("pinball", "Zen", 5))
	a.want(404, a.do("GET", "/api/scores?game=user&mode=ada", ""))
	a.want(403, a.post("/api/scores", "action", "remove", "game", "pinball", "mode", "Classic", "name", "ada"))
	for i := len(boards); i < 30; i++ {
		a.want(200, a.submit("pinball", "Classic", 5))
	}
	a.want(429, a.submit("pinball", "Classic", 5))
}

// --- Chat --------------------------------------------------------------------

func TestChat(t *testing.T) {
	e := setup(t)
	out := e.client("3.3.3.3")
	out.want(401, out.post("/api/chat", "action", "send", "text", "hi"))
	a, b := e.client("1.1.1.1").signup("ada"), e.client("2.2.2.2").signup("bob")
	m := a.want(200, a.post("/api/chat", "action", "send", "text", "  <img src=x>\n: hi  ")).body["message"].(map[string]any)
	if m["text"] != "<img src=x> : hi" || m["user"] != "ada" || m["id"] != 1.0 {
		t.Fatalf("sent: %v", m)
	}
	b.want(200, b.post("/api/chat", "action", "send", "text", "yo"))
	list := out.want(200, out.do("GET", "/api/chat", "")).body["messages"].([]any)
	if len(list) != 2 || list[0].(map[string]any)["text"] != m["text"] {
		t.Fatalf("list: %v", list)
	}
	b.want(403, b.post("/api/chat", "action", "delete", "id", 1))
	a.want(200, a.post("/api/chat", "action", "delete", "id", 1))
	a.want(200, a.post("/api/chat", "action", "delete", "id", 1))
	a.want(400, a.post("/api/chat", "action", "send", "text", " \u200b\u202e "))
	a.want(400, a.post("/api/chat", "action", "send", "text", strings.Repeat("é", 281)))
	a.want(200, a.post("/api/chat", "action", "send", "text", strings.Repeat("é", 280)))
}

func TestChatLimitsAndTrimming(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	for i := 0; i < 5; i++ {
		a.want(200, a.post("/api/chat", "action", "send", "text", "hi"))
	}
	a.want(429, a.post("/api/chat", "action", "send", "text", "hi"))
	for i := 0; i < chatKept; i++ {
		e.mr.Del(prefix + "limit:chat:ada")
		e.mr.Del(prefix + "limit:chat-ip:" + counter.HashIP("1.1.1.1"))
		a.want(200, a.post("/api/chat", "action", "send", "text", fmt.Sprint("m", i)))
	}
	if n, _ := e.rdb.ZCard(context.Background(), chatKey).Result(); n != chatKept {
		t.Fatalf("kept %d messages", n)
	}
	list := a.do("GET", "/api/chat", "").body["messages"].([]any)
	if len(list) != chatShown || list[chatShown-1].(map[string]any)["text"] != fmt.Sprint("m", chatKept-1) {
		t.Fatalf("%d shown, last %v", len(list), list[len(list)-1])
	}
}

func TestAdminTools(t *testing.T) {
	e := setup(t)
	boss, a := e.client("1.1.1.1").signup("Boss"), e.client("2.2.2.2").signup("ada")
	t.Setenv("ADMIN_USERS", "x, boss") // granted after the account exists
	if boss.me().(map[string]any)["admin"] != true || a.me().(map[string]any)["admin"] != false {
		t.Fatal("wrong admin flag")
	}
	a.want(200, a.post("/api/chat", "action", "send", "text", "spam"))
	a.want(200, a.submit("pinball", "Classic", 99999999))
	a.want(403, a.post("/api/chat", "action", "mute", "name", "Boss"))
	boss.want(200, boss.post("/api/chat", "action", "delete", "id", 1))
	boss.want(200, boss.post("/api/chat", "action", "mute", "name", "ADA"))
	boss.want(200, boss.post("/api/scores", "action", "remove", "game", "pinball", "mode", "Classic", "name", "ada"))
	a.want(403, a.post("/api/chat", "action", "send", "text", "more spam"))
	if n := a.do("GET", "/api/scores?game=pinball&mode=Classic", "").body["total"]; n != 0.0 {
		t.Fatal("score not removed")
	}
	e.mr.FastForward(muteFor + time.Second)
	a.want(200, a.post("/api/chat", "action", "send", "text", "sorry"))
}

func TestCleanText(t *testing.T) {
	for in, want := range map[string]string{
		"a\u202eb\u200b\x00c": "ab c", "👩\u200d💻 ok": "👩\u200d💻 ok", "\xff\xfehi": "hi",
		"e" + strings.Repeat("\u0301", 40): "e" + strings.Repeat("\u0301", 3), "नमस्ते": "नमस्ते",
	} {
		if got := cleanText(in); got != want {
			t.Errorf("%q: got %q, want %q", in, got, want)
		}
	}
}
