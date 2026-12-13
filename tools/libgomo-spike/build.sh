#!/usr/bin/env bash
# Builds dist/spike.worker.js: libgomo's classic worker_transport.js (IIFE exporting globals) + worker.src.js.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
# P3 compares against the pre-P4 implementation. Keep the reference out of the product and git.
mkdir -p "$HERE/dist" "$HERE/vendor/legacy"
git -C "$HERE/../.." archive f05e6e47f9c2b256e6e947bb601a48d1fc66dce4 server/engine | tar -x -C "$HERE/vendor/legacy"
{ cat "$HERE/vendor/worker_transport.js"; echo; cat "$HERE/worker.src.js"; } > "$HERE/dist/spike.worker.js"
cp "$HERE/vendor/gomo.js" "$HERE/dist/gomo.js"
node --check "$HERE/dist/spike.worker.js"
if grep -qE '^\s*(import|export) ' "$HERE/dist/spike.worker.js"; then echo "ESM syntax left" >&2; exit 1; fi
ls -l "$HERE/dist"
