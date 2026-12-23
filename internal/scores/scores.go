// Package scores keeps the high score lists (one per mode and difficulty,
// and per level for the timed modes)
// and persists them atomically as JSON in the data directory.
package scores

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/rom/rollinrollinrollin/internal/game"
)

// Entry is one high score.
type Entry struct {
	Name       string    `json:"name"`
	Score      int       `json:"score"`
	Mode       string    `json:"mode"`
	Difficulty string    `json:"difficulty"`
	Level      int       `json:"level,omitempty"` // level reached, or the level of a timed list
	MS         int       `json:"ms,omitempty"`    // timed lists: the time in milliseconds
	Character  string    `json:"character,omitempty"`
	Rules      string    `json:"rules,omitempty"`
	Date       time.Time `json:"date"`
}

// Submission is what the browser posts at the end of a game.
type Submission struct {
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Mode       string `json:"mode"`
	Difficulty string `json:"difficulty"`
	Level      int    `json:"level"`
	MS         int    `json:"ms"`
	Character  string `json:"character"`
	Rules      string `json:"rules"`
	Token      string `json:"token"`
}

// Errors returned by Submit.
var (
	ErrInvalid     = errors.New("invalid score")
	ErrImplausible = errors.New("implausible score")
)

// Store holds all lists.
type Store struct {
	mu    sync.RWMutex
	path  string
	size  int
	lists map[string][]Entry
	now   func() time.Time
}

type fileFormat struct {
	Version int                `json:"version"`
	Lists   map[string][]Entry `json:"lists"`
}

// Open loads (or creates) the score file in dir.
func Open(dir string, size int) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &Store{path: filepath.Join(dir, "scores.json"), size: size, lists: map[string][]Entry{}, now: time.Now}
	b, err := os.ReadFile(s.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
	case err != nil:
		return nil, err
	default:
		var f fileFormat
		if err := json.Unmarshal(b, &f); err != nil {
			// keep the broken file for inspection and start fresh
			_ = os.Rename(s.path, s.path+".corrupt-"+time.Now().UTC().Format("20060102T150405"))
		} else {
			for d, l := range f.Lists {
				if validBoard(d) {
					s.lists[d] = trim(l, size)
				}
			}
		}
	}
	return s, nil
}

func trim(l []Entry, n int) []Entry {
	sort.SliceStable(l, func(i, j int) bool { return better(l[i], l[j]) })
	if len(l) > n {
		l = l[:n]
	}
	return l
}

func better(a, b Entry) bool {
	if a.Score != b.Score {
		return a.Score > b.Score
	}
	return a.Date.Before(b.Date)
}

// Board is the name of a list, e.g. "challenge/normal" or "time/hard/12".
func Board(mode, difficulty string, level int) string {
	if game.Modes[mode].Kind == game.Timed {
		return mode + "/" + difficulty + "/" + strconv.Itoa(level)
	}
	return mode + "/" + difficulty
}

func validBoard(b string) bool {
	p := strings.Split(b, "/")
	if len(p) < 2 {
		return false
	}
	_, m := game.Modes[p[0]]
	_, d := game.DifficultyByID(p[1])
	return m && d
}

// List returns a copy of one list.
func (s *Store) List(board string) []Entry {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]Entry{}, s.lists[board]...)
}

// All returns every entry of every list, best first.
func (s *Store) All() []Entry {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []Entry
	for _, l := range s.lists {
		out = append(out, l...)
	}
	sort.SliceStable(out, func(i, j int) bool { return better(out[i], out[j]) })
	return out
}

// CleanName normalises a player name: printable, single spaced, 1..16 runes.
func CleanName(n string) string {
	var b strings.Builder
	space := false
	count := 0
	for _, r := range strings.TrimSpace(n) {
		if count >= 16 {
			break
		}
		if unicode.IsSpace(r) {
			if !space {
				b.WriteRune(' ')
				count++
			}
			space = true
			continue
		}
		if !unicode.IsPrint(r) || r == utf8.RuneError || strings.ContainsRune("<>&\"'`\\", r) {
			continue
		}
		space = false
		b.WriteRune(r)
		count++
	}
	return strings.TrimSpace(b.String())
}

// Validate checks a submission and returns the entry it would create.
// played is the time since the run began, according to the server's clock.
func Validate(sub Submission, played time.Duration) (Entry, error) {
	bad := func(what string) (Entry, error) { return Entry{}, fmt.Errorf("%w: %s", ErrInvalid, what) }
	m, ok := game.Modes[sub.Mode]
	if !ok {
		return bad("unknown mode")
	}
	d, ok := game.DifficultyByID(sub.Difficulty)
	if !ok {
		return bad("unknown difficulty")
	}
	name := CleanName(sub.Name)
	if name == "" {
		return bad("empty name")
	}
	if !idRE.MatchString(sub.Character) || !idRE.MatchString(sub.Rules) {
		return bad("bad character or rules")
	}
	if sub.Score <= 0 || sub.Level < 0 || sub.Level > game.Levels || sub.MS < 0 {
		return bad("field out of range")
	}
	secs := played.Seconds()
	e := Entry{Name: name, Score: sub.Score, Mode: m.ID, Difficulty: d.ID, Level: sub.Level, Character: sub.Character, Rules: sub.Rules}
	switch m.Kind {
	case game.Timed:
		if sub.Level < 1 || sub.Level > m.Levels || sub.Score != max(1, 1_000_000-sub.MS) {
			return bad("time and score disagree")
		}
		// the clock of the game may never have run longer than the real one
		if t := float64(sub.MS) / 1000; t < m.Secs || t > secs+2 {
			return Entry{}, ErrImplausible
		}
		e.MS = sub.MS
	case game.Capped:
		if sub.Score > m.Max || secs < m.Secs {
			return Entry{}, ErrImplausible
		}
	default:
		if sub.Score > game.MaxPoints(secs, d) {
			return Entry{}, ErrImplausible
		}
	}
	return e, nil
}

var idRE = regexp.MustCompile(`^[a-z]{0,16}$`)

// Submit validates and records a score. It returns the 1-based rank or 0 if
// the score did not make the list.
func (s *Store) Submit(sub Submission, played time.Duration) (int, Entry, error) {
	e, err := Validate(sub, played)
	if err != nil {
		return 0, e, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	e.Date = s.now().UTC().Truncate(time.Second)
	b := Board(e.Mode, e.Difficulty, e.Level)
	l := append(s.lists[b], e)
	l = trim(l, s.size)
	rank := 0
	for i := range l {
		if l[i] == e {
			rank = i + 1
		}
	}
	if rank == 0 {
		return 0, e, nil
	}
	s.lists[b] = l
	if err := s.saveLocked(); err != nil {
		return 0, e, err
	}
	return rank, e, nil
}

// saveLocked writes the lists atomically (temp file + fsync + rename).
func (s *Store) saveLocked() error {
	b, err := json.MarshalIndent(fileFormat{Version: 1, Lists: s.lists}, "", " ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".scores-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), s.path)
}
