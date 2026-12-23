// Package server is the HTTP(S) front of RollinRollinRollin: it serves the
// embedded browser client, high score API, with
// strict security headers, rate limiting and request size limits.
package server

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/rom/rollinrollinrollin/internal/config"
	"github.com/rom/rollinrollinrollin/internal/game"
	"github.com/rom/rollinrollinrollin/internal/scores"
)

// Server holds the handlers and their state.
type Server struct {
	cfg     config.Config
	log     *slog.Logger
	scores  *scores.Store
	static  map[string]*asset
	tokens  tokens
	limiter *limiter
	proxies []*net.IPNet
	version string
	csp     string
	mux     *http.ServeMux
}

// asset is a pre-rendered response body (and its gzip version).
type asset struct {
	body  []byte
	gz    []byte
	ctype string
	etag  string
	cache string
}

func newAsset(body []byte, ctype, cache string) *asset {
	sum := sha256.Sum256(body)
	a := &asset{body: body, ctype: ctype, etag: `"` + hex.EncodeToString(sum[:8]) + `"`, cache: cache}
	if len(body) > 512 && compressible(ctype) {
		var b bytes.Buffer
		w, _ := gzip.NewWriterLevel(&b, 6)
		w.Write(body)
		w.Close()
		if b.Len() < len(body) {
			a.gz = b.Bytes()
		}
	}
	return a
}

func compressible(ct string) bool {
	return strings.HasPrefix(ct, "text/") || strings.Contains(ct, "javascript") || strings.Contains(ct, "json") ||
		strings.Contains(ct, "svg") || strings.Contains(ct, "mesh") || strings.Contains(ct, "manifest")
}

// New builds the server. web is the file system with the browser client.
func New(cfg config.Config, log *slog.Logger, store *scores.Store, web fs.FS, version string) (*Server, error) {
	s := &Server{cfg: cfg, log: log, scores: store, static: map[string]*asset{}, version: version}
	for _, p := range cfg.TrustedProxies {
		if !strings.Contains(p, "/") {
			if strings.Contains(p, ":") {
				p += "/128"
			} else {
				p += "/32"
			}
		}
		_, n, err := net.ParseCIDR(p)
		if err != nil {
			return nil, err
		}
		s.proxies = append(s.proxies, n)
	}
	s.limiter = newLimiter(float64(cfg.RateLimit.PerMinute)/60, float64(cfg.RateLimit.Burst))

	// static files
	err := fs.WalkDir(web, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasSuffix(p, ".go") {
			return err
		}
		b, err := fs.ReadFile(web, p)
		if err != nil {
			return err
		}
		ct := mime.TypeByExtension(path.Ext(p))
		switch path.Ext(p) {
		case ".js", ".mjs":
			ct = "text/javascript; charset=utf-8"
		case ".webmanifest":
			ct = "application/manifest+json"
		case ".woff2":
			ct = "font/woff2"
		case ".svg":
			ct = "image/svg+xml"
		case ".bin":
			ct = "application/vnd.rollin.mesh"
		}
		if ct == "" {
			ct = "application/octet-stream"
		}
		if p == "index.html" {
			b = bytes.ReplaceAll(b, []byte("{{TITLE}}"), []byte(htmlEscape(cfg.Title)))
			b = bytes.ReplaceAll(b, []byte("{{VERSION}}"), []byte(htmlEscape(version)))
		}
		// Revalidate everything: ETags make that cheap and updates instant.
		s.static["/"+p] = newAsset(b, ct, "no-cache")
		return nil
	})
	if err != nil {
		return nil, err
	}
	if s.static["/index.html"] == nil {
		return nil, errors.New("web: index.html missing")
	}
	s.static["/"] = s.static["/index.html"]

	if err := s.tokens.init(); err != nil {
		return nil, err
	}

	fa := "'self'"
	if len(cfg.FrameAncestors) > 0 {
		fa += " " + strings.Join(cfg.FrameAncestors, " ")
	}
	s.csp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; " +
		"connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; " +
		"form-action 'self'; frame-ancestors " + fa
	if cfg.TLS() {
		s.csp += "; upgrade-insecure-requests"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.health)
	mux.HandleFunc("GET /api/config", s.api(s.config))
	mux.HandleFunc("POST /api/run", s.api(s.beginRun))
	mux.HandleFunc("GET /api/scores", s.api(s.scoreList))
	mux.HandleFunc("POST /api/scores", s.api(s.submit))
	mux.HandleFunc("/api/", s.api(func(w http.ResponseWriter, r *http.Request) { jsonError(w, http.StatusNotFound, "not found") }))
	mux.HandleFunc("/", s.file)
	s.mux = mux
	return s, nil
}

func htmlEscape(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&#39;")
	return r.Replace(s)
}

// Handler returns the root handler with security headers and logging.
func (s *Server) Handler() http.Handler {
	return s.recoverer(s.headers(s.mux))
}

func (s *Server) recoverer(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				s.log.Error("panic", "err", v, "path", r.URL.Path)
				http.Error(w, "internal error", http.StatusInternalServerError)
			}
		}()
		start := time.Now()
		rw := &statusWriter{ResponseWriter: w, status: 200}
		h.ServeHTTP(rw, r)
		if s.cfg.AccessLog {
			s.log.Info("http", "ip", s.clientIP(r), "method", r.Method, "path", r.URL.Path, "status", rw.status, "bytes", rw.n, "dur", time.Since(start).Round(time.Microsecond))
		}
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
	n      int
}

func (w *statusWriter) WriteHeader(c int) { w.status = c; w.ResponseWriter.WriteHeader(c) }
func (w *statusWriter) Write(b []byte) (int, error) {
	n, err := w.ResponseWriter.Write(b)
	w.n += n
	return n, err
}

func (s *Server) headers(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hd := w.Header()
		hd.Set("Content-Security-Policy", s.csp)
		hd.Set("X-Content-Type-Options", "nosniff")
		hd.Set("Referrer-Policy", "no-referrer")
		hd.Set("Cross-Origin-Resource-Policy", "same-origin")
		hd.Set("Cross-Origin-Opener-Policy", "same-origin")
		hd.Set("X-Permitted-Cross-Domain-Policies", "none")
		hd.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), "+
			"gyroscope=(self), accelerometer=(self), fullscreen=(self), gamepad=(self), autoplay=(self)")
		if len(s.cfg.FrameAncestors) == 0 {
			hd.Set("X-Frame-Options", "SAMEORIGIN")
		}
		if s.cfg.TLS() {
			hd.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodPost {
			hd.Set("Allow", "GET, HEAD, POST")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		h.ServeHTTP(w, r)
	})
}

// clientIP returns the address of the client, honouring X-Forwarded-For
// only from trusted proxies (or everywhere with TrustProxyHeaders).
func (s *Server) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return host
	}
	if !s.trusted(ip) {
		return ip.String()
	}
	xff := r.Header.Values("X-Forwarded-For")
	parts := strings.Split(strings.Join(xff, ","), ",")
	// walk from the right: the last untrusted address is the client
	for i := len(parts) - 1; i >= 0; i-- {
		p := net.ParseIP(strings.TrimSpace(parts[i]))
		if p == nil {
			break
		}
		if !s.trusted(p) || i == 0 {
			return p.String()
		}
	}
	return ip.String()
}

func (s *Server) trusted(ip net.IP) bool {
	if s.cfg.TrustProxyHeaders {
		return true
	}
	for _, n := range s.proxies {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	io.WriteString(w, "ok\n")
}

func (s *Server) file(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	a := s.static[r.URL.Path]
	if a == nil {
		if strings.Contains(r.URL.Path, ".") {
			http.NotFound(w, r)
			return
		}
		// client side routes fall back to the app
		a = s.static["/index.html"]
	}
	serveAsset(w, r, a)
}

func serveAsset(w http.ResponseWriter, r *http.Request, a *asset) {
	h := w.Header()
	h.Set("Content-Type", a.ctype)
	h.Set("Cache-Control", a.cache)
	h.Set("ETag", a.etag)
	h.Add("Vary", "Accept-Encoding")
	if match := r.Header.Get("If-None-Match"); match != "" && strings.Contains(match, a.etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	body := a.body
	if a.gz != nil && acceptsGzip(r) {
		h.Set("Content-Encoding", "gzip")
		body = a.gz
	}
	h.Set("Content-Length", strconv.Itoa(len(body)))
	if r.Method == http.MethodHead {
		return
	}
	w.Write(body)
}

func acceptsGzip(r *http.Request) bool {
	for _, p := range strings.Split(r.Header.Get("Accept-Encoding"), ",") {
		p = strings.TrimSpace(p)
		if p == "gzip" || strings.HasPrefix(p, "gzip;") && !strings.Contains(p, "q=0") {
			return true
		}
	}
	return false
}

// api wraps API handlers with the rate limiter and JSON defaults.
func (s *Server) api(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !s.limiter.allow(s.clientIP(r), 1) {
			w.Header().Set("Retry-After", "5")
			jsonError(w, http.StatusTooManyRequests, "slow down")
			return
		}
		h(w, r)
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.Encode(v)
}

func jsonError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func (s *Server) offered() []game.Difficulty {
	if len(s.cfg.Game.Difficulties) == 0 {
		return game.Difficulties
	}
	var out []game.Difficulty
	for _, d := range game.Difficulties {
		for _, id := range s.cfg.Game.Difficulties {
			if d.ID == id {
				out = append(out, d)
			}
		}
	}
	return out
}

func (s *Server) config(w http.ResponseWriter, r *http.Request) {
	g := s.cfg.Game
	writeJSON(w, http.StatusOK, map[string]any{
		"title": s.cfg.Title, "version": s.version, "difficulties": s.offered(), "difficulty": g.DefaultDifficulty,
		"lang": g.Language, "theme": g.Theme, "quality": g.Quality, "music": g.MusicVolume, "sfx": g.SfxVolume, "demoAfter": g.DemoAfter,
	})
}

// scoreList answers GET /api/scores?mode=&difficulty=&level=. With
// difficulty=all (or none) it returns every entry of the mode, or of all
// modes when no mode is given; that is what the arcade launcher reads.
func (s *Server) scoreList(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	mode, diff := q.Get("mode"), q.Get("difficulty")
	level, _ := strconv.Atoi(q.Get("level"))
	if _, ok := game.Modes[mode]; mode != "" && !ok {
		jsonError(w, http.StatusBadRequest, "unknown mode")
		return
	}
	var out []scores.Entry
	if diff == "" || diff == "all" {
		for _, e := range s.scores.All() {
			// lists of times and of points cannot be compared: by default
			// only points are listed
			if mode == e.Mode || mode == "" && game.Modes[e.Mode].Kind != game.Timed {
				out = append(out, e)
			}
		}
	} else {
		if _, ok := game.DifficultyByID(diff); !ok {
			jsonError(w, http.StatusBadRequest, "unknown difficulty")
			return
		}
		if mode == "" {
			mode = "challenge"
		}
		out = s.scores.List(scores.Board(mode, diff, level))
	}
	if out == nil {
		out = []scores.Entry{}
	}
	writeJSON(w, http.StatusOK, map[string]any{"mode": mode, "difficulty": diff, "scores": out})
}

// readJSON guards every POST: JSON only, same origin, small.
func (s *Server) readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		jsonError(w, http.StatusUnsupportedMediaType, "send JSON")
		return false
	}
	// Browsers always send Origin on POST; reject cross-site submissions.
	if o := r.Header.Get("Origin"); o != "" && !s.sameOrigin(r, o) {
		jsonError(w, http.StatusForbidden, "cross-origin request")
		return false
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		jsonError(w, http.StatusBadRequest, "bad JSON")
		return false
	}
	return true
}

func (s *Server) beginRun(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Mode       string `json:"mode"`
		Difficulty string `json:"difficulty"`
	}
	if !s.readJSON(w, r, &b) {
		return
	}
	_, m := game.Modes[b.Mode]
	_, d := game.DifficultyByID(b.Difficulty)
	if !m || !d {
		jsonError(w, http.StatusBadRequest, "unknown mode or difficulty")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": s.tokens.issue(b.Mode, b.Difficulty, time.Now())})
}

func (s *Server) submit(w http.ResponseWriter, r *http.Request) {
	var sub scores.Submission
	if !s.readJSON(w, r, &sub) {
		return
	}
	played, ok := s.tokens.check(sub.Token, sub.Mode, sub.Difficulty, time.Now())
	if !ok {
		jsonError(w, http.StatusForbidden, "unknown run")
		return
	}
	rank, e, err := s.scores.Submit(sub, played)
	switch {
	case errors.Is(err, scores.ErrInvalid):
		jsonError(w, http.StatusBadRequest, err.Error())
		return
	case errors.Is(err, scores.ErrImplausible):
		s.log.Warn("implausible score rejected", "ip", s.clientIP(r), "score", sub.Score, "mode", sub.Mode, "difficulty", sub.Difficulty, "played", played)
		jsonError(w, http.StatusUnprocessableEntity, err.Error())
		return
	case err != nil:
		s.log.Error("saving scores", "err", err)
		jsonError(w, http.StatusInternalServerError, "could not save")
		return
	}
	if rank > 0 {
		s.log.Info("new high score", "name", e.Name, "score", e.Score, "mode", e.Mode, "difficulty", e.Difficulty, "rank", rank)
	}
	writeJSON(w, http.StatusOK, map[string]any{"rank": rank, "entry": e})
}

// sameOrigin compares the Origin header with the request's own host. Behind
// a trusted proxy X-Forwarded-Host/-Proto are honoured.
func (s *Server) sameOrigin(r *http.Request, origin string) bool {
	host := r.Host
	peer, _, _ := net.SplitHostPort(r.RemoteAddr)
	if ip := net.ParseIP(peer); ip != nil && s.trusted(ip) {
		if fh := r.Header.Get("X-Forwarded-Host"); fh != "" {
			host = fh
		}
	}
	o := strings.TrimPrefix(strings.TrimPrefix(origin, "https://"), "http://")
	if strings.EqualFold(o, host) {
		return true
	}
	for _, fa := range s.cfg.FrameAncestors {
		if strings.EqualFold(origin, fa) {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------------------
// rate limiting

type bucket struct {
	tokens float64
	last   time.Time
}

type limiter struct {
	mu      sync.Mutex
	rate    float64
	burst   float64
	buckets map[string]*bucket
	sweep   time.Time
}

func newLimiter(rate, burst float64) *limiter {
	return &limiter{rate: rate, burst: burst, buckets: map[string]*bucket{}}
}

func (l *limiter) allow(key string, cost float64) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if now.Sub(l.sweep) > time.Minute || len(l.buckets) > 100000 {
		for k, b := range l.buckets {
			if now.Sub(b.last) > 10*time.Minute {
				delete(l.buckets, k)
			}
		}
		l.sweep = now
	}
	b := l.buckets[key]
	if b == nil {
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[key] = b
	}
	b.tokens = minf(l.burst, b.tokens+now.Sub(b.last).Seconds()*l.rate)
	b.last = now
	if b.tokens < cost {
		return false
	}
	b.tokens -= cost
	return true
}

func minf(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}

// ---------------------------------------------------------------------------
// TLS certificate holder with reload

// CertHolder serves a certificate that can be reloaded (SIGHUP).
type CertHolder struct {
	mu       sync.RWMutex
	cert     *tls.Certificate
	certFile string
	keyFile  string
	notAfter time.Time
}

// NewCertHolder loads the key pair.
func NewCertHolder(certFile, keyFile string) (*CertHolder, error) {
	h := &CertHolder{certFile: certFile, keyFile: keyFile}
	return h, h.Reload()
}

// Reload reads the key pair again.
func (h *CertHolder) Reload() error {
	c, err := tls.LoadX509KeyPair(h.certFile, h.keyFile)
	if err != nil {
		return fmt.Errorf("tls: %w", err)
	}
	h.mu.Lock()
	h.cert = &c
	if c.Leaf != nil {
		h.notAfter = c.Leaf.NotAfter
	}
	h.mu.Unlock()
	return nil
}

// Expiry returns the NotAfter of the current leaf certificate.
func (h *CertHolder) Expiry() time.Time {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.notAfter
}

// TLSConfig returns a hardened TLS configuration using the holder.
func (h *CertHolder) TLSConfig() *tls.Config {
	return &tls.Config{
		MinVersion: tls.VersionTLS12,
		CipherSuites: []uint16{
			tls.TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256, tls.TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,
			tls.TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384, tls.TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384,
			tls.TLS_ECDHE_ECDSA_WITH_CHACHA20_POLY1305, tls.TLS_ECDHE_RSA_WITH_CHACHA20_POLY1305,
		},
		CurvePreferences: []tls.CurveID{tls.X25519, tls.CurveP256},
		NextProtos:       []string{"h2", "http/1.1"},
		GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
			h.mu.RLock()
			defer h.mu.RUnlock()
			return h.cert, nil
		},
	}
}

// RedirectHandler sends plain HTTP requests to the HTTPS port.
func RedirectHandler(httpsPort int, publicURL string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/healthz" {
			io.WriteString(w, "ok\n")
			return
		}
		target := strings.TrimRight(publicURL, "/")
		if target == "" {
			host := r.Host
			if h, _, err := net.SplitHostPort(r.Host); err == nil {
				host = h
			}
			if strings.Contains(host, ":") {
				host = "[" + host + "]"
			}
			if httpsPort != 443 {
				host += ":" + strconv.Itoa(httpsPort)
			}
			target = "https://" + host
		}
		http.Redirect(w, r, target+r.URL.RequestURI(), http.StatusMovedPermanently)
	})
}

// ---------------------------------------------------------------------------
// connection limit per client address

// LimitListener caps simultaneous connections per remote IP.
type LimitListener struct {
	net.Listener
	max   int
	mu    sync.Mutex
	conns map[string]int
}

// NewLimitListener wraps l; max <= 0 disables the limit.
func NewLimitListener(l net.Listener, max int) net.Listener {
	if max <= 0 {
		return l
	}
	return &LimitListener{Listener: l, max: max, conns: map[string]int{}}
}

// Accept implements net.Listener.
func (l *LimitListener) Accept() (net.Conn, error) {
	for {
		c, err := l.Listener.Accept()
		if err != nil {
			return nil, err
		}
		host, _, _ := net.SplitHostPort(c.RemoteAddr().String())
		l.mu.Lock()
		if l.conns[host] >= l.max {
			l.mu.Unlock()
			c.Close()
			continue
		}
		l.conns[host]++
		l.mu.Unlock()
		return &limitConn{Conn: c, l: l, host: host}, nil
	}
}

type limitConn struct {
	net.Conn
	l    *LimitListener
	host string
	once sync.Once
}

func (c *limitConn) Close() error {
	c.once.Do(func() {
		c.l.mu.Lock()
		c.l.conns[c.host]--
		if c.l.conns[c.host] <= 0 {
			delete(c.l.conns, c.host)
		}
		c.l.mu.Unlock()
	})
	return c.Conn.Close()
}
