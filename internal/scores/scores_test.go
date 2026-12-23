package scores

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSubmitAndPersist(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir, 3)
	if err != nil {
		t.Fatal(err)
	}
	for i, sc := range []int{500, 1500, 1000, 200} {
		rank, _, err := s.Submit(Submission{Name: "  Ada <b>  Lovelace ", Score: sc, Level: 2, Mode: "challenge", Difficulty: "normal"}, time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if i == 3 && rank != 0 {
			t.Errorf("200 should not enter a full list, got rank %d", rank)
		}
	}
	b := Board("challenge", "normal", 2)
	l := s.List(b)
	if len(l) != 3 || l[0].Score != 1500 || l[2].Score != 500 || l[0].Name != "Ada b Lovelace" {
		t.Fatalf("bad list %+v", l)
	}
	if s2, err := Open(dir, 3); err != nil || len(s2.List(b)) != 3 {
		t.Fatal("not persisted", err)
	}
}

func TestCorruptFileIsKept(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "scores.json"), []byte("{oops"), 0o600)
	if _, err := Open(dir, 3); err != nil {
		t.Fatal(err)
	}
	if m, _ := filepath.Glob(filepath.Join(dir, "scores.json.corrupt-*")); len(m) != 1 {
		t.Error("the broken file should be kept aside")
	}
}

func TestValidate(t *testing.T) {
	timed := Submission{Name: "x", Score: 1_000_000 - 12345, MS: 12345, Level: 7, Mode: "time", Difficulty: "easy"}
	for _, c := range []struct {
		name   string
		mod    func(*Submission)
		played time.Duration
		want   error
	}{
		{"ok", func(*Submission) {}, time.Minute, nil},
		{"longer than the clock", func(*Submission) {}, 5 * time.Second, ErrImplausible},
		{"score is not the time", func(s *Submission) { s.Score = 999_999 }, time.Minute, ErrInvalid},
		{"no name", func(s *Submission) { s.Name = " <> " }, time.Minute, ErrInvalid},
		{"no level", func(s *Submission) { s.Level = 0 }, time.Minute, ErrInvalid},
		{"level 61", func(s *Submission) { s.Level = 61 }, time.Minute, ErrInvalid},
		{"mode", func(s *Submission) { s.Mode = "golf" }, time.Minute, ErrInvalid},
		{"difficulty", func(s *Submission) { s.Difficulty = "medium" }, time.Minute, ErrInvalid},
		{"character", func(s *Submission) { s.Character = "../x" }, time.Minute, ErrInvalid},
		{"bowling 300", func(s *Submission) { s.Mode, s.Score = "bowling", 300 }, time.Minute, nil},
		{"bowling 301", func(s *Submission) { s.Mode, s.Score = "bowling", 301 }, time.Minute, ErrImplausible},
		{"points too fast", func(s *Submission) { s.Mode, s.Score = "challenge", 5_000_000 }, 3 * time.Second, ErrImplausible},
	} {
		s := timed
		c.mod(&s)
		if _, err := Validate(s, c.played); !errors.Is(err, c.want) {
			t.Errorf("%s: got %v, want %v", c.name, err, c.want)
		}
	}
}
