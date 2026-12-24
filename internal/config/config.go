// Package config loads the server configuration.
//
// Sources, from lowest to highest precedence:
//
//  1. built-in defaults,
//  2. a JSON configuration file (-config FILE or RRR_CONFIG),
//  3. environment variables (RRR_PORT, RRR_DATA_DIR, ...),
//  4. command line flags (-port 8443, --port=8443, ...).
//
// Every setting has a flag; the flag name is the dash-separated path of the
// JSON key (e.g. "sandbox.landlock" → -sandbox-landlock, short aliases exist
// for the most used ones) and the environment variable is the upper-case
// version with RRR_ prefix (RRR_SANDBOX_LANDLOCK).
package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/rom/rollinrollinrollin/internal/game"
)

// Duration is a time.Duration that reads and writes as "15s" in JSON.
type Duration struct{ time.Duration }

// MarshalJSON implements json.Marshaler.
func (d Duration) MarshalJSON() ([]byte, error) { return json.Marshal(d.String()) }

// UnmarshalJSON implements json.Unmarshaler.
func (d *Duration) UnmarshalJSON(b []byte) error {
	var s string
	if err := json.Unmarshal(b, &s); err != nil {
		return fmt.Errorf("duration must be a string like \"15s\": %w", err)
	}
	v, err := time.ParseDuration(s)
	if err != nil {
		return err
	}
	d.Duration = v
	return nil
}

// Sandbox configures the in-process hardening (see internal/sandbox).
type Sandbox struct {
	Enabled          bool   `json:"enabled"`
	User             string `json:"user"`
	Group            string `json:"group"`
	NoNewPrivs       bool   `json:"noNewPrivs"`
	Landlock         bool   `json:"landlock"`
	Seccomp          bool   `json:"seccomp"`
	DropCapabilities bool   `json:"dropCapabilities"`
}

// RateLimit configures the per client token bucket of the API.
type RateLimit struct {
	PerMinute int `json:"perMinute"`
	Burst     int `json:"burst"`
}

// Game configures gameplay defaults offered to the browser.
type Game struct {
	// DefaultDifficulty preselected in the menu.
	DefaultDifficulty string `json:"defaultDifficulty"`
	// Difficulties that can be chosen (ids). Empty = all.
	Difficulties []string `json:"difficulties"`
	// Language preselected for new players: "en", "sv" or "" (ask the browser).
	Language string `json:"language"`
	// Theme of the menus: candy, midnight, nordic, retro, jungle or contrast.
	Theme string `json:"theme"`
	// Quality of the graphics: auto, low, medium, high or ultra.
	Quality string `json:"quality"`
	// Music and sound defaults (0..1).
	MusicVolume float64 `json:"musicVolume"`
	SfxVolume   float64 `json:"sfxVolume"`
	// DemoAfter plays the demo after this many idle seconds on the title screen (0 = off).
	DemoAfter int `json:"demoAfter"`
}

// Config is the complete server configuration.
type Config struct {
	Listen           string   `json:"listen"`
	Port             int      `json:"port"`
	DataDir          string   `json:"dataDir"`
	TLSCert          string   `json:"tlsCert"`
	TLSKey           string   `json:"tlsKey"`
	HTTPRedirectPort int      `json:"httpRedirectPort"`
	PublicURL        string   `json:"publicURL"`
	Title            string   `json:"title"`
	ScoresPerList    int      `json:"scoresPerList"`
	FrameAncestors   []string `json:"frameAncestors"`
	// TrustProxyHeaders makes the server believe X-Forwarded-For from any
	// peer. Prefer TrustedProxies.
	TrustProxyHeaders bool      `json:"trustProxyHeaders"`
	TrustedProxies    []string  `json:"trustedProxies"`
	LogLevel          string    `json:"logLevel"`
	LogFormat         string    `json:"logFormat"`
	AccessLog         bool      `json:"accessLog"`
	ReadTimeout       Duration  `json:"readTimeout"`
	WriteTimeout      Duration  `json:"writeTimeout"`
	IdleTimeout       Duration  `json:"idleTimeout"`
	MaxConnsPerIP     int       `json:"maxConnsPerIP"`
	RateLimit         RateLimit `json:"rateLimit"`
	Sandbox           Sandbox   `json:"sandbox"`
	Game              Game      `json:"game"`

	// ConfigFile is the file the configuration was read from (not in JSON).
	ConfigFile string `json:"-"`
	// Set by flags that only print or check something.
	CheckOnly   bool `json:"-"`
	PrintConfig bool `json:"-"`
	Version     bool `json:"-"`
}

// Default returns the built-in defaults.
func Default() Config {
	return Config{
		Listen:        "0.0.0.0",
		Port:          8080,
		DataDir:       "data",
		Title:         "RollinRollinRollin",
		ScoresPerList: 10,
		LogLevel:      "info",
		LogFormat:     "text",
		AccessLog:     false,
		ReadTimeout:   Duration{10 * time.Second},
		WriteTimeout:  Duration{30 * time.Second},
		IdleTimeout:   Duration{120 * time.Second},
		MaxConnsPerIP: 64,
		RateLimit:     RateLimit{PerMinute: 120, Burst: 40},
		Sandbox: Sandbox{
			Enabled: true, NoNewPrivs: true, Landlock: true, Seccomp: true, DropCapabilities: true,
		},
		Game: Game{
			DefaultDifficulty: "normal",
			Theme:             "candy",
			Quality:           "auto",
			MusicVolume:       0.6,
			SfxVolume:         0.8,
			DemoAfter:         40,
		},
	}
}

// field binds one setting to a flag and an environment variable.
type field struct {
	name    string   // flag name
	aliases []string // extra flag names
	usage   string
	get     func(c *Config) any
	set     func(c *Config, s string) error
}

func str(p func(c *Config) *string) (func(c *Config) any, func(c *Config, s string) error) {
	return func(c *Config) any { return *p(c) }, func(c *Config, s string) error { *p(c) = s; return nil }
}

func integer(p func(c *Config) *int) (func(c *Config) any, func(c *Config, s string) error) {
	return func(c *Config) any { return *p(c) }, func(c *Config, s string) error {
		v, err := strconv.Atoi(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("not an integer: %q", s)
		}
		*p(c) = v
		return nil
	}
}

func boolean(p func(c *Config) *bool) (func(c *Config) any, func(c *Config, s string) error) {
	return func(c *Config) any { return *p(c) }, func(c *Config, s string) error {
		v, err := strconv.ParseBool(strings.TrimSpace(s))
		if err != nil {
			return fmt.Errorf("not a boolean: %q", s)
		}
		*p(c) = v
		return nil
	}
}

func float(p func(c *Config) *float64) (func(c *Config) any, func(c *Config, s string) error) {
	return func(c *Config) any { return *p(c) }, func(c *Config, s string) error {
		v, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
		if err != nil {
			return fmt.Errorf("not a number: %q", s)
		}
		*p(c) = v
		return nil
	}
}

func duration(p func(c *Config) *Duration) (func(c *Config) any, func(c *Config, s string) error) {
	return func(c *Config) any { return p(c).String() }, func(c *Config, s string) error {
		v, err := time.ParseDuration(strings.TrimSpace(s))
		if err != nil {
			return err
		}
		p(c).Duration = v
		return nil
	}
}

func list(p func(c *Config) *[]string) (func(c *Config) any, func(c *Config, s string) error) {
	return func(c *Config) any { return strings.Join(*p(c), ",") }, func(c *Config, s string) error {
		var out []string
		for _, v := range strings.Split(s, ",") {
			if v = strings.TrimSpace(v); v != "" {
				out = append(out, v)
			}
		}
		*p(c) = out
		return nil
	}
}

func mk(name string, aliases []string, usage string, gs func() (func(c *Config) any, func(c *Config, s string) error)) field {
	g, s := gs()
	return field{name: name, aliases: aliases, usage: usage, get: g, set: s}
}

func fields() []field {
	return []field{
		mk("listen", []string{"address", "addr"}, "IP address to listen on (0.0.0.0, ::, 127.0.0.1, ...)", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Listen })
		}),
		mk("port", []string{"p"}, "TCP port of the game server", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.Port })
		}),
		mk("data-dir", []string{"data"}, "directory for the high score lists", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.DataDir })
		}),
		mk("tls-cert", []string{"cert"}, "TLS certificate chain (PEM); enables HTTPS together with -tls-key", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.TLSCert })
		}),
		mk("tls-key", []string{"key"}, "TLS private key (PEM)", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.TLSKey })
		}),
		mk("http-redirect-port", nil, "with TLS: also listen on this port and redirect HTTP to HTTPS (0 = off)", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.HTTPRedirectPort })
		}),
		mk("public-url", nil, "public base URL (used for redirects and logs), e.g. https://rollin.example.com", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.PublicURL })
		}),
		mk("title", nil, "title shown in the browser", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Title })
		}),
		mk("scores-per-list", nil, "entries kept per high score list", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.ScoresPerList })
		}),
		mk("frame-ancestors", nil, "comma separated origins allowed to embed the game in a frame (e.g. an arcade launcher)", func() (func(*Config) any, func(*Config, string) error) {
			return list(func(c *Config) *[]string { return &c.FrameAncestors })
		}),
		mk("trust-proxy-headers", nil, "trust X-Forwarded-For/-Proto from any peer (behind a reverse proxy only)", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.TrustProxyHeaders })
		}),
		mk("trusted-proxies", nil, "comma separated CIDRs whose X-Forwarded-For is trusted", func() (func(*Config) any, func(*Config, string) error) {
			return list(func(c *Config) *[]string { return &c.TrustedProxies })
		}),
		mk("log-level", nil, "debug, info, warn or error", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.LogLevel })
		}),
		mk("log-format", nil, "text or json", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.LogFormat })
		}),
		mk("access-log", nil, "log every HTTP request", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.AccessLog })
		}),
		mk("read-timeout", nil, "HTTP read timeout", func() (func(*Config) any, func(*Config, string) error) {
			return duration(func(c *Config) *Duration { return &c.ReadTimeout })
		}),
		mk("write-timeout", nil, "HTTP write timeout", func() (func(*Config) any, func(*Config, string) error) {
			return duration(func(c *Config) *Duration { return &c.WriteTimeout })
		}),
		mk("idle-timeout", nil, "HTTP keep-alive idle timeout", func() (func(*Config) any, func(*Config, string) error) {
			return duration(func(c *Config) *Duration { return &c.IdleTimeout })
		}),
		mk("max-conns-per-ip", nil, "simultaneous connections allowed per client address (0 = unlimited)", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.MaxConnsPerIP })
		}),
		mk("rate-limit", nil, "API requests per minute and client", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.RateLimit.PerMinute })
		}),
		mk("rate-burst", nil, "API request burst per client", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.RateLimit.Burst })
		}),
		mk("sandbox", nil, "enable the in-process sandbox (master switch)", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.Sandbox.Enabled })
		}),
		mk("user", nil, "when started as root: drop privileges to this user after binding the port", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Sandbox.User })
		}),
		mk("group", nil, "group to drop to (default: the user's primary group)", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Sandbox.Group })
		}),
		mk("no-new-privs", nil, "set PR_SET_NO_NEW_PRIVS", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.Sandbox.NoNewPrivs })
		}),
		mk("landlock", nil, "restrict file system and network access with Landlock", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.Sandbox.Landlock })
		}),
		mk("seccomp", nil, "install the seccomp system call filter", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.Sandbox.Seccomp })
		}),
		mk("drop-caps", []string{"drop-capabilities"}, "drop all Linux capabilities", func() (func(*Config) any, func(*Config, string) error) {
			return boolean(func(c *Config) *bool { return &c.Sandbox.DropCapabilities })
		}),
		mk("difficulty", []string{"default-difficulty"}, "difficulty preselected in the menu", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Game.DefaultDifficulty })
		}),
		mk("difficulties", nil, "comma separated difficulties offered (default: all)", func() (func(*Config) any, func(*Config, string) error) {
			return list(func(c *Config) *[]string { return &c.Game.Difficulties })
		}),
		mk("language", nil, "language for browsers that prefer neither English nor Swedish: en, sv or empty (English)", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Game.Language })
		}),
		mk("theme", nil, "default theme: candy, midnight, nordic, retro, jungle or contrast", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Game.Theme })
		}),
		mk("quality", nil, "default graphics quality: auto, low, medium, high or ultra", func() (func(*Config) any, func(*Config, string) error) {
			return str(func(c *Config) *string { return &c.Game.Quality })
		}),
		mk("music-volume", nil, "default music volume 0..1", func() (func(*Config) any, func(*Config, string) error) {
			return float(func(c *Config) *float64 { return &c.Game.MusicVolume })
		}),
		mk("sfx-volume", nil, "default sound effect volume 0..1", func() (func(*Config) any, func(*Config, string) error) {
			return float(func(c *Config) *float64 { return &c.Game.SfxVolume })
		}),
		mk("demo-after", nil, "seconds idle on the title screen before the demo plays (0 = off)", func() (func(*Config) any, func(*Config, string) error) {
			return integer(func(c *Config) *int { return &c.Game.DemoAfter })
		}),
	}
}

// EnvName returns the environment variable of a flag name.
func EnvName(flagName string) string {
	return "RRR_" + strings.ToUpper(strings.ReplaceAll(flagName, "-", "_"))
}

// Load builds the configuration from args (without the program name),
// the environment (getenv) and the configuration file named in either.
func Load(args []string, getenv func(string) string, stderr io.Writer) (Config, error) {
	cfg := Default()

	// 1. find the configuration file first: it is below env and flags.
	file := getenv("RRR_CONFIG")
	for i := 0; i < len(args); i++ {
		a := strings.TrimLeft(args[i], "-")
		if a == "config" || a == "c" {
			if i+1 < len(args) {
				file = args[i+1]
			}
		} else if strings.HasPrefix(a, "config=") {
			file = strings.TrimPrefix(a, "config=")
		} else if strings.HasPrefix(a, "c=") {
			file = strings.TrimPrefix(a, "c=")
		}
	}
	if file != "" {
		if err := cfg.readFile(file); err != nil {
			return cfg, err
		}
		cfg.ConfigFile = file
	}

	// 2. environment
	fs := fields()
	for _, f := range fs {
		if v, ok := lookup(getenv, EnvName(f.name)); ok {
			if err := f.set(&cfg, v); err != nil {
				return cfg, fmt.Errorf("%s: %w", EnvName(f.name), err)
			}
		}
	}

	// 3. flags
	set := flag.NewFlagSet("rollinrollinrollin", flag.ContinueOnError)
	set.SetOutput(stderr)
	var cfgFile string
	set.StringVar(&cfgFile, "config", file, "JSON configuration file (env RRR_CONFIG)")
	set.StringVar(&cfgFile, "c", file, "shorthand for -config")
	set.BoolVar(&cfg.CheckOnly, "check-config", false, "validate the configuration and exit")
	set.BoolVar(&cfg.PrintConfig, "print-config", false, "print the effective configuration as JSON and exit")
	set.BoolVar(&cfg.Version, "version", false, "print the version and exit")
	for _, f := range fs {
		f := f
		val := &flagValue{cfg: &cfg, f: f}
		set.Var(val, f.name, f.usage+" (env "+EnvName(f.name)+")")
		for _, a := range f.aliases {
			set.Var(val, a, "alias of -"+f.name)
		}
	}
	set.Usage = func() {
		fmt.Fprintf(stderr, "RollinRollinRollin — a monkey-in-a-ball game server.\n\nUsage: rollinrollinrollin [flags]\n\nFlags may be written -flag value, -flag=value or --flag=value.\nPrecedence: flags > environment > config file > defaults.\n\n")
		set.PrintDefaults()
	}
	if err := set.Parse(args); err != nil {
		return cfg, err
	}
	if set.NArg() > 0 {
		return cfg, fmt.Errorf("unexpected arguments: %v", set.Args())
	}
	return cfg, cfg.Validate()
}

// lookup treats an empty variable as unset.
func lookup(getenv func(string) string, k string) (string, bool) {
	v := getenv(k)
	return v, v != ""
}

type flagValue struct {
	cfg *Config
	f   field
}

func (v *flagValue) String() string {
	if v == nil || v.cfg == nil {
		return ""
	}
	return fmt.Sprint(v.f.get(v.cfg))
}

func (v *flagValue) Set(s string) error { return v.f.set(v.cfg, s) }

// IsBoolFlag lets boolean settings be given as just -landlock.
func (v *flagValue) IsBoolFlag() bool {
	if v == nil || v.cfg == nil {
		return false
	}
	_, ok := v.f.get(v.cfg).(bool)
	return ok
}

func (c *Config) readFile(name string) error {
	b, err := os.ReadFile(name)
	if err != nil {
		return fmt.Errorf("config file: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(c); err != nil {
		return fmt.Errorf("config file %s: %w", name, err)
	}
	return nil
}

// Validate checks the configuration.
func (c *Config) Validate() error {
	var errs []error
	if c.Port < 1 || c.Port > 65535 {
		errs = append(errs, fmt.Errorf("port %d out of range", c.Port))
	}
	if c.HTTPRedirectPort < 0 || c.HTTPRedirectPort > 65535 || (c.HTTPRedirectPort != 0 && c.HTTPRedirectPort == c.Port) {
		errs = append(errs, fmt.Errorf("bad http-redirect-port %d", c.HTTPRedirectPort))
	}
	if c.Listen != "" && net.ParseIP(c.Listen) == nil && c.Listen != "localhost" {
		errs = append(errs, fmt.Errorf("listen: %q is not an IP address", c.Listen))
	}
	if (c.TLSCert == "") != (c.TLSKey == "") {
		errs = append(errs, errors.New("tls-cert and tls-key must be given together"))
	}
	if c.DataDir == "" {
		errs = append(errs, errors.New("data-dir must not be empty"))
	}
	if c.ScoresPerList < 1 || c.ScoresPerList > 100 {
		errs = append(errs, fmt.Errorf("scores-per-list %d out of range 1..100", c.ScoresPerList))
	}
	for _, p := range c.TrustedProxies {
		if _, _, err := net.ParseCIDR(p); err != nil {
			if net.ParseIP(p) == nil {
				errs = append(errs, fmt.Errorf("trusted-proxies: %q is not a CIDR or IP", p))
			}
		}
	}
	for _, o := range c.FrameAncestors {
		if strings.ContainsAny(o, " ;,'\"") {
			errs = append(errs, fmt.Errorf("frame-ancestors: bad origin %q", o))
		}
	}
	switch c.LogLevel {
	case "debug", "info", "warn", "error":
	default:
		errs = append(errs, fmt.Errorf("log-level %q unknown", c.LogLevel))
	}
	switch c.LogFormat {
	case "text", "json":
	default:
		errs = append(errs, fmt.Errorf("log-format %q unknown", c.LogFormat))
	}
	if c.RateLimit.PerMinute < 1 || c.RateLimit.Burst < 1 {
		errs = append(errs, errors.New("rate-limit and rate-burst must be positive"))
	}
	if _, ok := game.DifficultyByID(c.Game.DefaultDifficulty); !ok {
		errs = append(errs, fmt.Errorf("difficulty %q unknown", c.Game.DefaultDifficulty))
	}
	for _, d := range c.Game.Difficulties {
		if _, ok := game.DifficultyByID(d); !ok {
			errs = append(errs, fmt.Errorf("difficulties: %q unknown", d))
		}
	}
	if len(c.Game.Difficulties) > 0 && !contains(c.Game.Difficulties, c.Game.DefaultDifficulty) {
		errs = append(errs, fmt.Errorf("difficulty %q is not among the offered difficulties", c.Game.DefaultDifficulty))
	}
	oneOf := func(name, v string, list ...string) {
		if !contains(list, v) {
			errs = append(errs, fmt.Errorf("%s %q unknown (choose %s)", name, v, strings.Join(list, ", ")))
		}
	}
	oneOf("language", c.Game.Language, "", "en", "sv")
	oneOf("theme", c.Game.Theme, "candy", "midnight", "nordic", "retro", "jungle", "contrast")
	oneOf("quality", c.Game.Quality, "auto", "low", "medium", "high", "ultra")
	if c.Game.DemoAfter < 0 {
		errs = append(errs, errors.New("demo-after must not be negative"))
	}
	if c.Game.MusicVolume < 0 || c.Game.MusicVolume > 1 || c.Game.SfxVolume < 0 || c.Game.SfxVolume > 1 {
		errs = append(errs, errors.New("volumes must be between 0 and 1"))
	}
	if c.ReadTimeout.Duration <= 0 || c.WriteTimeout.Duration <= 0 || c.IdleTimeout.Duration <= 0 {
		errs = append(errs, errors.New("timeouts must be positive"))
	}
	return errors.Join(errs...)
}

// TLS reports whether HTTPS is configured.
func (c *Config) TLS() bool { return c.TLSCert != "" }

// Addr is the listen address host:port.
func (c *Config) Addr() string { return net.JoinHostPort(c.Listen, strconv.Itoa(c.Port)) }

// JSON renders the effective configuration.
func (c *Config) JSON() []byte {
	b, _ := json.MarshalIndent(c, "", "  ")
	return b
}

func contains(l []string, s string) bool {
	for _, v := range l {
		if v == s {
			return true
		}
	}
	return false
}
