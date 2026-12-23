package server

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/rom/rollinrollinrollin/internal/config"
	"github.com/rom/rollinrollinrollin/internal/scores"
)

func newTest(t *testing.T, mod func(*config.Config)) *httptest.Server {
	t.Helper()
	cfg := config.Default()
	cfg.RateLimit.PerMinute = 100000
	cfg.RateLimit.Burst = 10000
	if mod != nil {
		mod(&cfg)
	}
	store, err := scores.Open(t.TempDir(), cfg.ScoresPerList)
	if err != nil {
		t.Fatal(err)
	}
	files := fstest.MapFS{
		"index.html":  {Data: []byte("<!doctype html><title>{{TITLE}}</title><p>{{VERSION}}</p>")},
		"js/main.js":  {Data: []byte(strings.Repeat("console.log('roll');\n", 200))},
		"favicon.svg": {Data: []byte("<svg/>")},
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv, err := New(cfg, log, store, files, "1.2.3")
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(srv.Handler())
	t.Cleanup(ts.Close)
	return ts
}

func get(t *testing.T, url string, hdr map[string]string) (*http.Response, string) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultTransport.RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res, string(b)
}

func TestHealthAndHeaders(t *testing.T) {
	ts := newTest(t, nil)
	res, body := get(t, ts.URL+"/healthz", nil)
	if res.StatusCode != 200 || strings.TrimSpace(body) != "ok" {
		t.Fatalf("healthz: %d %q", res.StatusCode, body)
	}
	for _, h := range []string{"Content-Security-Policy", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"} {
		if res.Header.Get(h) == "" {
			t.Errorf("missing header %s", h)
		}
	}
	if pp := res.Header.Get("Permissions-Policy"); strings.Contains(pp, "bluetooth") {
		t.Errorf("Permissions-Policy has unsupported feature: %s", pp)
	}
}

func TestIndexTemplateAndSPAFallback(t *testing.T) {
	ts := newTest(t, func(c *config.Config) { c.Title = "Rollin <Test>" })
	for _, p := range []string{"/", "/some/deep/link"} {
		res, body := get(t, ts.URL+p, nil)
		if res.StatusCode != 200 {
			t.Fatalf("%s: status %d", p, res.StatusCode)
		}
		if !strings.Contains(body, "Rollin &lt;Test&gt;") || !strings.Contains(body, "1.2.3") {
			t.Errorf("%s: template not filled: %q", p, body)
		}
	}
	res, _ := get(t, ts.URL+"/api/nope", nil)
	if res.StatusCode != 404 {
		t.Errorf("unknown api: %d", res.StatusCode)
	}
}

func TestGzipAndETag(t *testing.T) {
	ts := newTest(t, nil)
	res, _ := get(t, ts.URL+"/js/main.js", map[string]string{"Accept-Encoding": "gzip"})
	if res.Header.Get("Content-Encoding") != "gzip" {
		t.Errorf("expected gzip, got %q", res.Header.Get("Content-Encoding"))
	}
	et := res.Header.Get("ETag")
	if et == "" {
		t.Fatal("no ETag")
	}
	res, _ = get(t, ts.URL+"/js/main.js", map[string]string{"If-None-Match": et, "Accept-Encoding": "gzip"})
	if res.StatusCode != http.StatusNotModified {
		t.Errorf("conditional get: %d", res.StatusCode)
	}
}

func TestConfig(t *testing.T) {
	ts := newTest(t, func(c *config.Config) { c.Game.Language = "sv"; c.Game.Difficulties = []string{"easy", "normal"} })
	res, body := get(t, ts.URL+"/api/config", nil)
	if res.StatusCode != 200 || !strings.Contains(body, `"lang":"sv"`) || strings.Contains(body, "insane") {
		t.Errorf("config: %d %s", res.StatusCode, body)
	}
}

func post(t *testing.T, url, body string, hdr map[string]string) (*http.Response, string) {
	t.Helper()
	req, _ := http.NewRequest(http.MethodPost, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res, string(b)
}

func TestScoreSubmission(t *testing.T) {
	ts := newTest(t, nil)
	run := func(mode, diff string) string {
		res, body := post(t, ts.URL+"/api/run", `{"mode":"`+mode+`","difficulty":"`+diff+`"}`, nil)
		var v struct{ Token string }
		if err := json.Unmarshal([]byte(body), &v); err != nil || res.StatusCode != 200 || v.Token == "" {
			t.Fatalf("run: %d %s", res.StatusCode, body)
		}
		return v.Token
	}
	entry := func(score, tok string) string {
		return `{"name":"Ada","score":` + score + `,"mode":"challenge","difficulty":"normal","level":2,"ms":0,"character":"bosse","rules":"classic","token":"` + tok + `"}`
	}
	tok := run("challenge", "normal")
	for _, c := range []struct {
		name, body string
		hdr        map[string]string
		want       int
	}{
		{"good", entry("900", tok), nil, 200},
		{"cross-origin", entry("900", tok), map[string]string{"Origin": "https://evil.example"}, 403},
		{"no token", entry("900", ""), nil, 403},
		{"forged token", entry("900", tok[:len(tok)-2]+"AA"), nil, 403},
		{"token of another run", entry("900", run("challenge", "insane")), nil, 403},
		{"unknown field", `{"name":"x","bogus":1}`, nil, 400},
		{"implausible", entry("99999999", tok), nil, 422},
		{"oversized", strings.Repeat(" ", 5000) + entry("900", tok), nil, 400},
	} {
		if res, body := post(t, ts.URL+"/api/scores", c.body, c.hdr); res.StatusCode != c.want {
			t.Errorf("%s: got %d %s, want %d", c.name, res.StatusCode, body, c.want)
		}
	}
	// The arcade launcher reads every list at once.
	res, body := get(t, ts.URL+"/api/scores?difficulty=all", nil)
	var all struct {
		Scores []scores.Entry `json:"scores"`
	}
	if err := json.Unmarshal([]byte(body), &all); err != nil || res.StatusCode != 200 {
		t.Fatalf("all scores: %d %v", res.StatusCode, err)
	}
	if len(all.Scores) != 1 || all.Scores[0].Name != "Ada" || all.Scores[0].Difficulty != "normal" {
		t.Errorf("entries: %+v", all.Scores)
	}
	if res, _ := get(t, ts.URL+"/api/scores?difficulty=nope", nil); res.StatusCode != 400 {
		t.Errorf("bad difficulty: %d", res.StatusCode)
	}
	if res, _ := get(t, ts.URL+"/api/scores?mode=nope", nil); res.StatusCode != 400 {
		t.Errorf("bad mode: %d", res.StatusCode)
	}
}

func TestRateLimit(t *testing.T) {
	ts := newTest(t, func(c *config.Config) { c.RateLimit.PerMinute = 1; c.RateLimit.Burst = 3 })
	limited := false
	for i := 0; i < 20; i++ {
		if res, _ := get(t, ts.URL+"/api/config", nil); res.StatusCode == http.StatusTooManyRequests {
			limited = true
			break
		}
	}
	if !limited {
		t.Error("rate limit never triggered")
	}
}

func TestRedirectHandler(t *testing.T) {
	h := RedirectHandler(8443, "")
	req := httptest.NewRequest(http.MethodGet, "http://example.com/play?x=1", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code < 300 || rec.Code >= 400 {
		t.Fatalf("status %d", rec.Code)
	}
	if loc := rec.Header().Get("Location"); loc != "https://example.com:8443/play?x=1" {
		t.Errorf("location %q", loc)
	}
}
