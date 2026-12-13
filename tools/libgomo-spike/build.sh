#!/usr/bin/env bash
# Builds dist/spike.worker.js: libgomo's ESM transport made classic + worker.src.js.
# No bundler is needed: the transport has exactly two `export` keywords and no imports, so stripping them
# yields a valid classic script (P4 input: ask libgomo to ship worker_transport.js as a classic build).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HERE/dist"
{ sed -E 's/^export (function|class) /\1 /' "$HERE/vendor/worker_transport.mjs"; echo; cat "$HERE/worker.src.js"; } > "$HERE/dist/spike.worker.js"
cp "$HERE/vendor/gomo.js" "$HERE/dist/gomo.js"
node --check "$HERE/dist/spike.worker.js"
grep -cE '^\s*(import|export) ' "$HERE/dist/spike.worker.js" && echo "ESM syntax left" >&2 && exit 1 || true
ls -l "$HERE/dist"
