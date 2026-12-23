// Package game holds the few facts about the game that the server needs:
// modes, difficulties and how high a score can possibly get.
package game

// Difficulty is one of the six difficulties.
type Difficulty struct {
	ID    string  `json:"id"`
	Score float64 `json:"score"` // score multiplier
}

// Difficulties from easiest to hardest. Keep in step with DIFFS in
// web/static/js/sim/track.js (checked by tests/game.test.mjs).
var Difficulties = []Difficulty{{"supereasy", 0.5}, {"easy", 0.75}, {"normal", 1}, {"hard", 1.5}, {"superhard", 2}, {"insane", 3}}

// Kind tells how the score of a mode is made up.
type Kind int

// Kinds of scores.
const (
	Points Kind = iota // points collected over several levels
	Timed              // score = 1,000,000 − milliseconds, one list per level
	Capped             // points with a fixed maximum
)

// Mode is a game mode with a high score list.
type Mode struct {
	ID     string
	Kind   Kind
	Max    int // Capped: highest possible score
	Levels int // Timed: number of levels or tracks
	Secs   float64
}

// Levels in the game.
const Levels = 60

// Modes with high score lists. Secs is the shortest believable duration.
var Modes = map[string]Mode{
	"challenge": {ID: "challenge"},
	"story":     {ID: "story"},
	"buns":      {ID: "buns"},
	"time":      {ID: "time", Kind: Timed, Levels: Levels, Secs: 0.5},
	"race":      {ID: "race", Kind: Timed, Levels: 3, Secs: 10},
	"bowling":   {ID: "bowling", Kind: Capped, Max: 300, Secs: 20},
	"target":    {ID: "target", Kind: Capped, Max: 2500, Secs: 15},
	"fight":     {ID: "fight", Kind: Capped, Max: 20000, Secs: 5},
}

// DifficultyByID finds a difficulty.
func DifficultyByID(id string) (Difficulty, bool) {
	for _, d := range Difficulties {
		if d.ID == id {
			return d, true
		}
	}
	return Difficulty{}, false
}

// MaxPoints is a generous upper bound for the points of a run that took
// secs seconds: no level is finished in less than two seconds, none gives
// more than 60,000 points before multipliers, and all rule sets and
// mutators together multiply by less than 8.
func MaxPoints(secs float64, d Difficulty) int {
	n := secs/2 + 1
	if n > Levels {
		n = Levels
	}
	return int(n * 60000 * 8 * d.Score)
}
