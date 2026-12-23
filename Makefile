# RollinRollinRollin — build, test and run.
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
BIN     ?= bin/rollinrollinrollin
GOFLAGS ?= -trimpath
LDFLAGS ?= -s -w -X main.version=$(VERSION)
PORT    ?= 8080

# CGO_ENABLED=0 matters: with cgo, Go's runtime cannot keep the Landlock and
# capability changes consistent across threads, so the sandbox skips them.
export CGO_ENABLED = 0

.PHONY: all build test vet solve check run certs clean

all: test build

build:
	go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o $(BIN) ./cmd/rollinrollinrollin

test: vet
	go test ./...
	node --test tests/*.mjs

vet:
	go vet ./...

# Let the computer play every level and race on every difficulty (a minute or two).
solve:
	tools/solve-all.sh

check: test solve

run: build
	$(BIN) -port $(PORT) -data-dir data

certs:
	scripts/gen-selfsigned.sh certs

clean:
	rm -rf bin
