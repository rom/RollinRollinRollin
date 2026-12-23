#!/usr/bin/env bash
# Solve every course on every difficulty, one process per difficulty.
cd "$(dirname "$0")/.." || exit 1
rc=0; pids=()
for d in supereasy easy normal hard superhard insane; do node tools/solve.mjs "$d" "$@" | grep -v ' ok ' & pids+=($!); done
for p in "${pids[@]}"; do wait "$p" || true; done
