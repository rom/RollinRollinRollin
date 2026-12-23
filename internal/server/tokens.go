package server

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"time"
)

// tokens hands out signed start times. A game that began a second ago
// cannot have scored a million points, and with the token the browser
// cannot lie about when it began. Nothing has to be stored; a restart of the
// server makes all outstanding tokens void.
type tokens struct{ key [32]byte }

const tokenAge = 24 * time.Hour

func (t *tokens) init() error { _, err := rand.Read(t.key[:]); return err }

func (t *tokens) sign(b []byte, mode, difficulty string) []byte {
	m := hmac.New(sha256.New, t.key[:])
	m.Write(b)
	m.Write([]byte(mode + "/" + difficulty))
	return m.Sum(b)
}

func (t *tokens) issue(mode, difficulty string, now time.Time) string {
	b := make([]byte, 8, 40)
	binary.BigEndian.PutUint64(b, uint64(now.UnixMilli()))
	return base64.RawURLEncoding.EncodeToString(t.sign(b, mode, difficulty))
}

// check returns how long ago the run began.
func (t *tokens) check(tok, mode, difficulty string, now time.Time) (time.Duration, bool) {
	b, err := base64.RawURLEncoding.DecodeString(tok)
	if err != nil || len(b) != 40 || !hmac.Equal(b, t.sign(b[:8:8], mode, difficulty)) {
		return 0, false
	}
	d := now.Sub(time.UnixMilli(int64(binary.BigEndian.Uint64(b[:8]))))
	return d, d >= 0 && d < tokenAge
}
