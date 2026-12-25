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
	t.Setenv("ADMIN_USERS", "")
	t.Cleanup(func() { now = time.Now })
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
		"/api/account": Account, "/api/scores": Scores, "/api/feedback": Feedback,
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

// board reads one leaderboard out of the response that holds them all.
func (c *client) board(game, mode, query string) (map[string]any, http.Header) {
	c.Helper()
	r := c.want(200, c.do("GET", "/api/scores"+query, ""))
	for _, b := range r.body["boards"].([]any) {
		if b := b.(map[string]any); b["game"] == game && b["mode"] == mode {
			return b, r.header
		}
	}
	c.Fatalf("no board %s/%s", game, mode)
	return nil, nil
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
	a.want(200, a.post("/api/feedback", "action", "send", "text", "hello"))
	a.want(403, a.post("/api/account", "action", "delete", "password", "nope nope"))
	a.want(200, a.post("/api/account", "action", "delete", "password", "correct horse"))
	if b, _ := a.board("pinball", "Classic", ""); len(b["top"].([]any)) != 0 {
		t.Fatal("scores remain")
	}
	for _, k := range []string{threadKey("ada"), feedbackInboxKey, feedbackLastKey, unreadByAdminKey} {
		if e.mr.Exists(k) {
			t.Fatalf("%s remains", k)
		}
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
		"huge":             {`{"action":"send","text":"` + strings.Repeat("a", 9000) + `"}`, func(*http.Request) {}, 413},
		"unknown action":   {`{"action":"drop"}`, func(*http.Request) {}, 400},
	} {
		if r := a.do("POST", "/api/feedback", tc.body, tc.edit); r.code != tc.code {
			t.Errorf("%s: want %d, got %d %v", name, tc.code, r.code, r.body)
		}
	}
	a.want(405, a.do("DELETE", "/api/feedback", ""))
	if n := len(a.do("GET", "/api/feedback", "").body["messages"].([]any)); n != 0 {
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
	none.want(503, none.do("GET", "/api/feedback", ""))
	a := e.client("1.1.1.1").signup("ada")
	e.mr.SetError("LOADING secret-host")
	for _, r := range []res{
		a.do("GET", "/api/account", ""), a.do("GET", "/api/feedback", ""), a.submit("pinball", "Classic", 5),
		a.do("GET", "/api/scores?me=1", ""),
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
	a.want(200, a.do("GET", "/api/scores", ""))
	a.want(429, a.do("GET", "/api/scores", ""))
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
	got, header := c.board("pinball", "Classic", "?me=1")
	if s := fmt.Sprint(got["top"]); s != "[map[name:bob rank:1 score:300] map[name:ada rank:1 score:300] map[name:cyd rank:3 score:100]]" {
		t.Fatalf("top: %s", s)
	}
	if s := fmt.Sprint(got["you"], got["total"]); s != "map[name:cyd rank:3 score:100] 3" {
		t.Fatalf("you: %s", s)
	}
	if header.Get("Cache-Control") != "no-store" {
		t.Fatal("a personal response must not be cached")
	}
	pub, header := c.board("pinball", "Classic", "")
	if pub["you"] != nil || !strings.HasPrefix(header.Get("Cache-Control"), "public") {
		t.Fatalf("public response: %v %v", pub, header)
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
	if b, _ := a.board("overdrive", "Rush Race", "?me=1"); fmt.Sprint(b["you"]) != "map[name:ada rank:2 score:65000]" {
		t.Fatalf("you: %v", b["you"])
	}
}

func TestAllBoardsAndPlacesOutsideTheTop(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	a.want(200, a.submit("pinball", "Classic", 1))
	for i := 0; i < 12; i++ {
		e.rdb.ZAdd(context.Background(), boards[4].key(), redis.Z{Score: float64(100 + i), Member: fmt.Sprint("p", i)})
	}
	r := a.want(200, a.do("GET", "/api/scores?me=1", ""))
	list := r.body["boards"].([]any)
	if len(list) != len(boards) {
		t.Fatalf("%d boards", len(list))
	}
	for i, b := range list {
		b := b.(map[string]any)
		if b["game"] != boards[i].Game || b["mode"] != boards[i].Mode || b["top"] == nil {
			t.Fatalf("board %d: %v", i, b)
		}
		if b["game"] != "pinball" && (b["you"] != nil || len(b["top"].([]any)) != 0) {
			t.Fatalf("empty board: %v", b)
		}
	}
	b, _ := a.board("pinball", "Classic", "?me=1")
	if len(b["top"].([]any)) != topSize || b["total"] != 13.0 || fmt.Sprint(b["you"]) != "map[name:ada rank:13 score:1]" {
		t.Fatalf("pinball: %v", b)
	}
	if b, _ := e.client("2.2.2.2").board("pinball", "Classic", "?me=1"); b["you"] != nil {
		t.Fatal("signed-out visitors have no place")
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
	a.want(403, a.post("/api/scores", "action", "remove", "game", "pinball", "mode", "Classic", "name", "ada"))
	for i := len(boards); i < 30; i++ {
		a.want(200, a.submit("pinball", "Classic", 5))
	}
	a.want(429, a.submit("pinball", "Classic", 5))
}

// --- Feedback ----------------------------------------------------------------

func (c *client) send(text string) res {
	c.Helper()
	return c.post("/api/feedback", "action", "send", "text", text)
}

func (c *client) messages(query string) []any {
	c.Helper()
	return c.want(200, c.do("GET", "/api/feedback"+query, "")).body["messages"].([]any)
}

func (c *client) unread() any { c.Helper(); return c.me().(map[string]any)["unread"] }

// admin signs up first and is named in ADMIN_USERS afterwards, as the README says to.
func (e env) admin() *client {
	c := e.client("9.9.9.9").signup("Boss")
	e.Setenv("ADMIN_USERS", "boss")
	return c
}

func TestFeedbackIsPrivate(t *testing.T) {
	e := setup(t)
	boss, a, b := e.admin(), e.client("1.1.1.1").signup("Ada"), e.client("2.2.2.2").signup("bob")
	out := e.client("3.3.3.3")
	out.want(401, out.send("hi"))
	out.want(401, out.do("GET", "/api/feedback", ""))

	m := a.want(200, a.send("  <img src=x>\n\n\n\n two ")).body["message"].(map[string]any)
	if m["text"] != "<img src=x>\n\ntwo" || m["admin"] != false {
		t.Fatalf("sent: %v", m)
	}
	b.want(200, b.send("from bob"))

	// Another player sees nothing of it, however they ask.
	for _, q := range []string{"", "?user=Ada", "?user=ada"} {
		if s := fmt.Sprint(b.messages(q)); strings.Contains(s, "img") || !strings.Contains(s, "from bob") {
			t.Fatalf("bob%s sees %s", q, s)
		}
	}
	b.want(403, b.post("/api/feedback", "action", "reply", "to", "Ada", "text", "I am the admin"))
	b.want(403, b.post("/api/feedback", "action", "mute", "name", "Ada"))

	// The admin sees both, newest first, and only the thread they open becomes read.
	if boss.unread() != true {
		t.Fatal("the admin should have unread feedback")
	}
	inbox := boss.want(200, boss.do("GET", "/api/feedback", "")).body["threads"].([]any)
	if len(inbox) != 2 || inbox[0].(map[string]any)["name"] != "bob" || inbox[1].(map[string]any)["name"] != "Ada" {
		t.Fatalf("inbox: %v", inbox)
	}
	if got := boss.messages("?user=Ada"); len(got) != 1 {
		t.Fatalf("thread: %v", got)
	}
	inbox = boss.do("GET", "/api/feedback", "").body["threads"].([]any)
	if inbox[0].(map[string]any)["unread"] != true || inbox[1].(map[string]any)["unread"] != false {
		t.Fatalf("read state: %v", inbox)
	}

	// The reply reaches only Ada, without naming the admin.
	boss.want(200, boss.post("/api/feedback", "action", "reply", "to", "Ada", "text", "thanks!"))
	if a.unread() != true || b.unread() != false {
		t.Fatal("only Ada has a new reply")
	}
	r := a.want(200, a.do("GET", "/api/feedback", ""))
	if s := strings.ToLower(fmt.Sprint(r.body)); !strings.Contains(s, "thanks!") || strings.Contains(s, "boss") {
		t.Fatalf("Ada sees %s", s)
	}
	if r.header.Get("Cache-Control") != "no-store" {
		t.Fatal("private messages must never be cached")
	}
	if a.unread() != false || strings.Contains(fmt.Sprint(b.messages("")), "thanks") {
		t.Fatal("wrong read state, or bob got the reply")
	}

	boss.want(400, boss.send("to nobody"))
	boss.want(404, boss.post("/api/feedback", "action", "reply", "to", "nobody", "text", "hi"))
	boss.want(404, boss.post("/api/feedback", "action", "reply", "to", "a:b", "text", "hi"))
	boss.want(404, boss.do("GET", "/api/feedback?user=a:b", ""))
}

func TestFiveMessagesAMinute(t *testing.T) {
	e := setup(t)
	boss, a, b := e.admin(), e.client("1.1.1.1").signup("ada"), e.client("2.2.2.2").signup("bob")
	clock := time.Unix(1_800_000_000, 0)
	now = func() time.Time { return clock }

	a.want(400, a.send(" \u200b\u202e ")) // refused messages do not use up the limit
	a.want(400, a.send(strings.Repeat("é", 1001)))
	a.want(200, a.send(strings.Repeat("é", 1000)))
	clock = clock.Add(50 * time.Second)
	for i := 0; i < 4; i++ {
		a.want(200, a.send("hi"))
	}
	r := a.want(429, a.send("hi"))
	if r.header.Get("Retry-After") != "11" {
		t.Fatalf("Retry-After %q", r.header.Get("Retry-After"))
	}
	b.want(200, b.send("hi")) // each player has their own limit
	for i := 0; i < 8; i++ {
		boss.want(200, boss.post("/api/feedback", "action", "reply", "to", "ada", "text", "hi")) // and the admin is not held to it
	}
	// Only the first message is a minute old, so only one more fits: no burst at the window's edge.
	clock = clock.Add(10 * time.Second)
	a.want(200, a.send("hi"))
	a.want(429, a.send("hi"))
	clock = clock.Add(time.Minute)
	for i := 0; i < 5; i++ {
		a.want(200, a.send("hi"))
	}
	a.want(429, a.send("hi"))
}

func TestConcurrentMessagesRespectTheLimit(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	var wg sync.WaitGroup
	codes := make([]int, 20)
	for i := range codes {
		wg.Add(1)
		c := *a
		go func() { defer wg.Done(); codes[i] = c.send("hi").code }()
	}
	wg.Wait()
	sent := 0
	for _, c := range codes {
		if c == 200 {
			sent++
		}
	}
	if sent != perMinute || len(a.messages("")) != perMinute {
		t.Fatalf("%d messages got through", sent)
	}
}

func TestLongThreadsAreTrimmed(t *testing.T) {
	e := setup(t)
	a := e.client("1.1.1.1").signup("ada")
	for i := 0; i < threadKept+5; i++ {
		e.mr.Del(prefix + "limit:feedback:ada")
		a.want(200, a.send(fmt.Sprint("m", i)))
	}
	if list := a.messages(""); len(list) != threadKept || list[0].(map[string]any)["text"] != "m5" {
		t.Fatalf("%d kept, first %v", len(list), list[0])
	}
}

func TestAdminTools(t *testing.T) {
	e := setup(t)
	boss, a := e.admin(), e.client("2.2.2.2").signup("ada")
	if boss.me().(map[string]any)["admin"] != true || a.me().(map[string]any)["admin"] != false {
		t.Fatal("wrong admin flag")
	}
	// The name is reserved from now on, even if the admin's account is deleted.
	c := e.client("3.3.3.3")
	c.want(409, c.post("/api/account", "action", "signup", "name", "BOSS", "password", "correct horse"))
	a.want(200, a.submit("pinball", "Classic", 99999999))
	boss.want(200, boss.post("/api/feedback", "action", "mute", "name", "ADA"))
	boss.want(200, boss.post("/api/scores", "action", "remove", "game", "pinball", "mode", "Classic", "name", "ada"))
	a.want(403, a.send("more spam"))
	if b, _ := a.board("pinball", "Classic", ""); b["total"] != 0.0 {
		t.Fatal("score not removed")
	}
	e.mr.FastForward(muteFor + time.Second)
	a.want(200, a.send("sorry"))
	boss.want(200, boss.post("/api/account", "action", "delete", "password", "correct horse"))
	c.want(409, c.post("/api/account", "action", "signup", "name", "boss", "password", "correct horse"))
	a.want(403, a.post("/api/feedback", "action", "reply", "to", "ada", "text", "hi"))
}

func TestCleanText(t *testing.T) {
	for in, want := range map[string]string{
		"a\u202eb\u200b\x00c": "ab c", "👩\u200d💻 ok": "👩\u200d💻 ok", "\xff\xfehi": "hi",
		"a \n\n\n b\r\n":                   "a\n\nb",
		"e" + strings.Repeat("\u0301", 40): "e" + strings.Repeat("\u0301", 3), "नमस्ते": "नमस्ते",
	} {
		if got := cleanText(in); got != want {
			t.Errorf("%q: got %q, want %q", in, got, want)
		}
	}
}
